import React from 'react';
import { getPublicationYearRange } from '../../utils/date';
import styles from './FilterRail.module.css';

interface FilterRailProps {
  source: string;
  onSourceChange: (source: string) => void;
  yearMin: number | undefined;
  onYearMinChange: (year: number | undefined) => void;
  onReset: () => void;
}

export const FilterRail: React.FC<FilterRailProps> = ({
  source,
  onSourceChange,
  yearMin,
  onYearMinChange,
  onReset,
}) => {
  const past2Years = getPublicationYearRange(2).yearFrom;
  const past5Years = getPublicationYearRange(5).yearFrom;

  return (
    <aside className={styles.filterRail}>
      <div className={styles.header}>
        <span className={styles.title}>Filters</span>
        <button type="button" className={styles.resetBtn} onClick={onReset}>
          Reset
        </button>
      </div>

      <div className={styles.section}>
        <span className={styles.sectionTitle}>Sources</span>
        <label className={styles.optionLabel}>
          <input
            type="radio"
            name="source"
            className={styles.radio}
            checked={source === ''}
            onChange={() => onSourceChange('')}
          />
          <span>All Sources</span>
        </label>
        <label className={styles.optionLabel}>
          <input
            type="radio"
            name="source"
            className={styles.radio}
            checked={source === 'arxiv'}
            onChange={() => onSourceChange('arxiv')}
          />
          <span>arXiv</span>
          <span className={styles.count}>arXiv</span>
        </label>
        <label className={styles.optionLabel}>
          <input
            type="radio"
            name="source"
            className={styles.radio}
            checked={source === 'pubmed'}
            onChange={() => onSourceChange('pubmed')}
          />
          <span>PubMed</span>
          <span className={styles.count}>MEDLINE</span>
        </label>
      </div>

      <div className={styles.section}>
        <span className={styles.sectionTitle}>Publication Year</span>
        <label className={styles.optionLabel}>
          <input
            type="radio"
            name="year"
            className={styles.radio}
            checked={yearMin === undefined}
            onChange={() => onYearMinChange(undefined)}
          />
          <span>All years</span>
        </label>
        <label className={styles.optionLabel}>
          <input
            type="radio"
            name="year"
            className={styles.radio}
            checked={yearMin === past2Years}
            onChange={() => onYearMinChange(past2Years)}
          />
          <span>Past 2 years ({past2Years}+)</span>
        </label>
        <label className={styles.optionLabel}>
          <input
            type="radio"
            name="year"
            className={styles.radio}
            checked={yearMin === past5Years}
            onChange={() => onYearMinChange(past5Years)}
          />
          <span>Past 5 years ({past5Years}+)</span>
        </label>
      </div>
    </aside>
  );
};
