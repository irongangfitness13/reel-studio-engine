// One filming session on the phone: the typed values, the clips' landmark files, the engine's review and where the
// session stands. Pure data and functions, no DOM, no storage. Every function returns a new object; the page keeps
// the session in IndexedDB (store.js) and, once analysed, in Firestore through the gate's api (sessionDoc, clipDocs).
// `videoOnDevice` is the phone's own note that the clip was saved to this phone; it never goes to the server.
import { ftInToM, lbToKg } from './units.js';
import { sessionPattern } from './breakdown-logic.js';
import { cardFor } from './cards.js';

const blank = v => v == null || String(v).trim() === '';
export const LOAD_KINDS = [['none', 'None'], ['loaded', 'Loaded'], ['assisted', 'Assisted']];

// What the coach typed about the load, kept as a note on the set. The review never receives it: every set is judged
// as a bodyweight set. Loaded needs a positive number of pounds; assisted and none carry no pounds.
export function loadNote(typed) {
  const kind = typed?.loadKind ?? 'none';
  if (kind !== 'loaded') return { kind, lb: null };
  const lb = blank(typed.loadLb) ? NaN : Number(typed.loadLb);
  if (!(lb > 0)) throw new Error('Enter the load in pounds.');
  return { kind, lb };
}

const newId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16)));

// A table test (cards.js kind 'table'): one clip of a lying test, read as angles. No height, weight, load or fit.
export const isTableSession = session => cardFor(session.exercise)?.kind === 'table';

function bodyNotes(typed) {
  return {
    heightM: ftInToM(Number(typed.ft) || 0, Number(typed.in) || 0), weightKg: lbToKg(Number(typed.lb) || 0),
    load: loadNote(typed),
  };
}
const noBodyNotes = () => ({ heightM: null, weightKg: null, load: { kind: 'none', lb: null } });

export function newSession({ clientUid, label, typed }) {
  const exercise = typed.exercise ?? 'squat';
  return {
    id: newId(), createdAt: Date.now(), clientUid: clientUid ?? null, label: label ?? '', exercise, typed,
    ...(isTableSession({ exercise }) ? noBodyNotes() : bodyNotes(typed)), loadKg: null,
    clips: [], fit: null, pattern: null, state: 'tracked', remoteId: null, engineVersion: null,
    error: null, errorKind: null, videoOnDevice: false, needsSync: false, patternConfirmed: false, filmed: null,
  };
}

// States: filmed (a clip kept on the phone, not tracked yet, and no other clip), tracked, pending (the review failed),
// reviewed (analysed), saved (analysed and on the account). Phone only fields, never in sessionDoc: `filmed`
// ({ clipId, view } of a kept clip waiting to be tracked), `needsSync` (an account write failed after the account had
// the session), `patternConfirmed` (the coach pressed Confirm), `videoOnDevice`.

// Mark a clip as filmed and kept: its video is in the store under filmedKey before tracking starts, so a failed,
// cancelled or interrupted track loses nothing. A session with clips keeps its state; the clip waits in `filmed`.
export function markFilmed(session, view) {
  const filmed = { clipId: 'c' + (session.clips.length + 1), view };
  return { ...session, filmed, state: session.clips.length ? session.state : 'filmed' };
}
// Where the filmed clip's Blob sits: the same key videoKey gives it once it is tracked.
export const filmedKey = session => (session.clips.length ? session.id + ':' + session.filmed.clipId : session.id);

export function addClip(session, { data, size }) {
  const n = session.clips.length + 1, view = session.typed.view;
  const clip = { clipId: 'c' + n, view, stem: view === 'auto' ? 'clip' + n : view, size, data, review: null };
  // A new clip is not analysed yet: the session goes back to tracked (a remote id, if it has one, stays).
  return { ...session, clips: [...session.clips, clip], state: 'tracked', error: null, errorKind: null, filmed: null };
}

// The views the next clip may be filmed from: any for the first, the one not yet used for the second (Front or Side
// when the first let the engine say), none after two. A table test is one clip.
export function nextViews(session) {
  if (!session.clips.length) return ['front', 'side', 'auto'];
  if (session.clips.length >= 2 || isTableSession(session)) return [];
  const v = session.clips[0].view;
  return v === 'front' ? ['side'] : v === 'side' ? ['front'] : ['front', 'side'];
}

// The clip a breakdown opens: the one asked for when it is analysed, else the last analysed one.
export function breakdownClip(session, clipId) {
  const done = session.clips.filter(c => c.review);
  return done.find(c => c.clipId === clipId) ?? done.at(-1) ?? null;
}

// The analysed clips by name, for the breakdown's Front and Side switch. The engine's own view word wins (a clip
// filmed with "let the engine say" is named by what the engine saw).
const VIEW_NAMES = { front: 'Front', side: 'Side' };
export function clipViews(session) {
  const done = session.clips.filter(c => c.review);
  const names = done.map(c => VIEW_NAMES[c.review.view] ?? VIEW_NAMES[c.view] ?? 'Clip');
  return done.map((c, i) => ({ clipId: c.clipId, name: names.indexOf(names[i]) === i && names.lastIndexOf(names[i]) === i ? names[i] : `Clip ${i + 1}` }));
}

// A table test's answer: the one clip's review and the side the engine read. The side is null when it could not
// tell, which is not the same as no movement: the review's warnings say why.
export function tableResult(session) {
  const review = isTableSession(session) ? session.clips[0]?.review : null;
  return review ? { review, side: review.side } : null;
}

const clipOf = (session, clipId) => session.clips.find(c => c.clipId === clipId);

// Where a clip's video Blob sits in store.js: the first clip under the session id, any other under id:clipId.
export const videoKey = (session, clipId) => (session.clips[0]?.clipId === clipId ? session.id : session.id + ':' + clipId);

export function reviewPayload(session, clipId) {
  const c = clipOf(session, clipId);
  return {
    data: c.data, size: c.size, exercise: session.exercise, view: c.view, heightM: session.heightM, weightKg: session.weightKg,
    loadKg: null, cleanReps: 3, stem: c.stem, sessionFit: session.fit,
  };
}

const WORDS = { network: 'No signal. Analyse when connected.', denied: 'Only a coach can analyse a set.' };

export function afterReview(session, clipId, result) {
  if ('error' in result) {
    return { ...session, state: 'pending', errorKind: result.kind, error: WORDS[result.kind] ?? result.error };
  }
  const { review, fit, engineVersion } = result;
  const reviewed = {
    ...session,
    clips: session.clips.map(c => (c.clipId === clipId ? { ...c, review } : c)),
    engineVersion, state: 'reviewed', error: null, errorKind: null,
  };
  // A table review reads angles only: it has no suggestion, so no pattern, and there is no body fit.
  if (review.kind === 'table') return { ...reviewed, pattern: null, fit: null };
  return { ...reviewed, fit, pattern: session.pattern ?? sessionPattern(review.suggestion.pattern, review.suggestion.studio_fault) };
}

// A failed api.review call as afterReview wants it. The server's codes: permission-denied (not the coach),
// invalid-argument (a clip too long or too big), failed-precondition (the engine's own footage message); anything
// else, including a call that never reached the server, is the network.
const KINDS = ['network', 'engine', 'denied', 'invalid'];
export function reviewFailure(e) {
  const code = String(e?.code ?? '').replace(/^functions\//, '');
  const kind = KINDS.includes(e?.kind) ? e.kind
    : code === 'permission-denied' || code === 'unauthenticated' ? 'denied'
    : code === 'invalid-argument' ? 'invalid'
    : code === 'failed-precondition' ? 'engine' : 'network';
  return { error: e?.message || '', kind };
}

export function analyseLabel(session) {
  if (session.state === 'saved' && !session.needsSync) return 'Saved to your account';
  if (session.state === 'reviewed' || session.state === 'saved') return 'Analysed';
  if (session.state === 'filmed') return 'Track again';
  if (session.state === 'pending') return session.errorKind === 'network' ? 'Analyse when connected' : 'Analyse again';
  return isTableSession(session) ? 'Read the test' : 'Analyse';
}

// The Firestore document of the spec (the server adds createdAt). videoSaved is the cloud's meaning and is always
// false; the phone's own videoOnDevice never goes in. A table test also carries the side the coach picked: the
// engine's own side can be null.
export function sessionDoc(session) {
  return {
    clientUid: session.clientUid, label: session.label, exercise: session.exercise, heightM: session.heightM,
    weightKg: session.weightKg, load: session.load ?? { kind: 'none', lb: null }, loadKg: session.loadKg, fit: session.fit, pattern: session.pattern,
    engineVersion: session.engineVersion, ...(isTableSession(session) ? { pickedSide: session.typed.side ?? null } : {}),
    clips: session.clips.map(c => ({ view: c.view, review: c.review, videoSaved: false })),
  };
}

export const clipDocs = session => session.clips.map(c => ({ clipId: c.clipId, view: c.view, stem: c.stem, size: c.size, data: c.data }));

export const rememberTyped = session => ({ key: 'igt-engineer-typed:' + (session.clientUid ?? 'none'), value: session.typed });
// The typed form's fields from what was remembered for a client: empty when nothing was, never another person's.
// A remembered load in pounds from before the load kinds (no loadKind) opens as Loaded, so the pounds field shows it.
export const typedFields = mine => ({ ft: mine?.ft ?? '', in: mine?.in ?? '', lb: mine?.lb ?? '', loadLb: mine?.loadLb ?? '',
  exercise: mine?.exercise ?? 'squat', loadKind: mine?.loadKind ?? (Number(mine?.loadLb) > 0 ? 'loaded' : 'none') });

const pad = n => String(n).padStart(2, '0');
// By date and view only. The file lands in the phone's Photos, so no label and no client's name travels with it.
export function videoFileName(session, clipId, mimeType) {
  const d = new Date(session.createdAt), c = clipOf(session, clipId);
  return `engineer-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${c.stem}.${mimeType === 'video/quicktime' ? 'mov' : 'mp4'}`;
}

export const markVideoSaved = session => ({ ...session, videoOnDevice: true });

// A session that was analysed but never reached the account (no signal right after the review), or one the account
// has whose later write failed (a second clip, a confirmed pattern: needsSync): with a server to talk to, it is sent
// again when opened, and the coach can send it with Save to account.
export const needsAccountSave = (session, api) => !!api && (session.state === 'reviewed' || session.state === 'saved')
  && (!session.remoteId ? session.state === 'reviewed' : !!session.needsSync);

// What Save to account writes: the whole session, as a new document, or over the one the account has.
export const accountWrite = session => (session.remoteId
  ? { update: true, id: session.remoteId, doc: sessionDoc(session), clips: clipDocs(session) }
  : { update: false, doc: sessionDoc(session), clips: clipDocs(session) });
// An account write failed: the account is behind only when it has the session at all.
export const syncFailed = session => (session.remoteId ? { ...session, needsSync: true } : session);
// An account write went through: the account has all of it.
export const synced = (session, remoteId) => ({ ...session, remoteId, state: 'saved', needsSync: false });

// Delete asks once; it says whether the account still has a copy.
export const deleteCopy = session => (session.remoteId ? 'Delete this set from this phone? The account copy stays.'
  : 'Delete this set from this phone? It is not in your account, so it will be gone.');

// What the coach reads when Save to account fails, by the failure's kind (see reviewFailure). Never the raw message.
export function saveFailureCopy(kind) {
  if (kind === 'network') return 'No signal. Try again when connected.';
  if (kind === 'denied') return 'Your sign in did not allow this. Sign in again.';
  return 'Could not save to the account. Try again later.';
}
