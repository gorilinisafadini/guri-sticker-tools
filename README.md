# Guri Sticker Tools · 0.1.0

A small, dependency-free MIT JavaScript module for structural validation of WebP sticker containers, sticker pack constraints and bounded classic ZIP metadata. It is used by the Stickers dos Guri iOS/browser editor itself, not a separate duplicated implementation. Runs in Node.js 18+ or a modern browser.

## Example

```js
import { inspectSticker, validateStickerPack } from './src/index.mjs';
import { readFileSync } from 'node:fs';

const bytes = readFileSync('test/fixtures/static.webp');
console.log(inspectSticker(bytes));
// { width: 512, height: 512, animated: false, frames: 1, durationMs: 0, bytes: ... }
console.log(validateStickerPack([bytes, bytes, bytes]).count);
```

CLI from this directory:

```sh
node bin/inspect.mjs test/fixtures/static.webp
node bin/inspect.mjs --pack test/fixtures/static.webp test/fixtures/static.webp test/fixtures/static.webp
npm test
```

The library accepts binary Uint8Arrays, requires the app's 512×512/size/duration constraints, checks homogeneous packs (3–30 stickers), and preflights classic ZIP directory metadata before decompression. The ZIP filter supports cumulative limits and duplicate rejection. It does **not** decompress ZIPs, decode WebP pixels, certify image integrity, replace a codec, or guarantee compatibility with every WhatsApp version. Error messages are currently in Portuguese. No data is sent to a server.

For a browser demo, run `python3 -m http.server 8000` from this directory and open `http://localhost:8000/examples/validator.html`. Use synthetic fixtures or your own WebP files. This source preview is not published to npm.

## API

- `inspectSticker(bytes)` → dimensions, animation, frame count, duration and byte size.
- `validateStickerPack(bytesArray)` → metadata and pack type, or throws.
- `validatePackMetadata(inspectedItems)` → count/type consistency for previously inspected metadata.
- `validateClassicZip(bytes, maxEntries, maxExpanded)` → same byte array if classic ZIP metadata passes; rejects unsupported ZIP64, invalid directory offsets, encryption, and excessive limits.
- `boundedZipFilter(limitFor, maxEntries, maxBytes)` → stateful callback for a decompressor's entry filter.
- `STICKER_LIMITS` → current app compatibility constraints.

This standalone preview contains no iOS app, app assets, codecs or private repository history. Changes can be tested with `npm test`.

MIT: see LICENSE.
