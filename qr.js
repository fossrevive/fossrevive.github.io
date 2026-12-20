/* Minimal pure-JS QR Code SVG renderer (Byte mode, ECC Level L, Versions 1-8).
 * Zero external dependencies, zero network calls, zero cookies.
 */
(function (global) {
  'use strict';

  var GF_EXP = new Array(512);
  var GF_LOG = new Array(256);
  (function initGF() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) GF_EXP[j] = GF_EXP[j - 255];
  })();

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGenerator(deg) {
    var p = [1];
    for (var i = 0; i < deg; i++) {
      var next = new Array(p.length + 1).fill(0);
      var f = GF_EXP[i];
      for (var j = 0; j < p.length; j++) {
        next[j] ^= p[j];
        next[j + 1] ^= gfMul(p[j], f);
      }
      p = next;
    }
    return p;
  }

  function rsEncode(data, ecLen) {
    var gen = rsGenerator(ecLen);
    var res = data.slice().concat(new Array(ecLen).fill(0));
    for (var i = 0; i < data.length; i++) {
      var coef = res[i];
      if (coef !== 0) {
        for (var j = 0; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return res.slice(data.length);
  }

  // [version, dataCodewords, ecPerBlock, numBlocks, alignCenters]
  var VERSIONS_L = [
    null,
    [1, 19, 7, 1, []],
    [2, 34, 10, 1, [6, 18]],
    [3, 55, 15, 1, [6, 22]],
    [4, 80, 20, 1, [6, 26]],
    [5, 108, 26, 1, [6, 30]],
    [6, 136, 18, 2, [6, 34]],
    [7, 156, 20, 2, [6, 22, 38]],
    [8, 194, 24, 2, [6, 24, 42]],
  ];

  // BCH format strings for ECC L (01), masks 0..7 (already XORed with 101010000010010)
  var FORMAT_L = [
    0x77c4, 0x72f3, 0x7daa, 0x789d,
    0x662f, 0x6318, 0x6c41, 0x6976,
  ];

  var VERSION_BITS = {
    7: 0x07c94,
    8: 0x085bc,
  };

  function toUtf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(String(str)));
    }
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) {
        out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return out;
  }

  function pickVersion(byteLen) {
    for (var v = 1; v < VERSIONS_L.length; v++) {
      var cap = VERSIONS_L[v][1] - 2; // mode(4) + count(8) + term(<=4) fits in 2 bytes for v1..8
      if (byteLen <= cap) return VERSIONS_L[v];
    }
    throw new Error('QR payload too long: ' + byteLen + ' bytes');
  }

  function encodeData(bytes, info) {
    var dataCap = info[1];
    var ecLen = info[2];
    var blocks = info[3];
    var bits = [];
    function pushBits(val, len) {
      for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    }
    pushBits(4, 4); // Byte mode
    pushBits(bytes.length, 8);
    for (var i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
    var maxBits = dataCap * 8;
    for (var t = 0; t < 4 && bits.length < maxBits; t++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    var data = [];
    for (var b = 0; b < bits.length; b += 8) {
      var byte = 0;
      for (var k = 0; k < 8; k++) byte = (byte << 1) | bits[b + k];
      data.push(byte);
    }
    var pads = [0xec, 0x11];
    var pi = 0;
    while (data.length < dataCap) {
      data.push(pads[pi & 1]);
      pi++;
    }
    var blockSize = Math.floor(dataCap / blocks);
    var dBlocks = [];
    var eBlocks = [];
    for (var bi = 0; bi < blocks; bi++) {
      var slice = data.slice(bi * blockSize, (bi + 1) * blockSize);
      dBlocks.push(slice);
      eBlocks.push(rsEncode(slice, ecLen));
    }
    var out = [];
    for (var idx = 0; idx < blockSize; idx++) {
      for (var bd = 0; bd < blocks; bd++) out.push(dBlocks[bd][idx]);
    }
    for (var ei = 0; ei < ecLen; ei++) {
      for (var be = 0; be < blocks; be++) out.push(eBlocks[be][ei]);
    }
    return out;
  }

  function makeMatrix(text) {
    var bytes = toUtf8Bytes(text);
    var info = pickVersion(bytes.length);
    var ver = info[0];
    var size = 17 + 4 * ver;
    var align = info[4];
    var codewords = encodeData(bytes, info);

    var m = [];
    var res = [];
    for (var r = 0; r < size; r++) {
      m.push(new Array(size).fill(0));
      res.push(new Array(size).fill(false));
    }

    function set(x, y, val, isRes) {
      if (x < 0 || y < 0 || x >= size || y >= size) return;
      m[y][x] = val ? 1 : 0;
      if (isRes) res[y][x] = true;
    }

    function placeFinder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) {
        for (var dx = -4; dx <= 4; dx++) {
          var xx = cx + dx, yy = cy + dy;
          if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
          var dist = Math.max(Math.abs(dx), Math.abs(dy));
          var dark = dist === 0 || dist === 1 || dist === 3;
          if (dist === 4) dark = false;
          set(xx, yy, dark, true);
        }
      }
    }

    placeFinder(3, 3);
    placeFinder(size - 4, 3);
    placeFinder(3, size - 4);

    // Alignment patterns
    for (var ai = 0; ai < align.length; ai++) {
      for (var aj = 0; aj < align.length; aj++) {
        var ax = align[ai], ay = align[aj];
        if (res[ay][ax]) continue;
        for (var dy = -2; dy <= 2; dy++) {
          for (var dx = -2; dx <= 2; dx++) {
            var d = Math.max(Math.abs(dx), Math.abs(dy));
            set(ax + dx, ay + dy, d === 0 || d === 2, true);
          }
        }
      }
    }

    // Timing patterns
    for (var t = 8; t < size - 8; t++) {
      var bit = t % 2 === 0;
      if (!res[6][t]) set(t, 6, bit, true);
      if (!res[t][6]) set(6, t, bit, true);
    }

    // Dark module + reserve format info
    set(8, size - 8, 1, true);
    for (var f = 0; f < 9; f++) {
      if (f !== 6) {
        if (!res[8][f]) set(f, 8, 0, true);
        if (!res[f][8]) set(8, f, 0, true);
      }
    }
    for (var f2 = 0; f2 < 8; f2++) {
      set(size - 1 - f2, 8, 0, true);
      set(8, size - 1 - f2, 0, true);
    }

    // Version info (v >= 7)
    if (ver >= 7 && VERSION_BITS[ver] !== undefined) {
      var vb = VERSION_BITS[ver];
      for (var vi = 0; vi < 18; vi++) {
        var bval = (vb >>> vi) & 1;
        var row = Math.floor(vi / 3);
        var col = size - 11 + (vi % 3);
        set(col, row, bval, true);
        set(row, col, bval, true);
      }
    }

    // Place data bits (mask 0 initially)
    var cwBits = [];
    for (var ci = 0; ci < codewords.length; ci++) {
      for (var cb = 7; cb >= 0; cb--) cwBits.push((codewords[ci] >>> cb) & 1);
    }
    var bitIdx = 0;
    var up = true;
    for (var x = size - 1; x >= 1; x -= 2) {
      if (x === 6) x = 5;
      for (var step = 0; step < size; step++) {
        var y = up ? size - 1 - step : step;
        for (var dx = 0; dx < 2; dx++) {
          var xx = x - dx;
          if (res[y][xx]) continue;
          var raw = bitIdx < cwBits.length ? cwBits[bitIdx++] : 0;
          var masked = ((xx + y) % 2 === 0) ? (raw ^ 1) : raw;
          m[y][xx] = masked;
        }
      }
      up = !up;
    }

    // Format bits for ECC L, mask 0
    var fmt = FORMAT_L[0];
    var fCoords1 = [[0,8],[1,8],[2,8],[3,8],[4,8],[5,8],[7,8],[8,8],[8,7],[8,5],[8,4],[8,3],[8,2],[8,1],[8,0]];
    var fCoords2 = [
      [8,size-1],[8,size-2],[8,size-3],[8,size-4],[8,size-5],[8,size-6],[8,size-7],
      [size-8,8],[size-7,8],[size-6,8],[size-5,8],[size-4,8],[size-3,8],[size-2,8],[size-1,8],
    ];
    for (var fi = 0; fi < 15; fi++) {
      var fv = (fmt >>> fi) & 1;
      m[fCoords1[fi][1]][fCoords1[fi][0]] = fv;
      m[fCoords2[fi][1]][fCoords2[fi][0]] = fv;
    }
    return m;
  }

  function renderSvgString(text, opts) {
    var options = opts || {};
    var margin = typeof options.margin === 'number' ? options.margin : 2;
    var sizePx = typeof options.size === 'number' ? options.size : 176;
    var fg = options.fg || '#0f172a';
    var bg = options.bg || '#ffffff';
    var mat = makeMatrix(text);
    var n = mat.length;
    var total = n + margin * 2;
    var paths = [];
    for (var y = 0; y < n; y++) {
      for (var x = 0; x < n; x++) {
        if (mat[y][x]) {
          paths.push('M' + (x + margin) + ',' + (y + margin) + 'h1v1h-1z');
        }
      }
    }
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total +
      '" width="' + sizePx + '" height="' + sizePx + '" role="img" aria-label="QR code">' +
      '<rect width="100%" height="100%" fill="' + bg + '"/>' +
      '<path d="' + paths.join('') + '" fill="' + fg + '"/></svg>'
    );
  }

  global.FossQR = { renderSvgString: renderSvgString };
})(typeof window !== 'undefined' ? window : globalThis);
