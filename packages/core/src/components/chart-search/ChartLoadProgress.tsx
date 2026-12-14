'use client';

import {Loader2} from 'lucide-react';
import {Button} from '../ui/button';
import {Progress} from '../ui/progress';
import type {DownloadProgress} from '../../preview/chorus-chart-processing';

/** Where an Encore chart is on its way from a link to the screen. */
export type ChartLoadStage =
  | {kind: 'finding'}
  | ({kind: 'downloading'} & DownloadProgress)
  | {kind: 'reading'};

function formatMegabytes(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function stageText(stage: ChartLoadStage): string {
  switch (stage.kind) {
    case 'finding':
      return 'Finding the chart';
    case 'downloading':
      return 'Downloading the chart and audio';
    case 'reading':
      return 'Reading the chart';
  }
}

function downloadedText(stage: ChartLoadStage): string {
  if (stage.kind !== 'downloading') return '';
  if (stage.total == null) return formatMegabytes(stage.loaded);
  return `${formatMegabytes(stage.loaded)} of ${formatMegabytes(stage.total)}`;
}

function percent(stage: ChartLoadStage): number | null {
  if (stage.kind === 'reading') return 100;
  if (stage.kind !== 'downloading' || stage.total == null) return null;
  return (stage.loaded / stage.total) * 100;
}

export function ChartLoadProgress({
  stage,
  title,
}: {
  stage: ChartLoadStage;
  title?: string | undefined;
}) {
  const value = percent(stage);
  return (
    <div
      className="mx-auto flex w-full max-w-md flex-col gap-3 px-4 py-20"
      role="status"
      aria-live="polite">
      {title ? <p className="text-lg font-semibold">{title}</p> : null}
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          {stageText(stage)}…
        </span>
        <span className="tabular-nums text-muted-foreground">
          {downloadedText(stage)}
        </span>
      </div>
      {value == null ? (
        <div className="h-2 w-full animate-pulse rounded-full bg-primary/30" />
      ) : (
        <Progress value={value} aria-label={stageText(stage)} />
      )}
    </div>
  );
}

export function ChartLoadFailed({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-start gap-3 px-4 py-20">
      <p className="text-destructive">{message}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
