// The home: three doors (Film a set, Sets, Studio) and the signed in coach. Built inside mount, so it imports under Node.
export function mount(root, { who, onFilm, onSets, onStudio }) {
  const doc = root.ownerDocument;
  const el = (tag, props = {}, ...kids) => {
    const n = doc.createElement(tag);
    for (const [k, v] of Object.entries(props)) { if (k === 'text') n.textContent = v; else if (k in n) n[k] = v; else n.setAttribute(k, v); }
    n.append(...kids.filter(Boolean));
    return n;
  };
  // A door is one button, the whole row: its name and one line under it.
  const door = (id, name, line, onClick) => {
    const b = el('button', { type: 'button', id, className: 'door' },
      el('span', { className: 'door-name', text: name }), el('span', { className: 'door-line', text: line }));
    b.addEventListener('click', () => onClick?.());
    return b;
  };
  let coach = null;
  if (who?.email || typeof who?.signOut === 'function') {
    coach = el('div', { className: 'home-who' }, who?.email ? el('span', { text: `Signed in as ${who.email}` }) : null);
    if (typeof who?.signOut === 'function') {
      const b = el('button', { type: 'button', className: 'signout', text: 'Sign out' });
      b.addEventListener('click', () => who.signOut());       // signOut replaces the page with "/"
      coach.append(b);
    }
  }
  root.replaceChildren(...[
    el('nav', { className: 'doors', 'aria-label': 'Engineer' },
      door('door-film', 'Film a set', 'One set, front or side, judged against the Ideal', onFilm),
      door('door-sets', 'Sets', 'Every set on this phone and on the account', onSets),
      door('door-studio', 'Studio', 'The Ideal figure, muscles and forces', onStudio)),
    coach,
  ].filter(Boolean));
  return { dispose() { root.replaceChildren(); } };
}
