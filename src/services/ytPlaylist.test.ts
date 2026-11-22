import test from 'node:test';
import assert from 'node:assert/strict';
import { setLangChoice } from '../i18n';
import { extractPlaylistId, parsePlaylistItems, fetchPlaylistInfo, fetchPlaylistTracks } from './ytPlaylist';

setLangChoice('fr'); // les messages attendus sont en français
const PL = 'PLabcdefghijklmnopqrstuvwx12';

test('extractPlaylistId reconnaît les liens de playlist usuels', () => {
  assert.equal(extractPlaylistId(`https://www.youtube.com/playlist?list=${PL}`), PL);
  assert.equal(extractPlaylistId(`https://music.youtube.com/playlist?list=${PL}&si=xyz`), PL);
  assert.equal(extractPlaylistId(`https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=${PL}&index=3`), PL);
  assert.equal(extractPlaylistId(`https://youtu.be/dQw4w9WgXcQ?list=${PL}`), PL);
  assert.equal(extractPlaylistId(`youtube.com/playlist?list=${PL}`), PL);
  assert.equal(extractPlaylistId(`  ${PL}  `), PL);
});

test('extractPlaylistId ignore ce qui n\'est pas une playlist YouTube', () => {
  assert.equal(extractPlaylistId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(extractPlaylistId(`https://exemple.com/playlist?list=${PL}`), null);
  assert.equal(extractPlaylistId('bonjour'), null);
  assert.equal(extractPlaylistId(''), null);
  assert.equal(extractPlaylistId('x'.repeat(5000)), null);
});

test('extractPlaylistId refuse les listes illisibles avec un message clair', () => {
  assert.throws(() => extractPlaylistId('https://www.youtube.com/playlist?list=WL'), /privée/);
  assert.throws(() => extractPlaylistId('https://www.youtube.com/playlist?list=LL'), /privée/);
  assert.throws(() => extractPlaylistId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ'), /Mix/);
});

test('parsePlaylistItems écarte vidéos privées, supprimées et entrées abîmées', () => {
  const rows = parsePlaylistItems([
    { snippet: { title: 'Bon titre', videoOwnerChannelTitle: 'Artiste - Topic' }, contentDetails: { videoId: 'dQw4w9WgXcQ' } },
    { snippet: { title: 'Private video' }, contentDetails: { videoId: 'aaaaaaaaaaa' } },
    { snippet: { title: 'Deleted video' }, contentDetails: { videoId: 'bbbbbbbbbbb' } },
    { snippet: { title: 'Autre' }, contentDetails: { videoId: 'ccccccccccc' }, status: { privacyStatus: 'private' } },
    { snippet: { title: 'Sans id' }, contentDetails: {} },
    { snippet: { title: 'Id piégé' }, contentDetails: { videoId: '<script>alert(1)</script>' } },
    null,
  ]);
  assert.equal(rows.length, 4);
  assert.equal(rows[0].artist, 'Artiste');
  assert.deepEqual(rows.map((r) => r.hidden), [false, true, true, true]);
});

// ---- Faux serveur YouTube ----
function fakeApi(opts: { total: number; privateAt?: number[]; blockedAt?: number[]; missingAt?: number[] }) {
  const id = (i: number) => `v${String(i).padStart(10, '0')}`; // 11 caractères
  const calls: string[] = [];
  (globalThis as any).fetch = async (url: string) => {
    const u = new URL(url);
    calls.push(u.pathname.split('/').pop() + '?' + (u.searchParams.get('pageToken') || ''));
    const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
    const path = u.pathname.split('/').pop();
    if (path === 'playlists') {
      return json({ items: [{ snippet: { title: 'Ma liste', description: 'desc', channelTitle: 'Moi' }, contentDetails: { itemCount: opts.total } }] });
    }
    if (path === 'playlistItems') {
      const start = Number(u.searchParams.get('pageToken') || 0);
      const end = Math.min(start + 50, opts.total);
      const items = [];
      for (let i = start; i < end; i++) {
        items.push({
          snippet: { title: opts.privateAt?.includes(i) ? 'Private video' : `Titre ${i}`, videoOwnerChannelTitle: 'Chaîne' },
          contentDetails: { videoId: id(i) },
        });
      }
      return json({ items, nextPageToken: end < opts.total ? String(end) : undefined });
    }
    if (path === 'videos') {
      const ids = (u.searchParams.get('id') || '').split(',');
      const items = ids
        .filter((v) => !opts.missingAt?.some((i) => id(i) === v))
        .map((v) => {
          const n = Number(v.slice(1));
          return { id: v, contentDetails: { duration: 'PT3M20S' }, status: { embeddable: !opts.blockedAt?.includes(n) } };
        });
      return json({ items });
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return calls;
}

test('fetchPlaylistTracks lit toutes les pages et compte les titres indisponibles', async () => {
  const calls = fakeApi({ total: 120, privateAt: [3], blockedAt: [10, 11], missingAt: [20] });
  const info = await fetchPlaylistInfo('PLx'.padEnd(20, 'x'), 'clé');
  assert.equal(info.title, 'Ma liste');
  const res = await fetchPlaylistTracks(info, 'clé');
  assert.equal(res.tracks.length, 120 - 1 - 2 - 1);
  assert.equal(res.unavailable, 4);
  assert.equal(res.truncated, false);
  assert.equal(res.tracks[0].duration, 200);
  assert.equal(res.tracks[0].source, 'youtube');
  assert.match(res.tracks[0].id, /^yt_v/);
  // 3 pages de titres + 3 appels de durées + 1 appel de fiche = peu de quota
  assert.equal(calls.filter((c) => c.startsWith('playlistItems')).length, 3);
});

test('fetchPlaylistTracks plafonne à 500 titres', async () => {
  fakeApi({ total: 700 });
  const info = await fetchPlaylistInfo('PLx'.padEnd(20, 'x'), 'clé');
  const res = await fetchPlaylistTracks(info, 'clé');
  assert.equal(res.tracks.length, 500);
  assert.equal(res.truncated, true);
});

test('les erreurs YouTube deviennent des messages clairs', async () => {
  const fail = (status: number, reason: string) => {
    (globalThis as any).fetch = async () => ({ ok: false, status, json: async () => ({ error: { errors: [{ reason }] } }) });
  };
  fail(403, 'quotaExceeded');
  await assert.rejects(fetchPlaylistInfo('PLx', 'k'), /Quota/);
  fail(404, 'playlistNotFound');
  await assert.rejects(fetchPlaylistInfo('PLx', 'k'), /introuvable/);
  fail(400, 'keyInvalid');
  await assert.rejects(fetchPlaylistInfo('PLx', 'k'), /Clé YouTube invalide/);
  (globalThis as any).fetch = async () => {
    throw new TypeError('network');
  };
  await assert.rejects(fetchPlaylistInfo('PLx', 'k'), /Connexion impossible/);
});
