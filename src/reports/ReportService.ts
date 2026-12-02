import { PrismaClient } from '@prisma/client';
import { ResearchReport } from '../types/report';

export class ReportService {
  private prisma?: any;

  constructor(prisma?: any) {
    this.prisma = prisma;
  }

  /**
   * Persist report and create a new ReportVersion atomically in a single transaction.
   * Subsequent saves for the same reportId increment versionNumber while keeping prior versions immutable.
   */
  public async saveReport(
    userId: string,
    report: ResearchReport,
    existingReportId?: string
  ): Promise<string> {
    if (!this.prisma) {
      return existingReportId || report.id;
    }

    return this.prisma.$transaction(async (tx: any) => {
      if (existingReportId) {
        const latest = await tx.reportVersion.findFirst({
          where: { reportId: existingReportId },
          orderBy: { versionNumber: 'desc' },
          select: { versionNumber: true },
        });
        const nextVersion = (latest?.versionNumber || 0) + 1;

        await tx.report.update({
          where: { id: existingReportId },
          data: { topic: report.objective, status: 'COMPLETED' },
        });

        await tx.reportVersion.create({
          data: {
            reportId: existingReportId,
            versionNumber: nextVersion,
            status: 'COMPLETED',
            executiveSummary: report.section1_ExecutiveSummary.tldr,
            metadata: { ...report, version: nextVersion } as any,
            generationStartedAt: new Date(report.generatedAt),
            generationCompletedAt: new Date(),
          },
        });

        return existingReportId;
      }

      const created = await tx.report.create({
        data: {
          userId,
          topic: report.objective,
          status: 'COMPLETED',
          versions: {
            create: {
              versionNumber: report.version || 1,
              status: 'COMPLETED',
              executiveSummary: report.section1_ExecutiveSummary.tldr,
              metadata: report as any,
              generationStartedAt: new Date(report.generatedAt),
              generationCompletedAt: new Date(),
            },
          },
        },
      });

      return created.id;
    });
  }

  /**
   * Export report as structured Markdown document
   */
  public exportToMarkdown(report: ResearchReport): string {
    const lines: string[] = [];

    lines.push(`# Research Synthesis Report: ${report.objective}`);
    lines.push(`**Run ID:** \`${report.runId}\` | **Generated:** ${report.generatedAt}\n`);

    // Section 1: Executive Summary
    lines.push(`## 1. Executive Summary`);
    lines.push(`> **TL;DR:** ${report.section1_ExecutiveSummary.tldr}\n`);
    lines.push(`### Key Takeaways:`);
    for (const kt of report.section1_ExecutiveSummary.keyTakeaways) {
      lines.push(`- ${kt}`);
    }
    lines.push(`\n${report.section1_ExecutiveSummary.synthesisNarrative}\n`);

    // Section 2: Objective & Scope
    lines.push(`## 2. Objective & Scope`);
    lines.push(`**Primary Goal:** ${report.section2_ObjectiveAndScope.primaryObjective}\n`);
    lines.push(`**Sub-Questions Investigated:**`);
    for (const sq of report.section2_ObjectiveAndScope.subQuestions) {
      lines.push(`1. ${sq}`);
    }
    lines.push('');

    // Section 3: Landscape Overview
    lines.push(`## 3. Landscape Overview`);
    lines.push(`- **Total Candidates Evaluated:** ${report.section3_LandscapeOverview.totalCandidatePapers}`);
    lines.push(`- **Triaged Candidates:** ${report.section3_LandscapeOverview.triagedPapersCount}`);
    lines.push(`- **Papers Ingested & Analyzed:** ${report.section3_LandscapeOverview.synthesizedPapersCount}\n`);
    for (const cluster of report.section3_LandscapeOverview.thematicClusters) {
      lines.push(`### Theme: ${cluster.theme} (${cluster.paperCount} papers)`);
      lines.push(`${cluster.summary}\n`);
    }

    // Section 4: Core Methodologies
    lines.push(`## 4. Core Methodologies & Paradigms`);
    for (const p of report.section4_CoreMethodologies.paradigms) {
      lines.push(`- **${p.name}:** ${p.description}`);
    }
    lines.push('');

    // Section 5: Comparative Analysis Matrix
    lines.push(`## 5. Comparative Analysis Matrix`);
    for (const comp of report.section5_ComparativeAnalysisMatrix) {
      lines.push(`### Dimension: ${comp.dimension}`);
      for (const p of comp.papers) {
        lines.push(`- **${p.paperTitle}** (\`${p.paperId}\`): Approach: *${p.approach}*`);
        lines.push(`  - Strengths: ${p.strengths.join(', ')}`);
        lines.push(`  - Limitations: ${p.weaknesses.join(', ')}`);
      }
      lines.push('');
    }

    // Section 6: Empirical Findings
    lines.push(`## 6. Empirical Findings & Benchmarks`);
    for (const ef of report.section6_EmpiricalFindings) {
      lines.push(`### Metric: ${ef.metric} (${ef.benchmarkName || 'Standard Benchmark'})`);
      for (const val of ef.reportedValues) {
        lines.push(`- **${val.paperTitle}:** \`${val.value}\` ${val.notes ? `(${val.notes})` : ''}`);
      }
      lines.push('');
    }

    // Section 7: Multimodal Evidence
    lines.push(`## 7. Multimodal Evidence`);
    for (const mm of report.section7_MultimodalEvidence) {
      lines.push(`### ${mm.label} [${mm.type.toUpperCase()}]`);
      lines.push(`*Caption:* ${mm.caption}`);
      lines.push(`*Analysis:* ${mm.analysis}\n`);
    }

    // Section 8: Counter-Evidence
    lines.push(`## 8. Contradictions & Counter-Evidence`);
    for (const ce of report.section8_CounterEvidence) {
      lines.push(`- **Claim:** ${ce.findingStatement}`);
      lines.push(`  - **Counter-Finding:** ${ce.counterClaim}`);
      lines.push(`  - **Opposing Source:** ${ce.opposingPaperTitle} (\`${ce.opposingPaperId}\`)`);
      lines.push(`  - **Severity:** \`${ce.severity}\`\n`);
    }

    // Section 9: Challenges & Limitations
    lines.push(`## 9. Challenges & Limitations`);
    for (const chal of report.section9_ChallengesAndLimitations) {
      lines.push(`- **${chal.category}:** ${chal.description}`);
    }
    lines.push('');

    // Section 10: Formulated Research Gaps
    lines.push(`## 10. Formulated Research Gaps`);
    for (const gap of report.section10_ResearchGaps) {
      lines.push(`### ${gap.title}`);
      lines.push(`${gap.description}`);
      lines.push(`- **Suggested Direction:** ${gap.suggestedMethodology}`);
      lines.push(`- **Feasibility Score:** ${gap.feasibilityScore}\n`);
    }

    // Section 11: Grounded Bibliographic Citations
    lines.push(`## 11. Verified Bibliographic Citations & Grounded Claims`);
    for (const vc of report.section11_VerifiedCitations) {
      lines.push(`- **[${vc.claimId}]** ${vc.statement}`);
      lines.push(`  - *Source Paper:* ${vc.paperTitle} (\`${vc.paperId}\`)`);
      lines.push(`  - *Exact Quote:* "${vc.exactQuote}" (Confidence: ${vc.confidence})\n`);
    }

    // Section 12: Quality Manifest
    lines.push(`## 12. Acquisition & Processing Quality Manifest`);
    lines.push(`- Overall Coverage Ratio: ${(report.section12_QualityManifest.overallCoverageRatio * 100).toFixed(1)}%`);
    lines.push(`- Unparsed References: ${report.section12_QualityManifest.unparsedReferencesCount}\n`);

    // Section 13: Audit & Provenance Trail
    lines.push(`## 13. Audit & Provenance Trail`);
    lines.push(`- Planner: \`${report.section13_AuditTrail.modelPlanner}\``);
    lines.push(`- Synthesizer: \`${report.section13_AuditTrail.modelSynthesizer}\``);
    lines.push(`- Tokens Consumed: ${report.section13_AuditTrail.tokensConsumed}`);
    lines.push(`- Execution Duration: ${report.section13_AuditTrail.executionDurationMs} ms\n`);

    return lines.join('\n');
  }
}
