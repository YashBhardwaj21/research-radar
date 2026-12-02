import React from 'react';
import { useParams, Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bookmark,
  ExternalLink,
  FileText,
  GitFork,
  Sparkles,
  Share2
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { paperService } from '../services/paperService';
import { useLibraryStore } from '../store/useLibraryStore';
import styles from './PaperDetailsPage.module.css';

export const PaperDetailsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { isSaved, savePaper, removePaper, items } = useLibraryStore();

  // 1. Check router navigation state passed from search row
  const locationPaper = (location.state as any)?.paper;

  // 2. Check saved library items
  const libraryItem = items.find((item) => item.paper.id === id);

  // 3. Check sessionStorage cache for survival across page reloads
  const cachedSessionPaper = id ? (() => {
    try {
      const stored = sessionStorage.getItem(`paper_${id}`);
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  })() : null;

  const paper = locationPaper || libraryItem?.paper || cachedSessionPaper;

  // Cache to session storage whenever loaded
  React.useEffect(() => {
    if (paper && id) {
      try {
        sessionStorage.setItem(`paper_${id}`, JSON.stringify(paper));
      } catch {
        // Ignore quota errors
      }
    }
  }, [paper, id]);

  const saved = id ? isSaved(id) : false;

  // AI Analysis Hook
  const { data: analysis, isLoading: isAnalyzing, error: analysisError } = useQuery({
    queryKey: ['paper-analysis', paper?.id],
    queryFn: () => paperService.analyzePaper(paper!.title, paper!.abstract || ''),
    enabled: !!paper && !!paper.abstract,
    staleTime: Infinity,
  });

  const toggleSave = () => {
    if (!paper || !id) return;
    if (saved) {
      removePaper(id);
    } else {
      savePaper(paper);
    }
  };

  if (!paper) {
    return (
      <div className={styles.detailsContainer}>
        <button
          type="button"
          onClick={() => navigate(-1)}
          className={styles.backBtn}
          style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
        >
          <ArrowLeft size={14} />
          <span>Back to search results</span>
        </button>
        <div style={{ padding: '60px 0', textAlign: 'center', color: 'var(--ink-secondary)' }}>
          <p>Paper details not found in active session.</p>
          <button
            type="button"
            onClick={() => navigate(-1)}
            style={{ color: 'var(--accent-primary)', textDecoration: 'underline', marginTop: '8px', background: 'none', border: 'none', cursor: 'pointer' }}
          >
            Return to search
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.detailsContainer}>
      <button
        type="button"
        onClick={() => navigate(-1)}
        className={styles.backBtn}
        style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
      >
        <ArrowLeft size={14} />
        <span>Back to search results</span>
      </button>

      <div className={styles.twoColumnLayout}>
        <div className={styles.mainColumn}>
          <h1 className={styles.paperTitle}>{paper.title}</h1>
          <div className={styles.authorsList}>{paper.authors?.join(', ') || 'Unknown Authors'}</div>

          <div className={styles.actionRibbon}>
            <button className={styles.btnPrimary} onClick={toggleSave}>
              <Bookmark size={15} fill={saved ? 'currentColor' : 'none'} />
              <span>{saved ? 'Saved to Library' : 'Save Paper'}</span>
            </button>

            {id && (
              <Link to={`/connections/${id}`} className={styles.btnSecondary}>
                <GitFork size={15} />
                <span>Explore Connections</span>
              </Link>
            )}

            {paper.url && (
              <a
                href={paper.url}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.btnSecondary}
              >
                <ExternalLink size={15} />
                <span>Original Source</span>
              </a>
            )}

            {paper.pdfUrl && (
              <a
                href={paper.pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.btnSecondary}
              >
                <FileText size={15} />
                <span>PDF Document</span>
              </a>
            )}
          </div>

          <div className={styles.abstractBox}>
            <div className={styles.abstractHeading}>Abstract</div>
            <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
              {paper.abstract || 'No abstract available for this paper.'}
            </ReactMarkdown>
          </div>
        </div>

        <div className={styles.sidePanel}>
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <span>Metadata</span>
              <Share2 size={15} className="text-muted" />
            </div>

            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Source</span>
              <span className={styles.metaValue}>{paper.source || 'N/A'}</span>
            </div>

            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Year</span>
              <span className={styles.metaValue}>{paper.year || 'N/A'}</span>
            </div>

            {paper.doi && (
              <div className={styles.metaItem}>
                <span className={styles.metaLabel}>DOI</span>
                <span className={`${styles.metaValue} mono-text`}>{paper.doi}</span>
              </div>
            )}
          </div>

          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <span>AI Analysis</span>
              <Sparkles size={15} color="var(--accent-primary)" />
            </div>

            {isAnalyzing && (
              <div className="subtle-caption">Analyzing title and abstract...</div>
            )}

            {analysisError && (
              <div className="subtle-caption" style={{ color: 'var(--ink-tertiary)' }}>
                Analysis currently unavailable.
              </div>
            )}

            {analysis && (
              <>
                <div className={styles.aiSection}>
                  <span className={styles.aiLabel}>Summary</span>
                  <p className={styles.aiText}>{analysis.summary}</p>
                </div>

                {analysis.methodology && (
                  <div className={styles.aiSection}>
                    <span className={styles.aiLabel}>Methodology</span>
                    <p className={styles.aiText}>{analysis.methodology}</p>
                  </div>
                )}

                {analysis.limitations && (
                  <div className={styles.aiSection}>
                    <span className={styles.aiLabel}>Limitations</span>
                    <p className={styles.aiText}>{analysis.limitations}</p>
                  </div>
                )}

                {analysis.keywords && analysis.keywords.length > 0 && (
                  <div className={styles.aiSection}>
                    <span className={styles.aiLabel}>Keywords</span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' }}>
                      {analysis.keywords.map((kw) => (
                        <span key={kw} className="mono-text" style={{ background: 'var(--surface-subtle)', padding: '2px 6px', borderRadius: '3px' }}>
                          {kw}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <span className={styles.disclaimer}>
                  Generated from Title & Abstract via Ollama.
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
