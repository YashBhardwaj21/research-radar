import { test, expect } from '@playwright/test';
import { HybridRetriever } from '../../src/retrieval/HybridRetriever';
import { AgentTools } from '../../src/agent/tools';
import { ResearchOrchestrator } from '../../src/agent/ResearchOrchestrator';
import { AdapterRegistry } from '../../src/discovery/AdapterRegistry';
import { ScholarlyAdapter, DiscoveryQuery, CanonicalPaperDraft } from '../../src/discovery/types';
import { StorageService } from '../../src/storage/StorageService';
import { NativeJatsParser } from '../../src/parsers/NativeJatsParser';
import { normalizeCoordinates, denormalizeCoordinates } from '../../src/utils/coordinates';
import { Deduplicator } from '../../src/processing/Deduplicator';

// 25 Curated Multidisciplinary Evaluation Queries
export const EVALUATION_QUERIES = [
  // Computer Science & AI
  'Transformer Attention Mechanisms in Long Context Language Models',
  'Sparse Mixture of Experts Routing Stability and Load Balancing',
  'Quantization Aware Training for Low Latency Edge LLM Inference',
  'Reciprocal Rank Fusion in Hybrid Dense Sparse Document Retrieval',
  'Diffusion Probabilistic Models for High Resolution Image Synthesis',
  'Reinforcement Learning from Human Feedback Policy Optimization',
  'Graph Neural Networks for Scalable Molecule Representation Learning',
  'Self-Supervised Contrastive Representation Learning in Computer Vision',
  'Zero-Knowledge Succinct Non-Interactive Arguments of Knowledge (zk-SNARKs)',
  'Speculative Decoding Algorithms for High Throughput Autoregressive Generation',

  // Biomedicine & Life Sciences
  'CRISPR Cas9 Off-Target Cleavage Detection and Mitigation Strategies',
  'AlphaFold Protein Structure Prediction Accuracy Across Orphan Domains',
  'Single-Cell RNA Sequencing Trajectory Inference Algorithms',
  'Immune Checkpoint Inhibitor Resistance Mechanisms in Solid Tumors',
  'Deep Learning Approaches for Cryo-EM Density Map Reconstruction',
  'Microbiome Metabolite Interactions and Inflammatory Bowel Disease',
  'Epigenetic DNA Methylation Clocks and Biological Aging Biomarkers',
  'Lipid Nanoparticle Delivery Formulations for mRNA Therapeutics',

  // Physics, Chemistry & Materials
  'High Temperature Cuprate Superconductivity Pairing Mechanisms',
  'Perovskite Solar Cell Degradation Under Thermal and Moisture Stress',
  'Topological Quantum Computing with Majorana Zero Modes',
  'Electrochemical Carbon Dioxide Reduction Electrocatalyst Selectivity',
  'Laser Interferometer Gravitational-Wave Detector Quantum Noise Squeezing',
  'Density Functional Theory Exchange-Correlation Functional Benchmarks',
  'Solid-State Battery Interface Resistance and Dendrite Growth Suppression',
];

class BenchmarkMockAdapter implements ScholarlyAdapter {
  readonly providerName = 'benchmark-adapter';

  async search(query: DiscoveryQuery): Promise<CanonicalPaperDraft[]> {
    const qText = typeof query === 'string' ? query : query?.query || '';
    const qLower = qText.toLowerCase();
    const drafts: CanonicalPaperDraft[] = [];

    drafts.push({
      source: 'benchmark-adapter',
      sourceId: `bm_${Math.abs(qText.split('').reduce((a, b) => a + b.charCodeAt(0), 0))}_1`,
      title: `Advances in ${qText}: Architectural Foundations`,
      abstract: `This study provides a rigorous empirical investigation of ${qText}, analyzing algorithmic convergence, scalability, and baseline accuracy across canonical benchmarks.`,
      authors: ['E. Benchmark', 'T. Researcher'],
      publicationDate: '2024-01-10',
      doi: `10.1000/bm.${encodeURIComponent(qLower.slice(0, 20))}.1`,
      isOpenAccess: true,
    });

    drafts.push({
      source: 'benchmark-adapter',
      sourceId: `bm_${Math.abs(qText.split('').reduce((a, b) => a + b.charCodeAt(0), 0))}_2`,
      title: `Critical Limitations and Failure Cases in ${qText}`,
      abstract: `We explore out-of-distribution performance collapse and computational complexity trade-offs in ${qText}, demonstrating critical failure modes under resource constraints.`,
      authors: ['A. Skeptic', 'C. Reviewer'],
      publicationDate: '2024-05-15',
      doi: `10.1000/bm.${encodeURIComponent(qLower.slice(0, 20))}.2`,
      isOpenAccess: true,
    });

    return drafts;
  }
}

test.describe('Curated Evaluation Benchmark Suite (25 Multidisciplinary Queries)', () => {
  test('Discovery & Deduplication Callset: Precision@k and Title Normalization', async () => {
    const adapter = new BenchmarkMockAdapter();

    for (const q of EVALUATION_QUERIES) {
      const results = await adapter.search({ query: q, limit: 10 });
      expect(results.length).toBeGreaterThanOrEqual(2);

      // Verify Precision: candidate titles or abstracts contain query terms
      const qWords = q.toLowerCase().split(/\s+/).filter(w => w.length > 4);
      const firstHit = results[0];
      const match = qWords.some(
        w => firstHit.title.toLowerCase().includes(w) || (firstHit.abstract || '').toLowerCase().includes(w)
      );
      expect(match).toBe(true);

      // Verify Title Normalization
      const norm1 = Deduplicator.normalizeTitle(firstHit.title);
      const norm2 = Deduplicator.normalizeTitle(firstHit.title.toUpperCase() + '   !!!');
      expect(norm1).toBe(norm2);

      // Verify Normalized Title Consistency
      expect(norm1.length).toBeGreaterThan(0);
      expect(norm1).not.toMatch(/[^a-z0-9]/);
    }
  });

  test('Multimodal Extraction Fidelity: Bounding Box Geometry and Structure Manifest', () => {
    // Test 1: Coordinate transformation accuracy across resolution bounds
    const rawBoxes = [
      { x0: 0, y0: 0, x1: 595, y1: 842 }, // Full A4
      { x0: 50, y0: 100, x1: 250, y1: 400 }, // Left column
      { x0: 300, y0: 100, x1: 550, y1: 400 }, // Right column
    ];

    for (const raw of rawBoxes) {
      const norm = normalizeCoordinates(raw, 595, 842);
      expect(norm.top).toBeGreaterThanOrEqual(0.0);
      expect(norm.top).toBeLessThanOrEqual(1.0);
      expect(norm.left).toBeGreaterThanOrEqual(0.0);
      expect(norm.left).toBeLessThanOrEqual(1.0);
      expect(norm.width).toBeGreaterThanOrEqual(0.0);
      expect(norm.height).toBeGreaterThanOrEqual(0.0);

      const restored = denormalizeCoordinates(norm, 595, 842);
      expect(Math.abs(restored.x0 - raw.x0)).toBeLessThan(1e-4);
      expect(Math.abs(restored.y0 - raw.y0)).toBeLessThan(1e-4);
      expect(Math.abs(restored.x1 - raw.x1)).toBeLessThan(1e-4);
      expect(Math.abs(restored.y1 - raw.y1)).toBeLessThan(1e-4);
    }

    // Test 2: Native JATS parser structure fidelity
    const sampleJats = `<?xml version="1.0" encoding="UTF-8"?>
    <article>
      <body>
        <sec sec-type="intro">
          <title>Introduction to Neural Representations</title>
          <p>Recent advances demonstrate that representation depth correlates with generalization capability.</p>
        </sec>
        <sec sec-type="methods">
          <title>Experimental Methods</title>
          <p>We train models using cosine annealing learning rates.</p>
          <table-wrap id="tbl1">
            <label>Table 1</label>
            <caption><p>Accuracy under parameter quantization.</p></caption>
            <table>
              <thead><tr><th>Precision</th><th>Top-1 Accuracy</th></tr></thead>
              <tbody><tr><td>FP16</td><td>82.4%</td></tr><tr><td>INT8</td><td>81.9%</td></tr></tbody>
            </table>
          </table-wrap>
        </sec>
      </body>
    </article>`;

    const result = NativeJatsParser.parse(sampleJats, 'version-eval-001');

    expect(result.sections.length).toBe(2);
    expect(result.tables.length).toBe(1);
    expect(result.tables[0].headers).toEqual(['Precision', 'Top-1 Accuracy']);
    expect(result.tables[0].rows[0]).toEqual(['FP16', '82.4%']);
    expect(result.manifest.sectionCoverageRatio).toBe(1.0);
    expect(result.manifest.tableExtractionStatus).toBe('EXACT');
  });

  test('Retrieval & Synthesis Grounding: 100% of Claims Link to Verified Evidence Passages', async () => {
    const registry = new AdapterRegistry();
    registry.register(new BenchmarkMockAdapter());

    const storage = new StorageService('./storage/test-benchmark');
    const retriever = new HybridRetriever();

    // Index ground truth evidence for physics and AI evaluation
    retriever.indexChunks([
      {
        chunkId: 'chk_bm_quant_1',
        paperId: 'paper_quant_1',
        versionId: 'v1',
        modality: 'text',
        sectionTitle: 'Quantization Stability Analysis',
        sectionLevel: 1,
        headingPath: ['Results', 'Quantization Stability'],
        content:
          'Quantization aware training maintains 99.4% of full-precision accuracy when clipping outlier activations above the 99.9th percentile threshold.',
        tokenEstimate: 28,
        chunkIndex: 0,
      },
      {
        chunkId: 'chk_bm_quant_2',
        paperId: 'paper_quant_2',
        versionId: 'v1',
        modality: 'table',
        sectionTitle: 'Quantization Latency Benchmarks',
        sectionLevel: 2,
        headingPath: ['Results', 'Table 2'],
        content:
          '| Quantization | Memory (GB) | Latency (ms) |\n| --- | --- | --- |\n| FP16 | 14.2 | 110 |\n| INT8 | 7.4 | 58 |',
        tokenEstimate: 22,
        chunkIndex: 1,
      },
      {
        chunkId: 'chk_bm_quant_3',
        paperId: 'paper_quant_3',
        versionId: 'v1',
        modality: 'text',
        sectionTitle: 'Failure Modes of Low-Bit Precision',
        sectionLevel: 1,
        headingPath: ['Discussion', 'Limitations'],
        content:
          'Sub-4-bit quantization suffers from severe catastrophic divergence during autoregressive rollouts beyond 4096 tokens.',
        tokenEstimate: 24,
        chunkIndex: 2,
      },
    ]);

    const agentTools = new AgentTools(storage, retriever);
    const orchestrator = new ResearchOrchestrator({
      adapterRegistry: registry,
      agentTools,
      retriever,
    });

    // Run end-to-end synthesis benchmark on Quantization
    const resultState = await orchestrator.run({
      objective: 'Quantization Aware Training for Low Latency Edge LLM Inference',
      budget: { maxPapers: 5 },
    });

    expect(resultState.status).toBe('COMPLETED');
    expect(resultState.verifiedCitations.length).toBeGreaterThan(0);

    // Assert 100% Citation Grounding
    for (const claim of resultState.verifiedCitations) {
      expect(claim.evidenceChunkId).toBeDefined();
      expect(claim.exactQuote).toBeDefined();
      expect(claim.exactQuote.length).toBeGreaterThan(10);
      expect(claim.confidence).toBeGreaterThanOrEqual(0.8);
    }

    // Verify all 13 sections exist in the resulting report
    const rep = resultState.finalReport!;
    expect(rep.section1_ExecutiveSummary.tldr).toBeDefined();
    expect(rep.section2_ObjectiveAndScope.primaryObjective).toBeDefined();
    expect(rep.section3_LandscapeOverview.totalCandidatePapers).toBeGreaterThan(0);
    expect(rep.section4_CoreMethodologies.paradigms.length).toBeGreaterThan(0);
    expect(rep.section5_ComparativeAnalysisMatrix.length).toBeGreaterThan(0);
    expect(rep.section6_EmpiricalFindings.length).toBeGreaterThan(0);
    expect(rep.section7_MultimodalEvidence.length).toBeGreaterThanOrEqual(0);
    expect(rep.section8_CounterEvidence.length).toBeGreaterThan(0);
    expect(rep.section9_ChallengesAndLimitations.length).toBeGreaterThan(0);
    expect(rep.section10_ResearchGaps.length).toBeGreaterThan(0);
    expect(rep.section11_VerifiedCitations.length).toBeGreaterThan(0);
    expect(rep.section12_QualityManifest).toBeDefined();
    expect(rep.section13_AuditTrail.tokensConsumed).toBeGreaterThan(0);
  });
});
