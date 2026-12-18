// input.js — mouse + keyboard. The canvas is fixed at 1280x800 internally and
// CSS-scaled to fit the window, so pointer coordinates are mapped back into
// canvas space and tested against the hit-rects the renderer returned.

export function canvasPoint(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height,
  };
}

// Topmost hit wins (later rects are drawn on top).
export function hitAt(hits, x, y) {
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
  }
  return null;
}

export function attachInput(canvas, getHits, handlers) {
  canvas.addEventListener('click', (event) => {
    const p = canvasPoint(canvas, event);
    handlers.onClick(hitAt(getHits(), p.x, p.y), p);
  });
  canvas.addEventListener('mousemove', (event) => {
    const p = canvasPoint(canvas, event);
    const hit = hitAt(getHits(), p.x, p.y);
    canvas.style.cursor = hit ? 'pointer' : 'default';
    handlers.onHover(hit);
  });
  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    handlers.onKey(event.key);
  });
}
