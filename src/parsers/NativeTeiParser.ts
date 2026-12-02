import {
  CanonicalDocumentMetadata,
  CanonicalExtractionOutput,
  DetectedDocumentFormat,
  ExtractedElement,
  ExtractedFigure,
  ExtractedReference,
  ExtractedSection,
  ExtractedTable,
  ExtractionQualityManifest,
} from './types';
import { DocumentInput, DocumentParser } from './DocumentParser';
import {
  XmlNode,
  findChild,
  findChildren,
  findDescendants,
  getNodeText,
  parseXmlStrict,
} from './xmlSecurity';
import { logger } from '../core/logger';

/**
 * Native TypeScript TEI (Text Encoding Initiative P5) XML Parser.
 * Uses strict namespace-aware saxes XML parsing (no regex) to preserve
 * teiHeader metadata, nested <div>/<head>/<p> hierarchy, lists, figures, tables,
 * biblStruct references, and <ref>/<ptr> cross-reference targets.
 */
export class NativeTeiParser implements DocumentParser {
  public readonly name = 'native-tei';
  public readonly version = '2.0.0';

  public supports(format: DetectedDocumentFormat): boolean {
    return format === 'tei';
  }

  public async parse(input: DocumentInput): Promise<CanonicalExtractionOutput> {
    const xmlContent = input.buffer.toString('utf8');
    return NativeTeiParser.parse(xmlContent, input.paperVersionId, input.assetId, input.sha256);
  }

  public static parse(
    xmlContent: string,
    paperVersionId: string,
    assetId?: string,
    sha256?: string
  ): CanonicalExtractionOutput {
    logger.info({ paperVersionId }, 'NativeTeiParser: Parsing TEI XML document');

    const root = parseXmlStrict(xmlContent);
    if (root.local !== 'TEI' && root.local !== 'teiCorpus') {
      throw new Error(`Expected TEI root <TEI> or <teiCorpus>, got <${root.local}>`);
    }

    const tei = root.local === 'teiCorpus' ? findChild(root, 'TEI') || root : root;

    const elements: ExtractedElement[] = [];
    const sections: ExtractedSection[] = [];
    const tables: ExtractedTable[] = [];
    const figures: ExtractedFigure[] = [];
    const references: ExtractedReference[] = [];
    const warnings: string[] = [];

    let orderIndex = 0;
    let sectionIndex = 0;
    let currentPageNumber: number | undefined = undefined;

    // 1. Metadata from <teiHeader>
    const metadata: CanonicalDocumentMetadata = {};
    const teiHeader = findChild(tei, 'teiHeader');
    if (teiHeader) {
      const titleStmt = findDescendants(teiHeader, 'titleStmt')[0];
      const titleNode = titleStmt ? findChild(titleStmt, 'title') : findDescendants(teiHeader, 'title')[0];
      if (titleNode) {
        metadata.title = getNodeText(titleNode);
        elements.push({
          id: `el-${orderIndex}`,
          type: 'title',
          text: metadata.title,
          level: 1,
          orderIndex: orderIndex++,
          sectionPath: [metadata.title],
          provenance: { xmlId: titleNode.attributes['xml:id'], sourceLocator: '/TEI/teiHeader/fileDesc/titleStmt/title' },
        });
      }

      const doiNode = findDescendants(teiHeader, 'idno').find(
        (n) => (n.attributes.type || '').toUpperCase() === 'DOI'
      );
      if (doiNode) metadata.doi = getNodeText(doiNode);

      const abstractNode = findDescendants(teiHeader, 'abstract')[0];
      if (abstractNode) metadata.abstract = getNodeText(abstractNode);
    }

    const extractTargetIds = (node: XmlNode): string[] => {
      const ids: string[] = [];
      for (const ref of [...findDescendants(node, 'ref'), ...findDescendants(node, 'ptr')]) {
        const target = ref.attributes.target;
        if (target) {
          for (const token of target.split(/\s+/)) {
            const clean = token.replace(/^#/, '');
            if (clean && !ids.includes(clean)) ids.push(clean);
          }
        }
      }
      return ids;
    };

    const getXmlId = (node: XmlNode): string | undefined =>
      node.attributes['xml:id'] || node.attributes.id;

    // 2. Recursive <div> traversal inside <text> -> <front>/<body>/<back>
    const processDiv = (divNode: XmlNode, level: number, parentPath: string[], parentId?: string) => {
      const headNode = findChild(divNode, 'head');
      const divTitle = headNode ? getNodeText(headNode) : `Section ${sectionIndex + 1}`;
      const sectionPath = [...parentPath, divTitle];
      const xmlId = getXmlId(divNode);
      const divId = xmlId || `tei-sec-${sectionIndex}`;

      elements.push({
        id: `el-${orderIndex}`,
        sourceId: xmlId,
        type: 'heading',
        text: divTitle,
        level,
        orderIndex: orderIndex++,
        parentId,
        sectionPath,
        provenance: { pageNumber: currentPageNumber, xmlId, sourceLocator: `//div[@xml:id='${divId}']` },
      });

      const paragraphTexts: string[] = [];
      const secCitationIds: string[] = [];

      for (const child of divNode.children) {
        if (child.local === 'pb' && child.attributes.n) {
          const parsedPage = parseInt(child.attributes.n, 10);
          if (!Number.isNaN(parsedPage)) currentPageNumber = parsedPage;
        } else if (child.local === 'p') {
          const text = getNodeText(child);
          if (text) {
            const citIds = extractTargetIds(child);
            for (const c of citIds) {
              if (!secCitationIds.includes(c)) secCitationIds.push(c);
            }
            paragraphTexts.push(text);
            elements.push({
              id: `el-${orderIndex}`,
              sourceId: getXmlId(child),
              type: 'paragraph',
              text,
              orderIndex: orderIndex++,
              parentId: divId,
              sectionPath,
              citationIds: citIds.length > 0 ? citIds : undefined,
              provenance: { pageNumber: currentPageNumber, xmlId: getXmlId(child), sourceLocator: `//div[@xml:id='${divId}']/p` },
            });
          }
        } else if (child.local === 'list') {
          for (const item of findChildren(child, 'item')) {
            const text = getNodeText(item);
            if (text) {
              paragraphTexts.push(text);
              elements.push({
                id: `el-${orderIndex}`,
                sourceId: getXmlId(item),
                type: 'list_item',
                text,
                orderIndex: orderIndex++,
                parentId: divId,
                sectionPath,
                provenance: { pageNumber: currentPageNumber, xmlId: getXmlId(item) },
              });
            }
          }
        } else if (child.local === 'note') {
          const text = getNodeText(child);
          if (text) {
            elements.push({
              id: `el-${orderIndex}`,
              sourceId: getXmlId(child),
              type: 'footnote',
              text,
              orderIndex: orderIndex++,
              parentId: divId,
              sectionPath,
              provenance: { pageNumber: currentPageNumber, xmlId: getXmlId(child) },
            });
          }
        } else if (child.local === 'div') {
          processDiv(child, level + 1, sectionPath, divId);
        }
      }

      if (paragraphTexts.length > 0) {
        sections.push({
          id: divId,
          title: divTitle,
          level,
          content: paragraphTexts.join('\n\n'),
          orderIndex: sectionIndex++,
          parentId,
          sectionPath,
          xmlId,
          pageNumber: currentPageNumber,
          citationIds: secCitationIds.length > 0 ? secCitationIds : undefined,
        });
      }
    };

    const textNode = findChild(tei, 'text');
    if (textNode) {
      for (const containerName of ['front', 'body', 'back']) {
        const container = findChild(textNode, containerName);
        if (!container) continue;
        for (const child of container.children) {
          if (child.local === 'div') {
            processDiv(child, 1, []);
          }
        }
      }
    }

    // 3. Figures (<figure>)
    let figIndex = 0;
    for (const figNode of findDescendants(tei, 'figure')) {
      // Skip TEI <table> inside <figure type="table">
      if ((figNode.attributes.type || '').toLowerCase() === 'table') continue;
      figIndex++;
      const xmlId = getXmlId(figNode);
      const figId = xmlId || `tei-fig-${figIndex}`;
      const headNode = findChild(figNode, 'head');
      const descNode = findChild(figNode, 'figDesc');

      const label = headNode ? getNodeText(headNode) : `Figure ${figIndex}`;
      const caption = descNode ? getNodeText(descNode) : undefined;

      figures.push({
        id: figId,
        label,
        caption,
        xmlId,
        sourceLocator: `//figure[@xml:id='${figId}']`,
      });

      elements.push({
        id: `el-${orderIndex}`,
        sourceId: figId,
        type: 'figure',
        label,
        caption,
        orderIndex: orderIndex++,
        sectionPath: [label],
        provenance: { xmlId, sourceLocator: `//figure[@xml:id='${figId}']` },
      });
    }

    // 4. Tables (<table>)
    let tblIndex = 0;
    for (const tblNode of findDescendants(tei, 'table')) {
      tblIndex++;
      const xmlId = getXmlId(tblNode);
      const tblId = xmlId || `tei-tbl-${tblIndex}`;
      const headNode = findChild(tblNode, 'head');
      const label = headNode ? getNodeText(headNode) : `Table ${tblIndex}`;

      const headers: string[] = [];
      const rows: string[][] = [];
      for (const rowNode of findChildren(tblNode, 'row')) {
        const cells = findChildren(rowNode, 'cell').map((c) => getNodeText(c));
        if (rowNode.attributes.role === 'label' && headers.length === 0) {
          headers.push(...cells);
        } else if (cells.length > 0) {
          rows.push(cells);
        }
      }

      tables.push({
        id: tblId,
        label,
        headers,
        rows,
        xmlId,
        sourceLocator: `//table[@xml:id='${tblId}']`,
      });

      elements.push({
        id: `el-${orderIndex}`,
        sourceId: tblId,
        type: 'table',
        label,
        orderIndex: orderIndex++,
        sectionPath: [label],
        provenance: { xmlId, sourceLocator: `//table[@xml:id='${tblId}']` },
      });
    }

    // 5. Bibliographic References (<biblStruct> and <bibl>)
    let refIndex = 0;
    const biblNodes = findDescendants(tei, 'biblStruct');
    for (const bibl of biblNodes) {
      refIndex++;
      const xmlId = getXmlId(bibl);
      const refId = xmlId || `tei-ref-${refIndex}`;
      const titleNode = findDescendants(bibl, 'title').find((t) => t.attributes.level === 'a') || findDescendants(bibl, 'title')[0];
      const doiNode = findDescendants(bibl, 'idno').find((i) => (i.attributes.type || '').toUpperCase() === 'DOI');
      const rawText = getNodeText(bibl);

      references.push({
        id: refId,
        rawText,
        title: titleNode ? getNodeText(titleNode) : undefined,
        doi: doiNode ? getNodeText(doiNode) : undefined,
      });

      elements.push({
        id: `el-${orderIndex}`,
        sourceId: refId,
        type: 'reference',
        text: rawText,
        orderIndex: orderIndex++,
        sectionPath: ['References'],
        provenance: { xmlId, sourceLocator: `//biblStruct[@xml:id='${refId}']` },
      });
    }

    const manifest: ExtractionQualityManifest = {
      parserName: 'native-tei',
      parserVersion: '2.0.0',
      readingOrderStatus: sections.length > 0 ? 'SUCCESS' : 'AMBIGUOUS',
      sectionCoverageRatio: sections.length > 0 ? 1.0 : 0.0,
      tableCount: tables.length,
      tableExtractionStatus: 'EXACT',
      figureCount: figures.length,
      figureCaptionCoverage: figures.filter((f) => Boolean(f.caption)).length / Math.max(figures.length, 1),
      referenceCount: references.length,
      referenceExtractionStatus: references.length > 0 ? 'PARSED' : 'UNPARSED',
      warnings,
    };

    return {
      schemaVersion: '1.0.0',
      paperVersionId,
      source: {
        assetId,
        sha256,
        format: 'tei',
        parserName: 'native-tei',
        parserVersion: '2.0.0',
      },
      metadata,
      elements,
      sections,
      tables,
      figures,
      references,
      manifest,
    };
  }
}
