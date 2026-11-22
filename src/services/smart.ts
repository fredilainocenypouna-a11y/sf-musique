import type { Track } from '../types';
import { StatsData, dayKey, metaToTrack } from './stats';

/** Playlists intelligentes : construites automatiquement à partir des statistiques d'écoute. */
export interface SmartList {
  id: string;
  title: string; // texte français (traduit à l'affichage)
  desc: string;
  tracks: Track[];
}

const MIN_TRACKS = 3;
const MAX_TRACKS = 30;
const DAY = 86400000;

function topFrom(d: StatsData, secsById: Record<string, number>, filter?: (id: string) => boolean): Track[] {
  return Object.entries(secsById)
    .filter(([id]) => d.tracks[id] && (!filter || filter(id)))
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => metaToTrack(id, d.tracks[id]))
    .filter((t): t is Track => !!t)
    .slice(0, MAX_TRACKS);
}

function secsSince(d: StatsData, days: number, now: number): Record<string, number> {
  const from = dayKey(now - (days - 1) * DAY);
  const out: Record<string, number> = {};
  for (const [k, day] of Object.entries(d.days)) {
    if (k < from) continue;
    for (const [id, s] of Object.entries(day.t)) out[id] = (out[id] || 0) + s;
  }
  return out;
}

export function smartLists(d: StatsData, now = Date.now()): SmartList[] {
  const lists: SmartList[] = [
    { id: 'week', title: 'Tes titres de la semaine', desc: 'Ce que tu as le plus écouté ces 7 derniers jours.', tracks: topFrom(d, secsSince(d, 7, now)) },
    { id: 'month', title: 'Les plus écoutés ce mois-ci', desc: 'Ton top des 30 derniers jours.', tracks: topFrom(d, secsSince(d, 30, now)) },
    {
      id: 'alltime',
      title: 'Tes classiques',
      desc: 'Les titres que tu écoutes depuis toujours.',
      tracks: topFrom(d, Object.fromEntries(Object.entries(d.tracks).map(([id, m]) => [id, m.secs]))),
    },
    {
      id: 'rediscover',
      title: 'À redécouvrir',
      desc: "Des titres que tu adorais et que tu n'as pas écoutés depuis longtemps.",
      tracks: topFrom(
        d,
        Object.fromEntries(Object.entries(d.tracks).map(([id, m]) => [id, m.secs])),
        (id) => d.tracks[id].plays >= 2 && now - d.tracks[id].last > 45 * DAY
      ),
    },
  ];
  return lists.filter((l) => l.tracks.length >= MIN_TRACKS);
}
