import test from 'node:test';
import assert from 'node:assert/strict';
import {
  prepareBackupPayload,
  mergePlaylistsNoDuplicates,
  rotateBackups,
  BackupMetadata,
} from './autoBackup';
import { Playlist } from '../types';

test('prepareBackupPayload exclut les clés sensibles et conserve les métadonnées', () => {
  const p1: Playlist = {
    id: 'pl_1',
    name: 'Ma Playlist',
    createdAt: 100,
    updatedAt: 100,
    tracks: [
      { id: 't1', title: 'Titre 1', artist: 'Artiste 1', duration: 180, source: 'jamendo' },
    ],
  };

  const payload = prepareBackupPayload([p1]);
  assert.equal(payload.version, '3.0.0');
  assert.equal(payload.playlists.length, 1);
  assert.equal(payload.playlists[0].name, 'Ma Playlist');
  assert.equal(payload.playlists[0].tracks[0].title, 'Titre 1');
  assert.equal((payload as any).youtubeApiKey, undefined, 'Les clés API ne doivent jamais être dans la sauvegarde');
});

test('mergePlaylistsNoDuplicates : restaurer deux fois ne duplique rien', () => {
  const p1: Playlist = {
    id: 'pl_1',
    name: 'Rock',
    createdAt: 100,
    updatedAt: 100,
    tracks: [
      { id: 't1', title: 'Song 1', artist: 'Artist 1', duration: 120, source: 'jamendo' },
    ],
  };

  const firstMerge = mergePlaylistsNoDuplicates([], [p1]);
  assert.equal(firstMerge.merged.length, 1);
  assert.equal(firstMerge.merged[0].tracks.length, 1);

  // Restaurer une deuxième fois exactement la même playlist
  const secondMerge = mergePlaylistsNoDuplicates(firstMerge.merged, [p1]);
  assert.equal(secondMerge.merged.length, 1);
  assert.equal(secondMerge.merged[0].tracks.length, 1);
  assert.equal(secondMerge.addedTracksCount, 0);
  assert.equal(secondMerge.addedPlaylistsCount, 0);
});

test('rotateBackups conserve un maximum de 7 versions', () => {
  const existing: BackupMetadata[] = [];
  for (let i = 1; i <= 7; i++) {
    existing.push({
      id: `b_${i}`,
      filename: `backup_${i}.json`,
      createdAt: i * 1000,
      sizeBytes: 500,
      itemCount: 10,
      isEncrypted: false,
    });
  }

  const newBackup: BackupMetadata = {
    id: 'b_new',
    filename: 'backup_new.json',
    createdAt: 8000,
    sizeBytes: 500,
    itemCount: 10,
    isEncrypted: false,
  };

  const { updatedList, removedBackups } = rotateBackups(existing, newBackup);
  assert.equal(updatedList.length, 7);
  assert.equal(updatedList[0].id, 'b_new');
  assert.equal(removedBackups.length, 1);
  assert.equal(removedBackups[0].id, 'b_1');
});
