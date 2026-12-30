export const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const BAYER = [0,32,8,40,2,34,10,42,48,16,56,24,50,18,58,26,12,44,4,36,14,46,6,38,60,28,52,20,62,30,54,22,3,35,11,43,1,33,9,41,51,19,59,27,49,17,57,25,15,47,7,39,13,45,5,37,63,31,55,23,61,29,53,21].map((v) => (v + .5) / 64);
export const bayer = (x, y) => BAYER[(y & 7) * 8 + (x & 7)];
export const hex = (h) => (255 << 24 | parseInt(h.slice(5, 7), 16) << 16 | parseInt(h.slice(3, 5), 16) << 8 | parseInt(h.slice(1, 3), 16)) >>> 0;
export const rng = (s) => () => ((s = Math.imul(s ^ s >>> 15, 1 | s) + 0x6D2B79F5 | 0, (s ^ s >>> 14) >>> 0) / 4294967296);
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** A canvas of big square pixels. size(w,h) runs when it changes, draw(t,dt) on every frame. */
export function pixels(canvas, scale, size, draw) {
  const g = canvas.getContext('2d'), s = { w: 0, h: 0 }; let img, buf, last = 0, t = 0, frame = 0;
  s.px = (x, y, c) => { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < s.w && y < s.h) buf[y * s.w + x] = c; };
  s.clear = () => buf.fill(0);
  const paint = () => { draw(t, 0); g.putImageData(img, 0, 0); };
  const fit = () => { const r = canvas.parentElement.getBoundingClientRect(), P = scale(r.width); const w = Math.ceil(r.width / P), h = Math.ceil(r.height / P); if (!w || !h || (w === s.w && h === s.h)) return; s.w = canvas.width = w; s.h = canvas.height = h; canvas.style.width = w * P + 'px'; canvas.style.height = h * P + 'px'; s.P = P; img = g.createImageData(w, h); buf = new Uint32Array(img.data.buffer); size(w, h); if (still) t = 60; paint(); };
  const ro = new ResizeObserver(fit); s.start = () => { fit(); ro.observe(canvas.parentElement); if (!still) frame = requestAnimationFrame(tick); };
  s.stop = () => { ro.disconnect(); cancelAnimationFrame(frame); };
  const tick = (now) => { const dt = Math.min(.05, (now - last) / 1000); last = now; if (!document.hidden && buf) { t += dt; draw(t, dt); g.putImageData(img, 0, 0); } frame = requestAnimationFrame(tick); };
  s.repaint = () => { if (still && buf) paint(); };
  return s;
}
