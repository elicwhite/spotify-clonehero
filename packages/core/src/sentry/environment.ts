export type SentryEnvironment = 'production' | 'preview' | 'development';

export function getSentryEnvironment(
  vercelEnvironment: string | undefined,
): SentryEnvironment {
  if (vercelEnvironment === 'production' || vercelEnvironment === 'preview') {
    return vercelEnvironment;
  }

  return 'development';
}

export function isSentryEnabled(environment: SentryEnvironment): boolean {
  return environment !== 'development';
}

/**
 * The share of traces the browser and the server record. Each recorded browser
 * trace is sent through the `/monitoring` tunnel, so it is a billed CDN
 * request. Both sides use one rate because a page load continues the server's
 * trace and takes its sampling decision. Errors are not sampled.
 */
export const TRACES_SAMPLE_RATE = 0.1;
