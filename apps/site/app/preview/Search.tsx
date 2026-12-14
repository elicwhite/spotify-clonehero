'use client';

import {useEffect, useRef, useState, useCallback} from 'react';
import {parseAsString, useQueryState} from 'nuqs';
import {ArrowLeft} from 'lucide-react';
import {toast} from 'sonner';
import {Button} from '@musiccharts/core/components/ui/button';
import Image from 'next/image';
import {useChartSearch} from '@musiccharts/core/components/chart-search/useChartSearch';
import {
  ChartSearchInput,
  ChartSearchResults,
} from '@musiccharts/core/components/chart-search/ChartSearchStatus';
import {
  ChartLoadProgress,
  type ChartLoadStage,
} from '@musiccharts/core/components/chart-search/ChartLoadProgress';

import LocalChartLoader, {
  type LocalChart,
} from '@musiccharts/core/components/chart-picker/LocalChartLoader';
import PreviewViewer, {type PreviewChart} from './PreviewViewer';
import {
  ChartInstruments,
  preFilterInstruments,
} from '@musiccharts/core/components/ChartInstruments';
import {
  EncoreResponse,
  searchEncore,
  searchAdvanced,
} from '@musiccharts/core/search-encore';
import {reportChorusError} from '@musiccharts/core/sentry/report-chorus-error';
import type {ChartResponseEncore} from '@musiccharts/core/chartSelection';
import {
  findAudioFiles,
  getChartFiles,
} from '@musiccharts/core/preview/chorus-chart-processing';
import {readChart} from '@musiccharts/core/chart-edit';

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
  // Deep-linkable selected chart. Cleared on "Back to search".
  const [md5Param, setMd5Param] = useQueryState('md5', parseAsString);

  const [preview, setPreview] = useState<PreviewChart | null>(null);
  const [loadStage, setLoadStage] = useState<ChartLoadStage | null>(null);
  const loadingChart = loadStage != null;

  const search = useChartSearch({
    query: searchQuery,
    initialQuery,
    initialResults: defaultResults,
    search: searchDrumCharts,
    paginate: true,
  });

  // Load an Encore chart: download the .sng, parse to a ChartDocument
  // (readChart applies the song.ini overlay incl. delay), pick out audio.
  const loadEncoreChart = useCallback(
    async (track: ChartResponseEncore) => {
      setLoadStage({kind: 'downloading', loaded: 0, total: null});
      try {
        const files = await getChartFiles(track, progress =>
          setLoadStage({kind: 'downloading', ...progress}),
        );
        setLoadStage({kind: 'reading'});
        const chartDoc = readChart(files);
        const audioFiles = findAudioFiles(files);
        if (audioFiles.length === 0) {
          throw new Error('No audio files found in this chart');
        }
        setPreview({metadata: track, chartDoc, audioFiles});
        setMd5Param(track.md5);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Failed to load chart');
      } finally {
        setLoadStage(null);
      }
    },
    [setMd5Param],
  );

  const handleLocalChart = useCallback(
    (local: LocalChart) => {
      setMd5Param(null);
      setPreview({
        metadata: local.metadata,
        chartDoc: local.chartDoc,
        audioFiles: local.audioFiles,
      });
    },
    [setMd5Param],
  );

  const handleBack = useCallback(() => {
    setPreview(null);
    setMd5Param(null);
  }, [setMd5Param]);

  // Deep link: ?md5= present without a loaded preview (fresh page load) —
  // look the chart up on Encore and load it. Guarded by a ref so
  // StrictMode double-invocation doesn't fetch twice.
  const md5LoadRequestedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!md5Param || preview || loadingChart) return;
    if (md5LoadRequestedRef.current === md5Param) return;
    md5LoadRequestedRef.current = md5Param;
    (async () => {
      setLoadStage({kind: 'finding'});
      const response = await searchAdvanced({hash: md5Param});
      const track = response.data[0];
      if (track) {
        await loadEncoreChart(track);
      } else {
        toast.error('Chart not found');
        setLoadStage(null);
        setMd5Param(null);
      }
    })().catch(error => {
      reportChorusError(error);
      toast.error('Failed to load chart');
      setLoadStage(null);
    });
  }, [md5Param, preview, loadingChart, loadEncoreChart, setMd5Param]);

  if (preview) {
    // Preserve the body's flex column height chain so ChartEditor can
    // fill the viewport below the back-button strip.
    return (
      <div className="flex flex-col flex-1 min-h-0 w-full">
        <div className="px-4 py-1 border-b border-border/60">
          <Button variant="ghost" size="sm" onClick={handleBack}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to search
          </Button>
        </div>
        <div className="flex flex-col flex-1 min-h-0">
          <PreviewViewer
            key={preview.metadata.md5 || preview.metadata.name}
            chart={preview}
          />
        </div>
      </div>
    );
  }

  if (loadStage) {
    return <ChartLoadProgress stage={loadStage} />;
  }

  return (
    <main className="min-h-screen bg-background w-full">
      <div className="container mx-auto px-4 py-8">
        <header className="mb-8">
          <h1 className="text-3xl sm:text-4xl font-bold mb-2">Chart Preview</h1>
          <p className="text-muted-foreground mb-6 text-sm sm:text-base">
            Preview drum charts on the highway with waveform and sections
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
                  ▸ Or preview a local chart (folder, .zip, or .sng)
                </span>
                <span className="hidden group-open:inline">
                  ▾ Preview a local chart (folder, .zip, or .sng)
                </span>
              </summary>
              <div className="mt-3 max-w-xl">
                <LocalChartLoader
                  onLoaded={handleLocalChart}
                  id="preview-local-chart"
                  requireDrums={false}
                />
              </div>
            </details>
          </div>
        </header>

        <ChartSearchResults
          title={
            search.resultsQuery ? 'Search Results' : 'Recently Added Charts'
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
              <button
                type="button"
                onClick={() => loadEncoreChart(song)}
                disabled={loadingChart}
                key={song.md5}
                className="flex items-stretch w-full text-left bg-card rounded-lg border border-border hover:bg-accent transition-colors cursor-pointer overflow-hidden disabled:opacity-60 disabled:cursor-wait">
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
              </button>
            ))}
          </div>
        </ChartSearchResults>
      </div>
    </main>
  );
}
