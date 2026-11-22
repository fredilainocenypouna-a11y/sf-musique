import test from 'node:test';
import assert from 'node:assert/strict';
import {
  savePlaylist,
  getAllPlaylists,
  deletePlaylist,
  getAppData,
  setAppData,
  saveCustomLyrics,
  getCustomLyrics,
  saveOfflineTrack,
  getAllOfflineTracks,
  deleteOfflineTrack,
  saveLocalAudioFile,
  getAllLocalAudioFiles,
  deleteLocalAudioFile,
  clearAllLocalData,
} from './db';
import { Playlist, Track } from '../types';

test('db fallback handles appData storage and retrieval safely without IndexedDB', async () => {
  await setAppData('test_key', { hello: 'world', count: 42 });
  const result = await getAppData<{ hello: string; count: number }>('test_key', { hello: '', count: 0 });
  assert.deepEqual(result, { hello: 'world', count: 42 });

  const fallback = await getAppData<string>('non_existent', 'default_val');
  assert.equal(fallback, 'default_val');
});

test('db fallback handles playlist lifecycle safely without throwing', async () => {
  const pl: Playlist = {
    id: 'test_pl_1',
    name: 'Test Playlist',
    description: 'Une playlist de test',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    tracks: [],
  };

  await savePlaylist(pl);
  const all = await getAllPlaylists();
  assert.ok(all.some((p) => p.id === 'test_pl_1'));

  await deletePlaylist('test_pl_1');
  const allAfter = await getAllPlaylists();
  assert.ok(!allAfter.some((p) => p.id === 'test_pl_1'));
});

test('db fallback handles custom lyrics storage safely', async () => {
  const lrc = '[00:05.00] Test Lyric Line\n[00:10.00] Another Line';
  await saveCustomLyrics('track_123', lrc);
  const loaded = await getCustomLyrics('track_123');
  assert.equal(loaded, lrc);

  const missing = await getCustomLyrics('missing_track');
  assert.equal(missing, null);
});

test('db fallback handles offline tracks and local files gracefully', async () => {
  const mockTrack: Track = {
    id: 'off_1',
    title: 'Offline Song',
    artist: 'Offline Artist',
    duration: 180,
    source: 'jamendo',
  };
  const mockBlob = new Blob(['mock audio data'], { type: 'audio/mpeg' });

  await saveOfflineTrack(mockTrack, mockBlob);
  const offlineTracks = await getAllOfflineTracks();
  assert.ok(offlineTracks.some((t) => t.id === 'off_1'));

  await deleteOfflineTrack('off_1');
  const offlineAfter = await getAllOfflineTracks();
  assert.ok(!offlineAfter.some((t) => t.id === 'off_1'));

  // Test local files
  const mockFile = new File(['audio content'], 'my-song.mp3', { type: 'audio/mpeg' });
  const id = await saveLocalAudioFile(mockFile);
  assert.ok(typeof id === 'number');

  const files = await getAllLocalAudioFiles();
  assert.ok(files.some((f) => f.title === 'my-song'));

  await deleteLocalAudioFile(id);
  const filesAfter = await getAllLocalAudioFiles();
  assert.ok(!filesAfter.some((f) => f.id === id));
});

test('clearAllLocalData clears stored items safely', async () => {
  await setAppData('temp_to_clear', 'exists');
  await clearAllLocalData();
  const res = await getAppData('temp_to_clear', null);
  assert.equal(res, null);
});
