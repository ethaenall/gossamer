import { contactHistory } from './contact-history.js';
import { inspector } from './contact.js';
import { load, step, defaults } from './sim.js';
import { summarize, mib } from './metrics.js';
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
  const history = contactHistory();
  const startup = { firstSceneMs: null, firstMotionMs: null };
  function snapshot() {
    return {
      application: 'Gossamer · Catch the spill',
      capturedAt: new Date().toISOString(),
      paused,
      timing: summarize(samples, step),
      startup: { ...startup },
      webAssemblyBytes: sim.w.memory.buffer.byteLength,
      memoryScope: 'Solver linear memory only. Excludes browser and graphics.',
      resolution: [$('view').width, $('view').height],
      contactY: sim.contact(),
      contactHistory: history.snapshot(),
      scene: {
        emitted: sim.w.stat(5),
        accounted: sim.w.stat(13) === sim.count,
        water: sim.count,
        cloth: sim.cloth,
        strands: sim.strands,
        pointsPerStrand: sim.points,
        spilled: sim.w.stat(6),
        recycled: sim.w.stat(12),
      },
      input: { ...input },
    };
  }
  $('save').onclick = () => {
    const report = snapshot();
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Gossamer-' + report.capturedAt.replaceAll(':', '-') + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const start = () => {
    sim.reset();
    sim.settle();
    sim.tick(68);
    history.clear();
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
    if ($('inspector').open) return;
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
  const positionImpact = inspector(sim, scene, () => paused, pause, history);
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
    show();
    $('metrics').setAttribute('aria-expanded', String(!$('stats').hidden));
  };
  for (const name of ['tension', 'lift'])
    $(name).oninput = (e) => {
      if ($('inspector').open) {
        e.target.value = Math.round(input[name] * 100);
        return;
      }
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
    if ($('inspector').open) return;
    if (e.key === 'Escape') {
      if (!$('stats').hidden) $('metrics').click();
      ui.hidden = false;
    }
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (e.code === 'Space' && !['BUTTON', 'SUMMARY'].includes(e.target.tagName)) {
      e.preventDefault();
      pause();
    }
    if (e.code === 'KeyR') reset();
    if (e.code === 'KeyH') ui.hidden = !ui.hidden;
  };
  function letGo() {
    sim.w.grab(sim.start, 0, 0, 0);
    motion = null;
  }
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
      // Another finger can open the inspector while this pointer is captured.
      // End the drag here, or closing would apply all the travel in between.
      if ($('inspector').open) return letGo();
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
          if (
            !$('inspector').open &&
            e.type === 'pointerup' &&
            !motion.moved &&
            motion.id === 'handle'
          ) {
            input.lift = input.lift > 0.5 ? 0 : 1;
            wake();
          }
          letGo();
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
    positionImpact();
    place('handle', scene.handle());
    place('nozzle', scene.spout());
    dirty = false;
  }
  function show() {
    $('drops').textContent = sim.count.toLocaleString();
    $('lost').textContent = sim.w.stat(6) + ' / ' + sim.w.stat(12);
    $('wasm').textContent = mib(sim.w.memory.buffer.byteLength);
    $('startup').textContent =
      startup.firstSceneMs === null ? '—' : Math.round(startup.firstSceneMs) + ' ms';
    const timing = summarize(samples, step);
    if (!paused) $('fps').textContent = timing ? Math.round(timing.fps) + ' fps' : '— fps';
    $('frames').textContent = timing
      ? [timing.medianMs, timing.p95Ms].map((x) => x.toFixed(1)).join(' / ') + ' ms'
      : '—';
    $('physics').textContent = timing ? timing.physicsMs.toFixed(2) + ' ms' : '—';
    $('rate').textContent = timing ? Math.round(timing.updatesPerSecond) + ' / sec' : '—';
    $('speed').textContent = timing ? timing.speed.toFixed(2) + '×' : '—';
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
        history.record(sim.w.stat(10), sim.contact());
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
    if (dirty) {
      draw();
      if (samples.length && startup.firstMotionMs === null && samples.at(-1).steps > 0)
        startup.firstMotionMs = performance.now();
    }
    requestAnimationFrame(frame);
  }
  start();
  $('gpu').textContent = scene.gpu;
  $('verts').textContent = sim.cloth.toLocaleString();
  $('guides').textContent = sim.strands + ' × ' + sim.points + ' points';
  sync();
  draw();
  startup.firstSceneMs = performance.now();
  show();
  ui.hidden = false;
  $('loading').hidden = true;
  // Deterministic capture and regression tools use the real kernel and renderer.
  if (new URLSearchParams(location.search).has('inspect')) {
    window.lab = {
      sim,
      scene,
      draw,
      samples,
      snapshot,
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
