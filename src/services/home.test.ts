import test from 'node:test';
import assert from 'node:assert/strict';
import { dailySeed, seededShuffle, greetingFor, pickPhrase, buildHeroSlides, buildDailyMix } from './home';

const mk = (id: string, source: any = 'youtube') => ({ id, title: id, artist: 'A', duration: 100, source } as any);
const curated = ['c1', 'c2', 'c3', 'c4', 'c5'].map((i) => mk(i));
const trending = ['t1', 't2', 't3'].map((i) => mk(i, 'jamendo'));
const favorites = [mk('f1'), mk('f2'), mk('loc', 'local')];
const recents = [mk('loc', 'local'), mk('r1'), mk('f1')];

test('le mélange du jour est stable, différent d\'un jour à l\'autre', () => {
  const a = seededShuffle(curated, 20261028).map((t) => t.id);
  assert.deepEqual(a, seededShuffle(curated, 20261028).map((t) => t.id));
  assert.notDeepEqual(a, seededShuffle(curated, 20261029).map((t) => t.id));
  assert.deepEqual(seededShuffle(curated, 1).map((t) => t.id).sort(), ['c1', 'c2', 'c3', 'c4', 'c5']);
  assert.equal(dailySeed(new Date(2026, 9, 28)), 20261028);
});

test('salutation selon l\'heure', () => {
  assert.equal(greetingFor(3), 'Bonne nuit');
  assert.equal(greetingFor(9), 'Bonjour');
  assert.equal(greetingFor(15), 'Bon après-midi');
  assert.equal(greetingFor(21), 'Bonsoir');
  assert.ok(pickPhrase(1).length > 5);
});

test('le défilé du haut : varié, sans doublon, sans fichier local, 5 maximum', () => {
  const s = buildHeroSlides({ recents, favorites, curated, trending }, 7);
  const ids = s.map((x) => x.track.id);
  assert.ok(s.length <= 5 && s.length >= 3);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(!ids.includes('loc'));
  assert.equal(s[0].track.id, 'r1'); // reprendre : le dernier titre lisible
  assert.ok(s.some((x) => x.track.source === 'jamendo'));
});

test('sans historique ni réseau, il reste toujours de quoi afficher', () => {
  const s = buildHeroSlides({ recents: [], favorites: [], curated, trending: [] }, 3);
  assert.ok(s.length >= 2);
  assert.ok(buildDailyMix({ recents: [], favorites: [], curated, trending: [] }, 3).length > 0);
  assert.deepEqual(buildDailyMix({ recents: [], favorites: [], curated: [], trending: [] }, 3), []);
});

test('le mix du jour mélange les sources sans doublon', () => {
  const m = buildDailyMix({ recents, favorites, curated, trending }, 5, 8);
  const ids = m.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(!ids.includes('loc'));
  assert.ok(ids.some((i) => i.startsWith('t')) && ids.some((i) => i.startsWith('c')) && ids.some((i) => i.startsWith('f')));
  assert.notDeepEqual(ids, buildDailyMix({ recents, favorites, curated, trending }, 6, 8).map((t) => t.id));
});
