import * as T from 'three';
import { silk, hair } from './materials.js';
import { waterPass } from './water.js';

function fixture(scene, r, h, material) {
  const mesh = new T.Mesh(new T.CylinderGeometry(r, r, h, 48), material);
  mesh.castShadow = false;
  scene.add(mesh);
  return mesh;
}
export function createScene(canvas, sim) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
  });
  if (!renderer.extensions.has('EXT_color_buffer_float'))
    throw Error('This demo needs WebGL 2 with floating-point render targets.');
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  renderer.setClearColor(0x000000);
  const world = new T.Scene();
  const cam = new T.PerspectiveCamera(33, 1, 0.3, 50);
  const key = new T.DirectionalLight(0xffecd6, 2.24);
  key.position.set(-3, 6, 2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { near: 0.3, far: 16, left: -4, right: 4, top: 4, bottom: -4 });
  key.shadow.normalBias = 0.012;
  key.shadow.bias = -0.0004;
  const rim = new T.DirectionalLight(0xb3f6ff, 2.3);
  rim.position.set(2, 2, -4);
  world.add(key, rim, new T.HemisphereLight(0xe4faff, 0x487a9a, 1.18));
  const floor = new T.Mesh(
    new T.PlaneGeometry(100, 100),
    new T.ShaderMaterial({
      vertexShader: `
      varying vec3 location;
      void main(){
        location=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(location,1.);
      }`,
      fragmentShader: `
      varying vec3 location;
      void main(){
        vec2 p=location.xz;
        float r=length(p);
        float spot=exp(-0.023*dot(p-vec2(-2.,-3.),p-vec2(-2.,-3.)));
        vec3 color=vec3(.004,.009,.013)+vec3(.023,.046,.052)*spot;
        vec2 uv=p*1.8;
        vec2 grid=abs(fract(uv-.5)-.5)/fwidth(uv);
        float dots=(1.-smoothstep(.3,1.2,length(grid)));
        color+=vec3(.048,.093,.099)*dots*exp(-.028*r*r);
        color*=1.-.7*exp(-.34*r*r);
        gl_FragColor=vec4(color,1.);
      }`,
    }),
  );
  floor.position.y = -2.95;
  floor.rotation.x = -Math.PI / 2;
  world.add(floor);
  const groundShadow = new T.Mesh(
    floor.geometry,
    new T.ShadowMaterial({ opacity: 0.19, transparent: true }),
  );
  groundShadow.rotation.copy(floor.rotation);
  groundShadow.position.y = -2.94;
  groundShadow.receiveShadow = true;
  world.add(groundShadow);
  groundShadow.material.opacity = 0.07;
  const fabric = silk(world, sim),
    fibers = hair(world, sim);
  const water = waterPass(renderer, cam, sim.capacity);
  const brass = new T.MeshStandardMaterial({ color: 0xf5b577, metalness: 0.48, roughness: 0.28 });
  const graphite = new T.MeshStandardMaterial({ color: 0x536c6e, metalness: 0.28, roughness: 0.35 });
  const nozzle = fixture(world, 0.209, 0.26, graphite);
  const lip = fixture(world, 0.215, 0.04, brass);
  const cap = fixture(world, 0.155, 0.018, brass);
  const bar = fixture(world, 0.052, 0.63, graphite);
  bar.rotation.x = Math.PI / 2;
  const tips = [fixture(world, 0.056, 0.044, brass), fixture(world, 0.056, 0.044, brass)];
  for (const tip of tips) tip.rotation.x = Math.PI / 2;
  const corners = [0, sim.nx - 1, sim.cloth - sim.nx, sim.cloth - 1];
  const pins = corners.map(() => fixture(world, 0.055, 0.07, brass));
  const cameraTarget = new T.Vector3(0, -0.62, 0);
  let yaw = 0.31,
    angle = 0.55,
    zoom = 1,
    distance;
  function camera() {
    cam.position.set(Math.sin(yaw) * Math.cos(angle), Math.sin(angle), Math.cos(yaw) * Math.cos(angle));
    cam.position.multiplyScalar(distance / zoom).add(cameraTarget);
    cam.lookAt(cameraTarget);
    cam.updateMatrixWorld();
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    const ratio = Math.min(devicePixelRatio, 1.8, Math.sqrt(2400000 / (w * h)));
    renderer.setSize(Math.floor(w * ratio), Math.floor(h * ratio), false);
    cam.aspect = w / h;
    distance = Math.max(h <= 570 ? 14.3 : 12.15, 10.8 / cam.aspect);
    cameraTarget.y = h <= 570 ? -0.44 : -0.62;
    cam.far = distance * 4;
    cam.updateProjectionMatrix();
    camera();
  }
  resize();
  const ray = new T.Raycaster(),
    pointer = new T.Vector2();
  const plane = new T.Plane(),
    pt = new T.Vector3();
  function cast(e) {
    pointer.set((2 * e.clientX) / canvas.clientWidth - 1, 1 - (2 * e.clientY) / canvas.clientHeight);
    ray.setFromCamera(pointer, cam);
  }
  function screen(p) {
    const a = pt.copy(p).project(cam);
    return [((a.x + 1) * canvas.clientWidth) / 2, ((1 - a.y) * canvas.clientHeight) / 2];
  }
  function draw(data) {
    fabric.update(data);
    fibers(data);
    const root = sim.cloth * 4;
    bar.position.set(data[root], data[root + 1], data[root + 2] + 0.237);
    tips.forEach((m, i) => {
      m.position.copy(bar.position);
      m.position.z += i ? 0.318 : -0.318;
    });
    corners.forEach((id, i) => pins[i].position.fromArray(data, id * 4));
    nozzle.position.set(sim.w.nozzle(0), sim.w.nozzle(1) + 0.128, sim.w.nozzle(2));
    lip.position.copy(nozzle.position);
    lip.position.y -= 0.118;
    cap.position.copy(nozzle.position);
    cap.position.y += 0.137;
    water(world, data, sim.start, sim.count);
  }
  return {
    draw,
    resize,
    locate(point) {
      return screen(new T.Vector3(...point));
    },
    handle() {
      return screen(pins[3].position);
    },
    spout() {
      return screen(nozzle.position);
    },
    hit(e) {
      cast(e);
      fabric.clothMesh.geometry.computeBoundingSphere();
      const hit = ray.intersectObject(fabric.clothMesh)[0];
      if (!hit) return;
      plane.setFromNormalAndCoplanarPoint(cam.getWorldDirection(pt), hit.point);
      return hit.face.a;
    },
    grab(e, id) {
      cast(e);
      if (ray.ray.intersectPlane(plane, pt))
        sim.w.grab(
          id,
          T.MathUtils.clamp(pt.x, -3, 3),
          T.MathUtils.clamp(pt.y, -1.7, 2.0),
          T.MathUtils.clamp(pt.z, -2, 2),
        );
    },
    moveSpout(e) {
      cast(e);
      plane.set(new T.Vector3(0, 1, 0), -sim.w.nozzle(1));
      if (ray.ray.intersectPlane(plane, pt)) {
        sim.input.x = T.MathUtils.clamp(pt.x, -1.65, 1.65);
        sim.input.z = T.MathUtils.clamp(pt.z, -1.32, 1.32);
      }
    },
    orbit(dx, dy) {
      yaw -= dx * 0.006;
      angle = T.MathUtils.clamp(angle + dy * 0.005, 0.24, 1.38);
      camera();
    },
    magnify(d) {
      zoom = T.MathUtils.clamp(zoom * Math.exp(-d * 0.001), 0.72, 2.75);
      camera();
    },
    home() {
      yaw = 0.31;
      angle = 0.55;
      zoom = 1;
      camera();
    },
    get gpu() {
      const gl = renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'WebGL 2';
    },
  };
}
