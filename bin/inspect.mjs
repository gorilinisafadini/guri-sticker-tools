#!/usr/bin/env node
import {readFileSync, statSync} from 'node:fs';
import {inspectSticker, validateStickerPack, STICKER_LIMITS} from '../src/index.mjs';
const args = process.argv.slice(2);
const pack = args[0] === '--pack';
const paths = pack ? args.slice(1) : args;
if (!paths.length || args.includes('--help')) {
  console.log('Usage: node bin/inspect.mjs [--pack] file.webp [file.webp ...]');
  process.exitCode = paths.length ? 0 : 2;
} else {
  try {
    if (paths.length > STICKER_LIMITS.maxPackItems) throw new Error('Too many inputs (limit 30).');
    const files = paths.map(path => {
      const stat = statSync(path);
      if (!stat.isFile() || stat.size > STICKER_LIMITS.maxAnimatedBytes) throw new Error('Not a file or exceeds size limit: '+path);
      return readFileSync(path);
    });
    const result = pack ? validateStickerPack(files) : {stickers:files.map(inspectSticker)};
    console.log(JSON.stringify({...result, files:paths},null,2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
