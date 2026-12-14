'use client';

import type {ReactNode, Ref} from 'react';
import {Loader2, Search as SearchIcon} from 'lucide-react';
import {Input} from '../ui/input';
import {Button} from '../ui/button';
import {cn} from '../../utils';
import type {ChartSearchStatus} from './useChartSearch';

/** The search box. A spinner takes the place of the search icon while a search runs. */
export function ChartSearchInput({
  value,
  onChange,
  status,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  status: ChartSearchStatus;
  placeholder: string;
}) {
  return (
    <div className="relative">
      <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
        {status === 'searching' ? (
          <Loader2
            className="h-4 w-4 sm:h-5 sm:w-5 animate-spin text-muted-foreground"
            aria-label="Searching"
          />
        ) : (
          <SearchIcon className="h-4 w-4 sm:h-5 sm:w-5 text-muted-foreground" />
        )}
      </div>
      <Input
        type="search"
        placeholder={placeholder}
        className="pl-9 sm:pl-10 w-full"
        value={value}
        onChange={e => onChange(e.target.value)}
        aria-busy={status === 'searching'}
      />
    </div>
  );
}

/**
 * The heading of the results, the search progress, and the results. The
 * results fade while they are for an older query.
 */
export function ChartSearchResults({
  title,
  found,
  status,
  query,
  onRetry,
  isEmpty,
  sentinelRef,
  hasMore,
  loadingMore,
  loadMoreFailed,
  onRetryLoadMore,
  children,
}: {
  title: string;
  found: number;
  status: ChartSearchStatus;
  query: string;
  onRetry: () => void;
  isEmpty: boolean;
  sentinelRef: Ref<HTMLDivElement>;
  hasMore: boolean;
  loadingMore: boolean;
  loadMoreFailed: boolean;
  onRetryLoadMore: () => void;
  children: ReactNode;
}) {
  return (
    <section aria-busy={status === 'searching'}>
      <h2 className="text-2xl font-semibold mb-4">
        {title} ({found} charts)
      </h2>

      <div aria-live="polite">
        {status === 'failed' ? (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-4">
            <p className="text-sm text-muted-foreground">
              The chart search did not answer. The results below are not for “
              {query}”.
            </p>
            <Button variant="outline" size="sm" onClick={onRetry}>
              Try again
            </Button>
          </div>
        ) : null}
      </div>

      <div
        className={cn('transition-opacity', status !== 'done' && 'opacity-50')}>
        {isEmpty ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground">
              No songs found matching your search.
            </p>
          </div>
        ) : (
          children
        )}
      </div>

      {hasMore || loadingMore || loadMoreFailed ? (
        <div
          ref={sentinelRef}
          className="flex min-h-8 items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
          {loadingMore ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading more charts…
            </>
          ) : null}
          {loadMoreFailed ? (
            <>
              Could not load more charts.
              <Button variant="outline" size="sm" onClick={onRetryLoadMore}>
                Try again
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
