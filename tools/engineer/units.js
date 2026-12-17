// Client facing unit strings for the phone: inches and degrees, never metres. Pure; no DOM, no three.
const IN = 0.0254;
export const inches = (m, d = 1) => `${(Math.abs(m) / IN).toFixed(d)} in`;
export const deg = v => `${Math.round(v)}°`;
export const pct = v => `${Math.round(Math.min(1.2, Math.max(0, v)) * 100)}%`;
export const kneeLineText = m => Math.abs(m) < 0.005 ? 'over it' : `${inches(m)} ${m < 0 ? 'inside' : 'outside'}`;
