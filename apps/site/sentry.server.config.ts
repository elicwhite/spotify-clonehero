// This file configures the initialization of Sentry on the server.
// The config you add here will be used whenever the server handles a request.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from '@sentry/nextjs';
import {
  getSentryEnvironment,
  isSentryEnabled,
  TRACES_SAMPLE_RATE,
} from '@musiccharts/core/sentry/environment';

const sentryEnvironment = getSentryEnvironment(process.env['VERCEL_ENV']);

Sentry.init({
  dsn: 'https://ef4de5241935af48ae2c81fbc23c6a46@o4506522084048896.ingest.us.sentry.io/4506522086080512',

  environment: sentryEnvironment,

  enabled: isSentryEnabled(sentryEnvironment),

  // Define how likely traces are sampled. Adjust this value in production, or use tracesSampler for greater control.
  tracesSampleRate: TRACES_SAMPLE_RATE,

  // Enable sending user PII (Personally Identifiable Information)
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/options/#sendDefaultPii
  sendDefaultPii: true,
});
