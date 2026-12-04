// Renders the placeholder pixel-art app icons as PNGs, using only Node built-ins.
// Run: npm run icons  (output is committed under public/icons)
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const BG = [0x1b, 0x1d, 0x23];
const HUB = [0x4a, 0x54, 0x68];
const ORANGE = [0xe8, 0x79, 0x4a];
const YELLOW = [0xf2, 0xc9, 0x4c];
const BLUE = [0x56, 0xcc, 0xf2];

// 16x16 design: '.' background, 'h' hub body, 'o' orange, 'y'/'b' pebbles.
const DESIGN = [
  '................',
  '................',
  '..y.........b...',
  '.yy........bb...',
  '....ooooooooo...',
  '....ohhhhhhho...',
  '....ohhhohhho...',
  '....ohhooohho...',
  '....ohhhohhho...',
  '....ohhhhhhho...',
  '....ooooooooo...',
  '................',
  '..b..........y..',
  '.bb.........yy..',
  '................',
  '................',
].map((row) => row.padEnd(16, '.').slice(0, 16));

const COLORS = { '.': BG, h: HUB, o: ORANGE, y: YELLOW, b: BLUE };

/** Render the design at `size` px; `inset` (0..0.5) shrinks it for maskable icons. */
function render(size, inset = 0) {
  const px = Buffer.alloc(size * size * 3);
  const start = Math.round(size * inset);
  const inner = size - start * 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let c = BG;
      const ix = x - start;
      const iy = y - start;
      if (ix >= 0 && iy >= 0 && ix < inner && iy < inner) {
        c = COLORS[DESIGN[Math.floor((iy * 16) / inner)][Math.floor((ix * 16) / inner)]];
      }
      px.set(c, (y * size + x) * 3);
    }
  }
  return px;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, rgb) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0; // filter: none
    rgb.copy(raw, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = new URL('../public/icons/', import.meta.url);
mkdirSync(out, { recursive: true });
const icons = [
  ['icon-192.png', 192, 0],
  ['icon-512.png', 512, 0],
  // Maskable icons get cropped to a circle/squircle: keep the art in the middle 80%.
  ['maskable-192.png', 192, 0.1],
  ['maskable-512.png', 512, 0.1],
  ['apple-touch-icon.png', 180, 0.06],
  ['favicon-32.png', 32, 0],
];
for (const [name, size, inset] of icons) {
  writeFileSync(new URL(name, out), png(size, render(size, inset)));
  console.log('wrote', name);
}
