import React from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, GitFork, ExternalLink, Columns } from 'lucide-react';
import type { Paper } from '../../types/paper';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useComparisonStore } from '../../store/useComparisonStore';
import styles from './PaperRow.module.css';

interface PaperRowProps {
  paper: Paper;
}

export const PaperRow: React.FC<PaperRowProps> = ({ paper }) => {
  const { isSaved, savePaper, removePaper } = useLibraryStore();
  const { selectedPapers, addPaper, removePaper: removeFromCompare } = useComparisonStore();

  const saved = isSaved(paper.id);
  const isCompared = selectedPapers.some((p) => p.id === paper.id);

  const toggleSave = () => {
    if (saved) {
      removePaper(paper.id);
    } else {
      savePaper(paper);
    }
  };

  const toggleCompare = () => {
    if (isCompared) {
      removeFromCompare(paper.id);
    } else {
      addPaper(paper);
    }
  };

  const displayAuthors =
    paper.authors && paper.authors.length > 0
      ? paper.authors.slice(0, 3).join(', ') + (paper.authors.length > 3 ? ' et al.' : '')
      : 'Unknown Authors';

  const similarityScore = paper.similarity ? Math.round(paper.similarity * 100) / 100 : null;

  return (
    <article className={styles.row}>
      <div className={styles.header}>
        <Link to={`/papers/${paper.id}`} state={{ paper }} className={styles.title}>
          {paper.title}
        </Link>
        <span className={styles.sourceBadge}>{paper.source || 'ArXiv'}</span>
      </div>

      <div className={styles.metaRow}>
        <span className={styles.authors}>{displayAuthors}</span>
        {paper.year && <span>•</span>}
        {paper.year && <span>{paper.year}</span>}
        {paper.doi && <span>•</span>}
        {paper.doi && <span className="mono-text">{paper.doi}</span>}
      </div>

      {paper.abstract && <p className={styles.abstract}>{paper.abstract}</p>}

      <div className={styles.footer}>
        <div className={styles.relevanceContainer}>
          {similarityScore !== null && (
            <>
              <span>Relevance {similarityScore}</span>
              <div className={styles.relevanceBar}>
                <div
                  className={styles.relevanceFill}
                  style={{ width: `${Math.min(similarityScore * 100, 100)}%` }}
                />
              </div>
            </>
          )}
        </div>

        <div className={styles.actions}>
          <button
            className={`${styles.iconBtn} ${isCompared ? styles.savedActive : ''}`}
            onClick={toggleCompare}
            title="Add to Paper Intelligence comparison"
          >
            <Columns size={14} />
            <span>{isCompared ? 'Comparing' : 'Compare'}</span>
          </button>

          <Link
            to={`/connections/${paper.id}`}
            className={styles.iconBtn}
            title="Explore relationship graph"
          >
            <GitFork size={14} />
            <span>Connections</span>
          </Link>

          {paper.url && (
            <a
              href={paper.url}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.iconBtn}
              title="Open external source"
            >
              <ExternalLink size={14} />
            </a>
          )}

          <button
            className={`${styles.iconBtn} ${saved ? styles.savedActive : ''}`}
            onClick={toggleSave}
            title={saved ? 'Remove from Library' : 'Save to Library'}
          >
            <Bookmark size={14} fill={saved ? 'currentColor' : 'none'} />
            <span>{saved ? 'Saved' : 'Save'}</span>
          </button>
        </div>
      </div>
    </article>
  );
};
