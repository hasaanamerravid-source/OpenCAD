// Generates the simple OpenCAD app icon as a dependency-free 1024×1024 PNG.
// The mark is a neutral steel tile with a geometric drafting compass/crosshair.
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SIZE = 1024;
const pixels = new Uint8Array(SIZE * SIZE * 4);

function blend(x, y, color, alpha = 1) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
  const i = (y * SIZE + x) * 4;
  const a = Math.max(0, Math.min(1, alpha * (color[3] ?? 255) / 255));
  if (a === 0) return;
  pixels[i] = Math.round(color[0] * a + pixels[i] * (1 - a));
  pixels[i + 1] = Math.round(color[1] * a + pixels[i + 1] * (1 - a));
  pixels[i + 2] = Math.round(color[2] * a + pixels[i + 2] * (1 - a));
  pixels[i + 3] = 255;
}

function roundedRect(x0, y0, x1, y1, r, color) {
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const dx = Math.max(x0 + r - x, 0, x - (x1 - r - 1));
      const dy = Math.max(y0 + r - y, 0, y - (y1 - r - 1));
      if (dx * dx + dy * dy <= r * r) blend(x, y, color);
    }
  }
}

function line(x0, y0, x1, y1, width, color) {
  const minX = Math.floor(Math.min(x0, x1) - width);
  const maxX = Math.ceil(Math.max(x0, x1) + width);
  const minY = Math.floor(Math.min(y0, y1) - width);
  const maxY = Math.ceil(Math.max(y0, y1) + width);
  const vx = x1 - x0;
  const vy = y1 - y0;
  const len2 = vx * vx + vy * vy || 1;
  const radius = width / 2;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const t = Math.max(0, Math.min(1, ((x - x0) * vx + (y - y0) * vy) / len2));
      const px = x0 + t * vx;
      const py = y0 + t * vy;
      const d = Math.hypot(x - px, y - py);
      if (d <= radius) blend(x, y, color, Math.min(1, radius - d + 0.5));
    }
  }
}

function ring(xc, yc, radius, width, color) {
  const outer = radius + width / 2 + 1;
  for (let y = Math.floor(yc - outer); y <= Math.ceil(yc + outer); y++) {
    for (let x = Math.floor(xc - outer); x <= Math.ceil(xc + outer); x++) {
      const d = Math.abs(Math.hypot(x - xc, y - yc) - radius);
      if (d <= width / 2) blend(x, y, color, Math.min(1, width / 2 - d + 0.5));
    }
  }
}

const tile = [27, 36, 48, 255];
const tileEdge = [90, 169, 255, 96];
const accent = [90, 169, 255, 255];
const pale = [232, 234, 237, 255];

// Flat rounded application tile.
roundedRect(32, 32, 992, 992, 208, tile);
ring(512, 512, 466, 6, tileEdge);

// Geometric drafting compass / crosshair mark (no letter monogram).
ring(512, 512, 276, 34, accent);
line(512, 136, 512, 300, 28, pale);
line(512, 724, 512, 888, 28, pale);
line(136, 512, 300, 512, 28, pale);
line(724, 512, 888, 512, 28, pale);
ring(512, 512, 46, 40, pale);

// PNG encoding.
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])));
  return Buffer.concat([length, typeBuffer, data, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8;
ihdr[9] = 6;

const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0;
  raw.set(
    pixels.subarray(y * SIZE * 4, (y + 1) * SIZE * 4),
    y * (SIZE * 4 + 1) + 1,
  );
}

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const output = resolve(dirname(fileURLToPath(import.meta.url)), "..", "app-icon.png");
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, png);
console.log(`Generated ${output} (${png.length} bytes)`);
