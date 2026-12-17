// The Body Engineer's right-hand panel: warnings, the suggestion (pattern), the Ideal's Studio sliders, restrictions,
// view controls, and the readouts table (client vs Ideal, the tag, the difference). DOM only: the differences come
// from diff.js. Browser only (lil-gui, the Studio's folders).
import GUI from 'lil-gui';
import { solveUpper } from '../anatomy-studio/upper/model.js';
import { footFolder, hipKneeFolder } from '../anatomy-studio/lower/region.js';
import { presetsFor } from '../anatomy-studio/lower/model.js';
import { pickStudio } from './review.js';
import { upperReadoutRows, bar, row } from '../anatomy-studio/upper/rig.js';
import { differences, idealReadsFrom } from './diff.js';

const STUDIO_DEPTH = 0.85;
const ANKLE_BLOCKED = { lean: +12, big: -0.1, little: +0.1 };
const SIDES = ['left', 'right'];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const label = (id) => { const t = id.replace(/_/g, ' '); return t[0].toUpperCase() + t.slice(1); };
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const fmt = (v) => (Math.abs(v) < 0.05 ? 0 : v).toFixed(1);
const signed = (v) => `${v > 0.05 ? '+' : ''}${fmt(v)}`;

// api: { S, setCleanReps(n), setMode(m), setReplay(m), changed(), exportOverlay(), exportIdeal(), exportLesson(), command() }  (changed: the Ideal's settings moved, redraw)
export function createPanel(el, api) {
  const S = api.S;
  const ui = { gui: null, pattern: null, ankle: false, limited: true, cache: null, diffs: [] };
  el.innerHTML = `
    <div id="p-warn"></div>
    <div id="p-sug"></div>
    <div id="p-gui"></div>
    <div class="p-sec">
      <h2>View</h2>
      <label class="p-row">Clean reps <select id="p-clean">${[1, 2, 3, 4, 5].map((n) => `<option>${n}</option>`).join('')}</select></label>
      <label class="p-row">Ideal <select id="p-mode"><option value="overlay">Overlay</option><option value="beside">Beside</option></select></label>
      <label class="p-row">Replay <select id="p-replay"><option value="auto">Auto</option><option value="always">Always</option><option value="never">Never</option></select></label>
    </div>
    <div class="p-sec">
      <h2>Export</h2>
      <button id="p-xo" type="button">Export overlay frames (.zip)</button>
      <button id="p-xi" type="button">Export Ideal only (alpha frames)</button>
      <button id="p-xl" type="button" hidden>Export lesson frames</button>
      <div class="p-note" id="p-xmsg">Then run:</div>
      <textarea id="p-cmd" rows="4" readonly spellcheck="false"></textarea>
      <button id="p-copy" type="button">Copy command</button>
    </div>
    <div id="p-reads"></div>
    <div id="p-why"></div>`;
  const $ = (id) => el.querySelector(id);
  $('#p-clean').addEventListener('change', (e) => api.setCleanReps(parseInt(e.target.value, 10)));
  $('#p-mode').addEventListener('change', (e) => api.setMode(e.target.value));
  $('#p-replay').addEventListener('change', (e) => api.setReplay(e.target.value));
  const runExport = async (fn, label) => {
    const msg = $('#p-xmsg'), btns = [$('#p-xo'), $('#p-xi'), $('#p-xl')];
    btns.forEach((b) => { b.disabled = true; });
    msg.textContent = `${label}...`;
    try { const r = await fn(); msg.textContent = `${r.name}: ${r.frames} frames. Then run:`; }
    catch (e) { msg.textContent = `Export failed: ${e.message}`; }
    btns.forEach((b) => { b.disabled = !S.ideal; });
  };
  $('#p-xo').addEventListener('click', () => runExport(api.exportOverlay, 'Rendering the overlay'));
  $('#p-xi').addEventListener('click', () => runExport(api.exportIdeal, 'Rendering the Ideal'));
  $('#p-xl').addEventListener('click', () => runExport(api.exportLesson, 'Rendering the lesson\'s stretches'));
  $('#p-copy').addEventListener('click', () => { $('#p-cmd').select(); navigator.clipboard && navigator.clipboard.writeText($('#p-cmd').value); });

  const ideal = () => S.ideal;
  const touch = () => { if (ideal()) ideal().setStudio({}); ui.cache = null; api.changed(); };
  const refresh = () => ui.gui && ui.gui.controllersRecursive().forEach((c) => c.updateDisplay());
  const clientDepth = () => {
    const st = pickStudio(S.review && S.review.suggestion, 'ideal');
    return (st && st.uDepthMax) ?? STUDIO_DEPTH;
  };

  // "Ankle blocked": on the Ideal only, a stiff ankle: the trunk leans more and the weight shifts toward the toes.
  // The deltas actually applied (after the clamp) are kept, so unticking subtracts exactly them and keeps other edits.
  function applyAnkle() {
    const P = ideal().P, was = { lean: P.lean, big: P.big, little: P.little };
    ideal().setStudio({ lean: P.lean + ANKLE_BLOCKED.lean, big: clamp01(P.big + ANKLE_BLOCKED.big), little: clamp01(P.little + ANKLE_BLOCKED.little) });
    ui.ankleDelta = { lean: P.lean - was.lean, big: P.big - was.big, little: P.little - was.little };
  }
  function removeAnkle() {
    const P = ideal().P, d = ui.ankleDelta || { lean: 0, big: 0, little: 0 };
    ideal().setStudio({ lean: P.lean - d.lean, big: P.big - d.big, little: P.little - d.little });
    ui.ankleDelta = null;
  }
  function setPattern(name) {
    ui.pattern = name;
    ideal().setPattern(name, S.review && S.review.suggestion && S.review.suggestion.presets);
    if (ui.ankle) applyAnkle();
    refresh(); touch();
  }

  function sync() {
    $('#p-clean').value = String(S.cleanReps);
    $('#p-mode').value = S.mode;
    if ($('#p-show')) $('#p-show').value = S.show;
    if ($('#p-glow')) $('#p-glow').checked = !!S.glowAtSpeed;
    $('#p-replay').value = S.replayMode || 'auto';
    $('#p-xo').disabled = $('#p-xi').disabled = $('#p-xl').disabled = !S.ideal;
    $('#p-xl').hidden = !S.plan;                    // only with a lesson plan loaded
    $('#p-cmd').value = S.review ? api.command() : '';
  }

  // A new session: warnings, the suggestion with its pattern list, the Ideal's sliders.
  function rebuild() {
    if (ui.gui) { ui.gui.destroy(); ui.gui = null; }
    $('#p-gui').textContent = '';
    ui.ankle = false; ui.ankleDelta = null; ui.limited = true; ui.cache = null; ui.diffs = [];
    const rv = S.review;
    const warns = [...new Set([...(rv.warnings || []), ...((rv.camera && rv.camera.warnings) || [])]
      .map((w) => (typeof w === 'string' ? w : w.message || w.text || JSON.stringify(w))))];   // top-level is a superset of the camera's
    $('#p-warn').innerHTML = warns.map((w) => `<div class="p-warn">${esc(w)}</div>`).join('');
    const sug = rv.suggestion;
    if (!ideal() || !sug) {
      $('#p-sug').innerHTML = `<div class="p-note">${sug ? '' : 'No pattern suggested for this set.'}</div>`;
      sync(); render(true); return;
    }
    const names = sug.presets ? Object.keys(sug.presets) : presetsFor('Squat');   // the card's patterns; an old review: the Studio's
    $('#p-sug').innerHTML = `<h2>Suggestion</h2><div class="p-sugline">${esc(sug.pattern)}</div>
      <label class="p-row">Show <select id="p-show"><option value="ideal">Ideal</option><option value="fault">Their pattern</option></select></label>
      <label class="p-row"><input type="checkbox" id="p-glow"> Glow at speed</label>
      <label class="p-row">Ideal pattern <select id="p-pattern">${names.map((n) => `<option${n === ideal().P.preset ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
    ui.pattern = ideal().P.preset;
    $('#p-show').addEventListener('change', (e) => api.setShow(e.target.value));
    $('#p-glow').addEventListener('change', (e) => { S.glowAtSpeed = e.target.checked; api.changed(); });
    $('#p-pattern').addEventListener('change', (e) => setPattern(e.target.value));

    const P = ideal().P;
    const gui = ui.gui = new GUI({ container: $('#p-gui'), title: 'The Ideal', width: 290 });
    const fl = gui.addFolder('Load & depth');
    fl.add(P, 'uLoad', 0, 0.6, 0.01).name('Load (× body weight)').onChange(touch);
    fl.add(P, 'uDepthMax', 0, 1, 0.01).name('Depth reached').onChange(touch);
    footFolder(gui, P, touch);
    hipKneeFolder(gui, P, touch);
    const rs = gui.addFolder('Restrictions');
    rs.add(ui, 'ankle').name('Ankle blocked').onChange((on) => { if (on) applyAnkle(); else removeAnkle(); refresh(); touch(); });
    rs.add(ui, 'limited').name('Limited depth').onChange((on) => { ideal().setStudio({ uDepthMax: on ? clientDepth() : STUDIO_DEPTH }); refresh(); touch(); });
    sync();
    render(true);
  }

  // The reads to show: the rep under the cursor's, else the set's summary (means).
  function clientReads(repIdx) {
    const rv = S.review, src = repIdx != null ? (rv.reads.per_rep[repIdx] || {}) : (rv.reads.summary || {});
    const val = (r) => (r ? { ...r, value: r.value ?? r.mean } : null);
    const out = {};
    for (const [id, r] of Object.entries(src)) out[id] = ('left' in r || 'right' in r) ? { left: val(r.left), right: val(r.right) } : val(r);
    return out;
  }

  function renderTable(repIdx, reads, idealReads, diffs) {
    const th = S.review.thresholds || {};
    const rows = [];
    const add = (id, side, r, g) => {
      if (!r || r.value == null) return;
      const unit = r.unit ? ` ${esc(r.unit)}` : '', tag = r.tag || 'measured';
      const d = g && diffs.find((x) => x.read === id && x.side === side);
      const over = d ? true : (!g && th[id] != null && Math.abs(r.value) > th[id]);
      rows.push(`<tr class="${over ? 'bad' : ''}"><td>${esc(label(id))}${side ? ` · ${side}` : ''}${tag !== 'measured' ? ` <span class="chip">${esc(tag)}</span>` : ''}</td>
        <td>${fmt(r.value)}${unit}</td><td>${g ? `${fmt(g.value)}${unit}` : '—'}</td><td>${g ? signed(r.value - g.value) : ''}</td></tr>`);
    };
    for (const [id, r] of Object.entries(reads)) {
      if ('left' in r || 'right' in r) for (const s of SIDES) add(id, s, r[s], idealReads && idealReads[id] && idealReads[id][s]);
      else add(id, undefined, r, idealReads && idealReads[id]);
    }
    $('#p-reads').innerHTML = `<h2>${repIdx != null ? `Rep ${S.review.reps[repIdx].index}` : 'Whole set (mean)'}</h2>
      <table class="p-table"><thead><tr><th>Read</th><th>Client</th><th>Ideal</th><th>Δ</th></tr></thead><tbody>${rows.join('') || '<tr><td colspan="4">No reads</td></tr>'}</tbody></table>`;
  }

  function renderWhy(US) {
    const L = US.loads;
    $('#p-why').innerHTML = `<h2>Why: the Ideal</h2>${upperReadoutRows(US).map(([l, v]) => row(l, v)).join('')}
      ${bar('Knee', L.knee)}${bar('Hips', L.hips)}${bar('Inner knee (pulled in)', L.innerKnee)}${bar('Outer knee', L.outerKnee)}${bar('Hip abductors', L.hipAbd)}${bar('Ankle', L.ankle)}${bar('Lower back', L.lowBack)}`;
  }

  // Re-render the readouts only when the rep under the cursor or the Ideal's settings changed. The client's reads are
  // bottom reads, so the Ideal is read at its own bottom (phase 1), whatever phase it is drawn at.
  function render(force) {
    if (!S.review) return;
    const repIdx = S.repIdx ?? null;
    const key = ideal() ? JSON.stringify([repIdx, (({ uPhase, ...rest }) => rest)(ideal().P)]) : String(repIdx);
    if (!force && ui.cache === key) return;
    ui.cache = key;
    const reads = clientReads(repIdx);
    let idealReads = null, diffs = [];
    if (ideal()) {
      const US = solveUpper({ ...ideal().P, uPhase: 1 });
      idealReads = idealReadsFrom(US);
      diffs = differences(S.review.thresholds || {}, reads, idealReads);
      renderWhy(US);
    } else $('#p-why').textContent = '';
    ui.diffs = diffs;
    renderTable(repIdx, reads, idealReads, diffs);
  }

  // Called each frame by the page; returns the segments the differences light.
  function update() {
    render(false);
    return ui.diffs.map((d) => d.segment);
  }
  return { rebuild, update, sync };
}
