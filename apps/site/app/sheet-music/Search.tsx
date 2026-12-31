'use client';

import {useState} from 'react';
import {parseAsString, useQueryState} from 'nuqs';
import {ArrowLeft} from 'lucide-react';
import {Button} from '@musiccharts/core/components/ui/button';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {useChartSearch} from '@musiccharts/core/components/chart-search/useChartSearch';
import {
  ChartSearchInput,
  ChartSearchResults,
} from '@musiccharts/core/components/chart-search/ChartSearchStatus';
import LocalChartLoader, {
  type LocalChart,
} from '@musiccharts/core/components/chart-picker/LocalChartLoader';

const SongView = dynamic(() => import('./[slug]/SongView'), {ssr: false});
import {
  ChartInstruments,
  preFilterInstruments,
} from '@musiccharts/core/components/ChartInstruments';
import {EncoreResponse, searchEncore} from '@musiccharts/core/search-encore';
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

const instrumentFilter = 'drums';

function searchDrumCharts(query: string, page: number) {
  return searchEncore(query, instrumentFilter, page);
}

export default function Search({
  defaultResults,
  initialQuery,
}: {
  defaultResults: EncoreResponse;
  initialQuery: string;
}) {
  const [searchQuery, setSearchQuery] = useQueryState(
    'q',
    parseAsString.withDefault(''),
  );
  const [localChart, setLocalChart] = useState<LocalChart | null>(null);
  const search = useChartSearch({
    query: searchQuery,
    initialQuery,
    initialResults: defaultResults,
    search: searchDrumCharts,
    paginate: true,
  });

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
            <ChartSearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              status={search.status}
              placeholder="Search for songs, artists, charters and more..."
            />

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

        <ChartSearchResults
          title={
            search.resultsQuery
              ? 'Search Results'
              : 'Recently Added Sheet Music'
          }
          found={search.results.found}
          status={search.status}
          query={searchQuery}
          onRetry={search.retry}
          isEmpty={search.results.data.length === 0}
          sentinelRef={search.sentinelRef}
          hasMore={search.hasMore}
          loadingMore={search.loadingMore}
          loadMoreFailed={search.loadMoreFailed}
          onRetryLoadMore={search.retryLoadMore}>
          <div className="space-y-2">
            {search.results.data.map(song => (
              <Link
                prefetch={false}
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
              </Link>
            ))}
          </div>
        </ChartSearchResults>
      </div>
    </main>
  );
}
