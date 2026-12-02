import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Trash2, Search, FolderPlus } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { exportService } from '../services/exportService';
import type { ReadingStatus } from '../types/library';
import styles from './LibraryPage.module.css';

export const LibraryPage: React.FC = () => {
  const { items, removePaper, updateStatus } = useLibraryStore();
  const [filterQuery, setFilterQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const filteredItems = items.filter((item) => {
    const matchesQuery =
      item.paper.title.toLowerCase().includes(filterQuery.toLowerCase()) ||
      item.paper.authors.some((a) => a.toLowerCase().includes(filterQuery.toLowerCase()));

    const matchesStatus = selectedStatus === 'ALL' || item.status === selectedStatus;
    return matchesQuery && matchesStatus;
  });

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleExport = async (format: 'bibtex' | 'csv') => {
    try {
      const blob = await exportService.exportData(format, 100);
      exportService.downloadBlob(blob, `library-export.${format === 'bibtex' ? 'bib' : 'csv'}`);
      showToast(`Exported ${items.length} papers as ${format.toUpperCase()}`);
    } catch {
      showToast('Export could not be completed. The server may be temporarily unavailable.');
    }
  };

  return (
    <div className={styles.libraryLayout}>
      <aside className={styles.sidebar}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: '16px' }}>Collections</h2>
          <button type="button" title="New Collection" style={{ color: 'var(--accent-primary)', padding: '4px' }}>
            <FolderPlus size={16} />
          </button>
        </div>

        <div className={styles.collectionList} role="tablist" aria-label="Library collections">
          <button
            type="button"
            role="tab"
            aria-selected={selectedStatus === 'ALL'}
            className={`${styles.collectionItem} ${selectedStatus === 'ALL' ? styles.collectionActive : ''}`}
            onClick={() => setSelectedStatus('ALL')}
          >
            <span>All Saved Papers</span>
            <span className={styles.countBadge}>{items.length}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={selectedStatus === 'TO_READ'}
            className={`${styles.collectionItem} ${selectedStatus === 'TO_READ' ? styles.collectionActive : ''}`}
            onClick={() => setSelectedStatus('TO_READ')}
          >
            <span>To Read</span>
            <span className={styles.countBadge}>
              {items.filter((i) => i.status === 'TO_READ').length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={selectedStatus === 'IN_PROGRESS'}
            className={`${styles.collectionItem} ${selectedStatus === 'IN_PROGRESS' ? styles.collectionActive : ''}`}
            onClick={() => setSelectedStatus('IN_PROGRESS')}
          >
            <span>In Progress</span>
            <span className={styles.countBadge}>
              {items.filter((i) => i.status === 'IN_PROGRESS').length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={selectedStatus === 'FINISHED'}
            className={`${styles.collectionItem} ${selectedStatus === 'FINISHED' ? styles.collectionActive : ''}`}
            onClick={() => setSelectedStatus('FINISHED')}
          >
            <span>Finished</span>
            <span className={styles.countBadge}>
              {items.filter((i) => i.status === 'FINISHED').length}
            </span>
          </button>
        </div>
      </aside>

      <div className={styles.tableContainer}>
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            style={{
              padding: '10px 16px',
              backgroundColor: 'var(--accent-subtle)',
              borderBottom: '1px solid var(--accent-border)',
              color: 'var(--accent-primary)',
              fontSize: '13px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span>{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              style={{ fontSize: '12px', textDecoration: 'underline', color: 'inherit' }}
            >
              Dismiss
            </button>
          </div>
        )}

        <div className={styles.toolbar}>
          <div className={styles.searchBox}>
            <Search size={14} color="var(--ink-tertiary)" />
            <input
              type="text"
              placeholder="Filter library papers..."
              className={styles.searchInput}
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              aria-label="Filter library papers"
            />
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className={styles.exportBtn} onClick={() => handleExport('bibtex')}>
              <Download size={14} />
              <span>Export BibTeX</span>
            </button>
            <button type="button" className={styles.exportBtn} onClick={() => handleExport('csv')}>
              <Download size={14} />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        <table className={styles.table}>
          <thead>
            <tr>
              <th className={styles.th}>Title</th>
              <th className={styles.th}>Source</th>
              <th className={styles.th}>Year</th>
              <th className={styles.th}>Status</th>
              <th className={styles.th} style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredItems.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: '40px', textAlign: 'center', color: 'var(--ink-secondary)' }}>
                  No papers in this collection.
                </td>
              </tr>
            ) : (
              filteredItems.map(({ paper, status }) => (
                <tr key={paper.id}>
                  <td className={styles.td}>
                    <Link to={`/papers/${paper.id}`} className={styles.paperTitleLink}>
                      {paper.title}
                    </Link>
                    <div style={{ fontSize: '12px', color: 'var(--ink-secondary)', marginTop: '2px' }}>
                      {paper.authors?.slice(0, 2).join(', ') || 'Unknown Authors'}
                    </div>
                  </td>
                  <td className={styles.td}>
                    <span className="mono-text">{paper.source}</span>
                  </td>
                  <td className={styles.td}>{paper.year || '—'}</td>
                  <td className={styles.td}>
                    <select
                      className={styles.statusSelect}
                      value={status}
                      onChange={(e) => updateStatus(paper.id, e.target.value as ReadingStatus)}
                      aria-label={`Update reading status for ${paper.title}`}
                    >
                      <option value="TO_READ">To Read</option>
                      <option value="IN_PROGRESS">In Progress</option>
                      <option value="FINISHED">Finished</option>
                      <option value="FAVORITE">Favorite</option>
                    </select>
                  </td>
                  <td className={styles.td} style={{ textAlign: 'right' }}>
                    <button
                      type="button"
                      onClick={() => removePaper(paper.id)}
                      style={{ color: 'var(--ink-tertiary)', padding: '4px' }}
                      title="Remove from Library"
                      aria-label={`Remove ${paper.title} from Library`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
