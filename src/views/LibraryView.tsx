import { t as tr, tn } from '../i18n';
import React, { useState, useEffect, useRef } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { Track } from '../types';
import {
  saveLocalAudioFile,
  getAllLocalAudioFiles,
  deleteLocalAudioFile,
  updateLocalAudioFile,
  getAllOfflineTracks,
  deleteOfflineTrack,
  StoredLocalFile,
  StoredOfflineAudio,
} from '../services/db';
import { formatTime } from '../utils/lyrics';
import { LocalCollection } from '../components/LocalCollection';
import { EditMetadataModal } from '../components/EditMetadataModal';
import { LibraryScanPanel } from '../components/LibraryScanPanel';
import { ignoreScannedPath } from '../services/libraryScan';
import { readTags, isAudioFile, localFileToTrack } from '../services/localLibrary';
import { autoImproveFile, isAutoMetadataEnabled, lookupTrack, applyMetadata } from '../services/metadataLookup';
import {
  FolderUp,
  HardDrive,
  Play,
  Trash2,
  DownloadCloud,
  FileAudio,
  CheckCircle2,
  Plus,
  Heart,
  FolderOpen,
  Sparkles,
} from 'lucide-react';

export const LibraryView: React.FC = () => {
  const { playTrack, addToQueue, toggleFavorite, isFavorite } = usePlayer();

  const [activeTab, setActiveTab] = useState<'local' | 'downloads'>('local');
  const [localFiles, setLocalFiles] = useState<StoredLocalFile[]>([]);
  const [offlineDownloads, setOfflineDownloads] = useState<StoredOfflineAudio[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(null);
  const [importMessage, setImportMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const loadData = async () => {
    try {
      const [files, downloads] = await Promise.all([
        getAllLocalAudioFiles(),
        getAllOfflineTracks(),
      ]);
      setLocalFiles(files);
      setOfflineDownloads(downloads);
      void analyseOldFiles(files);
    } catch (e) {
      console.warn('Error loading library:', e);
    }
  };

  useEffect(() => {
    loadData();
    const h = () => loadData();
    window.addEventListener('sf_library_changed', h);
    return () => window.removeEventListener('sf_library_changed', h);
  }, []);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsProcessing(true);
    setImportMessage(null);

    try {
      const existing = await getAllLocalAudioFiles();
      const known = new Set(existing.map((f) => `${(f.fileName || f.title).toLowerCase()}|${f.size}`));
      const audio = Array.from(files).filter(isAudioFile);
      let added = 0;
      let duplicates = 0;

      for (let i = 0; i < audio.length; i++) {
        const file = audio[i];
        setProgress({ done: i, total: audio.length, label: file.name });
        const key = `${file.name.toLowerCase()}|${file.size}`;
        const keyNoExt = `${file.name.replace(/\.[^/.]+$/, '').toLowerCase()}|${file.size}`;
        if (known.has(key) || known.has(keyNoExt)) {
          duplicates++;
          continue;
        }
        const tags = await readTags(file, file.name);
        await saveLocalAudioFile(file, tags);
        if (isAutoMetadataEnabled()) {
          try {
            const stored = (await getAllLocalAudioFiles()).find((f) => f.fileName === file.name && f.size === file.size);
            if (stored) await autoImproveFile(stored);
          } catch (e) {
            console.warn('Auto-amélioration échouée', file.name, e);
          }
        }
        known.add(key);
        added++;
      }
      await loadData();
      setImportMessage(
        tn(added, "{n} fichier ajouté", "{n} fichiers ajoutés") +
          (duplicates ? ', ' + tn(duplicates, "{n} déjà présent (ignoré)", "{n} déjà présents (ignorés)") : '') +
          (audio.length === 0 ? ' — ' + tr("aucun fichier audio trouvé dans cette sélection") : '') +
          '.'
      );
    } catch (err) {
      console.error('Error adding local audio files:', err);
      setImportMessage(tr("Une erreur est survenue pendant l'import."));
    } finally {
      setProgress(null);
      setIsProcessing(false);
    }
  };

  // Anciens fichiers (ajoutés avant la 2.6) : on lit leurs informations en arrière-plan, une seule fois
  const analysingRef = useRef(false);
  const analyseOldFiles = async (list: StoredLocalFile[]) => {
    const todo = list.filter((f) => !f.tagsRead);
    if (todo.length === 0 || analysingRef.current) return;
    analysingRef.current = true;
    try {
      for (let i = 0; i < todo.length; i++) {
        const f = todo[i];
        setProgress({ done: i, total: todo.length, label: f.fileName || f.title });
        const tags = await readTags(f.blob, f.fileName || f.title);
        await updateLocalAudioFile({
          ...f,
          title: tags.title || f.title,
          artist: tags.artist || f.artist,
          album: tags.album,
          albumArtist: tags.albumArtist,
          trackNo: tags.trackNo,
          discNo: tags.discNo,
          year: tags.year,
          genre: tags.genre,
          duration: tags.duration || f.duration,
          cover: tags.cover,
          tagsRead: true,
        });
      }
      await loadData();
    } finally {
      setProgress(null);
      analysingRef.current = false;
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    await handleFiles(e.dataTransfer.files);
  };

  const handleDeleteLocal = async (id: number) => {
    const gone = localFiles.find((x) => x.id === id);
    if (gone?.path) ignoreScannedPath(gone.path); // le scan ne le remettra pas
    await deleteLocalAudioFile(id);
    await loadData();
  };

  const [improvingId, setImprovingId] = useState<number | null>(null);
  const [improvingAll, setImprovingAll] = useState(false);
  const [editingFile, setEditingFile] = useState<StoredLocalFile | null>(null);
  const handleImproveAll = async () => {
    setImprovingAll(true);
    setImportMessage(null);
    let done = 0;
    let updated = 0;
    try {
      for (const f of localFiles) {
        if (f.id == null) continue;
        done++;
        setProgress({ done, total: localFiles.length, label: f.title });
        const res = await lookupTrack(f.title, f.artist && f.artist !== 'Fichier local' ? f.artist : undefined);
        if (res && res.score >= 4) {
          await applyMetadata(f, res);
          updated++;
        }
      }
      await loadData();
      setImportMessage(tr("{n} titre(s) amélioré(s).", { n: updated }));
    } catch (e) {
      console.warn('ImproveAll failed', e);
      setImportMessage(tr("Une erreur est survenue."));
    } finally {
      setProgress(null);
      setImprovingAll(false);
    }
  };
  const handleImprove = async (file: StoredLocalFile) => {
    if (file.id == null) return;
    setImprovingId(file.id);
    try {
      const res = await lookupTrack(file.title, file.artist && file.artist !== 'Fichier local' ? file.artist : undefined);
      if (!res) {
        setImportMessage(tr("Aucune correspondance trouvée en ligne."));
        return;
      }
      const msg = tr("Suggestion : {title} — {artist}{album}", {
        title: res.title,
        artist: res.artist,
        album: res.album ? ` (${res.album})` : '',
      });
      // confirmer l'application
      const ok = window.confirm(msg + '\n\n' + tr("Appliquer ces informations et télécharger la pochette ?"));
      if (!ok) return;
      await applyMetadata(file, res);
      await loadData();
      setImportMessage(tr("Informations mises à jour."));
    } catch (e) {
      console.warn('Improve failed', e);
      setImportMessage(tr("Une erreur est survenue."));
    } finally {
      setImprovingId(null);
    }
  };

  const handleDeleteOffline = async (id: string) => {
    await deleteOfflineTrack(id);
    await loadData();
  };

  // Convert StoredLocalFile to unified Track
  const convertToTrack = (f: StoredLocalFile): Track => localFileToTrack(f);

  const allLocalTracks = localFiles.map(convertToTrack);
  const allDownloadedTracks = offlineDownloads.map((d) => d.track);

  // Calculate total stored storage
  const totalLocalSize = localFiles.reduce((acc, f) => acc + (f.path ? 0 : f.size || 0), 0);
  const totalOfflineSize = offlineDownloads.reduce((acc, d) => acc + (d.blob?.size || 0), 0);
  const totalMb = ((totalLocalSize + totalOfflineSize) / (1024 * 1024)).toFixed(1);

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-8 select-none pb-28">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-sf-text">
            {tr("Ma Musique & Hors-ligne")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {tr("Vos fichiers audio enregistrés sur cet appareil, utilisables sans connexion internet ({mb} Mo stockés).", { mb: totalMb })}
          </p>
        </div>

        {/* Tab switch */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-sf-sunken border border-slate-200/60 dark:border-sf-border rounded-xl">
          <button
            onClick={() => setActiveTab('local')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              activeTab === 'local'
                ? 'bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-sf-accent dark:hover:text-sf-accent-2'
            }`}
          >
            Fichiers importés ({localFiles.length})
          </button>
          <button
            onClick={() => setActiveTab('downloads')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              activeTab === 'downloads'
                ? 'bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-sf-accent dark:hover:text-sf-accent-2'
            }`}
          >
            Téléchargements ({offlineDownloads.length})
          </button>
        </div>
      </div>

      {activeTab === 'local' ? (
        <div className="space-y-6">
          {/* Drag & Drop Import Box */}
          <LibraryScanPanel />

          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`p-8 rounded-2xl border-2 border-dashed text-center transition-all ${
              isDragging
                ? 'border-sf-accent-2 bg-sf-accent/15'
                : 'border-slate-200 dark:border-sf-border bg-white dark:bg-sf-surface hover:border-sf-accent/50'
            }`}
          >
            <FolderUp className="w-10 h-10 mx-auto text-sf-accent-2 mb-2 stroke-[1.5]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-sf-text">
              {tr("Glissez et déposez vos fichiers audio ici")}
            </h3>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              {tr("Formats compatibles : MP3, FLAC, WAV, AAC, OGG. Les morceaux sont conservés dans votre navigateur sans jamais être envoyés vers un serveur tiers.")}
            </p>

            <div className="flex items-center justify-center gap-3 mt-4">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a"
                onChange={(e) => handleFiles(e.target.files)}
                className="hidden"
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={isProcessing}
                className="px-4 py-2 bg-gradient-to-r from-sf-accent-deep via-sf-accent-deep to-sf-accent text-white rounded-xl text-xs font-semibold hover:opacity-95 transition-all flex items-center gap-1.5 shadow-[0_4px_14px_rgba(0,85,212,0.3)] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{tr("Sélectionner des fichiers")}</span>
              </button>

              <input
                ref={folderInputRef}
                type="file"
                // @ts-ignore
                webkitdirectory=""
                directory=""
                multiple
                onChange={(e) => handleFiles(e.target.files)}
                className="hidden"
              />
              <button
                onClick={() => folderInputRef.current?.click()}
                disabled={isProcessing}
                className="px-4 py-2 bg-slate-100 dark:bg-sf-sunken text-slate-700 dark:text-sf-text hover:bg-slate-200 dark:hover:bg-sf-raised border border-transparent dark:border-sf-border rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-sf-accent-2" />
                <span>{tr("Importer un dossier")}</span>
              </button>

              {localFiles.length > 0 && (
                <button
                  onClick={handleImproveAll}
                  disabled={isProcessing || improvingAll}
                  className="px-4 py-2 bg-slate-100 dark:bg-sf-sunken text-slate-700 dark:text-sf-text hover:bg-slate-200 dark:hover:bg-sf-raised border border-transparent dark:border-sf-border rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                  title={tr("Télécharger les pochettes et corriger les titres en ligne")}
                >
                  <Sparkles className="w-3.5 h-3.5 text-sf-accent-2" />
                  <span>{tr("Améliorer tout")}</span>
                </button>
              )}
            </div>
          </div>

          {/* Progression / résultat de l'import */}
          {progress && (
            <div role="status" className="px-4 py-3 rounded-xl border border-sf-accent/30 bg-blue-50 dark:bg-sf-surface text-xs text-slate-700 dark:text-sf-text space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="truncate">{tr("Analyse des fichiers…")} {tr(progress.label)}</span>
                <span className="font-mono shrink-0">
                  {progress.done}/{progress.total}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-200 dark:bg-sf-sunken overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-sf-accent-deep to-sf-accent-2 transition-all"
                  style={{ width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%` }}
                />
              </div>
            </div>
          )}
          {importMessage && !progress && (
            <div role="status" className="px-4 py-3 rounded-xl border border-sf-accent/30 bg-blue-50 dark:bg-sf-surface text-xs text-slate-700 dark:text-sf-text">
              {importMessage}
            </div>
          )}

          <LocalCollection files={localFiles} onDelete={handleDeleteLocal} onImprove={handleImprove} onEdit={setEditingFile} />
        </div>
      ) : (
        /* Downloaded Tracks Tab */
        <div className="space-y-4">
          {offlineDownloads.length === 0 ? (
            <div className="py-16 text-center text-slate-400 space-y-2">
              <DownloadCloud className="w-10 h-10 mx-auto stroke-[1.5] text-sf-accent-2" />
              <p className="text-sm font-semibold text-slate-700 dark:text-sf-text">
                {tr("Aucun titre téléchargé hors-ligne")}
              </p>
              <p className="text-xs max-w-sm mx-auto text-slate-400">
                {tr("Téléchargez des morceaux libres depuis l'accueil ou la recherche pour pouvoir les écouter sans connexion internet.")}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-sf-accent dark:text-sf-accent-2 uppercase tracking-wider">
                  {offlineDownloads.length} titre{offlineDownloads.length > 1 ? 's' : ''} disponible{offlineDownloads.length > 1 ? 's' : ''} hors-ligne
                </span>
                <button
                  onClick={() => playTrack(allDownloadedTracks[0], allDownloadedTracks, 0)}
                  className="text-xs font-semibold text-sf-accent-deep dark:text-sf-accent-2 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>{tr("Tout lire")}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {offlineDownloads.map((item, idx) => (
                  <div
                    key={item.id}
                    className="group flex items-center justify-between gap-3 p-3 bg-white dark:bg-sf-surface hover:bg-blue-50/30 dark:hover:bg-sf-raised rounded-xl border border-slate-200/80 dark:border-sf-border hover:border-sf-accent/40 transition-all shadow-xs"
                  >
                    <div
                      onClick={() => playTrack(item.track, allDownloadedTracks, idx)}
                      className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-lg overflow-hidden bg-slate-100 dark:bg-sf-sunken border border-transparent dark:border-sf-border shrink-0">
                        {item.track.thumbnail ? (
                          <img
                            src={item.track.thumbnail}
                            alt={item.track.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs text-sf-accent-2">♪</div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold truncate text-slate-900 dark:text-sf-text group-hover:text-sf-accent dark:group-hover:text-sf-accent-2 transition-colors">
                          {item.track.title}
                        </p>
                        <p className="text-xs text-slate-400 truncate">
                          {item.track.artist} · {item.track.genre || 'Musique'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => handleDeleteOffline(item.id)}
                        className="p-2 text-slate-400 hover:text-rose-500 rounded-lg transition-colors cursor-pointer"
                        title={tr("Supprimer du stockage hors-ligne")}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {editingFile && (
        <EditMetadataModal
          file={editingFile}
          onClose={() => setEditingFile(null)}
          onSaved={() => {
            void loadData();
            setImportMessage(tr("Informations mises à jour."));
          }}
        />
      )}
    </div>
  );
};
