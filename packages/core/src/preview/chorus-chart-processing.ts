import _ from 'lodash';
import {SngHeader, SngStream} from '@eliwhite/parse-sng';
import {parseChartFile} from '@eliwhite/scan-chart';

import {
  getBasename,
  getExtension,
  hasAudioExtension,
  hasAudioName,
  hasChartExtension,
  hasChartName,
  hasVideoName,
} from '../src-shared/utils';
import {ChartResponseEncore} from '../chartSelection';
import {applyIniDelay} from '../chart-utils/chartDelay';

export type ParsedChart = ReturnType<typeof parseChartFile>;
export type Files = {fileName: string; data: Uint8Array}[];

/** Bytes of the .sng received so far. `total` is null when the size is unknown. */
export type DownloadProgress = {loaded: number; total: number | null};
export type OnDownloadProgress = (progress: DownloadProgress) => void;

export async function getChartAndAudioFiles(
  chart: ChartResponseEncore,
  onProgress?: OnDownloadProgress,
) {
  const files = await getChartFiles(chart, onProgress);

  const [parsedChart, audioFiles] = await Promise.all([
    (async () => {
      const {chartData, format} = findChartData(files);
      const iniChartModifiers = Object.assign(
        {
          song_length: 0,
          hopo_frequency: 0,
          eighthnote_hopo: false,
          multiplier_note: 0,
          sustain_cutoff_threshold: -1,
          chord_snap_threshold: 0,
          five_lane_drums: false,
          pro_drums: false,
        },
        chart,
      );
      return applyIniDelay(
        parseChartFile(chartData, format, iniChartModifiers),
        files,
      );
    })(),
    (async () => findAudioFiles(files))(),
  ]);

  return {metadata: chart, chart: parsedChart, audioFiles};
}

export async function getChartFiles(
  chartData: ChartResponseEncore,
  onProgress?: OnDownloadProgress,
) {
  const chartUrl = `https://files.enchor.us/${
    chartData.md5 + (chartData.hasVideoBackground ? '_novideo' : '')
  }.sng`;

  const sngResponse = await fetch(chartUrl, {
    headers: {
      accept: '*/*',
      'accept-language': 'en-US,en;q=0.9',
      'sec-fetch-dest': 'empty',
    },
    referrerPolicy: 'no-referrer',
    body: null,
    method: 'GET',
    credentials: 'omit',
  });

  if (!sngResponse.ok) {
    throw new Error('Failed to fetch the .sng file');
  }

  const body = onProgress
    ? countBytes(sngResponse.body!, contentLength(sngResponse), onProgress)
    : sngResponse.body!;
  const sngStream = new SngStream(body, {generateSongIni: true});

  let header: SngHeader;
  sngStream.on('header', h => (header = h));
  const isFileTruncated = (fileName: string) => {
    const MAX_FILE_MIB = 2048;
    const MAX_FILES_MIB = 5000;
    const sortedFiles = _.sortBy(header.fileMeta, f => f.contentsLen);
    let usedSizeMib = 0;
    for (const sortedFile of sortedFiles) {
      usedSizeMib += Number(
        sortedFile.contentsLen / BigInt(1024) / BigInt(1024),
      );
      if (sortedFile.filename === fileName) {
        return (
          usedSizeMib > MAX_FILES_MIB ||
          sortedFile.contentsLen / BigInt(1024) / BigInt(1024) >= MAX_FILE_MIB
        );
      }
    }
    // File not present in the manifest: nothing to truncate.
    return false;
  };

  const files: {fileName: string; data: Uint8Array}[] = [];

  return await new Promise<{fileName: string; data: Uint8Array}[]>(
    (resolve, reject) => {
      sngStream.on(
        'file',
        async (
          fileName: string,
          fileStream: ReadableStream<Uint8Array>,
          nextFile,
        ) => {
          const matchingFileMeta = header.fileMeta.find(
            f => f.filename === fileName,
          );
          if (
            hasVideoName(fileName) ||
            isFileTruncated(fileName) ||
            !matchingFileMeta
          ) {
            const reader = fileStream.getReader();

            while (true) {
              const result = await reader.read();
              if (result.done) {
                break;
              }
            }
          } else {
            const data = new Uint8Array(Number(matchingFileMeta.contentsLen));
            let offset = 0;
            let readCount = 0;
            const reader = fileStream.getReader();

            while (true) {
              const result = await reader.read();
              if (result.done) {
                break;
              }
              readCount++;
              if (readCount % 5 === 0) {
                await new Promise<void>(resolve => setTimeout(resolve, 2));
              } // Allow other processing to happen
              data.set(result.value, offset);
              offset += result.value.length;
            }

            files.push({fileName, data});
          }

          if (nextFile) {
            nextFile();
          } else {
            resolve(files);
          }
        },
      );

      sngStream.on('error', err => reject(err));
      sngStream.start();
    },
  );
}

function contentLength(response: Response): number | null {
  const length = Number(response.headers.get('content-length'));
  return Number.isFinite(length) && length > 0 ? length : null;
}

function countBytes(
  body: ReadableStream<Uint8Array>,
  total: number | null,
  onProgress: OnDownloadProgress,
): ReadableStream<Uint8Array> {
  let loaded = 0;
  onProgress({loaded, total});
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        loaded += chunk.byteLength;
        onProgress({loaded, total});
        controller.enqueue(chunk);
      },
    }),
  );
}

export function findChartData(files: {fileName: string; data: Uint8Array}[]) {
  const chartFiles = _.chain(files)
    .filter(f => hasChartExtension(f.fileName))
    .orderBy(
      [
        f => hasChartName(f.fileName),
        f => getExtension(f.fileName).toLowerCase() === 'mid',
      ],
      ['desc', 'desc'],
    )
    .value();

  return {
    chartData: chartFiles[0].data,
    format: (getExtension(chartFiles[0].fileName).toLowerCase() === 'mid'
      ? 'mid'
      : 'chart') as 'mid' | 'chart',
  };
}

export function findAudioFiles(files: Files): Files {
  return files.filter(
    f =>
      hasAudioExtension(f.fileName) &&
      hasAudioName(f.fileName) &&
      !['preview', 'crowd'].includes(getBasename(f.fileName).toLowerCase()),
  );
}
