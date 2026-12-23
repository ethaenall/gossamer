import { load, step, defaults } from './sim.js';
import { createScene } from './scene.js';
const $ = (id) => document.getElementById(id);
const ui = document.querySelector('main');
async function main() {
  const response = await fetch(
    document.querySelector('meta[name=kernel]')?.content ?? import.meta.env.BASE_URL + 'solver.wasm',
  );
  if (!response.ok) throw Error('Missing kernel. Run npm run kernel first.');
  const sim = await load(await response.arrayBuffer());
  const scene = createScene($('view'), sim);
  const input = sim.input;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let prev = 0,
    acc = 0,
    dirty = true,
    displayTime = 0;
  let motion = null;
  const graph = $('graph').getContext('2d');
  const samples = [];
  const start = () => {
    sim.reset();
    sim.settle();
    sim.tick(68);
    scene.home();
    acc = prev = 0;
    displayTime = 0;
    samples.length = 0;
    dirty = true;
  };
  function sync() {
    for (const name of ['tension', 'lift']) {
      const slider = $(name);
      slider.value = Math.round(input[name] * 100);
      slider.style.setProperty('--p', slider.value + '%');
      slider.previousElementSibling.value = slider.value + '%';
    }
    $('handle').querySelector('span').textContent = input.lift > 0.5 ? 'Lower corner' : 'Lift corner';
    for (const [id, on, yes, no] of [
      ['pour', input.flow, 'Stop pour', 'Start pour'],
      ['comb', input.comb, 'Release hair', 'Pull hair'],
    ]) {
      $(id).setAttribute('aria-pressed', String(!!on));
      $(id).querySelector('span').textContent = on ? yes : no;
    }
    $('pause').setAttribute('aria-label', paused ? 'Play' : 'Pause');
    $('pause')
      .querySelector('path')
      .setAttribute('d', paused ? 'M7 4v16l12-8Z' : 'M8 5v14M16 5v14');
    if (paused) {
      $('fps').textContent = 'Paused';
      show();
    }
    dirty = true;
  }
  function wake() {
    if (paused) {
      paused = false;
      prev = 0;
    }
    sync();
  }
  function pause() {
    paused = !paused;
    prev = 0;
    sync();
  }
  function reset() {
    start();
    sync();
    show();
  }
  $('pause').onclick = pause;
  $('reset').onclick = reset;
  $('pour').onclick = () => {
    input.flow = input.flow ? 0 : defaults.flow;
    wake();
  };
  $('comb').onclick = () => {
    input.comb = 1 - input.comb;
    wake();
  };
  $('metrics').onclick = () => {
    $('stats').hidden = !$('stats').hidden;
    $('metrics').setAttribute('aria-expanded', String(!$('stats').hidden));
  };
  for (const name of ['tension', 'lift'])
    $(name).oninput = (e) => {
      input[name] = +e.target.value / 100;
      wake();
    };
  $('nozzle').onkeydown = (e) => {
    if (!e.key.startsWith('Arrow')) return;
    const a = ['ArrowLeft', 'ArrowRight'].includes(e.key) ? 'x' : 'z';
    input[a] = Math.max(
      -1.3,
      Math.min(1.3, input[a] + (['ArrowLeft', 'ArrowUp'].includes(e.key) ? -0.12 : 0.12)),
    );
    e.preventDefault();
    wake();
  };
  $('handle').onclick = (e) => {
    if (!e.detail) {
      input.lift = input.lift > 0.5 ? 0 : 1;
      wake();
    }
  };
  window.onkeydown = (e) => {
    if (e.key === 'Escape') {
      if (!$('stats').hidden) $('metrics').click();
      ui.hidden = false;
    }
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (e.code === 'Space' && e.target.tagName !== 'BUTTON') {
      e.preventDefault();
      pause();
    }
    if (e.code === 'KeyR') reset();
    if (e.code === 'KeyH') ui.hidden = !ui.hidden;
  };
  for (const id of ['view', 'nozzle', 'handle']) {
    const el = $(id);
    el.onpointerdown = (e) => {
      if (motion || e.button !== 0) return;
      el.setPointerCapture(e.pointerId);
      const hit = id === 'view' ? scene.hit(e) : undefined;
      motion = {
        id,
        pointer: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        initial: e.clientY,
        lift: input.lift,
        hit,
        moved: false,
      };
    };
    el.onpointermove = (e) => {
      if (!motion || e.pointerId !== motion.pointer) return;
      const m = motion;
      const dx = e.clientX - m.x,
        dy = e.clientY - m.y;
      if (!m.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
      m.moved = true;
      if (m.id === 'handle') {
        input.lift = Math.max(0, Math.min(1, m.lift + (m.initial - e.clientY) / (innerHeight * 0.29)));
        wake();
      } else if (m.id === 'nozzle') {
        scene.moveSpout(e);
        wake();
      } else if (m.hit !== undefined) {
        scene.grab(e, m.hit);
        wake();
      } else {
        scene.orbit(dx, dy);
        dirty = true;
      }
      m.x = e.clientX;
      m.y = e.clientY;
    };
    el.onpointerup =
      el.onpointercancel =
      el.onlostpointercapture =
        (e) => {
          if (!motion || e.pointerId !== motion.pointer) return;
          if (e.type === 'pointerup' && !motion.moved && motion.id === 'handle') {
            input.lift = input.lift > 0.5 ? 0 : 1;
            wake();
          }
          sim.w.grab(sim.start, 0, 0, 0);
          motion = null;
        };
  }
  $('view').onwheel = (e) => {
    e.preventDefault();
    scene.magnify(e.deltaY);
    dirty = true;
  };
  window.onresize = () => {
    scene.resize();
    dirty = true;
  };
  document.onvisibilitychange = () => {
    prev = 0;
  };
  function place(id, xy) {
    const el = $(id);
    el.style.transform = 'translate(' + (xy[0] - 23) + 'px,' + (xy[1] - 23) + 'px)';
    el.classList.toggle('flip', xy[0] > innerWidth - 110);
  }
  function draw() {
    scene.draw(sim.read());
    place('handle', scene.handle());
    place('nozzle', scene.spout());
    dirty = false;
  }
  function show() {
    $('drops').textContent = sim.count.toLocaleString();
    $('lost').textContent = sim.w.stat(6) + ' / ' + sim.w.stat(12);
    if (!samples.length) return;
    const ms = samples.map((row) => row.ms).sort((a, b) => a - b);
    const sum = (k) => samples.reduce((s, row) => s + row[k], 0);
    const avg = sum('ms') / ms.length;
    if (!paused) $('fps').textContent = Math.round(1000 / avg) + ' fps';
    $('frames').textContent =
      [0.5, 0.95].map((q) => ms[Math.floor(ms.length * q)].toFixed(1)).join(' / ') + ' ms';
    $('physics').textContent = (sum('cost') / ms.length).toFixed(2) + ' ms';
    $('speed').textContent = ((sum('steps') * step * 1000) / sum('ms')).toFixed(2) + '×';
    graph.clearRect(0, 0, 114, 44);
    graph.strokeStyle = '#8fe9de';
    graph.lineWidth = 2;
    graph.beginPath();
    samples.slice(-38).forEach((s, i) => graph.lineTo(i * 3, Math.max(2, 41 - s.ms * 1.2)));
    graph.stroke();
  }
  function frame(now) {
    if (!paused && !document.hidden) {
      const ms = prev ? now - prev : 0;
      acc += Math.min(ms / 1000, 0.05);
      let steps = 0;
      const t = performance.now();
      while (acc >= step) {
        sim.tick();
        acc -= step;
        steps++;
      }
      if (ms > 0) samples.push({ now, ms, steps, cost: performance.now() - t });
      while (samples.length && samples[0].now < now - 3000) samples.shift();
      prev = now;
      dirty = steps > 0 || dirty;
      if (now - displayTime > 250) {
        show();
        displayTime = now;
      }
    }
    if (dirty) draw();
    requestAnimationFrame(frame);
  }
  start();
  $('gpu').textContent = scene.gpu;
  $('verts').textContent = sim.cloth.toLocaleString();
  $('guides').textContent = sim.strands + ' × ' + sim.points + ' points';
  sync();
  show();
  draw();
  ui.hidden = false;
  $('loading').hidden = true;
  // Deterministic capture and regression tools use the real kernel and renderer.
  if (new URLSearchParams(location.search).has('inspect')) {
    window.lab = {
      sim,
      scene,
      draw,
      samples,
      sync,
      pause,
      get paused() {
        return paused;
      },
    };
  }
  requestAnimationFrame(frame);
}
main().catch((e) => {
  console.error(e);
  $('loading').textContent = 'Couldn’t start Gossamer. ' + e.message;
});
