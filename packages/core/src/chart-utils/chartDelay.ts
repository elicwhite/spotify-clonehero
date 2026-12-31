import {parse as parseIni} from '../ini-parser';

/**
 * Compute the normalized chart delay in milliseconds from chart metadata.
 *
 * `delay` (ms, from song.ini) takes precedence.
 * `chart_offset` (also ms: scan-chart converts the .chart Offset field from
 * seconds) is only used as a fallback if `delay` is not set. They are NOT combined — this matches
 * YARG's behavior.
 *
 * Positive value: audio has lead-in silence before the chart starts.
 * Negative value: chart starts before the audio.
 *
 * Usage:
 *   chartTimeMs = audioTimeMs - chartDelayMs   (reading: where is the chart?)
 *   audioTimeMs = chartTimeMs + chartDelayMs   (seeking: play audio at chart position)
 */
export function getChartDelayMs(
  metadata: {delay?: number; chart_offset?: number} | undefined,
): number {
  if (!metadata) return 0;
  // delay takes precedence; chart_offset is fallback only
  if (metadata.delay != null && metadata.delay !== 0) {
    return metadata.delay;
  }
  if (metadata.chart_offset != null) {
    return metadata.chart_offset;
  }
  return 0;
}

const INT32_MIN = -(2 ** 31);
const INT32_MAX = 2 ** 31 - 1;
const WHOLE_NUMBER = /^[+-]?\d+$/;
const DECIMAL_NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

/**
 * Converts the text of a song.ini `delay` to ms with Clone Hero's rules, as
 * chart-preview documents them (`src/chartTiming.ts` in
 * https://github.com/Geomitron/chart-preview):
 *
 * - A whole number is in ms.
 * - A number with a decimal point is in seconds, truncated to whole ms.
 * - Any other text, or a result outside the 32-bit integer range, is 0.
 */
function iniDelayToMs(text: string): number {
  let ms: number;
  if (WHOLE_NUMBER.test(text)) {
    ms = Number(text);
  } else if (text.includes('.') && DECIMAL_NUMBER.test(text)) {
    // Single precision, as in the game: 0.29 s is 290 ms, but in double
    // precision 0.29 * 1000 is 289.99999999999994, which truncates to 289.
    ms = Math.trunc(Math.fround(Math.fround(Number(text)) * 1000));
  } else {
    return 0;
  }
  // `+ 0` turns -0 into 0.
  return ms >= INT32_MIN && ms <= INT32_MAX ? ms + 0 : 0;
}

/**
 * The `delay` in ms that the folder's song.ini sets, or undefined when there
 * is no song.ini or it has no `delay`.
 */
function readIniDelayMs(
  files: {fileName: string; data: Uint8Array}[],
): number | undefined {
  const ini = files.find(f => f.fileName.toLowerCase() === 'song.ini');
  if (!ini) return undefined;
  const text = parseIni(ini.data).iniObject['song']?.['delay'];
  return text === undefined ? undefined : iniDelayToMs(text);
}

/**
 * Puts the `delay` from the folder's song.ini on a parsed chart, so that
 * `getChartDelayMs` returns the delay the game uses.
 *
 * Call this on every chart parsed from a folder. scan-chart alone is not
 * sufficient: `parseChartFile` does not see song.ini, and `parseChartAndIni`
 * reads `delay` as a number of ms and rounds it, so a delay in seconds
 * (`0.33`) becomes 0.
 */
export function applyIniDelay<T extends {metadata: {delay?: number}}>(
  chart: T,
  files: {fileName: string; data: Uint8Array}[],
): T {
  const delay = readIniDelayMs(files);
  if (delay !== undefined) chart.metadata.delay = delay;
  return chart;
}
