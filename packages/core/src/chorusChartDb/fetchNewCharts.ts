import {parseRateLimit} from 'ratelimit-header-parser';
import {fetchAdvanced} from '../search-encore';
import {chorusResponseError} from '../chorus-errors';
import {
  isNewerChorusChart,
  toChorusChartDbRow,
  type ChorusApiChart,
  type ChorusChartDbRow,
} from './types';

// Debug variable to limit iterations in the future. Leave for full runs.
const MAX_ITERATIONS = Number.MAX_SAFE_INTEGER;

async function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Encore assigns chart ids in the order it indexes charts, but `modifiedAfter`
 * filters on the chart's own `modifiedTime`. A chart Encore indexes today can
 * carry a `modifiedTime` from last year, so a scan filtered only by time never
 * sees it. A scan therefore covers two ranges of the id space:
 *
 *   ids up to `knownMaxChartId`   only charts modified after `modifiedAfter`
 *   ids above `knownMaxChartId`   every chart, whatever its `modifiedTime`
 *
 * A full crawl is `knownMaxChartId: 0`.
 */
export type ChartScanRange = {
  modifiedAfter: Date;
  /** The highest chart id the catalog being updated already holds. */
  knownMaxChartId: number;
  /** Resume cursor: every chart id at or below it is already handled. */
  lastChartId: number;
};

/**
 * The unfiltered range starts this many ids below `knownMaxChartId`. Encore
 * does not promise that a chart becomes searchable in id order, so a chart
 * given an id just under the highest one a scan saw could appear after that
 * scan. The overlap costs about two requests.
 */
export const NEW_CHART_ID_OVERLAP = 500;

export type FetchNewChartsStats = {
  /**
   * The resume cursor after every response handed to `onEachResponse` so far.
   * Resuming a scan with this id picks up exactly where the last handled
   * response left off.
   */
  lastChartId: number;
  newSongsFound: number;
  totalSongsFound: number;
  totalChartsFound: number;
  totalSongsToFetch: number;
};

export type FetchNewChartsOptions = {
  /**
   * Charts recovered from an interrupted run. They seed the dedupe map so a
   * resumed scan returns the full set, not just the charts fetched after the
   * interruption.
   */
  seedCharts?: ChorusChartDbRow[];
  /**
   * The time the (possibly interrupted) run originally started. Recorded as
   * `metadata.lastRun` so a resumed run doesn't skip charts modified while it
   * was running.
   */
  runStartTime?: Date;
};

export default async function fetchNewCharts(
  range: ChartScanRange,
  onEachResponse: (
    json: ChorusChartDbRow[],
    stats: FetchNewChartsStats,
  ) => void,
  options: FetchNewChartsOptions = {},
) {
  const results = new Map<string, ChorusChartDbRow>();
  const runStartTime = options.runStartTime ?? new Date();

  // Seeds come from a dump published by an older generation of this code, so
  // they are re-narrowed on the way in. This is where a row written under a
  // previous contract — a `year` that was still free text, say — is brought up
  // to the shape the next dump promises.
  for (const chart of options.seedCharts ?? []) {
    const row = toChorusChartDbRow(chart);
    if (row != null) mergeChart(results, row);
  }

  const unfilteredFromId = Math.max(
    0,
    range.knownMaxChartId - NEW_CHART_ID_OVERLAP,
  );
  let lastChartId = range.lastChartId;
  // Every id at or below the cursor was seen by the part of the run that came
  // before a resume, so the cursor is a lower bound for the highest id.
  let maxChartId = Math.max(range.knownMaxChartId, range.lastChartId);

  let totalSongs = results.size;
  let totalCharts = 0;
  let newSongs = 0;
  let iterations = 0;
  let hasMoreCharts = true;

  // Each range reports its own total on its first page.
  let totalSongsToFetch = 0;
  const rangesCounted = new Set<boolean>();

  do {
    newSongs = 0;
    const filtered = lastChartId < unfilteredFromId;
    const json = await fetchChartPage(
      filtered ? range.modifiedAfter : null,
      lastChartId,
    );

    if (!rangesCounted.has(filtered)) {
      rangesCounted.add(filtered);
      totalSongsToFetch += json.found;
      console.log('Charts to fetch from chorus:', totalSongsToFetch);
    }

    let pageMaxChartId = lastChartId;
    for (const song of json.data) {
      totalCharts++;
      pageMaxChartId = Math.max(pageMaxChartId, song.chartId);

      if (mergeChart(results, song)) {
        newSongs++;
        totalSongs++;
      }
    }
    maxChartId = Math.max(maxChartId, pageMaxChartId);

    // Paging is driven by the chart id cursor, not by how many of the charts
    // were new: a page can be entirely updates to songs we already have and
    // still be followed by more pages. When the filtered range runs out, or
    // a filtered page reaches past it, the cursor stops at the start of the
    // unfiltered range: the filtered page skipped the unmodified charts above
    // that point.
    const advanced = json.data.length > 0 && pageMaxChartId > lastChartId;
    let nextChartId: number;
    if (filtered && (!advanced || pageMaxChartId >= unfilteredFromId)) {
      nextChartId = unfilteredFromId;
      hasMoreCharts = true;
    } else {
      nextChartId = pageMaxChartId;
      hasMoreCharts = advanced;
    }

    const stats = {
      lastChartId: nextChartId,
      newSongsFound: newSongs,
      totalSongsFound: totalSongs,
      totalChartsFound: totalCharts,
      totalSongsToFetch,
    };

    iterations++;
    console.log({
      fetchAfter: filtered ? range.modifiedAfter.toISOString() : null,
      lastChartIDFetched: pageMaxChartId,

      ...stats,
    });

    lastChartId = nextChartId;
    onEachResponse(json.data, stats);
  } while (hasMoreCharts && iterations < MAX_ITERATIONS);

  return {
    charts: Array.from(results.values()),
    metadata: {
      lastRun: runStartTime.toISOString(),
      maxChartId,
      totalSongs,
    },
  };
}

/**
 * Encore's `groupId` is the negated `versionGroupId`, so it is negative on
 * every real chart — charts that are revisions of the same upload share one
 * value. Only `0` means Encore reported no group, and then the chart stands
 * alone under its own hash. Testing for a positive id here would group nothing
 * at all and emit one dump row per chart instead of per upload.
 */
export function chartGroupKey(
  chart: Pick<ChorusChartDbRow, 'groupId' | 'md5'>,
): string {
  return chart.groupId !== 0 ? `group:${chart.groupId}` : `chart:${chart.md5}`;
}

/** Returns true when the chart introduces a song we hadn't seen yet. */
function mergeChart(
  results: Map<string, ChorusChartDbRow>,
  song: ChorusChartDbRow,
): boolean {
  const key = chartGroupKey(song);
  const existing = results.get(key);

  if (existing == null) {
    results.set(key, song);
    return true;
  }

  if (isNewerChorusChart(song, existing)) {
    results.set(key, song);
  }

  return false;
}

/** `modifiedAfter: null` asks for every chart, whatever its `modifiedTime`. */
async function fetchChartPage(
  modifiedAfter: Date | null,
  lastChartId: number,
): Promise<{found: number; data: ChorusApiChart[]}> {
  const response = await fetchAdvanced({
    ...(modifiedAfter && {modifiedAfter: modifiedAfter.toISOString()}),
    chartIdAtOrAfter: lastChartId + 1,
  });

  if (response.ok) {
    const body: unknown = await response.json();
    if (typeof body !== 'object' || body == null) {
      throw new Error('Chorus returned an invalid chart page');
    }
    const source = body as Record<string, unknown>;
    if (!Array.isArray(source['data'])) {
      throw new Error('Chorus returned an invalid chart list');
    }
    return {
      found: typeof source['found'] === 'number' ? source['found'] : 0,
      data: source['data'].map(toApiChart).filter(row => row != null),
    };
  } else if (response.status == 429) {
    const result = parseRateLimit(response.headers);
    const msTillResult =
      result?.remaining === 0 && result?.reset
        ? result.reset.getTime() - Date.now()
        : 1000;

    if (msTillResult > 0) {
      console.log(
        'Rate limited, waiting',
        Math.round(msTillResult / 1000),
        'seconds',
      );
      await delay(msTillResult);
    }
    return await fetchChartPage(modifiedAfter, lastChartId);
  } else {
    // Other 5xx responses are already retried and turned into a
    // ChorusUnavailableError inside search-encore, so what is left here is a
    // client error or a 504 (the search ran too long), both worth reporting.
    throw await chorusResponseError(response);
  }
}

/**
 * `chartId` drives the paging cursor, so a row without a usable one would
 * silently stall or restart the crawl. That is worth failing loudly for; a
 * chart whose metadata we cannot use is not.
 */
function toApiChart(value: unknown): ChorusApiChart | null {
  if (typeof value !== 'object' || value == null) {
    throw new Error('Chorus returned an invalid chart row');
  }
  const source = value as Record<string, unknown>;
  if (
    typeof source['chartId'] !== 'number' ||
    !Number.isInteger(source['chartId'])
  ) {
    throw new Error('Chorus returned a chart row without a valid chartId');
  }
  const row = toChorusChartDbRow(source);
  return row && {...row, chartId: source['chartId']};
}
