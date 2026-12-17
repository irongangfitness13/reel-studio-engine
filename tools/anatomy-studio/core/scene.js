// The Studio's own stage, built on the #view element. Other pages call createStage (stage.js) on their own element.
import { createStage } from './stage.js';
export const { renderer, scene, camera, controls, ground, resize } =
  createStage(document.getElementById('view'), { width: innerWidth, height: innerHeight, clear: 0x111214 });
export { MAT, capsule, sphere } from './stage.js';
