// A rim round the figure so it reads against a busy video. Pure pixel work (no DOM) so Node can test it: the page
// and the export wrap it in ImageData.
//
// outlineAlpha(data, width, height, px, rgb): a copy of the RGBA `data` in which every transparent pixel within `px`
// (Chebyshev distance) of a pixel with alpha > 0 is `rgb` at that nearest covered pixel's alpha (ties: the more
// opaque one). Covered pixels are untouched.
export function outlineAlpha(data, width, height, px = 2, rgb = [0, 0, 0]) {
  const out = new Uint8ClampedArray(data);
  const best = new Uint8Array(width * height).fill(255);     // distance to the nearest covered pixel so far
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * 4 + 3];
      if (!a) continue;
      for (let dy = -px; dy <= px; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -px; dx <= px; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= width) continue;
          const p = yy * width + xx, o = p * 4;
          if (data[o + 3]) continue;                         // covered pixels keep themselves
          const d = Math.max(Math.abs(dx), Math.abs(dy));
          if (d < best[p] || (d === best[p] && a > out[o + 3])) {
            best[p] = d; out[o] = rgb[0]; out[o + 1] = rgb[1]; out[o + 2] = rgb[2]; out[o + 3] = a;
          }
        }
      }
    }
  }
  return out;
}
