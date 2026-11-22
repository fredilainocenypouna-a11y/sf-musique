import test from 'node:test';
import assert from 'node:assert/strict';

// Faux localStorage pour le test (hors navigateur)
const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};

const stats = await import('./stats');
const { recordListening, getStats, summarize, flushStats, sanitize, restoreStats, exportStats, metaToTrack, formatDuration, dayKey, clearStats } = stats;

const yt = { id: 'yt_dQw4w9WgXcQ', title: 'Titre A', artist: 'Artiste 1', source: 'youtube' as const, youtubeId: 'dQw4w9WgXcQ', duration: 200, thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' };
const loc = { id: 'loc_1', title: 'Fichier', artist: 'Artiste 2', source: 'local' as const, duration: 100 };
const DAY = 86400000;
const noon = new Date(2026, 9, 28, 12).getTime();

test('le temps écouté s\'accumule par jour, titre, artiste et source', () => {
  recordListening(yt, 20, noon);
  recordListening(yt, 20, noon);
  recordListening(loc, 60, noon - DAY);
  const d = getStats();
  assert.equal(d.days[dayKey(noon)].s, 40);
  assert.equal(d.days[dayKey(noon)].t[yt.id], 40);
  assert.equal(d.tracks[yt.id].secs, 40);
  assert.equal(d.byArtist['Artiste 1'], 40);
  assert.equal(d.bySource.youtube, 40);
  assert.equal(d.bySource.local, 60);
});

test('une écoute compte à partir de 30 s sur le même titre, une seule fois', () => {
  assert.equal(getStats().tracks[yt.id].plays, 1); // 20 + 20 s
  assert.equal(getStats().tracks[loc.id].plays, 1); // 60 s d'un coup
  recordListening(yt, 10, noon); // on reste sur le même titre : toujours une seule écoute
  recordListening(yt, 10, noon);
  recordListening(yt, 10, noon);
  assert.equal(getStats().tracks[yt.id].plays, 2); // retour sur ce titre après un autre : nouvelle écoute
  recordListening(yt, 100, noon);
  assert.equal(getStats().tracks[yt.id].plays, 2);
});

test('valeurs absurdes refusées', () => {
  const before = getStats().days[dayKey(noon)].s;
  recordListening(yt, -5, noon);
  recordListening(yt, NaN, noon);
  recordListening(yt, 99999, noon);
  assert.equal(getStats().days[dayKey(noon)].s, before);
});

test('summarize : totaux, série, classements et graphique', () => {
  const s7 = summarize(getStats(), 7, noon);
  assert.equal(s7.totalSecs, 170 + 60);
  assert.equal(s7.activeDays, 2);
  assert.equal(s7.streak, 2);
  assert.equal(s7.chart.length, 7);
  assert.equal(s7.chart[6].secs, 170);
  assert.equal(s7.topTracks[0].id, yt.id);
  assert.equal(s7.topArtists[0].name, 'Artiste 1');
  assert.equal(s7.sources.length, 2);
  // Un jour vide ancien n'entre pas dans les 7 jours
  recordListening(yt, 50, noon - 20 * DAY);
  assert.equal(summarize(getStats(), 7, noon).totalSecs, 230);
  assert.equal(summarize(getStats(), 30, noon).totalSecs, 280);
  assert.equal(summarize(getStats(), 0, noon).totalSecs, 280);
});

test('la série compte depuis hier si on n\'a pas encore écouté aujourd\'hui', () => {
  const s = summarize(getStats(), 7, noon + DAY);
  assert.equal(s.streak, 2);
  assert.equal(summarize(getStats(), 7, noon + 3 * DAY).streak, 0);
});

test('sauvegarde : restaurer deux fois ne double rien', () => {
  flushStats();
  const backup = JSON.parse(JSON.stringify(exportStats()));
  const total = summarize(getStats(), 0, noon).totalSecs;
  restoreStats(backup);
  restoreStats(backup);
  assert.equal(summarize(getStats(), 0, noon).totalSecs, total);
  assert.equal(getStats().tracks[yt.id].secs, backup.tracks[yt.id].secs);
});

test('sauvegarde : un contenu piégé est nettoyé', () => {
  const bad = sanitize({
    days: { '2026-01-01': { s: 100, t: { ok: 100 } }, 'pas-un-jour': { s: 5, t: {} }, '2026-01-02': { s: -4, t: {} } },
    tracks: {
      a: { t: 'Titre', a: 'X', s: 'youtube', y: 'dQw4w9WgXcQ', u: 'javascript:alert(1)', i: 'file:///etc/passwd', secs: 10, plays: 1, last: 1 },
      b: { t: 'Source inconnue', s: 'hack', secs: 1 },
    },
    bySource: { youtube: 5, nimportequoi: 9 },
  });
  assert.deepEqual(Object.keys(bad.days), ['2026-01-01']);
  assert.deepEqual(Object.keys(bad.tracks), ['a']);
  assert.equal(bad.tracks.a.u, undefined);
  assert.equal(bad.tracks.a.i, undefined);
  assert.deepEqual(Object.keys(bad.bySource), ['youtube']);
  assert.equal(sanitize('n\'importe quoi').tracks && Object.keys(sanitize(42).days).length, 0);
});

test('relancer un titre depuis les statistiques : seulement ceux qui viennent d\'Internet', () => {
  const m = getStats().tracks;
  assert.equal(metaToTrack(yt.id, m[yt.id])?.youtubeId, 'dQw4w9WgXcQ');
  assert.equal(metaToTrack(loc.id, m[loc.id]), null);
});

test('les statistiques survivent à un redémarrage et s\'effacent', () => {
  flushStats();
  assert.ok(mem.get('sf_stats_v1'));
  clearStats();
  assert.equal(Object.keys(getStats().days).length, 0);
  assert.equal(mem.has('sf_stats_v1'), false);
});

test('formatDuration', () => {
  assert.equal(formatDuration(45), '45 s');
  assert.equal(formatDuration(720), '12 min');
  assert.equal(formatDuration(3600), '1 h');
  assert.equal(formatDuration(3 * 3600 + 25 * 60), '3 h 25 min');
});
