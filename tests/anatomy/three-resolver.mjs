import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';

const THREE_URL = pathToFileURL(process.env.ANATOMY_THREE ||
  `${homedir()}/.cache/reel-engine-dev/node/node_modules/three/build/three.module.js`).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'three') return { url: THREE_URL, shortCircuit: true };
  return nextResolve(specifier, context);
}
