import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, DownloadCloud, ExternalLink, Loader2, Play, ShieldCheck, X } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { VideoItem } from '../types';
import { t, tn, useLang } from '../i18n';
import {
  ArchiveDetails,
  ArchiveError,
  ArchiveFile,
  detailsToTracks,
  detailsToVideo,
  downloadArchiveFile,
  fetchArchiveDetails,
} from '../services/internetArchive';

const mb = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} Go` : `${Math.max(1, Math.round(n / 1024 ** 2))} Mo`);
const mmss = (s: number) => (s > 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '');

/** Fiche d'un élément d'archive.org : lecture, enregistrement hors-ligne et téléchargement du fichier réel. */
export const ArchiveDetailModal: React.FC<{ identifier: string; onClose: () => void; onPlayVideo?: (v: VideoItem) => void }> = ({ identifier, onClose, onPlayVideo }) => {
  useLang();
  const { playTrack, downloadTrackForOffline, offlineTrackIds, setActiveView } = usePlayer();
  const [details, setDetails] = useState<ArchiveDetails | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [note, setNote] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctl = new AbortController();
    setLoading(true);
    setError('');
    fetchArchiveDetails(identifier, ctl.signal)
      .then(setDetails)
      .catch((e) => {
        if (e?.name !== 'AbortError') setError(e instanceof ArchiveError ? t(e.message) : t("Impossible de lire cet élément."));
      })
      .finally(() => !ctl.signal.aborted && setLoading(false));
    return () => ctl.abort();
  }, [identifier, attempt]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const item = details?.item;
  const tracks = details ? detailsToTracks(details) : [];
  const video = details ? detailsToVideo(details) : null;

  const save = async (file: ArchiveFile, label: string) => {
    if (busy) return;
    setBusy(file.name);
    setNote('');
    setProgress({ done: 0, total: file.size });
    try {
      const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')) : '';
      const downloads = (window as any).sf?.downloads;
      if (downloads?.add) {
        await downloads.add(file.url, `${label}${ext}`);
        setNote(t('Téléchargement ajouté au Centre de téléchargement.'));
        setActiveView('downloads');
        onClose();
      } else {
        const r = await downloadArchiveFile(file.url, `${label}${ext}`, (done, total) => setProgress({ done, total: total || file.size }));
        if (r === 'blocked') {
          window.open(item?.sourceUrl, '_blank', 'noopener');
          setNote(t("Le téléchargement direct n'a pas été autorisé : la page d'archive.org s'ouvre, tu peux y télécharger le fichier."));
        } else setNote(t('Fichier enregistré.'));
      }
    } catch (e) {
      setNote(e instanceof ArchiveError ? t(e.message) : t('Téléchargement impossible.'));
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const offline = async (idx: number) => {
    const tr = tracks[idx];
    if (!tr || busy) return;
    setBusy(tr.id);
    setNote('');
    const ok = await downloadTrackForOffline(tr);
    setNote(ok ? t('Disponible hors-ligne.') : t('Téléchargement impossible.'));
    setBusy(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={item?.title || t('Internet Archive')} onClick={onClose}>
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-sf-sunken border border-slate-200 dark:border-white/10 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-3 bg-white/90 dark:bg-sf-sunken/90 backdrop-blur border-b border-slate-200 dark:border-white/10">
          <span className="text-xs font-semibold text-amber-500">{t('Internet Archive')}</span>
          <button onClick={onClose} className="p-1.5 rounded-full text-slate-400 hover:text-slate-900 dark:hover:text-white" aria-label={t('Fermer')}><X className="w-4 h-4" /></button>
        </div>

        <div className="p-5 space-y-5">
          {loading && <p className="flex items-center gap-2 text-sm text-slate-500 py-10 justify-center"><Loader2 className="w-4 h-4 animate-spin" /> {t('Lecture de la fiche…')}</p>}
          {error && (
            <div className="text-center py-8 space-y-3" role="alert">
              <p className="text-sm text-rose-500">{error}</p>
              <div className="flex justify-center gap-2">
                <button onClick={() => setAttempt((a) => a + 1)} className="px-4 py-2 rounded-xl bg-sf-accent text-white text-xs font-semibold">{t('Réessayer')}</button>
                <a href={`https://archive.org/details/${encodeURIComponent(identifier)}`} target="_blank" rel="noopener noreferrer" className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-white/10 text-xs font-semibold text-slate-700 dark:text-white inline-flex items-center gap-1.5">
                  <ExternalLink className="w-3.5 h-3.5" /> {t('Ouvrir sur archive.org')}
                </a>
              </div>
            </div>
          )}

          {item && details && (
            <>
              <div className="flex gap-4">
                <img src={item.thumbnailUrl} alt="" className="w-28 h-28 rounded-2xl object-cover bg-slate-200 dark:bg-slate-800 shrink-0" referrerPolicy="no-referrer" onError={(e) => ((e.currentTarget.style.visibility = 'hidden'))} />
                <div className="min-w-0 space-y-1.5">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white leading-snug">{item.title}</h2>
                  {item.creator && <p className="text-sm text-slate-500 dark:text-slate-400">{item.creator}{item.year ? ` · ${item.year}` : ''}</p>}
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
                    <ShieldCheck className="w-3.5 h-3.5" /> {t(item.license.name)}
                  </p>
                  {item.license.nonCommercial && <p className="text-[11px] text-amber-600 dark:text-amber-400">{t('Usage non commercial uniquement.')}</p>}
                </div>
              </div>
              {item.description && <p className="text-sm text-slate-600 dark:text-slate-300 line-clamp-4">{item.description}</p>}

              {details.restricted && (
                <p className="text-sm text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">{t("Cet élément est en prêt contrôlé : il ne peut pas être lu librement. Ouvre la page d'archive.org pour l'emprunter.")}</p>
              )}

              {/* Audio */}
              {tracks.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400">{tn(tracks.length, '{n} piste', '{n} pistes')}</p>
                    <button onClick={() => { playTrack(tracks[0], tracks, 0); onClose(); }} className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-sf-accent-deep to-sf-accent-2 text-white text-xs font-semibold flex items-center gap-1.5"><Play className="w-3.5 h-3.5 fill-current" /> {t('Tout lire')}</button>
                  </div>
                  <ol className="divide-y divide-slate-100 dark:divide-white/5">
                    {tracks.map((tr, i) => {
                      const file = details.audio[i];
                      const isOffline = offlineTrackIds.has(tr.id);
                      return (
                        <li key={tr.id} className="flex items-center gap-3 py-2">
                          <span className="w-6 text-right text-xs tabular-nums text-slate-400">{i + 1}</span>
                          <button onClick={() => { playTrack(tr, tracks, i); onClose(); }} className="min-w-0 flex-1 text-left" aria-label={`${t('Lire')} ${tr.title}`}>
                            <p className="text-sm font-medium text-slate-900 dark:text-white truncate hover:text-sf-accent">{tr.title}</p>
                            <p className="text-[11px] text-slate-400">{[mmss(file.duration), file.size ? mb(file.size) : ''].filter(Boolean).join(' · ')}</p>
                          </button>
                          <button onClick={() => offline(i)} disabled={!!busy} className={`p-2 rounded-lg ${isOffline ? 'text-sf-accent-2' : 'text-slate-400 hover:text-slate-900 dark:hover:text-white'} disabled:opacity-50`} title={isOffline ? t('Disponible hors-ligne') : t('Garder pour écouter sans connexion')} aria-label={isOffline ? t('Disponible hors-ligne') : t('Garder pour écouter sans connexion')}>
                            {busy === tr.id ? <Loader2 className="w-4 h-4 animate-spin" /> : isOffline ? <CheckCircle2 className="w-4 h-4" /> : <DownloadCloud className="w-4 h-4" />}
                          </button>
                          <button onClick={() => save(file, `${item.creator ? item.creator + ' - ' : ''}${tr.title}`)} disabled={!!busy} className="p-2 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white disabled:opacity-50" title={t('Enregistrer le fichier sur l’ordinateur')} aria-label={t('Enregistrer le fichier sur l’ordinateur')}>
                            {busy === file.name ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}

              {/* Vidéo */}
              {details.video && video && (
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={() => { onPlayVideo?.(video); onClose(); }} disabled={!onPlayVideo} className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-sm font-bold flex items-center gap-2 disabled:opacity-40"><Play className="w-4 h-4 fill-current" /> {t('Regarder')}</button>
                  <button onClick={() => save(details.video!, item.title)} disabled={!!busy} className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-800 dark:text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-50">
                    {busy === details.video.name ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} {t('Enregistrer le fichier')}{details.video.size ? ` (${mb(details.video.size)})` : ''}
                  </button>
                </div>
              )}

              {!details.restricted && tracks.length === 0 && !details.video && (
                <p className="text-sm text-slate-500 bg-slate-100 dark:bg-white/5 rounded-xl p-3">{t("Aucun fichier lisible dans l'application pour cet élément. Tu peux l'ouvrir sur archive.org.")}</p>
              )}

              {progress && (
                <div aria-live="polite">
                  <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden"><div className="h-full bg-amber-400" style={{ width: progress.total ? `${Math.min(100, (progress.done / progress.total) * 100)}%` : '30%' }} /></div>
                  <p className="text-[11px] text-slate-400 mt-1">{mb(progress.done)}{progress.total ? ` / ${mb(progress.total)}` : ''}</p>
                </div>
              )}
              {note && <p className="text-xs text-slate-600 dark:text-slate-300" role="status">{note}</p>}

              <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-semibold text-sf-accent hover:underline">
                <ExternalLink className="w-3.5 h-3.5" /> {t("Voir la page d'origine sur archive.org")}
              </a>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
