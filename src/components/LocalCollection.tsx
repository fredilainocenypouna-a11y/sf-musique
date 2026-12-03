import { t as tr } from '../i18n';
import React, { useMemo, useState } from 'react';
import { Heart, Play, Plus, Trash2, Search, Music2, Disc3, Users, ListMusic, ArrowLeft, Shuffle, Sparkles, Pencil } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { StoredLocalFile } from '../services/db';
import {
  AlbumGroup,
  ArtistGroup,
  coverUrlFor,
  displayArtist,
  groupAlbums,
  groupArtists,
  localFileToTrack,
  sortByTrack,
} from '../services/localLibrary';
import { formatTime } from '../utils/lyrics';
import { MediaImage } from './MediaImage';
import { AddToPlaylistButton } from './AddToPlaylistButton';

type Mode = 'titres' | 'albums' | 'artistes';

interface Props {
  files: StoredLocalFile[];
  onDelete: (id: number) => void;
  onImprove?: (file: StoredLocalFile) => void;
  onEdit?: (file: StoredLocalFile) => void;
}

const collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

export const LocalCollection: React.FC<Props> = ({ files, onDelete, onImprove, onEdit }) => {
  const { playTrack, addToQueue, toggleFavorite, isFavorite } = usePlayer();
  const [mode, setMode] = useState<Mode>('titres');
  const [query, setQuery] = useState('');
  const [openAlbum, setOpenAlbum] = useState<string | null>(null);
  const [openArtist, setOpenArtist] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      files
        .filter(
          (f) =>
            !q ||
            f.title.toLowerCase().includes(q) ||
            displayArtist(f).toLowerCase().includes(q) ||
            (f.album || '').toLowerCase().includes(q)
        )
        .sort((a, b) => collator.compare(a.title, b.title)),
    [files, q]
  );
  const albums = useMemo(() => groupAlbums(filtered), [filtered]);
  const artists = useMemo(() => groupArtists(filtered), [filtered]);

  const playList = (list: StoredLocalFile[], start = 0, shuffle = false) => {
    if (list.length === 0) return;
    const tracks = list.map(localFileToTrack);
    if (shuffle) {
      for (let i = tracks.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [tracks[i], tracks[j]] = [tracks[j], tracks[i]];
      }
      playTrack(tracks[0], tracks, 0);
    } else {
      playTrack(tracks[start], tracks, start);
    }
  };

  const Row: React.FC<{ file: StoredLocalFile; list: StoredLocalFile[]; idx: number; numbered?: boolean }> = ({
    file,
    list,
    idx,
    numbered,
  }) => {
    const track = localFileToTrack(file);
    const favorited = isFavorite(track);
    return (
      <div className="group flex items-center justify-between gap-3 p-3 bg-white dark:bg-sf-surface hover:bg-blue-50/30 dark:hover:bg-sf-raised rounded-xl border border-slate-200/80 dark:border-sf-border hover:border-sf-accent/40 transition-all shadow-xs">
        <div onClick={() => playList(list, idx)} className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
          {numbered ? (
            <span className="w-6 text-center text-xs font-mono text-slate-400 shrink-0">{file.trackNo || idx + 1}</span>
          ) : null}
          <MediaImage
            src={track.thumbnail}
            alt={file.title}
            iconSize="sm"
            className="w-10 h-10 rounded-lg object-cover shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold truncate text-slate-900 dark:text-sf-text group-hover:text-sf-accent dark:group-hover:text-sf-accent-2 transition-colors">
              {file.title}
            </p>
            <p className="text-xs text-slate-400 truncate">
              {displayArtist(file)}
              {file.album ? ` · ${file.album}` : ''}
              {file.duration ? ` · ${formatTime(file.duration)}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => toggleFavorite(track)}
            className={`p-2 rounded-lg transition-colors cursor-pointer ${
              favorited ? 'text-rose-500' : 'text-slate-400 hover:text-slate-700 dark:hover:text-sf-text'
            }`}
            title={favorited ? tr("Retirer des favoris") : tr("Ajouter aux favoris")}
            aria-label={favorited ? tr("Retirer des favoris") : tr("Ajouter aux favoris")}
          >
            <Heart className={`w-4 h-4 ${favorited ? 'fill-rose-500' : ''}`} />
          </button>
          <AddToPlaylistButton track={track} />
          <button
            onClick={() => addToQueue(track)}
            className="p-2 text-slate-400 hover:text-sf-accent dark:hover:text-sf-accent-2 rounded-lg transition-colors cursor-pointer"
            title={tr("Ajouter à la file")}
            aria-label={tr("Ajouter à la file d'attente")}
          >
            <Plus className="w-4 h-4" />
          </button>
          {onEdit && (
            <button
              onClick={() => onEdit(file)}
              className="p-2 text-slate-400 hover:text-sf-accent dark:hover:text-sf-accent-2 rounded-lg transition-colors cursor-pointer"
              title={tr("Modifier les informations")}
              aria-label={tr("Modifier les informations")}
            >
              <Pencil className="w-4 h-4" />
            </button>
          )}
          {onImprove && (
            <button
              onClick={() => onImprove(file)}
              className="p-2 text-slate-400 hover:text-sf-accent dark:hover:text-sf-accent-2 rounded-lg transition-colors cursor-pointer"
              title={tr("Améliorer la pochette et les infos")}
              aria-label={tr("Améliorer la pochette et les infos")}
            >
              <Sparkles className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={() => file.id != null && onDelete(file.id)}
            className="p-2 text-slate-400 hover:text-rose-500 rounded-lg transition-colors cursor-pointer"
            title={tr("Supprimer ce fichier")}
            aria-label={tr("Supprimer ce fichier")}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  const PlayButtons: React.FC<{ list: StoredLocalFile[] }> = ({ list }) => (
    <div className="flex items-center gap-2">
      <button
        onClick={() => playList(list)}
        className="px-4 py-2 bg-gradient-to-r from-sf-accent-deep via-sf-accent-deep to-sf-accent text-white text-xs font-semibold rounded-xl hover:opacity-95 flex items-center gap-2 cursor-pointer"
      >
        <Play className="w-3.5 h-3.5 fill-current" />
        <span>Tout lire ({list.length})</span>
      </button>
      <button
        onClick={() => playList(list, 0, true)}
        className="px-3 py-2 bg-slate-100 dark:bg-sf-sunken text-slate-700 dark:text-sf-text text-xs font-semibold rounded-xl border border-transparent dark:border-sf-border flex items-center gap-1.5 cursor-pointer"
      >
        <Shuffle className="w-3.5 h-3.5 text-sf-accent-2" />
        <span>{tr("Aléatoire")}</span>
      </button>
    </div>
  );

  const Back: React.FC<{ onClick: () => void; label: string }> = ({ onClick, label }) => (
    <button
      onClick={onClick}
      className="text-xs font-medium text-slate-500 hover:text-sf-accent dark:text-slate-400 dark:hover:text-sf-accent-2 flex items-center gap-1 transition-colors cursor-pointer"
    >
      <ArrowLeft className="w-3.5 h-3.5" />
      {label}
    </button>
  );

  const AlbumCard: React.FC<{ a: AlbumGroup }> = ({ a }) => (
    <button
      onClick={() => {
        setOpenAlbum(a.key);
        setMode('albums');
      }}
      className="text-left p-3 rounded-2xl bg-white dark:bg-sf-surface hover:bg-blue-50/50 dark:hover:bg-sf-raised border border-slate-200/80 dark:border-sf-border hover:border-sf-accent/40 transition-all cursor-pointer group"
    >
      <MediaImage
        src={a.cover}
        alt={a.album}
        iconSize="lg"
        className="w-full aspect-square rounded-xl object-cover mb-3"
      />
      <p className="text-sm font-semibold truncate text-slate-900 dark:text-sf-text group-hover:text-sf-accent dark:group-hover:text-sf-accent-2">
        {a.album}
      </p>
      <p className="text-xs text-slate-400 truncate">
        {a.artist}
        {a.year ? ` · ${a.year}` : ''} · {a.files.length} titre{a.files.length > 1 ? 's' : ''}
      </p>
    </button>
  );

  const total = files.length;
  const headerRight = (
    <div className="relative">
      <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={tr("Filtrer titre, artiste, album…")}
        aria-label={tr("Filtrer la bibliothèque")}
        className="pl-8 pr-3 py-1.5 w-56 bg-white dark:bg-sf-surface border border-slate-200 dark:border-sf-border rounded-xl text-xs text-slate-900 dark:text-sf-text focus:outline-none focus:border-sf-accent"
      />
    </div>
  );

  if (total === 0) {
    return <div className="py-12 text-center text-slate-400 text-xs">{tr("Aucun fichier local pour le moment.")}</div>;
  }

  // ----- Détail d'un album -----
  const album = openAlbum ? albums.find((a) => a.key === openAlbum) : undefined;
  if (mode === 'albums' && album) {
    return (
      <div className="space-y-5">
        <Back onClick={() => setOpenAlbum(null)} label={tr("Tous les albums")} />
        <div className="flex flex-col sm:flex-row gap-5 items-start sm:items-end">
          <MediaImage src={album.cover} alt={album.album} iconSize="lg" className="w-40 h-40 rounded-2xl object-cover shadow-lg shrink-0" />
          <div className="space-y-3 min-w-0">
            <div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-sf-text break-words">{album.album}</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {album.artist}
                {album.year ? ` · ${album.year}` : ''} · {album.files.length} titre{album.files.length > 1 ? 's' : ''}
              </p>
            </div>
            <PlayButtons list={album.files} />
          </div>
        </div>
        <div className="space-y-2">
          {album.files.map((f, i) => (
            <Row key={f.id} file={f} list={album.files} idx={i} numbered />
          ))}
        </div>
      </div>
    );
  }

  // ----- Détail d'un artiste -----
  const artist: ArtistGroup | undefined = openArtist ? artists.find((a) => a.name === openArtist) : undefined;
  if (mode === 'artistes' && artist) {
    return (
      <div className="space-y-6">
        <Back onClick={() => setOpenArtist(null)} label={tr("Tous les artistes")} />
        <div className="flex items-center gap-5">
          <MediaImage src={artist.cover} alt={artist.name} iconSize="lg" className="w-28 h-28 rounded-full object-cover shadow-lg shrink-0" />
          <div className="space-y-3 min-w-0">
            <div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-sf-text break-words">{artist.name}</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {artist.albums.length} album{artist.albums.length > 1 ? 's' : ''} · {artist.files.length} titre
                {artist.files.length > 1 ? 's' : ''}
              </p>
            </div>
            <PlayButtons list={artist.files} />
          </div>
        </div>
        {artist.albums.length > 0 && (
          <div className="space-y-3">
            <span className="text-xs font-semibold text-sf-accent dark:text-sf-accent-2 uppercase tracking-wider block">{tr("Albums")}</span>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {artist.albums.map((a) => (
                <AlbumCard key={a.key} a={a} />
              ))}
            </div>
          </div>
        )}
        <div className="space-y-2">
          <span className="text-xs font-semibold text-sf-accent dark:text-sf-accent-2 uppercase tracking-wider block">{tr("Tous les titres")}</span>
          {artist.files.map((f, i) => (
            <Row key={f.id} file={f} list={artist.files} idx={i} />
          ))}
        </div>
      </div>
    );
  }

  // ----- Vues principales -----
  const modes: { id: Mode; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'titres', label: 'Titres', Icon: ListMusic },
    { id: 'albums', label: 'Albums', Icon: Disc3 },
    { id: 'artistes', label: 'Artistes', Icon: Users },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-sf-sunken border border-slate-200/60 dark:border-sf-border rounded-xl">
          {modes.map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => {
                setMode(id);
                setOpenAlbum(null);
                setOpenArtist(null);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                mode === id
                  ? 'bg-white dark:bg-sf-surface text-sf-accent-deep dark:text-sf-accent-2 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
        {headerRight}
      </div>

      {filtered.length === 0 ? (
        <div className="py-10 text-center text-slate-400 text-xs">{tr("Aucun résultat pour «")} {query} ».</div>
      ) : mode === 'titres' ? (
        <>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-sf-accent dark:text-sf-accent-2 uppercase tracking-wider">
              {filtered.length} titre{filtered.length > 1 ? 's' : ''}
            </span>
            <PlayButtons list={filtered} />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filtered.map((f, i) => (
              <Row key={f.id} file={f} list={filtered} idx={i} />
            ))}
          </div>
        </>
      ) : mode === 'albums' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {albums.map((a) => (
            <AlbumCard key={a.key} a={a} />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {artists.map((a) => (
            <button
              key={a.name}
              onClick={() => setOpenArtist(a.name)}
              className="flex items-center gap-3 p-3 text-left rounded-2xl bg-white dark:bg-sf-surface hover:bg-blue-50/50 dark:hover:bg-sf-raised border border-slate-200/80 dark:border-sf-border hover:border-sf-accent/40 transition-all cursor-pointer group"
            >
              <MediaImage src={a.cover} alt={a.name} iconSize="sm" className="w-14 h-14 rounded-full object-cover shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate text-slate-900 dark:text-sf-text group-hover:text-sf-accent dark:group-hover:text-sf-accent-2">
                  {a.name}
                </p>
                <p className="text-xs text-slate-400 truncate">
                  {a.albums.length} album{a.albums.length > 1 ? 's' : ''} · {a.files.length} titre{a.files.length > 1 ? 's' : ''}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
