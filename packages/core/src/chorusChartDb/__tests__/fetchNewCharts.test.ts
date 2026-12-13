import fetchNewCharts, {
  NEW_CHART_ID_OVERLAP,
  type ChartScanRange,
} from '../fetchNewCharts';
import {filterKeys} from '../types';

const mockFetchAdvanced = jest.fn();

jest.mock('../../search-encore', () => ({
  fetchAdvanced: (...args: unknown[]) => mockFetchAdvanced(...args),
}));

type TestChart = {
  chartId: number;
  groupId: number;
  name: string;
  artist: string;
  md5: string;
  charter: string;
  modifiedTime: string;
};

function chart(overrides: Partial<TestChart> & {chartId: number}): TestChart {
  return {
    groupId: overrides.chartId,
    name: `song-${overrides.chartId}`,
    artist: 'artist',
    md5: `md5-${overrides.chartId}`,
    charter: 'charter',
    modifiedTime: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function okResponse(data: TestChart[], found = data.length) {
  return {
    ok: true,
    status: 200,
    json: async () => ({found, data}),
  };
}

function respondWith(pages: TestChart[][]) {
  for (const page of pages) {
    mockFetchAdvanced.mockResolvedValueOnce(okResponse(page));
  }
  mockFetchAdvanced.mockResolvedValue(okResponse([]));
}

/** A full crawl resumed after `lastChartId`. */
function fullCrawl(lastChartId: number): ChartScanRange {
  return {modifiedAfter: new Date(0), knownMaxChartId: 0, lastChartId};
}

/**
 * Answers like Encore's advanced search over `catalog`: ascending chart ids
 * from `chartIdAtOrAfter`, filtered by `modifiedAfter` when it is sent.
 */
function serveCatalog(catalog: TestChart[], perPage = 3) {
  mockFetchAdvanced.mockImplementation(
    async (options: {modifiedAfter?: string; chartIdAtOrAfter: number}) => {
      const matching = catalog
        .filter(c => c.chartId >= options.chartIdAtOrAfter)
        .filter(
          c =>
            options.modifiedAfter == null ||
            Date.parse(c.modifiedTime) > Date.parse(options.modifiedAfter),
        )
        .sort((a, b) => a.chartId - b.chartId);
      return okResponse(matching.slice(0, perPage), matching.length);
    },
  );
}

beforeEach(() => {
  mockFetchAdvanced.mockReset();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('fetchNewCharts', () => {
  it('keeps Chorus track-level instrument metadata while removing hashes', () => {
    const filtered = filterKeys({
      md5: 'chart',
      notesData: {
        instruments: ['drums'],
        drumType: 1,
        trackHashes: [
          {instrument: 'drums', difficulty: 'expert', hash: 'secret'},
        ],
        noteCounts: [{instrument: 'drums', difficulty: 'expert', count: 1}],
      },
    });

    expect(filtered).toEqual({
      md5: 'chart',
      notesData: {
        instruments: ['drums'],
        drumType: 1,
        trackHashes: [{instrument: 'drums', difficulty: 'expert'}],
      },
    });
  });

  it('normalizes string years from Chorus API rows', () => {
    expect(filterKeys({year: '2023'})).toEqual({year: 2023});
  });

  // song.ini's year is free text — scan-chart types it as `string` for exactly
  // this reason. These spellings are all real values from the published dump.
  it.each([
    'Unknown Year',
    '1969 (September 26)',
    '2000s',
    '1987-1996',
    'Various',
    '????',
    '',
  ])('drops the unreadable year %p rather than failing the row', year => {
    expect(filterKeys({name: 'Song', year})).toEqual({name: 'Song'});
  });

  it('drops a drum type scan-chart does not define', () => {
    expect(filterKeys({notesData: {drumType: 99}}).notesData).toEqual({});
    expect(filterKeys({notesData: {drumType: 2}}).notesData).toEqual({
      drumType: 2,
    });
  });

  it('pages until the API stops returning charts', async () => {
    respondWith([
      [chart({chartId: 1}), chart({chartId: 2})],
      [chart({chartId: 3})],
    ]);

    const {charts} = await fetchNewCharts(fullCrawl(1), () => {});

    expect(charts.map(c => c.name)).toEqual(['song-1', 'song-2', 'song-3']);
    expect(mockFetchAdvanced).toHaveBeenCalledTimes(3);
    expect(mockFetchAdvanced.mock.calls[1][0]).toMatchObject({
      chartIdAtOrAfter: 3,
    });
    expect(mockFetchAdvanced.mock.calls[2][0]).toMatchObject({
      chartIdAtOrAfter: 4,
    });
  });

  it('keeps paging when a page only contains updates to known songs', async () => {
    respondWith([
      [
        chart({
          chartId: 10,
          groupId: 7,
          modifiedTime: '2026-01-01T00:00:00.000Z',
        }),
      ],
      // Same song, newer upload: no new songs, but there is another page after.
      [
        chart({
          chartId: 20,
          groupId: 7,
          modifiedTime: '2026-02-01T00:00:00.000Z',
        }),
      ],
      [chart({chartId: 30, groupId: 8})],
    ]);

    const {charts} = await fetchNewCharts(fullCrawl(1), () => {});

    expect(charts).toHaveLength(2);
    expect(charts.find(c => c.groupId === 7)!.modifiedTime).toBe(
      '2026-02-01T00:00:00.000Z',
    );
  });

  // Encore sends groupId as the negated versionGroupId, so every real chart
  // has a negative one. Fixtures using positive ids let a `groupId > 0` test
  // pass here while grouping nothing at all against the live API.
  it('groups revisions that share a negative Encore groupId', async () => {
    respondWith([
      [
        chart({
          chartId: 10,
          groupId: -7,
          modifiedTime: '2026-01-01T00:00:00.000Z',
        }),
        chart({
          chartId: 11,
          groupId: -7,
          modifiedTime: '2026-02-01T00:00:00.000Z',
        }),
        chart({chartId: 12, groupId: -8}),
      ],
    ]);

    const {charts} = await fetchNewCharts(fullCrawl(1), () => {});

    expect(charts).toHaveLength(2);
    expect(charts.find(c => c.groupId === -7)!.modifiedTime).toBe(
      '2026-02-01T00:00:00.000Z',
    );
  });

  it('keeps ungrouped charts separate when Encore reports no group', async () => {
    respondWith([
      [
        chart({chartId: 10, groupId: 0}),
        chart({chartId: 11, groupId: 0}),
        chart({chartId: 12, groupId: 0}),
      ],
    ]);

    const {charts} = await fetchNewCharts(fullCrawl(1), () => {});

    expect(charts).toHaveLength(3);
  });

  it('uses the md5 as a deterministic tie-breaker for equal revisions', async () => {
    respondWith([
      [
        chart({
          chartId: 10,
          groupId: 7,
          md5: 'a-version',
          modifiedTime: '2026-01-01T00:00:00.000Z',
        }),
        chart({
          chartId: 11,
          groupId: 7,
          md5: 'z-version',
          modifiedTime: '2026-01-01T00:00:00.000Z',
        }),
      ],
    ]);

    const {charts} = await fetchNewCharts(fullCrawl(1), () => {});

    expect(charts).toHaveLength(1);
    expect(charts[0].md5).toBe('z-version');
  });

  it('stops instead of looping when the chart id cursor stops advancing', async () => {
    mockFetchAdvanced.mockResolvedValue(
      okResponse([chart({chartId: 5, groupId: 5})]),
    );

    await fetchNewCharts(fullCrawl(5), () => {});

    expect(mockFetchAdvanced).toHaveBeenCalledTimes(1);
  });

  it('reports the highest chart id covered by each response', async () => {
    respondWith([
      [chart({chartId: 4}), chart({chartId: 9})],
      [chart({chartId: 11})],
    ]);

    const seen: number[] = [];
    await fetchNewCharts(fullCrawl(1), (_json, stats) => {
      seen.push(stats.lastChartId);
    });

    expect(seen).toEqual([9, 11, 11]);
  });

  it('merges seeded charts from an interrupted run into the result', async () => {
    respondWith([[chart({chartId: 5, groupId: 5})]]);

    const {charts, metadata} = await fetchNewCharts(fullCrawl(4), () => {}, {
      seedCharts: [
        {
          groupId: 1,
          name: 'song-1',
          artist: 'artist',
          md5: 'md5-1',
          charter: 'charter',
          modifiedTime: '2026-01-01T00:00:00.000Z',
        },
        {
          groupId: 2,
          name: 'song-2',
          artist: 'artist',
          md5: 'md5-2',
          charter: 'charter',
          modifiedTime: '2026-01-01T00:00:00.000Z',
        },
      ],
    });

    expect(charts.map(c => c.groupId).sort()).toEqual([1, 2, 5]);
    expect(metadata.totalSongs).toBe(3);
    expect(mockFetchAdvanced.mock.calls[0][0]).toMatchObject({
      chartIdAtOrAfter: 5,
    });
  });

  it('lets a seeded chart be replaced by a newer upload of the same song', async () => {
    respondWith([
      [
        chart({
          chartId: 5,
          groupId: 1,
          modifiedTime: '2026-03-01T00:00:00.000Z',
        }),
      ],
    ]);

    const {charts, metadata} = await fetchNewCharts(fullCrawl(4), () => {}, {
      seedCharts: [
        {
          groupId: 1,
          name: 'stale',
          artist: 'artist',
          md5: 'stale-md5',
          charter: 'charter',
          modifiedTime: '2026-01-01T00:00:00.000Z',
        },
      ],
    });

    expect(charts).toHaveLength(1);
    expect(charts[0].name).toBe('song-5');
    // The song was already counted by the interrupted run.
    expect(metadata.totalSongs).toBe(1);
  });

  it('keeps the original run start time when resuming', async () => {
    respondWith([[]]);

    const {metadata} = await fetchNewCharts(fullCrawl(1), () => {}, {
      runStartTime: new Date('2026-05-05T00:00:00.000Z'),
    });

    expect(metadata.lastRun).toBe('2026-05-05T00:00:00.000Z');
  });

  it('throws when the API answers with a client error', async () => {
    mockFetchAdvanced.mockResolvedValue({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
    });

    await expect(fetchNewCharts(fullCrawl(1), () => {})).rejects.toThrow(
      'Chorus responded 400: Bad Request',
    );
  });

  describe('incremental scans', () => {
    const cutoff = new Date('2026-06-01T00:00:00.000Z');
    const old = '2026-01-01T00:00:00.000Z';
    const recent = '2026-07-01T00:00:00.000Z';
    const knownMaxChartId = 2000;
    const unfilteredFromId = knownMaxChartId - NEW_CHART_ID_OVERLAP;

    const catalog = [
      chart({chartId: 10, modifiedTime: old}),
      chart({chartId: 20, modifiedTime: recent}),
      chart({chartId: 30, modifiedTime: old}),
      chart({chartId: 40, modifiedTime: recent}),
      chart({chartId: unfilteredFromId + 10, modifiedTime: old}),
      chart({chartId: knownMaxChartId, modifiedTime: recent}),
      // Indexed after the base was built, with a modifiedTime from before it.
      chart({chartId: knownMaxChartId + 5, modifiedTime: old}),
      chart({chartId: knownMaxChartId + 6, modifiedTime: recent}),
    ];
    const range = {modifiedAfter: cutoff, knownMaxChartId, lastChartId: 1};

    it('fetches new chart ids whatever their modifiedTime', async () => {
      serveCatalog(catalog);

      const {charts, metadata} = await fetchNewCharts(range, () => {});

      expect(charts.map(c => c.name).sort()).toEqual(
        [
          'song-20',
          'song-40',
          `song-${unfilteredFromId + 10}`,
          `song-${knownMaxChartId}`,
          `song-${knownMaxChartId + 5}`,
          `song-${knownMaxChartId + 6}`,
        ].sort(),
      );
      expect(metadata.maxChartId).toBe(knownMaxChartId + 6);
    });

    it('filters by modifiedAfter only below the new-chart range', async () => {
      serveCatalog(catalog);

      await fetchNewCharts(range, () => {});

      const calls = mockFetchAdvanced.mock.calls.map(([options]) => options);
      for (const options of calls) {
        expect(options.modifiedAfter != null).toBe(
          options.chartIdAtOrAfter <= unfilteredFromId,
        );
      }
      expect(calls).toContainEqual({chartIdAtOrAfter: unfilteredFromId + 1});
    });

    it('does not skip unmodified charts when a filtered page reaches into the new-chart range', async () => {
      // One page holds every modified chart, including some above the start
      // of the new-chart range. Paging on from that page's last id would skip
      // the unmodified chart at knownMaxChartId + 5.
      serveCatalog(catalog, 250);

      const seen: number[] = [];
      const {charts} = await fetchNewCharts(range, (_json, stats) => {
        seen.push(stats.lastChartId);
      });

      expect(seen[0]).toBe(unfilteredFromId);
      expect(charts.map(c => c.name)).toContain(`song-${knownMaxChartId + 5}`);
    });

    it('resumes inside the new-chart range without the filter', async () => {
      serveCatalog(catalog);

      const {charts, metadata} = await fetchNewCharts(
        {...range, lastChartId: knownMaxChartId},
        () => {},
      );

      expect(charts.map(c => c.name).sort()).toEqual(
        [`song-${knownMaxChartId + 5}`, `song-${knownMaxChartId + 6}`].sort(),
      );
      expect(
        mockFetchAdvanced.mock.calls.every(
          ([options]) => options.modifiedAfter == null,
        ),
      ).toBe(true);
      expect(metadata.maxChartId).toBe(knownMaxChartId + 6);
    });

    it('keeps the known max chart id when nothing new was indexed', async () => {
      serveCatalog(catalog.filter(c => c.chartId <= knownMaxChartId));

      const {metadata} = await fetchNewCharts(range, () => {});

      expect(metadata.maxChartId).toBe(knownMaxChartId);
    });

    it('fetches every chart on a full crawl, with no modifiedAfter', async () => {
      serveCatalog(catalog);

      const {charts} = await fetchNewCharts(fullCrawl(1), () => {});

      expect(charts).toHaveLength(catalog.length);
      expect(
        mockFetchAdvanced.mock.calls.every(
          ([options]) => options.modifiedAfter == null,
        ),
      ).toBe(true);
    });
  });
});
