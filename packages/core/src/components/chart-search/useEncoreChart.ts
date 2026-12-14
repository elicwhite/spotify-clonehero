'use client';

import {useCallback, useEffect, useState} from 'react';
import type {ChartResponseEncore} from '../../chartSelection';
import {
  getChartAndAudioFiles,
  type Files,
  type ParsedChart,
} from '../../preview/chorus-chart-processing';
import {searchAdvanced} from '../../search-encore';
import {reportChorusError} from '../../sentry/report-chorus-error';
import type {ChartLoadStage} from './ChartLoadProgress';

export type EncoreChart = {
  metadata: ChartResponseEncore;
  chart: ParsedChart;
  audioFiles: Files;
};

export type EncoreChartState =
  | {kind: 'loading'; stage: ChartLoadStage; metadata?: ChartResponseEncore}
  | {kind: 'failed'; message: string}
  | ({kind: 'ready'} & EncoreChart);

/**
 * Finds the Encore chart with this md5, downloads it, and parses it. The
 * state tells which step runs and how much of the download has arrived.
 */
export function useEncoreChart(md5: string) {
  const [state, setState] = useState<EncoreChartState>({
    kind: 'loading',
    stage: {kind: 'finding'},
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    const update = (next: EncoreChartState) => {
      if (current) setState(next);
    };

    (async () => {
      update({kind: 'loading', stage: {kind: 'finding'}});
      const metadata = (await searchAdvanced({hash: md5})).data[0];
      if (!metadata) {
        update({kind: 'failed', message: 'This chart was not found.'});
        return;
      }
      const {chart, audioFiles} = await getChartAndAudioFiles(
        metadata,
        progress =>
          update({
            kind: 'loading',
            stage:
              progress.total != null && progress.loaded >= progress.total
                ? {kind: 'reading'}
                : {kind: 'downloading', ...progress},
            metadata,
          }),
      );
      update({kind: 'ready', metadata, chart, audioFiles});
    })().catch(error => {
      console.error('Loading the chart failed', error);
      reportChorusError(error);
      update({kind: 'failed', message: 'The chart did not load.'});
    });

    return () => {
      current = false;
    };
  }, [md5, attempt]);

  const retry = useCallback(() => setAttempt(count => count + 1), []);

  return {state, retry};
}
