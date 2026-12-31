'use client';

import {parseAsString, useQueryState} from 'nuqs';
import Link from 'next/link';
import Image from 'next/image';
import {useChartSearch} from '@musiccharts/core/components/chart-search/useChartSearch';
import {
  ChartSearchInput,
  ChartSearchResults,
} from '@musiccharts/core/components/chart-search/ChartSearchStatus';
import {
  ChartInstruments,
  preFilterInstruments,
} from '@musiccharts/core/components/ChartInstruments';
import {EncoreResponse} from '@musiccharts/core/search-encore';
import {getKaraokeUrl} from '@musiccharts/core/song-urls/buildKaraokeUrl';
import {searchKaraoke} from './searchKaraoke';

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
  const search = useChartSearch({
    query: searchQuery,
    initialQuery,
    initialResults: defaultResults,
    search: searchKaraoke,
    paginate: false,
  });

  return (
    <main className="min-h-screen bg-background w-full">
      <div className="container mx-auto px-4 py-8">
        <header className="mb-8">
          <h1 className="text-3xl sm:text-4xl font-bold mb-2">
            Karaoke Video Generator
          </h1>
          <p className="text-muted-foreground mb-6 text-sm sm:text-base">
            Search for a song with lyrics to generate a karaoke video
          </p>

          <ChartSearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            status={search.status}
            placeholder="Search for songs with lyrics..."
          />
        </header>

        <ChartSearchResults
          title={search.resultsQuery ? 'Search Results' : 'Charts with Lyrics'}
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
                href="/karaoke/[slug]"
                as={getKaraokeUrl(song.artist, song.name, song.md5)}
                key={song.md5}
                className="flex items-stretch bg-card rounded-lg border border-border hover:bg-accent transition-colors cursor-pointer overflow-hidden">
                <div className="flex-shrink-0">
                  <Image
                    src={`https://files.enchor.us/${song.albumArtMd5}.jpg`}
                    alt={`${song.name} album art`}
                    width={160}
                    height={160}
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
