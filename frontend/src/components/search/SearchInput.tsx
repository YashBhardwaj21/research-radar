import React, { useRef, useEffect } from 'react';
import { Search, X, Loader2 } from 'lucide-react';
import styles from './SearchInput.module.css';

interface SearchInputProps {
  value: string;
  onChange: (val: string) => void;
  onSubmit: () => void;
  suggestions?: string[];
  isLoading?: boolean;
}

export const SearchInput: React.FC<SearchInputProps> = ({
  value,
  onChange,
  onSubmit,
  suggestions = [],
  isLoading = false,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  // Keyboard shortcut: '/' to focus
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement !== inputRef.current) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      onSubmit();
    }
  };

  return (
    <div className={styles.searchContainer}>
      <div className={styles.inputWrapper}>
        <Search className={styles.searchIcon} strokeWidth={2} />
        <input
          ref={inputRef}
          type="text"
          className={styles.input}
          placeholder="Search research papers, topics, authors... (Press '/' to focus)"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        {isLoading && <Loader2 className="animate-spin text-muted" size={16} />}
        {value && !isLoading && (
          <button
            className={styles.clearButton}
            onClick={() => onChange('')}
            aria-label="Clear input"
          >
            <X size={15} />
          </button>
        )}
        <button className={styles.submitButton} onClick={onSubmit}>
          Search
        </button>
      </div>

      {suggestions.length > 0 && (
        <div className={styles.suggestionsWrapper}>
          <span className={styles.suggestionLabel}>Suggested:</span>
          {suggestions.slice(0, 5).map((term) => (
            <button
              key={term}
              className={styles.suggestionPill}
              onClick={() => {
                onChange(term);
                onSubmit();
              }}
            >
              {term}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
