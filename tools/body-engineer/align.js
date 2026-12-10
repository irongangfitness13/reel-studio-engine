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

// Exponential smoothing of a transform between frames (factor = weight of the new one; theta takes the short way).
export function smoothT(prev, next, factor = 0.4) {
  if (!prev) return { ...next };
  let dth = next.theta - prev.theta;
  dth -= 2 * Math.PI * Math.round(dth / (2 * Math.PI));
  return { s: prev.s + (next.s - prev.s) * factor, theta: prev.theta + dth * factor,
    tx: prev.tx + (next.tx - prev.tx) * factor, ty: prev.ty + (next.ty - prev.ty) * factor };
}

// The point on the Ideal that answers the pose's shoulder midpoint: the pose puts its shoulder landmarks higher than
// the gleno-humeral joint centres (a standard body's hip-mid -> shoulder-mid is STANDARD.torso, 0.534 m; the
// figure's pelvis -> joint-midpoint is TRUNK0, 0.464 m), so the alignment segment is stretched by k = torso / trunk
// from the pelvis. Aligning on the joint midpoint itself scaled every overlay up by k (about 1.15).
export function trunkAnchor(pelvis, shoulder, k) {
  return { x: pelvis.x + (shoulder.x - pelvis.x) * k, y: pelvis.y + (shoulder.y - pelvis.y) * k, z: pelvis.z + (shoulder.z - pelvis.z) * k };
}

// The overlay's transform: the Ideal's canvas onto the video at a known scale s (video px per metre over canvas px
// per metre), its pelvis (aFrom) on the client's (aTo), turned by the angle between the two trunk segments when both
// are long enough on screen (minFrom / minTo px) to give a direction: a trunk leaning toward the camera projects
// short, and a similarity fitted to it would scale the whole figure by the two leans' difference.
export function overlayTransform(aFrom, bFrom, aTo, bTo, s, minFrom = 0, minTo = 0) {
  const fx = bFrom.x - aFrom.x, fy = bFrom.y - aFrom.y, tx_ = bTo.x - aTo.x, ty_ = bTo.y - aTo.y;
  const theta = (Math.hypot(fx, fy) >= minFrom && Math.hypot(tx_, ty_) >= minTo)
    ? Math.atan2(ty_, tx_) - Math.atan2(fy, fx) : 0;
  const c = Math.cos(theta), sn = Math.sin(theta);
  return { s, theta,
    tx: aTo.x - s * (c * aFrom.x - sn * aFrom.y),
    ty: aTo.y - s * (sn * aFrom.x + c * aFrom.y) };
}
