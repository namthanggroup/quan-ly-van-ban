import zlib from 'node:zlib';
import fs from 'node:fs';

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// Precompute CRC32 table for PNG chunk encoding
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(typeStr, dataBuf) {
  const typeBuf = Buffer.from(typeStr, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(dataBuf.length, 0);
  const crcInput = Buffer.concat([typeBuf, dataBuf]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, dataBuf, crcBuf]);
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Tightly crops transparent / white whitespace around ink strokes in an 8-bit RGB/RGBA PNG buffer.
 * Returns a cropped RGBA PNG buffer, or the original buffer if cropping is not applicable.
 */
export function trimPngBuffer(pngBytes, padding = 6) {
  try {
    if (!Buffer.isBuffer(pngBytes) || pngBytes.length < 33) return pngBytes;
    if (!pngBytes.subarray(0, 8).equals(PNG_SIG)) return pngBytes;

    let width = 0;
    let height = 0;
    let bitDepth = 0;
    let colorType = 0;
    let interlace = 0;
    const idatChunks = [];

    let offset = 8;
    while (offset + 8 <= pngBytes.length) {
      const length = pngBytes.readUInt32BE(offset);
      const type = pngBytes.subarray(offset + 4, offset + 8).toString('ascii');
      const dataStart = offset + 8;
      const dataEnd = dataStart + length;
      if (dataEnd + 4 > pngBytes.length) break;
      const chunkData = pngBytes.subarray(dataStart, dataEnd);

      if (type === 'IHDR') {
        width = chunkData.readUInt32BE(0);
        height = chunkData.readUInt32BE(4);
        bitDepth = chunkData[8];
        colorType = chunkData[9];
        interlace = chunkData[12];
      } else if (type === 'IDAT') {
        idatChunks.push(chunkData);
      } else if (type === 'IEND') {
        break;
      }
      offset = dataEnd + 4;
    }

    // Only process standard 8-bit non-interlaced RGB (2) or RGBA (6)
    if (
      !width ||
      !height ||
      bitDepth !== 8 ||
      interlace !== 0 ||
      (colorType !== 6 && colorType !== 2) ||
      idatChunks.length === 0
    ) {
      return pngBytes;
    }

    const bpp = colorType === 6 ? 4 : 3;
    const stride = width * bpp;
    const raw = zlib.inflateSync(Buffer.concat(idatChunks));
    if (raw.length < height * (stride + 1)) return pngBytes;

    const pixels = Buffer.alloc(height * stride);

    for (let y = 0; y < height; y++) {
      const filterType = raw[y * (stride + 1)];
      const srcRowStart = y * (stride + 1) + 1;
      const dstRowStart = y * stride;
      const prevRowStart = (y - 1) * stride;

      for (let i = 0; i < stride; i++) {
        const xByte = raw[srcRowStart + i];
        const a = i >= bpp ? pixels[dstRowStart + i - bpp] : 0;
        const b = y > 0 ? pixels[prevRowStart + i] : 0;
        const c = y > 0 && i >= bpp ? pixels[prevRowStart + i - bpp] : 0;

        let recon = xByte;
        if (filterType === 1) recon = (xByte + a) & 0xff;
        else if (filterType === 2) recon = (xByte + b) & 0xff;
        else if (filterType === 3) recon = (xByte + ((a + b) >> 1)) & 0xff;
        else if (filterType === 4) recon = (xByte + paethPredictor(a, b, c)) & 0xff;

        pixels[dstRowStart + i] = recon;
      }
    }

    // Convert to RGBA and detect bounding box of visible ink pixels
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;

    const rgba = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const sIdx = (y * width + x) * bpp;
        const dIdx = (y * width + x) * 4;
        const r = pixels[sIdx];
        const g = pixels[sIdx + 1];
        const b = pixels[sIdx + 2];
        let a = bpp === 4 ? pixels[sIdx + 3] : 255;

        // If RGB (no alpha) or opaque white background, make near-white transparent too
        const brightness = (r * 299 + g * 587 + b * 114) / 1000;
        if (a > 0 && brightness > 240) {
          a = 0;
        }

        rgba[dIdx] = r;
        rgba[dIdx + 1] = g;
        rgba[dIdx + 2] = b;
        rgba[dIdx + 3] = a;

        if (a > 15) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    // Empty image or already tightly cropped within padding
    if (maxX < minX || maxY < minY) return pngBytes;

    const cropX0 = Math.max(0, minX - padding);
    const cropY0 = Math.max(0, minY - padding);
    const cropX1 = Math.min(width - 1, maxX + padding);
    const cropY1 = Math.min(height - 1, maxY + padding);

    const cropW = cropX1 - cropX0 + 1;
    const cropH = cropY1 - cropY0 + 1;

    if (cropW >= width - 4 && cropH >= height - 4) {
      return pngBytes;
    }

    // Encode cropped RGBA PNG (filter type 0 per scanline)
    const outRaw = Buffer.alloc(cropH * (cropW * 4 + 1));
    for (let cy = 0; cy < cropH; cy++) {
      const rowOffset = cy * (cropW * 4 + 1);
      outRaw[rowOffset] = 0; // Filter: None
      const srcStart = ((cropY0 + cy) * width + cropX0) * 4;
      rgba.copy(outRaw, rowOffset + 1, srcStart, srcStart + cropW * 4);
    }

    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(cropW, 0);
    ihdr.writeUInt32BE(cropH, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // RGBA
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;

    const compressed = zlib.deflateSync(outRaw, { level: 6 });
    return Buffer.concat([
      PNG_SIG,
      makeChunk('IHDR', ihdr),
      makeChunk('IDAT', compressed),
      makeChunk('IEND', Buffer.alloc(0)),
    ]);
  } catch (err) {
    console.error('trimPngBuffer fallback:', err.message);
    return pngBytes;
  }
}

export function trimPngFileInPlace(filePath, padding = 6) {
  if (!filePath || !fs.existsSync(filePath)) return false;
  if (!filePath.toLowerCase().endsWith('.png')) return false;
  const orig = fs.readFileSync(filePath);
  const trimmed = trimPngBuffer(orig, padding);
  if (trimmed !== orig && trimmed.length > 0) {
    fs.writeFileSync(filePath, trimmed);
    return true;
  }
  return false;
}
