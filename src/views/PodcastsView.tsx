import { t as tr, locale } from '../i18n';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, Search, Loader2, WifiOff, ArrowLeft, Play, Download, Check, Trash2, CheckCheck, BellPlus, BellOff, RefreshCw } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { MediaImage } from '../components/MediaImage';
import { NotifyState, checkNow, lastChecked, notifyState, setNotifications } from '../services/podcastWatcher';
import {
  PodcastInfo, Episode, Subscription, DownloadEntry,
  searchPodcasts, loadFeed, getSubscriptions, subscribe, unsubscribe, markSeen, refreshSubscriptions,
  allProgress, markPlayed, getDownloads, downloadEpisode, deleteDownload, cancelDownload, syncDownloads,
  canDownload, episodeToTrack, formatSize,
} from '../services/podcasts';

const IDEAS = ['actualité', 'histoire', 'football', 'gospel', 'business', 'technologie', 'santé', 'science'];

const fmtDur = (s: number) => {
  if (!s) return '';
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
};
const fmtDate = (t: number) =>
  t ? new Date(t).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '';

/** Veille des nouveaux épisodes : état, vérification manuelle, notifications Windows. */
const WatchPanel: React.FC<{ hasSubs: boolean; onNews: (n: Record<string, number>) => void }> = ({ hasSubs, onNews }) => {
  const [state, setState] = useState<NotifyState>(() => notifyState());
  const [checked, setChecked] = useState(() => lastChecked());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const h = () => setChecked(lastChecked());
    window.addEventListener('sf_podcast_news', h);
    return () => window.removeEventListener('sf_podcast_news', h);
  }, []);
  if (!hasSubs) return null;
  const ago = checked ? Math.max(0, Math.round((Date.now() - checked) / 60000)) : null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 rounded-2xl bg-slate-100 dark:bg-sf-surface border border-transparent dark:border-sf-border text-xs text-slate-600 dark:text-slate-300">
      <span className="flex-1 min-w-[14rem]">
        {ago === null ? tr("Les nouveaux épisodes sont vérifiés toutes les 30 minutes quand l'application est ouverte.") : tr("Dernière vérification il y a {n} min. Ensuite toutes les 30 minutes quand l'application est ouverte.", { n: ago })}
      </span>
      <button
        onClick={async () => {
          setBusy(true);
          try {
            const n = await checkNow();
            onNews(Object.fromEntries(n.items.map((i) => [i.id, i.count])));
          } finally {
            setBusy(false);
            setChecked(lastChecked());
          }
        }}
        disabled={busy}
        className="px-3 py-1.5 rounded-lg bg-white dark:bg-sf-sunken font-semibold text-slate-700 dark:text-sf-text flex items-center gap-1.5 disabled:opacity-60"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} /> {tr("Vérifier maintenant")}
      </button>
      {state !== 'unsupported' && (
        <button
          role="switch"
          aria-checked={state === 'on'}
          onClick={async () => setState(await setNotifications(state !== 'on'))}
          className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 ${state === 'on' ? 'bg-sf-accent text-white' : 'bg-white dark:bg-sf-sunken text-slate-700 dark:text-sf-text'}`}
        >
          {state === 'on' ? <BellPlus className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />} {tr("Me prévenir par une notification")}
        </button>
      )}
      {state === 'denied' && <span className="basis-full text-amber-600 dark:text-amber-400">{tr("Les notifications sont bloquées : autorise-les dans les réglages de Windows pour cette application.")}</span>}
    </div>
  );
};

export const PodcastsView: React.FC = () => {
  const { playTrack, currentTrack, isPlaying, setLastError } = usePlayer();
  const [tab, setTab] = useState<'subs' | 'search' | 'downloads'>('subs');
  const [subs, setSubs] = useState<Subscription[]>(getSubscriptions());
  const [news, setNews] = useState<Record<string, number>>({});
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PodcastInfo[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<PodcastInfo | null>(null);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [offlineCopy, setOfflineCopy] = useState(false);
  const [newGuids, setNewGuids] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState(allProgress());
  const [downloads, setDownloads] = useState<Record<string, DownloadEntry>>(getDownloads());
  const [busy, setBusy] = useState<Record<string, number>>({}); // id épisode -> pourcentage (0 = en attente)
  const reqId = useRef(0);

  const refreshLocal = useCallback(() => {
    setProgress(allProgress());
    setDownloads(getDownloads());
  }, []);

  // Actualisation des abonnements à l'ouverture
  useEffect(() => {
    void syncDownloads().then(refreshLocal);
    if (getSubscriptions().length && navigator.onLine) void refreshSubscriptions().then(setNews);
    const h = () => refreshLocal();
    window.addEventListener('sf_podcast_downloads', h);
    const t = window.setInterval(() => setProgress(allProgress()), 4000);
    const off = (window as any).sf?.pod?.onProgress?.((d: { id: string; received: number; total: number }) => {
      setBusy((b) => (d.id in b ? { ...b, [d.id]: d.total ? Math.min(99, Math.round((d.received / d.total) * 100)) : 1 } : b));
    });
    return () => {
      window.removeEventListener('sf_podcast_downloads', h);
      clearInterval(t);
      off?.();
    };
  }, [refreshLocal]);

  const runSearch = async (term: string) => {
    const t = term.trim();
    if (!t) return;
    const id = ++reqId.current;
    setTab('search');
    setLoading(true);
    setError(null);
    try {
      const list = await searchPodcasts(t);
      if (id === reqId.current) setResults(list);
    } catch {
      if (id === reqId.current) {
        setResults([]);
        setError(tr("Impossible de chercher des podcasts. Vérifie ta connexion Internet (ou l'adresse RSS si tu en as collé une)."));
      }
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  };

  const openPodcast = async (p: PodcastInfo, force = false) => {
    setOpen(p);
    setNewGuids(new Set());
    setEpisodes([]);
    setFeedError(null);
    setOfflineCopy(false);
    setFeedLoading(true);
    try {
      const r = await loadFeed(p, { force });
      setOpen(r.podcast);
      setEpisodes(r.episodes);
      setOfflineCopy(!!r.fromCache);
      const sub = getSubscriptions().find((s) => s.id === p.id);
      if (sub) {
        const seen = new Set(sub.seen);
        setNewGuids(new Set(r.episodes.filter((e) => !seen.has(e.guid)).map((e) => e.id)));
        setSubs(markSeen(p.id, r.episodes));
        setNews((n) => ({ ...n, [p.id]: 0 }));
      }
    } catch {
      setFeedError(tr("Impossible de charger les épisodes. Vérifie ta connexion Internet."));
    } finally {
      setFeedLoading(false);
    }
  };

  const toggleSub = () => {
    if (!open) return;
    if (subs.some((s) => s.id === open.id)) setSubs(unsubscribe(open.id));
    else setSubs(subscribe(open, episodes));
  };

  const play = (e: Episode, list: Episode[], p: PodcastInfo) => {
    const queue = list.map((x) => episodeToTrack(p, x));
    const idx = list.findIndex((x) => x.id === e.id);
    void playTrack(queue[idx], queue, idx);
  };

  const download = async (p: PodcastInfo, e: Episode) => {
    setBusy((b) => ({ ...b, [e.id]: 0 }));
    try {
      await downloadEpisode(p, e);
      refreshLocal();
    } catch (err) {
      const m = err instanceof Error ? err.message : '';
      if (m !== 'Annulé') setLastError(m && !/HTTP|fetch|Error invoking/i.test(m) ? m : tr("Le téléchargement de l'épisode a échoué."));
    } finally {
      setBusy((b) => {
        const n = { ...b };
        delete n[e.id];
        return n;
      });
    }
  };

  const EpisodeRow: React.FC<{ ep: Episode; list: Episode[]; p: PodcastInfo; onPlay?: () => void }> = ({ ep, list, p, onPlay }) => {
    const pr = progress[ep.id];
    const dl = downloads[ep.id];
    const active = currentTrack?.id === ep.id;
    const isNew = newGuids.has(ep.id);
    const pct = pr && !pr.done && pr.dur ? Math.min(100, Math.round((pr.pos / pr.dur) * 100)) : 0;
    const downloading = ep.id in busy;
    return (
      <div className={`rounded-xl border p-3 bg-white dark:bg-sf-surface transition-colors ${active ? 'border-sf-accent-2' : 'border-slate-200/80 dark:border-sf-border'}`}>
        <div className="flex items-start gap-3">
          <button
            onClick={() => (onPlay ? onPlay() : play(ep, list, p))}
            className="w-10 h-10 shrink-0 rounded-full bg-sf-accent hover:bg-sf-accent-deep text-white flex items-center justify-center cursor-pointer"
            aria-label={tr("Écouter {title}", { title: ep.title })}
          >
            <Play className="w-4 h-4 fill-current ml-0.5" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className={`text-sm font-semibold line-clamp-2 ${pr?.done ? 'text-slate-400' : 'text-slate-900 dark:text-sf-text'}`}>{ep.title}</span>
              {active && isPlaying && <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md border border-sf-accent/40 text-sf-accent-2 shrink-0">{tr("En lecture")}</span>}
              {isNew && <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-sf-accent text-white shrink-0">{tr("Nouveau")}</span>}
            </div>
            <div className="text-xs text-slate-400 mt-0.5 flex flex-wrap gap-x-2">
              {ep.date > 0 && <span>{fmtDate(ep.date)}</span>}
              {ep.duration > 0 && <span>{fmtDur(ep.duration)}</span>}
              {pr?.done && <span className="text-emerald-500">{tr("Écouté")}</span>}
              {pct > 0 && <span className="text-sf-accent-2">{pct}% écouté</span>}
              {dl && <span className="text-emerald-500">{tr("Téléchargé ·")} {formatSize(dl.size)}</span>}
            </div>
            {ep.description && <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 line-clamp-2">{ep.description}</p>}
            {pct > 0 && (
              <div className="mt-2 h-1 rounded-full bg-slate-200 dark:bg-sf-border overflow-hidden">
                <div className="h-full bg-sf-accent-2" style={{ width: `${pct}%` }} />
              </div>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {downloading ? (
              <button
                onClick={() => void cancelDownload(ep.id)}
                className="px-2 py-1.5 rounded-lg text-xs text-slate-400 hover:text-rose-500 flex items-center gap-1 cursor-pointer"
                title={tr("Annuler le téléchargement")}
                aria-label={tr("Annuler le téléchargement")}
              >
                <Loader2 className="w-4 h-4 animate-spin" />
                {busy[ep.id] > 0 ? `${busy[ep.id]}%` : ''}
              </button>
            ) : dl ? (
              <button
                onClick={() => deleteDownload(ep.id).then(refreshLocal)}
                className="p-2 rounded-lg text-emerald-500 hover:text-rose-500 cursor-pointer"
                title={tr("Supprimer le téléchargement")}
                aria-label={tr("Supprimer le téléchargement")}
              >
                <Check className="w-4 h-4" />
              </button>
            ) : (
              canDownload() && (
                <button
                  onClick={() => void download(p, ep)}
                  className="p-2 rounded-lg text-slate-400 hover:text-sf-accent dark:hover:text-sf-accent-2 cursor-pointer"
                  title={tr("Télécharger pour l'écoute hors-ligne")}
                  aria-label={tr("Télécharger l'épisode")}
                >
                  <Download className="w-4 h-4" />
                </button>
              )
            )}
            <button
              onClick={() => {
                markPlayed(ep.id, !pr?.done);
                setProgress(allProgress());
              }}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-sf-text cursor-pointer"
              title={pr?.done ? tr("Marquer comme non écouté") : tr("Marquer comme écouté")}
              aria-label={pr?.done ? tr("Marquer comme non écouté") : tr("Marquer comme écouté")}
            >
              <CheckCheck className={`w-4 h-4 ${pr?.done ? 'text-emerald-500' : ''}`} />
            </button>
          </div>
        </div>
      </div>
    );
  };

  const Card: React.FC<{ p: PodcastInfo; badge?: number }> = ({ p, badge }) => (
    <button
      onClick={() => void openPodcast(p)}
      className="group text-left rounded-xl border border-slate-200/80 dark:border-sf-border bg-white dark:bg-sf-surface hover:border-sf-accent/40 p-3 flex items-center gap-3 cursor-pointer transition-colors relative"
    >
      <MediaImage src={p.image} alt={p.title} iconSize="sm" className="w-14 h-14 rounded-lg object-cover shrink-0 bg-white" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold truncate text-slate-900 dark:text-sf-text group-hover:text-sf-accent dark:group-hover:text-sf-accent-2">{p.title}</span>
        <span className="block text-xs text-slate-400 truncate">{p.author}</span>
      </span>
      {!!badge && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sf-accent text-white shrink-0">{badge} {tr("nouv.")}</span>}
    </button>
  );

  /* ---------- Détail d'un podcast ---------- */
  if (open) {
    const subscribed = subs.some((s) => s.id === open.id);
    return (
      <div className="max-w-4xl mx-auto px-6 py-8 space-y-5 select-none pb-28">
        <button onClick={() => setOpen(null)} className="text-sm text-slate-400 hover:text-sf-accent-2 flex items-center gap-1.5 cursor-pointer">
          <ArrowLeft className="w-4 h-4" /> Retour
        </button>
        <div className="flex gap-4 items-start">
          <MediaImage src={open.image} alt={open.title} iconSize="md" className="w-28 h-28 rounded-xl object-cover shrink-0 bg-white" />
          <div className="min-w-0 flex-1 space-y-2">
            <h1 className="text-xl font-bold text-slate-900 dark:text-sf-text">{open.title}</h1>
            <p className="text-sm text-slate-400">{open.author}</p>
            {open.description && <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-3">{open.description}</p>}
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                onClick={toggleSub}
                disabled={feedLoading || (!subscribed && episodes.length === 0)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  subscribed ? 'bg-slate-200 dark:bg-sf-border text-slate-700 dark:text-slate-200' : 'bg-sf-accent text-white'
                }`}
              >
                {subscribed ? <BellOff className="w-3.5 h-3.5" /> : <BellPlus className="w-3.5 h-3.5" />}
                {subscribed ? tr("Abonné") : tr("S'abonner")}
              </button>
              <button
                onClick={() => void openPodcast(open, true)}
                className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-sf-accent-2 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Actualiser
              </button>
            </div>
          </div>
        </div>
        {offlineCopy && <p className="text-xs text-amber-500">{tr("Pas de connexion : liste des épisodes enregistrée lors de ta dernière visite.")}</p>}
        {feedLoading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin" /> Chargement des épisodes…
          </div>
        ) : feedError ? (
          <div className="py-12 text-center space-y-3">
            <WifiOff className="w-8 h-8 mx-auto text-slate-400" />
            <p className="text-sm text-slate-500">{feedError}</p>
            <button onClick={() => void openPodcast(open, true)} className="px-4 py-2 bg-sf-accent text-white text-xs font-semibold rounded-xl cursor-pointer">
              {tr("Réessayer")}
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <span className="text-xs font-semibold text-sf-accent dark:text-sf-accent-2 uppercase tracking-wider block">
              {episodes.length} épisode{episodes.length > 1 ? 's' : ''}
            </span>
            {episodes.map((ep) => (
              <EpisodeRow key={ep.id} ep={ep} list={episodes} p={open} />
            ))}
          </div>
        )}
      </div>
    );
  }

  /* ---------- Accueil des podcasts ---------- */
  const dlList = Object.values(downloads).sort((a, b) => b.at - a.at);
  const tabBtn = (id: typeof tab, label: string, count?: number) => (
    <button
      key={id}
      onClick={() => setTab(id)}
      className={`px-4 py-2 rounded-xl text-sm font-medium border transition-colors cursor-pointer ${
        tab === id ? 'bg-sf-accent border-sf-accent text-white' : 'bg-white dark:bg-sf-surface border-slate-200 dark:border-sf-border text-slate-600 dark:text-slate-300 hover:border-sf-accent/50'
      }`}
    >
      {label}
      {count ? ` (${count})` : ''}
    </button>
  );

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-6 select-none pb-28">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-sf-text flex items-center gap-2">
          <Mic className="w-6 h-6 text-sf-accent-2" />
          {tr("Podcasts")}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          {tr("Cherche un podcast, abonne-toi, télécharge des épisodes pour les écouter sans connexion. Le titre reprend là où tu t'étais arrêté.")}
        </p>
      </div>

      <WatchPanel hasSubs={subs.length > 0} onNews={setNews} />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch(query);
        }}
        className="flex gap-3"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr("Nom d'un podcast, ou adresse RSS (https://…)")}
            aria-label={tr("Rechercher un podcast")}
            className="w-full pl-9 pr-3 py-2.5 bg-white dark:bg-sf-surface border border-slate-200 dark:border-sf-border rounded-xl text-sm text-slate-900 dark:text-sf-text focus:outline-none focus:border-sf-accent"
          />
        </div>
        <button type="submit" className="px-5 py-2.5 bg-sf-accent text-white text-sm font-semibold rounded-xl cursor-pointer">
          {tr("Rechercher")}
        </button>
      </form>

      <div className="flex flex-wrap gap-2">
        {tabBtn('subs', 'Mes abonnements', subs.length)}
        {tabBtn('downloads', 'Téléchargés', dlList.length)}
        {results !== null && tabBtn('search', 'Résultats')}
      </div>

      {tab === 'subs' && (
        subs.length === 0 ? (
          <div className="py-10 text-center space-y-4">
            <p className="text-sm text-slate-400">{tr("Tu n'es abonné à aucun podcast. Cherche-en un ou essaie une idée :")}</p>
            <div className="flex flex-wrap justify-center gap-2">
              {IDEAS.map((t) => (
                <button
                  key={t}
                  onClick={() => {
                    setQuery(t);
                    void runSearch(t);
                  }}
                  className="px-3 py-1 rounded-full text-xs font-medium border bg-white dark:bg-sf-surface border-slate-200 dark:border-sf-border text-slate-600 dark:text-slate-300 hover:border-sf-accent/50 cursor-pointer"
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {subs.map((s) => (
              <Card key={s.id} p={s} badge={news[s.id]} />
            ))}
          </div>
        )
      )}

      {tab === 'search' && (
        loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin" /> Recherche des podcasts…
          </div>
        ) : error ? (
          <div className="py-12 text-center space-y-3">
            <WifiOff className="w-8 h-8 mx-auto text-slate-400" />
            <p className="text-sm text-slate-500">{error}</p>
          </div>
        ) : results && results.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">{tr("Aucun podcast trouvé. Essaie un autre mot.")}</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(results || []).map((p) => (
              <Card key={p.id} p={p} />
            ))}
          </div>
        )
      )}

      {tab === 'downloads' && (
        dlList.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            {canDownload()
              ? tr("Aucun épisode téléchargé. Ouvre un podcast et clique sur la flèche pour l'écouter sans connexion.")
              : tr("Le téléchargement n'est disponible que dans l'application Windows.")}
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="text-xs text-slate-400">
              {dlList.length} épisode{dlList.length > 1 ? 's' : ''} · {formatSize(dlList.reduce((n, d) => n + d.size, 0))}
            </div>
            {dlList.map((d, i) => (
              <div key={d.episode.id} className="relative">
                <EpisodeRow
                  ep={d.episode}
                  list={[]}
                  p={d.podcast}
                  onPlay={() => {
                    const q = dlList.map((x) => episodeToTrack(x.podcast, x.episode));
                    void playTrack(q[i], q, i);
                  }}
                />
              </div>
            ))}
            <p className="text-xs text-slate-400 flex items-center gap-1.5 pt-1">
              <Trash2 className="w-3 h-3" /> Clique sur la coche verte d'un épisode pour le supprimer et libérer de la place.
            </p>
          </div>
        )
      )}
    </div>
  );
};
