import type {MetadataRoute} from 'next';

/** The bots that fetch a page to draw a link preview when a user shares it. */
const LINK_PREVIEW_BOTS = [
  'Discordbot',
  'Twitterbot',
  'facebookexternalhit',
  'Slackbot',
  'Slackbot-LinkExpanding',
  'TelegramBot',
  'WhatsApp',
  'LinkedInBot',
];

/**
 * Every chart in the catalog has its own song page, and each page is rendered
 * on demand. A crawler that walks them makes tens of thousands of requests for
 * pages that hold no text of their own, so only link-preview bots may read them.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {userAgent: LINK_PREVIEW_BOTS, allow: '/'},
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/sheet-music/', '/karaoke/', '/api/', '/auth/'],
      },
    ],
  };
}
