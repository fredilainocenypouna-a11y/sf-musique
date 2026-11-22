import { test } from 'node:test';
import assert from 'node:assert';
import { rmsDb, detectPitch, analyseFrame, NoiseCalibration, VoiceGate, ScoreSession } from '../services/karaokeEngine';

const SR = 44100;
const N = 2048;

// Générateurs de signaux (déterministes)
let seed = 12345;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
const tone = (f: number, amp = 0.2, harmonics = [1], phase = 0) => {
  const b = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let v = 0;
    harmonics.forEach((h, k) => (v += (Math.sin((2 * Math.PI * f * (k + 1) * (i + phase)) / SR) * h) / (k + 1)));
    b[i] = v * amp;
  }
  return b;
};
const noise = (amp: number) => Float32Array.from({ length: N }, () => rand() * amp);
const silence = () => noise(0.0003);

test('niveau sonore : silence très bas, voix forte plus haute', () => {
  assert.ok(rmsDb(silence()) < -60);
  assert.ok(rmsDb(tone(220, 0.3)) > -20);
  assert.strictEqual(rmsDb(new Float32Array(N)), -100);
});

test('hauteur : sinusoïdes à 110, 220, 440 et 880 Hz à ±1,5 %', () => {
  for (const f of [110, 220, 440, 880]) {
    const r = detectPitch(tone(f), SR);
    assert.ok(Math.abs(r.freq - f) / f < 0.015, `${f} Hz attendu, ${r.freq.toFixed(1)} trouvé`);
    assert.ok(r.confidence > 0.9, `confiance ${r.confidence}`);
  }
});

test('hauteur : une voix riche en harmoniques garde sa note fondamentale (pas d’erreur d’octave)', () => {
  const voice = tone(196, 0.25, [1, 0.8, 0.6, 0.4, 0.3]);
  const r = detectPitch(voice, SR);
  assert.ok(Math.abs(r.freq - 196) / 196 < 0.02, `196 Hz attendu, ${r.freq.toFixed(1)} trouvé`);
});

test('bruit : jamais pris pour une voix, même fort', () => {
  for (let k = 0; k < 10; k++) {
    const r = analyseFrame(noise(0.3), SR, -40);
    assert.strictEqual(r.voicedRaw, false, `bruit pris pour voix (confiance ${r.confidence})`);
  }
});

test('silence : sous le seuil, aucune analyse de hauteur', () => {
  const r = analyseFrame(silence(), SR, -45);
  assert.strictEqual(r.voicedRaw, false);
  assert.ok(r.level < 0.05, `jauge ${r.level}`);
});

test('voix chantée au-dessus du seuil : détectée, la jauge monte', () => {
  const r = analyseFrame(tone(262, 0.15, [1, 0.5, 0.3]), SR, -45);
  assert.strictEqual(r.voicedRaw, true);
  assert.ok(r.level > 0.5, `jauge ${r.level}`);
});

test('étalonnage : le seuil suit le bruit de fond, dans des bornes raisonnables', () => {
  const quiet = new NoiseCalibration();
  for (let i = 0; i < 50; i++) quiet.add(-70 + (i % 3));
  assert.strictEqual(quiet.threshold(), -55); // plancher
  const noisy = new NoiseCalibration();
  for (let i = 0; i < 50; i++) noisy.add(-38 + (i % 4));
  const t = noisy.threshold();
  assert.ok(t > -30 && t <= -28, `seuil ${t}`); // plafond : une voix normale doit rester détectable
  assert.strictEqual(new NoiseCalibration().threshold(), -45);
});

test('porte vocale : ni clignotement ni retard excessif', () => {
  const g = new VoiceGate(60, 200);
  assert.strictEqual(g.update(true, 40), false); // 40 ms : pas encore
  assert.strictEqual(g.update(true, 40), true); // 80 ms : allumé
  assert.strictEqual(g.update(false, 100), true); // coupure brève : reste allumé
  assert.strictEqual(g.update(true, 40), true);
  assert.strictEqual(g.update(false, 120), true);
  assert.strictEqual(g.update(false, 120), false); // 240 ms de silence : éteint
});

// ---- Simulation d'une prestation ----
const LINES = [0, 5, 10, 15, 20].map((time) => ({ time }));
/** Fait « chanter » entre `from` et `to` (voix stable) ; le reste est silence. */
function simulate(session: ScoreSession, opts: { sing: (t: number) => boolean; freq?: (t: number) => number; duration?: number }) {
  const dt = 0.04;
  for (let t = 0; t < (opts.duration ?? 25); t += dt) {
    const voiced = opts.sing(t);
    session.addFrame(t, voiced, voiced ? (opts.freq ? opts.freq(t) : 220) : -1, dt);
  }
}
// une note tenue qui change par paliers (comme une mélodie), pas de bruit
const melody = (t: number) => [220, 247, 262, 247][Math.floor(t / 0.6) % 4];
const singing = (offset = 0.3, len = 3.6) => (t: number) => {
  const local = t % 5;
  return local >= offset && local < offset + len;
};

test('chanter vraiment pendant les paroles → note élevée', () => {
  const s = new ScoreSession(LINES);
  simulate(s, { sing: singing(), freq: melody });
  const r = s.finish();
  assert.ok(r.score !== null && r.score >= 80, `note ${r.score}`);
  assert.strictEqual(r.noVoice, false);
  assert.ok(r.linesSung === 5);
});

test('silence complet → 0, jamais une note de politesse', () => {
  const s = new ScoreSession(LINES);
  simulate(s, { sing: () => false });
  const r = s.finish();
  assert.strictEqual(r.score, 0);
  assert.strictEqual(r.noVoice, true);
  const live = new ScoreSession(LINES);
  simulate(live, { sing: () => false, duration: 12 });
  assert.strictEqual(live.snapshot().score, 0); // en direct aussi : pas 50
});

test('au tout début : pas de note affichée tant qu’il n’y a rien à noter', () => {
  const s = new ScoreSession(LINES);
  simulate(s, { sing: () => false, duration: 1 });
  assert.strictEqual(s.snapshot().score, null);
});

test('chanter seulement 2 lignes sur 5 → note nettement plus basse', () => {
  const full = new ScoreSession(LINES);
  simulate(full, { sing: singing(), freq: melody });
  const part = new ScoreSession(LINES);
  simulate(part, { sing: (t) => t < 10 && singing()(t), freq: melody });
  const p = part.finish();
  assert.ok(p.score! < full.finish().score! - 25, `partiel ${p.score}`);
  assert.ok(p.linesSung === 2);
});

test('chanter pendant les passages instrumentaux ne rapporte rien', () => {
  const s = new ScoreSession([{ time: 0 }, { time: 20 }, { time: 40 }]); // lignes de 8 s max, longs trous
  // il chante de 10 s à 18 s (trou instrumental) : aucune fenêtre
  simulate(s, { sing: (t) => t >= 10 && t < 18, duration: 60 });
  const r = s.finish();
  assert.strictEqual(r.score, 0);
  assert.strictEqual(r.noVoice, true);
});

test('démarrer en retard fait baisser le timing', () => {
  const onTime = new ScoreSession(LINES);
  simulate(onTime, { sing: singing(0.3, 3.6), freq: melody });
  const late = new ScoreSession(LINES);
  simulate(late, { sing: singing(2.5, 2.4), freq: melody });
  const a = onTime.finish();
  const b = late.finish();
  assert.ok(b.timing! < a.timing! - 0.5, `timing ${b.timing} vs ${a.timing}`);
  assert.ok(b.score! < a.score!);
});

test('une voix qui saute dans tous les sens (parole hachée) est moins stable qu’un chant tenu', () => {
  const sung = new ScoreSession(LINES);
  simulate(sung, { sing: singing(), freq: melody });
  const jumpy = new ScoreSession(LINES);
  let k = 0;
  simulate(jumpy, { sing: singing(), freq: () => (k++ % 2 ? 150 : 300) }); // saute d'une octave à chaque bloc
  assert.ok(jumpy.finish().stability < 0.2);
  assert.ok(sung.finish().stability > 0.7);
});

test('paroles non synchronisées : on note la présence sur toute la chanson, sans timing', () => {
  const s = new ScoreSession([]);
  simulate(s, { sing: (t) => t % 6 < 3.5, freq: melody, duration: 30 });
  const r = s.finish();
  assert.strictEqual(r.synced, false);
  assert.strictEqual(r.timing, null);
  assert.ok(r.score! >= 70, `note ${r.score}`);
  const quiet = new ScoreSession([]);
  simulate(quiet, { sing: () => false, duration: 30 });
  assert.strictEqual(quiet.finish().score, 0);
});

test('données absurdes ignorées', () => {
  const s = new ScoreSession([{ time: NaN }, { time: -3 }, { time: 0 }, { time: 5 }]);
  s.addFrame(NaN, true, 200, 0.04);
  s.addFrame(1, true, 200, 0);
  s.addFrame(1, true, 200, -1);
  assert.strictEqual(s.snapshot().scoredSeconds, 0);
});
