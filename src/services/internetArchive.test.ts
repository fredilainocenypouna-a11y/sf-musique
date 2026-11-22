import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ArchiveError,
  buildSearchQuery,
  classifyLicense,
  cleanQuery,
  detailsToTracks,
  detailsToVideo,
  fetchArchiveDetails,
  fileUrl,
  itemToPendingTrack,
  parseLength,
  pickAudioTracks,
  pickVideoFile,
  safeFileName,
  searchArchive,
} from './internetArchive';

const reply = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body, headers: new Headers() });

test('licences : domaine public, Creative Commons, collections libres, et surtout « inconnue » par défaut', () => {
  assert.equal(classifyLicense('https://creativecommons.org/publicdomain/zero/1.0/').kind, 'public-domain');
  const by = classifyLicense('http://creativecommons.org/licenses/by-sa/4.0/');
  assert.equal(by.kind, 'open');
  assert.equal(by.name, 'Creative Commons BY-SA 4.0');
  assert.equal(by.nonCommercial, false);
  assert.equal(classifyLicense('https://creativecommons.org/licenses/by-nc-nd/3.0/').nonCommercial, true);
  assert.equal(classifyLicense(undefined, ['prelinger', 'movies']).kind, 'public-domain');
  assert.equal(classifyLicense(undefined, ['librivoxaudio']).kind, 'public-domain');
  // Le cas qui était faux avant : sans licence, ce n'est PAS du domaine public
  assert.equal(classifyLicense(undefined).kind, 'unknown');
  assert.equal(classifyLicense('', ['opensource_audio']).kind, 'unknown');
  assert.equal(classifyLicense('http://exemple.com/licence-maison').kind, 'unknown');
});

test('requête : les caractères spéciaux ne cassent plus la recherche', () => {
  assert.equal(cleanQuery('AC/DC: "Back in Black" (live) *'), 'AC DC Back in Black live');
  assert.equal(cleanQuery("l'été   indien"), "l'été indien");
  assert.equal(buildSearchQuery('Bob Marley', 'audio'), '(Bob Marley) AND mediatype:(audio)');
  assert.equal(buildSearchQuery('', 'movies', 'prelinger'), 'mediatype:(movies) AND collection:(prelinger)');
  assert.equal(buildSearchQuery('x', 'audio', 'a b; DROP'), '(x) AND mediatype:(audio)'); // collection invalide ignorée
});

test('durées : secondes, minutes:secondes, heures', () => {
  assert.equal(parseLength('123.45'), 123.45);
  assert.equal(parseLength('3:21'), 201);
  assert.equal(parseLength('1:02:03'), 3723);
  assert.equal(parseLength(''), 0);
  assert.equal(parseLength('abc'), 0);
  assert.equal(parseLength(undefined), 0);
});

test('adresses de fichiers : espaces, dièses, sous-dossiers et accents sont encodés', () => {
  assert.equal(fileUrl('mon_id', 'Piste 01 #1.mp3'), 'https://archive.org/download/mon_id/Piste%2001%20%231.mp3');
  assert.equal(fileUrl('id', 'CD1/été.mp3'), 'https://archive.org/download/id/CD1/%C3%A9t%C3%A9.mp3');
});

// Fichiers tels que les renvoie archive.org : un original + des dérivés
const ALBUM = [
  { name: 'track02.flac', format: 'Flac', source: 'original', size: '30000000', length: '201.2', track: '2', title: 'Deuxième' },
  { name: 'track02.mp3', format: 'VBR MP3', source: 'derivative', size: '4000000', length: '201.2', track: '2', title: 'Deuxième' },
  { name: 'track02_64kb.mp3', format: '64Kbps MP3', source: 'derivative', size: '1500000', length: '201.2', track: '2' },
  { name: 'track01.flac', format: 'Flac', source: 'original', size: '28000000', length: '180', track: '1', title: 'Première' },
  { name: 'track01.mp3', format: 'VBR MP3', source: 'derivative', size: '3800000', length: '180', track: '1', title: 'Première' },
  { name: 'cover.jpg', format: 'JPEG', size: '12345' },
  { name: 'album_meta.xml', format: 'Metadata' },
  { name: 'album_archive.torrent', format: 'Archive BitTorrent' },
  { name: '__ia_thumb.jpg', format: 'Item Tile' },
];

test('pistes audio : une seule version par morceau (la meilleure), dans l’ordre des pistes, sans images ni métadonnées', () => {
  const tracks = pickAudioTracks('album', ALBUM);
  assert.deepEqual(tracks.map((t) => t.name), ['track01.mp3', 'track02.mp3']);
  assert.equal(tracks[0].duration, 180);
  assert.equal(tracks[0].title, 'Première');
  assert.equal(tracks[1].url, 'https://archive.org/download/album/track02.mp3');
  assert.deepEqual(pickAudioTracks('x', []), []);
  assert.deepEqual(pickAudioTracks('x', null as any), []);
});

const FILM = [
  { name: 'film.ogv', format: 'Ogg Video', size: '90000000' },
  { name: 'film_512kb.mp4', format: '512Kb MPEG4', size: '110000000' },
  { name: 'film.mp4', format: 'h.264', size: '900000000', length: '5400' },
  { name: 'film.mpeg4', format: 'MPEG4', size: '300000000' },
  { name: 'film_geant.mp4', format: 'h.264', size: '9000000000' },
  { name: 'film.gif', format: 'Animated GIF' },
];
test('vidéo : h.264 en priorité, sans dépasser 2 Go, jamais un GIF ou un fichier géant', () => {
  const v = pickVideoFile('film', FILM)!;
  assert.equal(v.name, 'film.mp4');
  assert.equal(v.duration, 5400);
  assert.equal(pickVideoFile('film', [{ name: 'a.gif', format: 'Animated GIF' }]), null);
  assert.equal(pickVideoFile('film', [FILM[4]]), null);
});

const DOC = (id: string, extra: any = {}) => ({ identifier: id, title: `Titre ${id}`, mediatype: 'audio', ...extra });

test('recherche : n’affiche que le contenu libre, compte le reste, et envoie une requête bien formée', async () => {
  let called = '';
  (globalThis as any).fetch = async (url: string) => {
    called = url;
    return reply(200, {
      response: {
        numFound: 4,
        docs: [
          DOC('libre1', { licenseurl: 'http://creativecommons.org/licenses/by/4.0/', creator: ['Artiste'], year: '2020' }),
          DOC('copyright1'), // aucune licence : écarté
          DOC('pd1', { collection: ['librivoxaudio'], description: '<p>Un <b>livre</b></p>' }),
          DOC('copyright2', { licenseurl: 'http://exemple.com/x' }),
          { title: 'sans identifiant' },
          DOC('libre1'), // doublon
        ],
      },
    });
  };
  const r = await searchArchive({ query: 'Bob Marley', media: 'audio' });
  assert.deepEqual(r.items.map((i) => i.identifier), ['libre1', 'pd1']);
  assert.equal(r.hidden, 2);
  assert.equal(r.items[0].creator, 'Artiste');
  assert.equal(r.items[1].description, 'Un livre');
  assert.equal(r.items[0].thumbnailUrl, 'https://archive.org/services/img/libre1');
  assert.equal(r.exhausted, true);
  const u = new URL(called);
  assert.equal(u.searchParams.get('q'), '(Bob Marley) AND mediatype:(audio)');
  assert.ok(u.searchParams.getAll('fl[]').includes('licenseurl'));
  assert.equal(u.searchParams.get('output'), 'json');
});

test('recherche : en cas de panne on le dit, sans faux catalogue de secours', async () => {
  (globalThis as any).fetch = async () => {
    throw new TypeError('réseau coupé');
  };
  await assert.rejects(searchArchive({ query: 'x', media: 'audio' }), (e: any) => e instanceof ArchiveError && e.kind === 'network');
  (globalThis as any).fetch = async () => reply(503, {});
  await assert.rejects(searchArchive({ query: 'x', media: 'audio' }), (e: any) => e instanceof ArchiveError && e.kind === 'http' && /503/.test(e.message));
});

test('détails : la liste réelle des fichiers, la licence, la page source', async () => {
  (globalThis as any).fetch = async (url: string) => {
    assert.match(url, /^https:\/\/archive\.org\/metadata\/album$/);
    return reply(200, {
      metadata: { identifier: 'album', title: 'Mon album', creator: 'Moi', mediatype: 'audio', licenseurl: 'http://creativecommons.org/licenses/by/4.0/' },
      files: ALBUM,
    });
  };
  const d = await fetchArchiveDetails('album');
  assert.equal(d.audio.length, 2);
  assert.equal(d.item.license.kind, 'open');
  assert.equal(d.item.sourceUrl, 'https://archive.org/details/album');
  const tracks = detailsToTracks(d);
  assert.equal(tracks.length, 2);
  assert.equal(tracks[0].audioUrl, 'https://archive.org/download/album/track01.mp3'); // un vrai fichier, pas « album.mp3 »
  assert.equal(tracks[0].source, 'archive');
  assert.equal(tracks[0].album, 'Mon album');
  assert.ok(tracks.every((t) => t.license === 'Creative Commons BY 4.0'));
});

test('détails d’un film : fichier vidéo réel, licence affichée', async () => {
  (globalThis as any).fetch = async () =>
    reply(200, { metadata: { identifier: 'film', title: 'Un film', mediatype: 'movies', collection: ['prelinger'] }, files: FILM });
  const d = await fetchArchiveDetails('film');
  const v = detailsToVideo(d)!;
  assert.equal(v.videoUrl, 'https://archive.org/download/film/film.mp4');
  assert.equal(v.license, 'Archives Prelinger (aucun copyright connu)');
  assert.equal(v.source, 'internet_archive');
});

test('prêt contrôlé ou élément introuvable : message clair, pas de lecture', async () => {
  (globalThis as any).fetch = async () => reply(200, { metadata: { identifier: 'livre', mediatype: 'audio', 'access-restricted-item': 'true' }, files: ALBUM });
  const d = await fetchArchiveDetails('livre');
  assert.equal(d.restricted, true);
  assert.deepEqual(d.audio, []);
  (globalThis as any).fetch = async () => reply(200, {});
  await assert.rejects(fetchArchiveDetails('inconnu'), (e: any) => e.kind === 'notfound');
  await assert.rejects(fetchArchiveDetails('../../etc/passwd'), (e: any) => e.kind === 'notfound');
});

test('résultat de recherche : piste à résoudre, sans adresse inventée', () => {
  const t = itemToPendingTrack({ identifier: 'abc', title: 'T', mediatype: 'audio', sourceUrl: 'u', thumbnailUrl: 'th', license: classifyLicense('http://creativecommons.org/licenses/by/4.0/') });
  assert.equal(t.archiveId, 'abc');
  assert.equal(t.audioUrl, undefined);
  assert.equal(t.downloadUrl, undefined);
});

test('noms de fichiers sûrs', () => {
  assert.equal(safeFileName('AC/DC: "Live"?.mp3'), 'AC DC Live .mp3');
  assert.equal(safeFileName('///'), 'fichier');
});
