// External forces on the body (held loads). Pure maths; imports only core/math.js.
// World axes: +x = the subject's LEFT, +y = up, +z = forward. Metres. `frac` = load as a fraction of body weight.
import { V } from './math.js';

const GRAVITY_TOL = 1e-6;

export function externalForce({ point, dir = V(0, -1, 0), frac }) {
  if (!(frac >= 0)) throw new RangeError('frac must be >= 0');
  return { point: point.clone(), dir: dir.clone().normalize(), frac };
}

// Centre of mass of the body plus gravity-aligned loads: (bodyCom + sum frac_i * point_i) / (1 + sum frac_i).
export function combinedCom(bodyCom, forces) {
  let w = 1;
  const sum = bodyCom.clone();
  for (const f of forces) {
    if (f.dir.clone().normalize().dot(V(0, -1, 0)) < 1 - GRAVITY_TOL) throw new RangeError('only gravity-aligned forces in this version');
    sum.add(f.point.clone().multiplyScalar(f.frac));
    w += f.frac;
  }
  return sum.multiplyScalar(1 / w);
}
