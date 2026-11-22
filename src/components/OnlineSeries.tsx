import React, { useEffect, useState } from 'react';
import { ChevronLeft, Check, Info, Loader2, Play, Plus, Sparkles, Trash2 } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { VideoItem } from '../types';
import { t, tn, useLang } from '../i18n';
import {
  ChannelPlaylist,
  OnlineSeries as Series,
  SUGGESTED_SOURCES,
  SuggestedSource,
  addSeries,
  getSeries,
  loadChannelPlaylists,
  loadEpisodes,
  removeSeries,
  resolveSeries,
} from '../services/onlineSeries';
import { resolveHandle } from '../services/ytLive';
import { hasYoutubeKey } from '../services/youtubeKeys';

const field =
  'px-3 py-2 rounded-xl bg-white dark:bg-[#040D21] border border-slate-200 dark:border-[#142854] text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#0080FF] select-text';

type View =
  | { mode: 'home' }
  | { mode: 'channel'; title: string; channelId: string }
  | { mode: 'episodes'; series: Series; back: View };

const initial = (name: string) => name.trim().charAt(0).toUpperCase() || '▶';

/** Séries en ligne : chaînes suggérées, et playlists, chaînes ou vidéos YouTube ajoutées par l'utilisateur. */
export const OnlineSeries: React.FC<{ onPlay: (v: VideoItem, pool: VideoItem[]) => void }> = ({ onPlay }) => {
  useLang();
  const { settings, setActiveView } = usePlayer();
  const key = settings.youtubeApiKey?.trim();
  const [list, setList] = useState<Series[]>(() => getSeries());
  const [name, setName] = useState('');
  const [link, setLink] = useState('');
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState('');
  const [view, setView] = useState<View>({ mode: 'home' });
  const [opening, setOpening] = useState<string | null>(null);

  // ----- épisodes -----
  const [episodes, setEpisodes] = useState<VideoItem[]>([]);
  const [epLoading, setEpLoading] = useState(false);
  const [epError, setEpError] = useState('');
  const series = view.mode === 'episodes' ? view.series : null;
  useEffect(() => {
    if (!series) return;
    let alive = true;
    setEpLoading(true);
    setEpError('');
    setEpisodes([]);
    loadEpisodes(series, key)
      .then((e) => alive && setEpisodes(e))
      .catch((e) => alive && setEpError(e instanceof Error ? e.message : t('Impossible de charger les épisodes.')))
      .finally(() => alive && setEpLoading(false));
    return () => {
      alive = false;
    };
  }, [series?.id, series?.ref, key]);

  // ----- playlists d'une chaîne (relues à chaque ouverture : les nouvelles apparaissent toutes seules) -----
  const [playlists, setPlaylists] = useState<ChannelPlaylist[]>([]);
  const [plLoading, setPlLoading] = useState(false);
  const [plError, setPlError] = useState('');
  const channelId = view.mode === 'channel' ? view.channelId : null;
  useEffect(() => {
    if (!channelId) return;
    let alive = true;
    setPlLoading(true);
    setPlError('');
    setPlaylists([]);
    if (!hasYoutubeKey(key)) {
      setPlError(t('Pour lister les playlists de la chaîne, ajoute ta clé YouTube dans les Paramètres.'));
      setPlLoading(false);
      return;
    }
    loadChannelPlaylists(channelId, key)
      .then((p) => alive && setPlaylists(p))
      .catch((e) => alive && setPlError(e instanceof Error ? e.message : t('Impossible de charger les playlists.')))
      .finally(() => alive && setPlLoading(false));
    return () => {
      alive = false;
    };
  }, [channelId, key]);

  const add = async () => {
    if (adding || !link.trim()) return;
    setAdding(true);
    setMsg('');
    try {
      const r = await resolveSeries(link, key);
      setList(addSeries(name.trim() || r.suggestedTitle || t('Ma série'), r.kind, r.ref));
      setName('');
      setLink('');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : t("Impossible d'ajouter ce lien."));
    } finally {
      setAdding(false);
    }
  };

  const openSuggested = async (src: SuggestedSource) => {
    if (opening) return;
    setMsg('');
    if (!hasYoutubeKey(key)) return setMsg(t('Pour ouvrir cette chaîne, ajoute ta clé YouTube dans les Paramètres.'));
    setOpening(src.id);
    try {
      const r = await resolveHandle(src.handle, key, src.match);
      setView({ mode: 'channel', title: src.name, channelId: r.id });
    } catch (e) {
      setMsg(`${src.name} : ${e instanceof Error ? e.message : t('indisponible.')}`);
    } finally {
      setOpening(null);
    }
  };

  const openMine = (s: Series) => (s.kind === 'channel' ? setView({ mode: 'channel', title: s.title, channelId: s.ref }) : setView({ mode: 'episodes', series: s, back: { mode: 'home' } }));
  const isSaved = (ref: string) => list.some((s) => s.ref === ref);

  // ================= Vue : épisodes d'une playlist =================
  if (view.mode === 'episodes') {
    return (
      <div className="space-y-5">
        <button onClick={() => setView(view.back)} className="text-xs font-semibold text-[#00A3FF] hover:underline flex items-center gap-1"><ChevronLeft className="w-4 h-4" /> {t('Retour')}</button>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">{view.series.title}</h2>
          {view.series.kind !== 'video' && !isSaved(view.series.ref) && (
            <button onClick={() => setList(addSeries(view.series.title, view.series.kind, view.series.ref))} className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-800 dark:text-white text-xs font-semibold flex items-center gap-1.5"><Plus className="w-3.5 h-3.5" /> {t('Ajouter à mes séries')}</button>
          )}
        </div>
        {epLoading && <p className="flex items-center gap-2 text-sm text-slate-500 py-10 justify-center"><Loader2 className="w-4 h-4 animate-spin" /> {t('Chargement des épisodes…')}</p>}
        {epError && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-600 dark:text-rose-300 flex flex-wrap items-center justify-between gap-3" role="alert">
            <span>{epError}</span>
            {!key && <button onClick={() => setActiveView('settings')} className="px-3 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-semibold">{t('Ouvrir les Paramètres')}</button>}
          </div>
        )}
        {episodes.length > 0 && (
          <>
            <p className="text-xs text-slate-500">{tn(episodes.length, '{n} épisode', '{n} épisodes')}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {episodes.map((ep) => (
                <button key={ep.id} onClick={() => onPlay(ep, episodes)} className="group flex gap-3 text-left p-3 rounded-2xl bg-white dark:bg-[#071330] border border-slate-200 dark:border-[#142854] hover:border-[#0080FF] transition-colors">
                  <div className="relative w-36 aspect-video rounded-xl overflow-hidden bg-slate-800 shrink-0">
                    <img src={ep.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="w-full h-full object-cover" onError={(e) => ((e.currentTarget.style.visibility = 'hidden'))} />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity"><Play className="w-6 h-6 text-white fill-current" /></span>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-400">{ep.type === 'episode' ? t('Épisode {n}', { n: ep.episode ?? 0 }) : t('Film')}{ep.duration ? ` · ${Math.round(ep.duration / 60)} min` : ''}</p>
                    <p className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2 group-hover:text-[#00A3FF]">{ep.title}</p>
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    );
  }

  // ================= Vue : playlists d'une chaîne =================
  if (view.mode === 'channel') {
    const followed = isSaved(view.channelId);
    return (
      <div className="space-y-5">
        <button onClick={() => setView({ mode: 'home' })} className="text-xs font-semibold text-[#00A3FF] hover:underline flex items-center gap-1"><ChevronLeft className="w-4 h-4" /> {t('Retour')}</button>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">{view.title}</h2>
            <p className="text-xs text-slate-500">{t('Les playlists de la chaîne se mettent à jour toutes seules à chaque ouverture.')}</p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setView({ mode: 'episodes', series: { id: `s_up_${view.channelId}`, title: view.title, kind: 'channel', ref: view.channelId, addedAt: 0 }, back: view })}
              className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-800 dark:text-white text-xs font-semibold"
            >
              {t('Toutes les vidéos')}
            </button>
            <button
              onClick={() => (followed ? setList(removeSeries(`s_${view.channelId}`)) : setList(addSeries(view.title, 'channel', view.channelId)))}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${followed ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300' : 'bg-[#0080FF] text-white'}`}
              aria-pressed={followed}
            >
              {followed ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />} {followed ? t('Chaîne suivie') : t('Suivre cette chaîne')}
            </button>
          </div>
        </div>
        {plLoading && <p className="flex items-center gap-2 text-sm text-slate-500 py-10 justify-center"><Loader2 className="w-4 h-4 animate-spin" /> {t('Chargement des playlists…')}</p>}
        {plError && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-600 dark:text-rose-300 flex flex-wrap items-center justify-between gap-3" role="alert">
            <span>{plError}</span>
            {!key && <button onClick={() => setActiveView('settings')} className="px-3 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-semibold">{t('Ouvrir les Paramètres')}</button>}
          </div>
        )}
        {!plLoading && !plError && playlists.length === 0 && <p className="text-sm text-slate-500 py-8 text-center">{t("Cette chaîne n'a pas de playlist publique. Utilise « Toutes les vidéos ».")}</p>}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {playlists.map((p) => (
            <div key={p.id} className="group rounded-2xl bg-white dark:bg-[#071330] border border-slate-200 dark:border-[#142854] hover:border-[#0080FF] overflow-hidden transition-colors">
              <button
                onClick={() => setView({ mode: 'episodes', series: { id: `s_${p.id}`, title: p.title, kind: 'playlist', ref: p.id, addedAt: 0 }, back: view })}
                className="w-full text-left"
              >
                <div className="aspect-video bg-slate-800 overflow-hidden">
                  {p.thumbnail && <img src={p.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="w-full h-full object-cover group-hover:scale-105 transition-transform" onError={(e) => ((e.currentTarget.style.visibility = 'hidden'))} />}
                </div>
                <div className="p-3">
                  <p className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2 group-hover:text-[#00A3FF]">{p.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{tn(p.count, '{n} vidéo', '{n} vidéos')}</p>
                </div>
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ================= Vue : accueil des séries en ligne =================
  return (
    <div className="space-y-7">
      <div className="flex items-start gap-3 p-4 rounded-2xl bg-sky-500/10 border border-sky-500/25 text-sm text-slate-700 dark:text-sky-100">
        <Info className="w-5 h-5 text-sky-500 shrink-0 mt-0.5" />
        <p>{t("Les séries sont lues avec le lecteur officiel de YouTube. L'application ne vérifie pas les droits des chaînes : vérifie toi-même que les épisodes sont diffusés gratuitement par la chaîne.")}</p>
      </div>

      {msg && <p className="text-sm text-rose-500" role="alert">{msg}</p>}
      {!hasYoutubeKey(key) && <p className="text-xs text-slate-500">{t("Une clé YouTube (Paramètres) est nécessaire pour lister les épisodes d'une playlist ou d'une chaîne.")}</p>}

      <section className="space-y-3" aria-label={t('Chaînes suggérées')}>
        <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2"><Sparkles className="w-4 h-4 text-amber-500" /> {t('Chaînes suggérées')}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {SUGGESTED_SOURCES.map((src) => (
            <button key={src.id} onClick={() => openSuggested(src)} disabled={!!opening} className="group text-left rounded-2xl bg-white dark:bg-[#071330] border border-slate-200 dark:border-[#142854] hover:border-[#0080FF] p-4 flex items-center gap-4 transition-colors disabled:opacity-70">
              <span className="w-14 h-14 rounded-xl bg-gradient-to-br from-[#0055D4] to-[#7C5CFF] text-white text-2xl font-extrabold flex items-center justify-center shrink-0">
                {opening === src.id ? <Loader2 className="w-6 h-6 animate-spin" /> : initial(src.name)}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold text-slate-900 dark:text-white truncate group-hover:text-[#00A3FF]">{src.name}</span>
                <span className="block text-xs text-slate-500 line-clamp-2">{t(src.note)}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-3" aria-label={t('Ajouter une source')}>
        <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200">{t('Ajouter une chaîne, une playlist ou une vidéo')}</h2>
        <div className="rounded-2xl bg-white dark:bg-[#0C1E42] border border-slate-200 dark:border-[#142854] p-4 space-y-3">
          <div className="flex flex-col md:flex-row gap-2">
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t('Nom de la série (facultatif)')} aria-label={t('Nom de la série')} className={`${field} md:w-64`} />
            <input value={link} onChange={(e) => { setLink(e.target.value); setMsg(''); }} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="https://www.youtube.com/@chaine ou /playlist?list=…" aria-label={t('Lien YouTube')} className={`${field} flex-1`} />
            <button onClick={add} disabled={adding || !link.trim()} className="px-5 py-2 rounded-xl bg-[#0080FF] text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50">
              {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} {t('Ajouter')}
            </button>
          </div>
        </div>
      </section>

      <section className="space-y-3" aria-label={t('Mes séries')}>
        <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200">{t('Mes séries')}</h2>
        {list.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">{t("Tu n'as pas encore ajouté de série. Ouvre une chaîne suggérée et touche « Suivre », ou colle un lien ci-dessus.")}</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {list.map((s) => (
              <div key={s.id} className="group relative rounded-2xl bg-white dark:bg-[#071330] border border-slate-200 dark:border-[#142854] hover:border-[#0080FF] transition-colors">
                <button onClick={() => openMine(s)} className="w-full text-left p-4 flex items-center gap-4">
                  <span className="w-14 h-14 rounded-xl bg-gradient-to-br from-[#0055D4] to-[#00A3FF] text-white text-2xl font-extrabold flex items-center justify-center shrink-0">{initial(s.title)}</span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-slate-900 dark:text-white truncate group-hover:text-[#00A3FF]">{s.title}</span>
                    <span className="block text-xs text-slate-500">{s.kind === 'video' ? t('Vidéo') : s.kind === 'channel' ? t('Chaîne') : t('Playlist')}</span>
                  </span>
                </button>
                <button onClick={() => setList(removeSeries(s.id))} className="absolute top-2 right-2 p-1.5 rounded-lg text-slate-400 hover:text-rose-500 opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label={t('Supprimer {name}', { name: s.title })}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
