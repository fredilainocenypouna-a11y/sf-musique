import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const fx = await import('./audioFx');

test('préréglages : 10 bandes, dans les limites, identifiants uniques', () => {
  assert.equal(new Set(fx.EQ_PRESETS.map((p) => p.id)).size, fx.EQ_PRESETS.length);
  for (const p of fx.EQ_PRESETS) {
    assert.equal(p.gains.length, 10, p.id);
    assert.ok(p.gains.every((g) => Math.abs(g) <= fx.EQ_MAX), p.id);
  }
  assert.equal(fx.EQ_FREQS.length, 10);
  assert.equal(fx.EQ_LABELS.length, 10);
});

test('sanitizeFx nettoie les données abîmées', () => {
  assert.deepEqual(fx.sanitizeFx(null), fx.defaultFx());
  const f = fx.sanitizeFx({ eq: { on: 'oui', preset: 'hack', gains: [99, -99, 'x', 0, 0, 0, 0, 0, 0, 0], preamp: 500 }, fade: { on: true, secs: 99 }, viz: { on: true, style: 'cube' } });
  assert.equal(f.eq.on, false);
  assert.equal(f.eq.preset, 'flat');
  assert.equal(f.eq.gains[0], 12);
  assert.equal(f.eq.gains[1], -12);
  assert.equal(f.eq.gains[2], 0);
  assert.equal(f.eq.preamp, 12);
  assert.equal(f.fade.secs, 12);
  assert.equal(f.viz.style, 'bars');
  assert.equal(fx.sanitizeFx({ eq: { gains: [1, 2, 3] } }).eq.gains.length, 10);
});

test('réglages enregistrés et relus', () => {
  fx.updateFx({ eq: { on: true, gains: fx.EQ_PRESETS[4].gains.slice(), preset: 'rock' }, fade: { on: true, secs: 6 } });
  const saved = JSON.parse(mem.get('sf_fx_v1')!);
  assert.equal(saved.eq.preset, 'rock');
  assert.equal(saved.fade.secs, 6);
  assert.equal(fx.getFx().eq.on, true);
  assert.equal(fx.presetFor(fx.EQ_PRESETS[3].gains), 'voice');
  assert.equal(fx.presetFor([1, 1, 1, 1, 1, 1, 1, 1, 1, 1]), 'custom');
  let n = 0;
  const off = fx.subscribeFx(() => n++);
  fx.updateFx({ viz: { on: true } });
  off();
  fx.updateFx({ viz: { on: false } });
  assert.equal(n, 1);
});

test('sauvegarde / restauration des effets', () => {
  fx.updateFx({ fade: { on: false } });
  const backup = fx.exportFx();
  backup.fade = { on: true, secs: 9 };
  fx.restoreFx(backup);
  assert.equal(fx.getFx().fade.secs, 9);
  fx.restoreFx('n\'importe quoi');
  assert.equal(fx.getFx().eq.on, false);
});

test('sans Web Audio (ici), rien ne se branche et rien ne casse', () => {
  assert.equal(fx.fxSupported(), false);
  assert.equal(fx.ensureGraph({} as any), false);
  assert.equal(fx.attachNow({} as any), false);
  fx.prepareAudioElement(null);
  assert.equal(fx.getAnalyser(), null);
});

test('fondu : montée, descente, cas sans fondu', () => {
  assert.equal(fx.fadeMultiplier(0, 200, 4), 0);
  assert.equal(fx.fadeMultiplier(2, 200, 4), 0.5);
  assert.equal(fx.fadeMultiplier(100, 200, 4), 1);
  assert.equal(fx.fadeMultiplier(198, 200, 4), 0.5);
  assert.equal(fx.fadeMultiplier(200, 200, 4), 0);
  assert.equal(fx.fadeMultiplier(1, 10, 4), 1); // titre trop court
  assert.equal(fx.fadeMultiplier(5, Infinity, 4), 1); // direct
  assert.equal(fx.fadeMultiplier(5, NaN, 4), 1);
});
