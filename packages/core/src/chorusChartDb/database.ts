import {useState, useCallback} from 'react';
import type {ChorusChartProgress} from './';
import {getServerChartsDataVersion} from './serverVersions';
import fetchNewCharts from './fetchNewCharts';
import {loadChartDbDump} from './chartDbAssets';
import {
  upsertCharts,
  getChartsDataVersion,
  getMaxChartId,
  setMaxChartId,
  replaceChorusCatalog,
  createScanSession,
  updateScanProgress,
  completeScanSession,
} from '../local-db/chorus';
import {getLastScanSession} from '../local-db/chorus/scanning';
import {getLocalDb} from '../local-db/client';
import {CHORUS_CATALOG_LOCK, getWebLocks, withWebLock} from '../web-locks';

const DEBUG = true;

export function useChorusChartDb(): [
  ChorusChartProgress,
  (abort: AbortController) => Promise<void>,
] {
  const [progress, setProgress] = useState<ChorusChartProgress>({
    status: 'idle',
    numFetched: 0,
    numTotal: 0,
  });

  const run = useCallback(async (abort: AbortController): Promise<void> => {
    if (abort.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    setProgress(progress => ({
      ...progress,
      status: 'fetching',
    }));

    try {
      // Every path below ends in a locked section, so an unusable LockManager
      // is fatal whichever one runs. Failing here rather than in two places
      // also stops a dump being downloaded that could never be installed.
      const locks = getWebLocks();
      if (!locks) {
        throw new Error(
          'This browser does not support cross-tab catalog synchronization',
        );
      }

      debugLog('Checking for server data updates');
      const localDataVersion = await getChartsDataVersion();
      const serverDataVersion = await getServerChartsDataVersion();

      if (localDataVersion !== serverDataVersion) {
        setProgress(progress => ({
          ...progress,
          status: 'fetching-dump',
        }));

        const installCatalog = async () => {
          // Another tab may have completed the replacement while this tab
          // waited for the lock. Re-check before downloading or writing.
          if ((await getChartsDataVersion()) === serverDataVersion) {
            return;
          }

          // Download and validate the complete dump before touching the
          // current catalog. A failed fetch therefore preserves old data.
          const dump = await loadChartDbDump(serverDataVersion);
          if (abort.signal.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }

          const db = await getLocalDb();
          await db.transaction().execute(async trx => {
            await replaceChorusCatalog(
              trx,
              dump.charts,
              serverDataVersion,
              dump.lastRun,
              dump.maxChartId,
            );
          });
        };

        await withWebLock(CHORUS_CATALOG_LOCK, locks, installCatalog);
      }

      setProgress(progress => ({
        ...progress,
        status: 'updating-db',
      }));
      debugLog('Fetching updated charts');

      await withWebLock(CHORUS_CATALOG_LOCK, locks, () =>
        getUpdatedCharts((_, stats) => {
          setProgress(progress => ({
            ...progress,
            numFetched: stats.totalSongsFound,
            numTotal: stats.totalSongsToFetch,
          }));
        }),
      );
      debugLog('Done fetching charts');
    } catch (error) {
      setProgress(progress => ({
        ...progress,
        status: 'error',
      }));
      throw error;
    }

    setProgress(progress => ({
      ...progress,
      status: 'complete',
    }));
  }, []);

  return [progress, run];
}

/**
 * The whole scan runs in one transaction, so it either lands completely or not
 * at all, and there is never a partial scan to resume: each scan starts from
 * the last completed one.
 */
async function getUpdatedCharts(
  onEachResponse: Parameters<typeof fetchNewCharts>[1],
) {
  // A completed scan saw every chart modified before it started. Charts
  // modified while it ran may have landed at ids it had already passed, so the
  // next scan starts from its start time, not its completion time.
  const lastScanSession = await getLastScanSession();
  const modifiedAfter =
    lastScanSession?.status === 'completed'
      ? new Date(lastScanSession.started_at)
      : new Date(0);
  const knownMaxChartId = await getMaxChartId();

  const db = await getLocalDb();
  await db.transaction().execute(async trx => {
    const id = await createScanSession(trx, modifiedAfter, 1);

    let updatePromises = Promise.resolve();

    const {metadata} = await fetchNewCharts(
      {modifiedAfter, knownMaxChartId, lastChartId: 1},
      (json, stats) => {
        updatePromises = updatePromises.then(async () => {
          await upsertCharts(trx, json);
          await updateScanProgress(trx, id, stats.lastChartId);
        });

        onEachResponse(json, stats);
      },
    );

    await updatePromises;

    await setMaxChartId(trx, metadata.maxChartId);
    await completeScanSession(trx, id);
  });
}

function debugLog(message: string) {
  if (DEBUG) {
    console.log(message);
  }
}
