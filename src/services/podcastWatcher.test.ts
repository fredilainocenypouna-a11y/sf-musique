import test from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null), setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
const { setLangChoice } = await import('../i18n');
setLangChoice('fr');
const w = await import('./podcastWatcher');

test('notifications : seulement quand le nombre de nouveautés AUGMENTE', () => {
  const titles = { a: 'Podcast A', b: 'Podcast B' };
  let r = w.diffToNotify({}, { a: 2, b: 0 }, titles);
  assert.deepEqual(r.toNotify, [{ id: 'a', title: 'Podcast A', count: 2 }]);
  assert.deepEqual(r.next, { a: 2 });
  // même situation 30 min plus tard : rien à annoncer
  r = w.diffToNotify(r.next, { a: 2 }, titles);
  assert.deepEqual(r.toNotify, []);
  // un épisode de plus : on annonce seulement celui-là
  r = w.diffToNotify(r.next, { a: 3 }, titles);
  assert.deepEqual(r.toNotify, [{ id: 'a', title: 'Podcast A', count: 1 }]);
  // tout a été écouté : la mémoire se vide, le prochain épisode sera annoncé
  r = w.diffToNotify(r.next, { a: 0 }, titles);
  assert.deepEqual(r.next, {});
  r = w.diffToNotify(r.next, { a: 1 }, titles);
  assert.equal(r.toNotify.length, 1);
});

test('notifications indisponibles hors navigateur : état clair, pas d’erreur', async () => {
  assert.equal(w.notifyState(), 'unsupported');
  assert.equal(await w.setNotifications(true), 'unsupported');
});

test('surveillance : ne plante pas sans abonnement et s’arrête proprement', async () => {
  const g = globalThis as any;
  g.window = g;
  g.addEventListener = () => {};
  g.removeEventListener = () => {};
  g.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  const stop = w.startPodcastWatcher({ firstDelayMs: 5, everyMs: 20 });
  await new Promise((r) => setTimeout(r, 60));
  stop();
  assert.equal(w.getUnseenTotal(), 0);
});
