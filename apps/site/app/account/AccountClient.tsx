'use client';

import {useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';

import {Button} from '@musiccharts/core/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@musiccharts/core/components/ui/card';
import {Star, Music, LogOut, Trash2} from 'lucide-react';
import {createClient} from '@musiccharts/core/supabase/client';
import {getAuthCallbackUrl} from '@musiccharts/core/supabase/auth-callback-url';
import {
  deleteCurrentUser,
  unfavoriteSongByHash,
} from '@musiccharts/core/supabase/accountActions';
import SpotifyIcon from '@musiccharts/core/components/SpotifyIcon';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@musiccharts/core/components/ui/alert-dialog';
import {getSheetMusicUrl} from '@musiccharts/core/song-urls/buildSheetMusicUrl';
import {SPOTIFY_SCOPES} from '@musiccharts/core/spotify-sdk/spotifyScopes';

type SavedSong = {
  hash: string;
  title: string;
  artist: string;
  charter: string;
  difficulty?: string;
  genre?: string;
};

export default function AccountClient({
  initialSavedSongs,
  spotifyLinked,
}: {
  initialSavedSongs: SavedSong[];
  spotifyLinked: boolean;
}) {
  const supabase = createClient();
  const router = useRouter();
  const [favoritedSongs, setFavoritedSongs] =
    useState<SavedSong[]>(initialSavedSongs);
  const [isSpotifyConnected, setIsSpotifyConnected] =
    useState<boolean>(spotifyLinked);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.push('/');
  };

  const handleSpotifyConnect = async () => {
    const redirectUrl = getAuthCallbackUrl('/account');
    const {error} = await supabase.auth.linkIdentity({
      // @ts-ignore
      provider: 'spotify',
      options: {
        redirectTo: redirectUrl,
        scopes: SPOTIFY_SCOPES,
      } as any,
    });
    if (!error) setIsSpotifyConnected(true);
  };

  const toggleFavorite = async (songId: string) => {
    const res = await unfavoriteSongByHash(songId);
    if (res?.ok) {
      setFavoritedSongs(songs => songs.filter(s => s.hash !== songId));
    }
  };

  const handleDeleteAccount = async () => {
    const res = await deleteCurrentUser();
    if (res?.ok) {
      router.push('/');
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8 max-w-4xl">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold text-foreground mb-2">
              My Account
            </h1>
          </div>
          <Button
            variant="outline"
            onClick={handleSignOut}
            className="flex items-center gap-2 bg-transparent">
            <LogOut className="h-4 w-4" />
            Sign Out
          </Button>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Music className="h-5 w-5 text-primary" />
                  Favorite Songs ({favoritedSongs.length})
                </CardTitle>
                <CardDescription>
                  Your favorite sheet music songs
                </CardDescription>
              </CardHeader>
              <CardContent>
                {favoritedSongs.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Music className="h-12 w-12 mx-auto mb-4 opacity-50" />
                    <p>No favorited songs yet</p>
                    <p className="text-sm">
                      Start exploring sheet music to build your collection!
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {favoritedSongs.map(song => (
                      <div
                        key={song.hash}
                        className="flex items-center justify-between p-4 border border-border rounded-lg hover:bg-muted/50 transition-colors">
                        <div className="flex-1">
                          <Link
                            prefetch={false}
                            href="/sheet-music/[slug]"
                            as={getSheetMusicUrl(
                              song.artist,
                              song.title,
                              song.hash,
                            )}
                            className="group flex items-start gap-3">
                            <div className="flex-1">
                              <h3 className="font-semibold text-foreground group-hover:text-primary transition-colors">
                                {song.title}{' '}
                                <span className="text-muted-foreground">
                                  by
                                </span>{' '}
                                {song.artist}
                              </h3>
                              <p className="text-sm text-muted-foreground mb-2">
                                charted by {song.charter}
                              </p>
                            </div>
                          </Link>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => toggleFavorite(song.hash)}
                          className="ml-4 p-2">
                          <Star
                            className="h-4 w-4 text-muted-foreground"
                            fill="currentColor"
                          />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="space-y-4">
            {!isSpotifyConnected && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <SpotifyIcon className="h-6 w-6" />
                    Link with Spotify
                  </CardTitle>
                  <CardDescription>
                    Connect your Spotify account for more features
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div className="text-sm text-muted-foreground space-y-2">
                      <ul className="list-disc pl-5 space-y-1">
                        <li>Find songs in your library</li>
                      </ul>
                    </div>
                    <Button
                      onClick={handleSpotifyConnect}
                      className="w-full bg-primary hover:bg-primary/90 text-primary-foreground">
                      <SpotifyIcon
                        variant="white"
                        className="mr-2 h-[21px] w-[21px]"
                      />
                      Connect Spotify
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            <Card className="border-destructive/20">
              <CardHeader>
                <CardTitle className="text-destructive">Danger Zone</CardTitle>
                <CardDescription>
                  Permanently delete your account and all data
                </CardDescription>
              </CardHeader>
              <CardContent>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      variant="destructive"
                      className="w-full flex items-center gap-2">
                      <Trash2 className="h-4 w-4" />
                      Delete Account
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>
                        Are you absolutely sure?
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        This action will permanently remove your account and
                        associated data. This cannot be undone.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        onClick={handleDeleteAccount}>
                        Confirm Delete
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
                <p className="text-xs text-muted-foreground mt-2 text-center">
                  This action cannot be undone
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
