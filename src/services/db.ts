import { Track, Playlist, AppSettings } from '../types';

const DB_NAME = 'sf_musique_db';
const DB_VERSION = 2;

export interface StoredLocalFile {
  id?: number;
  title: string;
  artist: string;
  size: number;
  type: string;
  blob: Blob;
  addedAt: number;
  duration?: number;
  // Informations lues dans le fichier (version 2.6)
  fileName?: string;
  album?: string;
  albumArtist?: string;
  trackNo?: number;
  discNo?: number;
  year?: string;
  genre?: string;
  cover?: Blob; // petite pochette JPEG
  tagsRead?: boolean;
  // Fichier scanné dans un dossier (non copié) : chemin sur le disque
  path?: string;
  mtime?: number;
}

export interface StoredOfflineAudio {
  id: string; // track.id
  track: Track;
  blob: Blob;
  downloadedAt: number;
}

// -------------------------------------------------------------
// Safe LocalStorage helpers (guards against iframe / privacy blocks)
// -------------------------------------------------------------
function safeLocalStorageGet(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch (e) {
    console.warn(`LocalStorage read failed for "${key}":`, e);
  }
  return null;
}

function safeLocalStorageSet(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch (e) {
    console.warn(`LocalStorage write failed for "${key}":`, e);
  }
}

function safeLocalStorageRemove(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch (e) {
    console.warn(`LocalStorage remove failed for "${key}":`, e);
  }
}

// -------------------------------------------------------------
// Fallback in-memory stores with localStorage persistence
// -------------------------------------------------------------
const memoryLocalFiles: StoredLocalFile[] = [];
let localFileCounter = 1;

const memoryOfflineTracks = new Map<string, StoredOfflineAudio>();
const memoryPlaylists = new Map<string, Playlist>();
const memoryAppData = new Map<string, unknown>();
const memoryLyrics = new Map<string, string>();

// Initialize playlists from localStorage if available
try {
  const savedPlaylists = safeLocalStorageGet('sf_playlists');
  if (savedPlaylists) {
    const list = JSON.parse(savedPlaylists);
    if (Array.isArray(list)) {
      list.forEach((pl: Playlist) => {
        if (pl && pl.id) memoryPlaylists.set(pl.id, pl);
      });
    }
  }
} catch {
  // Ignore parsing errors
}

// Track whether IndexedDB is functional or has failed
let isIndexedDBAvailable: boolean | null = null;
let activeDbPromise: Promise<IDBDatabase | null> | null = null;
let cachedDbInstance: IDBDatabase | null = null;

/**
 * Attempts to open IndexedDB with strict failure catching.
 * If IndexedDB fails with UnknownError, SecurityError, or is blocked,
 * it returns null without rejecting, switching the app cleanly to fallback mode.
 */
export async function openDatabase(): Promise<IDBDatabase | null> {
  if (isIndexedDBAvailable === false) {
    return null;
  }
  if (cachedDbInstance) {
    return cachedDbInstance;
  }
  if (activeDbPromise) {
    return activeDbPromise;
  }

  activeDbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      if (typeof window === 'undefined' || !window.indexedDB) {
        console.warn('IndexedDB is not supported in this runtime environment. Falling back to memory storage.');
        isIndexedDBAvailable = false;
        resolve(null);
        return;
      }

      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        try {
          const db = (event.target as IDBOpenDBRequest).result;
          if (!db.objectStoreNames.contains('local_files')) {
            db.createObjectStore('local_files', { keyPath: 'id', autoIncrement: true });
          }
          if (!db.objectStoreNames.contains('offline_tracks')) {
            db.createObjectStore('offline_tracks', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('playlists')) {
            db.createObjectStore('playlists', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('app_data')) {
            db.createObjectStore('app_data', { keyPath: 'key' });
          }
          if (!db.objectStoreNames.contains('custom_lyrics')) {
            db.createObjectStore('custom_lyrics', { keyPath: 'trackId' });
          }
        } catch (upgradeErr) {
          console.warn('IndexedDB upgrade notice:', upgradeErr);
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        cachedDbInstance = db;
        isIndexedDBAvailable = true;

        db.onclose = () => {
          cachedDbInstance = null;
          activeDbPromise = null;
        };
        db.onversionchange = () => {
          try {
            db.close();
          } catch {}
          cachedDbInstance = null;
          activeDbPromise = null;
        };

        resolve(db);
      };

      request.onerror = (e) => {
        console.warn('IndexedDB open prevented by browser environment (falling back to memory/local storage):', request.error || e);
        isIndexedDBAvailable = false;
        cachedDbInstance = null;
        resolve(null);
      };

      request.onblocked = () => {
        console.warn('IndexedDB open blocked, using memory fallback');
        resolve(null);
      };
    } catch (err) {
      console.warn('IndexedDB initialization exception, using fallback mode:', err);
      isIndexedDBAvailable = false;
      cachedDbInstance = null;
      resolve(null);
    }
  });

  return activeDbPromise;
}

// -------------------------------------------------------------
// Local files operations
// -------------------------------------------------------------
export async function saveLocalAudioFile(file: File, tags?: Partial<StoredLocalFile>): Promise<number> {
  const cleanTitle = file.name.replace(/\.[^/.]+$/, '');
  const record: StoredLocalFile = {
    title: tags?.title || cleanTitle,
    artist: tags?.artist || 'Fichier local',
    size: file.size,
    type: file.type || 'audio/mpeg',
    blob: file,
    addedAt: Date.now(),
    duration: tags?.duration,
    fileName: file.name,
    album: tags?.album,
    albumArtist: tags?.albumArtist,
    trackNo: tags?.trackNo,
    discNo: tags?.discNo,
    year: tags?.year,
    genre: tags?.genre,
    cover: tags?.cover,
    tagsRead: !!tags,
  };

  try {
    const db = await openDatabase();
    if (db) {
      return await new Promise<number>((resolve, reject) => {
        try {
          const tx = db.transaction('local_files', 'readwrite');
          const store = tx.objectStore('local_files');
          const req = store.add(record);
          req.onsuccess = () => {
            const id = req.result as number;
            record.id = id;
            memoryLocalFiles.push(record);
            resolve(id);
          };
          req.onerror = () => reject(req.error);
        } catch (err) {
          reject(err);
        }
      });
    }
  } catch (e) {
    console.warn('IndexedDB saveLocalAudioFile fallback:', e);
  }

  // Memory Fallback
  const fallbackId = localFileCounter++;
  record.id = fallbackId;
  memoryLocalFiles.push(record);
  return fallbackId;
}

/** Ajoute un enregistrement complet (utilisé par le scan de dossiers). */
export async function saveLocalRecord(record: StoredLocalFile): Promise<number> {
  const rec: StoredLocalFile = { ...record };
  delete rec.id;
  try {
    const db = await openDatabase();
    if (db) {
      return await new Promise<number>((resolve, reject) => {
        try {
          const tx = db.transaction('local_files', 'readwrite');
          const req = tx.objectStore('local_files').add(rec);
          req.onsuccess = () => {
            rec.id = req.result as number;
            memoryLocalFiles.push(rec);
            resolve(rec.id);
          };
          req.onerror = () => reject(req.error);
        } catch (err) {
          reject(err);
        }
      });
    }
  } catch (e) {
    console.warn('IndexedDB saveLocalRecord fallback:', e);
  }
  rec.id = localFileCounter++;
  memoryLocalFiles.push(rec);
  return rec.id;
}

/** Met à jour un fichier local déjà enregistré (ex. après lecture de ses informations). */
export async function updateLocalAudioFile(record: StoredLocalFile): Promise<void> {
  const idx = memoryLocalFiles.findIndex((f) => f.id === record.id);
  if (idx !== -1) memoryLocalFiles[idx] = record;
  try {
    const db = await openDatabase();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('local_files', 'readwrite');
        const req = tx.objectStore('local_files').put(record);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    }
  } catch (e) {
    console.warn('IndexedDB updateLocalAudioFile failed:', e);
  }
}

export async function getAllLocalAudioFiles(): Promise<StoredLocalFile[]> {
  try {
    const db = await openDatabase();
    if (db) {
      const results = await new Promise<StoredLocalFile[]>((resolve, reject) => {
        try {
          const tx = db.transaction('local_files', 'readonly');
          const store = tx.objectStore('local_files');
          const req = store.getAll();
          req.onsuccess = () => resolve(req.result || []);
          req.onerror = () => reject(req.error);
        } catch (err) {
          reject(err);
        }
      });

      if (results && results.length > 0) {
        return results;
      }
    }
  } catch (e) {
    console.warn('IndexedDB getAllLocalAudioFiles fallback:', e);
  }

  return [...memoryLocalFiles];
}

export async function deleteLocalAudioFile(id: number): Promise<void> {
  // Update memory
  const idx = memoryLocalFiles.findIndex((f) => f.id === id);
  if (idx !== -1) {
    memoryLocalFiles.splice(idx, 1);
  }

  try {
    const db = await openDatabase();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        try {
          const tx = db.transaction('local_files', 'readwrite');
          const store = tx.objectStore('local_files');
          const req = store.delete(id);
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        } catch (err) {
          reject(err);
        }
      });
    }
  } catch (e) {
    console.warn('IndexedDB deleteLocalAudioFile fallback:', e);
  }
}

// -------------------------------------------------------------
// Offline cached tracks (for Jamendo or downloaded web tracks)
// -------------------------------------------------------------
export async function saveOfflineTrack(track: Track, blob: Blob): Promise<void> {
  const record: StoredOfflineAudio = {
    id: track.id,
    track: { ...track, isOfflineAvailable: true },
    blob,
    downloadedAt: Date.now(),
  };

  // Always keep in memory
  memoryOfflineTracks.set(track.id, record);

  // Keep metadata in localStorage for offline availability indicator across reloads
  try {
    const storedIds = safeLocalStorageGet('sf_offline_ids');
    const ids: string[] = storedIds ? JSON.parse(storedIds) : [];
    if (!ids.includes(track.id)) {
      ids.push(track.id);
      safeLocalStorageSet('sf_offline_ids', JSON.stringify(ids));
    }
  } catch {
    // Ignore
  }

  try {
    const db = await openDatabase();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        try {
          const tx = db.transaction('offline_tracks', 'readwrite');
          const store = tx.objectStore('offline_tracks');
          const req = store.put(record);
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        } catch (err) {
          reject(err);
        }
      });
    }
  } catch (e) {
    console.warn('IndexedDB saveOfflineTrack fallback:', e);
  }
}

export async function getOfflineTrackBlob(id: string): Promise<Blob | null> {
  // Check memory first
  const inMem = memoryOfflineTracks.get(id);
  if (inMem && inMem.blob) {
    return inMem.blob;
  }

  try {
    const db = await openDatabase();
    if (db) {
      return await new Promise<Blob | null>((resolve) => {
        try {
          const tx = db.transaction('offline_tracks', 'readonly');
          const store = tx.objectStore('offline_tracks');
          const req = store.get(id);
          req.onsuccess = () => {
            const res = req.result as StoredOfflineAudio | undefined;
            if (res && res.blob) {
              memoryOfflineTracks.set(id, res);
              resolve(res.blob);
            } else {
              resolve(null);
            }
          };
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }
  } catch (e) {
    console.warn('IndexedDB getOfflineTrackBlob fallback:', e);
  }

  return null;
}

export async function getAllOfflineTracks(): Promise<StoredOfflineAudio[]> {
  try {
    const db = await openDatabase();
    if (db) {
      const results = await new Promise<StoredOfflineAudio[]>((resolve, reject) => {
        try {
          const tx = db.transaction('offline_tracks', 'readonly');
          const store = tx.objectStore('offline_tracks');
          const req = store.getAll();
          req.onsuccess = () => resolve(req.result || []);
          req.onerror = () => reject(req.error);
        } catch (err) {
          reject(err);
        }
      });

      if (results && results.length > 0) {
        results.forEach((item) => {
          if (item && item.id) memoryOfflineTracks.set(item.id, item);
        });
        return results;
      }
    }
  } catch (e) {
    console.warn('IndexedDB getAllOfflineTracks fallback:', e);
  }

  return Array.from(memoryOfflineTracks.values());
}

export async function deleteOfflineTrack(id: string): Promise<void> {
  memoryOfflineTracks.delete(id);

  try {
    const storedIds = safeLocalStorageGet('sf_offline_ids');
    if (storedIds) {
      const ids: string[] = JSON.parse(storedIds).filter((item: string) => item !== id);
      safeLocalStorageSet('sf_offline_ids', JSON.stringify(ids));
    }
  } catch {
    // Ignore
  }

  try {
    const db = await openDatabase();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        try {
          const tx = db.transaction('offline_tracks', 'readwrite');
          const store = tx.objectStore('offline_tracks');
          const req = store.delete(id);
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        } catch (err) {
          reject(err);
        }
      });
    }
  } catch (e) {
    console.warn('IndexedDB deleteOfflineTrack fallback:', e);
  }
}

// -------------------------------------------------------------
// Playlists operations
// -------------------------------------------------------------
export async function savePlaylist(playlist: Playlist): Promise<void> {
  memoryPlaylists.set(playlist.id, playlist);

  // Synchronously persist list to localStorage for instant recovery
  try {
    const all = Array.from(memoryPlaylists.values());
    safeLocalStorageSet('sf_playlists', JSON.stringify(all));
  } catch {
    // Ignore
  }

  try {
    const db = await openDatabase();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        try {
          const tx = db.transaction('playlists', 'readwrite');
          const store = tx.objectStore('playlists');
          const req = store.put(playlist);
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        } catch (err) {
          reject(err);
        }
      });
    }
  } catch (e) {
    console.warn('IndexedDB savePlaylist fallback:', e);
  }
}

export async function getAllPlaylists(): Promise<Playlist[]> {
  try {
    const db = await openDatabase();
    if (db) {
      const results = await new Promise<Playlist[]>((resolve, reject) => {
        try {
          const tx = db.transaction('playlists', 'readonly');
          const store = tx.objectStore('playlists');
          const req = store.getAll();
          req.onsuccess = () => resolve(req.result || []);
          req.onerror = () => reject(req.error);
        } catch (err) {
          reject(err);
        }
      });

      if (results && results.length > 0) {
        results.forEach((pl) => {
          if (pl && pl.id) memoryPlaylists.set(pl.id, pl);
        });
        return results;
      }
    }
  } catch (e) {
    console.warn('IndexedDB getAllPlaylists fallback:', e);
  }

  // Fallback to localStorage or in-memory
  if (memoryPlaylists.size > 0) {
    return Array.from(memoryPlaylists.values());
  }

  const raw = safeLocalStorageGet('sf_playlists');
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        parsed.forEach((p: Playlist) => {
          if (p && p.id) memoryPlaylists.set(p.id, p);
        });
        return parsed;
      }
    } catch {
      // Ignore
    }
  }

  return [];
}

export async function deletePlaylist(id: string): Promise<void> {
  memoryPlaylists.delete(id);

  try {
    const all = Array.from(memoryPlaylists.values());
    safeLocalStorageSet('sf_playlists', JSON.stringify(all));
  } catch {
    // Ignore
  }

  try {
    const db = await openDatabase();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        try {
          const tx = db.transaction('playlists', 'readwrite');
          const store = tx.objectStore('playlists');
          const req = store.delete(id);
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        } catch (err) {
          reject(err);
        }
      });
    }
  } catch (e) {
    console.warn('IndexedDB deletePlaylist fallback:', e);
  }
}

// -------------------------------------------------------------
// App data storage (favorites, recents, settings, etc.)
// -------------------------------------------------------------
export async function getAppData<T>(key: string, defaultValue: T): Promise<T> {
  // Check memory cache first
  if (memoryAppData.has(key)) {
    return memoryAppData.get(key) as T;
  }

  // Check localStorage second
  const localVal = safeLocalStorageGet(`sf_${key}`);
  if (localVal !== null) {
    try {
      const parsed = JSON.parse(localVal);
      memoryAppData.set(key, parsed);
      return parsed as T;
    } catch {
      // ignore JSON parse error
    }
  }

  try {
    const db = await openDatabase();
    if (db) {
      return await new Promise<T>((resolve) => {
        try {
          const tx = db.transaction('app_data', 'readonly');
          const store = tx.objectStore('app_data');
          const req = store.get(key);
          req.onsuccess = () => {
            if (req.result && req.result.value !== undefined) {
              memoryAppData.set(key, req.result.value);
              resolve(req.result.value);
            } else {
              resolve(defaultValue);
            }
          };
          req.onerror = () => resolve(defaultValue);
        } catch {
          resolve(defaultValue);
        }
      });
    }
  } catch {
    // Fall back to default
  }

  return defaultValue;
}

export async function setAppData<T>(key: string, value: T): Promise<void> {
  memoryAppData.set(key, value);

  // Fast synchronous write to localStorage
  try {
    safeLocalStorageSet(`sf_${key}`, JSON.stringify(value));
  } catch {
    // Ignore
  }

  try {
    const db = await openDatabase();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        try {
          const tx = db.transaction('app_data', 'readwrite');
          const store = tx.objectStore('app_data');
          const req = store.put({ key, value });
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        } catch (err) {
          reject(err);
        }
      });
    }
  } catch (e) {
    console.warn('IndexedDB setAppData fallback:', e);
  }
}

// -------------------------------------------------------------
// Custom lyrics storage
// -------------------------------------------------------------
export async function saveCustomLyrics(trackId: string, lrcContent: string): Promise<void> {
  memoryLyrics.set(trackId, lrcContent);
  safeLocalStorageSet(`sf_lyrics_${trackId}`, lrcContent);

  try {
    const db = await openDatabase();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        try {
          const tx = db.transaction('custom_lyrics', 'readwrite');
          const store = tx.objectStore('custom_lyrics');
          const req = store.put({ trackId, lrcContent, updatedAt: Date.now() });
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        } catch (err) {
          reject(err);
        }
      });
    }
  } catch (e) {
    console.warn('IndexedDB saveCustomLyrics fallback:', e);
  }
}

export async function getCustomLyrics(trackId: string): Promise<string | null> {
  if (memoryLyrics.has(trackId)) {
    return memoryLyrics.get(trackId) || null;
  }

  const local = safeLocalStorageGet(`sf_lyrics_${trackId}`);
  if (local) {
    memoryLyrics.set(trackId, local);
    return local;
  }

  try {
    const db = await openDatabase();
    if (db) {
      return await new Promise<string | null>((resolve) => {
        try {
          const tx = db.transaction('custom_lyrics', 'readonly');
          const store = tx.objectStore('custom_lyrics');
          const req = store.get(trackId);
          req.onsuccess = () => {
            const content = req.result ? req.result.lrcContent : null;
            if (content) {
              memoryLyrics.set(trackId, content);
            }
            resolve(content);
          };
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }
  } catch {
    // Fall back to null
  }

  return null;
}

// -------------------------------------------------------------
// Clear all local & cached data safely
// -------------------------------------------------------------
export async function clearAllLocalData(): Promise<void> {
  // Clear memory
  memoryLocalFiles.length = 0;
  memoryOfflineTracks.clear();
  memoryPlaylists.clear();
  memoryAppData.clear();
  memoryLyrics.clear();

  // Clear specific localStorage keys
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && (key.startsWith('sf_') || key.startsWith('lyrics_'))) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => safeLocalStorageRemove(k));
    }
  } catch {
    // Ignore
  }

  // Delete IndexedDB database if possible
  try {
    if (cachedDbInstance) {
      try {
        cachedDbInstance.close();
      } catch {}
      cachedDbInstance = null;
    }
    if (typeof window !== 'undefined' && window.indexedDB) {
      window.indexedDB.deleteDatabase(DB_NAME);
    }
  } catch (e) {
    console.warn('Could not delete IndexedDB database:', e);
  }
}
