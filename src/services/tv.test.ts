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
const tv = await import('./tv');

const SAMPLE = `#EXTM3U
#EXTINF:-1 tvg-id="TF1.fr" tvg-logo="https://exemple.org/tf1.png" group-title="Général",TF1 (720p) [Geo-blocked]
https://flux.exemple.org/tf1/index.m3u8
#EXTINF:-1 tvg-name="Radio, avec virgule" group-title="Musique, pop",Ma Chaîne, Spéciale
#EXTVLCOPT:http-referrer=https://exemple.org/
http://flux.exemple.org/special.m3u8?token=abc
#EXTINF:-1,Piège
javascript:alert(1)
#EXTINF:-1,Fichier local
file:///C:/video.mp4
#EXTINF:-1,Doublon
https://flux.exemple.org/tf1/index.m3u8
#EXTINF:-1 tvg-logo="data:image/png;base64,AAAA",Sans logo valide
https://flux.exemple.org/autre.m3u8
https://flux.exemple.org/sans-nom.m3u8
`;

test('parseM3U garde les chaînes valides et écarte le reste', () => {
  const c = tv.parseM3U(SAMPLE);
  assert.equal(c.length, 4);
  assert.equal(c[0].name, 'TF1 (720p) [Geo-blocked]');
  assert.equal(c[0].logo, 'https://exemple.org/tf1.png');
  assert.equal(c[0].group, 'Général');
  assert.equal(c[1].name, 'Spéciale'.length ? 'Ma Chaîne, Spéciale' : '');
  assert.equal(c[1].group, 'Musique, pop');
  assert.equal(c[2].logo, undefined);
  assert.equal(c[3].name, 'flux.exemple.org');
  assert.ok(c.every((x) => /^https?:\/\//.test(x.url)));
  assert.equal(new Set(c.map((x) => x.id)).size, 4);
});

test('parseM3U résiste aux contenus étranges', () => {
  assert.deepEqual(tv.parseM3U(''), []);
  assert.deepEqual(tv.parseM3U(42 as any), []);
  assert.deepEqual(tv.parseM3U('<html>pas une liste</html>'), []);
  const huge = '#EXTM3U\n' + Array.from({ length: 6000 }, (_, i) => `#EXTINF:-1,C${i}\nhttps://x.org/${i}.m3u8`).join('\n');
  assert.equal(tv.parseM3U(huge).length, tv.MAX_CHANNELS);
});

test('noms et mentions', () => {
  assert.equal(tv.cleanName('TF1 (720p) [Geo-blocked]'), 'TF1');
  assert.equal(tv.cleanName('France 24 (1080p)'), 'France 24');
  assert.equal(tv.cleanName('(1080p)'), '(1080p)');
  assert.equal(tv.cleanName('Euronews (Français) (576p)'), 'Euronews (Français)');
  assert.deepEqual(tv.channelNotes('X [Geo-blocked] [Not 24/7]'), ['Bloquée dans certains pays', 'Pas diffusée en continu']);
  assert.ok(tv.isHls('https://a.b/c/index.m3u8?x=1'));
  assert.ok(!tv.isHls('https://a.b/c/video.mp4'));
});

test('adresses des listes publiques : seulement pays et catégories connus', () => {
  assert.equal(tv.directoryUrl('countries', 'cg'), 'https://iptv-org.github.io/iptv/countries/cg.m3u');
  assert.equal(tv.directoryUrl('categories', 'news'), 'https://iptv-org.github.io/iptv/categories/news.m3u');
  assert.equal(tv.directoryUrl('countries', '../../evil'), null);
});

test('mes listes et favoris', () => {
  assert.throws(() => tv.addList('X', 'ftp://x'), /http/);
  tv.addList('Ma liste', 'https://exemple.org/liste.m3u');
  tv.addList('Doublon', 'https://exemple.org/liste.m3u');
  assert.equal(tv.getLists().length, 1);
  assert.equal(tv.getLists()[0].name, 'Doublon');
  const [ch] = tv.parseM3U(SAMPLE);
  assert.equal(tv.toggleFavorite(ch).length, 1);
  assert.equal(tv.toggleFavorite(ch).length, 0);
  tv.restoreTvFavorites([ch, ch, { name: 'x', url: 'javascript:1' }, null]);
  assert.equal(tv.getFavorites().length, 1);
  tv.removeList(tv.getLists()[0].id);
  assert.equal(tv.getLists().length, 0);
});

test('loadPlaylist : messages clairs', async () => {
  const reply = (ok: boolean, status: number, body: string) => ({ ok, status, text: async () => body });
  (globalThis as any).fetch = async () => reply(true, 200, SAMPLE);
  assert.equal((await tv.loadPlaylist('https://x.org/a.m3u')).length, 4);
  (globalThis as any).fetch = async () => reply(true, 200, '<html></html>');
  await assert.rejects(tv.loadPlaylist('https://x.org/a.m3u'), /M3U/);
  (globalThis as any).fetch = async () => reply(false, 404, '');
  await assert.rejects(tv.loadPlaylist('https://x.org/a.m3u'), /404/);
  (globalThis as any).fetch = async () => { throw new TypeError('x'); };
  await assert.rejects(tv.loadPlaylist('https://x.org/a.m3u'), /Connexion/);
  await assert.rejects(tv.loadPlaylist('javascript:1'), /non valide/);
});

test('chaînes masquées et mode stabilité', () => {
  const [ch] = tv.parseM3U(SAMPLE);
  assert.equal(tv.getDead().size, 0);
  assert.ok(tv.markDead(ch.id).has(ch.id));
  tv.markDead(ch.id);
  tv.markDead('n\'importe quoi');
  assert.equal(tv.getDead().size, 1);
  assert.equal(tv.unmarkDead(ch.id).size, 0);
  tv.markDead(ch.id);
  assert.equal(tv.clearDead().size, 0);
  assert.equal(tv.getStable(), false);
  tv.setStable(true);
  const ex = tv.exportTvExtras();
  tv.setStable(false);
  tv.clearDead();
  tv.restoreTvExtras({ dead: [...ex.dead, 'x<script>', 5], stable: true });
  assert.equal(tv.getStable(), true);
  tv.restoreTvExtras('abîmé');
  tv.clearDead();
  tv.setStable(false);
});
