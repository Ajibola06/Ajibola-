const fs = require('fs');
fs.mkdirSync('sample-ct', { recursive: true });

function el(group, elem, vr, value) {
  let v = Buffer.isBuffer(value) ? value : Buffer.from(value);
  if (v.length % 2) v = Buffer.concat([v, Buffer.from(vr === 'UI' ? '\0' : ' ')]);
  const long = vr === 'OW' || vr === 'OB';
  const h = Buffer.alloc(long ? 12 : 8);
  h.writeUInt16LE(group, 0); h.writeUInt16LE(elem, 2); h.write(vr, 4);
  long ? h.writeUInt32LE(v.length, 8) : h.writeUInt16LE(v.length, 6);
  return Buffer.concat([h, v]);
}
const us = n => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const size = 256;

for (let z = 0; z < 30; z++) {
  const px = Buffer.alloc(size * size * 2);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const inside = (cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
    let hu = -1000;                                   // air
    if (inside(128, 128, 110, 85)) hu = 40;           // soft tissue
    if (inside(82, 120, 32, 25 + z)) hu = -800;       // lungs
    if (inside(174, 120, 32, 25 + z)) hu = -800;
    if (inside(128, 185, 16, 16)) hu = 700;           // bone
    px.writeInt16LE(hu + 1024, (y * size + x) * 2);
  }
  const syntax = el(2, 0x10, 'UI', '1.2.840.10008.1.2.1'); // uncompressed
  const len = Buffer.alloc(4); len.writeUInt32LE(syntax.length);
  const file = Buffer.concat([
    Buffer.alloc(128), Buffer.from('DICM'), el(2, 0, 'UL', len), syntax,
    el(8, 0x60, 'CS', 'CT'),
    el(0x10, 0x20, 'LO', 'TEST001'),
    el(0x20, 0x0e, 'UI', '1.2.3.4.5'),
    el(0x20, 0x13, 'IS', String(z + 1)),
    el(0x20, 0x32, 'DS', `0\\0\\${z * 5}`),
    el(0x20, 0x37, 'DS', '1\\0\\0\\0\\1\\0'),
    el(0x28, 2, 'US', us(1)),
    el(0x28, 4, 'CS', 'MONOCHROME2'),
    el(0x28, 0x10, 'US', us(size)),
    el(0x28, 0x11, 'US', us(size)),
    el(0x28, 0x30, 'DS', '1\\1'),
    el(0x28, 0x100, 'US', us(16)),
    el(0x28, 0x101, 'US', us(16)),
    el(0x28, 0x102, 'US', us(15)),
    el(0x28, 0x103, 'US', us(1)),
    el(0x28, 0x1052, 'DS', '-1024'),
    el(0x28, 0x1053, 'DS', '1'),
    el(0x7fe0, 0x10, 'OW', px)
  ]);
  fs.writeFileSync(`sample-ct/slice${String(z + 1).padStart(2, '0')}.dcm`, file);
}
console.log('Made 30 slices in the sample-ct folder');