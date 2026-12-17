// Downloads the MediaPipe files the phone tracker needs, checks each against a SHA-256 pin, and writes them under
// tools/engineer/vendor/mediapipe/<version>/ (DIR; git-ignored: nothing downloaded is ever committed). Node 22, no dependencies.
//   node tools/engineer/vendor-mediapipe.mjs [outDir]
//   node tools/engineer/vendor-mediapipe.mjs --print-pins     (download and print the hashes; writes nothing)
// The training app's build imports vendorMediapipe() so its sync serves the same files.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MEDIAPIPE_FILES } from './track.js';

export const FILES = MEDIAPIPE_FILES;
// The folder the files go in, relative to the engineer folder; the version is the tasks-vision version below, and
// track.js's MEDIAPIPE_DIR (where the page loads them) is the same string. The app's build copies to web/engineer/<DIR>/.
export const DIR = 'vendor/mediapipe/0.10.14';
export const NPM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';
const DEFAULT_OUT = join(dirname(fileURLToPath(import.meta.url)), ...DIR.split('/'));

// SHA-256 of each file as downloaded from the URLs above. A later mismatch is an error, never a silent update.
export const PINS = {
  'vision_bundle.mjs': 'e77f281f9619150d937023c355bae170e9120e3b9e43f1e23a2a7bee07197669',
  'wasm/vision_wasm_internal.js': '9440cf0cc0cea21800e31581ec32aeedcc5fbf9df4509796bbc7d3f99e52ab9c',
  'wasm/vision_wasm_internal.wasm': 'f82a8e6c05e08a44cc9f9e7ec5f845935bcbb1b1500ebe8c2f4812fb4e2917dc',
  'wasm/vision_wasm_nosimd_internal.js': 'abe9b6fbeaf86fcb53a5edce3926c82ccb0619e18fed4d9d9ce561ee7f55e054',
  'wasm/vision_wasm_nosimd_internal.wasm': '38b61feab2fd7934e05cbe9f68baa308978a5e3b7f85c1913bb8ae89b8ef8b97',
  'pose_landmarker_full.task': '5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1',
};

export const urlOf = file => (file === 'pose_landmarker_full.task' ? MODEL : NPM + file);
const sha256 = buf => createHash('sha256').update(buf).digest('hex');

async function download(file) {
  const res = await fetch(urlOf(file));
  if (!res.ok) throw new Error(`${file}: download failed (${res.status}) from ${urlOf(file)}`);
  return Buffer.from(await res.arrayBuffer());
}

async function present(path, pin) {
  try { return sha256(await readFile(path)) === pin; } catch { return false; }
}

export async function vendorMediapipe(outDir = DEFAULT_OUT) {
  const paths = [];
  for (const file of FILES) {
    const path = join(outDir, file);
    const pin = PINS[file];
    if (!pin) throw new Error(`${file}: no SHA-256 pin. Run with --print-pins and fill PINS.`);
    paths.push(path);
    if (await present(path, pin)) { console.log(`have   ${file}`); continue; }
    const buf = await download(file);
    const got = sha256(buf);
    if (got !== pin) throw new Error(`${file}: SHA-256 mismatch.\n  pinned   ${pin}\n  download ${got}\nNothing was written for this file.`);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path + '.part', buf);
    await rename(path + '.part', path);
    console.log(`got    ${file} (${buf.length} bytes)`);
  }
  return paths;
}

async function printPins() {
  console.log('export const PINS = {');
  for (const file of FILES) { const buf = await download(file); console.log(`  '${file}': '${sha256(buf)}', // ${buf.length} bytes`); }
  console.log('};');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = process.argv[2];
  (arg === '--print-pins' ? printPins() : vendorMediapipe(arg))
    .catch(e => { console.error(e.message); process.exitCode = 1; });
}
