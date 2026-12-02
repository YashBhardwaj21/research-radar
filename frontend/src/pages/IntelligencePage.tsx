import React, { useState } from 'react';
import { X, Plus, BookOpen, Sparkles, Download, Layers, ShieldAlert, Compass } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useComparisonStore } from '../store/useComparisonStore';
import { reportService, type ReportGenerationResponse } from '../services/reportService';
import styles from './IntelligencePage.module.css';

export const IntelligencePage: React.FC = () => {
  const location = useLocation();
  const { selectedPapers, removePaper } = useComparisonStore();
  const [activeTab, setActiveTab] = useState<'matrix' | 'synthesis'>('synthesis');
  const [objectiveInput, setObjectiveInput] = useState<string>(
    (location.state as any)?.objective || ''
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportResult, setReportResult] = useState<ReportGenerationResponse | null>(null);
  const [inferenceMode, setInferenceMode] = useState<'PRIVATE_LOCAL' | 'CLOUD_ASSISTED'>('PRIVATE_LOCAL');
  const [reportFeedbackSent, setReportFeedbackSent] = useState<string | null>(null);
  const [flaggedClaims, setFlaggedClaims] = useState<Set<string>>(new Set());

  const handleGenerateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!objectiveInput.trim()) return;

    setLoading(true);
    setError(null);
    setReportFeedbackSent(null);

    try {
      const response = await reportService.generateReport({
        objective: objectiveInput.trim(),
        dataClassification: inferenceMode === 'PRIVATE_LOCAL' ? 'PRIVATE_UPLOAD' : 'PUBLIC_SOURCE',
        budget: { maxPapers: 6 },
      });
      setReportResult(response);
    } catch (err: any) {
      setError(err.message || 'Failed to synthesize research literature.');
    } finally {
      setLoading(false);
    }
  };

  const handleReportFeedback = async (rating: 'HELPFUL' | 'PARTIALLY_HELPFUL' | 'NOT_USEFUL') => {
    if (!reportResult) return;
    try {
      await reportService.submitReportFeedback({
        runId: reportResult.runId,
        rating,
      });
      setReportFeedbackSent(rating);
    } catch {
      // Graceful error ignore
    }
  };

  const handleClaimFeedback = async (claimId: string) => {
    if (!reportResult) return;
    try {
      await reportService.submitClaimFeedback({
        runId: reportResult.runId,
        claimId,
        feedbackType: 'UNSUPPORTED_CITATION',
      });
      setFlaggedClaims((prev) => new Set(prev).add(claimId));
    } catch {
      // Graceful error ignore
    }
  };

  const report = reportResult?.report;

  return (
    <div className={styles.intelligenceContainer}>
      <div>
        <h1 style={{ fontSize: '26px' }}>Paper Intelligence</h1>
        <p className="subtle-caption">
          Autonomous literature synthesis, multi-paper matrix comparisons, and grounded evidence analysis.
        </p>
      </div>

      <div className={styles.tabs}>
        <button
          className={`${styles.tabButton} ${activeTab === 'synthesis' ? styles.tabButtonActive : ''}`}
          onClick={() => setActiveTab('synthesis')}
        >
          <Sparkles size={14} style={{ display: 'inline', marginRight: '6px' }} />
          Autonomous Synthesis Reports
        </button>
        <button
          className={`${styles.tabButton} ${activeTab === 'matrix' ? styles.tabButtonActive : ''}`}
          onClick={() => setActiveTab('matrix')}
        >
          <Layers size={14} style={{ display: 'inline', marginRight: '6px' }} />
          Comparative Matrix ({selectedPapers.length})
        </button>
      </div>

      {activeTab === 'synthesis' && (
        <>
          <div className={styles.generatorBox}>
            <div style={{ display: 'flex', gap: '16px', alignItems: 'center', marginBottom: '12px', fontSize: '13px' }}>
              <span style={{ fontWeight: 500, color: 'var(--ink-secondary)' }}>Inference Mode:</span>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="inferenceMode"
                  value="PRIVATE_LOCAL"
                  checked={inferenceMode === 'PRIVATE_LOCAL'}
                  onChange={() => setInferenceMode('PRIVATE_LOCAL')}
                />
                Private Mode (Local Inference only)
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="inferenceMode"
                  value="CLOUD_ASSISTED"
                  checked={inferenceMode === 'CLOUD_ASSISTED'}
                  onChange={() => setInferenceMode('CLOUD_ASSISTED')}
                />
                Cloud-Assisted (Public Sources only)
              </label>
            </div>

            <form onSubmit={handleGenerateReport} className={styles.inputRow}>
              <input
                type="text"
                placeholder="Enter research objective or scientific investigation goal (e.g. 'Sparse Attention Architectures in Neural Language Models')..."
                value={objectiveInput}
                onChange={(e) => setObjectiveInput(e.target.value)}
                className={styles.objectiveInput}
                disabled={loading}
              />
              <button
                type="submit"
                disabled={loading || !objectiveInput.trim()}
                className={styles.generateButton}
              >
                <Sparkles size={16} />
                {loading ? 'Synthesizing Literature...' : 'Synthesize Literature'}
              </button>
            </form>

            {loading && (
              <div style={{ marginTop: '16px', padding: '16px', background: 'var(--surface-sunken)', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontWeight: 600, fontSize: '13.5px', marginBottom: '8px' }}>Research activity</div>
                <ul style={{ margin: 0, paddingLeft: '20px', fontSize: '13px', color: 'var(--ink-secondary)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <li>Searching scholarly sources</li>
                  <li>Reviewing candidate papers</li>
                  <li>Processing selected papers</li>
                  <li>Checking evidence and citations</li>
                  <li>Assembling verified findings</li>
                </ul>
              </div>
            )}

            {error && <div style={{ color: 'var(--accent-negative)', fontSize: '13px', marginTop: '10px' }}>{error}</div>}
          </div>

          {report && (
            <div>
              <div className={styles.reportHeader}>
                <div>
                  <h2 style={{ fontSize: '20px', marginBottom: '4px' }}>{report.objective}</h2>
                  <span style={{ fontSize: '12px', color: 'var(--ink-tertiary)' }}>
                    Run ID: {report.runId} • Generated {new Date(report.generatedAt).toLocaleString()}
                  </span>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '10px' }}>
                    <span style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>Report feedback:</span>
                    <button
                      type="button"
                      onClick={() => handleReportFeedback('HELPFUL')}
                      style={{ fontSize: '11.5px', padding: '3px 8px', borderRadius: '4px', border: '1px solid var(--border-subtle)', background: reportFeedbackSent === 'HELPFUL' ? 'var(--accent-positive-subtle)' : 'var(--surface-raised)', cursor: 'pointer' }}
                    >
                      Helpful
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReportFeedback('PARTIALLY_HELPFUL')}
                      style={{ fontSize: '11.5px', padding: '3px 8px', borderRadius: '4px', border: '1px solid var(--border-subtle)', background: reportFeedbackSent === 'PARTIALLY_HELPFUL' ? 'var(--accent-primary-subtle)' : 'var(--surface-raised)', cursor: 'pointer' }}
                    >
                      Partially helpful
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReportFeedback('NOT_USEFUL')}
                      style={{ fontSize: '11.5px', padding: '3px 8px', borderRadius: '4px', border: '1px solid var(--border-subtle)', background: reportFeedbackSent === 'NOT_USEFUL' ? 'var(--accent-negative-subtle)' : 'var(--surface-raised)', cursor: 'pointer' }}
                    >
                      Not useful
                    </button>
                  </div>
                </div>

                {reportResult?.reportId && (
                  <div className={styles.exportGroup}>
                    <a
                      href={reportService.getExportUrl(reportResult.reportId, 'markdown')}
                      download
                      className={styles.exportBtn}
                    >
                      <Download size={13} /> Markdown
                    </a>
                    <a
                      href={reportService.getExportUrl(reportResult.reportId, 'json')}
                      download
                      className={styles.exportBtn}
                    >
                      <Download size={13} /> JSON
                    </a>
                  </div>
                )}
              </div>

              {/* Section 1: Executive Summary */}
              <div className={styles.sectionCard}>
                <div className={styles.sectionTitle}>1. Executive Summary</div>
                <div className={styles.tldrBox}>
                  <strong>TL;DR:</strong> {report.section1_ExecutiveSummary?.tldr}
                </div>
                <p>{report.section1_ExecutiveSummary?.synthesisNarrative}</p>
                <ul style={{ paddingLeft: '20px', marginTop: '10px' }}>
                  {report.section1_ExecutiveSummary?.keyTakeaways?.map((takeaway: string, idx: number) => (
                    <li key={idx} style={{ marginBottom: '6px' }}>
                      {takeaway}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Section 2: Objective & Scope */}
              <div className={styles.sectionCard}>
                <div className={styles.sectionTitle}>2. Objective & Scope</div>
                <p><strong>Primary Goal:</strong> {report.section2_ObjectiveAndScope?.primaryObjective}</p>
                <h4 style={{ fontSize: '13.5px', marginTop: '12px', marginBottom: '6px' }}>Sub-Questions Investigated:</h4>
                <ol style={{ paddingLeft: '20px' }}>
                  {report.section2_ObjectiveAndScope?.subQuestions?.map((sq: string, idx: number) => (
                    <li key={idx} style={{ marginBottom: '4px' }}>{sq}</li>
                  ))}
                </ol>
              </div>

              {/* Section 5: Comparative Matrix */}
              {report.section5_ComparativeAnalysisMatrix?.length > 0 && (
                <div className={styles.sectionCard}>
                  <div className={styles.sectionTitle}>5. Comparative Analysis Matrix</div>
                  {report.section5_ComparativeAnalysisMatrix.map((comp: any, idx: number) => (
                    <div key={idx} style={{ marginBottom: '16px' }}>
                      <h4 style={{ fontSize: '14px', marginBottom: '8px' }}>{comp.dimension}</h4>
                      <div className={styles.gridCards}>
                        {comp.papers.map((p: any, pIdx: number) => (
                          <div key={pIdx} className={styles.itemCard}>
                            <div className={styles.itemCardTitle}>{p.paperTitle}</div>
                            <div style={{ fontSize: '12.5px', marginBottom: '6px' }}>
                              <strong>Approach:</strong> {p.approach}
                            </div>
                            <div style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>
                              <div><strong>Strengths:</strong> {p.strengths?.join(', ')}</div>
                              <div><strong>Weaknesses:</strong> {p.weaknesses?.join(', ')}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Section 7: Multimodal Visual Evidence */}
              {report.section7_MultimodalEvidence?.length > 0 && (
                <div className={styles.sectionCard}>
                  <div className={styles.sectionTitle}>7. Multimodal Visual Evidence</div>
                  <div className={styles.gridCards}>
                    {report.section7_MultimodalEvidence.map((mm: any, idx: number) => (
                      <div key={idx} className={styles.itemCard}>
                        <div className={styles.itemCardTitle}>{mm.label} [{mm.type.toUpperCase()}]</div>
                        <p style={{ fontSize: '12.5px', color: 'var(--ink-secondary)', marginBottom: '8px' }}>{mm.caption}</p>
                        <div style={{ fontSize: '12.5px', background: 'var(--surface-card)', padding: '8px', borderRadius: '4px' }}>
                          <strong>Visual Analysis:</strong> {mm.analysis}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Section 8: Contradictions & Counter-Evidence */}
              {report.section8_CounterEvidence?.length > 0 && (
                <div className={styles.sectionCard}>
                  <div className={styles.sectionTitle}>
                    <ShieldAlert size={16} color="var(--accent-negative)" /> 8. Contradictions & Counter-Evidence
                  </div>
                  <div className={styles.gridCards}>
                    {report.section8_CounterEvidence.map((ce: any, idx: number) => (
                      <div key={idx} className={styles.itemCard}>
                        <div style={{ fontSize: '12.5px', marginBottom: '6px' }}>
                          <strong>Claim:</strong> {ce.findingStatement}
                        </div>
                        <div className={styles.quoteBox}>"{ce.counterClaim}"</div>
                        <div style={{ fontSize: '12px', color: 'var(--ink-tertiary)', marginTop: '6px' }}>
                          Opposing Source: {ce.opposingPaperTitle} ({ce.severity})
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Section 10: Formulated Research Gaps */}
              {report.section10_ResearchGaps?.length > 0 && (
                <div className={styles.sectionCard}>
                  <div className={styles.sectionTitle}>
                    <Compass size={16} color="var(--accent-primary)" /> 10. Formulated Research Gaps
                  </div>
                  <div className={styles.gridCards}>
                    {report.section10_ResearchGaps.map((gap: any, idx: number) => (
                      <div key={idx} className={styles.itemCard}>
                        <div className={styles.itemCardTitle}>{gap.title}</div>
                        <p style={{ fontSize: '13px', marginBottom: '8px' }}>{gap.description}</p>
                        <div style={{ fontSize: '12.5px' }}>
                          <strong>Suggested Direction:</strong> {gap.suggestedMethodology}
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--accent-primary)', marginTop: '6px' }}>
                          Feasibility Score: {(gap.feasibilityScore * 100).toFixed(0)}%
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Section 11: Grounded Bibliographic Citations */}
              {report.section11_VerifiedCitations?.length > 0 && (
                <div className={styles.sectionCard}>
                  <div className={styles.sectionTitle}>11. Verified Grounded Citations</div>
                  <ul style={{ listStyle: 'none', padding: 0 }}>
                    {report.section11_VerifiedCitations.map((claim: any, idx: number) => (
                      <li key={idx} style={{ marginBottom: '12px', paddingBottom: '12px', borderBottom: '1px solid var(--border-subtle)' }}>
                        <div style={{ fontSize: '13.5px', fontWeight: 500, marginBottom: '4px' }}>
                          [{claim.claimId}] {claim.statement}
                        </div>
                        <div className={styles.quoteBox}>"{claim.exactQuote}"</div>
                        <div style={{ fontSize: '12px', color: 'var(--ink-tertiary)' }}>
                          Source: {claim.paperTitle} • Chunk: {claim.evidenceChunkId} • Confidence: {(claim.confidence * 100).toFixed(0)}%
                        </div>
                        <button
                          type="button"
                          onClick={() => handleClaimFeedback(claim.claimId)}
                          style={{
                            fontSize: '11px',
                            marginTop: '6px',
                            padding: '2px 8px',
                            borderRadius: '3px',
                            border: '1px solid var(--border-subtle)',
                            background: flaggedClaims.has(claim.claimId) ? 'var(--accent-negative-subtle)' : 'transparent',
                            cursor: 'pointer',
                            color: flaggedClaims.has(claim.claimId) ? 'var(--accent-negative)' : 'var(--ink-tertiary)',
                          }}
                        >
                          {flaggedClaims.has(claim.claimId) ? 'Flagged for review' : 'Flag citation issue'}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {activeTab === 'matrix' && (
        <>
          <div className={styles.tray}>
            <span className={styles.trayTitle}>Comparing ({selectedPapers.length}/4 papers):</span>

            {selectedPapers.map((paper) => (
              <div key={paper.id} className={styles.paperChip}>
                <span>{paper.title.slice(0, 32)}...</span>
                <X size={13} className={styles.removeChip} onClick={() => removePaper(paper.id)} />
              </div>
            ))}

            {selectedPapers.length === 0 && (
              <span style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>
                No papers selected. Click "Compare" on papers in Discover or Library.
              </span>
            )}

            <Link
              to="/discover"
              style={{
                marginLeft: 'auto',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '12.5px',
                color: 'var(--accent-primary)',
              }}
            >
              <Plus size={14} /> Add from Discover
            </Link>
          </div>

          {selectedPapers.length >= 2 ? (
            <table className={styles.matrixTable}>
              <thead>
                <tr>
                  <th className={`${styles.matrixTh} ${styles.aspectLabel}`}>Aspect</th>
                  {selectedPapers.map((paper) => (
                    <th key={paper.id} className={styles.matrixTh}>
                      {paper.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className={`${styles.matrixTd} ${styles.aspectLabel}`}>Source & Year</td>
                  {selectedPapers.map((paper) => (
                    <td key={paper.id} className={styles.matrixTd}>
                      {paper.source} {paper.year ? `(${paper.year})` : ''}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className={`${styles.matrixTd} ${styles.aspectLabel}`}>Authors</td>
                  {selectedPapers.map((paper) => (
                    <td key={paper.id} className={styles.matrixTd}>
                      {paper.authors?.join(', ') || 'N/A'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className={`${styles.matrixTd} ${styles.aspectLabel}`}>Abstract</td>
                  {selectedPapers.map((paper) => (
                    <td key={paper.id} className={styles.matrixTd}>
                      {paper.abstract || 'No abstract available.'}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          ) : (
            <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--ink-secondary)' }}>
              <BookOpen size={32} style={{ marginBottom: '12px', color: 'var(--ink-tertiary)' }} />
              <p>Please select at least 2 papers to view the comparative research matrix.</p>
            </div>
          )}
        </>
      )}
    </div>
  );
};
