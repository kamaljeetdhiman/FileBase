/**
 * Pure-Node PNG + ICO generator for FileBase.
 * Renders the new geometric FileBase mark (navy pill stem + dual emerald arms)
 * centered inside a crisp rounded-square tile for Windows taskbar, desktop, and installer icons.
 * Produces build/icon.png (256x256) and build/icon.ico (16/32/48/64/128/256 PNG-in-ICO).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUTPUT_DIR = path.resolve(process.cwd(), 'build');
const PUBLIC_ICONS_DIR = path.resolve(process.cwd(), 'public', 'icons');

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let bit = 0; bit < 8; bit += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // None filter
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function roundedRectSdf(x, y, cx, cy, hw, hh, r) {
  const dx = Math.abs(x - cx) - (hw - r);
  const dy = Math.abs(y - cy) - (hh - r);
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return outside + inside - r;
}

// Horizontal arm with flat left edge and pill-rounded right edge
function armSdf(x, y, xLeft, xRight, yTop, yBottom) {
  const cy = (yTop + yBottom) / 2;
  const r = (yBottom - yTop) / 2;
  // Flat left edge xLeft; right semicircle centered at xRight - r
  const cxRight = xRight - r;
  if (x >= cxRight) {
    return Math.hypot(x - cxRight, y - cy) - r;
  }
  const dxLeft = xLeft - x;
  const dy = Math.abs(y - cy) - r;
  return Math.max(dxLeft, dy);
}

function blendPixel(buf, idx, r, g, b, a) {
  const srcA = Math.max(0, Math.min(1, a));
  const dstA = buf[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * srcA + buf[idx] * dstA * (1 - srcA)) / outA);
  buf[idx + 1] = Math.round((g * srcA + buf[idx + 1] * dstA * (1 - srcA)) / outA);
  buf[idx + 2] = Math.round((b * srcA + buf[idx + 2] * dstA * (1 - srcA)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const aa = 1.2 / size;

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      const u = (px + 0.5) / size;
      const v = (py + 0.5) / size;
      const idx = (py * size + px) * 4;

      // Crisp light squircle tile so the navy + emerald mark reads cleanly on dark & light OS themes
      const bgD = roundedRectSdf(u, v, 0.5, 0.5, 0.46, 0.46, 0.21);
      const bgCov = clamp01(0.5 - bgD / aa);
      if (bgCov > 0) {
        const t = clamp01(v);
        const r = Math.round(255 * (1 - t) + 244 * t);
        const g = Math.round(255 * (1 - t) + 247 * t);
        const b = Math.round(255 * (1 - t) + 246 * t);
        blendPixel(buf, idx, r, g, b, bgCov);

        // Subtle outer hairline border
        const rimBand = clamp01(1 - Math.abs(bgD) / (0.012 + aa));
        if (rimBand > 0) {
          blendPixel(buf, idx, 26, 38, 57, rimBand * 0.14 * bgCov);
        }
      }

      // Vertical navy rounded-pill stem (x: 0.19..0.37, y: 0.18..0.82)
      const stemD = roundedRectSdf(u, v, 0.28, 0.5, 0.088, 0.32, 0.088);
      const stemCov = clamp01(0.5 - stemD / aa);
      if (stemCov > 0) {
        blendPixel(buf, idx, 26, 38, 57, stemCov); // #1A2639
      }

      // Top shorter emerald arm (x: 0.41..0.74, y: 0.18..0.41)
      const topArmD = armSdf(u, v, 0.41, 0.745, 0.18, 0.415);
      const topArmCov = clamp01(0.5 - topArmD / aa);
      if (topArmCov > 0) {
        blendPixel(buf, idx, 0, 148, 100, topArmCov); // #009464
      }

      // Bottom longer vibrant emerald arm (x: 0.41..0.82, y: 0.585..0.82)
      const botArmD = armSdf(u, v, 0.41, 0.815, 0.585, 0.82);
      const botArmCov = clamp01(0.5 - botArmD / aa);
      if (botArmCov > 0) {
        blendPixel(buf, idx, 5, 186, 120, botArmCov); // #05BA78
      }
    }
  }

  return encodePng(size, size, buf);
}

function encodeIco(pngBuffers, sizes) {
  const count = pngBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (let i = 0; i < count; i += 1) {
    const size = sizes[i];
    const png = pngBuffers[i];
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...pngBuffers]);
}

fs.mkdirSync(OUTPUT_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_ICONS_DIR, { recursive: true });
const sizes = [16, 32, 48, 64, 128, 256];
const pngs = sizes.map((s) => renderIcon(s));
fs.writeFileSync(path.join(OUTPUT_DIR, 'icon.png'), pngs[pngs.length - 1]);
fs.writeFileSync(path.join(OUTPUT_DIR, 'icon.ico'), encodeIco(pngs, sizes));
fs.writeFileSync(path.join(OUTPUT_DIR, 'google-oauth-logo-120.png'), renderIcon(120));
fs.writeFileSync(path.join(PUBLIC_ICONS_DIR, 'apple-touch-icon.png'), renderIcon(180));
fs.writeFileSync(path.join(PUBLIC_ICONS_DIR, 'icon-192.png'), renderIcon(192));
fs.writeFileSync(path.join(PUBLIC_ICONS_DIR, 'icon-512.png'), renderIcon(512));
console.log(`Generated build/icon.png, build/icon.ico (${sizes.join(', ')}px), and public/icons/ PWA icons`);
