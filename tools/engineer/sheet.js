// The Adjust sheet: a panel that slides up from the bottom. The button that opens it names it with aria-controls and
// carries aria-expanded, which these keep in step.
const isOpen = el => el.classList.contains('open');
function set(el, open) {
  el.classList.toggle('open', open);
  el.setAttribute('aria-hidden', String(!open));
  for (const b of document.querySelectorAll(`[aria-controls="${el.id}"]`)) b.setAttribute('aria-expanded', String(open));
  return open;
}
export const openSheet = el => set(el, true);
export const closeSheet = el => set(el, false);
export const toggleSheet = el => set(el, !isOpen(el));
export { isOpen };
