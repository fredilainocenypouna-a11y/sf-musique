// Génère les visuels Windows exigés par le paquet MSIX (Microsoft Store) :
//   build/icon.png, build/icon.ico
//   build/appx/StoreLogo.png, Square44x44Logo.png, Square150x150Logo.png,
//   Wide310x150Logo.png, LargeTile.png, SmallTile.png, SplashScreen.png
//
// Aucune dépendance : décodage/encodage PNG + redimensionnement en JS pur.
// Lancement : node scripts/windows-store-assets.mjs   (ou : npm run build:icons)

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync, deflateSync } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(ROOT, 'resources', 'icon-only.png');
const TILE_BG = [0x04, 0x0d, 0x21]; // même couleur que la fenêtre (#040D21)

/* ------------------------------- lecture PNG ------------------------------ */

function decodePng(buf) {
  if (buf.length < 8 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error('PNG invalide');
  let pos = 8;
  let width = 0, height = 0, bitDepth = 8, colorType = 6, interlace = 0;
  let palette = null, trns = null;
  const idat = [];

  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }

  if (bitDepth !== 8) throw new Error(`Profondeur ${bitDepth} bits non gérée`);
  if (interlace !== 0) throw new Error('PNG entrelacé non géré');

  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`Type de couleur ${colorType} non géré`);

  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const pixels = new Uint8Array(height * stride);
  let prev = new Uint8Array(stride);

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = new Uint8Array(stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? out[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let v = line[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) throw new Error(`Filtre PNG ${filter} inconnu`);
      out[i] = v & 0xff;
    }
    pixels.set(out, y * stride);
    prev = out;
  }

  // Conversion en RGBA
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, n = width * height; i < n; i++) {
    let r, g, b, a = 255;
    if (colorType === 0) { r = g = b = pixels[i]; }
    else if (colorType === 4) { r = g = b = pixels[i * 2]; a = pixels[i * 2 + 1]; }
    else if (colorType === 2) { r = pixels[i * 3]; g = pixels[i * 3 + 1]; b = pixels[i * 3 + 2]; }
    else if (colorType === 6) { r = pixels[i * 4]; g = pixels[i * 4 + 1]; b = pixels[i * 4 + 2]; a = pixels[i * 4 + 3]; }
    else {
      const idx = pixels[i];
      r = palette[idx * 3]; g = palette[idx * 3 + 1]; b = palette[idx * 3 + 2];
      if (trns && idx < trns.length) a = trns[idx];
    }
    rgba[i * 4] = r; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = b; rgba[i * 4 + 3] = a;
  }
  return { width, height, data: rgba };
}

/* ------------------------------ écriture PNG ------------------------------ */

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;  // 8 bits
  ihdr[9] = 6;  // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* --------------------------- redimensionnement --------------------------- */

/** Rééchantillonnage par moyenne de surface (prémultiplié pour éviter les liserés). */
function resize(src, sw, sh, dw, dh) {
  const out = new Uint8Array(dw * dh * 4);
  const xr = sw / dw, yr = sh / dh;
  for (let y = 0; y < dh; y++) {
    const sy0 = y * yr, sy1 = (y + 1) * yr;
    const yy0 = Math.max(0, Math.floor(sy0)), yy1 = Math.min(sh, Math.ceil(sy1));
    for (let x = 0; x < dw; x++) {
      const sx0 = x * xr, sx1 = (x + 1) * xr;
      const xx0 = Math.max(0, Math.floor(sx0)), xx1 = Math.min(sw, Math.ceil(sx1));
      let r = 0, g = 0, b = 0, al = 0, wsum = 0;
      for (let sy = yy0; sy < yy1; sy++) {
        const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
        if (wy <= 0) continue;
        for (let sx = xx0; sx < xx1; sx++) {
          const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0);
          if (wx <= 0) continue;
          const w = wx * wy, i = (sy * sw + sx) * 4, a = src[i + 3] / 255;
          r += src[i] * a * w; g += src[i + 1] * a * w; b += src[i + 2] * a * w;
          al += a * w; wsum += w;
        }
      }
      const o = (y * dw + x) * 4;
      if (wsum > 0 && al > 0) {
        out[o] = Math.round(r / al);
        out[o + 1] = Math.round(g / al);
        out[o + 2] = Math.round(b / al);
        out[o + 3] = Math.round((al / wsum) * 255);
      }
    }
  }
  return out;
}

/** Icône carrée, transparence conservée. */
function square(icon, size) {
  return resize(icon.data, icon.width, icon.height, size, size);
}

/** Composition sur fond opaque : logo centré occupant `ratio` de la hauteur. */
function onCanvas(icon, w, h, ratio) {
  const canvas = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    canvas[i * 4] = TILE_BG[0];
    canvas[i * 4 + 1] = TILE_BG[1];
    canvas[i * 4 + 2] = TILE_BG[2];
    canvas[i * 4 + 3] = 255;
  }
  const box = Math.min(h, w) * ratio;
  const drawW = Math.round(box), drawH = Math.round(box);
  const scaled = square(icon, Math.max(drawW, drawH));
  const ox = Math.round((w - drawW) / 2), oy = Math.round((h - drawH) / 2);
  for (let y = 0; y < drawH; y++) {
    for (let x = 0; x < drawW; x++) {
      const si = (y * drawW + x) * 4;
      const a = scaled[si + 3] / 255;
      if (a === 0) continue;
      const di = ((oy + y) * w + ox + x) * 4;
      canvas[di] = Math.round(scaled[si] * a + canvas[di] * (1 - a));
      canvas[di + 1] = Math.round(scaled[si + 1] * a + canvas[di + 1] * (1 - a));
      canvas[di + 2] = Math.round(scaled[si + 2] * a + canvas[di + 2] * (1 - a));
      canvas[di + 3] = 255;
    }
  }
  return canvas;
}

/* ---------------------------------- ICO ---------------------------------- */

function buildIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);           // type icône
  header.writeUInt16LE(entries.length, 4);
  let offset = 6 + entries.length * 16;
  const dir = [];
  for (const e of entries) {
    const b = Buffer.alloc(16);
    b[0] = e.size >= 256 ? 0 : e.size;
    b[1] = e.size >= 256 ? 0 : e.size;
    b[2] = 0; b[3] = 0;
    b.writeUInt16LE(1, 4);              // plans
    b.writeUInt16LE(32, 6);             // bits par pixel
    b.writeUInt32LE(e.png.length, 8);
    b.writeUInt32LE(offset, 12);
    offset += e.png.length;
    dir.push(b);
  }
  return Buffer.concat([header, ...dir, ...entries.map((e) => e.png)]);
}

/* ---------------------------------- main --------------------------------- */

const icon = decodePng(readFileSync(SOURCE));
console.log(`Source : ${SOURCE} (${icon.width}x${icon.height})`);

const buildDir = join(ROOT, 'build');
const appxDir = join(buildDir, 'appx');
mkdirSync(appxDir, { recursive: true });

const write = (path, buf) => {
  writeFileSync(path, buf);
  console.log('  ✓', path.slice(ROOT.length + 1));
};

// Icône de l'application (fenêtre, barre des tâches, installeur NSIS)
write(join(buildDir, 'icon.png'), encodePng(1024, 1024, square(icon, 1024)));
write(join(buildDir, 'icon.ico'), buildIco(
  [16, 24, 32, 48, 64, 128, 256].map((size) => ({
    size,
    png: encodePng(size, size, square(icon, size)),
  }))
));

// Tuiles du paquet MSIX (cf. build/appx dans package.json)
const tiles = [
  ['StoreLogo.png', 50, 50, 'square'],
  ['Square44x44Logo.png', 44, 44, 'square'],
  ['Square150x150Logo.png', 150, 150, 'square'],
  ['SmallTile.png', 71, 71, 'square'],
  ['LargeTile.png', 310, 310, 'square'],
  ['Wide310x150Logo.png', 310, 150, 'wide'],
  ['SplashScreen.png', 620, 300, 'wide'],
];

for (const [name, w, h, mode] of tiles) {
  const pixels = mode === 'square' && w === h ? square(icon, w) : onCanvas(icon, w, h, 0.72);
  write(join(appxDir, name), encodePng(w, h, pixels));
}

console.log('\nVisuels Windows générés. Étape suivante : npm run build:store');
