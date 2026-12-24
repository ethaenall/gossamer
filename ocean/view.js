import * as T from 'three';

// The same sky function lights the crests and the visible sky. The far sea
// outside the square tank is scenery. Only the height texture moves the mesh.
const light = `
uniform vec3 body;
uniform float radius, clock;
const vec3 sun = vec3(-0.448, 0.071, -0.891);
float hash(vec2 p) {
  vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float noise(vec2 p) {
  vec2 q=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(q),hash(q+vec2(1,0)),f.x),mix(hash(q+vec2(0,1)),hash(q+1.),f.x),f.y);
}
float grain(vec2 p) {
  return noise(p)*.47+noise(p*2.3)*.29+noise(p*5.1)*.16+noise(p*10.7)*.08;
}
vec3 sky(vec3 ray) {
  float h=max(ray.y,0.);
  float s=max(dot(ray,sun),0.);
  vec3 col=mix(vec3(.028,.052,.118),vec3(.34,.53,.63),exp(-h*8.));
  col+=vec3(.31,.12,.03)*exp(-h*38.);
  col+=vec3(1.,.40,.105)*(.63*pow(s,9.)+.58*pow(s,140.));
  col+=vec3(1.,.95,.6)*smoothstep(.99945,.99962,s);
  return col;
}
`;
const skyFrag =
  light +
  `
varying vec3 ray;
void main(){
  vec3 d=normalize(ray);
  vec2 p=d.xy/(.5+abs(d.z));
  float haze=grain(p*vec2(9.,95.)+3.);
  vec3 col=sky(d);
  col+=vec3(.16,.08,.04)*smoothstep(.41,.78,haze)*exp(-abs(d.y-.10)*8.);
  vec2 q=p*470.;
  float star=smoothstep(.992,1.,hash(floor(q)))*(1.-smoothstep(0.,.43,length(fract(q)-.5)));
  col+=star*smoothstep(.02,.25,d.y);
  gl_FragColor=vec4(col,1.);
}`;

const seaVertex = `
uniform sampler2D waves;
uniform float pixel;
varying vec3 point,slope;
float height(vec2 uv){return texture2D(waves,uv).r;}
void main(){
  vec2 coord=position.xz/48.+.5;
  point=position;
  slope=vec3(0,1,0);
  if(max(abs(position.x),abs(position.z))<=24.01){
    vec2 dx=vec2(pixel,0);
    point.y=height(coord);
    slope=normalize(vec3(height(coord-dx)-height(coord+dx),96.*pixel,height(coord-dx.yx)-height(coord+dx.yx)));
  }
  gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
}`;
const seaFrag =
  light +
  `
varying vec3 point,slope;
void main(){
  vec2 p=point.xz;
  vec3 eye=cameraPosition-point;
  float dist=length(eye);
  vec3 v=eye/dist;
  float fp=max(length(dFdx(p)),length(dFdy(p)));
  vec2 wind=vec2(.48,.21)*clock;
  float chop=grain((p+wind)*vec2(.95,3.6));
  vec2 ripples=vec2(chop-.5,grain(p.yx*vec2(5.,1.3)-wind)-.5);
  ripples+=.42*(1.-smoothstep(.04,.23,fp))*(vec2(noise(p*12.+wind),noise(p*18.-wind))-.5);
  vec3 n=normalize(slope+vec3(ripples.x,0.,ripples.y)*(.42-.27*smoothstep(.1,.6,fp)));
  vec3 r=reflect(-v,n);
  float fresnel=.065+.77*pow(1.-clamp(dot(v,n),0.,1.),4.);
  float shine=max(dot(r,sun),0.);
  vec3 deep=vec3(.013,.115,.166);
  vec3 lightWater=vec3(.03,.52,.55);
  vec3 water=mix(deep,lightWater,clamp(.1+.13*point.y+.4*(1.-n.y)+.12*chop,0.,1.));
  vec3 tint=sky(r);
  vec3 m=body-point;
  float shadow=length(m-r*max(0.,dot(m,r)));
  tint=mix(tint,vec3(.08,.09,.115),.82*(1.-smoothstep(.85,1.06,shadow/radius))*smoothstep(-radius,0.,body.y));
  vec3 col=mix(water,tint,fresnel);
  col+=vec3(1.,.69,.38)*(.35*pow(shine,25.)+1.9*pow(shine,360.));
  float caustic=smoothstep(.2,1.75,point.y)*(.48+.52*max(dot(n,-sun),0.));
  col+=vec3(.03,.49,.44)*caustic;
  float froth=smoothstep(.50,.94,abs(slope.x)+abs(slope.z))+.78*smoothstep(.56,1.64,point.y);
  float lace=grain(p*3.+wind+chop*.6);
  float foam=smoothstep(.70,.94,froth*.39+lace*.79);
  col=mix(col,vec3(.73,.92,.95)*(.76+.35*chop),foam);
  col=mix(col,sky(normalize(vec3(-v.x,.0,-v.z))),smoothstep(38.,230.,dist));
  gl_FragColor=vec4(col,1.);
}`;

const rockFrag =
  light +
  `
varying vec3 point,normalW,local;
void main(){
  vec2 p=local.xy*4.+local.z*vec2(1.,.6);
  float rock=grain(p*2.)*.7+grain(p*11.)*.3;
  float rough=noise(p*90.);
  vec3 n=normalize(normalW+vec3(rock-.5,grain(p*26.)-.5,rough-.5)*.33);
  vec3 v=normalize(cameraPosition-point);
  float diffuse=max(dot(n,normalize(sun+vec3(-.56,.35,.52))),0.);
  float rim=pow(1.-max(dot(v,n),0.),3.);
  vec3 col=vec3(.14,.17,.21)*(.38+.65*max(0.,n.y)+.36*max(0.,-n.y));
  col+=vec3(1.,.77,.51)*pow(diffuse,.68);
  col+=vec3(.065,.215,.28)*max(-n.y,0.)*smoothstep(-3.,5.,body.y);
  col*=.30+rock*1.23+rough*.2;
  col+=rim*vec3(.89,.73,.55)*(.25+max(dot(n,sun),0.)*.95);
  gl_FragColor=vec4(col,1.);
}`;

function lunarSurface() {
  const g = new T.IcosahedronGeometry(1, 72);
  const p = g.getAttribute('position');
  let seed = 408;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const craters = Array.from({ length: 120 }, () => {
    const phi = Math.acos(2 * random() - 1),
      angle = random() * Math.PI * 2;
    return [new T.Vector3().setFromSphericalCoords(1, phi, angle), 0.04 + 0.22 * random() ** 3];
  });
  const v = new T.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let h =
      0.003 * Math.sin(v.x * 37 + v.z * 17 + Math.sin(v.y * 24) + Math.cos(v.z * 35)) +
      0.002 * Math.sin(v.z * 68 + Math.sin(v.y * 45) + v.x * 49) +
      0.006 * Math.cos(13 * v.y + Math.sin(26 * v.x));
    for (const [center, r] of craters) {
      const d = v.distanceToSquared(center) / (r * r);
      if (d < 1.7) h += r * (0.059 * Math.exp(-32 * (d - 0.94) ** 2) - 0.13 * Math.max(0, 1 - d));
    }
    v.multiplyScalar(1 + h);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export function view(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(48, 1, 0.1, 800);
  const uniforms = {
    waves: { value: null },
    pixel: { value: 1 / 192 },
    clock: { value: 0 },
    body: { value: new T.Vector3() },
    radius: { value: 4 },
  };
  function add(geometry, vertexShader, fragmentShader, side = T.FrontSide) {
    const mesh = new T.Mesh(
      geometry,
      new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader, side }),
    );
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }
  add(
    new T.SphereGeometry(500, 48, 32),
    `varying vec3 ray;
    void main(){ray=position-cameraPosition;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    skyFrag,
    T.BackSide,
  );
  const moon = add(
    lunarSurface(),
    `varying vec3 point,local,normalW;
    void main(){
      local=position;
      normalW=normalize(mat3(modelMatrix)*normal);
      point=(modelMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
    }`,
    rockFrag,
  );
  const surface = add(new T.PlaneGeometry(), seaVertex, seaFrag, T.DoubleSide);
  // A surrounding flat skirt reaches the horizon without covering the crater.
  const rim = new T.Shape();
  rim.moveTo(-330, -330);
  rim.lineTo(330, -330);
  rim.lineTo(330, 330);
  rim.lineTo(-330, 330);
  rim.closePath();
  const hole = new T.Path();
  hole.moveTo(-24, -24);
  hole.lineTo(-24, 24);
  hole.lineTo(24, 24);
  hole.lineTo(24, -24);
  hole.closePath();
  rim.holes.push(hole);
  add(new T.ShapeGeometry(rim).rotateX(-Math.PI / 2), seaVertex, seaFrag, T.DoubleSide);

  let texture,
    n,
    angle = 0,
    elevation = 0,
    zoom = 1;
  const spray = mist(scene);
  function resize() {
    renderer.setPixelRatio(Math.min(1.6, devicePixelRatio));
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  resize();
  function reset(size, r, x) {
    spray.reset();
    uniforms.radius.value = r;
    moon.scale.setScalar(r);
    uniforms.body.value.set(x, 11, 0);
    if (size === n) return;
    n = size;
    texture?.dispose();
    texture = new T.DataTexture(new Float32Array(n * n), n, n, T.RedFormat, T.FloatType);
    uniforms.waves.value = texture;
    uniforms.pixel.value = 1 / n;
    surface.geometry.dispose();
    const segments = Math.min(n - 1, 383);
    surface.geometry = new T.PlaneGeometry(48, 48, segments, segments).rotateX(-Math.PI / 2);
  }
  function draw(sea) {
    const data = texture.image.data,
      field = sea.field;
    for (let i = 0; i < data.length; i++) data[i] = field[i] / 65536;
    texture.needsUpdate = true;
    uniforms.clock.value = sea.tick / 120;
    uniforms.body.value.y = sea.y;
    moon.position.copy(uniforms.body.value);
    moon.rotation.y = sea.tick * 0.0013;
    const f = Math.min(1, sea.tick / 180);
    const ease = f * f * (3 - 2 * f);
    const narrow = Math.max(0, 1 - camera.aspect);
    const focus = 5.65 - 4.9 * ease + 1.5 * narrow;
    const range =
      (27 +
        Math.max(0, moon.scale.x - 4) * 1.8 -
        4 * ease +
        Math.max(0, 0.8 - camera.aspect) * 24) *
      zoom;
    const x = moon.position.x * (0.42 + 0.55 * narrow);
    camera.position.set(
      x + range * Math.sin(angle),
      10 + elevation + ease * 2,
      range * Math.cos(angle),
    );
    camera.lookAt(x, focus, 0);
    spray.draw(sea.tick);
    renderer.render(scene, camera);
  }
  return {
    reset,
    draw,
    resize,
    step: (sea) => spray.emit(sea, n, moon.position.x),
    home() {
      angle = elevation = 0;
      zoom = 1;
    },
    rotate(dx, dy) {
      angle -= dx * 0.005;
      elevation = T.MathUtils.clamp(elevation + dy * 0.05, -5, 18);
    },
    zoom(d) {
      zoom = T.MathUtils.clamp(zoom * Math.exp(d * 0.001), 0.65, 1.6);
    },
  };
}

// Visual spray samples actual rising crests. Particles follow ballistic arcs
// and do not add to the height ledger or feed forces into the grid.
function mist(scene) {
  const count = 8000;
  const g = new T.BufferGeometry();
  const a = new T.BufferAttribute(new Float32Array(count * 3), 3);
  const b = new T.BufferAttribute(new Float32Array(count * 4), 4);
  g.setAttribute('position', a);
  g.setAttribute('launch', b);
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { now: { value: 0 } },
    vertexShader: `attribute vec4 launch;
      uniform float now;
      varying float alpha;
      void main(){
        float t=now-launch.w;
        vec3 p=position+t*launch.xyz-vec3(0.,10.*t*t,0.);
        vec4 v=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp((60.+65.*sin(launch.x*5.))/max(1.,-v.z),1.2,9.);
        alpha=.78*smoothstep(.0,.45,p.y)*(1.-smoothstep(.35,1.28,t))*step(0.,t);
      }`,
    fragmentShader: `varying float alpha;
      void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(.79,.96,1.,alpha*(1.-smoothstep(.1,.5,r)));}`,
  });
  const points = new T.Points(g, material);
  points.frustumCulled = false;
  scene.add(points);
  let index, seed, size;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  return {
    reset() {
      index = 0;
      seed = 421;
      size = 0;
      g.setDrawRange(0, 0);
    },
    emit(sea, n, x) {
      const field = sea.field;
      if (sea.tick < 80 || sea.tick > 365) return;
      for (let i = 0; i < 680; i++) {
        const theta = rand() * 6.2832;
        const d = rand() * 10;
        const px = x + d * Math.cos(theta),
          pz = d * Math.sin(theta);
        const id = Math.floor((pz / 48 + 0.5) * n) * n + Math.floor((px / 48 + 0.5) * n);
        const y = field[id] / 65536;
        if (y < 0.65 || rand() > y * 0.46) continue;
        const v = (0.5 + rand()) * (d < 1.6 ? 2 : 5);
        a.setXYZ(index, px, y, pz);
        b.setXYZW(
          index,
          Math.cos(theta) * v,
          rand() * 5 + Math.min(y, 3) * 2.2,
          Math.sin(theta) * v,
          sea.tick / 120,
        );
        index = (index + 1) % count;
        size = Math.min(count, size + 1);
      }
    },
    draw(tick) {
      material.uniforms.now.value = tick / 120;
      g.setDrawRange(0, size);
      a.needsUpdate = b.needsUpdate = true;
    },
  };
}
