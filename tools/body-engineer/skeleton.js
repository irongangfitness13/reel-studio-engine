// The Body Engineer skeleton on a 2D canvas (port of reel_engine/body/draw.py skeleton). No DOM beyond ctx.
export const ACCENT = '#D4B896', REFERENCE = '#FFFFFF', PUNCH = '#A82323';
const VISIBLE = 0.5, TOE_LINE_SHIFT = 0.15, FOOT_LEN = 0.152, DEFAULT_HEIGHT_M = 1.78;
const CORE = ['lHip', 'rHip', 'lKnee', 'rKnee', 'lAnkle', 'rAnkle'];
const SIDES = [['left', 'l'], ['right', 'r']];
const LABEL_AT = { knee_vs_toe_line: 'Knee', pronation: 'Ankle', heel_lift: 'Heel' };
const JOINTS = ['lShoulder', 'rShoulder', 'lElbow', 'rElbow', 'lWrist', 'rWrist', 'lHip', 'rHip', 'lKnee', 'rKnee',
  'lAnkle', 'rAnkle', 'lHeel', 'rHeel', 'lFoot', 'rFoot'];

export function labelText(value, unit, tag) {
  const text = value.toFixed(1) + (unit ? ` ${unit}` : '');
  return tag === 'measured' ? text : `${text} (${tag})`;
}

const seen = (lm, n) => !!(lm && lm[n]) && lm[n][2] >= VISIBLE;

// lm: poseAt output (normalised); size: [W, H] of the canvas; readsNow: {id: read | {left, right}};
// opts: { alpha, thresholds, height_m, pxPerM, font }. Returns false and draws nothing unless hips, knees, ankles are seen.
export function draw(ctx, lm, size, readsNow, opts = {}) {
  if (!lm || !CORE.every((k) => seen(lm, k))) return false;
  readsNow = readsNow || {};
  const alpha = Math.max(0, Math.min(1, opts.alpha ?? 1));
  const thresholds = opts.thresholds || {};
  const [W, H] = size;
  const s = Math.min(W, H) / 1080;
  const P = (n) => [lm[n][0] * W, lm[n][1] * H];
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  const line = (a, b, color, width) => {
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, Math.round(width));
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  };
  const lit = new Set(opts.highlight || []);        // segments the differences light: 'shin-left', 'foot-right', 'trunk'
  const bone = (a, b, seg) => { if (seen(lm, a) && seen(lm, b)) line(P(a), P(b), lit.has(seg) ? PUNCH : ACCENT, 6 * s); };

  bone('lShoulder', 'rShoulder'); bone('lHip', 'rHip');
  for (const t of 'lr') {
    const side = t === 'l' ? 'left' : 'right';
    for (const [a, b, seg] of [[t + 'Hip', t + 'Knee'], [t + 'Knee', t + 'Ankle', `shin-${side}`], [t + 'Ankle', t + 'Heel', `foot-${side}`],
      [t + 'Heel', t + 'Foot', `foot-${side}`], [t + 'Ankle', t + 'Foot', `foot-${side}`], [t + 'Shoulder', t + 'Elbow'], [t + 'Elbow', t + 'Wrist']]) bone(a, b, seg);
  }
  const hp = [(P('lHip')[0] + P('rHip')[0]) / 2, (P('lHip')[1] + P('rHip')[1]) / 2];
  let sh = null;
  if (['lShoulder', 'rShoulder', 'lHip', 'rHip'].every((k) => seen(lm, k))) {
    sh = [(P('lShoulder')[0] + P('rShoulder')[0]) / 2, (P('lShoulder')[1] + P('rShoulder')[1]) / 2];
    line(hp, sh, lit.has('trunk') ? PUNCH : ACCENT, 6 * s);
  }
  const midX = hp[0];

  // big-toe line: from the foot index, shifted toward the body midline, straight up to the knee's height
  if ('knee_vs_toe_line' in readsNow && opts.pxPerM) {
    const shift = TOE_LINE_SHIFT * FOOT_LEN * (opts.height_m || DEFAULT_HEIGHT_M) * opts.pxPerM;
    for (const t of 'lr') {
      if (!seen(lm, t + 'Foot')) continue;
      const [fx, fy] = P(t + 'Foot');
      const out = fx >= midX ? 1 : -1;
      const x = fx - out * shift;
      line([x, fy], [x, P(t + 'Knee')[1] - 40 * s], REFERENCE, 3 * s);
    }
  }

  ctx.fillStyle = ACCENT;
  for (const n of JOINTS) {
    if (!seen(lm, n)) continue;
    const [x, y] = P(n);
    ctx.beginPath(); ctx.arc(x, y, 7 * s, 0, Math.PI * 2); ctx.fill();
  }

  ctx.font = `700 ${40 * s}px ${opts.font || '-apple-system, "Segoe UI", Roboto, sans-serif'}`;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const put = (x, y, text, punched, rightSide) => {
    ctx.textAlign = rightSide ? 'left' : 'right';
    ctx.lineWidth = Math.max(1, Math.round(2 * s)) * 2;   // canvas centres the stroke; PIL's stroke is outside
    ctx.strokeStyle = '#000'; ctx.strokeText(text, x, y);
    ctx.fillStyle = punched ? PUNCH : REFERENCE; ctx.fillText(text, x, y);
  };
  for (const [rid, part] of Object.entries(LABEL_AT)) {
    const item = readsNow[rid];
    if (!item) continue;
    SIDES.forEach(([side, t], k) => {
      const r = ('left' in item || 'right' in item) ? item[side] : null;
      if (!r || r.value == null || !seen(lm, t + part)) return;
      const [x, y] = P(t + part);
      const away = x >= midX ? 1 : -1;
      const tag = r.tag || 'measured';
      let text = labelText(r.value, r.unit || '', tag);
      if (tag !== 'measured') text = `${rid.replace(/_/g, ' ')} ${text}`;
      const thr = thresholds[rid];
      const dy = Math.abs(x - midX) < 60 * s ? k * 46 * s : 0;
      put(x + away * 22 * s, y + dy, text, thr != null && Math.abs(r.value) > thr, away > 0);
    });
  }
  const tr = readsNow.trunk_angle;
  if (tr && sh && tr.value != null) {
    const tag = tr.tag || 'measured';
    let text = labelText(tr.value, tr.unit || '', tag);
    if (tag !== 'measured') text = `trunk angle ${text}`;
    const thr = thresholds.trunk_angle;
    put(sh[0] + 30 * s, sh[1] - 40 * s, text, thr != null && Math.abs(tr.value) > thr, true);
  }
  ctx.restore();
  return true;
}
