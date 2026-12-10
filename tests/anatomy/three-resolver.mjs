import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';

const THREE_URL = pathToFileURL(process.env.ANATOMY_THREE ||
  `${homedir()}/.cache/reel-engine-dev/node/node_modules/three/build/three.module.js`).href;

const ADDONS_URL = pathToFileURL(process.env.ANATOMY_THREE_ADDONS ||
  `${homedir()}/.cache/reel-engine-dev/node/node_modules/three/examples/jsm/`).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'three') return { url: THREE_URL, shortCircuit: true };
  if (specifier.startsWith('three/addons/')) return { url: new URL(specifier.slice('three/addons/'.length), ADDONS_URL).href, shortCircuit: true };
  return nextResolve(specifier, context);
}
