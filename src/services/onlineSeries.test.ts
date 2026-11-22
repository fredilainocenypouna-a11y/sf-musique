import test from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null), setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
const { setLangChoice } = await import('../i18n');
setLangChoice('fr');
const s = await import('./onlineSeries');
const PL = 'PLabcdefghijklmnopqrstuvwx12';
const UC = 'UCQfwfsi5VrQ8yKZ-UWmAEFg';

test('liens reconnus : playlist, chaîne, vidéo, @nom', () => {
  assert.deepEqual(s.parseSeriesLink(`https://www.youtube.com/playlist?list=${PL}`), { kind: 'playlist', ref: PL });
  assert.deepEqual(s.parseSeriesLink(`https://www.youtube.com/channel/${UC}`), { kind: 'channel', ref: UC });
  assert.deepEqual(s.parseSeriesLink('https://youtu.be/l8PMl7tUDIE'), { kind: 'video', ref: 'l8PMl7tUDIE' });
  assert.deepEqual(s.parseSeriesLink('@LofiGirl'), { kind: 'handle', handle: '@LofiGirl' });
  assert.equal(s.parseSeriesLink('bonjour'), null);
  assert.equal(s.parseSeriesLink(''), null);
  assert.throws(() => s.parseSeriesLink('https://www.youtube.com/playlist?list=WL'), /privée/);
});

test('enregistrement : doublons, suppression, données abîmées', () => {
  s.addSeries('Ma série', 'playlist', PL);
  s.addSeries('Même série renommée', 'playlist', PL);
  assert.equal(s.getSeries().length, 1);
  assert.equal(s.getSeries()[0].title, 'Même série renommée');
  s.addSeries('Un film', 'video', 'l8PMl7tUDIE');
  assert.equal(s.getSeries().length, 2);
  s.removeSeries(s.getSeries()[0].id);
  assert.equal(s.getSeries().length, 1);
  mem.set('sf_online_series_v1', JSON.stringify([{ id: 'x', title: 'T', kind: 'playlist', ref: '<script>' }, null, 5, { id: 'ok', title: 'OK', kind: 'video', ref: 'l8PMl7tUDIE' }]));
  assert.deepEqual(s.getSeries().map((x) => x.id), ['ok']);
});

test('reprise des anciennes entrées : seulement celles dont le lien est valide', () => {
  mem.clear();
  mem.set('sf_custom_dramas_v3', JSON.stringify([{ name: 'Ancienne', officialUrl: `https://www.youtube.com/playlist?list=${PL}` }, { name: 'Sans lien', officialUrl: 'https://www.youtube.com' }]));
  const list = s.getSeries();
  assert.equal(list.length, 1);
  assert.equal(list[0].title, 'Ancienne');
});

test('épisodes : numérotés pour l’épisode suivant automatique, aucune licence inventée', async () => {
  const id = (i: number) => `v${String(i).padStart(10, '0')}`;
  (globalThis as any).fetch = async (url: string) => {
    const u = new URL(url);
    const path = u.pathname.split('/').pop();
    const json = (b: unknown) => ({ ok: true, status: 200, json: async () => b });
    if (path === 'playlists') return json({ items: [{ snippet: { title: 'Série', channelTitle: 'Chaîne' }, contentDetails: { itemCount: 3 } }] });
    if (path === 'playlistItems') return json({ items: [1, 2, 3].map((i) => ({ snippet: { title: `Épisode ${i}`, videoOwnerChannelTitle: 'Chaîne' }, contentDetails: { videoId: id(i) } })) });
    return json({ items: [1, 2, 3].map((i) => ({ id: id(i), contentDetails: { duration: 'PT45M' }, status: { embeddable: true } })) });
  };
  const eps = await s.loadEpisodes({ id: 'a', title: 'Ma série', kind: 'playlist', ref: PL, addedAt: 0 }, 'clé');
  assert.deepEqual(eps.map((e) => e.episode), [1, 2, 3]);
  assert.equal(eps[0].seriesTitle, 'Ma série');
  assert.equal(eps[0].duration, 2700);
  assert.ok(eps.every((e) => e.source === 'youtube' && !e.license));
  await assert.rejects(s.loadEpisodes({ id: 'a', title: 'x', kind: 'playlist', ref: PL, addedAt: 0 }), /clé YouTube/);
  const one = await s.loadEpisodes({ id: 'b', title: 'Film', kind: 'video', ref: 'l8PMl7tUDIE', addedAt: 0 });
  assert.equal(one[0].type, 'movie');
});

test('chaîne : ses playlists sont listées (vides écartées), ses épisodes viennent de « mises en ligne »', async () => {
  const urls: string[] = [];
  (globalThis as any).fetch = async (url: string) => {
    urls.push(url);
    const u = new URL(url);
    const path = u.pathname.split('/').pop();
    const json = (b: unknown) => ({ ok: true, status: 200, json: async () => b });
    if (path === 'playlists' && u.searchParams.get('channelId')) {
      return json({
        items: [
          { id: 'PLaaaaaaaaaaaaaaaaaaaaaa01', snippet: { title: 'Série A', thumbnails: { medium: { url: 'https://i.ytimg.com/a.jpg' } } }, contentDetails: { itemCount: 20 } },
          { id: 'PLbbbbbbbbbbbbbbbbbbbbbb02', snippet: { title: 'Vide' }, contentDetails: { itemCount: 0 } },
          { id: '<x>', snippet: { title: 'Piégée' }, contentDetails: { itemCount: 5 } },
        ],
        nextPageToken: undefined,
      });
    }
    if (path === 'playlists') return json({ items: [{ snippet: { title: 'Mises en ligne', channelTitle: 'C' }, contentDetails: { itemCount: 1 } }] });
    if (path === 'playlistItems') return json({ items: [{ snippet: { title: 'Ép 1', videoOwnerChannelTitle: 'C' }, contentDetails: { videoId: 'v0000000001' } }] });
    return json({ items: [{ id: 'v0000000001', contentDetails: { duration: 'PT40M' }, status: { embeddable: true } }] });
  };
  const pls = await s.loadChannelPlaylists(UC, 'clé');
  assert.deepEqual(pls.map((p) => [p.title, p.count]), [['Série A', 20]]);
  assert.equal(pls[0].thumbnail, 'https://i.ytimg.com/a.jpg');
  await assert.rejects(s.loadChannelPlaylists('pas-une-chaine', 'clé'), /introuvable/);
  const eps = await s.loadEpisodes({ id: 'c', title: 'Ma chaîne', kind: 'channel', ref: UC, addedAt: 0 }, 'clé');
  assert.equal(eps.length, 1);
  assert.ok(urls.some((u) => u.includes('playlistId=UU' + UC.slice(2))), 'les épisodes doivent venir de la playlist « mises en ligne »');
});

test('chaînes suggérées : @noms valides et identifiants uniques', () => {
  const ids = s.SUGGESTED_SOURCES.map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const src of s.SUGGESTED_SOURCES) {
    assert.match(src.handle, /^@[\w.\-]{3,60}$/, src.id);
    assert.ok(src.match.length > 0, src.id);
    assert.ok(!/officiel|certifi|100 ?%|garanti/i.test(src.note), `note trompeuse : ${src.note}`);
  }
});
