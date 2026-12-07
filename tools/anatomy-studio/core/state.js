// Anatomy Studio settings state: the keys every region shares, and load/save through the URL hash.
// Pure (no DOM, no three), so Node can test it. The hash is encodeURIComponent(JSON.stringify(P)), as in Phase 1.
//
// Region contract (what main.js needs from a region; lower/region.js is the reference):
//   id, DEFAULTS, PRESETS, presetKey, compareKey, phaseKey, exportName(P, W, H),
//   cams(P) -> { name: [pos, target] }, defaultCam, labelY(P), makeRig(scene), paramsFor(P, 'A' | 'B'),
//   buildGui(gui, P, touch, hooks = { onPlay }) -> { folders, view }, renderReadout(el, P, rigA, rigB, camName)
//   (camName: the active camera's name, for regions whose caption depends on the view; others ignore it).
//   `folders` are every GUI folder the region owns (shown/hidden with the region); `view` is the one that receives
//   the shared Camera control, or null if the region has none (main.js then creates a View folder).
//   Optional (each says which region uses it): compareOptions(P) (Lower, Upper, Full) -> the Left figure's pattern list (default: every preset);
//   compareGap(P) (Upper, Full) -> how far each figure stands from the middle side by side (default 0.55);
//   labelAnchor(P) (Full only) -> a point in a figure's own frame where its side-by-side label goes, across and down (core/labels.js;
//   without it the label is centred over the figure at labelY and stays at the top of the page);
//   aliases(P, link) (Lower only) -> called by loadState for every region before the preset checks: rename old pattern names a link
//   may carry (its preset and compare keys) to the current ones, so they are not replaced by the first pattern (Lower's
//   1.9 names; see applyAliases in lower/model.js); `link` is the parsed hash alone, to tell what the link set;
//   sanitize(P) (Lower, Upper, Full) -> called by loadState for every region (after the preset checks): put any of the region's own
//   settings a link got wrong back to something it can draw (Lower, Upper and Full do);
//   buildGui's result may carry afterShow() (Upper only: re-hides folders the region hides itself) and buildGui may call
//   hooks.onPosition() (Lower, Upper, Full) when its figure changes position or movement (main.js rebuilds the Left figure list, re-lays out
//   the pair, re-frames the camera).
export const SHARED_DEFAULTS = {
  region: 'Lower', playing: false, repSeconds: 3, colorBy: 'Activity', compare: false,
  bones: true, muscles: true, ghost: false, loads: true, ground: true,
  exportSize: '1080x1920 (full reel)', exportMode: 'One rep', exportFit: true,
};

export const regionById = (regions, id) => regions.find(r => r.id === id) || regions[0];

function parseHash(hash) {
  try {
    const v = JSON.parse(decodeURIComponent(String(hash || '').replace(/^#/, '')) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch (e) { return {}; }
}

// Shared defaults, then every region's defaults, then the hash (unknown keys are kept). Never starts playing.
// Each region's optional aliases(P) renames old pattern names first; then a preset/compare value that is not one of its
// region's presets, or an unknown region id, falls back to the first;
// then each region's optional sanitize(P) repairs its own settings (so a bad link can't stop the page loading).
export function loadState(hash, regions) {
  const link = parseHash(hash);
  const P = Object.assign({}, SHARED_DEFAULTS, ...regions.map(r => r.DEFAULTS), link);
  P.playing = false;
  for (const r of regions) r.aliases?.(P, link);
  for (const r of regions) {
    const first = Object.keys(r.PRESETS)[0];
    for (const key of [r.presetKey, r.compareKey]) if (!Object.hasOwn(r.PRESETS, P[key])) P[key] = first;
  }
  for (const r of regions) r.sanitize?.(P);
  if (!regions.some(r => r.id === P.region)) P.region = regions[0].id;
  return P;
}

export const saveState = P => encodeURIComponent(JSON.stringify(P));
