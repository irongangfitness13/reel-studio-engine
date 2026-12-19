// Keep the screen on while tracking or while a client is looking (an iPhone that locks pauses the page). Any refusal is ignored.
export function holdAwake(doc) {
  const nav = doc.defaultView?.navigator;
  let lock = null, done = false;
  const ask = () => {
    try { nav?.wakeLock?.request('screen').then(l => { if (done) l.release().catch(() => {}); else lock = l; }, () => {}); } catch { /* no wake lock */ }
  };
  ask();
  return {
    again() { if (!done && (!lock || lock.released)) ask(); },
    release() { done = true; try { lock?.release().catch(() => {}); } catch { /* gone */ } lock = null; },
  };
}
