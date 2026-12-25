// A table test's result screen: the coach's side (each number, its goal and band, the notes) and Show them, the client's
// side (their number beside the goal, one line, the video note). Built inside mount, so it imports under Node.
import { cardFor } from './cards.js';
import { TAGS } from './client-face-logic.js';
import { resultRows, clientLines, videoNote, sideNote, warningLines, resultSide } from './table-result-logic.js';

// `backHref` is the way back to the client's assessment, or null; `onSaveVideo` is null when there is no video.
export function mount(root, { review, pickedSide, backHref, onClose, onSaveVideo }) {
  const doc = root.ownerDocument;
  const el = (tag, props = {}, ...kids) => {
    const n = doc.createElement(tag);
    for (const [k, v] of Object.entries(props)) { if (k === 'text') n.textContent = v; else if (k in n) n[k] = v; else n.setAttribute(k, v); }
    n.append(...kids.filter(Boolean));
    return n;
  };
  const button = (text, onClick, props = {}) => { const b = el('button', { type: 'button', text, ...props }); b.addEventListener('click', onClick); return b; };
  const screen = (...kids) => { root.replaceChildren(...kids.filter(Boolean)); root.scrollTop = 0; };

  const lines = clientLines(review);

  function saveButton(status) {
    const b = button('Save video', async () => {
      b.disabled = true; status.textContent = '';
      try { await onSaveVideo(); } catch { status.textContent = 'Could not save the video. Try again.'; }
      b.disabled = false;
    });
    return b;
  }

  function coachSide() {
    const side = sideNote(review, pickedSide), notes = warningLines(review);
    const status = el('p', { className: 'note', role: 'status' });
    screen(
      el('div', { className: 'tr-head' }, button('Back', () => onClose(), { className: 'back' }),
        el('h2', { text: [cardFor(review.exercise).name, resultSide(review, pickedSide)].filter(Boolean).join(', ') })),
      review.side ? null : el('p', { className: 'note', text: 'Side not read from the clip.' }),   // the heading then has the picked side
      side ? el('p', { className: 'tr-side', text: side }) : null,
      ...resultRows(review).map(r => el('div', { className: 'tr-read' },
        el('h3', { text: r.label }),
        el('p', { className: 'tr-number', text: r.about }),
        el('p', { className: 'note', text: `Goal ${r.goal} degrees` }),
        r.bandWords ? el('p', { className: 'tr-band', text: r.bandWords }) : null)),
      notes.length ? el('div', { className: 'tr-notes' }, ...notes.map(text => el('p', { text }))) : null,
      el('div', { className: 'tr-actions' },
        lines.length ? button('Show them', clientSide, { className: 'primary' }) : null,   // no read: nothing to show
        backHref ? el('a', { className: 'button', href: backHref, text: 'Back to the assessment' }) : null,
        onSaveVideo ? saveButton(status) : null,
        button('Done', () => onClose())),
      status);
  }

  function clientSide() {
    const figure = (tag, text) => el('div', {}, el('span', { className: 'tr-tag', text: tag }), el('span', { className: 'tr-number', text }));
    screen(
      button('Coach', coachSide, { className: 'tr-coach', 'aria-label': 'Back to the coach view' }),
      ...lines.map(l => el('div', { className: 'tr-line' },
        el('h3', { text: l.clientLabel }),
        el('div', { className: 'tr-pair' }, figure(TAGS.you, l.number), figure(TAGS.goal, `${l.goal} degrees`)),
        el('p', { text: l.line }))),
      el('p', { className: 'note', text: videoNote(review) }));
  }

  coachSide();
  return { dispose() { root.replaceChildren(); } };
}
