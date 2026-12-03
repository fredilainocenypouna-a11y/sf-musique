import {
  getAllLocalAudioFiles,
  saveLocalRecord,
  updateLocalAudioFile,
  deleteLocalAudioFile,
  type StoredLocalFile,
} from './db';
import { autoImproveFile, isAutoMetadataEnabled } from './metadataLookup';

type Bridge = {
  folders: () => Promise<string[]>;
  add: () => Promise<string[]>;
  addMusic: () => Promise<string[]>;
  remove: (p: string) => Promise<string[]>;
  scan: () => Promise<{ path: string; size: number; mtimeMs: number }[]>;
  missing: () => Promise<string[]>;
  tags: (p: string) => Promise<Record<string, any> | null>;
};

const bridge = (): Bridge | undefined => (window as any).sf?.lib;
export const canScan = (): boolean => !!bridge();

export const streamUrlFor = (p: string): string => `${window.location.origin}/__file?p=${encodeURIComponent(p)}`;

const MIME: Record<string, string> = {
  mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg',
  m4a: 'audio/mp4', aac: 'audio/aac', wma: 'audio/x-ms-wma', weba: 'audio/webm',
};
const baseName = (p: string) => p.split(/[\\/]/).pop() || p;
const mimeFor = (p: string) => MIME[(p.split('.').pop() || '').toLowerCase()] || 'audio/mpeg';
const cleanName = (p: string) => baseName(p).replace(/\.[^/.]+$/, '').replace(/_/g, ' ').trim();
const key = (p: string) => p.toLowerCase();

// Titres retirés à la main de la bibliothèque : le scan ne les rajoute pas
const IGNORE_KEY = 'sf_scan_ignored';
const getIgnored = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(IGNORE_KEY) || '[]');
  } catch {
    return [];
  }
};
export function ignoreScannedPath(p: string): void {
  const l = getIgnored();
  if (!l.some((x) => key(x) === key(p))) {
    l.push(p);
    localStorage.setItem(IGNORE_KEY, JSON.stringify(l));
  }
}
export const clearIgnoredPaths = (): void => localStorage.removeItem(IGNORE_KEY);

export const isAutoScanEnabled = (): boolean => localStorage.getItem('sf_autoscan') !== 'off';
export const setAutoScanEnabled = (on: boolean): void => localStorage.setItem('sf_autoscan', on ? 'on' : 'off');

export const getScanFolders = async (): Promise<string[]> => (await bridge()?.folders()) ?? [];
export const addScanFolder = async (): Promise<string[]> => (await bridge()?.add()) ?? [];
export const addMusicFolder = async (): Promise<string[]> => (await bridge()?.addMusic()) ?? [];
export const removeScanFolder = async (p: string): Promise<string[]> => (await bridge()?.remove(p)) ?? [];

export interface ScanResult {
  added: number;
  removed: number;
  total: number;
  folders: number;
}

let running: Promise<ScanResult> | null = null;

/** Parcourt les dossiers enregistrés : ajoute les nouveaux fichiers, met à jour les modifiés, retire les disparus. */
export function scanLibrary(onProgress?: (done: number, total: number) => void): Promise<ScanResult> {
  if (!running) running = doScan(onProgress).finally(() => { running = null; });
  return running;
}

async function doScan(onProgress?: (done: number, total: number) => void): Promise<ScanResult> {
  const b = bridge();
  if (!b) return { added: 0, removed: 0, total: 0, folders: 0 };
  const folders = await b.folders();
  const found = folders.length ? await b.scan() : [];

  const missing = ((await b.missing?.()) ?? []).map(key); // disque débranché : on garde ses titres
  const existing = (await getAllLocalAudioFiles()).filter((f) => f.path);
  const existingMap = new Map(existing.map((f) => [key(f.path as string), f]));
  const foundKeys = new Set(found.map((f) => key(f.path)));

  // Fichiers disparus (ou dont le dossier n'est plus surveillé)
  let removed = 0;
  for (const f of existing) {
    const lost = missing.some((m) => key(f.path as string).startsWith(m));
    if (!foundKeys.has(key(f.path as string)) && !lost && f.id != null) {
      await deleteLocalAudioFile(f.id);
      removed++;
    }
  }

  const ignored = new Set(getIgnored().map(key));
  const todo = found.filter((f) => {
    if (ignored.has(key(f.path))) return false;
    const e = existingMap.get(key(f.path));
    return !e || e.mtime !== f.mtimeMs || e.size !== f.size;
  });
  const total = todo.length;
  let done = 0;
  let added = 0;

  const worker = async () => {
    while (todo.length) {
      const f = todo.shift();
      if (!f) break;
      try {
        const t = (await b.tags(f.path)) || {};
        const old = existingMap.get(key(f.path));
        const rec: StoredLocalFile = {
          ...(old || {}),
          id: old?.id,
          title: (t.title && String(t.title).trim()) || cleanName(f.path),
          artist: (t.artist && String(t.artist).trim()) || 'Fichier local',
          size: f.size,
          type: mimeFor(f.path),
          blob: old?.blob || new Blob([], { type: mimeFor(f.path) }), // le fichier reste sur le disque : on ne le copie pas
          addedAt: old?.addedAt || Date.now(),
          duration: typeof t.duration === 'number' ? t.duration : old?.duration,
          fileName: baseName(f.path),
          album: t.album || undefined,
          albumArtist: t.albumArtist || undefined,
          trackNo: t.trackNo,
          discNo: t.discNo,
          year: t.year,
          genre: t.genre,
          cover: t.cover ? new Blob([t.cover], { type: 'image/jpeg' }) : old?.cover,
          tagsRead: true,
          path: f.path,
          mtime: f.mtimeMs,
        };
        // Amélioration automatique (pochette + métadonnées) si activée
        let finalRec = rec;
        if (isAutoMetadataEnabled()) {
          try {
            finalRec = await autoImproveFile(rec);
          } catch (e) {
            console.warn('Auto-amélioration échouée', f.path, e);
          }
        }
        if (old) await updateLocalAudioFile(finalRec);
        else {
          await saveLocalRecord(finalRec);
          added++;
        }
      } catch (e) {
        console.warn('Scan : fichier ignoré', f.path, e);
      }
      done++;
      onProgress?.(done, total);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);

  if (added || removed || total) window.dispatchEvent(new Event('sf_library_changed'));
  return { added, removed, total: found.length, folders: folders.length };
}
