// The capture flow: two doors (film a set, pick a video), the typed values, tracking, Analyse and Save video to the
// device; the list of sets the phone holds is sets.js. Screens are built inside mount, and the browser (navigator,
// localStorage, document) is touched only inside functions, so this file imports under Node. The video never leaves the phone: the clip Blob goes
// to the phone's own store, the landmark file to the server through who.api, nothing else.
import { clipCheck, trackVideo, loadLandmarker, MEDIAPIPE_DIR } from './track.js';
import * as store from './store.js';
import { holdAwake } from './awake.js';
import { saveVideo, download } from './save.js';
import { cardFor, cardList, filmLines } from './cards.js';
import { LOAD_KINDS, loadNote, newSession, addClip, reviewPayload, afterReview, reviewFailure, analyseLabel, sessionDoc, clipDocs,
  rememberTyped, videoFileName, markVideoSaved, videoKey, needsAccountSave, saveFailureCopy, accountWrite, synced,
  syncFailed, markFilmed, filmedKey, nextViews, typedFields, isTableSession } from './session.js';
import { tableTyped } from './launch.js';

// Where the page serves the six MediaPipe files from (the Mac: tools/engineer/vendor/mediapipe/<version>/, git ignored).
const MEDIAPIPE = () => new URL(`./${MEDIAPIPE_DIR}/`, import.meta.url).href;
const VIEWS = [['front', 'Front'], ['side', 'Side'], ['auto', 'Auto']];
const SIDES = [['left', 'Left'], ['right', 'Right']];
const isTable = card => card.kind === 'table';
const MOVEMENTS = () => cardList().filter(c => !isTable(c));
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

// Send a session the account lacks, or is behind on (needsAccountSave), to the account: a new document, or the whole
// session written over the one the account has. Resolves { session } (saved and stored), or { kind } (the failure's
// kind, see reviewFailure) when it could not be saved: the session stays on the phone and the next open tries again.
export async function saveToAccount(api, session) {
  try {
    const w = accountWrite(session);
    let remoteId = session.remoteId;
    // A new document is written at the session's own id, so a retry after a timeout rewrites it, never a second one.
    if (w.update) await api.updateSession(w.id, w.doc, w.clips); else remoteId = await api.saveSession(session.id, w.doc, w.clips);
    const next = synced(session, remoteId);
    await store.putSession(next);
    return { session: next };
  } catch (e) { return { kind: reviewFailure(e).kind }; }
}

// `launch` (launch.js) opens the Film screen on a table test with its side and client already picked.
export function mount(root, { who, onBreakdown, onClose, toast = () => {}, launch = null }) {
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
  let resume = null;         // a filmed session being tracked again from Sets (its id is kept)
  let athletes = [];
  let exerciseId = null;     // the movement picked on the door screen or the form; the two selects agree
  let table = null;          // what is picked for a table test: { side, uid }
  let clientsArrived = null; // fills the client list on the screen when the account's clients arrive
  let abort = null, gone = false;
  const readTyped = uid => { try { return JSON.parse(doc.defaultView.localStorage.getItem(rememberTyped({ clientUid: uid }).key)); } catch { return null; } };
  const keepTyped = s => { try { const { key, value } = rememberTyped(s); doc.defaultView.localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: nothing to remember */ } };
  const nameOf = s => s.label || athletes.find(a => a.uid === s.clientUid)?.name || (s.clientUid ? 'Client' : 'No one yet');
  const dateOf = s => new Date(s.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const note = (text, props = {}) => el('p', { className: 'note', text, ...props });
  const chipRow = (label, choices, current, onPick) => {
    const row = el('div', { className: 'chips', role: 'group', 'aria-label': label });
    const draw = () => row.replaceChildren(...choices.map(([v, name]) => button(name, () => { onPick(v); draw(); }, { 'aria-pressed': String(v === current()) })));
    draw();
    return row;
  };
  const viewChips = (current, onPick, allowed = VIEWS.map(([v]) => v)) => chipRow('View', VIEWS.filter(([v]) => allowed.includes(v)), current, onPick);
  // The client list. A picked client who is not in it (the list has not arrived yet) still has a line, so the pick holds.
  const clientPicker = uid => {
    const picker = el('select', { 'aria-label': 'Client' });
    const fill = value => {
      picker.replaceChildren(new Option('No one yet', ''), ...athletes.map(a => new Option(a.name, a.uid)),
        ...(value && !athletes.some(a => a.uid === value) ? [new Option('Client', value)] : []));
      picker.value = value;
    };
    fill(uid);
    clientsArrived = () => fill(picker.value);
    return picker;
  };
  const presetTable = side => { exerciseId = launch?.test ?? null; table = { side, uid: launch?.client ?? '' }; };
  const header = (title, heading = el('h2', { text: title })) => el('div', { className: 'cap-head' }, heading, button('Close', () => onClose?.(), { className: 'cap-close' }));
  const screen = (...kids) => { if (!gone) root.replaceChildren(...kids.filter(Boolean)); };
  const disposeChosen = () => { if (chosen) { chosen.video.removeAttribute('src'); URL.revokeObjectURL(chosen.url); chosen = null; } };

  if (api) api.athletes().then(list => { athletes = list || []; clientsArrived?.(); }).catch(() => {});

  // ---------- Doors ----------
  const pickedCard = () => cardFor(session?.exercise ?? exerciseId ?? typedFields(readTyped(draft?.clientUid ?? null)).exercise) ?? cardFor('squat');
  const needsSide = card => isTable(card) && !table.side;
  function doors(message) {
    const adding = !!session;
    resume = null; disposeChosen();
    // The second clip is the view not yet used (nextViews); the first may be any.
    const allowed = adding ? nextViews(session) : VIEWS.map(([v]) => v);
    if (!allowed.includes(view)) view = allowed[0];
    const input = (capture) => {
      const i = el('input', { type: 'file', accept: 'video/*', className: 'vh' });
      if (capture) i.setAttribute('capture', 'environment');
      i.addEventListener('change', () => { const f = i.files?.[0]; i.value = ''; if (f) onFile(f); });
      return i;
    };
    const filming = el('div', { className: 'cap-film' });
    let card = pickedCard();
    const drawFilming = () => filming.replaceChildren(...filmLines(card, isTable(card) ? 'auto' : view).map(t => el('p', { text: t })));
    const pick = el('select', { id: 'exercise-door', 'aria-label': 'Movement' });
    for (const [label, cards] of [['Movements', MOVEMENTS()], ['Table tests', cardList().filter(isTable)]]) {
      pick.append(el('optgroup', { label }, ...cards.map(c => new Option(c.name, c.id))));
    }
    pick.value = card.id;
    pick.addEventListener('change', () => { exerciseId = pick.value; card = cardFor(pick.value); drawCard(); });
    const pickRow = adding ? null : el('label', { className: 'cap-field cap-pick' }, el('span', { text: 'Movement' }), pick);
    const chips = viewChips(() => view, v => { view = v; drawFilming(); }, allowed);
    // A table test has one view, so it asks for the side instead, and for the client here: it has no form after the clip.
    // The side comes first: the app files the read under it, and the engine cannot always tell.
    const sides = chipRow('Side', SIDES, () => table.side, v => { table.side = v; drawSide(); });
    const sideHint = note('Pick the side first.'), film = input(true), choose = input(false);
    const drawSide = () => { const wait = needsSide(card); sideHint.hidden = !wait; film.disabled = wait; choose.disabled = wait; };
    const picker = api ? clientPicker(table.uid) : null;
    picker?.addEventListener('change', () => { table.uid = picker.value; });
    const clientRow = picker ? el('label', { className: 'cap-field' }, el('span', { text: 'Client' }), picker) : null;
    const heading = el('h2'), filmName = el('span');
    const drawCard = () => {
      filmName.textContent = isTable(card) ? 'Film the test' : 'Film a set';
      heading.textContent = adding ? 'Add the other view' : filmName.textContent;
      chips.hidden = isTable(card); sides.hidden = !isTable(card);
      if (clientRow) clientRow.hidden = !isTable(card);
      drawFilming(); drawSide();
    };
    drawCard();
    screen(
      header(null, heading),
      pickRow,
      chips, sides, sideHint, clientRow,
      el('div', { className: 'cap-doors' },
        el('label', { className: 'door' }, filmName, film),
        el('label', { className: 'door' }, 'Pick a video', choose)),
      filming,
      message ? el('p', { className: 'cap-error', role: 'alert', text: message }) : null,
      adding ? button('Back', () => analyseStep()) : null);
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
      }, () => toast('Could not save the video. Try again.')).finally(() => { b.disabled = false; });
    }, { className: 'cap-save' });
    return b;
  }

  // Save to account: for an analysed session the account lacks or is behind on.
  function accountButton(get, set, after) {
    const b = button('Save to account', async () => {
      b.disabled = true;
      const { session: next, kind } = await saveToAccount(api, get());
      if (next) { set(next); if (session?.id === next.id) session = next; toast('Saved to your account'); after(); }
      else { toast(saveFailureCopy(kind)); b.disabled = false; }
    }, { className: 'cap-save' });
    return b;
  }

  // An analysed session the account lacks or is behind on is sent again whenever it is opened.
  async function retrySave(s) {
    if (!needsAccountSave(s, api)) return s;
    return (await saveToAccount(api, s)).session ?? s;
  }

  // Load a kept clip (a filmed session's, or a second view waiting in session.filmed) from the store into `chosen`.
  async function loadFilmed(s) {
    const key = filmedKey(s);
    if (chosen?.key === key) return;              // still loaded from the track that did not finish
    disposeChosen();
    let blob = null;
    try { blob = await store.getVideo(key); } catch { /* none */ }
    if (!blob) throw new Error(`The clip is no longer on this phone. Film the ${isTableSession(s) ? 'test' : 'set'} again.`);
    chosen = await probe(blob);
    chosen.key = key;
  }

  // A filmed session from Sets: the typed form, with the clip loaded, then tracking as for a new clip.
  async function resumeFilmed(s) {
    if (isTableSession(s)) return trackAgain(s);              // a table test has no typed form
    try { await loadFilmed(s); } catch (e) { return gone ? undefined : doors(e.message); }
    if (gone) return disposeChosen();
    resume = s; draft = s; view = s.filmed?.view ?? s.typed.view;
    exerciseId = s.typed?.exercise ?? s.exercise ?? 'squat';   // the kept clip's own movement wins over any earlier pick
    typedForm();
  }

  // Track again: straight back into tracking with the kept clip.
  async function trackAgain(s) {
    try { await loadFilmed(s); } catch (e) { return gone ? undefined : (s.clips.length ? analyseStep(e.message) : doors(e.message)); }
    if (gone) return disposeChosen();
    track({ ...s, typed: { ...s.typed, view: s.filmed?.view ?? s.typed.view } });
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
    if (!session && needsSide(pickedCard())) return;          // the doors are shut until a side is picked
    disposeChosen();
    try { chosen = await probe(file); } catch (e) { return back(e.message); }
    const bad = clipCheck(chosen.duration);
    if (bad) { disposeChosen(); return back(bad); }
    if (session) return track({ ...session, typed: { ...session.typed, view } });
    const card = pickedCard();
    if (isTable(card)) return track(newSession({ clientUid: table.uid || null, label: '', typed: tableTyped({ test: card.id, side: table.side }) }));
    return typedForm();
  }
  const back = message => (session ? analyseStep(message) : doors(message));

  // ---------- Before you analyse ----------
  function typedForm(message) {
    // A kept clip's own typed values; else this client's remembered ones (none: empty, never another person's).
    const v0 = typedFields(resume ? resume.typed : readTyped(draft?.clientUid ?? null));
    let uid = draft?.clientUid ?? '';
    const num = (label, value, props = {}) => el('input', { type: 'number', inputMode: 'decimal', value: String(value), 'aria-label': label, placeholder: label, min: '0', ...props });
    let loadKind = v0.loadKind;
    const ft = num('Feet', v0.ft), inch = num('Inches', v0.in), lb = num('Weight in pounds', v0.lb), load = num('Load in pounds', v0.loadLb);
    const exercise = el('select', { id: 'exercise', 'aria-label': 'Movement' });
    for (const c of MOVEMENTS()) exercise.add(new Option(c.name, c.id));
    exercise.value = (cardFor(exerciseId) ?? cardFor(v0.exercise) ?? cardFor('squat')).id;
    exercise.addEventListener('change', () => { exerciseId = exercise.value; });
    const loadChips = el('div', { className: 'chips cap-load', role: 'group', 'aria-label': 'Load' });
    const loadRow = el('label', { className: 'cap-field' }, el('span', { text: 'Load in pounds' }), load);
    const drawLoad = () => {
      loadChips.replaceChildren(...LOAD_KINDS.map(([k, name]) => button(name, () => { loadKind = k; drawLoad(); }, { 'aria-pressed': String(k === loadKind) })));
      loadRow.hidden = loadKind !== 'loaded';
    };
    drawLoad();
    const label = el('input', { type: 'text', 'aria-label': 'Label, for you only', placeholder: 'Label, for you only', maxLength: 60, value: draft?.label ?? '' });
    const labelRow = el('label', { className: 'cap-field' }, el('span', { text: 'Label, for you only' }), label);
    const picker = clientPicker(uid);
    const showLabel = () => { labelRow.hidden = picker.value !== ''; };
    picker.addEventListener('change', () => {
      uid = picker.value; showLabel();
      const mine = readTyped(uid || null), f = typedFields(mine);
      ft.value = f.ft; inch.value = f.in; lb.value = f.lb; load.value = f.loadLb;   // nothing remembered: cleared
      if (mine?.exercise) { exercise.value = cardFor(f.exercise)?.id ?? 'squat'; exerciseId = exercise.value; }
      loadKind = f.loadKind; drawLoad();
      if (mine?.view) { view = mine.view; chips.replaceWith(chips = makeChips()); }
    });
    const makeChips = () => viewChips(() => view, v => { view = v; });
    let chips = makeChips();
    const field = (title, ...inputs) => el('div', { className: 'cap-field' }, el('span', { text: title }), el('div', { className: 'cap-pair' }, ...inputs));
    const err = el('p', { className: 'cap-error', role: 'alert', text: message || '' });
    const go = () => {
      const typed = { ft: Number(ft.value), in: Number(inch.value || 0), lb: Number(lb.value), loadKind, loadLb: load.value.trim() === '' ? '' : Number(load.value), view, exercise: exercise.value };
      if (!(typed.ft > 0) || !(typed.in >= 0 && typed.in < 12) || !(typed.lb > 0)) {
        err.textContent = 'Enter the height in feet and inches and the weight in pounds.'; return;
      }
      try { loadNote(typed); } catch (e) { err.textContent = e.message; return; }
      err.textContent = '';
      const fresh = newSession({ clientUid: uid || null, label: uid ? '' : label.value.trim(), typed });
      draft = resume ? { ...fresh, id: resume.id, createdAt: resume.createdAt } : fresh;   // a kept clip keeps its session
      keepTyped(draft);
      track(draft);
    };
    screen(
      header('Before you analyse'),
      el('label', { className: 'cap-field cap-pick' }, el('span', { text: 'Movement' }), exercise),
      field('Height', ft, inch), field('Weight', lb),
      el('div', { className: 'cap-field' }, el('span', { text: 'Load' }), loadChips), loadRow,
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
    screen(header('Tracking'), note(`Tracking the body, about a minute for a 60 second ${isTableSession(base) ? 'clip' : 'set'}`), bar, pct,
      button('Cancel', () => abort?.abort()));
    const onProgress = p => { const v = Math.round(p * 100); fill.style.width = v + '%'; bar.setAttribute('aria-valuenow', String(v)); pct.textContent = v + '%'; };
    // The clip is kept before tracking starts (a filmed session, or a second view waiting in session.filmed): a set
    // filmed with the camera is in no other place, so a failed, cancelled or interrupted track must not lose it.
    const kept = markFilmed(base, base.typed.view);
    chosen.key = filmedKey(kept);
    try { await store.putVideo(chosen.key, chosen.blob); } catch { toast('Could not keep the clip on this phone.'); }
    await store.putSession(kept).catch(() => {});
    // The screen stays on while tracking, and a page that comes back from the background asks again for the frame it
    // was waiting on rather than letting the seek time out.
    const wake = holdAwake(doc), seekHooks = {};
    const onVisible = () => { if (doc.visibilityState === 'visible') { seekHooks.reseek?.(); wake.again(); } };
    doc.addEventListener('visibilitychange', onVisible);
    let lm;
    try {
      try { lm = await getLandmarker(); } catch {
        return trackFailed(kept, api ? 'The pose model could not load. Open the app once with a signal so it can keep the model.'
          : 'The pose model is not installed. Run node tools/engineer/vendor-mediapipe.mjs.');
      }
      const { data, size } = await trackVideo(chosen.video, lm, { onProgress, signal: abort.signal, seekHooks });
      const next = addClip(kept, { data, size });
      await store.putSession(next);
      session = next; draft = null; resume = null; disposeChosen();
      if (!gone) analyseStep();
    } catch (e) {
      trackFailed(kept, e?.name === 'AbortError' ? 'Tracking stopped.' : e?.message || 'Tracking stopped.');
    } finally {
      doc.removeEventListener('visibilitychange', onVisible);
      wake.release();
      try { lm?.close?.(); } catch { /* already gone */ }
    }
  }

  // Tracking did not finish: the kept clip stays, with Track again. A second view goes back to its Analyse step,
  // which offers Track again for the clip waiting in session.filmed. The loaded clip stays loaded for the retry.
  function trackFailed(s, message) {
    draft = null; resume = null;
    if (gone) return disposeChosen();
    if (s.clips.length) { session = s; return analyseStep(message); }
    screen(header('Tracking'),
      el('p', { className: 'cap-error', role: 'alert', text: message }),
      note('The clip is kept on this phone, under Sets.'),
      button('Track again', () => trackAgain(s), { className: 'primary' }),
      button('Back', () => doors()));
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
    const viewName = v => VIEWS.find(x => x[0] === v)[1];
    // A table test's clip is named by its test and the side picked: its view would read as a side of the body.
    const clipName = c => (isTableSession(s) ? [cardFor(s.exercise).name, s.typed.side].filter(Boolean).join(', ')
      : c.view === 'auto' ? c.stem : viewName(c.view));
    screen(
      header('Analyse'),
      el('p', { text: `${nameOf(s)}, ${dateOf(s)}` }),
      el('ul', { className: 'cap-clips' }, ...s.clips.map(c => el('li', { text: `${clipName(c)}: ${c.review ? 'analysed' : 'tracked'}` })),
        s.filmed ? el('li', { text: `${viewName(s.filmed.view)}: kept on this phone, not tracked yet` }) : null),
      run,
      out,
      s.filmed ? button('Track again', () => trackAgain(session)) : null,
      api ? null : button('Download landmarks', () => download(new Blob([JSON.stringify(pending.data)], { type: 'application/json' }), `${pending.stem}.pose.json`)),
      done ? button(isTableSession(s) ? 'Show the result' : 'Show breakdown', () => onBreakdown(session)) : null,
      done && nextViews(s).length ? button('Add the other view', () => doors()) : null,
      needsAccountSave(s, api) ? accountButton(() => session, next => { session = next; }, () => analyseStep()) : null,
      saves,
      button('Done', () => { session = null; exerciseId = null; presetTable(null); doors(); }));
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
      if (session.remoteId && !session.needsSync) {
        await api.updateSession(session.remoteId, { fit: session.fit, engineVersion: session.engineVersion, clips: sessionDoc(session).clips },
          clipDocs(session).filter(c => c.clipId === clip.clipId));
        session = synced(session, session.remoteId);
      } else {
        const { session: saved, kind } = await saveToAccount(api, session);   // new, or the whole session over a behind copy
        if (!saved) throw new Error(kind);
        session = saved;
      }
    } catch {
      session = syncFailed(session);       // with an account copy: needsSync, so the next open sends the whole session
      toast('Kept on this phone. It could not be saved to your account yet.');
    }
    await store.putSession(session).catch(() => {});
    if (!gone) onBreakdown(session, clip.clipId);   // the screen was closed meanwhile: the session is stored, nothing pops up
  }

  presetTable(launch?.side ?? null);
  doors();
  return {
    // Show a session's Analyse step (the breakdown's Done comes back here, where the other view can be added). A set
    // filmed and never tracked (from Sets) goes to the typed form with its clip loaded.
    open(s) {
      if (s.state === 'filmed') return resumeFilmed(s);
      session = s; analyseStep();
      retrySave(s).then(next => { if (next !== s && !gone && session?.id === next.id) { session = next; analyseStep(); } });
    },
    dispose() { gone = true; abort?.abort(); disposeChosen(); root.replaceChildren(); },
  };
}
