import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createVideoLib } = require('../../videolib-core.cjs');

// Dossier de test : vidéos à plusieurs niveaux, noms avec accents/espaces, et fichiers qui ne sont pas des vidéos
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sfvid-'));
const movies = path.join(root, 'Mes Films');
fs.mkdirSync(path.join(movies, 'Séries', 'Saison 1'), { recursive: true });
fs.mkdirSync(path.join(movies, '.cache'), { recursive: true });
const bytes = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256));
fs.writeFileSync(path.join(movies, 'film 2019.mp4'), bytes);
fs.writeFileSync(path.join(movies, 'Séries', 'Saison 1', 'Ma Série S01E02 été.mkv'), bytes);
fs.writeFileSync(path.join(movies, 'notes.txt'), 'pas une vidéo');
fs.writeFileSync(path.join(movies, 'pochette.jpg'), 'img');
fs.writeFileSync(path.join(movies, '.cache', 'cache.mp4'), bytes); // dossier caché : ignoré
const lonely = path.join(root, 'ailleurs', 'IMG_2041.MOV');
fs.mkdirSync(path.dirname(lonely), { recursive: true });
fs.writeFileSync(lonely, bytes);
const secret = path.join(root, 'secret.mp4'); // vidéo hors des dossiers choisis
fs.writeFileSync(secret, bytes);
const cfg = path.join(root, 'videolib.json');

test('l’analyse d’un dossier trouve les vidéos de tous les sous-dossiers (accents, majuscules), pas le reste', async () => {
  const lib = createVideoLib({ configFile: cfg });
  lib.addFolder(movies);
  const { entries } = await lib.scan();
  const names = entries.map((e: any) => path.basename(e.path)).sort();
  assert.deepEqual(names, ['Ma Série S01E02 été.mkv', 'film 2019.mp4']);
  assert.ok(entries.every((e: any) => e.size === 1000 && e.mtimeMs > 0));
});

test('fichiers choisis un par un : gardés, jamais en double, et pas ceux déjà couverts par un dossier', async () => {
  const lib = createVideoLib({ configFile: cfg });
  assert.equal(lib.addFiles([lonely, lonely, path.join(movies, 'film 2019.mp4'), 'relatif/film.mp4', path.join(root, 'notes.txt'), 42]), 1);
  const { entries } = await lib.scan();
  assert.ok(entries.some((e: any) => path.basename(e.path) === 'IMG_2041.MOV'));
  assert.equal(entries.length, 3);
});

test('les choix survivent à la fermeture de l’application (c’était le défaut)', async () => {
  const again = createVideoLib({ configFile: cfg }); // « redémarrage »
  assert.deepEqual(again.state().folders, [path.resolve(movies)]);
  assert.equal(again.state().files.length, 1);
  const { entries } = await again.scan();
  assert.equal(entries.length, 3);
});

test('un fichier déplacé ou supprimé disparaît de l’analyse (l’application le signalera « introuvable »)', async () => {
  const tmp = path.join(root, 'ephemere.mp4');
  fs.writeFileSync(tmp, bytes);
  const lib = createVideoLib({ configFile: cfg });
  lib.addFiles([tmp]);
  assert.equal((await lib.scan()).entries.length, 4);
  fs.unlinkSync(tmp);
  assert.equal((await lib.scan()).entries.length, 3);
  const gone = path.join(root, 'dossier-disparu');
  fs.mkdirSync(gone);
  lib.addFolder(gone);
  fs.rmdirSync(gone);
  assert.deepEqual((await lib.scan()).missingFolders, [path.resolve(gone)]);
});

test('retirer un dossier ou un fichier', async () => {
  const lib = createVideoLib({ configFile: path.join(root, 'autre.json') });
  lib.addFolder(movies);
  lib.addFiles([lonely]);
  lib.remove(movies);
  assert.equal((await lib.scan()).entries.length, 1);
  lib.remove(lonely);
  assert.equal((await lib.scan()).entries.length, 0);
});

test('un dossier parent remplace ses sous-dossiers', () => {
  const lib = createVideoLib({ configFile: path.join(root, 'tiers.json') });
  lib.addFolder(path.join(movies, 'Séries'));
  lib.addFolder(movies);
  lib.addFolder(path.join(movies, 'Séries', 'Saison 1')); // déjà couvert
  assert.deepEqual(lib.state().folders, [path.resolve(movies)]);
});


test('une vidéo retirée de la vidéothèque reste sur le disque et ne revient pas au scan du dossier', async () => {
  const localRoot = path.join(root, 'exclusion');
  fs.mkdirSync(localRoot, { recursive: true });
  const keep = path.join(localRoot, 'garder.mp4');
  const hide = path.join(localRoot, 'masquer.mp4');
  fs.writeFileSync(keep, bytes);
  fs.writeFileSync(hide, bytes);
  const localCfg = path.join(root, 'exclusion.json');
  const lib = createVideoLib({ configFile: localCfg });
  lib.addFolder(localRoot);
  assert.equal((await lib.scan()).entries.length, 2);
  lib.excludeFile(hide);
  assert.equal(fs.existsSync(hide), true);
  assert.deepEqual((await lib.scan()).entries.map((e: any) => path.basename(e.path)), ['garder.mp4']);
  const restarted = createVideoLib({ configFile: localCfg });
  assert.deepEqual((await restarted.scan()).entries.map((e: any) => path.basename(e.path)), ['garder.mp4']);
  restarted.addFolder(localRoot); // réajouter la source réactive les éléments masqués
  assert.equal((await restarted.scan()).entries.length, 2);
});

test('sécurité : seules les vidéos des dossiers/fichiers choisis sont diffusables', () => {
  const lib = createVideoLib({ configFile: cfg });
  assert.equal(lib.isAllowed(path.join(movies, 'film 2019.mp4')), true);
  assert.equal(lib.isAllowed(lonely), true);
  assert.equal(lib.isAllowed(secret), false); // vidéo hors des dossiers choisis
  assert.equal(lib.isAllowed(path.join(movies, 'notes.txt')), false); // pas une vidéo
  assert.equal(lib.isAllowed(path.join(movies, '..', 'secret.mp4')), false); // remontée de dossier
  assert.equal(lib.isAllowed('film.mp4'), false); // chemin relatif
  assert.equal(lib.isAllowed(path.join(movies, 'a\0.mp4')), false);
  assert.equal(lib.isAllowed(undefined as any), false);
});

function get(port: number, p: string, headers: Record<string, string> = {}, method = 'GET'): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/__video?p=' + encodeURIComponent(p), headers, method }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode || 0, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('diffusion : fichier entier, avance dans la vidéo (Range), fin de fichier, plage invalide, accès refusé', async () => {
  const lib = createVideoLib({ configFile: cfg });
  const srv = http.createServer((req, res) => lib.serve(req, res));
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
  const port = (srv.address() as any).port;
  const f = path.join(movies, 'Séries', 'Saison 1', 'Ma Série S01E02 été.mkv'); // nom avec accents et espaces
  try {
    const full = await get(port, f);
    assert.equal(full.status, 200);
    assert.equal(full.headers['accept-ranges'], 'bytes');
    assert.equal(full.headers['content-type'], 'video/x-matroska');
    assert.deepEqual(full.body, bytes);

    const mid = await get(port, f, { Range: 'bytes=100-199' });
    assert.equal(mid.status, 206);
    assert.equal(mid.headers['content-range'], 'bytes 100-199/1000');
    assert.deepEqual(mid.body, bytes.subarray(100, 200));

    const open = await get(port, f, { Range: 'bytes=900-' });
    assert.equal(open.status, 206);
    assert.equal(open.body.length, 100);

    const tail = await get(port, f, { Range: 'bytes=-50' });
    assert.equal(tail.status, 206);
    assert.deepEqual(tail.body, bytes.subarray(950));

    const over = await get(port, f, { Range: 'bytes=990-5000' });
    assert.equal(over.status, 206);
    assert.equal(over.body.length, 10);

    assert.equal((await get(port, f, { Range: 'bytes=2000-3000' })).status, 416);
    assert.equal((await get(port, f, { Range: 'bytes=500-100' })).status, 416);
    assert.equal((await get(port, secret)).status, 403);
    assert.equal((await get(port, path.join(movies, "inexistant.mp4"))).status, 404); // dans un dossier autorisé mais absent du disque : introuvable (pas interdit)
    const head = await get(port, f, {}, 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.body.length, 0);
    assert.equal(head.headers['content-length'], '1000');
  } finally {
    srv.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
