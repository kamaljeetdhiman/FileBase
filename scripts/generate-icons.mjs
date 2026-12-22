/**
 * Pure-Node PNG + ICO generator for FileBase.
 * Renders a crisp emerald-pine rounded-square icon containing clean white ledger grid lines.
 * Produces build/icon.png (256x256) and build/icon.ico (16/32/48/64/128/256 PNG-in-ICO).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUTPUT_DIR = path.resolve(process.cwd(), 'build');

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
  const aa = 1.15 / size;

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      const u = (px + 0.5) / size;
      const v = (py + 0.5) / size;
      const idx = (py * size + px) * 4;

      // Outer rounded square (emerald-pine gradient)
      const bgD = roundedRectSdf(u, v, 0.5, 0.5, 0.45, 0.45, 0.19);
      const bgCov = clamp01(0.5 - bgD / aa);
      if (bgCov > 0) {
        const t = clamp01((u * 0.35 + v * 0.85) * 0.95);
        const r = Math.round(18 * (1 - t) + 10 * t); // #127B58 -> #0A523B
        const g = Math.round(128 * (1 - t) + 84 * t);
        const b = Math.round(92 * (1 - t) + 61 * t);
        blendPixel(buf, idx, r, g, b, bgCov);

        // Smooth inner top bevel highlight (no hard horizontal cutoff)
        const rimD = roundedRectSdf(u, v, 0.5, 0.5, 0.435, 0.435, 0.178);
        const rimBand = clamp01(1 - Math.abs(rimD) / (0.012 + aa));
        const rimFade = Math.pow(clamp01(1 - v * 1.15), 1.6);
        if (rimBand > 0 && rimFade > 0) {
          blendPixel(buf, idx, 167, 243, 208, rimBand * 0.22 * rimFade);
        }
      }

      // Crisp ledger sheet card inside
      const cardD = roundedRectSdf(u, v, 0.5, 0.505, 0.275, 0.29, 0.055);
      const cardCov = clamp01(0.5 - cardD / aa);
      if (cardCov > 0) {
        blendPixel(buf, idx, 250, 252, 251, cardCov);

        // Header bar clipped seamlessly inside the rounded card
        const hdrCov = clamp01((0.37 - v) / aa) * cardCov;
        if (hdrCov > 0) {
          blendPixel(buf, idx, 211, 240, 228, hdrCov);
        }

        // Single-pass grid divider mask (no double-darkened intersections)
        const lineHalf = Math.max(0.007, 0.45 / size);
        let gridCov = 0;
        for (const ry of [0.37, 0.51, 0.65]) {
          const d = Math.abs(v - ry);
          gridCov = Math.max(gridCov, clamp01((lineHalf + aa - d) / aa));
        }
        if (v >= 0.37) {
          const colD = Math.abs(u - 0.565);
          gridCov = Math.max(gridCov, clamp01((lineHalf + aa - colD) / aa));
        }
        if (gridCov > 0) {
          blendPixel(buf, idx, 15, 107, 78, gridCov * cardCov * 0.34);
        }

        // Stylized emerald header pills
        const bar1 = roundedRectSdf(u, v, 0.39, 0.296, 0.095, 0.022, 0.011);
        const bar1Cov = clamp01(0.5 - bar1 / aa) * cardCov;
        if (bar1Cov > 0) blendPixel(buf, idx, 15, 107, 78, bar1Cov);

        const dot = roundedRectSdf(u, v, 0.67, 0.296, 0.048, 0.022, 0.011);
        const dotCov = clamp01(0.5 - dot / aa) * cardCov;
        if (dotCov > 0) blendPixel(buf, idx, 15, 107, 78, dotCov * 0.72);

        // Filled data bars in rows (representing crisp ledger entries)
        const entries = [
          [0.39, 0.44, 0.11, 0.019],
          [0.67, 0.44, 0.055, 0.019],
          [0.378, 0.58, 0.098, 0.019],
          [0.67, 0.58, 0.055, 0.019],
          [0.398, 0.72, 0.118, 0.02],
          [0.67, 0.72, 0.06, 0.022],
        ];
        for (let i = 0; i < entries.length; i += 1) {
          const [ex, ey, ehw, ehh] = entries[i];
          const ed = roundedRectSdf(u, v, ex, ey, ehw, ehh, 0.01);
          const ec = clamp01(0.5 - ed / aa) * cardCov;
          if (ec > 0) {
            if (i === 5) {
              // Accent total cell
              blendPixel(buf, idx, 15, 107, 78, ec);
            } else if (i % 2 === 1) {
              blendPixel(buf, idx, 15, 107, 78, ec * 0.62);
            } else {
              blendPixel(buf, idx, 45, 72, 63, ec * 0.58);
            }
          }
        }
      }
    }
  }

  return encodePng(size, size, buf);
}

function encodeIco(pngBuffers, sizes) {
  const count = pngBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: ICO
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (let i = 0; i < count; i += 1) {
    const size = sizes[i];
    const png = pngBuffers[i];
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0; // palette colors
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...pngBuffers]);
}

fs.mkdirSync(OUTPUT_DIR, { recursive: true });
const sizes = [16, 32, 48, 64, 128, 256];
const pngs = sizes.map((s) => renderIcon(s));
fs.writeFileSync(path.join(OUTPUT_DIR, 'icon.png'), pngs[pngs.length - 1]);
fs.writeFileSync(path.join(OUTPUT_DIR, 'icon.ico'), encodeIco(pngs, sizes));
console.log(`Generated build/icon.png (256x256) and build/icon.ico (${sizes.join(', ')}px)`);
