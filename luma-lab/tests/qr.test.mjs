import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeQrMatrix, qrSvgPath} from '../src/qr.mjs';

test('versions, structural patterns and SVG', () => {
  for (const [text, version] of [['http://10.0.0.1:8781/', 2], ['http://192.168.100.200:8781/?tab=hall', 3]]) {
    const {size, modules} = encodeQrMatrix(text);
    assert.equal(size, 17 + version * 4);
    assert.equal(encodeQrMatrix(text).version, version);
    for (const [x0, y0] of [[0, 0], [size - 7, 0], [0, size - 7]]) {
      for (let y = -1; y <= 7; y++) for (let x = -1; x <= 7; x++) {
        const xx = x0 + x, yy = y0 + y;
        if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
        const d = Math.max(Math.abs(x - 3), Math.abs(y - 3));
        assert.equal(modules[yy][xx], d !== 2 && d !== 4);
      }
    }
    assert.equal(modules[size - 8][8], true);
    for (let i = 8; i < size - 8; i++) {
      assert.equal(modules[6][i], i % 2 === 0);
      assert.equal(modules[i][6], i % 2 === 0);
    }
    const svg = qrSvgPath(text);
    assert.equal(svg.version, version); assert.equal(svg.size, size);
    assert.ok(svg.d.startsWith('M'));
    assert.equal((svg.d.match(/M/g) || []).length, modules.flat().filter(Boolean).length);
  }
});

test('rejects invalid input and excess UTF-8 bytes', () => {
  for (const value of ['', 'a'.repeat(107), 'я'.repeat(54), null]) assert.throws(() => encodeQrMatrix(value), RangeError);
});
