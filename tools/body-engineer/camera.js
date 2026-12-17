// The Ideal's camera from the client's: yaw about the vertical (0 = the Studio's Front, +90 = camera at +x, the
// subject's left, -90 = at -x), scaled to the client's height. Returns [position, target]. Imports only math.js.
import { V, DEG } from '../anatomy-studio/core/math.js';

const H0 = 1.78;
// The yaw to render: the view's own angle when the engine called it front (0) or side (+-90, the estimate's sign),
// the estimate itself for an oblique clip. The estimate comes from landmark widths and is good to about 20 degrees,
// enough to name the view, not to turn the figure by.
export function renderYaw(camera) {
  const yaw = (camera && camera.yaw_deg) || 0, view = camera && camera.view;
  if (view === 'front') return 0;
  if (view === 'side') return yaw < 0 ? -90 : 90;
  return yaw;
}
export function cameraFromFit(camera, fitHeight, dist = 3.1) {
  const k = (fitHeight || H0) / H0, yaw = renderYaw(camera) * DEG;
  const target = V(0, 0.6 * k, 0);
  const pos = target.clone().add(V(Math.sin(yaw) * dist, 0, Math.cos(yaw) * dist));
  pos.y = 0.9 * k;
  return [pos, target];
}
