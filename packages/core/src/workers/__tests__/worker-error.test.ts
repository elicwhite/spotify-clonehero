/**
 * @jest-environment jsdom
 */
import * as Sentry from '@sentry/nextjs';

import {reportInfraError} from '../../sentry/report-infra-error';
import {fromWorkerError, toWorkerError} from '../worker-error';

jest.mock('@sentry/nextjs', () => ({captureException: jest.fn()}));

const captureException = Sentry.captureException as jest.Mock;

beforeEach(() => captureException.mockClear());

it('reports a worker failure by its class and worker frames, not its message', () => {
  const inWorker = new DOMException(
    'quota hit writing song.opus',
    'QuotaExceededError',
  );
  inWorker.stack =
    'QuotaExceededError: quota hit writing song.opus\n' +
    '    at writeStem (pipeline-worker.ts:120:5)';

  // `postMessage` structured-clones the payload, which drops any prototype.
  const posted = structuredClone(toWorkerError(inWorker));
  reportInfraError(fromWorkerError(posted), {
    summary: 'assist run failed at download-beat-model',
    tags: {},
  });

  const [sent] = captureException.mock.calls[0] as [Error];
  expect(sent.name).toBe('QuotaExceededError');
  expect(sent.message).toBe(
    'assist run failed at download-beat-model (QuotaExceededError)',
  );
  expect(sent.stack).toContain('at writeStem (pipeline-worker.ts:120:5)');
  expect(sent.stack).not.toContain('song.opus');
});

it('keeps the message for the client to show', () => {
  expect(
    fromWorkerError(toWorkerError(new TypeError('Failed to fetch'))),
  ).toMatchObject({
    name: 'TypeError',
    message: 'Failed to fetch',
  });
  expect(fromWorkerError(toWorkerError('boom')).message).toBe('boom');
});
