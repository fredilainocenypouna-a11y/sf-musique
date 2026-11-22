/**
 * Veille des nouveaux épisodes de podcasts.
 * Tant que l'application est ouverte, les abonnements sont vérifiés au démarrage puis toutes les 30 minutes,
 * et au retour de la connexion Internet. Une notification Windows est envoyée si l'utilisateur l'a activée.
 * Application fermée : aucune vérification (une application ne peut pas surveiller en étant fermée).
 */
import { getSubscriptions, refreshSubscriptions, unseenCounts } from './podcasts';
import { t, tn } from '../i18n';

export interface NewsItem {
  id: string;
  title: string;
  count: number;
}
export interface PodcastNews {
  total: number;
  items: NewsItem[];
  checkedAt: number;
}

const NOTIFY_KEY = 'sf_pod_notify_v1';
const NOTIFIED_KEY = 'sf_pod_notified_v1';
const CHECKED_KEY = 'sf_pod_checked_v1';
export const CHECK_EVERY = 30 * 60 * 1000;

const readJson = <T,>(k: string, d: T): T => {
  try {
    const r = localStorage.getItem(k);
    return r ? (JSON.parse(r) as T) : d;
  } catch {
    return d;
  }
};
const writeJson = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    // ignore
  }
};

/** Quels podcasts méritent une notification ? Seulement ceux dont le nombre de nouveautés a AUGMENTÉ depuis la dernière notification. */
export function diffToNotify(
  notified: Record<string, number>,
  counts: Record<string, number>,
  titles: Record<string, string>
): { toNotify: NewsItem[]; next: Record<string, number> } {
  const toNotify: NewsItem[] = [];
  const next: Record<string, number> = {};
  for (const [id, n] of Object.entries(counts)) {
    if (!(n > 0)) continue;
    next[id] = n;
    if (n > (notified[id] || 0)) toNotify.push({ id, title: titles[id] || t('Podcast'), count: n - (notified[id] || 0) });
  }
  return { toNotify, next }; // un podcast sans nouveauté disparaît de `next` : le prochain épisode sera de nouveau annoncé
}

export function buildNews(counts: Record<string, number>, now = Date.now()): PodcastNews {
  const titles: Record<string, string> = {};
  for (const s of getSubscriptions()) titles[s.id] = s.title;
  const items = Object.entries(counts)
    .filter(([id, n]) => n > 0 && titles[id])
    .map(([id, count]) => ({ id, title: titles[id], count }))
    .sort((a, b) => b.count - a.count);
  return { total: items.reduce((a, b) => a + b.count, 0), items, checkedAt: now };
}

export const getUnseenTotal = (): number => Object.values(unseenCounts()).reduce((a, b) => a + b, 0);
export const lastChecked = (): number => Number(readJson<number>(CHECKED_KEY, 0)) || 0;

export type NotifyState = 'on' | 'off' | 'denied' | 'unsupported';
export function notifyState(): NotifyState {
  if (typeof Notification === 'undefined') return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return readJson<string>(NOTIFY_KEY, 'off') === 'on' && Notification.permission === 'granted' ? 'on' : 'off';
}

/** Active ou coupe les notifications. Active = demande l'autorisation à Windows si besoin. */
export async function setNotifications(on: boolean): Promise<NotifyState> {
  if (typeof Notification === 'undefined') return 'unsupported';
  if (!on) {
    writeJson(NOTIFY_KEY, 'off');
    return 'off';
  }
  let perm = Notification.permission;
  if (perm === 'default') perm = await Notification.requestPermission();
  if (perm !== 'granted') return 'denied';
  writeJson(NOTIFY_KEY, 'on');
  return 'on';
}

function show(items: NewsItem[]) {
  try {
    const total = items.reduce((a, b) => a + b.count, 0);
    const names = items.slice(0, 3).map((i) => i.title).join(', ') + (items.length > 3 ? '…' : '');
    const n = new Notification('SF Musique', { body: `${tn(total, '{n} nouvel épisode', '{n} nouveaux épisodes')} · ${names}`, tag: 'sf-podcasts' });
    n.onclick = () => {
      window.focus();
      window.dispatchEvent(new CustomEvent('sf_open_podcasts'));
      n.close();
    };
  } catch {
    // les notifications peuvent être bloquées par Windows : sans gravité
  }
}

/** Vérifie les abonnements maintenant. */
export async function checkNow(): Promise<PodcastNews> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return buildNews(unseenCounts());
  const counts = await refreshSubscriptions({ force: true });
  writeJson(CHECKED_KEY, Date.now());
  const news = buildNews(counts);
  const titles = Object.fromEntries(news.items.map((i) => [i.id, i.title]));
  const { toNotify, next } = diffToNotify(readJson<Record<string, number>>(NOTIFIED_KEY, {}), counts, titles);
  writeJson(NOTIFIED_KEY, next);
  if (toNotify.length > 0 && notifyState() === 'on') show(toNotify);
  try {
    window.dispatchEvent(new CustomEvent('sf_podcast_news', { detail: news }));
  } catch {
    // hors navigateur
  }
  return news;
}

/** Démarre la veille. Renvoie une fonction qui l'arrête. */
export function startPodcastWatcher(opts: { firstDelayMs?: number; everyMs?: number } = {}): () => void {
  let stopped = false;
  let running = false;
  const run = async () => {
    if (stopped || running || getSubscriptions().length === 0) return;
    running = true;
    try {
      await checkNow();
    } catch {
      // réseau indisponible : on réessaiera
    } finally {
      running = false;
    }
  };
  const first = window.setTimeout(run, opts.firstDelayMs ?? 8000);
  const iv = window.setInterval(run, opts.everyMs ?? CHECK_EVERY);
  const onOnline = () => void run();
  const onVisible = () => {
    if (document.visibilityState === 'visible' && Date.now() - lastChecked() > CHECK_EVERY / 2) void run();
  };
  window.addEventListener('online', onOnline);
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    stopped = true;
    window.clearTimeout(first);
    window.clearInterval(iv);
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
