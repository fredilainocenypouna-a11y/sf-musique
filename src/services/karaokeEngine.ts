/**
 * Moteur de notation du karaoké : mesure réelle du micro, sans valeur inventée.
 *
 * Ce que le score mesure (et seulement cela) :
 *  - la PRÉSENCE : la voix est-elle là pendant les paroles ? (pas pendant les passages instrumentaux)
 *  - le TIMING : la voix démarre-t-elle à peu près quand la ligne commence ?
 *  - la STABILITÉ : les notes tenues restent-elles stables (voix chantée, pas du bruit ni de la parole hachée) ?
 * Il ne compare PAS la voix à la mélodie d'origine (on n'a pas la partition) : on ne parle donc jamais de « justesse ».
 *
 * Tout ce fichier est du calcul pur : il se teste avec des signaux fabriqués, sans micro.
 */

// ---------- Mesures sur un bloc de son ----------

/** Niveau du signal en dBFS (0 = maximum, -100 = silence). */
export function rmsDb(buf: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
  const rms = Math.sqrt(sum / Math.max(1, buf.length));
  return rms < 1e-5 ? -100 : 20 * Math.log10(rms);
}

export interface PitchResult {
  freq: number; // Hz, -1 si aucune hauteur nette
  confidence: number; // 0 à 1 : 1 = son très périodique (voix chantée), proche de 0 = bruit
}

/**
 * Détection de la hauteur par l'algorithme YIN (de Cheveigné & Kawahara, 2002).
 * Plus fiable que l'autocorrélation simple : peu d'erreurs d'octave, et une vraie mesure de confiance.
 */
export function detectPitch(buf: Float32Array, sampleRate: number, minHz = 70, maxHz = 1000, threshold = 0.15): PitchResult {
  const tauMin = Math.max(2, Math.floor(sampleRate / maxHz));
  const tauMax = Math.min(Math.floor(sampleRate / minHz), Math.floor(buf.length / 2));
  if (tauMax <= tauMin + 2) return { freq: -1, confidence: 0 };
  const W = buf.length - tauMax;

  const cmnd = new Float32Array(tauMax + 1);
  cmnd[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    let d = 0;
    for (let j = 0; j < W; j++) {
      const diff = buf[j] - buf[j + tau];
      d += diff * diff;
    }
    running += d;
    cmnd[tau] = running === 0 ? 1 : (d * tau) / running;
  }

  let tau = -1;
  for (let t = tauMin; t <= tauMax; t++) {
    if (cmnd[t] < threshold) {
      while (t + 1 <= tauMax && cmnd[t + 1] < cmnd[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau === -1) {
    let best = tauMin;
    for (let t = tauMin; t <= tauMax; t++) if (cmnd[t] < cmnd[best]) best = t;
    if (cmnd[best] > 0.4) return { freq: -1, confidence: Math.max(0, 1 - cmnd[best]) };
    tau = best;
  }

  // Interpolation parabolique pour affiner la période
  let better = tau;
  if (tau > 1 && tau < tauMax) {
    const s0 = cmnd[tau - 1];
    const s1 = cmnd[tau];
    const s2 = cmnd[tau + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (denom !== 0) better = tau + (s2 - s0) / denom;
  }
  return { freq: sampleRate / better, confidence: Math.max(0, Math.min(1, 1 - cmnd[tau])) };
}

// ---------- Étalonnage du micro ----------

/** Collecte le bruit de fond pendant l'étalonnage et en déduit un seuil de détection de la voix. */
export class NoiseCalibration {
  private frames: number[] = [];
  add(db: number) {
    this.frames.push(db);
  }
  get count() {
    return this.frames.length;
  }
  /** Seuil en dBFS : bruit de fond (90e percentile) + 10 dB, jamais sous -55 ni au-dessus de -28. */
  threshold(): number {
    if (this.frames.length === 0) return -45;
    const sorted = this.frames.slice().sort((a, b) => a - b);
    const floor = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))];
    return Math.max(-55, Math.min(-28, floor + 10));
  }
  floor(): number {
    if (this.frames.length === 0) return -100;
    const sorted = this.frames.slice().sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }
}

export interface FrameAnalysis {
  db: number;
  level: number; // 0 à 1, pour la jauge
  freq: number;
  confidence: number;
  voicedRaw: boolean;
}

/** Analyse un bloc du micro. `thresholdDb` vient de l'étalonnage. */
export function analyseFrame(buf: Float32Array, sampleRate: number, thresholdDb: number): FrameAnalysis {
  const db = rmsDb(buf);
  const level = Math.max(0, Math.min(1, (db - (thresholdDb - 6)) / 36));
  // On ne cherche la hauteur que si le son dépasse le bruit de fond (économie de calcul)
  if (db < thresholdDb) return { db, level, freq: -1, confidence: 0, voicedRaw: false };
  const p = detectPitch(buf, sampleRate);
  const voicedRaw = p.freq >= 70 && p.freq <= 1000 && p.confidence >= 0.8;
  return { db, level, freq: p.freq, confidence: p.confidence, voicedRaw };
}

/** Évite les clignotements : la voix s'allume après 60 ms, s'éteint après 200 ms de silence. */
export class VoiceGate {
  private on = false;
  private acc = 0;
  constructor(private onMs = 60, private offMs = 200) {}
  update(raw: boolean, dtMs: number): boolean {
    if (raw === this.on) {
      this.acc = 0;
      return this.on;
    }
    this.acc += dtMs;
    if (this.acc >= (raw ? this.onMs : this.offMs)) {
      this.on = raw;
      this.acc = 0;
    }
    return this.on;
  }
  reset() {
    this.on = false;
    this.acc = 0;
  }
}

// ---------- Score d'une prestation ----------

export interface SessionLine {
  time: number; // début de la ligne, en secondes
}

export interface ScoreSnapshot {
  score: number | null; // 0 à 100, null tant qu'il n'y a pas assez de matière
  presence: number; // 0 à 1
  timing: number | null; // 0 à 1, null si les paroles ne sont pas synchronisées
  stability: number; // 0 à 1
  linesSung: number;
  linesTotal: number;
  voicedSeconds: number;
  scoredSeconds: number;
  synced: boolean;
  noVoice: boolean; // aucune voix détectée : on n'invente pas de note
}

interface LineStat {
  start: number;
  end: number;
  windowTime: number;
  voicedTime: number;
  firstVoicedDelay: number | null;
  stablePairs: number;
  totalPairs: number;
  lastFreq: number;
}

const MAX_LINE_SECONDS = 8;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export class ScoreSession {
  private lines: LineStat[] = [];
  private synced: boolean;
  private freeStat: LineStat; // mode sans paroles synchronisées : toute la chanson est une seule fenêtre
  private totalVoiced = 0;
  private totalScored = 0;

  constructor(lines: SessionLine[]) {
    const sorted = lines.map((l) => l.time).filter((t) => Number.isFinite(t) && t >= 0).sort((a, b) => a - b);
    this.synced = sorted.length >= 2;
    this.lines = sorted.map((start, i) => ({
      start,
      end: Math.min(i + 1 < sorted.length ? sorted[i + 1] : start + 6, start + MAX_LINE_SECONDS),
      windowTime: 0,
      voicedTime: 0,
      firstVoicedDelay: null,
      stablePairs: 0,
      totalPairs: 0,
      lastFreq: -1,
    }));
    this.freeStat = { start: 0, end: Infinity, windowTime: 0, voicedTime: 0, firstVoicedDelay: null, stablePairs: 0, totalPairs: 0, lastFreq: -1 };
  }

  /** `songTime` : position dans la chanson (secondes). `dt` : durée représentée par ce bloc (secondes). */
  addFrame(songTime: number, voiced: boolean, freq: number, dt: number): void {
    if (!(dt > 0) || !Number.isFinite(songTime)) return;
    let stat: LineStat | undefined;
    if (this.synced) stat = this.lines.find((l) => songTime >= l.start && songTime < l.end);
    else stat = this.freeStat;
    if (!stat) return; // passage instrumental : ni crédit ni pénalité

    stat.windowTime += dt;
    this.totalScored += dt;
    if (voiced) {
      stat.voicedTime += dt;
      this.totalVoiced += dt;
      if (stat.firstVoicedDelay === null) stat.firstVoicedDelay = Math.max(0, songTime - stat.start);
      if (freq > 0 && stat.lastFreq > 0) {
        stat.totalPairs++;
        if (Math.abs(12 * Math.log2(freq / stat.lastFreq)) <= 1.0) stat.stablePairs++;
      }
      stat.lastFreq = freq > 0 ? freq : stat.lastFreq;
    } else {
      stat.lastFreq = -1; // la hauteur « repart de zéro » après un silence
    }
  }

  private lineScores(l: LineStat, songTimeDone: boolean) {
    const presenceTarget = this.synced ? 0.55 : 0.45;
    const presence = clamp01(l.voicedTime / Math.max(0.001, l.windowTime) / presenceTarget);
    let timing: number | null = null;
    if (this.synced) {
      if (l.firstVoicedDelay !== null) {
        const d = l.firstVoicedDelay;
        timing = d <= 0.9 ? 1 : clamp01(1 - (d - 0.9) / 1.6);
      } else {
        // Pas de voix : on ne pénalise le timing qu'une fois la ligne bien entamée
        timing = songTimeDone || l.windowTime > 1.5 ? 0 : 1;
      }
    }
    const stability = l.totalPairs >= 6 ? clamp01((l.stablePairs / l.totalPairs - 0.55) / 0.35) : 0;
    return { presence, timing, stability };
  }

  private build(final: boolean): ScoreSnapshot {
    const stats = this.synced ? this.lines.filter((l) => l.windowTime > 0) : this.freeStat.windowTime > 0 ? [this.freeStat] : [];
    const base: ScoreSnapshot = {
      score: null,
      presence: 0,
      timing: this.synced ? 0 : null,
      stability: 0,
      linesSung: this.lines.filter((l) => l.voicedTime / Math.max(0.001, l.windowTime) >= 0.2).length,
      linesTotal: this.lines.length,
      voicedSeconds: this.totalVoiced,
      scoredSeconds: this.totalScored,
      synced: this.synced,
      noVoice: false,
    };
    const minScored = this.synced ? 3 : 5;
    if (this.totalScored < minScored) return base;

    if (this.totalVoiced < 2.5) {
      // On ne note pas le silence : aucune voix, aucune note inventée
      return { ...base, score: final ? 0 : 0, noVoice: true };
    }

    let w = 0;
    let presence = 0;
    let timing = 0;
    let stability = 0;
    let timingW = 0;
    for (const l of stats) {
      const s = this.lineScores(l, final);
      w += l.windowTime;
      presence += s.presence * l.windowTime;
      stability += s.stability * l.windowTime;
      if (s.timing !== null) {
        timing += s.timing * l.windowTime;
        timingW += l.windowTime;
      }
    }
    presence /= w;
    stability /= w;
    const timingAvg = this.synced && timingW > 0 ? timing / timingW : null;
    const raw = this.synced ? 0.5 * presence + 0.25 * (timingAvg ?? 0) + 0.25 * stability : 0.65 * presence + 0.35 * stability;
    return { ...base, score: Math.round(raw * 100), presence, timing: timingAvg, stability };
  }

  /** Score en direct (peut être null au tout début). */
  snapshot(): ScoreSnapshot {
    return this.build(false);
  }
  /** Score final : les lignes sans voix comptent alors pleinement. */
  finish(): ScoreSnapshot {
    return this.build(true);
  }
}
