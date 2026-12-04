// Shared fixture serialization: functions dropped, Vector3 -> [x,y,z], Quaternion -> [x,y,z,w],
// Map -> [[k,v],...], numbers rounded to 1e-9. Duck-typed so it needs no three import.
const r9 = v => Math.round(v * 1e9) / 1e9;

export function roundAll(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? r9(value) : value;
  if (typeof value === 'function') return undefined;
  if (value === null || typeof value !== 'object') return value;
  if (value.isVector3) return [value.x, value.y, value.z].map(r9);
  if (value.isQuaternion) return [value.x, value.y, value.z, value.w].map(r9);
  if (value instanceof Map) return [...value].map(([k, v]) => roundAll([k, v]));
  if (Array.isArray(value)) return value.map(v => roundAll(v === undefined || typeof v === 'function' ? null : v));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    const rv = roundAll(v);
    if (rv !== undefined) out[k] = rv;
  }
  return out;
}
