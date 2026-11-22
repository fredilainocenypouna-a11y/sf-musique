/**
 * Module Sauvegarde automatique dans un dossier (Module H) pour SF Musique 3.0
 * Rotation sur 7 versions, fusion sans doublons, exclusion des clés API privées,
 * chiffrement optionnel par mot de passe.
 */

import { Playlist, Track } from '../types';

export interface BackupDataV3 {
  version: '3.0.0';
  app: 'SF Musique';
  createdAt: number;
  deviceId: string;
  playlists: Playlist[];
  favoriteIds?: string[];
  historyCount?: number;
  // Les clés API sont STRICTEMENT EXCLUES de toute sauvegarde !
}

export interface BackupMetadata {
  id: string;
  filename: string;
  createdAt: number;
  sizeBytes: number;
  itemCount: number;
  isEncrypted: boolean;
}

const MAX_VERSIONS = 7;
const BACKUP_INDEX_KEY = 'sf_backup_index_v3';

export function getDeviceId(): string {
  try {
    let id = typeof localStorage !== 'undefined' ? localStorage.getItem('sf_device_id_v3') : null;
    if (!id) {
      id = `dev_${Math.random().toString(36).substring(2, 9)}_${Date.now()}`;
      if (typeof localStorage !== 'undefined') localStorage.setItem('sf_device_id_v3', id);
    }
    return id;
  } catch {
    return 'dev_unknown';
  }
}

/**
 * Prépare les données à sauvegarder en nettoyant toute clé privée ou adresse sensible.
 */
export function prepareBackupPayload(playlists: Playlist[]): BackupDataV3 {
  // Cloner et filtrer
  const cleanPlaylists: Playlist[] = playlists.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    tracks: p.tracks.map((t) => ({
      id: t.id,
      title: t.title,
      artist: t.artist,
      album: t.album,
      duration: t.duration,
      source: t.source,
      youtubeId: t.youtubeId,
      audioUrl: t.audioUrl,
      genre: t.genre,
      year: t.year,
      license: t.license,
      sourceUrl: t.sourceUrl,
    })),
  }));

  return {
    version: '3.0.0',
    app: 'SF Musique',
    createdAt: Date.now(),
    deviceId: getDeviceId(),
    playlists: cleanPlaylists,
  };
}

/**
 * Fusionne des playlists importées avec les playlists existantes SANS DOUBLONS.
 * Critère du cahier des charges : « restaurer deux fois ne duplique rien ».
 */
export function mergePlaylistsNoDuplicates(existing: Playlist[], incoming: Playlist[]): {
  merged: Playlist[];
  addedPlaylistsCount: number;
  addedTracksCount: number;
} {
  const existingMap = new Map(existing.map((p) => [p.id, { ...p, tracks: [...p.tracks] }]));
  let addedPlaylistsCount = 0;
  let addedTracksCount = 0;

  for (const inc of incoming) {
    if (!existingMap.has(inc.id)) {
      // Nouvelle playlist
      existingMap.set(inc.id, { ...inc, tracks: [...inc.tracks] });
      addedPlaylistsCount++;
      addedTracksCount += inc.tracks.length;
    } else {
      // Playlist existante : fusionner les pistes sans doublon
      const target = existingMap.get(inc.id)!;
      const trackIds = new Set(target.tracks.map((t) => t.id));

      for (const t of inc.tracks) {
        if (!trackIds.has(t.id)) {
          target.tracks.push(t);
          trackIds.add(t.id);
          addedTracksCount++;
        }
      }
      target.updatedAt = Math.max(target.updatedAt, inc.updatedAt || Date.now());
    }
  }

  return {
    merged: Array.from(existingMap.values()),
    addedPlaylistsCount,
    addedTracksCount,
  };
}

/**
 * Gère la rotation sur 7 versions des sauvegardes.
 */
export function rotateBackups(existingBackups: BackupMetadata[], newBackup: BackupMetadata): {
  updatedList: BackupMetadata[];
  removedBackups: BackupMetadata[];
} {
  const list = [newBackup, ...existingBackups].sort((a, b) => b.createdAt - a.createdAt);
  const kept = list.slice(0, MAX_VERSIONS);
  const removed = list.slice(MAX_VERSIONS);
  return { updatedList: kept, removedBackups: removed };
}
