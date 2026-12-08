/**
 * Lightweight, zero-dependency QR Code (Byte mode, ECC Level M) generator
 * for offline-first Dynamic UPI QR codes.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(function initGF() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

// Version specs for ECC Level M: [version, totalDataBytes, ecBytesPerBlock, numBlocks, alignmentCenters]
const QR_VERSIONS_M = [
  { ver: 2, dataBytes: 28, ecPerBlock: 16, blocks: 1, align: [6, 18] },
  { ver: 3, dataBytes: 44, ecPerBlock: 26, blocks: 1, align: [6, 22] },
  { ver: 4, dataBytes: 64, ecPerBlock: 18, blocks: 2, align: [6, 26] },
  { ver: 5, dataBytes: 86, ecPerBlock: 24, blocks: 2, align: [6, 30] },
  { ver: 6, dataBytes: 108, ecPerBlock: 16, blocks: 4, align: [6, 34] }
];

function encodeQRMatrix(text) {
  const bytes = new TextEncoder().encode(text);
  const spec = QR_VERSIONS_M.find((v) => bytes.length + 2 <= v.dataBytes) || QR_VERSIONS_M[QR_VERSIONS_M.length - 1];
  const size = spec.ver * 4 + 17;

  // Build bit stream: Mode 0100 (Byte), length (8 bits for v1-v9), data, terminator, padding
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(Math.min(bytes.length, spec.dataBytes - 2), 8);
  for (let i = 0; i < Math.min(bytes.length, spec.dataBytes - 2); i++) {
    pushBits(bytes[i], 8);
  }
  pushBits(0, Math.min(4, spec.dataBytes * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    dataBytes.push(b);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (dataBytes.length < spec.dataBytes) {
    dataBytes.push(padBytes[padIdx % 2]);
    padIdx++;
  }

  // Split into blocks and compute ECC
  const blockSize = Math.floor(spec.dataBytes / spec.blocks);
  const remainder = spec.dataBytes % spec.blocks;
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (let b = 0; b < spec.blocks; b++) {
    const len = blockSize + (b >= spec.blocks - remainder ? 1 : 0);
    const slice = dataBytes.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(slice);
    ecBlocks.push(rsEncode(slice, spec.ecPerBlock));
  }

  // Interleave data and EC codewords
  const codewords = [];
  const maxDataLen = blockSize + (remainder > 0 ? 1 : 0);
  for (let i = 0; i < maxDataLen; i++) {
    for (let b = 0; b < spec.blocks; b++) {
      if (i < dataBlocks[b].length) codewords.push(dataBlocks[b][i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) {
      codewords.push(ecBlocks[b][i]);
    }
  }

  // Initialize matrix (-1 = empty, 0 = light, 1 = dark)
  const matrix = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
  const reserved = Array.from({ length: size }, () => new Uint8Array(size));

  function setMod(r, c, val, isReserved = true) {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    matrix[r][c] = val;
    if (isReserved) reserved[r][c] = 1;
  }

  function placeFinder(r0, c0) {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const inBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const inInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        setMod(rr, cc, inOuter && (inBorder || inInner) ? 1 : 0);
      }
    }
  }

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Alignment patterns
  const centers = spec.align;
  for (const r of centers) {
    for (const c of centers) {
      if (reserved[r][c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
          setMod(r + dr, c + dc, dark ? 1 : 0);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    if (!reserved[6][i]) setMod(6, i, i % 2 === 0 ? 1 : 0);
    if (!reserved[i][6]) setMod(i, 6, i % 2 === 0 ? 1 : 0);
  }

  // Dark module & reserve format info
  setMod(size - 8, 8, 1);
  for (let i = 0; i < 9; i++) {
    if (!reserved[8][i]) reserved[8][i] = 1;
    if (!reserved[i][8]) reserved[i][8] = 1;
  }
  for (let i = 0; i < 8; i++) {
    if (!reserved[8][size - 1 - i]) reserved[8][size - 1 - i] = 1;
    if (!reserved[size - 1 - i][8]) reserved[size - 1 - i][8] = 1;
  }

  // Place data bits in zig-zag
  const allBits = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i--) allBits.push((cw >> i) & 1);
  }
  let bitIdx = 0;
  let up = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) {
      const r = up ? size - 1 - i : i;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (!reserved[r][c]) {
          const bit = bitIdx < allBits.length ? allBits[bitIdx++] : 0;
          matrix[r][c] = bit;
        }
      }
    }
    up = !up;
  }

  // Apply mask 0: (r + c) % 2 === 0
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!reserved[r][c] && (r + c) % 2 === 0) {
        matrix[r][c] ^= 1;
      }
    }
  }

  // Format info for ECC M (00) + Mask 0 (000) => 00000 -> BCH + mask 101010000010010 = 0x5412 => 101010000010010 (15 bits)
  // Actually ECC M (00) + mask 0 (000) -> 0x5412 ^ 0x0000? Let's use exact precomputed format bits for ECC M, mask 0: 0x5412
  const formatBits = 0x5412;
  for (let i = 0; i < 15; i++) {
    const bit = (formatBits >> i) & 1;
    // Vertical
    if (i < 6) setMod(i, 8, bit, false);
    else if (i < 8) setMod(i + 1, 8, bit, false);
    else setMod(size - 15 + i, 8, bit, false);
    // Horizontal
    if (i < 8) setMod(8, size - 1 - i, bit, false);
    else if (i < 9) setMod(8, 15 - i, bit, false);
    else setMod(8, 14 - i, bit, false);
  }

  return matrix;
}

export function renderUpiQrToCanvas(canvas, upiUri, pixelSize = 220) {
  const matrix = encodeQRMatrix(upiUri);
  const count = matrix.length;
  const quiet = 2;
  const total = count + quiet * 2;
  const scale = Math.floor(pixelSize / total) || 4;
  const dim = total * scale;

  canvas.width = dim;
  canvas.height = dim;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, dim, dim);

  ctx.fillStyle = '#0f172a';
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (matrix[r][c] === 1) {
        ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
      }
    }
  }
}

export function buildUpiUri({ upiId, shopName, amount, note }) {
  const params = new URLSearchParams({
    pa: upiId || 'bolkhata@upi',
    pn: shopName || 'Apna Kirana Store',
    am: String(Number(amount || 0).toFixed(2)),
    cu: 'INR',
    tn: note || 'BolKhata Udhaar Recovery'
  });
  return `upi://pay?${params.toString()}`;
}

export function buildWhatsAppReminderUrl({ customer, amount, shopName, upiUri, phone }) {
  const cleanPhone = (phone || '').replace(/\D/g, '');
  const msg = `Namaste ${customer} ji,\n\nAapka *${shopName}* par *₹${Number(amount).toLocaleString('en-IN')}* ka udhaar baaki hai.\n\nKripya neeche diye gaye UPI link se turant payment karein:\n${upiUri}\n\nDhanyavaad! 🙏\n— Sent via BolKhata`;
  const base = cleanPhone.length >= 10 ? `https://wa.me/91${cleanPhone.slice(-10)}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(msg)}`;
}
