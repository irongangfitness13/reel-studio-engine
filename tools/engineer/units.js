// Client facing unit strings for the phone: inches and degrees, never metres. Pure; no DOM, no three.
const IN = 0.0254;
export const inches = (m, d = 1) => `${(Math.abs(m) / IN).toFixed(d)} in`;
export const deg = v => `${Math.round(v)}°`;
export const pct = v => `${Math.round(Math.min(1.2, Math.max(0, v)) * 100)}%`;
export const kneeLineText = m => Math.abs(m) < 0.005 ? 'over it' : `${inches(m)} ${m < 0 ? 'inside' : 'outside'}`;

// The engine's pronation read is a 0..1 ratio of medial ankle drift over this many cm, clamped at 1
// (PRONATION_FULL_CM in reel_engine/body/cards/squat.py; a test holds the two equal).
export const PRONATION_FULL_CM = 2.0;
// The pronation ratio as inches of ankle drift toward the midline. At the clamp the drift was at least that much.
export const pronationText = (ratio, tag) => {
  const text = cmToIn(Math.max(0, Math.min(1, ratio)) * PRONATION_FULL_CM) + (ratio >= 1 ? ' or more' : '');
  return tag === 'measured' ? text : `about ${text}`;
};

// Typed values go to the engine in metric; everything shown comes back in client units.
export const ftInToM = (ft, inch) => Number(((ft * 12 + inch) * IN).toFixed(3));
export const lbToKg = lb => Number((lb * 0.45359237).toFixed(1));
export const cmToIn = cm => inches(cm / 100);
export const mToFtIn = m => { const total = Math.round(m / IN); return { ft: Math.floor(total / 12), in: total % 12 }; };
export const kgToLb = kg => Math.round(kg / 0.45359237);
// One read in client units. A read the engine inferred is shown with "about"; the tag word itself is never shown.
export function readValue(worst, unit, tag) {
  if (worst == null) return 'no read';
  const text = unit === 'deg' ? deg(worst) : unit === 'cm' ? cmToIn(worst) : unit === 'm' ? inches(worst) : pct(worst);
  return tag === 'measured' ? text : `about ${text}`;
}
// The client's value less the Ideal's, signed in client units: '+3°', '−2°' (U+2212), '+1.2 in'. Nothing at the
// shown precision reads 'same'.
export function diffText(delta, unit) {
  const a = Math.abs(delta);
  const [n, text] = unit === 'deg' ? [Math.round(a), `${Math.round(a)}°`]
    : unit === 'cm' ? [Number((a / 2.54).toFixed(1)), cmToIn(a)]
    : unit === 'm' ? [Number((a / IN).toFixed(1)), inches(a)]
    : [Math.round(a * 100), `${Math.round(a * 100)}%`];
  return n === 0 ? 'same' : `${delta < 0 ? '−' : '+'}${text}`;
}

// Ports of format_value and fill in reel_engine/body/units.py, for the units a freeze line carries.
// Halves round away from zero, as the engine does; distances are half inches, feet and inches from three feet.
const roundHalfAway = x => Math.sign(x) * Math.floor(Math.abs(x) + 0.5);
const halfInches = inch => String(roundHalfAway(inch * 2) / 2 + 0);
const LB_PER_KG = 2.20462, FEET_FROM_IN = 36;
function feetOrInches(inch) {
  const mag = Math.abs(inch);
  if (roundHalfAway(mag * 2) / 2 < FEET_FROM_IN) return `${halfInches(inch)} in`;
  const whole = roundHalfAway(mag);
  return `${inch < 0 ? '-' : ''}${Math.floor(whole / 12)} ft ${whole % 12} in`;
}
export function formatValue(value, unit) {
  if (value == null) return '';
  if (unit === 'cm') return `${halfInches(value / 2.54)} in`;
  if (unit === 'm') return feetOrInches(value * 100 / 2.54);
  if (unit === 'deg') return `${roundHalfAway(value) + 0}°`;
  if (unit === 'kg') return `${roundHalfAway(value * LB_PER_KG) + 0} lb`;
  if (unit === '') return '';
  throw new Error(`unknown unit: ${JSON.stringify(unit)}`);
}
export function fill(template, value, unit) {
  const text = formatValue(value, unit);
  if (text) return template.replaceAll('{value}', text);
  if (template.includes(' {value}')) return template.replace(' {value}', '');
  return template.replace('{value} ', '').replaceAll('{value}', '');
}
