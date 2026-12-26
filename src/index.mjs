// MIT — gorilinisafadini. Browser/Node, no third-party runtime dependencies.
export const STICKER_LIMITS = Object.freeze({
  width: 512, height: 512, maxStaticBytes: 100000, maxAnimatedBytes: 500000,
  maxDurationMs: 10000, minFrameMs: 8, minPackItems: 3, maxPackItems: 30,
});

const coreTag = (bytes, offset) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
const invalidSticker = () => new Error('O pacote contém um WebP inválido ou acima do limite do WhatsApp.');
/**
 * Inspect RIFF/WebP container metadata against the app's sticker constraints.
 * Does not decode compressed image payloads; a compliant header is not proof of valid image pixels.
 * @param {Uint8Array} bytes
 */
export function inspectSticker(bytes) {
  const limits = STICKER_LIMITS;
  if (!(bytes instanceof Uint8Array) || bytes.length < 20 || bytes.length > limits.maxAnimatedBytes ||
      coreTag(bytes, 0) !== 'RIFF' || coreTag(bytes, 8) !== 'WEBP') throw invalidSticker();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(4, true) + 8 !== bytes.length) throw invalidSticker();
  const u24 = offset => bytes[offset] + bytes[offset + 1] * 256 + bytes[offset + 2] * 65536;
  let width = 0, height = 0, frames = 0, stillImage = false, duration = 0;
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const tag = coreTag(bytes, offset);
    const length = view.getUint32(offset + 4, true), data = offset + 8;
    offset = data + length + length % 2;
    if (offset > bytes.length) throw invalidSticker();
    if (tag === 'VP8X' && length === 10) {
      width = u24(data + 4) + 1;
      height = u24(data + 7) + 1;
    } else if (tag === 'VP8 ' && length >= 10) {
      // VP8 keyframe start code (not a full decompression check).
      if (bytes[data + 3] !== 0x9d || bytes[data + 4] !== 0x01 || bytes[data + 5] !== 0x2a) throw invalidSticker();
      stillImage = true;
      width ||= view.getUint16(data + 6, true) & 0x3fff;
      height ||= view.getUint16(data + 8, true) & 0x3fff;
    } else if (tag === 'VP8L' && length >= 5 && bytes[data] === 0x2f) {
      stillImage = true;
      const dimensions = view.getUint32(data + 1, true);
      width ||= (dimensions & 0x3fff) + 1;
      height ||= ((dimensions >>> 14) & 0x3fff) + 1;
    } else if (tag === 'ANMF') {
      if (length < 24 || u24(data + 12) < limits.minFrameMs) throw invalidSticker();
      frames++;
      duration += u24(data + 12);
    }
  }
  const animated = frames > 0;
  if (offset !== bytes.length || width !== limits.width || height !== limits.height ||
      (animated ? frames < 2 || duration > limits.maxDurationMs || stillImage : !stillImage) ||
      bytes.length > (animated ? limits.maxAnimatedBytes : limits.maxStaticBytes)) throw invalidSticker();
  return {width, height, animated, frames: animated ? frames : 1, durationMs: duration, bytes: bytes.length};
}

/** Validate a homogeneous pack of 3–30 items already inspected by inspectSticker. */
export function validatePackMetadata(stickers) {
  if (!Array.isArray(stickers) || stickers.length < STICKER_LIMITS.minPackItems || stickers.length > STICKER_LIMITS.maxPackItems) {
    throw new Error('O WhatsApp aceita de 3 a 30 figurinhas por pacote.');
  }
  if (stickers.some(s => !s || typeof s.animated !== 'boolean')) throw invalidSticker();
  const animated = stickers[0].animated;
  if (stickers.some(s => s.animated !== animated)) {
    throw new Error('Separe as figurinhas estáticas e animadas em pacotes diferentes.');
  }
  return {animated, count: stickers.length};
}

/** Validate a pack of raw WebP Uint8Arrays; returns metadata, not decoded pixels. */
export function validateStickerPack(items) {
  if (!Array.isArray(items) || items.length < STICKER_LIMITS.minPackItems || items.length > STICKER_LIMITS.maxPackItems) {
    throw new Error('O WhatsApp aceita de 3 a 30 figurinhas por pacote.');
  }
  const stickers = items.map(inspectSticker);
  return {...validatePackMetadata(stickers), stickers};
}

// App-generated packs use classic ZIP; reject unsupported ZIP64 and malformed
// directory metadata before invoking the embedded decompressor.
export function validateClassicZip(bytes, maxEntries, maxExpanded) {
  const fail = () => { throw new Error('O ZIP é inválido ou usa um formato não suportado.'); };
  if (!Number.isSafeInteger(maxEntries) || maxEntries < 0 || maxEntries > 65534 ||
      !Number.isSafeInteger(maxExpanded) || maxExpanded < 0 ||
      !(bytes instanceof Uint8Array) || bytes.length < 22) fail();
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = i => v.getUint16(i, true), u32 = i => v.getUint32(i, true);
  let end = bytes.length - 22;
  const minimum = Math.max(0, end - 65535);
  while (end >= minimum && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--;
  if (end < minimum) fail();
  const count = u16(end + 10), size = u32(end + 12), offset = u32(end + 16);
  if (u16(end + 4) || u16(end + 6) || u16(end + 8) !== count ||
      count === 0xffff || count > maxEntries || size === 0xffffffff || offset === 0xffffffff ||
      offset + size !== end) fail();
  const checkExtra = (start, length) => {
    const stop = start + length;
    for (let x = start; x < stop;) {
      if (x + 4 > stop) fail();
      const tag = u16(x), n = u16(x + 2);
      if (tag === 1 || x + 4 + n > stop) fail(); // ZIP64 extras are unnecessary here.
      x += 4 + n;
    }
  };
  let p = offset, total = 0;
  const ranges = [];
  for (let k = 0; k < count; k++) {
    if (p + 46 > end || u32(p) !== 0x02014b50) fail();
    const flags = u16(p + 8), method = u16(p + 10);
    const compressed = u32(p + 20), expanded = u32(p + 24);
    const name = u16(p + 28), extra = u16(p + 30), comment = u16(p + 32);
    const local = u32(p + 42), next = p + 46 + name + extra + comment;
    if (!name || next > end || u16(p + 34) || (flags & 0x2041) ||
        (method !== 0 && method !== 8) ||
        compressed === 0xffffffff || expanded === 0xffffffff || local === 0xffffffff ||
        total + expanded > maxExpanded || local + 30 > offset || u32(local) !== 0x04034b50) fail();
    checkExtra(p + 46 + name, extra);
    const localName = u16(local + 26), localExtra = u16(local + 28);
    const start = local + 30 + localName + localExtra;
    if (localName !== name || start > offset || start + compressed > offset ||
        u16(local + 6) !== flags || u16(local + 8) !== method ||
        u32(local + 18) === 0xffffffff || u32(local + 22) === 0xffffffff) fail();
    if (!(flags & 8) && (u32(local + 18) !== compressed || u32(local + 22) !== expanded)) fail();
    for (let i = 0; i < name; i++) if (bytes[local + 30 + i] !== bytes[p + 46 + i]) fail();
    checkExtra(local + 30 + localName, localExtra);
    ranges.push([local, start + compressed]);
    total += expanded; p = next;
  }
  if (p !== end) fail();
  ranges.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < ranges.length; i++) if (ranges[i][0] < ranges[i - 1][1]) fail();
  return bytes;
}

// Reject repeated accepted paths and enforce cumulative expanded size before extraction.
export function boundedZipFilter(limitFor, maxEntries, maxBytes) {
  const seen = new Set();
  let total = 0;
  return entry => {
    const limit = limitFor(entry.name);
    if (!limit) return false;
    if (seen.has(entry.name) || seen.size >= maxEntries ||
        !Number.isSafeInteger(entry.originalSize) || entry.originalSize < 0 ||
        entry.originalSize > limit || total + entry.originalSize > maxBytes) {
      throw new Error('O ZIP excede os limites de um pacote ou contém arquivos duplicados.');
    }
    seen.add(entry.name);
    total += entry.originalSize;
    return true;
  };
}

