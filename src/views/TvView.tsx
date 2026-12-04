import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, Volume2, VolumeX, Maximize, PictureInPicture2, Star, Search, Loader2, Plus, Trash2, Tv, ChevronLeft, ChevronRight, FileUp, ExternalLink, X } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { MediaImage } from '../components/MediaImage';
import {
  TV_COUNTRIES,
  TV_CATEGORIES,
  TvChannel,
  TvList,
  addList,
  channelNotes,
  cleanName,
  directoryUrl,
  getFavorites,
  getLast,
  getDead,
  markDead,
  clearDead,
  getStable,
  setStable as saveStable,
  getLists,
  isHls,
  loadPlaylist,
  parseM3U,
  removeList,
  setLast,
  toggleFavorite,
} from '../services/tv';
import {
  YT_LIVE_CATALOG,
  YT_LANGS,
  YT_CATS,
  YtLiveChannel,
  CustomYtLive,
  NEEDS_KEY,
  addCustom,
  describeTarget,
  embedSrc,
  getCustom,
  parseYoutubeInput,
  removeCustom,
  resolveHandle,
  watchUrl,
} from '../services/ytLive';
import { SPORT_CHANNELS } from '../services/tvSports';
import { appendDigit } from '../services/shortcuts';
import { hasYoutubeKey } from '../services/youtubeKeys';
import { t, t as tr } from '../i18n';

type Source = { kind: 'favs' } | { kind: 'sports' } | { kind: 'countries' | 'categories'; id: string } | { kind: 'list'; id: string };
const PAGE = 120;
const field =
  'px-3 py-2 bg-white dark:bg-sf-bg border border-slate-200 dark:border-sf-border rounded-xl text-sm text-slate-800 dark:text-sf-text focus:outline-none focus:border-sf-accent select-text';

export const TvView: React.FC = () => {
  const { isPlaying: musicPlaying, togglePlay, settings, setActiveView } = usePlayer();
  const ytKey = settings.youtubeApiKey?.trim();
  const videoRef = useRef<HTMLVideoElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const hlsRef = useRef<any>(null);
  const attemptRef = useRef(0);

  const [current, setCurrent] = useState<TvChannel | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'playing' | 'paused' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);

  const [favs, setFavs] = useState<TvChannel[]>(() => getFavorites());
  const [dead, setDead] = useState<Set<string>>(() => getDead());
  const [showDead, setShowDead] = useState(false);
  const [levels, setLevels] = useState<number[]>([]);
  const [level, setLevel] = useState(-1);
  const [stable, setStable] = useState(() => getStable());
  const stableRef = useRef(stable);
  stableRef.current = stable;
  const [numBuf, setNumBuf] = useState('');
  const digitRef = useRef({ buf: '', at: 0 });
  const [lists, setLists] = useState<TvList[]>(() => getLists());
  const [source, setSource] = useState<Source>(() => (getFavorites().length ? { kind: 'favs' } : { kind: 'countries', id: 'fr' }));
  const [channels, setChannels] = useState<TvChannel[]>([]);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState('');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [addError, setAddError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  // ---------- Directs YouTube ----------
  const [mode, setMode] = useState<'ip' | 'youtube'>('ip');
  const [ytNow, setYtNow] = useState<{ name: string; src: string; watch: string } | null>(null);
  const [ytLang, setYtLang] = useState<string>('all');
  const [ytCat, setYtCat] = useState<string>('all');
  const [ytQuery, setYtQuery] = useState('');
  const [ytBusy, setYtBusy] = useState<string | null>(null);
  const [ytMsg, setYtMsg] = useState('');
  const [custom, setCustom] = useState<CustomYtLive[]>(() => getCustom());
  const [ytLink, setYtLink] = useState('');
  const [ytAdding, setYtAdding] = useState(false);

  // ---------- Lecture ----------
  const destroyHls = () => {
    try {
      hlsRef.current?.destroy();
    } catch {
      // ignore
    }
    hlsRef.current = null;
  };

  const fail = (msg: string) => {
    setStatus('error');
    setErrorMsg(msg);
  };

  const play = useCallback(
    async (ch: TvChannel) => {
      const v = videoRef.current;
      if (!v) return;
      if (musicPlaying) togglePlay(); // pas de musique par-dessus la télé
      setYtNow(null);
      destroyHls();
      attemptRef.current = 0;
      setCurrent(ch);
      setLast(ch);
      setStatus('loading');
      setErrorMsg('');
      setLevels([]);
      setLevel(-1);
      v.removeAttribute('src');
      v.load();

      const startNative = () => {
        v.src = ch.url;
        v.play().catch(() => {});
      };

      if (!isHls(ch.url)) {
        startNative();
        return;
      }
      try {
        const mod: any = await import('hls.js');
        const Hls = mod.default || mod;
        if (Hls.isSupported()) {
          const hls = new Hls({ lowLatencyMode: true, maxBufferLength: stableRef.current ? 60 : 20, maxMaxBufferLength: stableRef.current ? 120 : 600, manifestLoadingMaxRetry: 2, levelLoadingMaxRetry: 2, fragLoadingMaxRetry: 3 });
          hlsRef.current = hls;
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            setLevels((hls.levels || []).map((l: any) => l.height || 0));
            v.play().catch(() => {});
          });
          hls.on(Hls.Events.ERROR, (_e: any, data: any) => {
            if (!data?.fatal) return;
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR && attemptRef.current < 3) {
              attemptRef.current++;
              setStatus('loading');
              window.setTimeout(() => hlsRef.current === hls && hls.startLoad(), 1200 * attemptRef.current);
            } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && attemptRef.current < 3) {
              attemptRef.current++;
              hls.recoverMediaError();
            } else {
              destroyHls();
              fail(tr("Cette chaîne ne répond pas. Elle est peut-être hors service, ou bloquée dans ton pays. Essaie une autre chaîne."));
            }
          });
          hls.loadSource(ch.url);
          hls.attachMedia(v);
        } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
          startNative();
        } else {
          fail(tr("Ce format de chaîne n'est pas pris en charge sur cet appareil."));
        }
      } catch {
        fail(tr("Le lecteur de chaînes n'a pas pu démarrer. Relance l'application après avoir exécuté « npm install »."));
      }
    },
    [musicPlaying, togglePlay]
  );

  // État réel de la vidéo
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const on = (name: string, fn: () => void) => v.addEventListener(name, fn);
    const offs: [string, () => void][] = [
      ['playing', () => setStatus('playing')],
      ['pause', () => setStatus((s) => (s === 'playing' ? 'paused' : s))],
      ['waiting', () => setStatus((s) => (s === 'playing' ? 'loading' : s))],
      ['volumechange', () => { setMuted(v.muted); setVolume(v.volume); }],
      ['error', () => { if (v.getAttribute('src')) fail(tr("Cette chaîne ne peut pas être lue.")); }],
    ];
    offs.forEach(([n, f]) => on(n, f));
    return () => offs.forEach(([n, f]) => v.removeEventListener(n, f));
  }, []);

  // Si une musique démarre, la télé (et le direct YouTube) s'arrêtent
  useEffect(() => {
    if (musicPlaying) {
      videoRef.current?.pause();
      setYtNow(null);
    }
  }, [musicPlaying]);

  // Quitter l'onglet arrête la chaîne ; on la reprend à l'ouverture suivante, sans la lancer
  useEffect(() => {
    const last = getLast();
    if (last) setCurrent(last);
    return () => {
      destroyHls();
      const v = videoRef.current;
      if (v) {
        v.pause();
        v.removeAttribute('src');
      }
    };
  }, []);

  // ---------- Listes ----------
  useEffect(() => {
    if (source.kind === 'favs') {
      setChannels(favs);
      setListError('');
      return;
    }
    // Liste vérifiée : aucun chargement réseau, aucun flux piraté.
    if (source.kind === 'sports') {
      setChannels(SPORT_CHANNELS);
      setListError('');
      setLoading(false);
      return;
    }
    let url: string | null = null;
    if (source.kind === 'list') url = lists.find((l) => l.id === source.id)?.url || null;
    else url = directoryUrl(source.kind, source.id);
    if (!url) {
      setChannels([]);
      return;
    }
    const ctl = new AbortController();
    setLoading(true);
    setListError('');
    setChannels([]);
    loadPlaylist(url, ctl.signal)
      .then((c) => setChannels(c))
      .catch((e) => {
        if (e?.name !== 'AbortError') setListError(e instanceof Error ? e.message : tr("Liste indisponible."));
      })
      .finally(() => !ctl.signal.aborted && setLoading(false));
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source.kind, (source as any).id, source.kind === 'favs' ? favs : null]);

  useEffect(() => setShown(PAGE), [source.kind, (source as any).id, query]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = showDead || source.kind === 'favs' ? channels : channels.filter((c) => !dead.has(c.id));
    return q ? base.filter((c) => c.name.toLowerCase().includes(q) || (c.group || '').toLowerCase().includes(q)) : base;
  }, [channels, query, dead, showDead, source.kind]);
  const hiddenCount = useMemo(() => (source.kind === 'favs' ? 0 : channels.filter((c) => dead.has(c.id)).length), [channels, dead, source.kind]);

  const isFav = (c: TvChannel) => favs.some((f) => f.id === c.id);
  const step = (dir: 1 | -1) => {
    if (!current || filtered.length === 0) return;
    const i = filtered.findIndex((c) => c.id === current.id);
    play(filtered[(i + dir + filtered.length) % filtered.length]);
  };

  const togglePause = () => {
    const v = videoRef.current;
    if (!v || !current) return;
    if (status === 'idle' || status === 'error' || !v.getAttribute('src') && !hlsRef.current) play(current);
    else if (v.paused) v.play().catch(() => {});
    else v.pause();
  };

  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else boxRef.current?.requestFullscreen().catch(() => {});
  };
  const pip = () => {
    const v: any = videoRef.current;
    if (!v) return;
    if ((document as any).pictureInPictureElement) (document as any).exitPictureInPicture().catch(() => {});
    else v.requestPictureInPicture?.().catch(() => {});
  };

  const hideCurrent = () => {
    if (!current) return;
    setDead(markDead(current.id));
    step(1);
  };

  const changeLevel = (idx: number) => {
    setLevel(idx);
    if (hlsRef.current) hlsRef.current.currentLevel = idx; // -1 = automatique
  };

  const toggleStable = () => {
    const next = !stable;
    setStable(next);
    saveStable(next);
    if (hlsRef.current?.config) {
      hlsRef.current.config.maxBufferLength = next ? 60 : 20;
      hlsRef.current.config.maxMaxBufferLength = next ? 120 : 600;
    }
  };

  // Clavier de la télévision (l'application laisse ces touches à cet écran)
  const latest = useRef({ step, togglePause, fullscreen, filtered, play });
  latest.current = { step, togglePause, fullscreen, filtered, play };
  useEffect(() => {
    let clear = 0;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const L = latest.current;
      const v = videoRef.current;
      if (e.key === ' ') { e.preventDefault(); L.togglePause(); }
      else if (e.key === 'f' || e.key === 'F') L.fullscreen();
      else if (e.key === 'PageUp') { e.preventDefault(); L.step(1); }
      else if (e.key === 'PageDown') { e.preventDefault(); L.step(-1); }
      else if ((e.key === 'm' || e.key === 'M') && v) v.muted = !v.muted;
      else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && v) {
        e.preventDefault();
        v.volume = Math.min(1, Math.max(0, v.volume + (e.key === 'ArrowUp' ? 0.05 : -0.05)));
        if (v.volume > 0) v.muted = false;
      } else if (/^[0-9]$/.test(e.key)) {
        const now = Date.now();
        digitRef.current.buf = appendDigit(digitRef.current.buf, e.key, digitRef.current.at, now);
        digitRef.current.at = now;
        setNumBuf(digitRef.current.buf);
        window.clearTimeout(clear);
        clear = window.setTimeout(() => {
          const n = Number(digitRef.current.buf);
          const target = latest.current.filtered[n - 1];
          if (target) latest.current.play(target);
          digitRef.current.buf = '';
          setNumBuf('');
        }, 1200);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(clear);
    };
  }, []);

  const stopIp = () => {
    destroyHls();
    const v = videoRef.current;
    if (v) {
      v.pause();
      v.removeAttribute('src');
      v.load();
    }
    setStatus('idle');
  };

  const openYt = (name: string, target: { kind: 'channel' | 'video'; id: string }) => {
    if (musicPlaying) togglePlay();
    stopIp();
    setYtNow({ name, src: embedSrc(target), watch: watchUrl(target) });
  };

  const playYtCatalog = async (ch: YtLiveChannel) => {
    if (ytBusy) return;
    setYtMsg('');
    if (!hasYoutubeKey(ytKey)) return setYtMsg(tr(NEEDS_KEY));
    setYtBusy(ch.id);
    try {
      const r = await resolveHandle(ch.handle, ytKey, ch.match);
      openYt(ch.name, { kind: 'channel', id: r.id });
    } catch (e) {
      setYtMsg(`${ch.name} : ${e instanceof Error ? e.message : tr("indisponible.")}`);
    } finally {
      setYtBusy(null);
    }
  };

  const addYtLink = async () => {
    const t = parseYoutubeInput(ytLink);
    if (!t) return setYtMsg(tr("Lien non reconnu. Colle l'adresse d'une chaîne, d'un @nom ou d'un direct YouTube."));
    setYtAdding(true);
    setYtMsg('');
    try {
      const d = await describeTarget(t, ytKey);
      setCustom(addCustom(d.name, d.target));
      setYtLink('');
      setYtCat('mine');
      setYtMsg(
        d.permanent
          ? tr("« {name} » ajoutée.", { name: d.name })
          : tr("« {name} » ajoutée. Ce lien est celui d'un direct précis : il cessera de marcher quand ce direct se terminera. Avec une clé YouTube dans les Paramètres, l'app retient la chaîne entière.", { name: d.name })
      );
    } catch (e) {
      setYtMsg(e instanceof Error ? e.message : tr("Impossible d'ajouter ce lien."));
    } finally {
      setYtAdding(false);
    }
  };

  const ytList = useMemo(() => {
    const q = ytQuery.trim().toLowerCase();
    return YT_LIVE_CATALOG.filter(
      (c) => (ytLang === 'all' || c.lang === ytLang || c.lang === 'any') && (ytCat === 'all' || c.cat === ytCat) && (!q || c.name.toLowerCase().includes(q))
    );
  }, [ytLang, ytCat, ytQuery]);
  const ytCustomShown = custom.filter((x) => (ytCat === 'all' || ytCat === 'mine') && (!ytQuery.trim() || x.name.toLowerCase().includes(ytQuery.trim().toLowerCase())));

  // ---------- Ajout d'une liste ----------
  const saveList = (name: string, url: string) => {
    try {
      const next = addList(name, url);
      setLists(next);
      setSource({ kind: 'list', id: next[next.length - 1].id });
      setShowAdd(false);
      setNewName('');
      setNewUrl('');
      setAddError('');
    } catch (e) {
      setAddError(e instanceof Error ? e.message : tr("Adresse non valide."));
    }
  };

  const importFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) return setAddError(tr("Fichier trop volumineux (20 Mo maximum)."));
    const list = parseM3U(await f.text());
    if (list.length === 0) return setAddError(tr("Aucune chaîne lisible dans ce fichier."));
    setChannels(list);
    setSource({ kind: 'list', id: '__file' });
    setShowAdd(false);
    setAddError('');
  };

  const sourceKey = source.kind === 'favs' ? 'favs' : `${source.kind}:${(source as any).id}`;
  const chip = (active: boolean) =>
    `px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
      active ? 'bg-sf-accent text-white' : 'bg-slate-100 dark:bg-sf-sunken text-slate-600 dark:text-slate-300 hover:text-sf-accent'
    }`;

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-6 select-none pb-28">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-sf-text">{tr("Télévision en direct")}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          {tr("Des chaînes gratuites du monde entier, ou tes propres listes de chaînes IP.")}
        </p>
      </div>

      {/* Lecteur */}
      <div ref={boxRef} className="group/tv relative rounded-2xl overflow-hidden bg-black aspect-video max-h-[62vh] w-full mx-auto">
        <video ref={videoRef} className={`w-full h-full bg-black ${ytNow ? 'hidden' : ''}`} playsInline onDoubleClick={fullscreen} onClick={togglePause} />
        {numBuf && (
          <div className="absolute top-4 right-4 px-4 py-2 rounded-xl bg-black/70 text-white text-3xl font-bold tabular-nums" role="status" aria-label={t('Numéro de chaîne')}>{numBuf}</div>
        )}
        {ytNow && (
          <iframe
            key={ytNow.src}
            src={ytNow.src}
            title={ytNow.name}
            className="absolute inset-0 w-full h-full border-0"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        )}
        {!current && !ytNow && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-white/70 gap-2 pointer-events-none">
            <Tv className="w-10 h-10" />
            <p className="text-sm">{tr("Choisis une chaîne dans la liste ci-dessous")}</p>
          </div>
        )}
        {current && !ytNow && status === 'idle' && (
          <button onClick={() => play(current)} className="absolute inset-0 flex flex-col items-center justify-center text-white gap-3 bg-black/50 cursor-pointer">
            <span className="w-16 h-16 rounded-full bg-gradient-to-r from-sf-accent-deep to-sf-accent-2 flex items-center justify-center">
              <Play className="w-7 h-7 fill-current translate-x-0.5" />
            </span>
            <span className="text-sm font-semibold">{tr("Reprendre")} {cleanName(current.name)}</span>
          </button>
        )}
        {status === 'loading' && !ytNow && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <Loader2 className="w-9 h-9 text-white/80 animate-spin" />
          </div>
        )}
        {status === 'error' && !ytNow && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center text-white gap-3 bg-black/70 p-6" role="alert">
            <p className="text-sm max-w-md">{errorMsg}</p>
            <div className="flex gap-2">
              <button onClick={() => current && play(current)} className="px-4 py-2 rounded-xl bg-sf-accent text-xs font-semibold cursor-pointer">{tr("Réessayer")}</button>
              <button onClick={() => step(1)} className="px-4 py-2 rounded-xl bg-white/15 text-xs font-semibold cursor-pointer">{tr("Chaîne suivante")}</button>
              <button onClick={hideCurrent} className="px-4 py-2 rounded-xl bg-white/15 text-xs font-semibold cursor-pointer">{tr("Ne marche pas : la masquer")}</button>
            </div>
          </div>
        )}

        {current && !ytNow && (
          <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 px-4 py-3 bg-gradient-to-t from-black/85 to-transparent text-white opacity-0 group-hover/tv:opacity-100 focus-within:opacity-100 transition-opacity">
            <button onClick={() => step(-1)} className="p-2 hover:text-sf-accent-2 cursor-pointer" aria-label={tr("Chaîne précédente")}><ChevronLeft className="w-5 h-5" /></button>
            <button onClick={togglePause} className="p-2 hover:text-sf-accent-2 cursor-pointer" aria-label={status === 'playing' ? 'Pause' : 'Lecture'}>
              {status === 'playing' || status === 'loading' ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current" />}
            </button>
            <button onClick={() => step(1)} className="p-2 hover:text-sf-accent-2 cursor-pointer" aria-label={tr("Chaîne suivante")}><ChevronRight className="w-5 h-5" /></button>
            <div className="min-w-0 flex-1 px-2">
              <p className="text-sm font-semibold truncate">{cleanName(current.name)}</p>
              <p className="text-[11px] text-white/60 flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-rose-400 font-bold"><span className="w-1.5 h-1.5 rounded-full bg-rose-500" />{tr("DIRECT")}</span>
              </p>
            </div>
            <button
              onClick={() => videoRef.current && (videoRef.current.muted = !videoRef.current.muted)}
              className="p-2 hover:text-sf-accent-2 cursor-pointer"
              aria-label={muted ? tr("Activer le son") : tr("Couper le son")}
            >
              {muted || volume === 0 ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => {
                const v = videoRef.current;
                if (!v) return;
                v.volume = Number(e.target.value);
                v.muted = Number(e.target.value) === 0;
              }}
              className="w-24 accent-sf-accent-2 cursor-pointer"
              aria-label={tr("Volume")}
            />
            {levels.length > 1 && (
              <select
                value={level}
                onChange={(e) => changeLevel(Number(e.target.value))}
                className="bg-black/60 text-white text-xs rounded-lg px-2 py-1.5 border border-white/20 cursor-pointer"
                aria-label={t('Qualité de l\'image')}
                title={t('Qualité de l\'image')}
              >
                <option value={-1}>{t('Auto')}</option>
                {levels.map((h, i) => (h ? <option key={i} value={i}>{h}p</option> : null))}
              </select>
            )}
            <button
              onClick={toggleStable}
              aria-pressed={stable}
              className={`px-2 py-1.5 text-xs rounded-lg border cursor-pointer ${stable ? 'bg-sf-accent border-sf-accent' : 'border-white/20 hover:border-white/50'}`}
              title={t('Stabilité : garde plus de vidéo d\'avance (connexion faible)')}
            >
              {t('Stabilité')}
            </button>
            <button onClick={() => { const n = toggleFavorite(current); setFavs(n); }} className={`p-2 cursor-pointer ${isFav(current) ? 'text-amber-400' : 'hover:text-amber-300'}`} aria-label={tr("Favori")}>
              <Star className={`w-5 h-5 ${isFav(current) ? 'fill-amber-400' : ''}`} />
            </button>
            <button onClick={pip} className="p-2 hover:text-sf-accent-2 cursor-pointer" aria-label={tr("Image dans l'image")}><PictureInPicture2 className="w-5 h-5" /></button>
            <button onClick={fullscreen} className="p-2 hover:text-sf-accent-2 cursor-pointer" aria-label={tr("Plein écran")}><Maximize className="w-5 h-5" /></button>
          </div>
        )}
      </div>

      {ytNow && (
        <div className="flex flex-wrap items-center gap-3 text-sm -mt-2">
          <span className="font-semibold text-slate-900 dark:text-sf-text">{ytNow.name}</span>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-500"><span className="w-1.5 h-1.5 rounded-full bg-rose-500" />{tr("DIRECT YouTube")}</span>
          <span className="text-xs text-slate-400">{tr("Ça ne s'affiche pas ?")}</span>
          <a href={ytNow.watch} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-sf-accent hover:underline">
            <ExternalLink className="w-3.5 h-3.5" /> Ouvrir sur YouTube
          </a>
          <button onClick={() => setYtNow(null)} className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-rose-500 cursor-pointer">
            <X className="w-3.5 h-3.5" /> Arrêter
          </button>
        </div>
      )}

      {/* Choix de la source : chaînes IP ou directs YouTube */}
      <div className="flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-sf-sunken border border-transparent dark:border-sf-border w-fit" role="tablist" aria-label={tr("Type de chaînes")}>
        {([['ip', tr("Chaînes IP")], ['youtube', 'Directs YouTube']] as const).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={mode === id}
            onClick={() => setMode(id)}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${mode === id ? 'bg-sf-accent text-white' : 'text-slate-600 dark:text-slate-300 hover:text-sf-accent'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === 'ip' && (<>
      {/* Sources */}
      <div className="space-y-3">
        <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label={tr("Sources de chaînes")}>
          <button className={chip(source.kind === 'favs')} onClick={() => setSource({ kind: 'favs' })}>★ {tr("Favoris")} ({favs.length})</button>
          <button
            className={chip(source.kind === 'sports')}
            onClick={() => setSource({ kind: 'sports' })}
            title={tr("Flux gratuits édités par leurs ayants droit, testés et classés Sport")}
          >
            ⚽ {tr("Sport vérifié")} ({SPORT_CHANNELS.length})
          </button>
          {lists.map((l) => (
            <span key={l.id} className="inline-flex items-center">
              <button className={chip(source.kind === 'list' && source.id === l.id)} onClick={() => setSource({ kind: 'list', id: l.id })}>{l.name}</button>
              {source.kind === 'list' && source.id === l.id && (
                <button
                  onClick={() => { setLists(removeList(l.id)); setSource({ kind: 'countries', id: 'fr' }); }}
                  className="ml-1 p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                  aria-label={tr("Supprimer la liste {name}", { name: l.name })}
                  title={tr("Supprimer cette liste")}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </span>
          ))}
          <button className={`${chip(false)} flex items-center gap-1`} onClick={() => setShowAdd((s) => !s)}>
            <Plus className="w-3.5 h-3.5" /> Ma liste
          </button>
        </div>

        {showAdd && (
          <div className="rounded-2xl border border-slate-200 dark:border-sf-border bg-white dark:bg-sf-surface p-4 space-y-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr("Colle l'adresse d'une liste M3U (par exemple celle fournie par ton abonnement) ou ouvre un fichier .m3u. L'application ne fournit aucune chaîne payante. L'adresse reste sur cet appareil et n'est pas incluse dans la sauvegarde.")}
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={tr("Nom (facultatif)")} maxLength={60} className={`${field} sm:w-48`} aria-label={tr("Nom de la liste")} />
              <input value={newUrl} onChange={(e) => { setNewUrl(e.target.value); setAddError(''); }} placeholder="https://…/liste.m3u" className={`${field} flex-1`} aria-label={tr("Adresse de la liste M3U")} />
              <button onClick={() => saveList(newName, newUrl)} disabled={!newUrl.trim()} className="px-4 py-2 bg-sf-accent text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50">{tr("Ajouter")}</button>
            </div>
            <div className="flex items-center gap-3">
              <button onClick={() => fileRef.current?.click()} className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-sf-accent cursor-pointer">
                <FileUp className="w-3.5 h-3.5" /> Ouvrir un fichier .m3u
              </button>
              <input ref={fileRef} type="file" accept=".m3u,.m3u8,text/plain,audio/x-mpegurl,application/vnd.apple.mpegurl" className="hidden" onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = ''; }} />
              {addError && <span className="text-xs text-rose-500" role="alert">{addError}</span>}
            </div>
          </div>
        )}

        <div className="flex flex-col lg:flex-row gap-3 lg:items-center">
          <div className="flex gap-2 overflow-x-auto pb-1 flex-1">
            <select
              value={source.kind === 'countries' ? source.id : ''}
              onChange={(e) => e.target.value && setSource({ kind: 'countries', id: e.target.value })}
              className={`${field} text-xs py-1.5 cursor-pointer`}
              aria-label={tr("Chaînes par pays")}
            >
              <option value="">{tr("Par pays…")}</option>
              {TV_COUNTRIES.map((c) => <option key={c.code} value={c.code}>{tr(c.label)}</option>)}
            </select>
            {TV_CATEGORIES.map((c) => (
              <button key={c.id} className={chip(source.kind === 'categories' && source.id === c.id)} onClick={() => setSource({ kind: 'categories', id: c.id })}>{tr(c.label)}</button>
            ))}
          </div>
          <div className="relative lg:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr("Chercher une chaîne")} className={`${field} w-full pl-9 py-1.5 text-xs`} aria-label={tr("Chercher une chaîne")} />
          </div>
        </div>
      </div>

      {/* Chaînes */}
      <div key={sourceKey}>
        {loading && (
          <p className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 py-6"><Loader2 className="w-4 h-4 animate-spin" /> {tr("Chargement des chaînes…")}</p>
        )}
        {listError && <p className="text-sm text-rose-500 py-4" role="alert">{listError}</p>}
        {!loading && !listError && filtered.length === 0 && (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
            {source.kind === 'favs' && favs.length === 0 ? tr("Aucune chaîne en favori. Ouvre une chaîne et touche l'étoile du lecteur.") : tr("Aucune chaîne trouvée.")}
          </p>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {filtered.slice(0, shown).map((c, i) => {
            const active = current?.id === c.id;
            const notes = channelNotes(c.name);
            return (
              <div
                key={c.id}
                style={{ ['--i' as any]: Math.min(i, 12) }}
                className={`sf-rise group relative rounded-xl border p-3 transition-all cursor-pointer ${
                  active ? 'border-sf-accent bg-blue-50/50 dark:bg-sf-raised' : 'border-slate-200/80 dark:border-sf-border bg-white dark:bg-sf-surface hover:border-sf-accent/50 hover:-translate-y-0.5'
                }`}
                onClick={() => play(c)}
              >
                <span className="absolute top-2 left-2 z-10 px-1.5 py-0.5 rounded-md bg-black/60 text-white text-[10px] font-bold tabular-nums" aria-hidden="true">{i + 1}</span>
                <div className="aspect-video rounded-lg bg-slate-100 dark:bg-sf-sunken flex items-center justify-center overflow-hidden mb-2">
                  <MediaImage src={c.logo} alt="" className="w-full h-full object-contain p-2" iconSize="md" />
                </div>
                <p className="text-xs font-semibold text-slate-900 dark:text-sf-text truncate">{cleanName(c.name)}</p>
                <p className="text-[10px] text-slate-400 truncate">{notes[0] || c.group || tr("En direct")}</p>
                <button
                  onClick={(e) => { e.stopPropagation(); setFavs(toggleFavorite(c)); }}
                  className={`absolute top-2 right-2 p-1.5 rounded-lg bg-white/80 dark:bg-sf-bg/80 cursor-pointer ${isFav(c) ? 'text-amber-400' : 'text-slate-400 opacity-0 group-hover:opacity-100 focus:opacity-100'}`}
                  aria-label={isFav(c) ? tr("Retirer {name} des favoris", { name: cleanName(c.name) }) : tr("Ajouter {name} aux favoris", { name: cleanName(c.name) })}
                >
                  <Star className={`w-3.5 h-3.5 ${isFav(c) ? 'fill-amber-400' : ''}`} />
                </button>
              </div>
            );
          })}
        </div>
        {hiddenCount > 0 && (
          <p className="text-xs text-slate-500 dark:text-slate-400 pt-3 flex flex-wrap items-center gap-3">
            {hiddenCount} {hiddenCount > 1 ? t('chaînes masquées (elles ne marchaient pas)') : t('chaîne masquée (elle ne marchait pas)')}
            <button onClick={() => setShowDead((v) => !v)} className="font-semibold text-sf-accent hover:underline cursor-pointer">{showDead ? t('Les cacher') : t('Les afficher')}</button>
            <button onClick={() => setDead(clearDead())} className="font-semibold text-slate-500 hover:text-rose-500 cursor-pointer">{t('Tout rétablir')}</button>
          </p>
        )}
        {filtered.length > shown && (
          <div className="flex justify-center pt-4">
            <button onClick={() => setShown((n) => n + PAGE)} className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-sf-sunken text-xs font-semibold text-slate-700 dark:text-sf-text cursor-pointer">
              Afficher plus ({filtered.length - shown} restantes)
            </button>
          </div>
        )}
      </div>

      </>)}

      {mode === 'youtube' && (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row gap-3 lg:items-center">
            <div className="flex gap-2 overflow-x-auto pb-1 flex-1">
              {YT_LANGS.map((l) => (
                <button key={l.id} className={chip(ytLang === l.id)} onClick={() => setYtLang(l.id)}>{tr(l.label)}</button>
              ))}
            </div>
            <div className="relative lg:w-64">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={ytQuery} onChange={(e) => setYtQuery(e.target.value)} placeholder={tr("Chercher une chaîne")} className={`${field} w-full pl-9 py-1.5 text-xs`} aria-label={tr("Chercher un direct YouTube")} />
            </div>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {YT_CATS.map((k) => (
              <button key={k.id} className={chip(ytCat === k.id)} onClick={() => setYtCat(k.id)}>{tr(k.label)}</button>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-sf-border bg-white dark:bg-sf-surface p-4 space-y-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ajoute un direct : colle l'adresse d'une chaîne YouTube, son @nom ou un lien de direct.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={ytLink}
                onChange={(e) => { setYtLink(e.target.value); setYtMsg(''); }}
                onKeyDown={(e) => e.key === 'Enter' && ytLink.trim() && !ytAdding && addYtLink()}
                placeholder="https://www.youtube.com/@nom ou lien d'un direct"
                className={`${field} flex-1`}
                aria-label={tr("Lien YouTube à ajouter")}
              />
              <button onClick={addYtLink} disabled={!ytLink.trim() || ytAdding} className="px-4 py-2 bg-sf-accent text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50">
                {ytAdding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />} Ajouter
              </button>
            </div>
          </div>

          {!hasYoutubeKey(ytKey) && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pour ouvrir les chaînes de la liste, il faut ta clé YouTube (gratuite, la même que pour la recherche).{' '}
              <button onClick={() => setActiveView('settings')} className="font-semibold text-sf-accent hover:underline cursor-pointer">{tr("Ouvrir les Paramètres")}</button>
            </p>
          )}
          {ytMsg && <p className="text-xs text-amber-600 dark:text-amber-400" role="status">{ytMsg}</p>}

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {ytCustomShown.map((x, i) => (
              <div
                key={x.id}
                style={{ ['--i' as any]: Math.min(i, 12) }}
                onClick={() => openYt(x.name, x.target)}
                className="sf-rise group relative rounded-xl border border-slate-200/80 dark:border-sf-border bg-white dark:bg-sf-surface hover:border-sf-accent/50 hover:-translate-y-0.5 p-3 transition-all cursor-pointer"
              >
                <div className="aspect-video rounded-lg bg-gradient-to-br from-sf-accent-deep to-sf-accent-2 flex items-center justify-center text-white text-2xl font-extrabold mb-2">
                  {x.name.trim().charAt(0).toUpperCase() || '▶'}
                </div>
                <p className="text-xs font-semibold text-slate-900 dark:text-sf-text truncate">{x.name}</p>
                <p className="text-[10px] text-slate-400">{tr("Mon ajout")}{x.target.kind === 'video' ? ' · ' + tr("direct précis") : ''}</p>
                <button
                  onClick={(e) => { e.stopPropagation(); setCustom(removeCustom(x.id)); }}
                  className="absolute top-2 right-2 p-1.5 rounded-lg bg-white/80 dark:bg-sf-bg/80 text-slate-400 hover:text-rose-500 opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer"
                  aria-label={tr("Supprimer {name}", { name: x.name })}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            {ytCat !== 'mine' && ytList.map((c, i) => (
              <button
                key={c.id}
                style={{ ['--i' as any]: Math.min(i + ytCustomShown.length, 12) }}
                onClick={() => playYtCatalog(c)}
                disabled={!!ytBusy}
                className="sf-rise group relative text-left rounded-xl border border-slate-200/80 dark:border-sf-border bg-white dark:bg-sf-surface hover:border-sf-accent/50 hover:-translate-y-0.5 p-3 transition-all cursor-pointer disabled:opacity-60"
              >
                <div className="aspect-video rounded-lg bg-slate-100 dark:bg-sf-sunken flex items-center justify-center mb-2 text-slate-500 dark:text-slate-300 text-2xl font-extrabold group-hover:text-sf-accent-2">
                  {ytBusy === c.id ? <Loader2 className="w-6 h-6 animate-spin" /> : c.name.trim().charAt(0).toUpperCase()}
                </div>
                <p className="text-xs font-semibold text-slate-900 dark:text-sf-text truncate">{c.name}</p>
                <p className="text-[10px] text-slate-400 truncate">{c.note || (c.lang === 'any' ? tr("Sans paroles") : c.lang === 'fr' ? 'Français' : c.lang === 'ko' ? '한국어' : 'English')}</p>
              </button>
            ))}
          </div>
          {ytCat === 'mine' && ytCustomShown.length === 0 && (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">{tr("Tu n'as encore rien ajouté. Colle un lien ci-dessus.")}</p>
          )}
          {ytCat !== 'mine' && ytList.length === 0 && ytCustomShown.length === 0 && (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">{tr("Aucune chaîne trouvée.")}</p>
          )}
        </div>
      )}
    </div>
  );
};
