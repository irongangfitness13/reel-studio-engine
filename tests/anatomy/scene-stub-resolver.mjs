// Node resolve hook for the rig tests: tools/anatomy-studio/core/scene.js (DOM + WebGL) resolves to scene-stub.mjs.
const STUB = new URL('./scene-stub.mjs', import.meta.url).href;
export async function resolve(specifier, context, nextResolve) {
  const r = await nextResolve(specifier, context);
  return r.url.endsWith('/tools/anatomy-studio/core/scene.js') ? { url: STUB, shortCircuit: true } : r;
}
