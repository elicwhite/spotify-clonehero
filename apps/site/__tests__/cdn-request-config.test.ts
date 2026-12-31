import robots from '../app/robots';
import {loadNextConfig} from './loadNextConfig';

type HeaderRule = {
  source: string;
  headers: Array<{key: string; value: string}>;
};

function loadHeaders(): Promise<HeaderRule[]> {
  return loadNextConfig().headers();
}

describe('settings that limit CDN requests', () => {
  it('lets the browser reuse highway textures without revalidation', async () => {
    const rule = (await loadHeaders()).find(
      ({source}) => source === '/assets/preview/:path*',
    );
    const cacheControl = rule?.headers.find(
      ({key}) => key === 'Cache-Control',
    )?.value;

    const maxAge = Number(cacheControl?.match(/max-age=(\d+)/)?.[1]);
    expect(maxAge).toBeGreaterThanOrEqual(60 * 60 * 24 * 7);
  });

  it('keeps crawlers off song pages but lets link previews read them', () => {
    const rules = [robots().rules].flat();
    const everyone = rules.find(({userAgent}) => userAgent === '*');
    const previews = rules.find(({userAgent}) =>
      [userAgent].flat().includes('Discordbot'),
    );

    expect(everyone?.disallow).toEqual(
      expect.arrayContaining(['/sheet-music/', '/karaoke/']),
    );
    expect(previews?.disallow).toBeUndefined();
    expect(previews?.allow).toBe('/');
  });
});
