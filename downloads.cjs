// Gestionnaire central de téléchargements HTTP(S) pour les contenus dont la source autorise le téléchargement.
const { app, ipcMain, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { URL } = require('url');
const active = new Map();
let senderWindow = null;
const MAX_REDIRECTS = 5;
const MAX_ITEMS = 500;
const defaultDir = () => path.join(app.getPath('downloads'), 'SF-Musique');
const stateFile = () => path.join(app.getPath('userData'), 'downloads-history.json');
let destination = null;
function ensureDir(p) { fs.mkdirSync(p, { recursive: true }); }
function readState() { try { const x = JSON.parse(fs.readFileSync(stateFile(), 'utf8')); return Array.isArray(x.items) ? x : { items: [] }; } catch { return { items: [] }; } }
function writeState(s) { try { fs.writeFileSync(stateFile(), JSON.stringify(s, null, 2)); } catch {} }
function safeUrl(raw) {
  let u; try { u = new URL(String(raw)); } catch { throw new Error('Adresse URL invalide.'); }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) throw new Error('Seules les adresses HTTP et HTTPS sont acceptées.');
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h === '::1' || h === '0.0.0.0' || /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) throw new Error('Les adresses réseau locales ne sont pas autorisées.');
  return u;
}
function cleanName(s) { return String(s || 'contenu').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/[. ]+$/g, '').slice(0, 160) || 'contenu'; }
function uniquePath(dir, name) { const ext = path.extname(name).slice(0, 16); const base = path.basename(name, ext).slice(0, 130); let p = path.join(dir, name), n = 1; while (fs.existsSync(p) || [...active.values()].some(x => x.path === p)) p = path.join(dir, `${base} (${n++})${ext}`); return p; }
function emit(item) { if (senderWindow && !senderWindow.isDestroyed()) senderWindow.webContents.send('downloads:update', item); }
function update(id, patch) { const s = readState(); const i = s.items.findIndex(x => x.id === id); if (i < 0) return; s.items[i] = { ...s.items[i], ...patch, updatedAt: Date.now() }; s.items = s.items.slice(-MAX_ITEMS); writeState(s); emit(s.items[i]); }
function request(url, redirects, headers = {}) {
  return new Promise((resolve, reject) => {
    const u = safeUrl(url); const lib = u.protocol === 'https:' ? https : http;
    const req = lib.get(u, { headers: { 'User-Agent': 'SF-Musique/3.0', ...headers }, timeout: 30000 }, res => {
      if ([301,302,303,307,308].includes(res.statusCode) && res.headers.location) {
        res.resume(); if (redirects >= MAX_REDIRECTS) return reject(new Error('Trop de redirections.'));
        let next; try { next = new URL(res.headers.location, u).toString(); safeUrl(next); } catch (e) { return reject(e); }
        return resolve(request(next, redirects + 1, headers));
      }
      resolve({ req, res, finalUrl: u.toString() });
    });
    req.on('timeout', () => req.destroy(new Error('Délai de connexion dépassé.')));
    req.on('error', reject);
  });
}
async function startDownload(id, rawUrl, title) {
  if (active.has(id)) throw new Error('Ce téléchargement est déjà actif.');
  const url = safeUrl(rawUrl).toString();
  const dir = destination || defaultDir(); ensureDir(dir);
  const ctrl = { req: null, stream: null, path: null, cancelled: false }; active.set(id, ctrl);
  update(id, { status: 'downloading', error: null, received: 0, total: 0 });
  try {
    let { req, res } = await request(url, 0); ctrl.req = req;
    if (res.statusCode < 200 || res.statusCode >= 300) { res.resume(); throw new Error(`Le serveur a répondu HTTP ${res.statusCode}.`); }
    const cd = String(res.headers['content-disposition'] || '');
    const match = /filename\*?=(?:UTF-8''|\")?([^\";]+)/i.exec(cd);
    let filename = match ? decodeURIComponent(match[1].replace(/"/g, '').trim()) : '';
    if (!filename) filename = path.basename(new URL(url).pathname) || cleanName(title || 'contenu.bin');
    filename = cleanName(filename);
    if (!path.extname(filename)) {
      const ct = String(res.headers['content-type'] || '').split(';')[0];
      const ext = ({ 'audio/mpeg':'.mp3','audio/mp4':'.m4a','audio/aac':'.aac','audio/ogg':'.ogg','audio/flac':'.flac','video/mp4':'.mp4','video/webm':'.webm','application/pdf':'.pdf' })[ct];
      if (ext) filename += ext;
    }
    const filePath = uniquePath(dir, filename); ctrl.path = filePath;
    const total = Number(res.headers['content-length'] || 0);
    update(id, { filename: path.basename(filePath), path: filePath, total, received: 0 });
    const out = fs.createWriteStream(filePath); ctrl.stream = out; let received = 0; let lastEmit = 0;
    await new Promise((resolve, reject) => {
      res.on('data', chunk => { received += chunk.length; const now = Date.now(); if (now - lastEmit > 250) { lastEmit = now; update(id, { received, total }); } });
      res.on('error', reject); out.on('error', reject); out.on('finish', resolve); res.pipe(out);
      out.on('close', () => { if (!out.writableFinished && !ctrl.cancelled) reject(new Error('Écriture interrompue.')); });
    });
    if (ctrl.cancelled) throw new Error('Téléchargement annulé.');
    update(id, { status: 'completed', received, total: total || received, completedAt: Date.now(), path: filePath });
    return { ok: true, id, path: filePath };
  } catch (e) {
    if (ctrl.path) { try { fs.unlinkSync(ctrl.path); } catch {} }
    update(id, { status: ctrl.cancelled ? 'cancelled' : 'error', error: ctrl.cancelled ? null : (e.message || 'Erreur de téléchargement.'), path: null });
    if (!ctrl.cancelled) throw e;
    return { ok: false, id, cancelled: true };
  } finally { active.delete(id); }
}
function register(getWindow) {
  senderWindow = null;
  ipcMain.handle('downloads:list', () => readState().items.sort((a,b) => (b.createdAt||0)-(a.createdAt||0)));
  ipcMain.handle('downloads:add', async (e, rawUrl, title) => {
    senderWindow = getWindow();
    const id = `dl_${Date.now()}_${Math.random().toString(36).slice(2,8)}`;
    const item = { id, url: String(rawUrl), title: cleanName(title || 'Téléchargement'), filename: '', path: null, status: 'queued', received: 0, total: 0, createdAt: Date.now(), updatedAt: Date.now(), error: null };
    const s = readState(); s.items.push(item); s.items = s.items.slice(-MAX_ITEMS); writeState(s);
    startDownload(id, rawUrl, title).catch(() => {});
    return { ok: true, id };
  });
  ipcMain.handle('downloads:cancel', (e, id) => { const c = active.get(String(id)); if (!c) return false; c.cancelled = true; c.req?.destroy(); c.stream?.destroy(); return true; });
  ipcMain.handle('downloads:remove', (e, id) => { const s = readState(); const i = s.items.findIndex(x => x.id === id); if (i < 0 || active.has(id)) return false; const item = s.items[i]; if (item.path) { try { fs.unlinkSync(item.path); } catch {} } s.items.splice(i,1); writeState(s); return true; });
  ipcMain.handle('downloads:open', async (e, id) => { const item = readState().items.find(x => x.id === id); if (!item?.path || !fs.existsSync(item.path)) return false; await shell.openPath(item.path); return true; });
  ipcMain.handle('downloads:folder', async () => { const win = getWindow(); const r = await dialog.showOpenDialog(win, { properties: ['openDirectory','createDirectory'], defaultPath: destination || defaultDir(), title: 'Choisir le dossier des téléchargements' }); if (r.canceled || !r.filePaths[0]) return destination || defaultDir(); destination = r.filePaths[0]; ensureDir(destination); return destination; });
  ipcMain.handle('downloads:location', () => destination || defaultDir());
}
module.exports = { register };
