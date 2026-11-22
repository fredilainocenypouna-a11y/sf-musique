import { t as tr, tn } from '../i18n';
import React, { useState } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { Playlist, Track } from '../types';
import { formatTime } from '../utils/lyrics';
import {
  ListMusic,
  Heart,
  Clock,
  DownloadCloud,
  Plus,
  Play,
  Trash2,
  Share2,
  FileDown,
  FileUp,
  Link2,
  ListVideo,
  X,
  Music2,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  GripVertical,
  Pencil,
  Check,
} from 'lucide-react';
import { MediaImage } from '../components/MediaImage';
import { ShareCodeModal, ImportCodeModal } from '../components/ShareCodeModal';
import { ImportYouTubeModal } from '../components/ImportYouTubeModal';
import { SmartPlaylists } from '../components/SmartPlaylists';

export const PlaylistsView: React.FC = () => {
  const {
    playlists,
    createPlaylist,
    deleteUserPlaylist,
    renamePlaylist,
    reorderPlaylistTracks,
    importPlaylists,
    removeTrackFromPlaylist,
    playTrack,
    favorites,
    recentTracks,
    offlineTrackIds,
  } = usePlayer();

  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [sharing, setSharing] = useState<Playlist | null>(null);
  const [showImportCode, setShowImportCode] = useState(false);
  const [showImportYt, setShowImportYt] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  // Handle creating a new playlist
  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    const pl = await createPlaylist(newPlaylistName, newPlaylistDesc);
    setNewPlaylistName('');
    setNewPlaylistDesc('');
    setShowCreateModal(false);
    setSelectedPlaylistId(pl.id);
  };

  // Export : un fichier .json lisible, sans les fichiers audio locaux (non transportables)
  const downloadPlaylists = (list: Playlist[], filename: string) => {
    const cleaned = list.map((pl) => ({
      name: pl.name,
      description: pl.description,
      tracks: pl.tracks
        .filter((t) => t.source !== 'local')
        .map(({ localBlob, ...rest }: Track & { localBlob?: Blob }) => rest),
    }));
    const payload = { app: 'SF Musique', version: 1, exportedAt: new Date().toISOString(), playlists: cleaned };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    const skipped = list.reduce((n, pl) => n + pl.tracks.filter((t) => t.source === 'local').length, 0);
    setNotice(
      tr("Export terminé ({count}).", { count: tn(list.length, "{n} playlist", "{n} playlists") }) +
        (skipped ? ' ' + tr("{n} fichier(s) local(aux) ignoré(s) : ils restent sur cet appareil.", { n: skipped }) : '')
    );
  };

  const handleExport = () => downloadPlaylists(playlists, 'sf-musique-playlists.json');

  const handleExportOne = (pl: Playlist) => {
    const safe = pl.name.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40) || 'playlist';
    downloadPlaylists([pl], `sf-musique-${safe}.json`);
  };

  // Import : sans rechargement de la page, avec un message de résultat
  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        const r = await importPlaylists(parsed);
        setNotice(
          r.imported === 0
            ? tr("Aucune playlist trouvée dans ce fichier.")
            : tn(r.imported, "{n} playlist importée", "{n} playlists importées") + ' (' + tn(r.tracks, "{n} titre", "{n} titres") + ').' + (r.skipped ? ' ' + tr("{n} élément(s) ignoré(s).", { n: r.skipped }) : '')
        );
      } catch {
        setNotice(tr("Fichier illisible : choisis un fichier .json exporté par SF Musique."));
      }
      input.value = '';
    };
    reader.readAsText(file);
  };

  const startEditing = (pl: Playlist) => {
    setEditName(pl.name);
    setEditDesc(pl.description || '');
    setEditing(true);
  };

  const saveEditing = async (id: string) => {
    if (!editName.trim()) return;
    await renamePlaylist(id, editName, editDesc);
    setEditing(false);
  };

  const smartPlaylists = [
    {
      id: 'smart_favorites',
      name: 'Vos Coups de Cœur',
      description: tr("Tous les titres que vous avez aimés"),
      icon: Heart,
      iconColor: 'text-rose-500 fill-rose-500',
      tracks: favorites,
    },
    {
      id: 'smart_recent',
      name: tr("Récemment Écoutés"),
      description: tr("Historique des morceaux joués"),
      icon: Clock,
      iconColor: 'text-amber-500',
      tracks: recentTracks,
    },
  ];

  const currentSelected =
    smartPlaylists.find((p) => p.id === selectedPlaylistId) ||
    playlists.find((p) => p.id === selectedPlaylistId);

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-8 select-none pb-28">
      {/* Header & Global Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-sf-text">
            {tr("Playlists & Listes Intelligentes")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {tr("Organisez vos morceaux favoris, créez des compilations et exportez votre univers musical.")}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Importer une playlist YouTube avec son lien */}
          <button
            onClick={() => setShowImportYt(true)}
            className="px-3.5 py-2 bg-slate-100 dark:bg-sf-sunken hover:bg-slate-200 dark:hover:bg-sf-raised border border-transparent dark:border-sf-border text-slate-700 dark:text-sf-text text-xs font-semibold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <ListVideo className="w-3.5 h-3.5 text-sf-accent-2" />
            <span>{tr("Importer YouTube")}</span>
          </button>

          {/* Importer un code de partage */}
          <button
            onClick={() => setShowImportCode(true)}
            className="px-3.5 py-2 bg-slate-100 dark:bg-sf-sunken hover:bg-slate-200 dark:hover:bg-sf-raised border border-transparent dark:border-sf-border text-slate-700 dark:text-sf-text text-xs font-semibold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5 text-sf-accent-2" />
            <span>{tr("Importer un code")}</span>
          </button>

          {/* Import JSON */}
          <label className="px-3.5 py-2 bg-slate-100 dark:bg-sf-sunken hover:bg-slate-200 dark:hover:bg-sf-raised border border-transparent dark:border-sf-border text-slate-700 dark:text-sf-text text-xs font-semibold rounded-xl cursor-pointer transition-colors flex items-center gap-1.5">
            <FileUp className="w-3.5 h-3.5 text-sf-accent-2" />
            <span>{tr("Importer JSON")}</span>
            <input type="file" accept=".json" onChange={handleImport} className="hidden" />
          </label>

          {/* Export JSON */}
          {playlists.length > 0 && (
            <button
              onClick={handleExport}
              className="px-3.5 py-2 bg-slate-100 dark:bg-sf-sunken hover:bg-slate-200 dark:hover:bg-sf-raised border border-transparent dark:border-sf-border text-slate-700 dark:text-sf-text text-xs font-semibold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5 text-sf-accent-2" />
              <span>{tr("Exporter JSON")}</span>
            </button>
          )}

          {/* New Playlist CTA */}
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2 bg-gradient-to-r from-sf-accent-deep via-sf-accent-deep to-sf-accent text-white rounded-xl text-xs font-semibold hover:opacity-95 transition-all flex items-center gap-1.5 shadow-[0_4px_14px_rgba(0,85,212,0.3)] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{tr("Nouvelle playlist")}</span>
          </button>
        </div>
      </div>

      {sharing && <ShareCodeModal playlist={sharing} onClose={() => setSharing(null)} />}
      {showImportCode && <ImportCodeModal onClose={() => setShowImportCode(false)} onDone={setNotice} />}
      {showImportYt && <ImportYouTubeModal onClose={() => setShowImportYt(false)} onDone={setNotice} />}

      {notice && (
        <div role="status" className="flex items-start justify-between gap-3 px-4 py-3 rounded-xl border border-sf-accent/30 bg-blue-50 dark:bg-sf-surface text-xs text-slate-700 dark:text-sf-text">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer" aria-label={tr("Fermer le message")}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {!selectedPlaylistId && <SmartPlaylists />}

      {/* Main Split: Playlist Cards vs Selected Playlist Detail */}
      {selectedPlaylistId && currentSelected ? (
        /* Playlist Detail View */
        <div className="space-y-6">
          <button
            onClick={() => {
              setSelectedPlaylistId(null);
              setEditing(false);
              setConfirmDelete(false);
            }}
            className="text-xs font-medium text-slate-500 hover:text-sf-accent dark:text-slate-400 dark:hover:text-sf-accent-2 flex items-center gap-1 transition-colors cursor-pointer"
          >
            ← Retour à toutes les playlists
          </button>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-6 bg-white dark:bg-sf-surface rounded-2xl border border-slate-200/80 dark:border-sf-border shadow-xs">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-xl bg-blue-50 dark:bg-sf-sunken border border-transparent dark:border-sf-border flex items-center justify-center text-sf-accent-2 shrink-0">
                <ListMusic className="w-8 h-8" />
              </div>
              {editing && !selectedPlaylistId.startsWith('smart_') ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveEditing(selectedPlaylistId);
                  }}
                  className="flex flex-col gap-2 min-w-0"
                >
                  <input
                    autoFocus
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    maxLength={60}
                    onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
                    className="px-3 py-1.5 bg-slate-50 dark:bg-sf-sunken border border-slate-200 dark:border-sf-border rounded-lg text-lg font-bold text-slate-900 dark:text-sf-text focus:outline-none focus:border-sf-accent"
                    aria-label={tr("Nom de la playlist")}
                  />
                  <input
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    maxLength={120}
                    placeholder={tr("Description (optionnelle)")}
                    onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
                    className="px-3 py-1.5 bg-slate-50 dark:bg-sf-sunken border border-slate-200 dark:border-sf-border rounded-lg text-xs text-slate-700 dark:text-sf-text focus:outline-none focus:border-sf-accent"
                    aria-label={tr("Description")}
                  />
                  <div className="flex items-center gap-2">
                    <button type="submit" className="px-3 py-1 bg-sf-accent text-white text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer">
                      <Check className="w-3.5 h-3.5" /> Enregistrer
                    </button>
                    <button type="button" onClick={() => setEditing(false)} className="px-3 py-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer">
                      {tr("Annuler")}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="min-w-0">
                  <h2 className="text-xl font-bold text-slate-900 dark:text-sf-text flex items-center gap-2">
                    <span className="truncate">{currentSelected.name}</span>
                    {!selectedPlaylistId.startsWith('smart_') && (
                      <button
                        onClick={() => startEditing(currentSelected as Playlist)}
                        className="p-1 text-slate-400 hover:text-sf-accent-2 rounded-lg cursor-pointer"
                        title={tr("Renommer la playlist")}
                        aria-label={tr("Renommer la playlist")}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    )}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {currentSelected.description || tn(currentSelected.tracks.length, "{n} titre", "{n} titres")}
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {currentSelected.tracks.length > 0 && (
                <button
                  onClick={() => playTrack(currentSelected.tracks[0], currentSelected.tracks, 0)}
                  className="px-4 py-2 bg-gradient-to-r from-sf-accent-deep via-sf-accent-deep to-sf-accent text-white text-xs font-semibold rounded-xl hover:opacity-95 transition-all flex items-center gap-2 shadow-[0_4px_14px_rgba(0,85,212,0.3)] cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Tout lire ({currentSelected.tracks.length})</span>
                </button>
              )}

              {!selectedPlaylistId.startsWith('smart_') && (
                <>
                  <button
                    onClick={() => setSharing(currentSelected as Playlist)}
                    className="p-2 text-slate-400 hover:text-sf-accent-2 rounded-xl transition-colors cursor-pointer"
                    title={tr("Partager par code")}
                    aria-label={tr("Partager cette playlist par code")}
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleExportOne(currentSelected as Playlist)}
                    className="p-2 text-slate-400 hover:text-sf-accent-2 rounded-xl transition-colors cursor-pointer"
                    title={tr("Exporter cette playlist")}
                    aria-label={tr("Exporter cette playlist")}
                  >
                    <FileDown className="w-4 h-4" />
                  </button>
                  {confirmDelete ? (
                    <span className="flex items-center gap-1 text-xs">
                      <button
                        onClick={async () => {
                          await deleteUserPlaylist(selectedPlaylistId);
                          setConfirmDelete(false);
                          setSelectedPlaylistId(null);
                        }}
                        className="px-2.5 py-1 bg-rose-500 text-white font-semibold rounded-lg cursor-pointer"
                      >
                        {tr("Supprimer")}
                      </button>
                      <button onClick={() => setConfirmDelete(false)} className="px-2 py-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer">
                        {tr("Annuler")}
                      </button>
                    </span>
                  ) : (
                    <button
                      onClick={() => setConfirmDelete(true)}
                      className="p-2 text-slate-400 hover:text-rose-500 rounded-xl transition-colors cursor-pointer"
                      title={tr("Supprimer la playlist")}
                      aria-label={tr("Supprimer la playlist")}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Track List inside Playlist */}
          {currentSelected.tracks.length === 0 ? (
            <div className="py-16 text-center text-slate-400 text-xs">
              {tr("Cette playlist est vide. Utilisez le bouton « Ajouter à une playlist » (icône liste avec +) à côté d'un morceau, ou dans le lecteur en bas.")}
            </div>
          ) : (
            <div className="space-y-2">
              {currentSelected.tracks.map((track, idx) => (
                <div
                  key={`${track.id}-${idx}`}
                  draggable={!selectedPlaylistId.startsWith('smart_')}
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => {
                    if (dragIndex === null) return;
                    e.preventDefault();
                    if (overIndex !== idx) setOverIndex(idx);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragIndex !== null) reorderPlaylistTracks(selectedPlaylistId, dragIndex, idx);
                    setDragIndex(null);
                    setOverIndex(null);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setOverIndex(null);
                  }}
                  className={`group flex items-center justify-between gap-3 p-3 bg-white dark:bg-sf-surface hover:bg-blue-50/30 dark:hover:bg-sf-raised rounded-xl border hover:border-sf-accent/40 transition-all shadow-xs ${
                    overIndex === idx && dragIndex !== null && dragIndex !== idx
                      ? 'border-sf-accent-2 border-dashed'
                      : 'border-slate-200/80 dark:border-sf-border'
                  } ${dragIndex === idx ? 'opacity-50' : ''}`}
                >
                  {!selectedPlaylistId.startsWith('smart_') && (
                    <span className="hidden sm:flex text-slate-300 dark:text-slate-600 cursor-grab shrink-0" title={tr("Glisser pour réorganiser")} aria-hidden="true">
                      <GripVertical className="w-4 h-4" />
                    </span>
                  )}
                  <div
                    onClick={() => playTrack(track, currentSelected.tracks, idx)}
                    className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="w-10 h-10 rounded-lg overflow-hidden bg-slate-100 dark:bg-sf-sunken border border-transparent dark:border-sf-border shrink-0">
                      <MediaImage
                        src={track.thumbnail}
                        alt={track.title}
                        className="w-full h-full object-cover"
                        iconSize="sm"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate text-slate-900 dark:text-sf-text group-hover:text-sf-accent dark:group-hover:text-sf-accent-2 transition-colors">
                        {track.title}
                      </p>
                      <p className="text-xs text-slate-400 truncate">
                        {track.artist} · <span className="font-mono">{formatTime(track.duration)}</span>
                      </p>
                    </div>
                  </div>

                  {!selectedPlaylistId.startsWith('smart_') && (
                    <div className="flex items-center shrink-0">
                      <button
                        onClick={() => reorderPlaylistTracks(selectedPlaylistId, idx, idx - 1)}
                        disabled={idx === 0}
                        className="p-1 text-slate-400 hover:text-sf-accent-2 disabled:opacity-25 disabled:hover:text-slate-400 cursor-pointer"
                        title={tr("Monter")}
                        aria-label={tr("Monter ce titre")}
                      >
                        <ChevronUp className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => reorderPlaylistTracks(selectedPlaylistId, idx, idx + 1)}
                        disabled={idx === currentSelected.tracks.length - 1}
                        className="p-1 text-slate-400 hover:text-sf-accent-2 disabled:opacity-25 disabled:hover:text-slate-400 cursor-pointer"
                        title={tr("Descendre")}
                        aria-label={tr("Descendre ce titre")}
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                    <button
                      onClick={() => removeTrackFromPlaylist(selectedPlaylistId, track.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-500 rounded-lg transition-colors cursor-pointer"
                      title={tr("Retirer de la playlist")}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* All Playlists Grid */
        <div className="space-y-8">
          {/* Smart Playlists Section */}
          <div className="space-y-3">
            <span className="text-xs font-semibold text-sf-accent dark:text-sf-accent-2 uppercase tracking-wider block">
              {tr("Listes automatiques")}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {smartPlaylists.map((sp) => {
                const Icon = sp.icon;
                return (
                  <div
                    key={sp.id}
                    onClick={() => setSelectedPlaylistId(sp.id)}
                    className="p-5 rounded-2xl bg-white dark:bg-sf-surface hover:bg-blue-50/50 dark:hover:bg-sf-raised border border-slate-200/80 dark:border-sf-border hover:border-sf-accent/40 transition-all cursor-pointer shadow-xs flex items-center justify-between group"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-sf-sunken border border-transparent dark:border-sf-border flex items-center justify-center shrink-0">
                        <Icon className={`w-6 h-6 ${sp.iconColor}`} />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-sf-text group-hover:text-sf-accent dark:group-hover:text-sf-accent-2 transition-colors">
                          {sp.name}
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {sp.tracks.length} morceau{sp.tracks.length > 1 ? 'x' : ''}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-sf-accent-2 group-hover:translate-x-0.5 transition-all" />
                  </div>
                );
              })}
            </div>
          </div>

          {/* User Playlists Section */}
          <div className="space-y-3">
            <span className="text-xs font-semibold text-sf-accent dark:text-sf-accent-2 uppercase tracking-wider block">
              Vos playlists ({playlists.length})
            </span>

            {playlists.length === 0 ? (
              <div className="p-8 rounded-2xl border border-slate-200 dark:border-sf-border text-center bg-white dark:bg-sf-surface space-y-3">
                <ListMusic className="w-10 h-10 mx-auto text-sf-accent-2 stroke-[1.5]" />
                <h4 className="text-sm font-semibold text-slate-900 dark:text-sf-text">
                  {tr("Aucune playlist personnalisée")}
                </h4>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  {tr("Créez des playlists thématiques selon vos envies (Soirée, Travail, Voyage) et retrouvez-les sur n'importe quel appareil.")}
                </p>
                <button
                  onClick={() => setShowCreateModal(true)}
                  className="px-4 py-2 bg-gradient-to-r from-sf-accent-deep via-sf-accent-deep to-sf-accent text-white rounded-xl text-xs font-semibold hover:opacity-95 transition-all inline-flex items-center gap-1.5 shadow-[0_4px_14px_rgba(0,85,212,0.3)] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{tr("Créer ma première playlist")}</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                {playlists.map((pl) => (
                  <div
                    key={pl.id}
                    onClick={() => setSelectedPlaylistId(pl.id)}
                    className="p-4 rounded-2xl bg-white dark:bg-sf-surface hover:bg-blue-50/50 dark:hover:bg-sf-raised border border-slate-200/80 dark:border-sf-border hover:border-sf-accent/40 transition-all cursor-pointer shadow-xs flex items-center justify-between group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-sf-sunken border border-transparent dark:border-sf-border flex items-center justify-center shrink-0 text-sf-accent-2">
                        <Music2 className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-sm font-semibold truncate text-slate-900 dark:text-sf-text group-hover:text-sf-accent dark:group-hover:text-sf-accent-2 transition-colors">
                          {pl.name}
                        </h4>
                        <p className="text-xs text-slate-400 truncate">
                          {pl.tracks.length} morceau{pl.tracks.length > 1 ? 'x' : ''}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-sf-accent-2 group-hover:translate-x-0.5 transition-all shrink-0" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Playlist Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-sf-sunken/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md bg-white dark:bg-sf-sunken rounded-2xl p-6 shadow-2xl border border-slate-200 dark:border-sf-border space-y-4 animate-in fade-in zoom-in-95"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-sf-text">
                {tr("Créer une nouvelle playlist")}
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                  {tr("Nom de la playlist")}
                </label>
                <input
                  type="text"
                  required
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder={tr("Ex: Chill du soir, Électro Workout...")}
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-sf-surface border border-slate-200 dark:border-sf-border rounded-xl text-sm text-slate-900 dark:text-sf-text focus:outline-none focus:border-sf-accent focus:ring-2 focus:ring-sf-accent-2/20"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                  {tr("Description (optionnelle)")}
                </label>
                <input
                  type="text"
                  value={newPlaylistDesc}
                  onChange={(e) => setNewPlaylistDesc(e.target.value)}
                  placeholder={tr("Ambiance, notes...")}
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-sf-surface border border-slate-200 dark:border-sf-border rounded-xl text-sm text-slate-900 dark:text-sf-text focus:outline-none focus:border-sf-accent focus:ring-2 focus:ring-sf-accent-2/20"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                {tr("Annuler")}
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-gradient-to-r from-sf-accent-deep via-sf-accent-deep to-sf-accent text-white text-xs font-semibold rounded-xl hover:opacity-95 transition-all shadow-[0_4px_14px_rgba(0,85,212,0.3)] cursor-pointer"
              >
                {tr("Créer la playlist")}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
