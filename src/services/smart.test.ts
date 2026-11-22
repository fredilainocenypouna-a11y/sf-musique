import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const { recordListening, getStats } = await import('./stats');
const { smartLists } = await import('./smart');

const DAY = 86400000;
const now = new Date(2026, 9, 28, 12).getTime();
const yt = (n: number) => ({ id: `yt_v${String(n).padStart(10, '0')}`, title: `T${n}`, artist: `A${n % 3}`, source: 'youtube' as const, youtubeId: `v${String(n).padStart(10, '0')}`, duration: 200 });

test('rien à proposer sans historique', () => {
  assert.deepEqual(smartLists(getStats(), now), []);
});

test('listes selon la période, sans fichiers locaux, triées par temps écouté', () => {
  // récents : 5 titres cette semaine
  for (let i = 1; i <= 5; i++) recordListening(yt(i), 100 * i, now - DAY);
  // anciens aimés : 4 titres écoutés il y a 60 jours, plusieurs fois
  for (let i = 10; i < 14; i++) recordListening(yt(i), 40, now - 60 * DAY); // 1re écoute
  for (let i = 10; i < 14; i++) recordListening(yt(i), 400, now - 59 * DAY); // 2e écoute, plus tard
  recordListening({ id: 'loc_1', title: 'Fichier', artist: 'X', source: 'local', duration: 100 }, 9999, now - DAY);
  const lists = smartLists(getStats(), now);
  const by = Object.fromEntries(lists.map((l) => [l.id, l]));
  assert.ok(by.week && by.month && by.alltime);
  assert.equal(by.week.tracks[0].id, yt(5).id);
  assert.ok(!by.week.tracks.some((t) => t.id === 'loc_1'));
  assert.equal(by.week.tracks.length, 5);
  assert.ok(by.rediscover);
  assert.ok(by.rediscover.tracks.every((t) => Number(t.id.slice(4)) >= 10));
  assert.ok(lists.every((l) => l.tracks.length >= 3 && l.tracks.length <= 30));
});
