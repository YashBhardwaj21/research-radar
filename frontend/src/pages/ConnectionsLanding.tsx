import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Search, ArrowRight, BookOpen } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import styles from './ConnectionsLanding.module.css';

export const ConnectionsLanding: React.FC = () => {
  const [searchInput, setSearchInput] = useState('');
  const navigate = useNavigate();
  const { items } = useLibraryStore();

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim()) {
      navigate(`/discover?q=${encodeURIComponent(searchInput.trim())}`);
    }
  };

  return (
    <div className={styles.landingContainer}>
      <div>
        <h1 style={{ fontSize: '26px' }}>Research Connections</h1>
        <p className="subtle-caption">
          Explore multi-hop relationships between scientific papers through co-authorship and semantic similarity.
        </p>
      </div>

      <div className={styles.searchCard}>
        <div className={styles.cardHeading}>Select a Paper to Explore</div>
        <p style={{ fontSize: '13.5px', color: 'var(--ink-secondary)' }}>
          To view a knowledge graph, pick a paper from your library below or search for a paper on Discover.
        </p>

        <form onSubmit={handleSearchSubmit} style={{ display: 'flex', gap: '8px' }}>
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search for a topic or paper title..."
            style={{
              flex: 1,
              padding: '8px 14px',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
              background: 'var(--surface-card)',
              fontSize: '13.5px',
            }}
          />
          <button
            type="submit"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: '#fff',
              padding: '8px 16px',
              borderRadius: '4px',
              fontSize: '13px',
              fontWeight: 500,
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <Search size={14} />
            <span>Search</span>
          </button>
        </form>
      </div>

      {items.length > 0 && (
        <div>
          <div style={{ fontSize: '14px', fontWeight: 600, marginBottom: '12px' }}>
            Saved Papers from Your Library
          </div>
          <div className={styles.recentList}>
            {items.slice(0, 5).map(({ paper }) => (
              <Link
                key={paper.id}
                to={`/connections/${paper.id}`}
                className={styles.recentItem}
              >
                <div>
                  <div className={styles.paperTitle}>{paper.title}</div>
                  <div className={styles.paperMeta}>
                    {paper.authors?.slice(0, 2).join(', ')} • {paper.source} {paper.year ? `(${paper.year})` : ''}
                  </div>
                </div>
                <div style={{ color: 'var(--accent-primary)', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '13px' }}>
                  <span>View Graph</span>
                  <ArrowRight size={14} />
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {items.length === 0 && (
        <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--ink-secondary)' }}>
          <BookOpen size={32} style={{ marginBottom: '8px', color: 'var(--ink-tertiary)' }} />
          <p>No saved papers found in your library yet.</p>
          <Link
            to="/discover"
            style={{ color: 'var(--accent-primary)', textDecoration: 'underline', marginTop: '8px', display: 'inline-block', fontSize: '13px' }}
          >
            Find a paper to explore on Discover →
          </Link>
        </div>
      )}

      <div className={styles.guideSection}>
        <div className={styles.guideTitle}>Understanding the Graph Relationships</div>
        <ul style={{ paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <li>
            <strong>Focus Paper</strong>: The paper currently at the center of the graph view.
          </li>
          <li>
            <strong>Author Connection (Green Dashed)</strong>: Papers sharing one or more contributing authors.
          </li>
          <li>
            <strong>Thematic Neighbor (Indigo Solid)</strong>: Papers with high semantic embedding similarity.
          </li>
        </ul>
      </div>
    </div>
  );
};
