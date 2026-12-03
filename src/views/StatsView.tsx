import { t as tr, tn, locale } from '../i18n';
import React, { useEffect, useMemo, useState } from 'react';
import { Play, Trash2, Gift, Download } from 'lucide-react';
import { YearRecapModal } from '../components/YearRecapModal';
import { usePlayer } from '../context/PlayerContext';
import { AudioSource } from '../types';
import { MediaImage } from '../components/MediaImage';
import { clearStats, flushStats, formatDuration, getStats, metaToTrack, summarize, StatsRange, getCategoryStats } from '../services/stats';
import { Film, Tv as TvIcon, Video, Music } from 'lucide-react';

const RANGES: { id: StatsRange; label: string }[] = [
  { id: 7, label: '7 jours' },
  { id: 30, label: '30 jours' },
  { id: 0, label: 'Depuis le début' },
];

const SOURCE_NAMES: Record<AudioSource, string> = {
  youtube: 'YouTube',
  jamendo: 'Musique libre',
  local: 'Ma musique',
  radio: 'Radios',
  podcast: 'Podcasts',
  archive: 'Internet Archive',
  ccmixter: 'ccMixter',
  wikimedia: 'Wikimedia',
};
// Les noms sont traduits à chaque lecture, pour suivre la langue choisie
const SOURCE_LABEL = new Proxy(SOURCE_NAMES, { get: (o, k) => tr((o as any)[k as string] ?? '') }) as typeof SOURCE_NAMES;
const SOURCE_COLOR: Record<AudioSource, string> = {
  youtube: '#0080FF',
  jamendo: '#10B981',
  local: '#A78BFA',
  radio: '#F59E0B',
  podcast: '#F43F5E',
  archive: '#FBBF24',
  ccmixter: '#38BDF8',
  wikimedia: '#EC4899',
};

const card = 'rounded-2xl bg-white dark:bg-sf-surface border border-slate-200/80 dark:border-sf-border p-5';

const dayLabel = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
};

export const StatsView: React.FC = () => {
  const { playTrack } = usePlayer();
  const [range, setRange] = useState<StatsRange>(7);
  const [version, setVersion] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);
  const [showRecap, setShowRecap] = useState(false);

  // Rafraîchit l'écran pendant l'écoute (une fois toutes les 15 s) et après un effacement
  useEffect(() => {
    flushStats();
    const iv = window.setInterval(() => setVersion((v) => v + 1), 15000);
    const onChange = () => setVersion((v) => v + 1);
    window.addEventListener('sf_stats_changed', onChange);
    return () => {
      window.clearInterval(iv);
      window.removeEventListener('sf_stats_changed', onChange);
    };
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sum = useMemo(() => summarize(getStats(), range), [range, version]);
  const catStats = useMemo(() => getCategoryStats(), [version]);
  const hasAny = Object.keys(getStats().days).length > 0 || catStats.video > 0 || catStats.tv > 0;
  const maxDay = Math.max(1, ...sum.chart.map((c) => c.secs));
  const maxTrack = sum.topTracks[0]?.secs || 1;
  const maxArtist = sum.topArtists[0]?.secs || 1;
  const since = new Date(getStats().since).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });

  const replayable = sum.topTracks.map((t) => ({ ...t, track: metaToTrack(t.id, t.meta) }));
  const queue = replayable.map((t) => t.track).filter((t): t is NonNullable<typeof t> => !!t);

  const exportCsv = () => {
    const rows: string[] = [];
    rows.push('type,titre,artiste,source,secondes');
    for (const t of sum.topTracks) {
      rows.push(['track', t.meta.t, t.meta.a, t.meta.s, t.secs].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
    }
    for (const a of sum.topArtists) {
      rows.push(['artist', a.name, '', '', a.secs].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
    }
    for (const c of sum.chart) {
      rows.push(['day', c.day, '', '', c.secs].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sf-musique-stats-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-5xl mx-auto px-6 py-8 space-y-6 select-none pb-28">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-sf-text">{tr("Statistiques d'écoute")}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {tr("Ce que tu écoutes, calculé sur cet appareil. Rien n'est envoyé sur Internet.")}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
        <button onClick={exportCsv} className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-sf-sunken border border-slate-200 dark:border-sf-border text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-slate-200 dark:hover:bg-sf-surface">
          <Download className="w-3.5 h-3.5" /> {tr("Exporter CSV")}
        </button>
        <button onClick={() => setShowRecap(true)} className="px-3 py-2 rounded-xl bg-gradient-to-r from-sf-accent-deep to-sf-accent-2 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
          <Gift className="w-3.5 h-3.5" /> {tr("Ton année")}
        </button>
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-sf-sunken border border-transparent dark:border-sf-border" role="tablist" aria-label={tr("Période")}>
          {RANGES.map((r) => (
            <button
              key={r.id}
              role="tab"
              aria-selected={range === r.id}
              onClick={() => setRange(r.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                range === r.id ? 'bg-sf-accent text-white' : 'text-slate-600 dark:text-slate-300 hover:text-sf-accent'
              }`}
            >
              {tr(r.label)}
            </button>
          ))}
        </div>
        </div>
      </div>
      {showRecap && <YearRecapModal onClose={() => setShowRecap(false)} />}

      {/* Module M : Totaux séparés Musique, TV, Directs et Vidéos */}
      <div className={`${card} grid grid-cols-2 sm:grid-cols-4 gap-4 bg-gradient-to-br from-blue-50/40 dark:from-sf-surface to-transparent`}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sf-accent/15 text-sf-accent-2 flex items-center justify-center shrink-0">
            <Music className="w-5 h-5" />
          </div>
          <div>
            <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">{formatDuration(sum.totalSecs)}</p>
            <p className="text-xs text-slate-400">{tr("Musique")}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
            <TvIcon className="w-5 h-5" />
          </div>
          <div>
            <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">{formatDuration(catStats.tv)}</p>
            <p className="text-xs text-slate-400">{tr("Télévision")}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-500/15 text-red-400 flex items-center justify-center shrink-0">
            <Video className="w-5 h-5" />
          </div>
          <div>
            <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">{formatDuration(catStats.yt_live)}</p>
            <p className="text-xs text-slate-400">{tr("Directs YouTube")}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-500/15 text-purple-400 flex items-center justify-center shrink-0">
            <Film className="w-5 h-5" />
          </div>
          <div>
            <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">{formatDuration(catStats.video)}</p>
            <p className="text-xs text-slate-400">{tr("Vidéos & Séries")}</p>
          </div>
        </div>
      </div>

      {!hasAny ? (
        <div className={`${card} text-center py-14`}>
          <p className="text-sm font-semibold text-slate-800 dark:text-sf-text">{tr("Rien à afficher pour l'instant")}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {tr("Lance un titre : le temps écouté s'accumule ici, jour après jour.")}
          </p>
        </div>
      ) : (
        <>
          <div className={`${card} grid grid-cols-2 md:grid-cols-4 gap-5`}>
            <Figure label={tr("Temps écouté")} value={formatDuration(sum.totalSecs)} />
            <Figure label={tr("Jours d'écoute")} value={String(sum.activeDays)} />
            <Figure label={tr("Moyenne par jour d'écoute")} value={formatDuration(sum.avgPerActiveDay)} />
            <Figure label={tr("Série en cours")} value={sum.streak === 0 ? '—' : tn(sum.streak, "{n} jour", "{n} jours")} />
          </div>

          <div className={card}>
            <h2 className="text-sm font-bold text-slate-900 dark:text-sf-text">
              {range === 7 ? tr("Les 7 derniers jours") : tr("Les 30 derniers jours")}
            </h2>
            <div className="mt-4 flex items-end gap-1 h-36" role="img" aria-label={tr("Temps écouté par jour")}>
              {sum.chart.map((c) => (
                <div key={c.day} className="flex-1 min-w-0 h-full flex items-end" title={`${dayLabel(c.day)} : ${c.secs ? formatDuration(c.secs) : tr("aucune écoute")}`}>
                  <div
                    className={`w-full rounded-t-md ${c.secs ? 'bg-sf-accent' : 'bg-slate-200 dark:bg-sf-border'}`}
                    style={{ height: c.secs ? `${Math.max(4, (c.secs / maxDay) * 100)}%` : '3px' }}
                  />
                </div>
              ))}
            </div>
            <div className="mt-2 flex justify-between text-[11px] text-slate-400">
              <span>{new Date(sum.chart[0].day + 'T00:00').toLocaleDateString(locale(), { day: 'numeric', month: 'short' })}</span>
              <span>{tr("Aujourd'hui")}</span>
            </div>
          </div>

          {sum.totalSecs > 0 && (
            <div className="grid md:grid-cols-2 gap-6">
              <div className={card}>
                <h2 className="text-sm font-bold text-slate-900 dark:text-sf-text">{tr("Titres les plus écoutés")}</h2>
                <ol className="mt-3 space-y-1">
                  {replayable.map((t, i) => (
                    <li key={t.id} className="flex items-center gap-3 py-1.5">
                      <span className="w-5 text-right text-xs tabular-nums text-slate-400">{i + 1}</span>
                      <MediaImage src={t.meta.i} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0 bg-slate-200 dark:bg-sf-sunken" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-900 dark:text-sf-text truncate">{t.meta.t}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{t.meta.a || SOURCE_LABEL[t.meta.s]}</p>
                        <div className="mt-1 h-1 rounded-full bg-slate-100 dark:bg-sf-sunken">
                          <div className="h-1 rounded-full bg-sf-accent-2" style={{ width: `${(t.secs / maxTrack) * 100}%` }} />
                        </div>
                      </div>
                      <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400 shrink-0 w-16 text-right">{formatDuration(t.secs)}</span>
                      {t.track ? (
                        <button
                          onClick={() => playTrack(t.track!, queue, queue.indexOf(t.track!))}
                          className="p-1.5 text-slate-400 hover:text-sf-accent-2 cursor-pointer"
                          aria-label={tr("Lire {title}", { title: t.meta.t })}
                          title={tr("Lire")}
                        >
                          <Play className="w-4 h-4 fill-current" />
                        </button>
                      ) : (
                        <span className="w-7 shrink-0" />
                      )}
                    </li>
                  ))}
                </ol>
              </div>

              <div className="space-y-6">
                <div className={card}>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-sf-text">{tr("Artistes les plus écoutés")}</h2>
                  <ol className="mt-3 space-y-2.5">
                    {sum.topArtists.map((a) => (
                      <li key={a.name}>
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="truncate text-slate-900 dark:text-sf-text">{a.name}</span>
                          <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400 shrink-0">{formatDuration(a.secs)}</span>
                        </div>
                        <div className="mt-1 h-1 rounded-full bg-slate-100 dark:bg-sf-sunken">
                          <div className="h-1 rounded-full bg-sf-accent" style={{ width: `${(a.secs / maxArtist) * 100}%` }} />
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className={card}>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-sf-text">{tr("D'où vient ce que tu écoutes")}</h2>
                  <div className="mt-3 flex h-3 rounded-full overflow-hidden bg-slate-100 dark:bg-sf-sunken" role="img" aria-label={tr("Répartition par source")}>
                    {sum.sources.map((s) => (
                      <div key={s.source} style={{ width: `${(s.secs / sum.totalSecs) * 100}%`, background: SOURCE_COLOR[s.source] }} title={`${SOURCE_LABEL[s.source]} : ${formatDuration(s.secs)}`} />
                    ))}
                  </div>
                  <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5">
                    {sum.sources.map((s) => (
                      <li key={s.source} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: SOURCE_COLOR[s.source] }} />
                        <span className="truncate">{SOURCE_LABEL[s.source]}</span>
                        <span className="ml-auto tabular-nums text-slate-500 dark:text-slate-400">{Math.round((s.secs / sum.totalSecs) * 100)} %</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {sum.totalSecs === 0 && (
            <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-4">
              {tr("Aucune écoute sur cette période. Choisis « Depuis le début » pour voir tout l'historique.")}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
            <span>{tr("Statistiques tenues depuis le")} {since}. Elles sont incluses dans la sauvegarde.</span>
            {confirmClear ? (
              <span className="flex items-center gap-3">
                <span className="text-slate-500 dark:text-slate-300">{tr("Effacer tout l'historique d'écoute ?")}</span>
                <button
                  onClick={() => {
                    clearStats();
                    setConfirmClear(false);
                  }}
                  className="px-3 py-1.5 bg-rose-500 text-white font-semibold rounded-lg cursor-pointer"
                >
                  {tr("Oui, effacer")}
                </button>
                <button onClick={() => setConfirmClear(false)} className="px-3 py-1.5 font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer">
                  {tr("Annuler")}
                </button>
              </span>
            ) : (
              <button onClick={() => setConfirmClear(true)} className="flex items-center gap-1.5 font-semibold hover:text-rose-500 cursor-pointer">
                <Trash2 className="w-3.5 h-3.5" /> {tr("Effacer les statistiques")}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
};

const Figure: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="min-w-0">
    <p className="text-xl font-bold tabular-nums text-slate-900 dark:text-sf-text truncate">{value}</p>
    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{label}</p>
  </div>
);
