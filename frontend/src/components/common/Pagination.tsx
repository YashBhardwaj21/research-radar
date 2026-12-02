import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import styles from './Pagination.module.css';

interface PaginationProps {
  page: number;
  hasMore: boolean;
  onPageChange: (newPage: number) => void;
  isLoading?: boolean;
}

export const Pagination: React.FC<PaginationProps> = ({
  page,
  hasMore,
  onPageChange,
  isLoading = false,
}) => {
  return (
    <nav className={styles.pagination} aria-label="Pagination Navigation">
      <button
        type="button"
        className={styles.pageBtn}
        disabled={page <= 1 || isLoading}
        onClick={() => onPageChange(page - 1)}
        aria-label="Previous Page"
      >
        <ChevronLeft size={15} />
        <span>Previous</span>
      </button>

      <span className={styles.pageIndicator}>Page {page}</span>

      <button
        type="button"
        className={styles.pageBtn}
        disabled={!hasMore || isLoading}
        onClick={() => onPageChange(page + 1)}
        aria-label="Next Page"
      >
        <span>Next</span>
        <ChevronRight size={15} />
      </button>
    </nav>
  );
};
