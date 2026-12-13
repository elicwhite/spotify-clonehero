'use client';

import {useMemo, useEffect, useRef, useState, useCallback} from 'react';
import {useInView} from 'react-intersection-observer';
import {parseAsString, useQueryState} from 'nuqs';
import {ArrowLeft, Search as SearchIcon} from 'lucide-react';
import {Input} from '@musiccharts/core/components/ui/input';
import {Button} from '@musiccharts/core/components/ui/button';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import debounce from 'debounce';
import LocalChartLoader, {
  type LocalChart,
} from '@musiccharts/core/components/chart-picker/LocalChartLoader';

const SongView = dynamic(() => import('./[slug]/SongView'), {ssr: false});
import {
  ChartInstruments,
  preFilterInstruments,
} from '@musiccharts/core/components/ChartInstruments';
import {EncoreResponse, searchEncore} from '@musiccharts/core/search-encore';
import {reportChorusError} from '@musiccharts/core/sentry/report-chorus-error';
import {getSheetMusicUrl} from '@musiccharts/core/song-urls/buildSheetMusicUrl';

// const DifficultyBadge = ({
//   instrument,
//   difficulties,
//   count,
// }: {
//   instrument: string;
//   difficulties: string[];
//   count: number;
// }) => {
//   const getIcon = (name: string) => {
//     switch (name) {
//       case 'Guitar':
//         return <Guitar className="h-4 w-4 sm:h-5 sm:w-5" />;
//       case 'Drums':
//         return <Drum className="h-4 w-4 sm:h-5 sm:w-5" />;
//       case 'Bass':
//         return <Radio className="h-4 w-4 sm:h-5 sm:w-5" />;
//       case 'Piano':
//         return <Piano className="h-4 w-4 sm:h-5 sm:w-5" />;
//       default:
//         return null;
//     }
//   };

//   const getDifficultyLabel = (difficulties: string[]) => {
//     if (difficulties.length === 1) {
//       return difficulties[0];
//     }

//     return difficulties
//       .map(d => {
//         switch (d) {
//           case 'Easy':
//             return 'E';
//           case 'Medium':
//             return 'M';
//           case 'Hard':
//             return 'H';
//           case 'Expert':
//             return 'X';
//           default:
//             return '';
//         }
//       })
//       .join('');
//   };

//   return (
//     <div className="flex flex-col items-center gap-1">
//       <div className="relative">
//         <div className="bg-black rounded-full p-1.5 sm:p-2">
//           {getIcon(instrument)}
//         </div>
//         <div className="absolute -top-1 -right-1 bg-destructive text-destructive-foreground text-[10px] sm:text-xs rounded-full w-3.5 h-3.5 sm:w-4 sm:h-4 flex items-center justify-center">
//           {count}
//         </div>
//       </div>
//       <span className="text-[10px] sm:text-xs font-medium">
//         {getDifficultyLabel(difficulties)}
//       </span>
//     </div>
//   );
// };

export default function Search({
  defaultResults,
  initialQuery,
}: {
  defaultResults: EncoreResponse;
  initialQuery?: string;
}) {
  const [searchQuery, setSearchQuery] = useQueryState(
    'q',
    parseAsString.withDefault(''),
  );
  // const [instrumentFilter, setInstrumentFilter] = useQueryState(
  //   'instrument',
  //   parseAsString,
  // );
  const instrumentFilter = 'drums';

  const [localChart, setLocalChart] = useState<LocalChart | null>(null);

  const [filteredSongs, setFilteredSongs] =
    useState<EncoreResponse>(defaultResults);
  const [page, setPage] = useState<number>(1);
  const [, setIsLoadingMore] = useState<boolean>(false);
  // Encore answers 503 often enough to matter. Without this the rejection
  // escaped, the results below stayed on screen as if nothing had happened,
  // and the next page never arrived.
  const [searchFailed, setSearchFailed] = useState<boolean>(false);
  // In-flight gate for the infinite-scroll fetch. We deliberately hold
  // this in a ref instead of reading isLoadingMore: putting
  // isLoadingMore in the effect deps creates a self-cancelling loop
  // (setting it to true re-runs the effect, the previous run's cleanup
  // sets cancelled=true, the in-flight fetch then bails in its
  // post-await guard and never clears the loading state). Refs don't
  // trigger re-renders or dep changes, so the gate stays consistent
  // across the fetch's full lifecycle.
  const fetchInFlightRef = useRef(false);
  const {ref: sentinelRef, inView} = useInView({
    root: null,
    rootMargin: '200px',
    threshold: 0,
  });

  const debouncedFilterSongs = useMemo(
    () =>
      debounce(async (query: string, instrument: undefined | null | string) => {
        try {
          const results = await searchEncore(query, instrument, 1);
          setFilteredSongs(results);
          setPage(1);
          setSearchFailed(false);
        } catch (error) {
          console.error('Chart search failed', error);
          reportChorusError(error);
          setSearchFailed(true);
        }
      }, 500),
    [],
  );
  const searchSongs = useCallback(
    (query: string) => {
      debouncedFilterSongs(query, instrumentFilter);
    },
    [debouncedFilterSongs],
  );

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    const query = e.target.value;
    setSearchQuery(query);
    searchSongs(query);
  };

  useEffect(() => {
    // initialize query from server if provided
    if (initialQuery && initialQuery !== searchQuery) {
      setSearchQuery(initialQuery);
      searchSongs(initialQuery);
    } else {
      searchSongs(searchQuery);
    }
  }, [searchQuery, searchSongs, initialQuery, setSearchQuery]);

  // Infinite scroll: when the sentinel scrolls into view and we aren't
  // already fetching, load the next page. The "are we already fetching"
  // gate is fetchInFlightRef (not isLoadingMore state) so that flipping
  // the loading flag for UI purposes doesn't loop the effect through
  // its own cleanup. State writes happen inside the async IIFE
  // (post-microtask) to keep the effect body itself sync-setState-free.
  useEffect(() => {
    if (!filteredSongs) return;
    const hasMore = filteredSongs.data.length < filteredSongs.found;
    if (!hasMore || !inView || fetchInFlightRef.current) return;

    fetchInFlightRef.current = true;
    let cancelled = false;
    (async () => {
      setIsLoadingMore(true);
      try {
        const nextPage = page + 1;
        const results = await searchEncore(
          searchQuery,
          instrumentFilter,
          nextPage,
        );
        if (cancelled) return;
        setFilteredSongs(prev => {
          const prevData = prev?.data ?? [];
          // Deduplicate across the combined list to be resilient to
          // duplicate appends or StrictMode double-invocation.
          const combined = [...prevData, ...results.data];
          const deduped = Array.from(
            new Map(combined.map(chart => [chart.md5, chart])).values(),
          );
          return {
            ...results,
            data: deduped,
            found: results.found,
            out_of: results.out_of,
          };
        });
        setPage(nextPage);
        setSearchFailed(false);
      } catch (error) {
        if (cancelled) return;
        console.error('Chart search failed', error);
        reportChorusError(error);
        setSearchFailed(true);
      } finally {
        fetchInFlightRef.current = false;
        if (!cancelled) setIsLoadingMore(false);
      }
    })();

    return () => {
      cancelled = true;
      // Allow a fresh attempt after cleanup — the in-flight fetch
      // was abandoned, so the gate should release for the next run.
      fetchInFlightRef.current = false;
    };
  }, [filteredSongs, inView, page, searchQuery, instrumentFilter]);

  if (localChart) {
    // Preserve the body's flex column height chain (body is
    // `flex flex-col h-screen`) so SongView's ChartDetailLayout can
    // constrain itself to the viewport like on the [slug] page.
    return (
      <div className="flex flex-col flex-1 min-h-0 w-full">
        <div className="px-4 py-1 border-b border-border/60">
          <Button variant="ghost" size="sm" onClick={() => setLocalChart(null)}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to search
          </Button>
        </div>
        <SongView
          metadata={localChart.metadata}
          chart={localChart.chart}
          audioFiles={localChart.audioFiles}
        />
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-background w-full">
      <div className="container mx-auto px-4 py-8">
        <header className="mb-8">
          <h1 className="text-3xl sm:text-4xl font-bold mb-2">
            Sheet Music Search
          </h1>
          <p className="text-muted-foreground mb-6 text-sm sm:text-base">
            Convert Drum Charts to Sheet Music
          </p>

          <div className="flex flex-col gap-4">
            <div className="relative">
              <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
                <SearchIcon className="h-4 w-4 sm:h-5 sm:w-5 text-muted-foreground" />
              </div>
              <Input
                type="search"
                placeholder="Search for songs, artists, charters and more..."
                className="pl-9 sm:pl-10 w-full"
                value={searchQuery}
                onChange={handleSearch}
              />
            </div>

            <details className="group">
              <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground transition-colors list-none [&::-webkit-details-marker]:hidden">
                <span className="group-open:hidden">
                  ▸ Or play a local chart (folder, .zip, or .sng)
                </span>
                <span className="hidden group-open:inline">
                  ▾ Play a local chart (folder, .zip, or .sng)
                </span>
              </summary>
              <div className="mt-3 max-w-xl">
                <LocalChartLoader
                  onLoaded={setLocalChart}
                  id="sheet-music-local-chart"
                />
              </div>
            </details>
          </div>
        </header>

        <section>
          <h2 className="text-2xl font-semibold mb-4">
            {searchQuery ? 'Search Results' : 'Recently Added Sheet Music'}{' '}
            {filteredSongs != null ? `(${filteredSongs?.found} charts)` : ''}
          </h2>

          {searchFailed ? (
            <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-4">
              <p className="text-sm text-muted-foreground">
                The chart search did not answer. The results below can be older
                than the search you typed.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchFailed(false);
                  searchSongs(searchQuery);
                }}>
                Try again
              </Button>
            </div>
          ) : null}

          {filteredSongs?.data.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-muted-foreground">
                No songs found matching your search.
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                {filteredSongs &&
                  filteredSongs.data.map(song => (
                    <Link
                      href="/sheet-music/[slug]"
                      as={getSheetMusicUrl(song.artist, song.name, song.md5)}
                      key={song.md5}
                      className="flex items-stretch bg-card rounded-lg border border-border hover:bg-accent transition-colors cursor-pointer overflow-hidden">
                      <div className="flex-shrink-0">
                        <img
                          src={`https://files.enchor.us/${song.albumArtMd5}.jpg`}
                          alt={`${song.name} album art`}
                          className="h-full w-[96px] sm:w-[120px] lg:w-[160px] object-cover"
                        />
                      </div>

                      <div className="flex flex-col flex-grow p-3">
                        <div className="flex-grow">
                          <h3 className="text-sm sm:text-base lg:text-lg font-bold">
                            {song.name}{' '}
                            <span className="text-muted-foreground">by</span>{' '}
                            {song.artist}
                          </h3>
                          <p className="text-sm text-muted-foreground">
                            charted by {song.charter}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1 sm:gap-2 mt-1 sm:mt-2">
                          <ChartInstruments
                            size="md"
                            classNames="h-5 w-5 sm:h-6 sm:w-6 lg:h-7 lg:w-7"
                            instruments={preFilterInstruments(song)}
                          />
                        </div>
                      </div>

                      <Button className="hidden">View Sheet</Button>
                    </Link>
                  ))}
              </div>
              <div ref={sentinelRef} className="h-8" />
            </>
          )}
        </section>
      </div>
    </main>
  );
}
