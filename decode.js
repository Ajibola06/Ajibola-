// Unpacks RLE and JPEG Lossless DICOM images into 16-bit little-endian pixels
function rle(data, count) {
  const head = new DataView(data.buffer, data.byteOffset, 64);
  if (head.getUint32(0, true) !== 2) throw new Error('unsupported RLE layout');
  const out = new Uint8Array(count * 2);
  for (let s = 0; s < 2; s++) {
    let i = head.getUint32(4 + s * 4, true), n = 0;
    const put = v => { out[n++ * 2 + 1 - s] = v; };
    while (n < count && i < data.length) {
      const c = data[i++];
      if (c < 128) for (let k = 0; k <= c; k++) put(data[i++]);
      else if (c > 128) { const v = data[i++]; for (let k = 0; k < 257 - c; k++) put(v); }
    }
    if (n < count) throw new Error('truncated RLE data');
  }
  return new DataView(out.buffer);
}

function jpegLossless(d, count) {
  let p = 2, precision, width, restart = 0;
  const tables = [];
  while (p < d.length) {
    const marker = d[p + 1], len = (d[p + 2] << 8) | d[p + 3], s = p + 4;
    if (marker === 0xc3) {
      precision = d[s]; width = (d[s + 3] << 8) | d[s + 4];
      if (d[s + 5] !== 1) throw new Error('colour JPEG not supported');
    } else if (marker === 0xc4) {
      for (let q = s; q < p + 2 + len;) {
        const id = d[q++] & 15, counts = d.subarray(q, q += 16), map = new Map();
        let code = 0;
        for (let l = 1; l <= 16; l++, code <<= 1)
          for (let k = 0; k < counts[l - 1]; k++) map.set((1 << l) | code++, d[q++]);
        tables[id] = map;
      }
    } else if (marker === 0xdd) restart = (d[s] << 8) | d[s + 1];
    else if (marker === 0xda) {
      const table = tables[d[s + 2] >> 4], predictor = d[s + 3], shift = d[s + 5] & 15;
      let pos = p + 2 + len, buf = 0, left = 0;
      const bit = () => {
        if (!left) {
          if (pos >= d.length) throw new Error('truncated JPEG data');
          buf = d[pos++]; left = 8;
          if (buf === 0xff) pos++; // skip stuffed zero
        }
        return (buf >> --left) & 1;
      };
      const out = new Uint16Array(count);
      let firstRow = 0;
      for (let i = 0; i < count; i++) {
        const x = i % width, y = (i / width) | 0;
        const reset = i === 0 || (restart && i % restart === 0);
        if (reset) { if (i) { left = 0; pos += 2; } firstRow = y; }
        let code = 1, size;
        do {
          code = (code << 1) | bit();
          size = table.get(code);
          if (code > 0x1ffff) throw new Error('bad JPEG data');
        } while (size === undefined);
        let diff = 0;
        if (size === 16) diff = 32768;
        else if (size) {
          for (let k = 0; k < size; k++) diff = (diff << 1) | bit();
          if (diff < 1 << (size - 1)) diff -= (1 << size) - 1;
        }
        let pred;
        if (reset) pred = 1 << (precision - shift - 1);
        else if (y === firstRow) pred = out[i - 1];
        else if (x === 0) pred = out[i - width];
        else {
          const a = out[i - 1], b = out[i - width], c = out[i - width - 1];
          pred = [0, a, b, c, a + b - c, a + ((b - c) >> 1), b + ((a - c) >> 1), (a + b) >> 1][predictor];
        }
        out[i] = pred + diff;
      }
      const view = new DataView(new ArrayBuffer(count * 2));
      out.forEach((v, i) => view.setUint16(i * 2, v << shift, true));
      return view;
    }
    p += 2 + len;
  }
  throw new Error('bad JPEG data');
}

module.exports = (parser, ds, el, syntax, count) => {
  const kind = { '1.2.840.10008.1.2.5': rle, '1.2.840.10008.1.2.4.57': jpegLossless, '1.2.840.10008.1.2.4.70': jpegLossless }[syntax];
  if (!kind) throw new Error('unsupported format ' + syntax);
  return kind(parser.readEncapsulatedPixelDataFromFragments(ds, el, 0, el.fragments.length), count);
};