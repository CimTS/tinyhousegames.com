const MAX_FLAKES = 45;
const MIN_FRAME_MS = 1000 / 24;
const controllers = new WeakMap();

export function decideSeason(date, search) {
  const params = new URLSearchParams(search || '');
  const value = params.get('christmas');
  if (value === '1') return true;
  if (value === '0') return false;
  return date.getMonth() === 11;
}

function getReducedMotion(win) {
  const matchMedia = win && win.matchMedia ? win.matchMedia.bind(win) : typeof matchMedia !== 'undefined' ? matchMedia : null;
  if (!matchMedia) return { matches: false, addEventListener() {}, removeEventListener() {} };
  return matchMedia('(prefers-reduced-motion: reduce)');
}

export function applySeason(date, search, doc, win) {
  const documentRef = doc || (typeof document !== 'undefined' ? document : null);
  const windowRef = win || (typeof window !== 'undefined' ? window : null);
  if (!documentRef || !documentRef.documentElement) return false;
  if (!decideSeason(date, search)) return false;
  documentRef.documentElement.dataset.season = 'christmas';
  if (!windowRef) return true;
  if (controllers.has(documentRef)) return true;
  const mq = getReducedMotion(windowRef);
  if (mq.matches || documentRef.hidden) return true;
  const canvas = documentRef.createElement('canvas');
  canvas.id = 'snow-fx';
  canvas.style.position = 'fixed';
  canvas.style.inset = '0';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.pointerEvents = 'none';
  canvas.style.zIndex = '0';
  canvas.width = windowRef.innerWidth || 800;
  canvas.height = windowRef.innerHeight || 600;
  const ctx = canvas.getContext ? canvas.getContext('2d') : null;
  const flakes = Array.from({ length: MAX_FLAKES }, (_, i) => ({
    x: ((i * 37) % 100) / 100 * (canvas.width || 800),
    y: ((i * 53) % 100) / 100 * (canvas.height || 600),
    r: 1 + (i % 3),
    speed: 0.5 + (i % 5) * 0.2,
    drift: ((i % 7) - 3) * 0.3,
  }));
  canvas._flakes = flakes;
  canvas._drawCount = 0;
  let last = -Infinity;
  let running = false;
  let rafId = null;
  const raf = windowRef.requestAnimationFrame ? windowRef.requestAnimationFrame.bind(windowRef) : (cb) => setTimeout(() => cb(performance.now()), 16);
  const cancelRaf = windowRef.cancelAnimationFrame ? windowRef.cancelAnimationFrame.bind(windowRef) : (id) => clearTimeout(id);
  function draw() {
    if (!ctx) return;
    canvas._drawCount = (canvas._drawCount || 0) + 1;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const f of flakes) {
      f.y += f.speed;
      f.x += f.drift;
      if (f.y > canvas.height) f.y = -4;
      if (f.x < 0) f.x = canvas.width;
      if (f.x > canvas.width) f.x = 0;
      if (ctx.beginPath) ctx.beginPath();
      if (ctx.arc) ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      if (ctx.fill) ctx.fill();
    }
  }
  function frame(now) {
    if (documentRef.hidden || mq.matches) { running = false; return; }
    running = true;
    rafId = raf(frame);
    if (now - last < MIN_FRAME_MS - 1) return;
    last = now;
    draw();
  }
  function start() {
    if (!running && !documentRef.hidden && !mq.matches) { running = true; last = -Infinity; rafId = raf(frame); }
  }
  function stop() {
    running = false;
    if (rafId !== null) { cancelRaf(rafId); rafId = null; }
  }
  function onResize() {
    canvas.width = windowRef.innerWidth || 800;
    canvas.height = windowRef.innerHeight || 600;
    for (const f of flakes) {
      f.x = Math.min(Math.max(f.x, 0), canvas.width);
      f.y = Math.min(Math.max(f.y, 0), canvas.height);
    }
  }
  function remove() {
    stop();
    if (windowRef.removeEventListener) windowRef.removeEventListener('resize', onResize);
    if (documentRef.removeEventListener) documentRef.removeEventListener('visibilitychange', onVisibility);
    if (mq.removeEventListener) mq.removeEventListener('change', onMotionChange);
    else if (mq.removeListener) mq.removeListener(onMotionChange);
    if (canvas.parentNode && canvas.parentNode.removeChild) canvas.parentNode.removeChild(canvas);
    else if (documentRef.body && documentRef.body.contains && documentRef.body.contains(canvas)) documentRef.body.removeChild(canvas);
    controllers.delete(documentRef);
  }
  function onVisibility() { if (documentRef.hidden) stop(); else start(); }
  function onMotionChange(event) { if (event.matches) remove(); }
  const main = documentRef.querySelector ? documentRef.querySelector('main') : null;
  if (documentRef.body && documentRef.body.insertBefore && main) documentRef.body.insertBefore(canvas, main);
  else if (documentRef.body && documentRef.body.appendChild) documentRef.body.appendChild(canvas);
  else if (documentRef.appendChild) documentRef.appendChild(canvas);
  if (windowRef.addEventListener) windowRef.addEventListener('resize', onResize);
  if (documentRef.addEventListener) documentRef.addEventListener('visibilitychange', onVisibility);
  if (mq.addEventListener) mq.addEventListener('change', onMotionChange);
  else if (mq.addListener) mq.addListener(onMotionChange);
  controllers.set(documentRef, { canvas, remove, start, stop });
  start();
  return true;
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  try { applySeason(new Date(), window.location ? window.location.search : '', document, window); } catch {}
}
