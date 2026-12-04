// Where main.js puts the side-by-side labels (pure: imports only 'three' and core/math.js, so Node can test it).
// By default a label is centred over its figure horizontally (labelY(P) high, at the figure's x) and sits at the top of
// the page (index.html). A region with the optional labelAnchor(P) gives a point in its figure's own frame (main.js
// moves each figure along x only); the label then goes where that point projects, both across and down, so it stays
// with its figure in views where the two figures are stacked rather than side by side (the Full region's 'Side, above').
import { V } from './math.js';

// -> { left, top } in pixels on a W x H view; top is null when the region has no labelAnchor (the page's CSS decides).
export function labelPlace(region, P, rootX, camera, W, H) {
  const a = region.labelAnchor ? region.labelAnchor(P) : null;
  const p = (a ? a.clone().setX(a.x + rootX) : V(rootX, region.labelY(P), 0)).project(camera);
  return { left: (p.x + 1) / 2 * W, top: a ? (1 - p.y) / 2 * H : null };
}
