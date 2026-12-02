import { test, expect } from '@playwright/test';
import { NativeJatsParser } from '../../src/parsers/NativeJatsParser';
import { NativeTeiParser } from '../../src/parsers/NativeTeiParser';
import {
  detectDocumentFormat,
  ParserRegistry,
  UnsupportedDocumentFormatError,
} from '../../src/parsers/ParserRegistry';
import { XmlMalformedError, XmlSecurityError, parseXmlStrict } from '../../src/parsers/xmlSecurity';
import { DocumentProcessingService } from '../../src/processing/DocumentProcessingService';
import { executeExtractionJob } from '../../src/queue/workers/DocumentExtractionWorker';
import { DocumentParser, DocumentInput } from '../../src/parsers/DocumentParser';
import { CanonicalExtractionOutput, DetectedDocumentFormat } from '../../src/parsers/types';

test.describe('Document Ingestion & Extraction Pipeline', () => {
  const nestedJatsXml = `<?xml version="1.0" encoding="UTF-8"?>
<article xmlns:xlink="http://www.w3.org/1999/xlink">
  <front>
    <article-meta>
      <article-id pub-id-type="doi">10.1000/test.jats.2026</article-id>
      <title-group><article-title>Structured JATS Verification</article-title></title-group>
      <contrib-group>
        <contrib><name><surname>Lovelace</surname><given-names>Ada</given-names></name></contrib>
      </contrib-group>
      <abstract><p>Abstract text for JATS.</p></abstract>
    </article-meta>
  </front>
  <body>
    <sec id="sec-methods">
      <title>Methods</title>
      <p>We follow prior work <xref ref-type="bibr" rid="ref-1 ref-2">[1, 2]</xref>.</p>
      <disp-formula id="eq-1">E = mc^2</disp-formula>
      <sec id="sec-sub">
        <title>Sub-protocol</title>
        <p>Nested section paragraph.</p>
      </sec>
    </sec>
    <fig id="fig-arch"><label>Figure 1</label><caption><p>System architecture.</p></caption></fig>
    <table-wrap id="tbl-metrics">
      <label>Table 1</label>
      <caption><p>Results summary.</p></caption>
      <table>
        <thead><tr><th>Model</th><th>F1</th></tr></thead>
        <tbody><tr><td>Baseline</td><td>0.88</td></tr></tbody>
      </table>
    </table-wrap>
  </body>
  <back>
    <ref-list>
      <ref id="ref-1"><element-citation><article-title>Ref One</article-title><pub-id pub-id-type="doi">10.1000/r1</pub-id></element-citation></ref>
      <ref id="ref-2"><element-citation><article-title>Ref Two</article-title><pub-id pub-id-type="pmid">123456</pub-id></element-citation></ref>
    </ref-list>
  </back>
</article>`;

  const nestedTeiXml = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt><title>Structured TEI Verification</title></titleStmt>
    </fileDesc>
  </teiHeader>
  <text>
    <body>
      <div xml:id="div-1">
        <head>Background</head>
        <pb n="4" />
        <p>TEI cites <ref target="#b1">Smith 2024</ref>.</p>
        <list><item>First item</item></list>
        <note xml:id="n1">Author footnote.</note>
        <div xml:id="div-1-1">
          <head>Sub-background</head>
          <p>Nested TEI content.</p>
        </div>
      </div>
      <figure xml:id="tei-fig-1"><head>Fig 1</head><figDesc>TEI diagram.</figDesc></figure>
    </body>
    <back>
      <listBibl>
        <biblStruct xml:id="b1">
          <analytic><title level="a">TEI Ref Title</title><idno type="DOI">10.1000/tei1</idno></analytic>
        </biblStruct>
      </listBibl>
    </back>
  </text>
</TEI>`;

  test('NativeJatsParser preserves nested sections, formulas, xref linkage, and optional pageNumber', () => {
    const out = NativeJatsParser.parse(nestedJatsXml, 'ver-jats-1', 'asset-1', 'sha-1');

    expect(out.schemaVersion).toBe('1.0.0');
    expect(out.metadata?.title).toBe('Structured JATS Verification');
    expect(out.metadata?.doi).toBe('10.1000/test.jats.2026');
    expect(out.metadata?.authors).toEqual(['Ada Lovelace']);

    // Nested sections & parent/path provenance
    const subSec = out.sections.find((s) => s.id === 'sec-sub');
    expect(subSec).toBeDefined();
    expect(subSec?.level).toBe(2);
    expect(subSec?.parentId).toBe('sec-methods');
    expect(subSec?.sectionPath).toEqual(['Methods', 'Sub-protocol']);

    // Citation linkage on <xref>
    const methodsSec = out.sections.find((s) => s.id === 'sec-methods');
    expect(methodsSec?.citationIds).toEqual(['ref-1', 'ref-2']);

    // Formula element preserved
    expect(out.elements?.some((e) => e.type === 'equation' && e.text?.includes('E = mc^2'))).toBe(true);

    // Page numbers are NOT invented for XML
    expect(out.figures[0].pageNumber).toBeUndefined();
    expect(out.figures[0].xmlId).toBe('fig-arch');
    expect(out.tables[0].pageNumber).toBeUndefined();
    expect(out.tables[0].headers).toEqual(['Model', 'F1']);
  });

  test('NativeTeiParser preserves teiHeader, nested divs, pb page markers, xml:id, and ref targets', () => {
    const out = NativeTeiParser.parse(nestedTeiXml, 'ver-tei-1', 'asset-2', 'sha-2');

    expect(out.metadata?.title).toBe('Structured TEI Verification');
    expect(out.sections.length).toBe(2);

    const parent = out.sections.find((s) => s.id === 'div-1');
    const child = out.sections.find((s) => s.id === 'div-1-1');
    expect(parent?.pageNumber).toBe(4);
    expect(parent?.citationIds).toEqual(['b1']);
    expect(child?.level).toBe(2);
    expect(child?.parentId).toBe('div-1');
    expect(child?.sectionPath).toEqual(['Background', 'Sub-background']);

    expect(out.elements?.some((e) => e.type === 'footnote' && e.provenance.xmlId === 'n1')).toBe(true);
    expect(out.references[0].id).toBe('b1');
    expect(out.references[0].doi).toBe('10.1000/tei1');
  });

  test('XML Security: rejects DOCTYPE/XXE, malformed XML, oversized input, and excessive nesting', () => {
    const xxe = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><article><body><p>&xxe;</p></body></article>`;
    expect(() => NativeJatsParser.parse(xxe, 'v1')).toThrow(XmlSecurityError);

    const malformed = `<article><body><sec><p>unclosed</sec></body></article>`;
    expect(() => NativeJatsParser.parse(malformed, 'v1')).toThrow(XmlMalformedError);

    const deepXml = '<a'.repeat(150).replace(/<a/g, '<a>') + '</a>'.repeat(150);
    expect(() => parseXmlStrict(deepXml, { maxDepth: 50 })).toThrow(XmlSecurityError);

    expect(() => parseXmlStrict('<article/>', { maxBytes: 5 })).toThrow(XmlSecurityError);
  });

  test('ParserRegistry detects formats from content signatures and rejects HTML / unknown XML', async () => {
    expect(detectDocumentFormat(Buffer.from('%PDF-1.7\n...'))).toBe('pdf');
    expect(detectDocumentFormat(Buffer.from(nestedJatsXml))).toBe('jats');
    expect(detectDocumentFormat(Buffer.from(nestedTeiXml))).toBe('tei');
    expect(detectDocumentFormat(Buffer.from('<!DOCTYPE html><html><body>hi</body></html>'))).toBe('html');
    expect(detectDocumentFormat(Buffer.from('<customRoot><x>1</x></customRoot>'))).toBe('unsupported');

    const registry = new ParserRegistry();
    await expect(
      registry.parseDocument({
        assetId: 'a-html',
        paperVersionId: 'v-html',
        buffer: Buffer.from('<html><body>Not JATS</body></html>'),
        sha256: 'abc',
        mimeType: 'text/html',
      })
    ).rejects.toThrow(UnsupportedDocumentFormatError);
  });

  test('DocumentProcessingService + ChunkingService + DocumentExtractionWorker wire end-to-end idempotently', async () => {
    const mockPdfParser: DocumentParser = {
      name: 'docling',
      version: '2.0.0',
      supports: (f: DetectedDocumentFormat) => f === 'pdf',
      parse: async (input: DocumentInput): Promise<CanonicalExtractionOutput> => ({
        schemaVersion: '1.0.0',
        paperVersionId: input.paperVersionId,
        source: {
          assetId: input.assetId,
          sha256: input.sha256,
          format: 'pdf',
          parserName: 'docling',
          parserVersion: '2.0.0',
        },
        metadata: { title: 'PDF Paper', abstract: 'PDF abstract summary.' },
        sections: [{ id: 'sec-0', title: 'Introduction', level: 1, content: 'PDF body content.', orderIndex: 0, pageNumber: 1 }],
        tables: [],
        figures: [],
        references: [],
        manifest: {
          parserName: 'docling',
          parserVersion: '2.0.0',
          readingOrderStatus: 'SUCCESS',
          sectionCoverageRatio: 1,
          tableCount: 0,
          tableExtractionStatus: 'EXACT',
          figureCount: 0,
          figureCaptionCoverage: 1,
          referenceCount: 0,
          referenceExtractionStatus: 'UNPARSED',
          warnings: [],
        },
      }),
    };

    const registry = new ParserRegistry([mockPdfParser, new NativeJatsParser(), new NativeTeiParser()]);
    const processor = new DocumentProcessingService({ registry });

    const runUpdates: any[] = [];
    const embeddedJobs: any[] = [];
    const mockPrisma: any = {
      documentExtractionRun: {
        update: async (args: any) => {
          runUpdates.push(args.data);
          return { id: args.where.id, ...args.data };
        },
      },
      paperAsset: {
        findUnique: async () => ({
          id: 'asset-pdf-1',
          storageKey: 'papers/p1/v1/original_sha.pdf',
          sha256: 'sha-pdf-1',
          mimeType: 'application/pdf',
        }),
      },
    };

    const res = await executeExtractionJob(
      {
        paperId: 'p1',
        paperVersionId: 'v1',
        assetId: 'asset-pdf-1',
        extractionRunId: 'run-1',
      },
      {
        prisma: mockPrisma,
        processor,
        getAssetBuffer: async () => Buffer.from('%PDF-1.4\n...'),
        enqueueEmbedding: async (paperId, textToEmbed) => {
          embeddedJobs.push({ paperId, textToEmbed });
        },
      }
    );

    expect(res.status).toBe('SUCCEEDED');
    expect(res.chunkCount).toBe(1);
    expect(runUpdates[0].status).toBe('RUNNING');
    expect(runUpdates[1].status).toBe('SUCCEEDED');
    expect(embeddedJobs[0]).toEqual({ paperId: 'p1', textToEmbed: 'PDF abstract summary.' });
  });
});
