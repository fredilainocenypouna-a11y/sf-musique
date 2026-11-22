// Podcasts : lecture des flux RSS, recherche (iTunes), téléchargement des épisodes et diffusion hors-ligne
const { app, ipcMain } = require("electron");
const fs = require("fs");
const path = require("path");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");

const MIME = {
  ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".aac": "audio/aac", ".ogg": "audio/ogg",
  ".opus": "audio/ogg", ".wav": "audio/wav", ".flac": "audio/flac", ".mp4": "audio/mp4"
};
const FILE_RE = /^[a-z0-9_]{3,80}\.(mp3|m4a|aac|ogg|opus|wav|flac|mp4)$/;
const ID_RE = /^[a-z0-9_]{3,80}$/;
const MAX_FEED = 15 * 1024 * 1024;
const UA = "SFMusique/2.10 (+podcasts)";
const active = new Map(); // id -> AbortController

const dir = () => {
  const d = path.join(app.getPath("userData"), "podcasts");
  try { fs.mkdirSync(d, { recursive: true }); } catch {}
  return d;
};

// Refuse les adresses locales / privées (le flux RSS vient d'Internet, jamais du réseau de l'utilisateur)
function safeUrl(u) {
  let x;
  try { x = new URL(String(u)); } catch { return null; }
  if (x.protocol !== "http:" && x.protocol !== "https:") return null;
  const h = x.hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h === "::1" || h.startsWith("[")) return null;
  return x.toString();
}

async function fetchText(url) {
  const u = safeUrl(url);
  if (!u) throw new Error("Adresse non valide");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(u, { signal: ctrl.signal, redirect: "follow", headers: { "User-Agent": UA, Accept: "application/rss+xml, application/xml, text/xml, application/json, */*" } });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const len = Number(res.headers.get("content-length") || 0);
    if (len > MAX_FEED) throw new Error("Flux trop volumineux");
    const text = await res.text();
    if (text.length > MAX_FEED) throw new Error("Flux trop volumineux");
    return text;
  } finally { clearTimeout(timer); }
}

async function download(sender, id, url) {
  const u = safeUrl(url);
  if (!u || !ID_RE.test(id)) throw new Error("Adresse non valide");
  if (active.has(id)) throw new Error("Déjà en cours");
  const ctrl = new AbortController();
  active.set(id, ctrl);
  const part = path.join(dir(), id + ".part");
  try {
    const res = await fetch(u, { signal: ctrl.signal, redirect: "follow", headers: { "User-Agent": UA } });
    if (!res.ok || !res.body) throw new Error("HTTP " + res.status);
    const ct = String(res.headers.get("content-type") || "").toLowerCase();
    let ext = path.extname(new URL(res.url || u).pathname).toLowerCase();
    if (!MIME[ext]) {
      ext = ct.includes("mp4") || ct.includes("m4a") || ct.includes("aac") ? ".m4a" : ct.includes("ogg") ? ".ogg" : ct.includes("wav") ? ".wav" : ".mp3";
    }
    const total = Number(res.headers.get("content-length") || 0);
    let received = 0, last = 0;
    const src = Readable.fromWeb(res.body);
    src.on("data", (c) => {
      received += c.length;
      const now = Date.now();
      if (now - last > 400 && !sender.isDestroyed()) { last = now; sender.send("pod:progress", { id, received, total }); }
    });
    await pipeline(src, fs.createWriteStream(part));
    const file = id + ext;
    fs.renameSync(part, path.join(dir(), file));
    return { file, size: received };
  } catch (e) {
    try { fs.unlinkSync(part); } catch {}
    throw ctrl.signal.aborted ? new Error("Annulé") : e;
  } finally { active.delete(id); }
}

function serve(req, res) {
  const host = String(req.headers.host || "");
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) { res.writeHead(403); return res.end(); }
  let f = "";
  try { f = new URL(req.url, "http://127.0.0.1").searchParams.get("f") || ""; } catch {}
  if (!FILE_RE.test(f)) { res.writeHead(403); return res.end(); }
  const p = path.join(dir(), f);
  fs.stat(p, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end(); }
    const type = MIME[path.extname(p).toLowerCase()] || "audio/mpeg";
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ""));
    let start = 0, end = st.size - 1, status = 200;
    if (m && (m[1] || m[2])) {
      if (m[1]) { start = parseInt(m[1], 10); if (m[2]) end = Math.min(parseInt(m[2], 10), end); }
      else { start = Math.max(0, st.size - parseInt(m[2], 10)); }
      if (start > end || start >= st.size) { res.writeHead(416, { "Content-Range": "bytes */" + st.size }); return res.end(); }
      status = 206;
    }
    const h = { "Content-Type": type, "Accept-Ranges": "bytes", "Content-Length": end - start + 1 };
    if (status === 206) h["Content-Range"] = `bytes ${start}-${end}/${st.size}`;
    res.writeHead(status, h);
    const s = fs.createReadStream(p, { start, end });
    s.on("error", () => res.destroy());
    res.on("close", () => s.destroy());
    s.pipe(res);
  });
}

function register() {
  ipcMain.handle("pod:fetch", (e, url) => fetchText(url));
  ipcMain.handle("pod:download", (e, id, url) => download(e.sender, String(id), url));
  ipcMain.handle("pod:cancel", (e, id) => { const c = active.get(String(id)); if (c) c.abort(); return true; });
  ipcMain.handle("pod:remove", (e, file) => {
    if (!FILE_RE.test(String(file))) return false;
    try { fs.unlinkSync(path.join(dir(), String(file))); return true; } catch { return false; }
  });
  // Fichiers réellement présents (pour nettoyer l'index si l'utilisateur supprime un fichier à la main)
  ipcMain.handle("pod:files", () => { try { return fs.readdirSync(dir()).filter((f) => FILE_RE.test(f)); } catch { return []; } });
}

module.exports = { register, serve };
