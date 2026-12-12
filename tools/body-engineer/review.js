// Loads a Body Engineer session from dropped files, in any order. No DOM.
// One session video at a time: exactly one <video>.review.json, the <stem>.pose.json and fit.json it needs, and the
// video whose stem is the review's (optional: the page then shows the skeleton without the picture), and optionally
// the lesson plan (<stem>.lesson.json, reel_engine/body/lesson.py build) whose `video` is the review's video by file
// name. Anything missing, mismatched or doubled is an Error naming the file.
const isVideo = (f) => (f.type || '').startsWith('video/') || /\.(mov|mp4|m4v)$/i.test(f.name);
const base = (name) => String(name).split(/[\\/]/).pop();
const stemOf = (name) => base(name).replace(/\.[^.]+$/, '');

export async function loadReview(files) {
  const list = Array.from(files);
  const read = async (f) => {
    try { return JSON.parse(await f.text()); } catch (e) { throw new Error(`${f.name} is not JSON`); }
  };
  const reviews = list.filter((f) => /\.review\.json$/i.test(f.name));
  if (!reviews.length) throw new Error('No <video>.review.json among the files: drop the session folder\'s files.');
  if (reviews.length > 1) {
    throw new Error(`Several reviews (${reviews.map((f) => base(f.name)).join(', ')}): drop one video's session at a time.`);
  }
  const review = await read(reviews[0]);
  if (!review || ![1, 2, 3].includes(review.schema)) throw new Error('review.json schema 1, 2 or 3 expected');
  const stem = stemOf(review.video || base(reviews[0].name).replace(/\.review\.json$/i, ''));
  const poseName = `${stem}.pose.json`;
  const poseFile = list.find((f) => base(f.name).toLowerCase() === poseName.toLowerCase());
  if (!poseFile) {
    const other = list.find((f) => /\.pose\.json$/i.test(f.name));
    throw new Error(other ? `${base(other.name)} is not this review's pose: ${poseName} expected.` : `Missing ${poseName}.`);
  }
  const fitFile = list.find((f) => base(f.name).toLowerCase() === 'fit.json');
  if (!fitFile) throw new Error('Missing fit.json (from the same session folder).');
  const videos = list.filter(isVideo);
  const video = videos.find((f) => base(f.name) === review.video) || videos.find((f) => stemOf(f.name) === stem) || null;
  if (!video && videos.length) {
    throw new Error(`${videos.map((f) => base(f.name)).join(', ')} is not this review's video (${review.video || stem}).`);
  }
  const plans = [];
  for (const f of list.filter((x) => /\.lesson\.json$/i.test(x.name))) {
    const p = await read(f);
    if (!p || base(p.video || '') !== base(review.video || '')) {
      throw new Error(`${base(f.name)} is a lesson plan for ${base((p && p.video) || '?')}, not this review's video (${review.video || stem}).`);
    }
    plans.push([f, p]);
  }
  if (plans.length > 1) throw new Error(`Several lesson plans (${plans.map(([f]) => base(f.name)).join(', ')}): drop one.`);
  const plan = plans.length ? plans[0][1] : null;
  return { video, fit: await read(fitFile), review, pose: await read(poseFile), plan };
}

// Pixels per metre in the video's own pixels: fit.px_per_m keyed by the video's stem.
export function pxPerM(review, fit) {
  const stem = String(review.video || '').replace(/\.[^.]+$/, '');
  return (fit && fit.px_per_m && fit.px_per_m[stem]) || null;
}

// The Ideal's starting mode from the video's shape: beside for landscape, overlay for portrait (and square), as the
// review MP4's default layout.
export const defaultMode = (review) => {
  const [w, h] = (review && review.size) || [0, 0];
  return w > h ? 'beside' : 'overlay';
};

// The Studio settings to build the figure from: the Ideal's by default, the client's fault pattern's on 'fault'.
// The Studio sliders that draw pattern `name`: the review's map (suggestion.presets, pattern -> Studio preset name)
// first, then `name` itself as a Studio preset (an old review names the Studio's presets); null if neither is in `table`.
export function presetSliders(name, presets, table) {
  const key = presets && Object.hasOwn(presets, name) ? presets[name] : name;
  return table[key] || null;
}

// Falls back to the phase-1 `studio` key for an unsplit suggestion; null without a suggestion.
export function pickStudio(suggestion, show = 'ideal') {
  if (!suggestion) return null;
  return suggestion[show === 'fault' ? 'studio_fault' : 'studio_ideal'] || suggestion.studio || null;
}

// What the page's Show starts on for a session: the lesson plan's `show` (reel-engine lesson --plan --show), so the
// exported lesson frames follow the plan; 'ideal' without a plan or with a value the page does not know.
export function planShow(plan) {
  const show = plan?.show ?? 'ideal';
  return show === 'fault' ? 'fault' : 'ideal';
}
