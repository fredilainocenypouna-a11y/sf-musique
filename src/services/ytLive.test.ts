import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const { setLangChoice } = await import('../i18n');
setLangChoice('fr'); // les messages attendus sont en français
const y = await import('./ytLive');
const UC = 'UCQfwfsi5VrQ8yKZ-UWmAEFg';

test('liens YouTube reconnus', () => {
  assert.deepEqual(y.parseYoutubeInput(`https://www.youtube.com/channel/${UC}`), { kind: 'channel', id: UC });
  assert.deepEqual(y.parseYoutubeInput(UC), { kind: 'channel', id: UC });
  assert.deepEqual(y.parseYoutubeInput('https://www.youtube.com/@FRANCE24English/live'), { kind: 'handle', handle: '@FRANCE24English' });
  assert.deepEqual(y.parseYoutubeInput('@LofiGirl'), { kind: 'handle', handle: '@LofiGirl' });
  assert.deepEqual(y.parseYoutubeInput('https://www.youtube.com/watch?v=l8PMl7tUDIE&t=3'), { kind: 'video', id: 'l8PMl7tUDIE' });
  assert.deepEqual(y.parseYoutubeInput('https://youtu.be/l8PMl7tUDIE'), { kind: 'video', id: 'l8PMl7tUDIE' });
  assert.deepEqual(y.parseYoutubeInput('https://www.youtube.com/live/l8PMl7tUDIE?feature=share'), { kind: 'video', id: 'l8PMl7tUDIE' });
});

test('liens refusés', () => {
  for (const bad of ['', 'bonjour', 'https://exemple.com/watch?v=l8PMl7tUDIE', 'https://www.youtube.com/', 'javascript:alert(1)', 'x'.repeat(900), 'https://www.youtube.com/watch?v=court']) {
    assert.equal(y.parseYoutubeInput(bad), null, bad.slice(0, 30));
  }
  assert.equal(y.parseYoutubeInput(42 as any), null);
});

test('adresses du lecteur', () => {
  assert.match(y.embedSrc({ kind: 'channel', id: UC }), /^https:\/\/www\.youtube\.com\/embed\/live_stream\?channel=UC/);
  assert.match(y.embedSrc({ kind: 'video', id: 'l8PMl7tUDIE' }), /\/embed\/l8PMl7tUDIE\?/);
  assert.equal(y.watchUrl({ kind: 'channel', id: UC }), `https://www.youtube.com/channel/${UC}/live`);
});

test('catalogue : identifiants uniques, @noms valides, mots de contrôle présents', () => {
  const ids = y.YT_LIVE_CATALOG.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const c of y.YT_LIVE_CATALOG) {
    assert.match(c.handle, /^@[\w.\-]+$/, c.id);
    assert.ok(c.match.length > 0, c.id);
  }
  for (const l of ['fr', 'en', 'ko']) assert.ok(y.YT_LIVE_CATALOG.filter((c) => c.lang === l).length >= 6, l);
  for (const k of ['info', 'sport', 'fun']) assert.ok(y.YT_LIVE_CATALOG.some((c) => c.cat === k), k);
});

test('mes ajouts : doublons et données abîmées', () => {
  y.addCustom('Ma chaîne', { kind: 'channel', id: UC });
  y.addCustom('Même chaîne', { kind: 'channel', id: UC });
  assert.equal(y.getCustom().length, 1);
  assert.equal(y.getCustom()[0].name, 'Même chaîne');
  mem.set('sf_ytlive_custom_v1', JSON.stringify([{ name: 'x', target: { kind: 'channel', id: '<script>' } }, null, 5]));
  assert.equal(y.getCustom().length, 0);
});

const reply = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body });

test('resolveHandle : vérifie le nom, garde le résultat', async () => {
  mem.clear();
  let calls = 0;
  (globalThis as any).fetch = async () => (calls++, reply(200, { items: [{ id: UC, snippet: { title: 'FRANCE 24 English' } }] }));
  assert.equal((await y.resolveHandle('@FRANCE24English', 'k', ['france 24'])).id, UC);
  await y.resolveHandle('@FRANCE24English', 'k', ['france 24']);
  assert.equal(calls, 1); // 2e fois : depuis la mémoire
  await assert.rejects(y.resolveHandle('@Autre', 'k', ['bfm']), /non reconnue/);
  (globalThis as any).fetch = async () => reply(200, { items: [] });
  await assert.rejects(y.resolveHandle('@Inconnu', 'k'), /introuvable/);
  (globalThis as any).fetch = async () => reply(403, {});
  await assert.rejects(y.resolveHandle('@Quota', 'k'), /Quota/);
});

test('describeTarget : un direct collé devient une chaîne durable quand c\'est possible', async () => {
  (globalThis as any).fetch = async () => reply(200, { items: [{ snippet: { title: 'Titre du direct', channelId: UC, channelTitle: 'Ma Chaîne', liveBroadcastContent: 'live' } }] });
  const d = await y.describeTarget({ kind: 'video', id: 'l8PMl7tUDIE' }, 'k');
  assert.deepEqual(d.target, { kind: 'channel', id: UC });
  assert.equal(d.permanent, true);
  (globalThis as any).fetch = async () => reply(200, { items: [{ snippet: { title: 'Replay', channelId: UC, liveBroadcastContent: 'none' } }] });
  assert.equal((await y.describeTarget({ kind: 'video', id: 'l8PMl7tUDIE' }, 'k')).permanent, false);
  assert.equal((await y.describeTarget({ kind: 'video', id: 'l8PMl7tUDIE' })).permanent, false);
  await assert.rejects(y.describeTarget({ kind: 'handle', handle: '@x_y_z' }), /clé YouTube/);
});

test('sauvegarde des ajouts : fusion sans doublon, données piégées ignorées', () => {
  mem.clear();
  y.addCustom('A', { kind: 'channel', id: UC });
  const backup = y.exportCustom();
  y.restoreCustom([...backup, { name: 'B', target: { kind: 'video', id: 'l8PMl7tUDIE' } }, { name: 'X', target: { kind: 'channel', id: '<x>' } }, null]);
  y.restoreCustom(backup);
  assert.equal(y.getCustom().length, 2);
  y.restoreCustom('abîmé');
  assert.equal(y.getCustom().length, 2);
});
