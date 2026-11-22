import test from 'node:test';
import assert from 'node:assert/strict';
import {
  baseName, entryToVideo, folderName, mergeNative, restoreVideos, serializableVideos, stableVideoId, videoUrlForPath, hasNativeVideoLib,
} from './videoLibrary';

const E = (path: string, size = 1000) => ({ path, size, mtimeMs: 1 });

test('noms de fichiers et de dossiers (Windows et autres)', () => {
  assert.equal(baseName('F:\\Vidéos\\Séries\\Ma Série S01E02.mkv'), 'Ma Série S01E02.mkv');
  assert.equal(baseName('/home/moi/film.mp4'), 'film.mp4');
  assert.equal(folderName('F:\\Vidéos\\Séries\\'), 'Séries');
});

test('identifiant stable : le même chemin donne toujours le même identifiant (la reprise de lecture survit au redémarrage)', () => {
  assert.equal(stableVideoId('F:\\Films\\a.mp4'), stableVideoId('f:\\films\\A.MP4'));
  assert.notEqual(stableVideoId('F:\\Films\\a.mp4'), stableVideoId('F:\\Films\\b.mp4'));
  assert.match(stableVideoId('x'), /^vid_[a-z0-9]+$/);
});

test('adresse de lecture : chemin encodé (accents, espaces, #, &)', () => {
  const u = videoUrlForPath('F:\\Mes Films\\Été #1 & co.mp4', 'http://127.0.0.1:38417');
  assert.ok(u.startsWith('http://127.0.0.1:38417/__video?p='));
  assert.equal(new URL(u).searchParams.get('p'), 'F:\\Mes Films\\Été #1 & co.mp4');
});

test('un fichier IMG_2041.mp4 devient une vidéo lisible, avec son chemin gardé', () => {
  const v: any = entryToVideo(E('F:\\Videos\\IMG_2041.mp4', 5000), 10);
  assert.equal(v.nativePath, 'F:\\Videos\\IMG_2041.mp4');
  assert.equal(v.source, 'local');
  assert.equal(v.size, 5000);
  assert.ok(v.videoUrl.includes('/__video?p='));
  assert.ok(v.title.length > 0);
});

test('fusion : nouveautés ajoutées, historique conservé, fichier disparu signalé (jamais supprimé en silence)', () => {
  const first = mergeNative([], [E('F:\\V\\a.mp4'), E('F:\\V\\b.mp4')], 1);
  assert.equal(first.added, 2);
  assert.equal(first.items.length, 2);
  // l'utilisateur a regardé a.mp4 : on garde ce qui a été enregistré dessus
  const watched = first.items.map((v: any) => (v.nativePath.endsWith('a.mp4') ? { ...v, lastPosition: 321, title: 'Titre choisi' } : v));
  // 2e analyse : b.mp4 a disparu, c.mp4 est nouveau
  const second = mergeNative(watched, [E('F:\\V\\a.mp4'), E('F:\\V\\c.mp4')], 2);
  assert.equal(second.added, 1);
  assert.equal(second.missing, 1);
  assert.equal(second.items.length, 3);
  const a: any = second.items.find((v: any) => v.nativePath.endsWith('a.mp4'));
  assert.equal(a.lastPosition, 321);
  assert.equal(a.title, 'Titre choisi');
  assert.equal(a.missing, false);
  assert.equal((second.items.find((v: any) => v.nativePath.endsWith('b.mp4')) as any).missing, true);
  // il revient : plus « introuvable »
  const third = mergeNative(second.items, [E('F:\\V\\a.mp4'), E('F:\\V\\b.mp4'), E('F:\\V\\c.mp4')], 3);
  assert.equal(third.missing, 0);
  assert.equal(third.added, 0);
  assert.equal(third.items.length, 3);
});

test('fusion : insensible à la casse du chemin, et les autres éléments sont laissés tels quels', () => {
  const online = { id: 'yt_x', title: 'Série en ligne', type: 'episode', source: 'youtube', youtubeId: 'v0000000001', duration: 0, addedAt: 1 } as any;
  const base = mergeNative([online], [E('F:\\V\\a.mp4')], 1).items;
  const again = mergeNative(base, [E('f:\\v\\A.MP4')], 2);
  assert.equal(again.added, 0);
  assert.equal(again.items.length, 2);
  assert.equal(again.items[0], online);
});

test('enregistrement : ni fichier ni adresse temporaire ; le chemin est conservé', () => {
  const item: any = { ...entryToVideo(E('F:\\V\\a.mp4'), 1), fileBlob: { fake: true } };
  const saved: any[] = serializableVideos([item, { id: 'z', title: 'Z', source: 'local', videoUrl: 'blob:http://x/123', fileBlob: {}, duration: 0, type: 'movie', addedAt: 1 } as any]);
  assert.equal(saved[0].fileBlob, undefined);
  assert.equal(saved[0].nativePath, 'F:\\V\\a.mp4');
  assert.equal(saved[0].videoUrl, undefined);
  assert.equal(saved[1].videoUrl, undefined);
  assert.doesNotThrow(() => JSON.stringify(saved));
});

test('chargement sans le pont Windows (navigateur) : une vidéo ajoutée sans chemin est signalée introuvable, pas « cassée »', () => {
  assert.equal(hasNativeVideoLib(), false);
  const restored: any[] = restoreVideos([
    { id: 'old', title: 'Ancienne', type: 'video', source: 'local', videoUrl: 'blob:http://x/1', duration: 0, addedAt: 1 },
    { id: 'yt', title: 'En ligne', type: 'episode', source: 'youtube', youtubeId: 'v0000000001', duration: 0, addedAt: 1 },
    null,
    { nope: true },
  ]);
  assert.equal(restored.length, 2);
  assert.equal(restored[0].missing, true);
  assert.equal(restored[0].videoUrl, undefined);
  assert.equal(restored[1].missing, undefined);
  assert.deepEqual(restoreVideos('abîmé'), []);
});

test('chargement avec le pont Windows : l’adresse est reconstruite depuis le chemin enregistré', () => {
  (globalThis as any).window = { sf: { vlib: {} } };
  (globalThis as any).location = { origin: 'http://127.0.0.1:38417' };
  try {
    const r: any[] = restoreVideos([{ id: 'v', title: 'V', type: 'movie', source: 'local', nativePath: 'F:\\V\\a.mp4', duration: 0, addedAt: 1 }]);
    assert.equal(r[0].videoUrl, 'http://127.0.0.1:38417/__video?p=' + encodeURIComponent('F:\\V\\a.mp4'));
    assert.equal(r[0].missing, undefined);
  } finally {
    delete (globalThis as any).window;
    delete (globalThis as any).location;
  }
});
