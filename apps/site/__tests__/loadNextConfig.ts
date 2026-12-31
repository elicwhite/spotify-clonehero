/**
 * Loads `next.config.js` as the framework sees it, without the Sentry wrapper.
 *
 * `NODE_ENV` is forced to `development` before the require, so the file skips
 * `withSentryConfig`. That branch is a build concern, not a routing one.
 */
export function loadNextConfig() {
  const previous = process.env.NODE_ENV;
  (process.env as any).NODE_ENV = 'development';
  try {
    jest.resetModules();
    return require('../next.config.js');
  } finally {
    (process.env as any).NODE_ENV = previous;
  }
}
