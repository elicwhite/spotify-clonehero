'use client';

import {useEffect} from 'react';
import SongView from './SongView';
import {useEncoreChart} from '@musiccharts/core/components/chart-search/useEncoreChart';
import {
  ChartLoadFailed,
  ChartLoadProgress,
} from '@musiccharts/core/components/chart-search/ChartLoadProgress';

export default function ClientPage({md5}: {md5: string}) {
  const {state, retry} = useEncoreChart(md5);
  const metadata = state.kind === 'failed' ? undefined : state.metadata;

  useEffect(() => {
    if (metadata) {
      document.title = `${metadata.name} by ${metadata.artist} — Drum Sheet Music · Music Charts Tools`;
    }
  }, [metadata]);

  switch (state.kind) {
    case 'loading':
      return (
        <ChartLoadProgress
          stage={state.stage}
          title={
            state.metadata
              ? `${state.metadata.name} by ${state.metadata.artist}`
              : undefined
          }
        />
      );
    case 'failed':
      return <ChartLoadFailed message={state.message} onRetry={retry} />;
    case 'ready':
      return (
        <SongView
          metadata={state.metadata}
          chart={state.chart}
          audioFiles={state.audioFiles}
        />
      );
  }
}
