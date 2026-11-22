/**
 * Service de surveillance et d'analyse automatique de dossiers vidéo (SF Musique 3.0)
 * Détecte les nouveaux fichiers sur l'appareil (Séries, Épisodes, Films)
 * Supporte l'API File System Access (showDirectoryPicker) et la sélection de répertoire HTML5.
 */

import { VideoItem } from '../types';
import { parseVideoFilename } from './videos';

export interface ScanResult {
  newVideos: VideoItem[];
  totalScanned: number;
  newCount: number;
  folderName: string;
}

export interface WatchedFolderConfig {
  folderName: string;
  lastScannedAt: number;
  totalVideos: number;
  autoScanEnabled: boolean;
}

const STORAGE_KEY = 'sf_watched_folder_v3';

export const VIDEO_EXTENSIONS = [
  '.mp4',
  '.mkv',
  '.webm',
  '.avi',
  '.mov',
  '.flv',
  '.m4v',
  '.ts',
  '.3gp',
];

export function isVideoFile(filename: string): boolean {
  const lower = filename.toLowerCase();
  return VIDEO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/**
 * Filtre et transforme une liste de fichiers bruts en VideoItems en identifiant les nouveaux fichiers.
 */
export function processScannedFiles(
  files: Array<{ name: string; fileBlob?: File | Blob; size?: number }>,
  existingVideos: VideoItem[],
  folderName: string = 'Dossier Vidéo'
): ScanResult {
  const existingNames = new Set(
    existingVideos.map((v) => (v.filePath || v.title).toLowerCase().trim())
  );

  const newVideos: VideoItem[] = [];
  let totalVideoFiles = 0;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (!isVideoFile(file.name)) continue;

    totalVideoFiles++;
    const lowerName = file.name.toLowerCase().trim();

    // Vérifier si le fichier existe déjà
    if (existingNames.has(lowerName)) {
      continue;
    }

    const parsed = parseVideoFilename(file.name);
    const id = `scan_vid_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 7)}`;

    newVideos.push({
      id,
      title: parsed.title,
      type: parsed.type,
      source: 'local',
      duration: 0,
      filePath: file.name,
      fileBlob: file.fileBlob,
      // L'URL blob est créée et libérée par le lecteur, pas par le scanner.
      // Cela évite de conserver une URL révoquée après la fermeture du lecteur.
      seriesTitle: parsed.seriesTitle,
      season: parsed.season,
      episode: parsed.episode,
      episodeTitle: parsed.episodeTitle,
      year: parsed.year,
      addedAt: Date.now(),
    });

    existingNames.add(lowerName);
  }

  return {
    newVideos,
    totalScanned: totalVideoFiles,
    newCount: newVideos.length,
    folderName,
  };
}

/**
 * Récupère la configuration du dossier actuellement surveillé.
 */
export function getWatchedFolderConfig(): WatchedFolderConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return null;
}

/**
 * Enregistre la configuration du dossier surveillé.
 */
export function saveWatchedFolderConfig(config: WatchedFolderConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore
  }
}

/**
 * Réinitialise la surveillance de dossier.
 */
export function clearWatchedFolderConfig(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Scanne un dossier via l'API moderne `showDirectoryPicker` du navigateur.
 * Récursif dans tous les sous-dossiers.
 */
export async function scanFolderWithDirectoryPicker(
  existingVideos: VideoItem[]
): Promise<ScanResult> {
  if (typeof window === 'undefined' || !(window as any).showDirectoryPicker) {
    throw new Error('DIRECTORY_PICKER_UNSUPPORTED');
  }

  const dirHandle = await (window as any).showDirectoryPicker({
    mode: 'read',
  });

  const files: Array<{ name: string; fileBlob: File; size: number }> = [];

  async function traverse(handle: any, currentPath: string = '') {
    for await (const entry of handle.values()) {
      if (entry.kind === 'file') {
        if (isVideoFile(entry.name)) {
          const file = await entry.getFile();
          files.push({
            name: currentPath ? `${currentPath}/${entry.name}` : entry.name,
            fileBlob: file,
            size: file.size,
          });
        }
      } else if (entry.kind === 'directory') {
        await traverse(entry, currentPath ? `${currentPath}/${entry.name}` : entry.name);
      }
    }
  }

  await traverse(dirHandle, '');

  const result = processScannedFiles(files, existingVideos, dirHandle.name);

  // Sauvegarder la configuration de surveillance
  saveWatchedFolderConfig({
    folderName: dirHandle.name,
    lastScannedAt: Date.now(),
    totalVideos: result.totalScanned,
    autoScanEnabled: true,
  });

  return result;
}
