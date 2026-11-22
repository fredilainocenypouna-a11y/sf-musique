import { t as tr, tn } from '../i18n';
import React, { useState } from 'react';
import { Loader2, ListVideo } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { Shell } from './ShareCodeModal';
import { hasYoutubeKey } from '../services/youtubeKeys';
import {
  extractPlaylistId,
  fetchPlaylistInfo,
  fetchPlaylistTracks,
  ImportedPlaylist,
  PlaylistImportError,
  MAX_IMPORT,
} from '../services/ytPlaylist';

const field =
  'w-full px-3 py-2 bg-white dark:bg-sf-bg border border-slate-200 dark:border-sf-border rounded-xl text-sm text-slate-800 dark:text-sf-text focus:outline-none focus:border-sf-accent select-text';

/** Importe une playlist YouTube à partir de son lien et la crée dans SF Musique. */
export const ImportYouTubeModal: React.FC<{ onClose: () => void; onDone: (msg: string) => void }> = ({ onClose, onDone }) => {
  const { settings, importPlaylists, setActiveView } = usePlayer();
  const key = settings.youtubeApiKey?.trim();
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportedPlaylist | null>(null);
  const [name, setName] = useState('');

  const load = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasYoutubeKey(key) || busy) return;
    setError(null);
    setResult(null);
    let id: string | null;
    try {
      id = extractPlaylistId(link);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Lien non valide."));
      return;
    }
    if (!id) {
      setError("Ce lien ne contient pas de playlist. Il doit ressembler à https://www.youtube.com/playlist?list=PL…");
      return;
    }
    setBusy(true);
    try {
      setProgress(tr("Lecture de la playlist…"));
      const info = await fetchPlaylistInfo(id, key);
      const res = await fetchPlaylistTracks(info, key, (n) => setProgress(tn(n, "{n} titre lu…", "{n} titres lus…")));
      if (res.tracks.length === 0) {
        setError(tr("Aucun titre lisible dans cette playlist (vidéos privées, supprimées ou interdites de lecture hors de YouTube)."));
      } else {
        setResult(res);
        setName(res.title);
      }
    } catch (err) {
      setError(err instanceof PlaylistImportError ? err.message : tr("Impossible de lire cette playlist."));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const create = async () => {
    if (!result || busy) return;
    setBusy(true);
    try {
      const r = await importPlaylists([{ name: name.trim() || result.title, description: result.description || undefined, tracks: result.tracks }]);
      onDone(
        tr("Playlist « {name} » créée ({count}).", { name: name.trim() || result.title, count: tn(r.tracks, "{n} titre", "{n} titres") }) +
          (result.unavailable ? ' ' + tr("{n} vidéo(s) non importée(s) : privées, supprimées ou non lisibles ici.", { n: result.unavailable }) : '') +
          (result.truncated ? ' ' + tr("Seuls les {n} premiers titres ont été importés.", { n: MAX_IMPORT }) : '')
      );
      onClose();
    } catch {
      setError(tr("Impossible de créer la playlist."));
      setBusy(false);
    }
  };

  return (
    <Shell title={tr("Importer une playlist YouTube")} onClose={onClose}>
      {!hasYoutubeKey(key) ? (
        <div className="space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {tr("Cette fonction utilise ta clé YouTube (la même que pour la recherche). Elle est gratuite, et importer une playlist coûte très peu de quota.")}
          </p>
          <button
            onClick={() => {
              setActiveView('settings');
              onClose();
            }}
            className="px-4 py-2 bg-sf-accent text-white text-xs font-semibold rounded-xl cursor-pointer"
          >
            {tr("Ajouter ma clé dans les Paramètres")}
          </button>
        </div>
      ) : (
        <>
          <form onSubmit={load} className="space-y-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr("Colle le lien d'une playlist YouTube (publique ou non répertoriée). Les titres sont copiés dans une nouvelle playlist ici.")}
            </p>
            <input
              value={link}
              onChange={(e) => {
                setLink(e.target.value);
                setResult(null);
                setError(null);
              }}
              placeholder="https://www.youtube.com/playlist?list=…"
              className={field}
              aria-label={tr("Lien de la playlist YouTube")}
              autoFocus
            />
            {!result && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy || !link.trim()}
                  className="px-4 py-2 bg-sf-accent text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ListVideo className="w-3.5 h-3.5" />}
                  {busy ? progress || tr("Chargement…") : tr("Lire la playlist")}
                </button>
              </div>
            )}
          </form>

          {error && <p className="text-xs text-rose-500" role="alert">{error}</p>}

          {result && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 dark:border-sf-border p-3 text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                <p className="font-semibold text-slate-900 dark:text-sf-text">
                  {result.tracks.length} titre{result.tracks.length > 1 ? 's' : ''} prêt{result.tracks.length > 1 ? 's' : ''} à importer
                </p>
                {result.channel && <p>{tr("Chaîne :")} {result.channel}</p>}
                {result.unavailable > 0 && <p>{result.unavailable} vidéo(s) ignorée(s) : privées, supprimées ou non lisibles hors de YouTube.</p>}
                {result.truncated && <p>{tr("La playlist est plus longue : seuls les")} {MAX_IMPORT} {tr("premiers titres sont importés.")}</p>}
              </div>
              <label className="block text-xs text-slate-500 dark:text-slate-400">
                {tr("Nom de la playlist")}
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className={`${field} mt-1`} />
              </label>
              <div className="flex justify-end">
                <button
                  onClick={create}
                  disabled={busy || !name.trim()}
                  className="px-4 py-2 bg-sf-accent text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Créer la playlist
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </Shell>
  );
};
