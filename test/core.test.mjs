import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {inspectSticker, validateStickerPack, validateClassicZip, boundedZipFilter} from '../src/index.mjs';
const staticSticker = fs.readFileSync(new URL('./fixtures/static.webp',import.meta.url));
const animatedSticker = fs.readFileSync(new URL('./fixtures/animated.webp',import.meta.url));
test('real synthetic static and animated WebP fixtures', () => {
  assert.deepEqual(inspectSticker(staticSticker), {width:512,height:512,animated:false,frames:1,durationMs:0,bytes:staticSticker.length});
  const a = inspectSticker(animatedSticker);
  assert.equal(a.animated,true); assert.equal(a.frames,2); assert.equal(a.durationMs,400);
  assert.equal(a.width,512); assert.equal(a.height,512);
});
test('accepts nonzero byte offsets', () => {
  const padded = new Uint8Array(staticSticker.length + 5);
  padded.set(staticSticker,3);
  assert.equal(inspectSticker(padded.subarray(3,3+staticSticker.length)).bytes,staticSticker.length);
});
test('rejects malformed, truncated and oversize media', () => {
  for (const b of [new Uint8Array(), staticSticker.subarray(0,-1), new Uint8Array(500001)]) assert.throws(()=>inspectSticker(b));
  const changed=Uint8Array.from(staticSticker);changed[0]=0;assert.throws(()=>inspectSticker(changed));
});
test('validates homogeneous packs', () => {
  assert.equal(validateStickerPack([staticSticker,staticSticker,staticSticker]).count,3);
  assert.equal(validateStickerPack([animatedSticker,animatedSticker,animatedSticker]).animated,true);
  assert.throws(()=>validateStickerPack([staticSticker,staticSticker]));
  assert.throws(()=>validateStickerPack([staticSticker,animatedSticker,staticSticker]));
  assert.throws(()=>validateStickerPack(Array(31).fill(staticSticker)));
});
test('ZIP format preflight denies malformed inputs and missing limits', () => {
  const empty=new Uint8Array(22);new DataView(empty.buffer).setUint32(0,0x06054b50,true);
  assert.equal(validateClassicZip(empty,128,24000000),empty);
  assert.throws(()=>validateClassicZip(empty));
  assert.throws(()=>validateClassicZip(empty,-1,24000000));
  assert.throws(()=>validateClassicZip(empty.subarray(0,21),128,24000000));
});
test('bounded ZIP filter rejects repeats, oversize and count limits', () => {
  const f=boundedZipFilter(name=>name==='x'?8:0,1,8);
  assert.equal(f({name:'other',originalSize:999}),false);
  assert.equal(f({name:'x',originalSize:8}),true);
  assert.throws(()=>f({name:'x',originalSize:8}));
});
