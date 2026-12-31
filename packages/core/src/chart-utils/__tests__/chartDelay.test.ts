import {parseChartFile} from '@eliwhite/scan-chart';
import {
  readChart,
  readChartForEditing,
  writeChartFolder,
} from '../../chart-edit';
import {applyIniDelay, getChartDelayMs} from '../chartDelay';

describe('getChartDelayMs', () => {
  it('returns 0 when metadata is undefined', () => {
    expect(getChartDelayMs(undefined)).toBe(0);
  });

  it('returns 0 when metadata has no delay or chart_offset', () => {
    expect(getChartDelayMs({})).toBe(0);
  });

  it('returns positive delay in ms', () => {
    expect(getChartDelayMs({delay: 2000})).toBe(2000);
  });

  it('returns negative delay in ms', () => {
    expect(getChartDelayMs({delay: -500})).toBe(-500);
  });

  it('falls back to chart_offset, which is already in ms', () => {
    expect(getChartDelayMs({chart_offset: 1500})).toBe(1500);
  });

  it('falls back to negative chart_offset', () => {
    expect(getChartDelayMs({chart_offset: -500})).toBe(-500);
  });

  it('delay takes precedence over chart_offset', () => {
    expect(getChartDelayMs({delay: 3000, chart_offset: 1000})).toBe(3000);
  });

  it('uses chart_offset when delay is 0', () => {
    expect(getChartDelayMs({delay: 0, chart_offset: 2000})).toBe(2000);
  });

  it('returns 0 when delay is 0 and chart_offset is undefined', () => {
    expect(getChartDelayMs({delay: 0})).toBe(0);
  });

  it('returns 0 when chart_offset is 0', () => {
    expect(getChartDelayMs({chart_offset: 0})).toBe(0);
  });

  it('reads a .chart [Song] Offset in seconds as ms', () => {
    const chart = [
      '[Song]',
      '{',
      '  Resolution = 192',
      '  Offset = -2',
      '}',
      '[SyncTrack]',
      '{',
      '  0 = TS 4',
      '  0 = B 120000',
      '}',
      '[ExpertSingle]',
      '{',
      '  0 = N 0 0',
      '}',
    ].join('\n');
    const doc = readChart([
      {fileName: 'notes.chart', data: new TextEncoder().encode(chart)},
    ]);

    expect(getChartDelayMs(doc.parsedChart.metadata)).toBe(-2000);
  });
});

describe('applyIniDelay', () => {
  const encode = (text: string) => new TextEncoder().encode(text);
  const chartBytes = encode(
    [
      '[Song]',
      '{',
      '  Resolution = 192',
      '  Offset = -2',
      '}',
      '[SyncTrack]',
      '{',
      '  0 = TS 4',
      '  0 = B 120000',
      '}',
      '[ExpertSingle]',
      '{',
      '  0 = N 0 0',
      '}',
    ].join('\n'),
  );
  const modifiers = {
    song_length: 0,
    hopo_frequency: 0,
    eighthnote_hopo: false,
    multiplier_note: 0,
    sustain_cutoff_threshold: -1,
    chord_snap_threshold: 0,
    five_lane_drums: false,
    pro_drums: false,
  };
  const folder = (ini: string | null) => [
    {fileName: 'notes.chart', data: chartBytes},
    ...(ini === null ? [] : [{fileName: 'song.ini', data: encode(ini)}]),
  ];
  /** The delay a page gets from `parseChartFile` plus the folder's song.ini. */
  const pageDelayMs = (ini: string | null) =>
    getChartDelayMs(
      applyIniDelay(parseChartFile(chartBytes, 'chart', modifiers), folder(ini))
        .metadata,
    );

  it('applies the song.ini delay that parseChartFile cannot see', () => {
    expect(pageDelayMs('[song]\nname = T\ndelay = 300\n')).toBe(300);
  });

  it('matches the delay the chart editor reads from the same files', () => {
    const ini = '[song]\nname = T\ndelay = 300\n';
    const editorMs = getChartDelayMs(
      readChart(folder(ini)).parsedChart.metadata,
    );

    expect(pageDelayMs(ini)).toBe(editorMs);
  });

  it('keeps the .chart Offset when song.ini has no delay', () => {
    expect(pageDelayMs('[song]\nname = T\n')).toBe(-2000);
    expect(pageDelayMs(null)).toBe(-2000);
  });

  it('falls back to the .chart Offset when song.ini delay is 0', () => {
    expect(pageDelayMs('[song]\nname = T\ndelay = 0\n')).toBe(-2000);
  });

  // Clone Hero's rules, with the cases from chart-preview's chartTiming.test.ts.
  // The .chart file in `folder` sets Offset = -2, so -2000 means that the
  // delay was 0 or not readable.
  const cases: [name: string, line: string, expectedMs: number][] = [
    ['whole ms', 'delay = 4310', 4310],
    ['negative ms', 'delay = -500', -500],
    ['seconds', 'delay = 0.33', 330],
    ['negative seconds', 'delay = -1.5', -1500],
    ['seconds with a zero fraction', 'delay = 2.0', 2000],
    ['seconds without a leading zero', 'delay = .25', 250],
    ['seconds in single precision', 'delay = 0.29', 290],
    ['seconds truncated to whole ms', 'delay = 0.0019', 1],
    ['the largest 32-bit value', 'delay = 2147483647', 2147483647],
    ['a value above 32 bits', 'delay = 2147483648', -2000],
    ['seconds above 32 bits', 'delay = 3000000.0', -2000],
    ['text', 'delay = abc', -2000],
    ['a number with text after it', 'delay = 12abc', -2000],
    ['malformed seconds', 'delay = 1.2.3', -2000],
    ['an empty value', 'delay =', -2000],
    ['the last of repeated keys', 'delay = 100\ndelay = 200', 200],
    ['a key in a different case', 'Delay = 700', 700],
    ['a comment', '; delay = 700', -2000],
  ];

  it.each(cases)('reads %s', (_name, line, expectedMs) => {
    const ini = `[song]\nname = T\n${line}\n`;

    expect(pageDelayMs(ini)).toBe(expectedMs);
    for (const read of [readChart, readChartForEditing]) {
      expect(getChartDelayMs(read(folder(ini)).parsedChart.metadata)).toBe(
        expectedMs,
      );
    }
  });

  it('reads a UTF-16 song.ini', () => {
    const ini = '\ufeff[Song]\r\nname = T\r\ndelay = 0.33\r\n';
    const data = new Uint8Array(
      Uint16Array.from(ini, c => c.charCodeAt(0)).buffer,
    );
    const files = [
      {fileName: 'notes.chart', data: chartBytes},
      {fileName: 'song.ini', data},
    ];

    expect(getChartDelayMs(readChart(files).parsedChart.metadata)).toBe(330);
  });

  it('keeps a delay in seconds through a save and a reload', () => {
    const doc = readChart(folder('[song]\nname = T\ndelay = 0.33\n'));
    const written = writeChartFolder(doc);
    const iniText = new TextDecoder().decode(
      written.find(f => f.fileName === 'song.ini')!.data,
    );

    expect(iniText).toMatch(/^delay = 330$/m);
    expect(getChartDelayMs(readChart(written).parsedChart.metadata)).toBe(330);
  });
});
