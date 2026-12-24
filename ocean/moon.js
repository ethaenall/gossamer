import { ocean } from './model.js';
import { view } from './view.js';
const $ = (id) => document.getElementById(id);
async function start() {
  const response = await fetch(
    document.querySelector('meta[name=kernel]')?.content ?? import.meta.env.BASE_URL + 'ocean.wasm',
  );
  if (!response.ok) throw Error('Run npm run ocean first.');
  const sea = await ocean(await response.arrayBuffer());
  const canvas = $('sea');
  const scene = view(canvas);
  let running = false,
    dirty = true,
    prev = 0,
    acc = 0,
    statsAt = 0,
    frames = 0,
    ticks = 0,
    cost = 0;
  let rate = null,
    n,
    x,
    r;
  const stop = 720;
  for (const option of $('grid').options) option.label = option.value + '²';
  function snapshot() {
    return {
      scene: 'Moonfall',
      size: n,
      waterCells: n * n,
      radius: r,
      offset: x,
      gravity: 16,
      tick: sea.tick,
      seconds: sea.tick / 120,
      webAssemblyBytes: sea.bytes,
      ...sea.measure(),
      timing: rate,
    };
  }
  function show() {
    const s = snapshot();
    $('time').textContent = s.seconds.toFixed(2) + ' s';
    $('stage').textContent =
      sea.tick === 0
        ? 'Ready'
        : sea.tick >= stop
          ? 'Complete'
          : !running
            ? 'Paused'
            : sea.y > r
              ? 'Falling'
              : sea.y >= -r
                ? 'Impact'
                : 'Waves';
    $('crest').textContent = 'Crest ' + s.max.toFixed(2);
    $('run').textContent = running
      ? 'Pause'
      : sea.tick >= stop
        ? 'Replay'
        : sea.tick
          ? 'Resume'
          : 'Drop moon';
    $('fps').textContent = rate ? Math.round(rate.fps) + ' fps' : '— fps';
    $('sum').textContent = String(s.residual);
    $('cells').textContent = (n * n).toLocaleString();
    $('ram').textContent = (sea.bytes / 1048576).toFixed(2) + ' MiB';
    $('cost').textContent = rate ? rate.tickMs.toFixed(2) + ' ms' : '—';
    $('speed').textContent = rate ? rate.speed.toFixed(2) + '×' : '—';
  }
  function timing() {
    frames = ticks = cost = prev = acc = statsAt = 0;
  }
  function reset() {
    running = false;
    x = +$('offset').value;
    r = +$('radius').value;
    n = +$('grid').value;
    for (const key of ['radius', 'offset']) $(key).previousElementSibling.value = $(key).value;
    sea.reset(n, r, x);
    scene.reset(n, r, x);
    timing();
    rate = null;
    show();
    dirty = true;
  }
  function toggle() {
    if (sea.tick >= stop) reset();
    running = !running;
    timing();
    show();
  }
  function advance(k) {
    for (let i = 0; i < k; i++) {
      const t = performance.now();
      sea.advance();
      cost += performance.now() - t;
      scene.step(sea);
    }
    ticks += k;
    dirty = true;
  }
  function draw() {
    scene.draw(sea);
    dirty = false;
  }
  function frame(now) {
    if (running && !document.hidden) {
      if (prev) {
        acc += Math.min(now - prev, 100) * 0.12;
        // Avoid a spiral of catch-up updates on the million-cell preset.
        const cap = n >= 768 ? 1 : 6;
        const count = Math.min(Math.floor(acc), cap, stop - sea.tick);
        acc -= Math.floor(acc);
        advance(count);
        frames++;
      } else statsAt = now;
      prev = now;
      if (now - statsAt >= 400 || sea.tick >= stop) {
        if (ticks > 0 && now > statsAt)
          rate = {
            fps: (frames * 1000) / (now - statsAt),
            speed: (ticks * 1000) / (now - statsAt) / 120,
            tickMs: cost / ticks,
          };
        statsAt = now;
        frames = ticks = cost = 0;
      }
      if (sea.tick >= stop) running = false;
      show();
    }
    if (dirty) draw();
    requestAnimationFrame(frame);
  }
  for (const key of ['radius', 'offset', 'grid']) $(key).oninput = reset;
  $('run').onclick = toggle;
  $('reset').onclick = reset;
  $('check').onclick = () => {
    $('panel').hidden = !$('panel').hidden;
    $('check').setAttribute('aria-expanded', String(!$('panel').hidden));
    show();
  };
  $('save').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(snapshot(), null, 2)], { type: 'application/json' }),
    );
    a.download = 'Moonfall-' + n + '-' + sea.tick + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  window.onkeydown = (e) => {
    if (e.key === 'Escape' && !$('panel').hidden) $('check').click();
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (e.key.toLowerCase() === 'r') reset();
    if (e.code === 'Space' && !['BUTTON', 'SELECT'].includes(e.target.tagName)) {
      e.preventDefault();
      toggle();
    }
  };
  // Only the focused canvas handles camera keys. Home also belongs to the sliders.
  const orbitKeys = new Map([
    ['ArrowLeft', [-16, 0]],
    ['ArrowRight', [16, 0]],
    ['ArrowUp', [0, 16]],
    ['ArrowDown', [0, -16]],
  ]);
  canvas.onkeydown = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    if (orbitKeys.has(e.key)) scene.rotate(...orbitKeys.get(e.key));
    else if (e.key === '+') scene.zoom(-100);
    else if (e.key === '-' || e.key === '−') scene.zoom(100);
    else if (e.key === 'Home') scene.home();
    else return;
    e.preventDefault();
    dirty = true;
  };
  let from;
  canvas.onpointerdown = (e) => {
    if (!$('panel').hidden) $('check').click();
    canvas.setPointerCapture(e.pointerId);
    from = e;
  };
  canvas.onpointermove = (e) => {
    if (!from || e.pointerId !== from.pointerId) return;
    scene.rotate(e.clientX - from.clientX, e.clientY - from.clientY);
    from = e;
    dirty = true;
  };
  canvas.onlostpointercapture = () => (from = null);
  canvas.onwheel = (e) => {
    e.preventDefault();
    scene.zoom(e.deltaY);
    dirty = true;
  };
  window.onresize = () => {
    scene.resize();
    dirty = true;
  };
  document.onvisibilitychange = timing;
  reset();
  draw();
  $('loading').hidden = true;
  document.querySelector('footer').hidden = false;
  if (new URLSearchParams(location.search).has('inspect'))
    window.lab = {
      sea,
      snapshot,
      advance(k) {
        advance(k);
        show();
        draw();
      },
    };
  requestAnimationFrame(frame);
}
start().catch((e) => {
  $('loading').textContent = 'Could not start Moonfall. ' + e.message;
  console.error(e);
});
