import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSpotifyUrl, parseSpotifyDataExport } from './spotify';

test('parseSpotifyUrl extrait correctement les liens de titre, album et playlist', () => {
  const track = parseSpotifyUrl('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=123');
  assert.ok(track !== null);
  assert.equal(track?.type, 'track');
  assert.equal(track?.id, '4cOdK2wGLETKBW3PvgPWqT');
  assert.equal(track?.cleanUrl, 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT');

  const album = parseSpotifyUrl('https://open.spotify.com/album/1DFixLWuPkv3KT3TnV35m3');
  assert.equal(album?.type, 'album');
  assert.equal(album?.id, '1DFixLWuPkv3KT3TnV35m3');

  const playlist = parseSpotifyUrl('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M');
  assert.equal(playlist?.type, 'playlist');
  assert.equal(playlist?.id, '37i9dQZF1DXcBWIGoYBM5M');

  assert.equal(parseSpotifyUrl('https://youtube.com/watch?v=123'), null);
});

test('parseSpotifyDataExport lit correctement un export de bibliothèque YourLibrary.json', () => {
  const json = JSON.stringify({
    tracks: [
      { artist: 'Queen', track: 'Bohemian Rhapsody', album: 'A Night at the Opera' },
      { artist: 'David Bowie', track: 'Heroes', album: 'Heroes' },
    ],
  });

  const res = parseSpotifyDataExport(json);
  assert.equal(res.playlists.length, 1);
  assert.equal(res.totalTracks, 2);
  assert.equal(res.playlists[0].tracks[0].title, 'Bohemian Rhapsody');
  assert.equal(res.playlists[0].tracks[0].artist, 'Queen');
  assert.equal(res.playlists[0].tracks[1].artist, 'David Bowie');
});

test('parseSpotifyDataExport lit correctement un export de playlists.json', () => {
  const json = JSON.stringify({
    playlists: [
      {
        name: 'Rock Classics',
        items: [
          { track: { trackName: 'Hotel California', artistName: 'Eagles' } },
        ],
      },
      {
        name: 'Chill Vibes',
        items: [
          { track: { trackName: 'Weightless', artistName: 'Marconi Union' } },
        ],
      },
    ],
  });

  const res = parseSpotifyDataExport(json);
  assert.equal(res.playlists.length, 2);
  assert.equal(res.totalTracks, 2);
  assert.equal(res.playlists[0].name, 'Rock Classics');
  assert.equal(res.playlists[0].tracks[0].title, 'Hotel California');
  assert.equal(res.playlists[1].name, 'Chill Vibes');
});

test('parseSpotifyDataExport rejette les JSON invalides avec message clair', () => {
  assert.throws(() => parseSpotifyDataExport('pas du json'), /valide/);
});
