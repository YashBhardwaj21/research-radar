import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { SearchInput } from '../components/search/SearchInput';
import { FilterRail } from '../components/search/FilterRail';
import { PaperRow } from '../components/search/PaperRow';
import { Pagination } from '../components/common/Pagination';
import { searchService } from '../services/searchService';
import { useDebounce } from '../hooks/useDebounce';
import styles from './DiscoverPage.module.css';

const PAGE_SIZE = 15;

export const DiscoverPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const urlQuery = searchParams.get('q') || '';
  const urlSource = searchParams.get('source') || '';
  const urlYear = searchParams.get('year') ? Number(searchParams.get('year')) : undefined;
  const urlPage = Number(searchParams.get('page')) || 1;

  const [query, setQuery] = useState(urlQuery);

  // Synchronize input text with URL query (e.g. on navigation back/forward)
  useEffect(() => {
    setQuery(urlQuery);
  }, [urlQuery]);

  const debouncedQuery = useDebounce(query, 300);

  // Suggestions Hook
  const { data: suggestionsData } = useQuery({
    queryKey: ['suggestions', debouncedQuery],
    queryFn: () => searchService.expandQuery(debouncedQuery),
    enabled: debouncedQuery.trim().length >= 2,
    staleTime: 60_000,
  });

  // Paper Search Hook with offset pagination
  const offset = (urlPage - 1) * PAGE_SIZE;

  const {
    data: searchData,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['papers', urlQuery, urlSource, urlYear, urlPage],
    queryFn: () =>
      searchService.searchPapers({
        query: urlQuery,
        source: urlSource || undefined,
        year_min: urlYear,
        limit: PAGE_SIZE,
        offset,
      }),
    enabled: urlQuery.trim().length > 0,
    staleTime: 30_000,
  });

  const updateSearchParams = (updates: {
    q?: string;
    source?: string;
    year?: number | undefined;
    page?: number;
  }) => {
    const nextParams = new URLSearchParams();
    const nextQ = updates.q !== undefined ? updates.q : urlQuery;
    const nextSource = updates.source !== undefined ? updates.source : urlSource;
    const nextYear = updates.year !== undefined ? updates.year : urlYear;
    const nextPage = updates.page !== undefined ? updates.page : 1;

    if (nextQ.trim()) nextParams.set('q', nextQ.trim());
    if (nextSource) nextParams.set('source', nextSource);
    if (nextYear) nextParams.set('year', String(nextYear));
    if (nextPage > 1) nextParams.set('page', String(nextPage));

    setSearchParams(nextParams);
  };

  const handleSearchSubmit = () => {
    if (query.trim()) {
      updateSearchParams({ q: query.trim(), page: 1 });
    }
  };

  const handleSourceChange = (newSource: string) => {
    updateSearchParams({ source: newSource, page: 1 });
  };

  const handleYearMinChange = (newYear: number | undefined) => {
    updateSearchParams({ year: newYear, page: 1 });
  };

  const handleResetFilters = () => {
    const nextParams = new URLSearchParams();
    if (urlQuery.trim()) nextParams.set('q', urlQuery.trim());
    setSearchParams(nextParams);
  };

  const handlePageChange = (newPage: number) => {
    updateSearchParams({ page: newPage });
  };

  const hasMore = (searchData?.results?.length ?? 0) === PAGE_SIZE;

  return (
    <div className={styles.discoverContainer}>
      <div className={styles.searchHeader}>
        <h1 className={styles.headline}>Discover research</h1>
        <p className={styles.subheadline}>
          Search, explore, and understand scientific papers across indexed databases.
        </p>

        <SearchInput
          value={query}
          onChange={setQuery}
          onSubmit={handleSearchSubmit}
          suggestions={suggestionsData?.allTerms || []}
          isLoading={isLoading}
        />
      </div>

      <div className={styles.contentArea}>
        <FilterRail
          source={urlSource}
          onSourceChange={handleSourceChange}
          yearMin={urlYear}
          onYearMinChange={handleYearMinChange}
          onReset={handleResetFilters}
        />

        <div className={styles.resultsList}>
          {searchData?.warning && (
            <div className={styles.warningBanner}>
              <span>{searchData.warning}</span>
              <button
                type="button"
                onClick={() => refetch()}
                style={{ textDecoration: 'underline', color: 'inherit' }}
              >
                Refresh
              </button>
            </div>
          )}

          {urlQuery && (
            <div className={styles.resultsHeader} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>
                {isLoading
                  ? 'Searching papers...'
                  : `${searchData?.count ?? 0} results shown (Page ${urlPage}) for "${urlQuery}"`}
              </span>

              <button
                type="button"
                onClick={() => navigate('/intelligence', { state: { objective: urlQuery } })}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border-subtle)',
                  padding: '6px 12px',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: '12.5px',
                  fontWeight: 500,
                  color: 'var(--accent-primary)',
                  cursor: 'pointer',
                }}
              >
                <Sparkles size={13} /> Synthesize Literature
              </button>
            </div>
          )}

          {error && (
            <div className={styles.emptyState}>
              Failed to load search results: {(error as Error).message}
            </div>
          )}

          {!urlQuery && !isLoading && (
            <div className={styles.emptyState}>
              Enter a search query or topic to begin discovering literature.
            </div>
          )}

          {urlQuery && !isLoading && searchData?.results && searchData.results.length === 0 && (
            <div className={styles.emptyState}>
              No papers found for "{urlQuery}". Try a different term or clear filters.
            </div>
          )}

          {searchData?.results?.map((paper) => (
            <PaperRow key={paper.id} paper={paper} />
          ))}

          {urlQuery && searchData?.results && searchData.results.length > 0 && (
            <Pagination
              page={urlPage}
              hasMore={hasMore}
              onPageChange={handlePageChange}
              isLoading={isLoading}
            />
          )}
        </div>
      </div>
    </div>
  );
};
