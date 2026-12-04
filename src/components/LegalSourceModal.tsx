import React, { useEffect, useState } from 'react';
import { X, Play, ExternalLink, Music2 } from 'lucide-react';
import { Track } from '../types';
import { searchJamendo } from '../services/api';
import { searchArchive, fetchArchiveDetails, detailsToTracks, ArchiveItem } from '../services/internetArchive';
import { usePlayer } from '../context/PlayerContext';
import { t as tr } from '../i18n';
import { MediaImage } from './MediaImage';

interface LegalSourceModalProps {
  track: Track;
  onClose: () => void;
}

/**
 * Quand un titre YouTube est restreint, propose de l'écouter sur des sources
 * légales et gratuites (Jamendo / Internet Archive). Aucun remplacement
 * automatique : c'est l'utilisateur qui choisit le résultat à lire.
 */
export const LegalSourceModal: React.FC<LegalSourceModalProps> = ({ track, onClose }) => {
  const { playTrack, settings } = usePlayer();
  const [loading, setLoading] = useState(true);
  const [jamendo, setJamendo] = useState<Track[]>([]);
  const [archive, setArchive] = useState<ArchiveItem[]>([]);
  const [resolving, setResolving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = `${track.title} ${track.artist}`.trim();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    const ctl = new AbortController();
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [j, a] = await Promise.all([
          searchJamendo(query, settings.jamendoClientId).catch(() => [] as Track[]),
          searchArchive({ query, media: 'audio', want: 8, signal: ctl.signal }).catch(() => null),
        ]);
        if (cancelled) return;
        setJamendo(j);
        setArchive(a?.items || []);
        if (j.length === 0 && (!a || a.items.length === 0)) {
          setError(tr("Aucune source libre trouvée pour ce titre."));
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.message || tr("Recherche impossible."));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      ctl.abort();
    };
  }, [query, settings.jamendoClientId]);

  const playArchive = async (item: ArchiveItem) => {
    if (resolving) return;
    setResolving(item.identifier);
    try {
      const details = await fetchArchiveDetails(item.identifier);
      const tracks = detailsToTracks(details);
      if (tracks.length > 0) {
        playTrack(tracks[0]);
        onClose();
      } else {
        setError(tr("Aucun fichier audio lisible dans cet élément."));
      }
    } catch (e: any) {
      setError(e?.message || tr("Lecture impossible."));
    } finally {
      setResolving(null);
    }
  };

  const playLocal = (t: Track) => {
    playTrack(t);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label={tr("Écouter sur une source libre")}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] flex flex-col bg-white dark:bg-sf-surface rounded-2xl border border-slate-200 dark:border-sf-border shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-4 p-5 border-b border-slate-200 dark:border-sf-border">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-sf-text">{tr("Écouter sur une source libre")}</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {tr("Sources gratuites et légales : Jamendo et Internet Archive.")}
            </p>
            <p className="mt-1 text-xs text-slate-400 truncate">« {track.title} » — {track.artist}</p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-sf-sunken transition-colors cursor-pointer shrink-0"
            aria-label={tr("Fermer")}
            title={tr("Fermer")}
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {track.youtubeId && (
            <a
              href={`https://www.youtube.com/watch?v=${track.youtubeId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-sm font-semibold transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              <span>{tr("Ouvrir ce titre sur YouTube")}</span>
            </a>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-400">
              <span className="w-4 h-4 border-2 border-sf-accent-2 border-t-transparent rounded-full animate-spin" />
              <span>{tr("Recherche sur les sources libres…")}</span>
            </div>
          ) : (
            <>
              {jamendo.length > 0 && (
                <section>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">{tr("Musique libre (Jamendo)")}</h3>
                  <ul className="space-y-1">
                    {jamendo.map((t) => (
                      <li key={t.id}>
                        <button
                          onClick={() => playLocal(t)}
                          className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-sf-sunken text-left transition-colors cursor-pointer"
                        >
                          <span className="relative shrink-0">
                            <MediaImage src={t.thumbnail} alt={t.title} iconSize="sm" className="w-10 h-10 rounded-lg object-cover" />
                            <span className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 hover:opacity-100 rounded-lg transition-opacity">
                              <Play className="w-4 h-4 text-white fill-current" />
                            </span>
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium text-slate-900 dark:text-sf-text truncate">{t.title}</span>
                            <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">{t.artist}{t.album ? ` · ${t.album}` : ''}</span>
                          </span>
                          <Play className="w-4 h-4 text-sf-accent-2 shrink-0" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {archive.length > 0 && (
                <section>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">{tr("Internet Archive")}</h3>
                  <ul className="space-y-1">
                    {archive.map((item) => (
                      <li key={item.identifier}>
                        <button
                          onClick={() => void playArchive(item)}
                          disabled={!!resolving}
                          className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-sf-sunken text-left transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                        >
                          <MediaImage src={item.thumbnailUrl} alt={item.title} iconSize="sm" className="w-10 h-10 rounded-lg object-cover shrink-0" />
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium text-slate-900 dark:text-sf-text truncate">{item.title}</span>
                            <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">
                              {item.creator || 'Internet Archive'}{item.year ? ` · ${item.year}` : ''} · {item.license.name}
                            </span>
                          </span>
                          {resolving === item.identifier ? (
                            <span className="w-4 h-4 border-2 border-sf-accent-2 border-t-transparent rounded-full animate-spin shrink-0" />
                          ) : (
                            <Play className="w-4 h-4 text-sf-accent-2 shrink-0" />
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {error && (
                <p className="text-sm text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">{error}</p>
              )}
            </>
          )}

          <p className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-400">
            <Music2 className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>
              {tr("Ces sources proposent des œuvres libres ou du domaine public. Le titre exact peut ne pas être disponible : tu peux aussi ouvrir le titre sur YouTube.")}
            </span>
          </p>
        </div>
      </div>
    </div>
  );
};
