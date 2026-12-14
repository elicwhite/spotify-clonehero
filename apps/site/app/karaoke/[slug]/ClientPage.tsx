'use client';

import {useEffect, useMemo, useState} from 'react';
import {Player} from '@remotion/player';
import {ChartResponseEncore} from '@musiccharts/core/chartSelection';
import type {Files} from '@musiccharts/core/preview/chorus-chart-processing';
import {
  useEncoreChart,
  type EncoreChart,
} from '@musiccharts/core/components/chart-search/useEncoreChart';
import {
  ChartLoadFailed,
  ChartLoadProgress,
} from '@musiccharts/core/components/chart-search/ChartLoadProgress';
import {
  parseLyrics,
  type LyricLine,
} from '@musiccharts/core/karaoke/parse-lyrics';
import {KaraokeVideo} from '../KaraokeVideo';
import {TREATMENTS, type TreatmentId} from '../treatments/types';
import ChartDetailLayout from '@musiccharts/core/components/chart-detail/ChartDetailLayout';
import SongHeader from '@musiccharts/core/components/chart-detail/SongHeader';

const FPS = 30;

interface KaraokeData {
  metadata: ChartResponseEncore;
  lines: LyricLine[];
  audioUrls: string[];
  albumArtUrl: string;
  songLength: number;
}

function audioFilesToBlobUrls(audioFiles: Files): string[] {
  return audioFiles.map(f => {
    const ext = f.fileName.split('.').pop()?.toLowerCase();
    let mime = 'audio/ogg';
    if (ext === 'mp3') mime = 'audio/mpeg';
    else if (ext === 'opus') mime = 'audio/opus';
    else if (ext === 'wav') mime = 'audio/wav';
    const blob = new Blob([f.data as Uint8Array<ArrayBuffer>], {type: mime});
    return URL.createObjectURL(blob);
  });
}

type KaraokeState =
  | {kind: 'pending'}
  | {kind: 'failed'; message: string}
  | {kind: 'ready'; data: KaraokeData};

function toKaraokeData(loaded: EncoreChart): KaraokeState {
  const {chart, audioFiles, metadata} = loaded;
  const vocals = chart.vocalTracks.parts['vocals'];
  const rawLyrics = vocals?.notePhrases.flatMap(p => p.lyrics) ?? [];
  const vocalPhrases = vocals?.notePhrases ?? [];
  const lines = parseLyrics(rawLyrics, vocalPhrases);

  if (lines.length === 0) {
    return {kind: 'failed', message: 'Could not parse lyrics from this chart'};
  }

  // Song length from metadata or estimate from last lyric line
  const songLength =
    (metadata.song_length ?? 0) > 0
      ? metadata.song_length!
      : lines[lines.length - 1].phraseEndMs + 5000;

  return {
    kind: 'ready',
    data: {
      metadata,
      lines,
      audioUrls: audioFilesToBlobUrls(audioFiles),
      albumArtUrl: `https://files.enchor.us/${metadata.albumArtMd5}.jpg`,
      songLength,
    },
  };
}

export default function ClientPage({md5}: {md5: string}) {
  const {state, retry} = useEncoreChart(md5);
  const [treatment, setTreatment] = useState<TreatmentId>('highlight');

  const karaoke = useMemo<KaraokeState>(
    () => (state.kind === 'ready' ? toKaraokeData(state) : {kind: 'pending'}),
    [state],
  );

  // Clean up blob URLs when the chart changes or the page closes
  useEffect(() => {
    if (karaoke.kind !== 'ready') return;
    const {audioUrls} = karaoke.data;
    return () => audioUrls.forEach(url => URL.revokeObjectURL(url));
  }, [karaoke]);

  if (state.kind === 'loading') {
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
  }

  if (state.kind === 'failed') {
    return <ChartLoadFailed message={state.message} onRetry={retry} />;
  }

  if (karaoke.kind === 'failed') {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-20">
        <p className="text-destructive">{karaoke.message}</p>
      </div>
    );
  }

  if (karaoke.kind !== 'ready') return null;
  const karaokeData = karaoke.data;

  const durationInFrames = Math.ceil((karaokeData.songLength / 1000) * FPS);

  return (
    <ChartDetailLayout
      backHref="/karaoke"
      sidebar={
        <div className="space-y-2">
          <label className="text-sm font-medium">Video Style</label>
          <div className="flex flex-col gap-2">
            {TREATMENTS.map(t => (
              <button
                key={t.id}
                onClick={() => setTreatment(t.id)}
                className={`px-4 py-2 rounded font-medium cursor-pointer transition-colors text-left ${
                  treatment === t.id
                    ? 'bg-foreground text-background'
                    : 'bg-muted text-foreground hover:bg-accent'
                }`}>
                {t.label}
              </button>
            ))}
          </div>
        </div>
      }>
      <div className="md:pt-4 md:px-4 pt-2 flex-1 flex flex-col overflow-hidden">
        <SongHeader
          name={karaokeData.metadata.name}
          artist={karaokeData.metadata.artist}
          charter={karaokeData.metadata.charter}
        />

        <div className="flex-1 flex items-start justify-center">
          <Player
            component={KaraokeVideo}
            inputProps={{
              lines: karaokeData.lines,
              audioUrls: karaokeData.audioUrls,
              albumArtUrl: karaokeData.albumArtUrl,
              treatment,
            }}
            durationInFrames={durationInFrames}
            compositionWidth={1920}
            compositionHeight={1080}
            fps={FPS}
            controls
            numberOfSharedAudioTags={8}
            acknowledgeRemotionLicense
            errorFallback={({error}) => (
              <div className="flex items-center justify-center h-full bg-black text-red-400 p-8 text-center">
                <p>{error.message}</p>
              </div>
            )}
            style={{width: '100%', maxWidth: 1280, aspectRatio: '16/9'}}
          />
        </div>
      </div>
    </ChartDetailLayout>
  );
}
