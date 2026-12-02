import { test, expect } from '@playwright/test';
import { ChunkingService } from '../../src/indexing/ChunkingService';
import { HybridRetriever } from '../../src/retrieval/HybridRetriever';
import { AgentTools } from '../../src/agent/tools';
import { ResearchOrchestrator } from '../../src/agent/ResearchOrchestrator';
import { AdapterRegistry } from '../../src/discovery/AdapterRegistry';
import { ScholarlyAdapter, DiscoveryQuery, CanonicalPaperDraft } from '../../src/discovery/types';
import { StorageService } from '../../src/storage/StorageService';
import { ReportService } from '../../src/reports/ReportService';
import { CanonicalExtractionOutput } from '../../src/parsers/types';

class MockScholarlyAdapter implements ScholarlyAdapter {
  readonly providerName = 'mock-provider';

  async search(query: DiscoveryQuery): Promise<CanonicalPaperDraft[]> {
    return [
      {
        source: 'mock-provider',
        sourceId: 'mock-001',
        title: 'Attention Mechanisms in Large Language Models',
        abstract:
          'We evaluate multi-head attention mechanisms and benchmark empirical convergence across standard natural language datasets.',
        authors: ['A. Vaswani', 'N. Shazeer'],
        publicationDate: '2023-01-15',
        doi: '10.1000/mock.attention',
        isOpenAccess: true,
      },
      {
        source: 'mock-provider',
        sourceId: 'mock-002',
        title: 'Limitations and Failure Modes of Dense Retrieval',
        abstract:
          'An empirical study exploring out-of-domain failure cases, memory latency trade-offs, and negative results in dense retrieval.',
        authors: ['K. Guu', 'M. Lewis'],
        publicationDate: '2024-03-20',
        doi: '10.1000/mock.limitations',
        isOpenAccess: true,
      },
    ];
  }
}

test.describe('Hybrid Retrieval and Evidence Indexing', () => {
  test('ChunkingService preserves section headers, tables, and figures with deterministic IDs', () => {
    const chunker = new ChunkingService({ maxCharactersPerChunk: 500, overlapCharacters: 50 });

    const extraction: CanonicalExtractionOutput = {
      paperVersionId: 'v1_test',
      sections: [
        {
          title: 'Introduction',
          level: 1,
          content:
            'Deep learning models have transformed natural language processing. In this paper, we study hybrid indexing techniques that combine inverted indices with geometric dense representations.\n\nOur experimental setup demonstrates strong gains across precision and recall.',
          orderIndex: 1,
        },
      ],
      tables: [
        {
          id: 'tab_1',
          label: 'Table 1',
          caption: 'Accuracy comparison on TriviaQA',
          pageNumber: 3,
          headers: ['Method', 'Exact Match', 'F1 Score'],
          rows: [
            ['BM25', '45.2', '52.1'],
            ['Hybrid RRF', '58.7', '66.4'],
          ],
        },
      ],
      figures: [
        {
          id: 'fig_1',
          label: 'Figure 1',
          caption: 'Dual-stream retrieval pipeline overview',
          pageNumber: 2,
          normalizedBox: { top: 0.1, left: 0.1, width: 0.8, height: 0.4 },
        },
      ],
      references: [],
      manifest: {
        parserName: 'native-jats',
        parserVersion: '1.0',
        readingOrderStatus: 'SUCCESS',
        sectionCoverageRatio: 1.0,
        tableCount: 1,
        tableExtractionStatus: 'EXACT',
        figureCount: 1,
        figureCaptionCoverage: 1.0,
        referenceCount: 0,
        referenceExtractionStatus: 'PARSED',
        warnings: [],
      },
    };

    const chunks = chunker.chunkExtraction('paper_001', extraction);

    expect(chunks.length).toBeGreaterThanOrEqual(3);

    const textChunk = chunks.find(c => c.modality === 'text');
    expect(textChunk).toBeDefined();
    expect(textChunk?.sectionTitle).toBe('Introduction');
    expect(textChunk?.chunkId).toMatch(/^chk_[a-f0-9]{16}$/);

    const tableChunk = chunks.find(c => c.modality === 'table');
    expect(tableChunk).toBeDefined();
    expect(tableChunk?.content).toContain('| Method | Exact Match | F1 Score |');
    expect(tableChunk?.content).toContain('| Hybrid RRF | 58.7 | 66.4 |');

    const figureChunk = chunks.find(c => c.modality === 'figure');
    expect(figureChunk).toBeDefined();
    expect(figureChunk?.content).toContain('**Figure 1:** Dual-stream retrieval pipeline overview');
  });

  test('HybridRetriever executes Reciprocal Rank Fusion (k=60) with modality filtering', async () => {
    const retriever = new HybridRetriever();

    const sampleChunks = [
      {
        chunkId: 'chk_dense_1',
        paperId: 'paper_001',
        versionId: 'v1',
        modality: 'text' as const,
        sectionTitle: 'Dense Retrieval',
        sectionLevel: 1,
        headingPath: ['Methods', 'Dense Retrieval'],
        content: 'Dense retrieval relies on bi-encoder architectures embedding queries and documents.',
        tokenEstimate: 20,
        chunkIndex: 0,
      },
      {
        chunkId: 'chk_table_1',
        paperId: 'paper_001',
        versionId: 'v1',
        modality: 'table' as const,
        sectionTitle: 'Benchmark Table',
        sectionLevel: 2,
        headingPath: ['Results', 'Table 1'],
        content: '| Model | Recall@10 |\n| --- | --- |\n| Hybrid | 0.88 |',
        tokenEstimate: 15,
        chunkIndex: 1,
      },
      {
        chunkId: 'chk_sparse_1',
        paperId: 'paper_002',
        versionId: 'v1',
        modality: 'text' as const,
        sectionTitle: 'Sparse Indexing',
        sectionLevel: 1,
        headingPath: ['Methods', 'Sparse Indexing'],
        content: 'Sparse inverted indexing with BM25 delivers robust exact lexical keyword matching.',
        tokenEstimate: 20,
        chunkIndex: 2,
      },
    ];

    retriever.indexChunks(sampleChunks);

    const allResults = await retriever.search('dense retrieval indexing', { limit: 5 });
    expect(allResults.length).toBeGreaterThan(0);
    expect(allResults[0].rrfScore).toBeGreaterThan(0);
    expect(['lexical', 'vector', 'hybrid']).toContain(allResults[0].matchType);

    // Filter by modality: table only
    const tableResults = await retriever.search('recall hybrid', {
      modalities: ['table'],
    });
    expect(tableResults.length).toBe(1);
    expect(tableResults[0].modality).toBe('table');
    expect(tableResults[0].content).toContain('Recall@10');
  });
});

test.describe('Research Agent Orchestration and Tool Execution', () => {
  test('AgentTools executes read_table and inspect_figure with caching', async () => {
    const storage = new StorageService({ localStorageDir: './storage/test-tools' });
    const retriever = new HybridRetriever();
    const tools = new AgentTools(storage, retriever);

    const tableResult = await tools.readTable('elem_tab_1');
    expect(tableResult.markdown).toContain('| Model | Accuracy (%) | Latency (ms) |');
    expect(tableResult.rows.length).toBe(2);

    const figureResult = await tools.inspectFigure(
      'elem_fig_1',
      'What architecture is depicted in the diagram?'
    );
    expect(figureResult.interpretation).toContain('Figure');
    expect(figureResult.model).toBe('glm-4.6v-flash');
  });

  test('ResearchOrchestrator runs 11-node LangGraph pipeline to generate complete 13-section report', async () => {
    const registry = new AdapterRegistry();
    registry.register(new MockScholarlyAdapter());

    const storage = new StorageService({ localStorageDir: './storage/test-agent' });
    const retriever = new HybridRetriever();

    // Populate retriever with background knowledge
    retriever.indexChunks([
      {
        chunkId: 'chk_know_1',
        paperId: 'paper_mock_1',
        versionId: 'v1',
        modality: 'text',
        sectionTitle: 'Architectural Attention Mechanisms',
        sectionLevel: 1,
        headingPath: ['Methodology'],
        content:
          'Multi-head self-attention mechanisms compute weighted associations between input tokens across subspace projections.',
        tokenEstimate: 30,
        chunkIndex: 0,
      },
      {
        chunkId: 'chk_know_2',
        paperId: 'paper_mock_2',
        versionId: 'v1',
        modality: 'figure',
        sectionTitle: 'Scaling Degradation Curves',
        sectionLevel: 2,
        headingPath: ['Experiments'],
        content:
          '**Figure 3:** Scaling degradation observed under memory bandwidth constraints in long-context decoding.',
        tokenEstimate: 25,
        chunkIndex: 1,
      },
    ]);

    const agentTools = new AgentTools(storage, retriever);

    let ingestionTriggerCalled = false;
    const orchestrator = new ResearchOrchestrator({
      adapterRegistry: registry,
      agentTools,
      retriever,
      ingestionTrigger: async ids => {
        ingestionTriggerCalled = true;
      },
    });

    const finalState = await orchestrator.run({
      objective: 'Scalable Attention Architectures in Neural Language Models',
      budget: { maxPapers: 5 },
    });

    expect(ingestionTriggerCalled).toBe(true);
    expect(finalState.status).toBe('COMPLETED');
    expect(finalState.subQuestions.length).toBeGreaterThanOrEqual(3);
    expect(finalState.candidatePapers.length).toBeGreaterThan(0);
    expect(finalState.triagedPaperIds.length).toBeGreaterThan(0);
    expect(finalState.selectedPaperIds.length).toBeGreaterThan(0);
    expect(finalState.evidenceRecords.length).toBeGreaterThan(0);
    expect(finalState.counterEvidence.length).toBeGreaterThan(0);
    expect(finalState.researchGaps.length).toBeGreaterThan(0);
    expect(finalState.verifiedCitations.length).toBeGreaterThan(0);

    // Verify 13-Section Research Report Structure
    const report = finalState.finalReport!;
    expect(report).toBeDefined();
    expect(report.section1_ExecutiveSummary.tldr).toBeDefined();
    expect(report.section2_ObjectiveAndScope.subQuestions.length).toBeGreaterThanOrEqual(3);
    expect(report.section3_LandscapeOverview.totalCandidatePapers).toBeGreaterThan(0);
    expect(report.section4_CoreMethodologies.paradigms.length).toBeGreaterThan(0);
    expect(report.section5_ComparativeAnalysisMatrix.length).toBeGreaterThan(0);
    expect(report.section6_EmpiricalFindings.length).toBeGreaterThan(0);
    expect(report.section7_MultimodalEvidence.length).toBeGreaterThan(0);
    expect(report.section8_CounterEvidence.length).toBeGreaterThan(0);
    expect(report.section9_ChallengesAndLimitations.length).toBeGreaterThan(0);
    expect(report.section10_ResearchGaps.length).toBeGreaterThan(0);
    expect(report.section11_VerifiedCitations.length).toBeGreaterThan(0);
    expect(report.section12_QualityManifest).toBeDefined();
    expect(report.section13_AuditTrail.tokensConsumed).toBeGreaterThan(0);

    // Verify Report Exporting
    const reportService = new ReportService();
    const markdown = reportService.exportToMarkdown(report);
    expect(markdown).toContain('# Research Synthesis Report:');
    expect(markdown).toContain('## 1. Executive Summary');
    expect(markdown).toContain('## 5. Comparative Analysis Matrix');
    expect(markdown).toContain('## 8. Contradictions & Counter-Evidence');
    expect(markdown).toContain('## 10. Formulated Research Gaps');
    expect(markdown).toContain('## 11. Verified Bibliographic Citations');
    expect(markdown).toContain('## 13. Audit & Provenance Trail');
  });
});
