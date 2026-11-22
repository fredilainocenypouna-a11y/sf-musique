// Scénario complet de l'utilisateur : ajouter un dossier, fermer l'application, la rouvrir, relire la vidéo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { mergeNative, restoreVideos, serializableVideos } from '../services/videoLibrary';

const require = createRequire(import.meta.url);
const { createVideoLib } = require('../../videolib-core.cjs');

test('dossier analysé → application fermée → rouverte → la vidéo se relit (octet pour octet) et la reprise est gardée', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sfvid2-'));
  const dir = path.join(root, 'Mes vidéos');
  fs.mkdirSync(path.join(dir, 'Drama'), { recursive: true });
  const content = Buffer.from(Array.from({ length: 5000 }, (_, i) => (i * 7) % 256));
  fs.writeFileSync(path.join(dir, 'Drama', 'Ma Série S01E03.mp4'), content);
  fs.writeFileSync(path.join(dir, 'IMG_2041.mp4'), content);
  const cfg = path.join(root, 'videolib.json');
  const storage = new Map<string, string>(); // « localStorage » entre deux sessions

  // ---- Session 1 : l'utilisateur choisit le dossier
  {
    const lib = createVideoLib({ configFile: cfg });
    lib.addFolder(dir);
    const scan = await lib.scan();
    const merged = mergeNative([], scan.entries, 1);
    assert.equal(merged.added, 2, 'les deux vidéos du dossier doivent être trouvées (c’était le défaut)');
    const watched = merged.items.map((v: any) => (v.nativePath.endsWith('IMG_2041.mp4') ? { ...v, lastPosition: 123 } : v));
    storage.set('videos', JSON.stringify(serializableVideos(watched)));
  } // ← l'application est fermée : plus rien en mémoire

  // ---- Session 2 : l'application rouverte
  const lib2 = createVideoLib({ configFile: cfg });
  const srv = http.createServer((req, res) => lib2.serve(req, res));
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
  const port = (srv.address() as any).port;
  (globalThis as any).window = { sf: { vlib: {} } };
  (globalThis as any).location = { origin: `http://127.0.0.1:${port}` };
  try {
    const restored: any[] = restoreVideos(JSON.parse(storage.get('videos')!));
    assert.equal(restored.length, 2);
    assert.ok(restored.every((v) => v.videoUrl && !v.missing));
    assert.equal(restored.find((v) => v.nativePath.endsWith('IMG_2041.mp4')).lastPosition, 123, 'la reprise de lecture doit survivre');

    // la nouvelle analyse n'ajoute rien et ne signale rien de manquant
    const scan2 = await lib2.scan();
    const again = mergeNative(restored, scan2.entries, 2);
    assert.equal(again.added, 0);
    assert.equal(again.missing, 0);

    // le lecteur demande la vidéo à l'adresse reconstruite : il reçoit bien le fichier, y compris en avançant (Range)
    const target = again.items.find((v: any) => v.nativePath.endsWith('Ma Série S01E03.mp4')) as any;
    const get = (headers: Record<string, string> = {}) =>
      new Promise<{ status: number; body: Buffer }>((resolve, reject) => {
        const u = new URL(target.videoUrl);
        http.get({ host: u.hostname, port: u.port, path: u.pathname + u.search, headers }, (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks) }));
        }).on('error', reject);
      });
    const full = await get();
    assert.equal(full.status, 200);
    assert.deepEqual(full.body, content);
    const seek = await get({ Range: 'bytes=2500-' });
    assert.equal(seek.status, 206);
    assert.deepEqual(seek.body, content.subarray(2500));

    // le fichier est supprimé du disque : il est signalé « introuvable », pas effacé en silence
    fs.unlinkSync(path.join(dir, 'IMG_2041.mp4'));
    const after = mergeNative(again.items, (await lib2.scan()).entries, 3);
    assert.equal(after.missing, 1);
    assert.equal(after.items.length, 2);
    assert.equal((after.items.find((v: any) => v.nativePath.endsWith('IMG_2041.mp4')) as any).missing, true);
  } finally {
    delete (globalThis as any).window;
    delete (globalThis as any).location;
    srv.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
