// Sets: every set the phone holds, newest first (the account's copy is named on the row). A tap opens the set (its
// breakdown, or the Film screen for one never reviewed); each row carries Save to account, Save video per clip and
// Delete. Built inside mount, so it imports under Node.
import * as store from './store.js';
import { saveSessionVideo, saveToAccount } from './capture.js';
import { needsAccountSave, saveFailureCopy, videoKey, deleteCopy } from './session.js';
import { rowText } from './home-logic.js';

export function mount(root, { api = null, onOpen, toast = () => {} }) {
  const doc = root.ownerDocument;
  const el = (tag, props = {}, ...kids) => {
    const n = doc.createElement(tag);
    for (const [k, v] of Object.entries(props)) { if (k === 'text') n.textContent = v; else if (k in n) n[k] = v; else n.setAttribute(k, v); }
    n.append(...kids.filter(Boolean));
    return n;
  };
  const button = (text, onClick, props = {}) => { const b = el('button', { type: 'button', text, ...props }); b.addEventListener('click', onClick); return b; };
  const list = el('div', { className: 'set-list' });
  root.replaceChildren(list);
  let gone = false, drawn = 0;
  let athletes = [];         // the account's clients, read again on each refresh; none without an account
  const nameOf = uid => athletes.find(a => a.uid === uid)?.name;

  async function refresh() {
    const mine = ++drawn;
    let all = [];
    const names = api ? api.athletes().then(list => { athletes = list || []; }, () => {}) : null;
    try { all = await store.allSessions(); } catch { /* no store: no list */ }
    await names;
    if (gone || mine !== drawn) return;
    if (!all.length) { list.replaceChildren(el('p', { className: 'note', text: 'No sets yet. Film one from the home screen.' })); return; }
    list.replaceChildren(...all.map(row));
  }

  function row(s) {
    const t = rowText(s, Date.now(), nameOf);
    let cur = s;
    const open = button('', () => onOpen(cur), { className: 'set-row' });
    open.append(el('b', { text: t.name }), el('span', { text: [t.when, t.movement].filter(Boolean).join(', ') }),
      el('span', { text: t.pattern }),
      el('span', { className: 'note', text: s.videoOnDevice ? `${t.saved}, video saved` : t.saved }));
    const item = el('div', { className: 'set-item' }, open);
    const del = button('Delete', () => askDelete(item, del, () => cur), { className: 'set-save set-delete' });
    if (needsAccountSave(s, api)) item.append(accountButton(() => cur, next => { cur = next; }));
    item.append(del);
    (s.clips ?? []).forEach(c => saveButton(() => cur, next => { cur = next; }, c, s.clips.length === 1).then(b => { if (b && !gone) item.insertBefore(b, del); }));
    return item;
  }

  // Delete asks once, in the row (the page's own markup, not the browser's dialog), then takes the session and its videos off
  // this phone. The account's copy, if any, is not touched.
  function askDelete(item, del, get) {
    del.hidden = true;
    const ask = el('div', { className: 'set-ask', role: 'alertdialog', 'aria-label': 'Delete this set' });
    const keep = button('Keep', () => { ask.remove(); del.hidden = false; del.focus?.(); });
    const yes = button('Delete', async () => {
      yes.disabled = true; keep.disabled = true;
      try { await store.deleteSession(get().id); } catch { toast('Could not delete it. Try again.'); ask.remove(); del.hidden = false; return; }
      toast('Deleted from this phone');
      refresh();
    }, { className: 'set-danger' });
    ask.append(el('p', { text: deleteCopy(get()) }), el('div', { className: 'set-pair' }, yes, keep));
    item.append(ask);
    keep.focus?.();
  }

  // The Save video button for one clip, or null when its video is no longer in the store. The Blob is loaded now, so the
  // tap hands it to the share sheet with no wait in between.
  async function saveButton(get, set, clip, only) {
    let blob = null;
    try { blob = await store.getVideo(videoKey(get(), clip.clipId)); } catch { /* none */ }
    if (!blob) return null;
    const b = button(only ? 'Save video' : `Save ${clip.stem} video`, () => {
      b.disabled = true;
      saveSessionVideo(get(), clip.clipId, blob).then(next => {
        if (next) { set(next); toast('Saved to this phone'); }
      }, () => toast('Could not save the video. Try again.')).finally(() => { b.disabled = false; });
    }, { className: 'set-save' });
    return b;
  }

  // Save to account: for an analysed session the account lacks or is behind on.
  function accountButton(get, set) {
    const b = button('Save to account', async () => {
      b.disabled = true;
      const { session: next, kind } = await saveToAccount(api, get());
      if (next) { set(next); toast('Saved to your account'); refresh(); }
      else { toast(saveFailureCopy(kind)); b.disabled = false; }
    }, { className: 'set-save' });
    return b;
  }

  refresh();
  return { refresh, dispose() { gone = true; root.replaceChildren(); } };
}
