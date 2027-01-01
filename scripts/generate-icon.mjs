// Generates the OpenCAD app icon as a dependency-free 1024×1024 PNG.
// Flat crimson tile with a white geometric drafting "A" mark, matching
// public/icon.svg and src/components/BrandMark.tsx.
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SIZE = 1024;
const pixels = new Uint8Array(SIZE * SIZE * 4);

function blend(x, y, color, alpha = 1) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
  const i = (Math.floor(y) * SIZE + Math.floor(x)) * 4;
  const a = Math.max(0, Math.min(1, alpha * (color[3] ?? 255) / 255));
  if (a === 0) return;
  pixels[i] = Math.round(color[0] * a + pixels[i] * (1 - a));
  pixels[i + 1] = Math.round(color[1] * a + pixels[i + 1] * (1 - a));
  pixels[i + 2] = Math.round(color[2] * a + pixels[i + 2] * (1 - a));
  pixels[i + 3] = Math.round(pixels[i + 3] * (1 - a) + 255 * a);
}

function mix(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
    255,
  ];
}

function roundedRect(x0, y0, x1, y1, r, topColor, bottomColor = topColor) {
  for (let y = Math.floor(y0); y < y1; y++) {
    for (let x = Math.floor(x0); x < x1; x++) {
      const dx = Math.max(x0 + r - x - 0.5, 0, x + 0.5 - (x1 - r));
      const dy = Math.max(y0 + r - y - 0.5, 0, y + 0.5 - (y1 - r));
      const dist = Math.hypot(dx, dy) - r;
      if (dist <= 0.5) {
        const color = mix(topColor, bottomColor, (y - y0) / (y1 - y0));
        blend(x, y, color, Math.min(1, 0.5 - dist));
      }
    }
  }
}

function disc(cx, cy, radius, color) {
  const outer = Math.ceil(radius + 1);
  for (let y = Math.floor(cy - outer); y <= Math.ceil(cy + outer); y++) {
    for (let x = Math.floor(cx - outer); x <= Math.ceil(cx + outer); x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d <= radius + 0.5) {
        blend(x, y, color, Math.min(1, radius + 0.5 - d));
      }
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
      const t = Math.max(0, Math.min(1, ((x + 0.5 - x0) * vx + (y + 0.5 - y0) * vy) / len2));
      const px = x0 + t * vx;
      const py = y0 + t * vy;
      const d = Math.hypot(x + 0.5 - px, y + 0.5 - py);
      if (d <= radius + 0.5) blend(x, y, color, Math.min(1, radius + 0.5 - d));
    }
  }
}

// Icon proportions mirror the 64-unit SVG viewBox: tile 1..63 with r=11.25,
// strokes rounded and optically centered.
const scale = SIZE / 64;
const white = [255, 255, 255, 255];

// Tile: crimson with a restrained vertical gradient.
roundedRect(40, 40, 984, 984, 180, [207, 54, 48, 255], [170, 32, 33, 255]);

// Drafting "A": two angled legs with a dimension crossbar.
const legWidth = 5.4 * scale;
const barWidth = 4.4 * scale;
const apex = { x: 32 * scale, y: 14 * scale };
const leftFoot = { x: 19 * scale, y: 50 * scale };
const rightFoot = { x: 45 * scale, y: 50 * scale };
line(leftFoot.x, leftFoot.y, apex.x, apex.y, legWidth, white);
line(apex.x, apex.y, rightFoot.x, rightFoot.y, legWidth, white);
disc(leftFoot.x, leftFoot.y, legWidth / 2, white);
disc(rightFoot.x, rightFoot.y, legWidth / 2, white);
disc(apex.x, apex.y, legWidth / 2, white);
line(24.7 * scale, 38.5 * scale, 39.3 * scale, 38.5 * scale, barWidth, white);
disc(24.7 * scale, 38.5 * scale, barWidth / 2, white);
disc(39.3 * scale, 38.5 * scale, barWidth / 2, white);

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
