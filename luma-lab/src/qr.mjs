const SPECS = [null, [16, 10, 1], [28, 16, 1], [44, 26, 1], [32, 18, 2], [43, 24, 2], [27, 16, 4]];

function multiply(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

function remainder(data, degree) {
  const divisor = Array(degree).fill(0);
  divisor[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      divisor[j] = multiply(divisor[j], root);
      if (j + 1 < degree) divisor[j] ^= divisor[j + 1];
    }
    root = multiply(root, 2);
  }
  const result = Array(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ result.shift();
    result.push(0);
    for (let i = 0; i < degree; i++) result[i] ^= multiply(divisor[i], factor);
  }
  return result;
}

function penalty(m) {
  const n = m.length;
  let score = 0, dark = 0;
  for (let axis = 0; axis < 2; axis++) {
    for (let a = 0; a < n; a++) {
      const line = Array.from({length: n}, (_, b) => axis ? m[b][a] : m[a][b]);
      let run = 1;
      for (let i = 1; i < n; i++) {
        if (line[i] === line[i - 1]) run++;
        else { if (run >= 5) score += run - 2; run = 1; }
      }
      if (run >= 5) score += run - 2;
      for (let i = 0; i <= n - 11; i++) {
        const s = line.slice(i, i + 11).map(Number).join('');
        if (s === '00001011101' || s === '10111010000') score += 40;
      }
    }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (m[y][x]) dark++;
    if (x + 1 < n && y + 1 < n && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) score += 3;
  }
  return score + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
}

export function encodeQrMatrix(text) {
  if (typeof text !== 'string' || !text.length) throw new RangeError('Expected a non-empty string');
  const bytes = new TextEncoder().encode(text);
  const version = [14, 26, 42, 62, 84, 106].findIndex(cap => bytes.length <= cap) + 1;
  if (!version) throw new RangeError('Text exceeds QR capacity');
  const [dataLen, eccLen, blocks] = SPECS[version];
  const bits = [];
  const append = (value, count) => { for (let i = count - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  append(4, 4); append(bytes.length, 8);
  for (const b of bytes) append(b, 8);
  const capacity = dataLen * blocks * 8;
  for (let i = 0; i < Math.min(4, capacity - bits.length); i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let i = 0; data.length < dataLen * blocks; i++) data.push(i % 2 ? 0x11 : 0xec);
  const parts = Array.from({length: blocks}, (_, i) => data.slice(i * dataLen, (i + 1) * dataLen));
  const ecc = parts.map(p => remainder(p, eccLen));
  const stream = [];
  for (let i = 0; i < dataLen; i++) for (const p of parts) stream.push(p[i]);
  for (let i = 0; i < eccLen; i++) for (const p of ecc) stream.push(p[i]);
  const size = version * 4 + 17;
  const base = Array.from({length: size}, () => Array(size).fill(false));
  const reserved = base.map(row => row.slice());
  const set = (x, y, value) => { if (x >= 0 && y >= 0 && x < size && y < size) { base[y][x] = value; reserved[y][x] = true; } };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      set(cx + dx, cy + dy, d !== 2 && d !== 4);
    }
  }
  if (version >= 2) {
    const p = size - 7;
    for (const [cx, cy] of [[p, p]]) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  // Reserve format cells and fixed dark module.
  for (let i = 0; i <= 5; i++) set(8, i, false);
  set(8, 7, false); set(8, 8, false); set(7, 8, false);
  for (let i = 9; i < 15; i++) set(14 - i, 8, false);
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, false);
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, false);
  set(8, size - 8, true);
  const masks = [ (x,y)=>(x+y)%2===0, (x,y)=>y%2===0, (x,y)=>x%3===0, (x,y)=>(x+y)%3===0, (x,y)=>(Math.floor(y/2)+Math.floor(x/3))%2===0, (x,y)=>x*y%2+x*y%3===0, (x,y)=>(x*y%2+x*y%3)%2===0, (x,y)=>((x+y)%2+x*y%3)%2===0 ];
  let best, bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const m = base.map(row => row.slice());
    let index = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          if (!reserved[y][x]) {
            const bit = index < stream.length * 8 ? (stream[index >>> 3] >>> (7 - (index & 7))) & 1 : 0;
            m[y][x] = Boolean(bit ^ Number(masks[mask](x, y))); index++;
          }
        }
      }
    }
    let rem = mask;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const format = ((mask << 10) | rem) ^ 0x5412;
    const bit = i => Boolean((format >>> i) & 1);
    for (let i = 0; i <= 5; i++) m[i][8] = bit(i);
    m[7][8] = bit(6); m[8][8] = bit(7); m[8][7] = bit(8);
    for (let i = 9; i < 15; i++) m[8][14 - i] = bit(i);
    for (let i = 0; i < 8; i++) m[8][size - 1 - i] = bit(i);
    for (let i = 8; i < 15; i++) m[size - 15 + i][8] = bit(i);
    const score = penalty(m);
    if (score < bestScore) { bestScore = score; best = m; }
  }
  return {version, size, modules: best};
}

export function qrSvgPath(text) {
  const {version, size, modules} = encodeQrMatrix(text);
  let d = '';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (modules[y][x]) d += `M${x} ${y}h1v1h-1z`;
  return {version, size, d};
}
