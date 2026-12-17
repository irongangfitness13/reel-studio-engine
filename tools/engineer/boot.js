// The page's only script: the gate first, then the Studio. Nothing of the Studio loads before the gate passes.
try {
  const { pass } = await import('./gate.js');
  const who = await pass();
  if (who) (await import('./main.js')).start(who);
} catch (e) {
  const p = document.createElement('p');
  p.className = 'error';
  p.textContent = `The Engineer could not load. ${e.message}`;
  document.getElementById('view')?.replaceChildren(p);
}
