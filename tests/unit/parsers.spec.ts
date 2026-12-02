import { test, expect } from '@playwright/test';
import { NativeJatsParser } from '../../src/parsers/NativeJatsParser';
import { NativeTeiParser } from '../../src/parsers/NativeTeiParser';
import { DoclingClient } from '../../src/parsers/DoclingClient';

test.describe('Multimodal Document Parsers Verification', () => {

  const sampleJatsXml = `<?xml version="1.0" encoding="UTF-8"?>
<article xmlns:xlink="http://www.w3.org/1999/xlink">
  <body>
    <sec sec-type="intro">
      <title>1. Introduction to Quantum Machine Learning</title>
      <p>Quantum neural networks leverage parameterized quantum circuits to perform classification tasks.</p>
      <p>Recent advances show polynomial speedups in specific optimization landscapes.</p>
    </sec>
    <sec sec-type="methods">
      <title>2. Methodology and Circuit Architecture</title>
      <p>We evaluated variational quantum eigensolvers across 8-qubit registers.</p>
    </sec>
    <fig id="fig-1">
      <label>Figure 1</label>
      <caption><p>Circuit diagram representing the variational ansatz.</p></caption>
    </fig>
    <table-wrap id="tbl-1">
      <label>Table 1</label>
      <caption><p>Performance comparison across circuit depths.</p></caption>
      <table>
        <thead>
          <tr><th>Depth</th><th>Fidelity</th><th>Error Rate</th></tr>
        </thead>
        <tbody>
          <tr><td>4</td><td>0.985</td><td>0.015</td></tr>
          <tr><td>8</td><td>0.992</td><td>0.008</td></tr>
        </tbody>
      </table>
    </table-wrap>
  </body>
  <back>
    <ref-list>
      <ref id="ref-1">
        <element-citation publication-type="journal">
          <person-group><name><surname>Harrow</surname><given-names>A.</given-names></name></person-group>
          <article-title>Quantum algorithm for linear systems of equations</article-title>
          <pub-id pub-id-type="doi">10.1103/PhysRevLett.103.150502</pub-id>
        </element-citation>
      </ref>
    </ref-list>
  </back>
</article>`;

  const sampleTeiXml = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <text>
    <body>
      <div>
        <head>Introduction</head>
        <p>Large language models demonstrate strong in-context learning capabilities.</p>
      </div>
      <figure>
        <head>Figure 1</head>
        <figDesc>Scaling law comparison between dense and sparse models.</figDesc>
      </figure>
    </body>
    <back>
      <listBibl>
        <biblStruct>
          <analytic>
            <title level="a">Attention Is All You Need</title>
            <idno type="DOI">10.48550/arXiv.1706.03762</idno>
          </analytic>
        </biblStruct>
      </listBibl>
    </back>
  </text>
</TEI>`;

  test('NativeJatsParser extracts hierarchical sections, figures, tables, and references', () => {
    const result = NativeJatsParser.parse(sampleJatsXml, 'version-jats-001');

    expect(result.paperVersionId).toBe('version-jats-001');

    // Sections
    expect(result.sections.length).toBe(2);
    expect(result.sections[0].title).toBe('1. Introduction to Quantum Machine Learning');
    expect(result.sections[0].content).toContain('parameterized quantum circuits');
    expect(result.sections[1].title).toBe('2. Methodology and Circuit Architecture');

    // Figures
    expect(result.figures.length).toBe(1);
    expect(result.figures[0].id).toBe('fig-1');
    expect(result.figures[0].label).toBe('Figure 1');
    expect(result.figures[0].caption).toContain('Circuit diagram');

    // Tables
    expect(result.tables.length).toBe(1);
    expect(result.tables[0].id).toBe('tbl-1');
    expect(result.tables[0].headers).toEqual(['Depth', 'Fidelity', 'Error Rate']);
    expect(result.tables[0].rows.length).toBe(2);
    expect(result.tables[0].rows[0]).toEqual(['4', '0.985', '0.015']);
    expect(result.tables[0].rows[1]).toEqual(['8', '0.992', '0.008']);

    // References
    expect(result.references.length).toBe(1);
    expect(result.references[0].doi).toBe('10.1103/PhysRevLett.103.150502');

    // Manifest
    expect(result.manifest.parserName).toBe('native-jats');
    expect(result.manifest.readingOrderStatus).toBe('SUCCESS');
    expect(result.manifest.tableCount).toBe(1);
    expect(result.manifest.figureCount).toBe(1);
  });

  test('NativeTeiParser extracts headings, paragraphs, and bibl references', () => {
    const result = NativeTeiParser.parse(sampleTeiXml, 'version-tei-001');

    expect(result.sections.length).toBe(1);
    expect(result.sections[0].title).toBe('Introduction');
    expect(result.sections[0].content).toContain('Large language models');

    expect(result.figures.length).toBe(1);
    expect(result.figures[0].label).toBe('Figure 1');
    expect(result.figures[0].caption).toContain('Scaling law comparison');

    expect(result.references.length).toBe(1);
    expect(result.references[0].title).toBe('Attention Is All You Need');
    expect(result.references[0].doi).toBe('10.48550/arXiv.1706.03762');

    expect(result.manifest.parserName).toBe('native-tei');
    expect(result.manifest.readingOrderStatus).toBe('SUCCESS');
  });

  test('DoclingClient checks sidecar health status gracefully', async () => {
    const client = new DoclingClient('http://127.0.0.1:9999', 500);
    const healthy = await client.isHealthy();
    expect(healthy).toBe(false);
  });
});
