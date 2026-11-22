/**
 * Effets audio : égaliseur 10 bandes, visualiseur et fondu entre les titres.
 * L'égaliseur et le visualiseur passent par Web Audio et ne fonctionnent que pour les sons lus par l'application
 * (fichiers locaux, musique libre, podcasts, radios). YouTube joue dans son propre lecteur : on ne peut pas y toucher.
 * Rien n'est branché tant que l'utilisateur n'a pas activé l'égaliseur ou le visualiseur : par défaut, la lecture est inchangée.
 */

export const EQ_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const EQ_LABELS = ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
export const EQ_MAX = 12; // dB

export interface EqPreset {
  id: string;
  label: string;
  gains: number[];
}

export const EQ_PRESETS: EqPreset[] = [
  { id: 'flat', label: 'Plat', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'bass', label: 'Basses renforcées', gains: [6, 5, 4, 2, 0, 0, 0, 0, 0, 0] },
  { id: 'treble', label: 'Aigus renforcés', gains: [0, 0, 0, 0, 0, 1, 3, 5, 6, 6] },
  { id: 'voice', label: 'Voix', gains: [-2, -2, -1, 1, 3, 4, 4, 2, 0, -1] },
  { id: 'rock', label: 'Rock', gains: [5, 4, 2, -1, -2, -1, 2, 4, 5, 5] },
  { id: 'pop', label: 'Pop', gains: [-1, 1, 3, 4, 3, 0, -1, -1, 1, 2] },
  { id: 'classical', label: 'Classique', gains: [4, 3, 2, 1, -1, -1, 0, 2, 3, 4] },
  { id: 'jazz', label: 'Jazz', gains: [3, 2, 1, 2, -1, -1, 0, 1, 2, 3] },
  { id: 'electro', label: 'Électro', gains: [6, 5, 2, 0, -2, 2, 1, 2, 5, 6] },
  { id: 'night', label: 'Écoute à faible volume', gains: [4, 3, 1, 0, 0, 0, 0, 1, 3, 4] },
];

export interface FxPrefs {
  eq: { on: boolean; preset: string; gains: number[]; preamp: number };
  fade: { on: boolean; secs: number };
  viz: { on: boolean; style: 'bars' | 'wave' | 'circle' };
}

export const defaultFx = (): FxPrefs => ({
  eq: { on: false, preset: 'flat', gains: EQ_PRESETS[0].gains.slice(), preamp: 0 },
  fade: { on: false, secs: 4 },
  viz: { on: false, style: 'bars' },
});

const clamp = (v: unknown, lo: number, hi: number, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

export function sanitizeFx(raw: any): FxPrefs {
  const d = defaultFx();
  if (!raw || typeof raw !== 'object') return d;
  const e = raw.eq || {};
  const gains = Array.isArray(e.gains) && e.gains.length === EQ_FREQS.length ? e.gains.map((g: unknown) => clamp(g, -EQ_MAX, EQ_MAX)) : d.eq.gains;
  const preset = EQ_PRESETS.some((p) => p.id === e.preset) || e.preset === 'custom' ? e.preset : 'flat';
  const style = ['bars', 'wave', 'circle'].includes(raw.viz?.style) ? raw.viz.style : 'bars';
  return {
    eq: { on: e.on === true, preset, gains, preamp: clamp(e.preamp, -EQ_MAX, EQ_MAX) },
    fade: { on: raw.fade?.on === true, secs: Math.round(clamp(raw.fade?.secs, 1, 12, 4)) },
    viz: { on: raw.viz?.on === true, style },
  };
}

/** Le préréglage qui correspond exactement à ces réglages, sinon « custom ». */
export function presetFor(gains: number[]): string {
  return EQ_PRESETS.find((p) => p.gains.every((g, i) => g === gains[i]))?.id ?? 'custom';
}

// ---------- Réglages enregistrés ----------
const KEY = 'sf_fx_v1';
let prefs: FxPrefs | null = null;
const listeners = new Set<() => void>();

export function getFx(): FxPrefs {
  if (prefs) return prefs;
  try {
    prefs = sanitizeFx(JSON.parse(localStorage.getItem(KEY) || 'null'));
  } catch {
    prefs = defaultFx();
  }
  return prefs;
}

export function updateFx(patch: { eq?: Partial<FxPrefs['eq']>; fade?: Partial<FxPrefs['fade']>; viz?: Partial<FxPrefs['viz']> }): FxPrefs {
  const cur = getFx();
  prefs = sanitizeFx({ eq: { ...cur.eq, ...patch.eq }, fade: { ...cur.fade, ...patch.fade }, viz: { ...cur.viz, ...patch.viz } });
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
  applyEq();
  listeners.forEach((l) => l());
  return prefs;
}

export function subscribeFx(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export const exportFx = (): FxPrefs => JSON.parse(JSON.stringify(getFx()));
export function restoreFx(raw: unknown): void {
  const f = sanitizeFx(raw);
  updateFx({ eq: f.eq, fade: f.fade, viz: f.viz });
}

// ---------- Graphe Web Audio ----------
interface Graph {
  ctx: AudioContext;
  el: HTMLAudioElement;
  preamp: GainNode;
  filters: BiquadFilterNode[];
  analyser: AnalyserNode;
}
let graph: Graph | null = null;
let failed = false;

export const isGraphAttached = () => !!graph;
export const getAnalyser = (): AnalyserNode | null => graph?.analyser ?? null;
export const fxSupported = () => typeof window !== 'undefined' && !!((window as any).AudioContext || (window as any).webkitAudioContext) && !failed;

function applyEq() {
  if (!graph) return;
  const { eq } = getFx();
  graph.filters.forEach((f, i) => {
    f.gain.value = eq.on ? eq.gains[i] : 0;
  });
  // Le pré-gain évite la saturation quand on remonte beaucoup de bandes
  const maxBoost = eq.on ? Math.max(0, ...eq.gains) : 0;
  graph.preamp.gain.value = Math.pow(10, ((eq.on ? eq.preamp : 0) - maxBoost * 0.5) / 20);
}

/** Branche l'élément audio sur le graphe (une seule fois par élément). Renvoie false si ce n'est pas possible. */
export function ensureGraph(el: HTMLAudioElement): boolean {
  if (graph) return graph.el === el;
  if (!fxSupported()) return false;
  try {
    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
    const ctx: AudioContext = new Ctx();
    const src = ctx.createMediaElementSource(el);
    const preamp = ctx.createGain();
    const filters = EQ_FREQS.map((f, i) => {
      const b = ctx.createBiquadFilter();
      b.type = i === 0 ? 'lowshelf' : i === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
      b.frequency.value = f;
      b.Q.value = 1.0;
      return b;
    });
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.8;
    let node: AudioNode = src;
    node.connect(preamp);
    node = preamp;
    for (const f of filters) {
      node.connect(f);
      node = f;
    }
    node.connect(analyser);
    analyser.connect(ctx.destination);
    graph = { ctx, el, preamp, filters, analyser };
    applyEq();
    void ctx.resume().catch(() => {});
    return true;
  } catch {
    failed = true;
    graph = null;
    return false;
  }
}

/** Faut-il passer par Web Audio pour le prochain son ? (égaliseur ou visualiseur activés, ou déjà branché) */
export const fxWanted = () => !!graph || getFx().eq.on || getFx().viz.on;

/**
 * À appeler juste avant de donner une nouvelle source à l'élément audio.
 * Si les effets sont voulus, on branche le graphe et on autorise la lecture « cross-origin » (nécessaire à Web Audio).
 */
export function prepareAudioElement(el: HTMLAudioElement | null): void {
  if (!el) return;
  if (graph && graph.el === el) {
    el.crossOrigin = 'anonymous';
    void graph.ctx.resume().catch(() => {});
    return;
  }
  if (getFx().eq.on || getFx().viz.on) {
    el.crossOrigin = 'anonymous';
    ensureGraph(el);
  }
}

/**
 * Active les effets pendant qu'un son est déjà en cours : on branche le graphe puis on recharge la même source
 * à la même position (nécessaire pour que le navigateur la relise en mode « cross-origin »).
 */
export function attachNow(el: HTMLAudioElement | null): boolean {
  if (!el || !fxSupported()) return false;
  if (graph) return graph.el === el;
  const src = el.currentSrc || el.getAttribute('src') || '';
  const t = el.currentTime;
  const wasPlaying = !el.paused;
  el.crossOrigin = 'anonymous';
  if (!ensureGraph(el)) {
    el.crossOrigin = null;
    return false;
  }
  if (src) {
    el.src = src;
    el.addEventListener(
      'loadedmetadata',
      () => {
        if (isFinite(el.duration) && t > 0) el.currentTime = t;
        if (wasPlaying) el.play().catch(() => {});
      },
      { once: true }
    );
    el.load();
  }
  return true;
}

// ---------- Fondu entre les titres ----------
/**
 * Coefficient de volume (0 à 1) selon la position dans le titre : montée au début, descente à la fin.
 * Pas de fondu pour les directs, les durées inconnues ou les titres trop courts.
 */
export function fadeMultiplier(pos: number, dur: number, secs: number): number {
  if (!isFinite(pos) || !isFinite(dur) || dur <= secs * 3 || dur > 6 * 3600 || secs <= 0) return 1;
  const up = Math.min(1, pos / secs);
  const down = Math.min(1, Math.max(0, (dur - pos) / secs));
  return Math.max(0, Math.min(1, Math.min(up, down)));
}
