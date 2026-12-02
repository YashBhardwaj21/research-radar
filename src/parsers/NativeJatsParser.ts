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
 * Native TypeScript JATS (Journal Article Tag Suite) XML Parser.
 * Uses strict namespace-aware saxes XML parsing (no regex) to preserve
 * nested section hierarchy, tables, figures, formulas, and <xref> citation linkage.
 */
export class NativeJatsParser implements DocumentParser {
  public readonly name = 'native-jats';
  public readonly version = '2.0.0';

  public supports(format: DetectedDocumentFormat): boolean {
    return format === 'jats';
  }

  public async parse(input: DocumentInput): Promise<CanonicalExtractionOutput> {
    const xmlContent = input.buffer.toString('utf8');
    return NativeJatsParser.parse(xmlContent, input.paperVersionId, input.assetId, input.sha256);
  }

  public static parse(
    xmlContent: string,
    paperVersionId: string,
    assetId?: string,
    sha256?: string
  ): CanonicalExtractionOutput {
    logger.info({ paperVersionId }, 'NativeJatsParser: Parsing JATS XML document');

    const root = parseXmlStrict(xmlContent);
    if (root.local !== 'article' && root.local !== 'pmc-articleset') {
      throw new Error(`Expected JATS root <article> or <pmc-articleset>, got <${root.local}>`);
    }

    const article = root.local === 'pmc-articleset' ? findChild(root, 'article') || root : root;

    const elements: ExtractedElement[] = [];
    const sections: ExtractedSection[] = [];
    const tables: ExtractedTable[] = [];
    const figures: ExtractedFigure[] = [];
    const references: ExtractedReference[] = [];
    const warnings: string[] = [];

    let orderIndex = 0;
    let sectionIndex = 0;

    // 1. Metadata from <front>/<article-meta>
    const metadata: CanonicalDocumentMetadata = {};
    const front = findChild(article, 'front');
    const articleMeta = front ? findChild(front, 'article-meta') : undefined;
    if (articleMeta) {
      const titleGroup = findChild(articleMeta, 'title-group');
      const articleTitle = titleGroup ? findChild(titleGroup, 'article-title') : undefined;
      if (articleTitle) {
        metadata.title = getNodeText(articleTitle);
        elements.push({
          id: `el-${orderIndex}`,
          type: 'title',
          text: metadata.title,
          level: 1,
          orderIndex: orderIndex++,
          sectionPath: [metadata.title],
          provenance: { xmlId: articleTitle.attributes.id, sourceLocator: '/article/front/article-meta/title-group/article-title' },
        });
      }

      const doiNode = findDescendants(articleMeta, 'article-id').find(
        (n) => (n.attributes['pub-id-type'] || '').toLowerCase() === 'doi'
      );
      if (doiNode) metadata.doi = getNodeText(doiNode);

      const contribGroup = findChild(articleMeta, 'contrib-group');
      if (contribGroup) {
        const authors: string[] = [];
        for (const contrib of findChildren(contribGroup, 'contrib')) {
          const nameNode = findChild(contrib, 'name');
          if (nameNode) {
            const given = findChild(nameNode, 'given-names');
            const surname = findChild(nameNode, 'surname');
            const full = [given ? getNodeText(given) : '', surname ? getNodeText(surname) : '']
              .filter(Boolean)
              .join(' ');
            if (full) authors.push(full);
          }
        }
        if (authors.length > 0) metadata.authors = authors;
      }

      const abstractNode = findChild(articleMeta, 'abstract');
      if (abstractNode) {
        metadata.abstract = getNodeText(abstractNode);
      }
    }

    // Helper to collect inline <xref ref-type="bibr" rid="..."> citation target IDs
    const extractCitationIds = (node: XmlNode): string[] => {
      const ids: string[] = [];
      for (const xref of findDescendants(node, 'xref')) {
        const refType = (xref.attributes['ref-type'] || '').toLowerCase();
        const rid = xref.attributes.rid;
        if (rid && (!refType || refType === 'bibr')) {
          for (const token of rid.split(/\s+/)) {
            if (token && !ids.includes(token)) ids.push(token);
          }
        }
      }
      return ids;
    };

    // 2. Recursive body traversal preserving nested <sec> hierarchy
    const processSection = (secNode: XmlNode, level: number, parentPath: string[], parentId?: string) => {
      const titleNode = findChild(secNode, 'title');
      const secTitle = titleNode ? getNodeText(titleNode) : `Section ${sectionIndex + 1}`;
      const sectionPath = [...parentPath, secTitle];
      const secXmlId = secNode.attributes.id;
      const secId = secXmlId || `sec-${sectionIndex}`;

      elements.push({
        id: `el-${orderIndex}`,
        sourceId: secXmlId,
        type: 'heading',
        text: secTitle,
        level,
        orderIndex: orderIndex++,
        parentId,
        sectionPath,
        provenance: { xmlId: secXmlId, sourceLocator: `//sec[@id='${secId}']` },
      });

      const paragraphTexts: string[] = [];
      const secCitationIds: string[] = [];

      for (const child of secNode.children) {
        if (child.local === 'p') {
          const text = getNodeText(child);
          if (text) {
            const citIds = extractCitationIds(child);
            for (const c of citIds) {
              if (!secCitationIds.includes(c)) secCitationIds.push(c);
            }
            paragraphTexts.push(text);
            elements.push({
              id: `el-${orderIndex}`,
              sourceId: child.attributes.id,
              type: 'paragraph',
              text,
              orderIndex: orderIndex++,
              parentId: secId,
              sectionPath,
              citationIds: citIds.length > 0 ? citIds : undefined,
              provenance: { xmlId: child.attributes.id, sourceLocator: `//sec[@id='${secId}']/p` },
            });
          }
        } else if (child.local === 'disp-formula') {
          const text = getNodeText(child);
          if (text) {
            elements.push({
              id: `el-${orderIndex}`,
              sourceId: child.attributes.id,
              type: 'equation',
              text,
              orderIndex: orderIndex++,
              parentId: secId,
              sectionPath,
              provenance: { xmlId: child.attributes.id, sourceLocator: `//disp-formula[@id='${child.attributes.id || ''}']` },
            });
          }
        } else if (child.local === 'sec') {
          processSection(child, level + 1, sectionPath, secId);
        }
      }

      if (paragraphTexts.length > 0) {
        sections.push({
          id: secId,
          title: secTitle,
          level,
          content: paragraphTexts.join('\n\n'),
          orderIndex: sectionIndex++,
          parentId,
          sectionPath,
          xmlId: secXmlId,
          citationIds: secCitationIds.length > 0 ? secCitationIds : undefined,
        });
      }
    };

    const body = findChild(article, 'body');
    if (body) {
      for (const child of body.children) {
        if (child.local === 'sec') {
          processSection(child, 1, []);
        } else if (child.local === 'p') {
          const text = getNodeText(child);
          if (text) {
            const citIds = extractCitationIds(child);
            sections.push({
              id: `sec-${sectionIndex}`,
              title: 'Body',
              level: 1,
              content: text,
              orderIndex: sectionIndex++,
              sectionPath: ['Body'],
              citationIds: citIds.length > 0 ? citIds : undefined,
            });
            elements.push({
              id: `el-${orderIndex}`,
              type: 'paragraph',
              text,
              orderIndex: orderIndex++,
              sectionPath: ['Body'],
              citationIds: citIds.length > 0 ? citIds : undefined,
              provenance: { xmlId: child.attributes.id, sourceLocator: '/article/body/p' },
            });
          }
        }
      }
    }

    // 3. Figures (<fig>) anywhere in article
    let figIndex = 0;
    for (const figNode of findDescendants(article, 'fig')) {
      figIndex++;
      const figId = figNode.attributes.id || `fig-${figIndex}`;
      const labelNode = findChild(figNode, 'label');
      const captionNode = findChild(figNode, 'caption');
      const label = labelNode ? getNodeText(labelNode) : `Figure ${figIndex}`;
      const caption = captionNode ? getNodeText(captionNode) : undefined;

      figures.push({
        id: figId,
        label,
        caption,
        xmlId: figNode.attributes.id,
        sourceLocator: `//fig[@id='${figId}']`,
      });

      elements.push({
        id: `el-${orderIndex}`,
        sourceId: figId,
        type: 'figure',
        label,
        caption,
        orderIndex: orderIndex++,
        sectionPath: [label],
        provenance: { xmlId: figNode.attributes.id, sourceLocator: `//fig[@id='${figId}']` },
      });
    }

    // 4. Tables (<table-wrap>)
    let tableIndex = 0;
    for (const tblWrap of findDescendants(article, 'table-wrap')) {
      tableIndex++;
      const tblId = tblWrap.attributes.id || `tbl-${tableIndex}`;
      const labelNode = findChild(tblWrap, 'label');
      const captionNode = findChild(tblWrap, 'caption');
      const footNode = findChild(tblWrap, 'table-wrap-foot');

      const label = labelNode ? getNodeText(labelNode) : `Table ${tableIndex}`;
      const caption = captionNode ? getNodeText(captionNode) : undefined;
      const footnotes = footNode ? getNodeText(footNode) : undefined;

      const headers: string[] = [];
      const rows: string[][] = [];

      const tableEl = findChild(tblWrap, 'table');
      if (tableEl) {
        const thead = findChild(tableEl, 'thead');
        if (thead) {
          for (const th of findDescendants(thead, 'th')) {
            headers.push(getNodeText(th));
          }
        }
        const tbody = findChild(tableEl, 'tbody') || tableEl;
        for (const tr of findChildren(tbody, 'tr')) {
          const cells = findChildren(tr, 'td').map((td) => getNodeText(td));
          if (cells.length > 0) {
            rows.push(cells);
          } else if (headers.length === 0) {
            const thCells = findChildren(tr, 'th').map((th) => getNodeText(th));
            if (thCells.length > 0) headers.push(...thCells);
          }
        }
      }

      tables.push({
        id: tblId,
        label,
        caption,
        headers,
        rows,
        footnotes,
        xmlId: tblWrap.attributes.id,
        sourceLocator: `//table-wrap[@id='${tblId}']`,
      });

      elements.push({
        id: `el-${orderIndex}`,
        sourceId: tblId,
        type: 'table',
        label,
        caption,
        orderIndex: orderIndex++,
        sectionPath: [label],
        provenance: { xmlId: tblWrap.attributes.id, sourceLocator: `//table-wrap[@id='${tblId}']` },
      });
    }

    // 5. References (<back>/<ref-list>/<ref>)
    let refIndex = 0;
    for (const refNode of findDescendants(article, 'ref')) {
      refIndex++;
      const refId = refNode.attributes.id || `ref-${refIndex}`;
      const rawText = getNodeText(refNode);

      const doiNode = findDescendants(refNode, 'pub-id').find(
        (p) => (p.attributes['pub-id-type'] || '').toLowerCase() === 'doi'
      );
      const pmidNode = findDescendants(refNode, 'pub-id').find(
        (p) => (p.attributes['pub-id-type'] || '').toLowerCase() === 'pmid'
      );
      const titleNode = findDescendants(refNode, 'article-title')[0];

      references.push({
        id: refId,
        rawText,
        title: titleNode ? getNodeText(titleNode) : undefined,
        doi: doiNode ? getNodeText(doiNode) : undefined,
        pmid: pmidNode ? getNodeText(pmidNode) : undefined,
      });

      elements.push({
        id: `el-${orderIndex}`,
        sourceId: refId,
        type: 'reference',
        text: rawText,
        orderIndex: orderIndex++,
        sectionPath: ['References'],
        provenance: { xmlId: refNode.attributes.id, sourceLocator: `//ref[@id='${refId}']` },
      });
    }

    const manifest: ExtractionQualityManifest = {
      parserName: 'native-jats',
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
        format: 'jats',
        parserName: 'native-jats',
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
