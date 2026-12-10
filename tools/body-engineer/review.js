// Loads a Body Engineer session from dropped files, in any order. No DOM.
const isVideo = (f) => (f.type || '').startsWith('video/') || /\.(mov|mp4|m4v)$/i.test(f.name);

export async function loadReview(files) {
  const list = Array.from(files);
  const byName = (re) => list.find((f) => re.test(f.name));
  const reviewFile = byName(/\.review\.json$/i), poseFile = byName(/\.pose\.json$/i), fitFile = byName(/(^|[\\/])fit\.json$/i);
  const video = list.find(isVideo) || null;
  const read = async (f) => (f ? JSON.parse(await f.text()) : null);
  const review = await read(reviewFile);
  if (!review || review.schema !== 1) throw new Error('review.json schema 1 expected');
  return { video, fit: await read(fitFile), review, pose: await read(poseFile) };
}

// Pixels per metre in the video's own pixels: fit.px_per_m keyed by the video's stem.
export function pxPerM(review, fit) {
  const stem = String(review.video || '').replace(/\.[^.]+$/, '');
  return (fit && fit.px_per_m && fit.px_per_m[stem]) || null;
}
