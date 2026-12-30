const express = require('express');
const multer = require('multer');
const dicomParser = require('dicom-parser');
const decompress = require('./decode');

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20e6, files: 2000 } });
const UNCOMPRESSED = ['1.2.840.10008.1.2', '1.2.840.10008.1.2.1'];
let slices = []; // one local user, one loaded series

const nums = (ds, tag) => (ds.string(tag) || '').split('\\').map(parseFloat).filter(Number.isFinite);

function parse(buf) {
  const ds = dicomParser.parseDicom(buf);
  const syntax = ds.string('x00020010');
  const packed = syntax && !UNCOMPRESSED.includes(syntax);
  const el = ds.elements.x7fe00010;
  const rows = ds.uint16('x00280010'), cols = ds.uint16('x00280011');
  if (!el || !rows || !cols) throw new Error('no image');
  if (ds.uint16('x00280100') !== 16 || (ds.uint16('x00280002') || 1) !== 1) throw new Error(`not 16-bit grayscale (bits ${ds.uint16('x00280100')}, channels ${ds.uint16('x00280002')}, type ${ds.string('x00080060')}, format ${syntax})`);
  if ((nums(ds, 'x00280008')[0] || 1) > 1) throw new Error('multi-frame file');
  if (!packed && el.length < rows * cols * 2) throw new Error('truncated pixel data');

  const stored = ds.uint16('x00280101') || 16;
  const signed = ds.uint16('x00280103') === 1;
  const slope = nums(ds, 'x00281053')[0] ?? 1;
  const intercept = nums(ds, 'x00281052')[0] ?? 0;
  const view = packed ? decompress(dicomParser, ds, el, syntax, rows * cols)
    : new DataView(buf.buffer, buf.byteOffset + el.dataOffset, rows * cols * 2);
  const hu = new Float32Array(rows * cols);
  const shift = 32 - stored;
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < hu.length; i++) {
    const word = view.getUint16(i * 2, true);
    // drop unused high bits; sign-extend only if PixelRepresentation says signed
    const raw = signed ? (word << shift) >> shift : (word << shift) >>> shift;
    const v = raw * slope + intercept;
    hu[i] = v;
    if (v < min) min = v;
    if (v > max) max = v;
  }

  // position along the slice normal (works for axial, sagittal and coronal)
  const o = nums(ds, 'x00200037'), p = nums(ds, 'x00200032');
  let position = null;
  if (o.length === 6 && p.length === 3) {
    const n = [o[1]*o[5] - o[2]*o[4], o[2]*o[3] - o[0]*o[5], o[0]*o[4] - o[1]*o[3]];
    position = p[0]*n[0] + p[1]*n[1] + p[2]*n[2];
  } else if (p.length === 3) position = p[2];

  return {
    hu,
    group: [ds.string('x0020000e'), rows, cols, o.map(Math.round)].join('|'),
    position,
    instance: nums(ds, 'x00200013')[0] ?? 0,
    meta: {
      patientId: ds.string('x00100020') || 'Not recorded',
      modality: ds.string('x00080060') || 'Unknown',
      rows, cols,
      spacing: nums(ds, 'x00280030'), // [between rows (y), between columns (x)]
      wc: nums(ds, 'x00281050')[0], ww: nums(ds, 'x00281051')[0],
      invert: ds.string('x00280004') === 'MONOCHROME1',
      min, max
    }
  };
}

app.use(express.static('public'));

app.post('/api/series', upload.array('files'), (req, res) => {
  const groups = new Map(), skipped = {};
  for (const f of req.files || []) {
    try {
      const s = parse(f.buffer);
      if (!groups.has(s.group)) groups.set(s.group, []);
      groups.get(s.group).push(s);
    } catch (e) {
      const why = e.message || 'not a DICOM file';
      skipped[why] = (skipped[why] || 0) + 1;
    }
  }
  if (!groups.size) return res.status(400).json({ error: 'No readable slices found.', skipped });
  const best = [...groups.values()].sort((a, b) => b.length - a.length)[0];
  const byPosition = best.every(s => s.position !== null);
  best.sort((a, b) => (byPosition ? a.position - b.position : 0) || a.instance - b.instance);
  slices = best;
  res.json({ id: Date.now(), slices: best.map(s => s.meta), otherSeries: groups.size - 1, skipped });
});

app.get('/api/slice/:i', (req, res) => {
  const s = slices[+req.params.i];
  if (!s) return res.sendStatus(404);
  res.type('application/octet-stream').send(Buffer.from(s.hu.buffer));
});

app.use((err, req, res, next) => res.status(400).json({ error: err.message }));
app.listen(3000, '127.0.0.1', () => console.log('Open http://localhost:3000'));