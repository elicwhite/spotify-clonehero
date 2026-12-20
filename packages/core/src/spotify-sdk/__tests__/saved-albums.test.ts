jest.mock('sqlocal/kysely', () => ({SQLocalKysely: jest.fn()}), {
  virtual: true,
});

import type {SpotifyApi} from '@spotify/web-api-ts-sdk';
import {SpotifyInsufficientScopeError} from '../ClientInstance';
import {getAllSavedAlbums} from '../SpotifyFetching';

function sdkWith(savedAlbums: jest.Mock): SpotifyApi {
  return {currentUser: {albums: {savedAlbums}}} as unknown as SpotifyApi;
}

const album = (id: string) => ({album: {id}, added_at: ''});

describe('getAllSavedAlbums', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('pages through every saved album', async () => {
    const savedAlbums = jest
      .fn()
      .mockResolvedValueOnce({total: 51, items: [album('a')]})
      .mockResolvedValueOnce({total: 51, items: [album('b')]});

    const items = await getAllSavedAlbums(sdkWith(savedAlbums));

    expect(items.map(i => i.album.id)).toEqual(['a', 'b']);
    expect(savedAlbums).toHaveBeenCalledWith(50, 50);
  });

  it('ends the scan when the SDK returns an empty body', async () => {
    const savedAlbums = jest.fn().mockResolvedValueOnce(null);

    await expect(getAllSavedAlbums(sdkWith(savedAlbums))).resolves.toEqual([]);
  });

  it('skips albums when the token lacks the library scope', async () => {
    const savedAlbums = jest
      .fn()
      .mockRejectedValueOnce(
        new SpotifyInsufficientScopeError('Insufficient client scope'),
      );

    await expect(getAllSavedAlbums(sdkWith(savedAlbums))).resolves.toEqual([]);
  });

  it('still fails on other errors', async () => {
    const savedAlbums = jest.fn().mockRejectedValueOnce(new Error('offline'));

    await expect(getAllSavedAlbums(sdkWith(savedAlbums))).rejects.toThrow(
      'offline',
    );
  });
});
