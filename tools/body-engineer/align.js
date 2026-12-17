// Similarity transform (uniform scale, rotation, translation) taking segment aFrom->bFrom onto aTo->bTo. No DOM.
// Maps p to s * R(theta) * p + (tx, ty), with y down as on a canvas (theta is just the angle difference).
export function similarity(aFrom, bFrom, aTo, bTo) {
  const fx = bFrom.x - aFrom.x, fy = bFrom.y - aFrom.y, tx_ = bTo.x - aTo.x, ty_ = bTo.y - aTo.y;
  const s = Math.hypot(tx_, ty_) / (Math.hypot(fx, fy) || 1e-9);
  const theta = Math.atan2(ty_, tx_) - Math.atan2(fy, fx);
  const c = Math.cos(theta), sn = Math.sin(theta);
  return { s, theta,
    tx: aTo.x - s * (c * aFrom.x - sn * aFrom.y),
    ty: aTo.y - s * (sn * aFrom.x + c * aFrom.y) };
}

// Set the canvas transform to T (replaces the current one).
export function applyTo(ctx, T) {
  const c = T.s * Math.cos(T.theta), s = T.s * Math.sin(T.theta);
  ctx.setTransform(c, s, -s, c, T.tx, T.ty);
}

// The integer box, clamped to a W x H canvas, that holds a w x h image drawn at (0, 0) under T (applyTo), padded by
// `pad` px on every side; null when it misses the canvas. The page crops the outline pass to it.
export function figureBounds(T, w, h, pad, W, H) {
  const c = T.s * Math.cos(T.theta), s = T.s * Math.sin(T.theta);
  const xs = [], ys = [];
  for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) { xs.push(c * x - s * y + T.tx); ys.push(s * x + c * y + T.ty); }
  const x0 = Math.max(0, Math.floor(Math.min(...xs) - pad)), y0 = Math.max(0, Math.floor(Math.min(...ys) - pad));
  const x1 = Math.min(W, Math.ceil(Math.max(...xs) + pad)), y1 = Math.min(H, Math.ceil(Math.max(...ys) + pad));
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

// Exponential smoothing of a transform between frames (factor = weight of the new one; theta takes the short way).
export function smoothT(prev, next, factor = 0.4) {
  if (!prev) return { ...next };
  let dth = next.theta - prev.theta;
  dth -= 2 * Math.PI * Math.round(dth / (2 * Math.PI));
  return { s: prev.s + (next.s - prev.s) * factor, theta: prev.theta + dth * factor,
    tx: prev.tx + (next.tx - prev.tx) * factor, ty: prev.ty + (next.ty - prev.ty) * factor };
}

// Hold the last transform through a short landmark dropout: `state` is { tf, t } or null; a fresh `tf` replaces it,
// a missing one keeps `state` while the gap is under maxGap seconds, then lets go (null).
export function holdTransform(state, tf, t, maxGap = 0.5) {
  if (tf) return { tf, t };
  return state && t - state.t < maxGap ? state : null;
}

// The point on the Ideal that answers the pose's shoulder midpoint: the pose puts its shoulder landmarks higher than
// the gleno-humeral joint centres (a standard body's hip-mid -> shoulder-mid is STANDARD.torso, 0.534 m; the
// figure's pelvis -> joint-midpoint is TRUNK0, 0.464 m), so the alignment segment is stretched by k = torso / trunk
// from the pelvis. Aligning on the joint midpoint itself scaled every overlay up by k (about 1.15).
export function trunkAnchor(pelvis, shoulder, k) {
  return { x: pelvis.x + (shoulder.x - pelvis.x) * k, y: pelvis.y + (shoulder.y - pelvis.y) * k, z: pelvis.z + (shoulder.z - pelvis.z) * k };
}

// The overlay's transform: the Ideal's canvas onto the video at a known scale s (video px per metre over canvas px
// per metre) with its pelvis (aFrom) on the client's (aTo). Not turned: a similarity on the trunk would scale the
// figure by the two leans' difference (a trunk leaning toward the camera projects short) and turning with the trunk
// would hide the lean difference the overlay is there to show.
export function overlayTransform(aFrom, aTo, s) {
  return { s, theta: 0, tx: aTo.x - s * aFrom.x, ty: aTo.y - s * aFrom.y };
}
