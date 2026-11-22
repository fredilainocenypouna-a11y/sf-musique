import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const { recordListening, getStats } = await import('./stats');
const { yearRecap, yearsWithData, recapText } = await import('./recap');

const DAY = 86400000;
const at = (m: number, d: number) => new Date(2026, m - 1, d, 12).getTime();
const a = { id: 'yt_aaaaaaaaaaa', title: 'Titre A', artist: 'Artiste 1', source: 'youtube' as const, youtubeId: 'aaaaaaaaaaa', duration: 200 };
const b = { id: 'yt_bbbbbbbbbbb', title: 'Titre B', artist: 'Artiste 2', source: 'youtube' as const, youtubeId: 'bbbbbbbbbbb', duration: 200 };
const p = { id: 'pod_1', title: 'Épisode', artist: 'Podcast', source: 'podcast' as const, audioUrl: 'https://x.org/a.mp3', duration: 1000 };

test('récap d\'année : totaux, mois le plus actif, série la plus longue, classements', () => {
  // série de 3 jours en mars, 1 jour isolé en juin, une écoute en 2025
  for (const d of [1, 2, 3]) recordListening(a, 600, at(3, d));
  recordListening(b, 300, at(3, 2));
  recordListening(p, 200, at(6, 10));
  recordListening(a, 999, new Date(2025, 11, 31, 12).getTime());
  assert.deepEqual(yearsWithData(getStats()), [2026, 2025]);
  const r = yearRecap(getStats(), 2026);
  assert.equal(r.totalSecs, 1800 + 300 + 200);
  assert.equal(r.activeDays, 4);
  assert.equal(r.longestStreak, 3);
  assert.equal(r.busiestMonth?.month, 3);
  assert.equal(r.topTracks[0].id, a.id);
  assert.equal(r.topArtists[0].name, 'Artiste 1');
  assert.equal(r.topSource?.source, 'youtube');
  assert.equal(yearRecap(getStats(), 2024).totalSecs, 0);
  assert.equal(yearRecap(getStats(), 2024).busiestMonth, null);
});

test('texte du récap', () => {
  const r = yearRecap(getStats(), 2026);
  const txt = recapText(r, { title: 'Mon année', total: 'Temps', days: 'Jours', streak: 'Série', tracks: 'Titres', artists: 'Artistes', month: 'Mois', months: ['janv', 'févr', 'mars'] });
  assert.match(txt, /^Mon année 2026/);
  assert.match(txt, /Mois : mars/);
  assert.match(txt, /1\. Artiste 1/);
  assert.match(txt, /1\. Titre A — Artiste 1/);
});
