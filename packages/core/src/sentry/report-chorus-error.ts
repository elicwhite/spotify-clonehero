import * as Sentry from '@sentry/nextjs';
import {isChorusUnavailableError} from '../chorus-errors';

/**
 * Reports a failed Chorus request that a caller shows to the user instead of
 * throwing. An outage ({@link isChorusUnavailableError}) is not our bug and is
 * left out; anything else, such as a request the API rejects, is reported.
 */
export function reportChorusError(error: unknown): void {
  if (isChorusUnavailableError(error)) return;
  Sentry.captureException(error);
}
