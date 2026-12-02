import { test, expect } from '@playwright/test';
import Fastify from 'fastify';
import { intelligenceRoutes } from '../../src/api/intelligence';
import { exportRoutes } from '../../src/api/export';
import { PaperNotFoundError, CitationGraphService } from '../../src/intelligence/CitationGraphService';
import { DeduplicationService } from '../../src/discovery/ranking/DeduplicationService';
import { ResultFusionService } from '../../src/discovery/ranking/ResultFusionService';
import { AdapterRegistry } from '../../src/discovery/AdapterRegistry';
import { NormalizedPaper } from '../../src/discovery/contracts/NormalizedPaper';

test.describe('API Contracts & Discovery Architecture Verification', () => {
  let app: ReturnType<typeof Fastify>;

  test.beforeAll(async () => {
    app = Fastify({ logger: false });

    // Mock CitationGraphService to test Fastify HTTP serialization & contract behavior deterministically
    const mockCitationGraph = {
      getCitations: async (paperId: string, _direction?: any) => {
        if (paperId === 'nonexistent-paper-id-999') {
          throw new PaperNotFoundError(paperId);
        }
        return [
          {
            id: 'cited-1',
            title: 'Sample Cited Paper',
            doi: '10.1000/182',
            year: 2021,
            source: 'arxiv',
          },
        ];
      },
      getNetwork: async (paperId: string, depth = 1) => {
        if (paperId === 'nonexistent-paper-id-999') {
          throw new PaperNotFoundError(paperId);
        }
        return {
          rootPaperId: paperId,
          nodes: [
            { id: paperId, title: 'Seed Paper', doi: null, year: 2022, source: 'openalex' },
            { id: 'neighbor-1', title: 'Neighbor Paper', doi: null, year: 2023, source: 'arxiv' },
          ],
          edges: [
            { id: 'e1', source: paperId, target: 'neighbor-1', relationship: 'cites' as const, directed: true },
          ],
          truncated: false,
        };
      },
    } as unknown as CitationGraphService;

    await app.register(intelligenceRoutes, { citationGraph: mockCitationGraph });
    await app.register(exportRoutes);
    await app.ready();
  });

  test.afterAll(async () => {
    await app.close();
  });

  test('GET /api/paper/:paperId/citations returns 404 for nonexistent paper', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/paper/nonexistent-paper-id-999/citations',
    });

    expect(res.statusCode).toBe(404);
    const body = JSON.parse(res.body);
    expect(body.error).toContain('not found');
  });

  test('GET /api/paper/:paperId/citations returns 200 with envelope for valid paper', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/paper/valid-paper-123/citations?direction=cited_by',
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.paperId).toBe('valid-paper-123');
    expect(body.direction).toBe('cited_by');
    expect(body.count).toBe(1);
    expect(body.citations).toHaveLength(1);
    expect(body.citations[0].id).toBe('cited-1');
  });

  test('GET /api/paper/:paperId/citations validates direction parameter', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/paper/paper-123/citations?direction=invalid_direction',
    });

    // Fastify schema validation fails with 400 on invalid enum
    expect(res.statusCode).toBe(400);
  });

  test('GET /api/paper/:paperId/network validates depth bounds (rejects depth > 2)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/paper/paper-123/network?depth=5',
    });

    expect(res.statusCode).toBe(400);
  });

  test('GET /api/paper/:paperId/network returns graph structure with edge relationships', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/paper/valid-paper-123/network?depth=1',
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.rootPaperId).toBe('valid-paper-123');
    expect(body.nodes).toHaveLength(2);
    expect(body.edges).toHaveLength(1);
    expect(body.edges[0].relationship).toBe('cites');
    expect(body.edges[0].directed).toBe(true);
    expect(body.truncated).toBe(false);
  });

  test('POST /api/export rejects invalid format with 400 Bad Request', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/export',
      payload: {
        format: 'invalid_format',
      },
    });

    expect(res.statusCode).toBe(400);
  });

  test('DeduplicationService resolves duplicates by DOI, PMID, arXiv, and retains provenance', () => {
    const paperA: NormalizedPaper = {
      id: 'oa-1',
      title: 'Deep Residual Learning for Image Recognition',
      abstract: 'Abstract A',
      doi: '10.1109/cvpr.2016.90',
      url: 'https://openalex.org/W1',
      year: 2016,
      source: 'openalex',
      sources: ['openalex'],
      authors: ['Kaiming He'],
      externalIds: { doi: '10.1109/cvpr.2016.90', openalex: 'W1' },
    };

    const paperB: NormalizedPaper = {
      id: 'arxiv-1512.03385',
      title: 'Deep Residual Learning for Image Recognition',
      abstract: 'Abstract B',
      doi: '10.1109/CVPR.2016.90',
      url: 'https://arxiv.org/abs/1512.03385',
      year: 2015,
      source: 'arxiv',
      sources: ['arxiv'],
      authors: ['Kaiming He'],
      externalIds: { doi: '10.1109/cvpr.2016.90', arxiv: '1512.03385' },
    };

    expect(DeduplicationService.areDuplicates(paperA, paperB)).toBe(true);

    const merged = DeduplicationService.merge(paperA, paperB);
    expect(merged.sources).toContain('openalex');
    expect(merged.sources).toContain('arxiv');
    expect(merged.externalIds?.arxiv).toBe('1512.03385');
    expect(merged.externalIds?.openalex).toBe('W1');
  });

  test('ResultFusionService calculates deterministic Reciprocal Rank Fusion (RRF)', () => {
    const fusion = new ResultFusionService(60);

    const paper1Arxiv: NormalizedPaper = {
      id: 'p1-arxiv',
      title: 'Attention Is All You Need',
      abstract: null,
      doi: '10.5555/transformer',
      url: '',
      year: 2017,
      source: 'arxiv',
      sources: ['arxiv'],
      authors: ['Ashish Vaswani'],
    };

    const paper1OpenAlex: NormalizedPaper = {
      id: 'p1-oa',
      title: 'Attention Is All You Need',
      abstract: null,
      doi: '10.5555/transformer',
      url: '',
      year: 2017,
      source: 'openalex',
      sources: ['openalex'],
      authors: ['Ashish Vaswani'],
    };

    const paper2: NormalizedPaper = {
      id: 'p2',
      title: 'BERT: Pre-training of Deep Bidirectional Transformers',
      abstract: null,
      doi: '10.5555/bert',
      url: '',
      year: 2018,
      source: 'openalex',
      sources: ['openalex'],
      authors: ['Jacob Devlin'],
    };

    const results = [
      { provider: 'arxiv', papers: [paper1Arxiv, paper2] },
      { provider: 'openalex', papers: [paper1OpenAlex] },
    ];

    const fused = fusion.fuse(results);

    expect(fused.length).toBe(2);
    // paper1 was rank 1 in both providers; paper2 was rank 2 in one provider
    expect(fused[0].doi).toBe('10.5555/transformer');
    expect(fused[0].rrfScore).toBeGreaterThan(fused[1].rrfScore!);
    expect(fused[0].sources).toContain('arxiv');
    expect(fused[0].sources).toContain('openalex');
  });

  test('AdapterRegistry manages canonical adapters and exposes unified interface', () => {
    const registry = new AdapterRegistry();
    const adapters = registry.getAllAdapters();
    expect(adapters.length).toBe(4);

    expect(registry.getAdapter('openalex')).toBeDefined();
    expect(registry.getAdapter('arxiv')).toBeDefined();
    expect(registry.getAdapter('pubmed')).toBeDefined();
    expect(registry.getAdapter('semanticscholar')).toBeDefined();
  });
});
