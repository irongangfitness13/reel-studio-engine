// The capture flow: two doors (film a set, pick a video), the typed values, tracking, Analyse, the earlier sessions and
// Save video to the device. Screens are built inside mount, and the browser (navigator, localStorage, document) is
// touched only inside functions, so this file imports under Node. The video never leaves the phone: the clip Blob goes
// to the phone's own store, the landmark file to the server through who.api, nothing else.
import { clipCheck, trackVideo, loadLandmarker } from './track.js';
import * as store from './store.js';
import { saveVideo, download } from './save.js';
import { FILM, newSession, addClip, reviewPayload, afterReview, reviewFailure, analyseLabel, sessionDoc, clipDocs,
  rememberTyped, videoFileName, markVideoSaved, videoKey, needsAccountSave, saveFailureCopy } from './session.js';

// Where the page serves the six MediaPipe files from (the Mac: tools/engineer/vendor/mediapipe/, git ignored).
const MEDIAPIPE = () => new URL('./vendor/mediapipe/', import.meta.url).href;
const VIEWS = [['front', 'Front'], ['side', 'Side'], ['auto', 'Auto']];
// A landmarker per clip, not one for the page: in video mode MediaPipe wants timestamps that only go up, and each clip
// starts again at zero.
const getLandmarker = () => loadLandmarker(MEDIAPIPE());

// Save a session's clip to the device. The Blob is held by the caller, so this reaches navigator.share in the same
// tick as the tap (Safari refuses a share that follows awaited work). Resolves the session with videoOnDevice set (and
// stored), or null when the coach cancelled the share sheet. Any other failure throws with its own message.
export function saveSessionVideo(session, clipId, blob) {
  const shared = saveVideo(blob, videoFileName(session, clipId, blob.type));
  return shared.then(async () => {
    const next = markVideoSaved(session);
    await store.putSession(next);
    return next;
  }, e => { if (e?.name === 'AbortError') return null; throw e; });
}

// Send a reviewed session that has no account copy yet to the account. Resolves { session } (saved and stored), or
// { kind } (the failure's kind, see reviewFailure) when it could not be saved: the session stays on the phone and the
// next open tries again.
export async function saveToAccount(api, session) {
  try {
    const remoteId = await api.saveSession(sessionDoc(session), clipDocs(session));
    const next = { ...session, remoteId, state: 'saved' };
    await store.putSession(next);
    return { session: next };
  } catch (e) { return { kind: reviewFailure(e).kind }; }
}

export function mount(root, { who, onBreakdown, onClose, toast = () => {} }) {
  const doc = root.ownerDocument;
  const api = who?.api ?? null;
  const el = (tag, props = {}, ...kids) => {
    const n = doc.createElement(tag);
    for (const [k, v] of Object.entries(props)) { if (k === 'text') n.textContent = v; else if (k in n) n[k] = v; else n.setAttribute(k, v); }
    n.append(...kids.filter(Boolean));
    return n;
  };
  const button = (text, onClick, props = {}) => { const b = el('button', { type: 'button', text, ...props }); b.addEventListener('click', onClick); return b; };

  let view = 'front';        // the view the next clip is filmed from
  let session = null;        // the session being worked on (has at least one clip)
  let draft = null;          // a session with the typed values and no clip yet
  let chosen = null;         // the picked video: { blob, video, url, duration }
  let athletes = [];
  let abort = null, gone = false;
  const readTyped = uid => { try { return JSON.parse(doc.defaultView.localStorage.getItem(rememberTyped({ clientUid: uid }).key)); } catch { return null; } };
  const keepTyped = s => { try { const { key, value } = rememberTyped(s); doc.defaultView.localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: nothing to remember */ } };
  const nameOf = s => s.label || athletes.find(a => a.uid === s.clientUid)?.name || (s.clientUid ? 'Client' : 'No one yet');
  const dateOf = s => new Date(s.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const note = (text, props = {}) => el('p', { className: 'note', text, ...props });
  const viewChips = (current, onPick) => {
    const row = el('div', { className: 'chips', role: 'group', 'aria-label': 'View' });
    const draw = () => row.replaceChildren(...VIEWS.map(([v, name]) => button(name, () => { onPick(v); draw(); }, { 'aria-pressed': String(v === current()) })));
    draw();
    return row;
  };
  const header = title => el('div', { className: 'cap-head' }, el('h2', { text: title }), button('Close', () => onClose?.(), { className: 'cap-close' }));
  const screen = (...kids) => { if (!gone) root.replaceChildren(...kids.filter(Boolean)); };
  const disposeChosen = () => { if (chosen) { chosen.video.removeAttribute('src'); URL.revokeObjectURL(chosen.url); chosen = null; } };

  if (api) api.athletes().then(list => { athletes = list || []; }).catch(() => {});

  // ---------- Doors ----------
  function doors(message) {
    const adding = !!session;
    if (adding) view = session.clips.some(c => c.view === 'front') ? 'side' : 'front';
    const input = (capture) => {
      const i = el('input', { type: 'file', accept: 'video/*', className: 'vh' });
      if (capture) i.setAttribute('capture', 'environment');
      i.addEventListener('change', () => { const f = i.files?.[0]; i.value = ''; if (f) onFile(f); });
      return i;
    };
    const filming = el('div', { className: 'cap-film' });
    const drawFilming = () => filming.replaceChildren(...(view === 'auto' ? [FILM.front, FILM.side] : [FILM[view]]).map(t => el('p', { text: t })));
    drawFilming();
    const chips = viewChips(() => view, v => { view = v; drawFilming(); });
    const list = el('div', { className: 'cap-list' });
    screen(
      header(adding ? 'Add the other view' : 'Film a set'),
      chips,
      el('div', { className: 'cap-doors' },
        el('label', { className: 'door' }, 'Film a set', input(true)),
        el('label', { className: 'door' }, 'Pick a video', input(false))),
      filming,
      message ? el('p', { className: 'cap-error', role: 'alert', text: message }) : null,
      adding ? button('Back', () => analyseStep()) : el('h3', { text: 'Earlier sessions' }),
      adding ? null : list);
    if (!adding) earlier(list);
  }

  async function earlier(list) {
    let all = [];
    try { all = await store.allSessions(); } catch { /* no store: no list */ }
    if (gone) return;
    if (!all.length) { list.replaceChildren(note('Nothing yet.')); return; }
    list.replaceChildren(...all.map(s => {
      const open = button('', () => openSession(s), { className: 'cap-row' });
      open.append(el('b', { text: nameOf(s) }), el('span', { text: dateOf(s) }),
        ...(s.videoOnDevice ? [el('span', { className: 'note', text: 'Video saved' })] : []), el('span', { className: 'note', text: analyseLabel(s) }));
      const row = el('div', { className: 'cap-item' }, open);
      let cur = s;
      s.clips.forEach(c => saveButton(() => cur, next => { cur = next; }, c, s.clips.length === 1).then(b => { if (b && !gone) row.append(b); }));
      if (needsAccountSave(s, api)) row.append(accountButton(() => cur, next => { cur = next; }, () => earlier(list)));
      return row;
    }));
  }

  // The Save video button for one clip, or null when its video is no longer in the store. The Blob is loaded now, so the
  // tap hands it to the share sheet with no wait in between. `get` gives the session as it stands, `set` takes the new one.
  async function saveButton(get, set, clip, only) {
    let blob = null;
    try { blob = await store.getVideo(videoKey(get(), clip.clipId)); } catch { /* none */ }
    if (!blob) return null;
    const b = button(only ? 'Save video' : `Save ${clip.stem} video`, () => {
      b.disabled = true;
      saveSessionVideo(get(), clip.clipId, blob).then(next => {
        if (next) { set(next); if (session?.id === next.id) session = next; toast('Saved to this phone'); }
      }, e => toast(`Could not save the video. ${e.message}`.trim())).finally(() => { b.disabled = false; });
    }, { className: 'cap-save' });
    return b;
  }

  // Save to account: for a reviewed session that never reached the account.
  function accountButton(get, set, after) {
    const b = button('Save to account', async () => {
      b.disabled = true;
      const { session: next, kind } = await saveToAccount(api, get());
      if (next) { set(next); if (session?.id === next.id) session = next; toast('Saved to your account'); after(); }
      else { toast(saveFailureCopy(kind)); b.disabled = false; }
    }, { className: 'cap-save' });
    return b;
  }

  // A reviewed session with no account copy is sent again whenever it is opened.
  async function retrySave(s) {
    if (!needsAccountSave(s, api)) return s;
    return (await saveToAccount(api, s)).session ?? s;
  }

  async function openSession(s) {
    s = await retrySave(s);
    if (gone) return;
    session = s;
    if (s.state === 'reviewed' || s.state === 'saved') onBreakdown(s); else analyseStep();
  }

  // ---------- the picked video ----------
  function probe(file) {
    return new Promise((resolve, reject) => {
      const video = doc.createElement('video'), url = URL.createObjectURL(file);
      video.muted = true; video.playsInline = true; video.preload = 'auto';
      const fail = () => { URL.revokeObjectURL(url); reject(new Error('This phone cannot read that video.')); };
      const timer = setTimeout(fail, 15000);
      video.addEventListener('loadedmetadata', () => { clearTimeout(timer); resolve({ blob: file, video, url, duration: video.duration }); });
      video.addEventListener('error', () => { clearTimeout(timer); fail(); });
      video.src = url;
    });
  }

  async function onFile(file) {
    disposeChosen();
    try { chosen = await probe(file); } catch (e) { return back(e.message); }
    const bad = clipCheck(chosen.duration);
    if (bad) { disposeChosen(); return back(bad); }
    if (session) return track({ ...session, typed: { ...session.typed, view } });
    return typedForm();
  }
  const back = message => (session ? analyseStep(message) : doors(message));

  // ---------- Before you analyse ----------
  function typedForm(message) {
    const first = readTyped(draft?.clientUid ?? null) ?? readTyped(null) ?? {};
    const v0 = { ft: first.ft ?? '', in: first.in ?? '', lb: first.lb ?? '', loadLb: first.loadLb ?? '' };
    let uid = draft?.clientUid ?? '';
    const num = (label, value, props = {}) => el('input', { type: 'number', inputMode: 'decimal', value: String(value), 'aria-label': label, placeholder: label, min: '0', ...props });
    const ft = num('Feet', v0.ft), inch = num('Inches', v0.in), lb = num('Weight in pounds', v0.lb), load = num('Load in pounds', v0.loadLb);
    const label = el('input', { type: 'text', 'aria-label': 'Label, for you only', placeholder: 'Label, for you only', maxLength: 60, value: draft?.label ?? '' });
    const labelRow = el('label', { className: 'cap-field' }, el('span', { text: 'Label, for you only' }), label);
    const picker = el('select', { 'aria-label': 'Client' });
    picker.add(new Option('No one yet', ''));
    for (const a of athletes) picker.add(new Option(a.name, a.uid));
    picker.value = uid;
    const showLabel = () => { labelRow.hidden = picker.value !== ''; };
    picker.addEventListener('change', () => {
      uid = picker.value; showLabel();
      const mine = readTyped(uid || null);
      if (mine) { ft.value = mine.ft ?? ''; inch.value = mine.in ?? ''; lb.value = mine.lb ?? ''; load.value = mine.loadLb ?? ''; if (mine.view) { view = mine.view; chips.replaceWith(chips = makeChips()); } }
    });
    const makeChips = () => viewChips(() => view, v => { view = v; });
    let chips = makeChips();
    const field = (title, ...inputs) => el('div', { className: 'cap-field' }, el('span', { text: title }), el('div', { className: 'cap-pair' }, ...inputs));
    const err = el('p', { className: 'cap-error', role: 'alert', text: message || '' });
    const go = () => {
      const typed = { ft: Number(ft.value), in: Number(inch.value || 0), lb: Number(lb.value), loadLb: load.value.trim() === '' ? '' : Number(load.value), view };
      if (!(typed.ft > 0) || !(typed.in >= 0 && typed.in < 12) || !(typed.lb > 0) || (typed.loadLb !== '' && !(typed.loadLb >= 0))) {
        err.textContent = 'Enter the height in feet and inches and the weight in pounds.'; return;
      }
      draft = newSession({ clientUid: uid || null, label: uid ? '' : label.value.trim(), typed });
      keepTyped(draft);
      track(draft);
    };
    screen(
      header('Before you analyse'),
      field('Height', ft, inch), field('Weight', lb), field('Load, if any', load),
      el('div', { className: 'cap-field' }, el('span', { text: 'View' }), chips),
      el('div', { className: 'cap-field' }, el('span', { text: 'Client' }), picker), labelRow,
      err,
      button('Track the set', go, { className: 'primary' }),
      button('Back', () => { disposeChosen(); doors(); }));
    showLabel();
  }

  // ---------- Tracking ----------
  async function track(base) {
    const fill = el('i'), pct = el('p', { className: 'note', role: 'status', text: '0%' });
    const bar = el('div', { className: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }, fill);
    abort = new AbortController();
    screen(header('Tracking'), note('Tracking the body, about a minute for a 60 second set'), bar, pct,
      button('Cancel', () => abort?.abort()));
    const onProgress = p => { const v = Math.round(p * 100); fill.style.width = v + '%'; bar.setAttribute('aria-valuenow', String(v)); pct.textContent = v + '%'; };
    let lm;
    try { lm = await getLandmarker(); } catch {
      disposeChosen(); draft = null;
      return back(api ? 'The pose model could not load. Open the app once with a signal so it can keep the model.'
        : 'The pose model is not installed. Run node tools/engineer/vendor-mediapipe.mjs.');
    }
    try {
      const { data, size } = await trackVideo(chosen.video, lm, { onProgress, signal: abort.signal });
      const next = addClip(base, { data, size });
      const clip = next.clips[next.clips.length - 1];
      try { await store.putVideo(videoKey(next, clip.clipId), chosen.blob); } catch { toast('Could not keep the clip on this phone.'); }
      await store.putSession(next);
      session = next; draft = null; disposeChosen();
      analyseStep();
    } catch (e) {
      disposeChosen(); draft = null;
      if (e?.name === 'AbortError') return back();
      back(e?.message || 'Tracking stopped.');
    } finally { try { lm.close?.(); } catch { /* already gone */ } }
  }

  // ---------- Analyse ----------
  function analyseStep(message) {
    const s = session;
    const done = s.state === 'reviewed' || s.state === 'saved';
    const out = el('p', { className: 'cap-error', role: 'alert', text: message || s.error || '' });
    const run = button(api ? analyseLabel(s) : 'Not on this device', () => analyse(run, out), { className: 'primary', disabled: !api || done });
    const pending = s.clips.filter(c => !c.review).at(-1) ?? s.clips.at(-1);
    const saves = el('div', { className: 'cap-saves' });
    s.clips.forEach(c => saveButton(() => session, next => { session = next; }, c, s.clips.length === 1).then(b => { if (b && !gone) saves.append(b); }));
    screen(
      header('Analyse'),
      el('p', { text: `${nameOf(s)}, ${dateOf(s)}` }),
      el('ul', { className: 'cap-clips' }, ...s.clips.map(c => el('li', { text: `${c.view === 'auto' ? c.stem : VIEWS.find(v => v[0] === c.view)[1]}: ${c.review ? 'analysed' : 'tracked'}` }))),
      run,
      out,
      api ? null : button('Download landmarks', () => download(new Blob([JSON.stringify(pending.data)], { type: 'application/json' }), `${pending.stem}.pose.json`)),
      done ? button('Show breakdown', () => onBreakdown(session)) : null,
      done ? button('Add the other view', () => doors()) : null,
      needsAccountSave(s, api) ? accountButton(() => session, next => { session = next; }, () => analyseStep()) : null,
      saves,
      button('Done', () => { session = null; doors(); }));
  }

  async function analyse(run, out) {
    const clip = session.clips.filter(c => !c.review).at(-1);
    if (!clip) return;
    run.disabled = true; out.textContent = 'Analysing, this takes a few seconds.'; out.className = 'note';
    let result;
    try { result = await api.review(reviewPayload(session, clip.clipId)); } catch (e) { result = reviewFailure(e); }
    session = afterReview(session, clip.clipId, result);
    await store.putSession(session).catch(() => {});
    if (session.state !== 'reviewed') return gone ? undefined : analyseStep();
    try {
      if (session.remoteId) {
        await api.updateSession(session.remoteId, { fit: session.fit, engineVersion: session.engineVersion, clips: sessionDoc(session).clips },
          clipDocs(session).filter(c => c.clipId === clip.clipId));
      } else session = { ...session, remoteId: await api.saveSession(sessionDoc(session), clipDocs(session)) };
      session = { ...session, state: 'saved' };
    } catch { toast('Kept on this phone. It could not be saved to your account yet.'); }
    await store.putSession(session).catch(() => {});
    if (!gone) onBreakdown(session);       // the screen was closed meanwhile: the session is stored, nothing pops up
  }

  doors();
  return {
    // Show a session's Analyse step (the breakdown's Done comes back here, where the other view can be added).
    open(s) { session = s; analyseStep(); retrySave(s).then(next => { if (next !== s && !gone && session?.id === next.id) { session = next; analyseStep(); } }); },
    dispose() { gone = true; abort?.abort(); disposeChosen(); root.replaceChildren(); },
  };
}
