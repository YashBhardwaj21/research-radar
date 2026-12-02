import { test, expect } from '@playwright/test';
import Fastify from 'fastify';
import { AIMessage, HumanMessage } from '@langchain/core/messages';
import {
  PaperAccessDeniedError,
  readPersistedTable,
  TABLE_LIMITS,
} from '../../src/agent/tools/readTable';
import { buildPaperEvidenceWorkflow } from '../../src/agent/workflows/PaperEvidenceWorkflow';
import { ReportService } from '../../src/reports/ReportService';
import { reportRoutes } from '../../src/api/reports';

test.describe('Priority 2 & 3 — PaperEvidenceWorkflow & ReportVersion Verification', () => {
  test('readPersistedTable enforces trusted-context authorization, paper ownership, multi-level headers, and bounds', async () => {
    const mockPrisma: any = {
      paperElement: {
        findUnique: async ({ where }: any) => {
          if (where.id === 'tbl-1') {
            return {
              id: 'tbl-1',
              type: 'TABLE',
              label: 'Table 1',
              caption: 'Multi-header results',
              pageNumber: 5,
              xmlId: 't1',
              sourceLocator: "//table-wrap[@id='t1']",
              paperVersion: { id: 'ver-1', paperId: 'paper-1' },
              tableDataJson: {
                headers: [
                  [{ text: 'Metric', rowSpan: 2 }, { text: 'Scores', colSpan: 2 }],
                  [{ text: 'Precision' }, { text: 'Recall' }],
                ],
                rows: Array.from({ length: 65 }, (_, i) => [`Row-${i}`, '0.90', '0.88']),
                footnotes: ['Higher is better.'],
                units: ['ratio'],
              },
            };
          }
          if (where.id === 'fig-1') {
            return {
              id: 'fig-1',
              type: 'FIGURE',
              paperVersion: { id: 'ver-1', paperId: 'paper-1' },
            };
          }
          return null;
        },
      },
    };

    // 1. User access denied
    await expect(
      readPersistedTable(
        { paperId: 'paper-1', tableId: 'tbl-1' },
        {
          prisma: mockPrisma,
          principal: { userId: 'u2', canAccessPaper: async () => false },
        }
      )
    ).rejects.toThrow(PaperAccessDeniedError);

    // 2. Wrong paperId rejected
    await expect(
      readPersistedTable(
        { paperId: 'paper-other', tableId: 'tbl-1' },
        {
          prisma: mockPrisma,
          principal: { userId: 'u1', canAccessPaper: async () => true },
        }
      )
    ).rejects.toThrow(/does not belong to paper/);

    // 3. Non-table PaperElement rejected
    await expect(
      readPersistedTable(
        { paperId: 'paper-1', tableId: 'fig-1' },
        {
          prisma: mockPrisma,
          principal: { userId: 'u1' },
        }
      )
    ).rejects.toThrow(/not found/);

    // 4. Multi-header & row limit truncation + provenance
    const res = await readPersistedTable(
      { paperId: 'paper-1', tableId: 'tbl-1', startRow: 0, maxRows: TABLE_LIMITS.MAX_ROWS },
      {
        prisma: mockPrisma,
        principal: { userId: 'u1', canAccessPaper: async () => true },
        extractionRunId: 'run-ext-1',
      }
    );
    expect(res.headers.length).toBe(2);
    expect(res.headers[0][1].colSpan).toBe(2);
    expect(res.rows.length).toBe(50);
    expect(res.totalRows).toBe(65);
    expect(res.truncated).toBe(true);
    expect(res.nextStartRow).toBe(50);
    expect(res.provenance).toEqual({
      pageNumber: 5,
      elementId: 'tbl-1',
      xmlId: 't1',
      sourceLocator: "//table-wrap[@id='t1']",
      extractionRunId: 'run-ext-1',
    });
  });

  test('PaperEvidenceWorkflow binds tools, contains ToolNode, and executes searchPaperElements -> readTable sequentially', async () => {
    let boundToolsCount = 0;
    let parallelCallsDisabled = false;
    let step = 0;

    const mockPrisma: any = {
      paperElement: {
        findMany: async () => [
          { id: 'tbl-99', type: 'TABLE', label: 'Table 2', caption: 'Ablation', pageNumber: 7, xmlId: 't2' },
        ],
        findUnique: async () => ({
          id: 'tbl-99',
          type: 'TABLE',
          label: 'Table 2',
          caption: 'Ablation',
          pageNumber: 7,
          xmlId: 't2',
          sourceLocator: "//table-wrap[@id='t2']",
          paperVersion: { id: 'v1', paperId: 'paper-abc' },
          tableDataJson: { headers: ['Variant', 'Acc'], rows: [['Full', '94.2%']] },
        }),
      },
    };

    const mockModel = {
      bindTools(tools: any[], options?: Record<string, unknown>) {
        boundToolsCount = tools.length;
        parallelCallsDisabled = options?.parallel_tool_calls === false;
        return {
          async invoke() {
            step++;
            if (step === 1) {
              return new AIMessage({
                content: '',
                tool_calls: [{ id: 'tc-1', name: 'searchPaperElements', args: { paperId: 'paper-abc', type: 'TABLE' } }],
              });
            }
            if (step === 2) {
              return new AIMessage({
                content: '',
                tool_calls: [{ id: 'tc-2', name: 'readTable', args: { paperId: 'paper-abc', tableId: 'tbl-99' } }],
              });
            }
            return new AIMessage('Table 2 (page 7) shows Full achieved 94.2% accuracy.');
          },
        };
      },
    };

    const { app, tools } = buildPaperEvidenceWorkflow({
      model: mockModel,
      prisma: mockPrisma,
      principal: { userId: 'trusted-user', canAccessPaper: async () => true },
    });

    expect(boundToolsCount).toBe(2);
    expect(parallelCallsDisabled).toBe(true);
    expect(tools.map((t) => t.name)).toEqual(['searchPaperElements', 'readTable']);

    const finalState = await app.invoke({
      paperId: 'paper-abc',
      messages: [new HumanMessage('What accuracy did Full achieve in the ablation table?')],
    });

    const lastMsg = finalState.messages[finalState.messages.length - 1];
    expect(String(lastMsg.content)).toContain('94.2%');
    expect(step).toBe(3);
  });

  test('ReportService.saveReport creates atomic ReportVersions and GET /api/reports/:id + /export serve latest version', async () => {
    const reports = new Map<string, any>();
    const versions: any[] = [];

    const mockPrisma: any = {
      $transaction: async (fn: any) => fn(mockPrisma),
      report: {
        create: async ({ data }: any) => {
          const id = 'rep-1';
          const rep = { id, userId: data.userId, topic: data.topic, status: data.status };
          reports.set(id, rep);
          versions.push({ id: 'rv-1', reportId: id, ...data.versions.create });
          return rep;
        },
        update: async ({ where, data }: any) => {
          const rep = reports.get(where.id);
          Object.assign(rep, data);
          return rep;
        },
        findUnique: async ({ where }: any) => {
          const rep = reports.get(where.id);
          if (!rep) return null;
          const sorted = versions
            .filter((v) => v.reportId === where.id)
            .sort((a, b) => b.versionNumber - a.versionNumber);
          return { ...rep, versions: sorted.slice(0, 1) };
        },
      },
      reportVersion: {
        findFirst: async ({ where }: any) => {
          const sorted = versions
            .filter((v) => v.reportId === where.reportId)
            .sort((a, b) => b.versionNumber - a.versionNumber);
          return sorted[0] || null;
        },
        create: async ({ data }: any) => {
          const row = { id: `rv-${versions.length + 1}`, ...data };
          versions.push(row);
          return row;
        },
      },
    };

    const svc = new ReportService(mockPrisma);
    const baseReport: any = {
      id: 'rep-1',
      runId: 'run-1',
      objective: 'Test Topic',
      version: 1,
      generatedAt: new Date().toISOString(),
      section1_ExecutiveSummary: { tldr: 'V1 summary', keyTakeaways: ['K1'], synthesisNarrative: 'Narrative.' },
      section2_ObjectiveAndScope: { primaryObjective: 'Test Topic', subQuestions: ['Q1'] },
      section3_LandscapeOverview: { totalCandidatePapers: 1, triagedPapersCount: 1, synthesizedPapersCount: 1, thematicClusters: [] },
      section4_CoreMethodologies: { paradigms: [] },
      section5_ComparativeAnalysisMatrix: [],
      section6_EmpiricalFindings: [],
      section7_MultimodalEvidence: [],
      section8_CounterEvidence: [],
      section9_ChallengesAndLimitations: [],
      section10_ResearchGaps: [],
      section11_VerifiedCitations: [],
      section12_QualityManifest: { overallCoverageRatio: 1, unparsedReferencesCount: 0 },
      section13_AuditTrail: { modelPlanner: 'qwen3.5:4b', modelSynthesizer: 'qwen3.5:4b', tokensConsumed: 100, executionDurationMs: 500 },
    };

    const repId = await svc.saveReport('user-1', baseReport);
    await svc.saveReport(
      'user-1',
      { ...baseReport, section1_ExecutiveSummary: { tldr: 'V2 summary', keyTakeaways: ['K2'], confidenceScore: 0.95 } },
      repId
    );

    expect(versions.length).toBe(2);
    expect(versions[0].versionNumber).toBe(1);
    expect(versions[1].versionNumber).toBe(2);

    const app = Fastify();
    await reportRoutes(app, mockPrisma);

    const getRes = await app.inject({ method: 'GET', url: `/api/reports/${repId}` });
    expect(getRes.statusCode).toBe(200);
    expect(getRes.json().version).toBe(2);

    const exportRes = await app.inject({ method: 'GET', url: `/api/reports/${repId}/export?format=markdown` });
    expect(exportRes.statusCode).toBe(200);
    expect(exportRes.body).toContain('V2 summary');
    await app.close();
  });
});
