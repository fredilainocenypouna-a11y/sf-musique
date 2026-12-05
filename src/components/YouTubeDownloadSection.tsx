import React, { useCallback, useEffect, useState } from 'react';
import { Youtube, DownloadCloud, Loader2, CheckCircle2, CircleAlert, Trash2, Film, Lock, XCircle } from 'lucide-react';
import { t as tr } from '../i18n';
import { usePlayer } from '../context/PlayerContext';

interface YouTubeItem {
  id: string;
  url: string;
  title: string;
  filename?: string | null;
  path?: string | null;
  status: 'queued' | 'downloading' | 'merging' | 'completed' | 'cancelled' | 'error';
  received: number;
  total: number;
  error?: string | null;
  createdAt: number;
  quality?: string;
}

const api = () => (window as any).sf?.ytdl;
const bytes = (n: number) => {
  if (!n) return '—';
  const units = ['o', 'Ko', 'Mo', 'Go'];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(i ? 1 : 0)} ${units[i]}`;
};

/**
 * Téléchargement de vidéos YouTube dans l'espace privé de l'application.
 * Les fichiers ne vont jamais dans le dossier Téléchargements : ils restent dans
 * les données de SF Musique et rejoignent la vidéothèque (onglet Vidéos).
 */
export const YouTubeDownloadSection: React.FC = () => {
  const { setActiveView } = usePlayer();
  const native = !!api();
  const [items, setItems] = useState<YouTubeItem[]>([]);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Vidéo déjà présente : message explicite + accès direct à l'existant.
  const [notice, setNotice] = useState<{ id: string; name: string } | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [storage, setStorage] = useState<{ bytes: number; count: number } | null>(null);

  const refresh = useCallback(async () => {
    const bridge = api();
    if (!bridge) return;
    try {
      setItems(await bridge.list());
      setStorage(await bridge.storage());
    } catch {
      /* liste indisponible : on garde l'affichage courant */
    }
  }, []);

  useEffect(() => {
    void refresh();
    const handler = (e: Event) => {
      const item = (e as CustomEvent).detail as YouTubeItem;
      setItems((old) => {
        const i = old.findIndex((x) => x.id === item.id);
        if (i < 0) return [item, ...old];
        const copy = [...old];
        copy[i] = item;
        return copy;
      });
    };
    window.addEventListener('sf_ytdl_update', handler);
    const timer = window.setInterval(() => void refresh(), 4000);
    return () => {
      window.removeEventListener('sf_ytdl_update', handler);
      window.clearInterval(timer);
    };
  }, [refresh]);

  const start = async () => {
    const link = url.trim();
    if (!/^https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\//i.test(link)) {
      setError(tr('Saisis un lien YouTube valide.'));
      return;
    }
    setBusy(true);
    setError('');
    setNotice(null);
    setHighlight(null);
    try {
      const res = await api().start(link);
      setUrl('');
      await refresh();
      if (res?.duplicate) {
        const name = res.item?.filename || res.item?.title || link;
        setNotice({ id: res.id, name });
        setHighlight(res.id);
      }
    } catch (e: any) {
      setError(String(e?.message || tr('Impossible de démarrer le téléchargement.')));
    } finally {
      setBusy(false);
    }
  };

  const activeCount = items.filter((x) => ['queued', 'downloading', 'merging'].includes(x.status)).length;

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-sf-border bg-white dark:bg-sf-surface p-4 md:p-5 space-y-3">
      <div className="flex items-center gap-2 font-bold">
        <Youtube className="w-4 h-4 text-rose-500" />
        {tr('Vidéos YouTube dans l’application')}
        {storage && storage.count > 0 && (
          <span className="ml-auto text-xs font-normal text-slate-500">
            {storage.count} {tr('vidéo(s)')} · {bytes(storage.bytes)}
          </span>
        )}
      </div>

      {!native ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {tr('Le téléchargement YouTube n’est disponible que dans l’application Windows.')}
        </p>
      ) : (
        <>
          <p className="text-xs text-slate-500 dark:text-slate-400 flex items-start gap-1.5">
            <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            {tr(
              'Le fichier est enregistré dans les données privées de SF Musique (jamais dans le dossier Téléchargements) et apparaît dans l’onglet Vidéos, lisible hors connexion.'
            )}
          </p>
          <input
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setError('');
              setNotice(null);
              setHighlight(null);
            }}
            placeholder="https://www.youtube.com/watch?v=…"
            aria-label={tr('Lien de la vidéo YouTube')}
            className="w-full rounded-xl px-4 py-3 bg-slate-50 dark:bg-sf-sunken border border-slate-200 dark:border-sf-border outline-none focus:ring-2 focus:ring-sf-accent/40 text-sm"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => void start()}
              disabled={busy || !url.trim()}
              className="px-5 py-3 rounded-xl sf-grad text-white font-bold text-sm disabled:opacity-50 flex items-center gap-2"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <DownloadCloud className="w-4 h-4" />}
              {tr('Télécharger dans l’application')}
            </button>
            {activeCount > 0 && (
              <span className="text-xs font-semibold text-sf-accent">
                {activeCount} {tr('en cours')}
              </span>
            )}
          </div>
          {error && (
            <p role="alert" className="text-sm text-rose-500">
              {error}
            </p>
          )}
          {notice && (
            <div
              role="status"
              className="rounded-xl border border-emerald-300/70 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 p-3 flex flex-wrap items-center gap-3"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">
                  {tr('Cette vidéo est déjà dans l’application : rien n’a été retéléchargé.')}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 truncate" title={notice.name}>
                  {notice.name}
                </p>
              </div>
              <button
                onClick={() => setActiveView('videos')}
                className="px-3 py-2 rounded-lg sf-grad text-white text-xs font-bold whitespace-nowrap"
              >
                {tr('Lire la vidéo')}
              </button>
            </div>
          )}
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {tr(
              'Télécharge uniquement des vidéos que tu as le droit de conserver (tes propres publications, contenus libres ou dont tu détiens les droits).'
            )}
          </p>
        </>
      )}

      {items.length > 0 && (
        <div className="space-y-2 pt-1">
          {items.map((item) => {
            const total = item.total || 0;
            const pct = total ? Math.min(100, Math.round((item.received / total) * 100)) : 0;
            const running = ['queued', 'downloading', 'merging'].includes(item.status);
            return (
              <article
                key={item.id}
                className={`rounded-xl border p-3 flex gap-3 items-start ${
                  highlight === item.id
                    ? 'border-emerald-400 ring-2 ring-emerald-400/40'
                    : 'border-slate-200 dark:border-sf-border'
                }`}
              >
                <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-sf-sunken flex items-center justify-center shrink-0">
                  <Film className="w-4 h-4 text-rose-500" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-sm truncate flex-1">{item.filename || item.title}</p>
                    {item.status === 'completed' && (
                      <span className="text-xs text-emerald-600 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {tr('Dans l’application')}
                      </span>
                    )}
                    {item.status === 'error' && (
                      <span className="text-xs text-rose-500 flex items-center gap-1">
                        <CircleAlert className="w-3.5 h-3.5" />
                        {tr('Erreur')}
                      </span>
                    )}
                    {item.status === 'cancelled' && <span className="text-xs text-slate-500">{tr('Annulé')}</span>}
                    {running && (
                      <span className="text-xs text-sf-accent flex items-center gap-1">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        {item.status === 'merging' ? tr('Assemblage audio et vidéo…') : tr('En cours')}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 truncate mt-0.5">{item.url}</p>
                  {running && (
                    <div className="mt-2">
                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-sf-sunken overflow-hidden">
                        <div className="h-full sf-grad rounded-full transition-all" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        {bytes(item.received)} / {bytes(total)} {total ? `· ${pct}%` : ''}
                      </p>
                    </div>
                  )}
                  {item.error && <p className="text-xs text-rose-500 mt-1 break-words">{item.error}</p>}
                </div>
                <div className="flex flex-col gap-1 shrink-0">
                  {running ? (
                    <button
                      onClick={async () => {
                        await api()?.cancel(item.id);
                        await refresh();
                      }}
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-500"
                      title={tr('Annuler')}
                    >
                      <XCircle className="w-4 h-4" />
                    </button>
                  ) : (
                    <>
                      {item.status === 'completed' && (
                        <button
                          onClick={() => setActiveView('videos')}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-sf-sunken text-xs font-semibold whitespace-nowrap"
                        >
                          {tr('Ouvrir dans Vidéos')}
                        </button>
                      )}
                      <button
                        onClick={async () => {
                          await api()?.remove(item.id);
                          await refresh();
                        }}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-500 self-end"
                        title={tr('Supprimer la vidéo téléchargée')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
