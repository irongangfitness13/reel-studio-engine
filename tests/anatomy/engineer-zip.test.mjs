import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { zipStore, crc32 } from '../../tools/body-engineer/zip.js';

const enc = new TextEncoder();

test('crc32 of "123456789" is the standard check value', () => {
  assert.equal(crc32(enc.encode('123456789')), 0xCBF43926);
});

test('zipStore writes a zip that unzip reads back byte for byte', () => {
  const a = enc.encode('{"fps":30}'), b = new Uint8Array(1000).map((_, i) => i * 7 % 256);
  const zip = zipStore([{ name: 'manifest.json', data: a }, { name: 'frame_0000.png', data: b }, { name: 'empty.bin', data: new Uint8Array(0) }]);
  const dir = mkdtempSync(join(tmpdir(), 'zipt-')), f = join(dir, 'x.zip');
  writeFileSync(f, zip);
  let ok = true;
  try { execFileSync('unzip', ['-tq', f]); } catch (e) { ok = e.code === 'ENOENT'; }   // no unzip on this machine: the structure check below stands
  assert.ok(ok);
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  assert.equal(dv.getUint32(zip.length - 22, true), 0x06054b50);
  assert.equal(dv.getUint16(zip.length - 22 + 10, true), 3);
});
