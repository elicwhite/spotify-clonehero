'use client';

import {useCallback, useEffect, useRef, useState} from 'react';
import {useInView} from 'react-intersection-observer';
import type {EncoreResponse} from '../../search-encore';
import {reportChorusError} from '../../sentry/report-chorus-error';

const SEARCH_DEBOUNCE_MS = 400;

/**
 * - `searching`: the results on screen are not for the typed query yet.
 * - `failed`: the search for the typed query failed.
 * - `done`: the results on screen are for the typed query.
 */
export type ChartSearchStatus = 'searching' | 'failed' | 'done';

type Results = {query: string; response: EncoreResponse; page: number};

function useDebouncedValue<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

function appendPage(
  previous: EncoreResponse,
  next: EncoreResponse,
): EncoreResponse {
  const combined = [...previous.data, ...next.data];
  return {
    ...next,
    data: Array.from(new Map(combined.map(c => [c.md5, c])).values()),
  };
}

/**
 * Search state for a page that lists Encore charts.
 *
 * `query` is the text the user typed, which the page keeps in the URL (`?q=`)
 * so that a deep link opens the same search. The hook searches whenever
 * `query` has not changed for {@link SEARCH_DEBOUNCE_MS} and differs from the
 * query of the results on screen. This covers typing, deep links, and
 * back/forward navigation in one path. An answer that arrives after the query
 * changed again is dropped.
 *
 * @param initialQuery The query that `initialResults` are for. The server
 *   reads it from the same `?q=` that `query` comes from.
 * @param paginate When true, the hook loads the next page when the element
 *   at `sentinelRef` scrolls into view.
 */
export function useChartSearch({
  query,
  initialQuery,
  initialResults,
  search,
  paginate,
}: {
  query: string;
  initialQuery: string;
  initialResults: EncoreResponse;
  search: (query: string, page: number) => Promise<EncoreResponse>;
  paginate: boolean;
}) {
  const [results, setResults] = useState<Results>({
    query: initialQuery,
    response: initialResults,
    page: 1,
  });
  const [failedQuery, setFailedQuery] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const debouncedQuery = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);

  useEffect(() => {
    if (debouncedQuery === results.query) return;
    let current = true;
    search(debouncedQuery, 1).then(
      response => {
        if (!current) return;
        setResults({query: debouncedQuery, response, page: 1});
        setFailedQuery(null);
        setLoadMoreFailed(false);
      },
      error => {
        if (!current) return;
        console.error('Chart search failed', error);
        reportChorusError(error);
        setFailedQuery(debouncedQuery);
      },
    );
    return () => {
      current = false;
    };
  }, [debouncedQuery, results.query, search, retryCount]);

  const status: ChartSearchStatus =
    query === results.query
      ? 'done'
      : query === failedQuery && query === debouncedQuery
        ? 'failed'
        : 'searching';

  const retry = useCallback(() => {
    setFailedQuery(null);
    setRetryCount(count => count + 1);
  }, []);

  const [loadingMore, setLoadingMore] = useState(false);
  // A ref, not `loadingMore`, gates the request: the effect below can run
  // twice before React commits the state change.
  const loadingMoreRef = useRef(false);
  const {ref: sentinelRef, inView} = useInView({rootMargin: '200px'});
  const hasMore =
    paginate &&
    status === 'done' &&
    results.response.data.length < results.response.found;

  useEffect(() => {
    if (!inView || !hasMore || loadMoreFailed || loadingMoreRef.current) {
      return;
    }
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const {query: pageQuery, page} = results;
    search(pageQuery, page + 1)
      .then(
        response => {
          setResults(previous =>
            previous.query === pageQuery && previous.page === page
              ? {
                  query: pageQuery,
                  response: appendPage(previous.response, response),
                  page: page + 1,
                }
              : previous,
          );
        },
        error => {
          console.error('Loading more charts failed', error);
          reportChorusError(error);
          setLoadMoreFailed(true);
        },
      )
      .finally(() => {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      });
  }, [inView, hasMore, loadMoreFailed, results, search]);

  const retryLoadMore = useCallback(() => setLoadMoreFailed(false), []);

  return {
    /** The query that `results` are for. */
    resultsQuery: results.query,
    results: results.response,
    status,
    retry,
    sentinelRef,
    hasMore,
    loadingMore,
    loadMoreFailed,
    retryLoadMore,
  };
}
