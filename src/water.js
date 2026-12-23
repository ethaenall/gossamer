import * as T from 'three';

// Reconstruct the surface from the live particle depths. No fluid mesh or
// animation is stored. A bilateral filter joins neighbours without bridging
// large depth discontinuities between a falling drop and the pool behind it.
const quadVertex = `
varying vec2 uv0;
void main(){ uv0=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const depthVertex = `
uniform float pixels;
attribute float speed;
varying float stretch;
varying float distanceToEye;
void main(){
  vec4 view=modelViewMatrix*vec4(position,1.);
  distanceToEye=-view.z;
  gl_Position=projectionMatrix*view;
  stretch=1.+speed*9.;
  gl_PointSize=stretch*0.202*pixels*projectionMatrix[1][1]/(2.*distanceToEye);
}`;
const depthFragment = `
varying float distanceToEye;
varying float stretch;
uniform float nearPlane;
uniform float farPlane;
void main(){
  vec2 p=2.*gl_PointCoord-1.;
  p.x*=stretch;
  float r2=dot(p,p);
  if(r2>=1.) discard;
  float d=distanceToEye-0.101*sqrt(1.-r2);
  gl_FragDepth=farPlane*(d-nearPlane)/(d*(farPlane-nearPlane));
  gl_FragColor=vec4(d,0.,0.,1.);
}`;
const bilateral = `
varying vec2 uv0;
uniform sampler2D surface;
uniform vec2 axis;
void main(){
  float z=texture2D(surface,uv0).r;
  if(z==0.) {gl_FragColor=vec4(0.);return;}
  float total=0., weight=0.;
  for(int i=-5;i<=5;i++){
    float x=float(i);
    float d=texture2D(surface,uv0+x*axis).r;
    float w=exp(-0.071*x*x-16.*(d-z)*(d-z));
    total+=w*d;
    weight+=w;
  }
  gl_FragColor=vec4(total/weight,0.,0.,1.);
}`;
const shade = `
varying vec2 uv0;
uniform sampler2D sceneColor;
uniform sampler2D sceneDepth;
uniform sampler2D surface;
uniform vec2 pixel;
uniform vec2 scale;
uniform float nearPlane;
uniform float farPlane;
vec3 view(vec2 uv,float d){ return vec3((2.*uv-1.)*scale*d,-d); }
vec3 slope(vec2 axis,vec3 center){
  vec2 u=uv0+axis, v=uv0-axis;
  vec3 a=view(u,texture2D(surface,u).r)-center;
  vec3 b=center-view(v,texture2D(surface,v).r);
  if(max(abs(a.z),abs(b.z))<.075) return (a+b)*.5;
  return abs(a.z)<abs(b.z)?a:b;
}
float studio(vec3 r, vec3 dir, float power){
  return pow(max(0.,dot(r,normalize(dir))),power);
}
void main(){
  float z=texture2D(surface,uv0).r;
  float raw=texture2D(sceneDepth,uv0).r;
  float bg=nearPlane*farPlane/(farPlane-raw*(farPlane-nearPlane));
  vec3 color=texture2D(sceneColor,uv0).rgb;
  if(z>0. && z<bg){
    vec3 pos=view(uv0,z);
    vec3 n=normalize(cross(slope(vec2(pixel.x,0.),pos),slope(vec2(0.,pixel.y),pos)));
    vec3 eye=-normalize(pos), r=reflect(-eye,n);
    float ndv=clamp(dot(n,eye),0.,1.);
    float f=0.07+0.87*pow(1.-ndv,3.);
    float depth=min(bg-z,0.48);
    float softbox=exp(-20.*abs(r.x+.36*r.y-.25))*0.19;
    float edge=pow(1.-ndv,2.);
    vec2 offset=-n.xy*vec2(scale.y/scale.x,1.)*(0.008+depth*0.023);
    vec3 transmitted=(texture2D(sceneColor,uv0+offset).rgb+texture2D(sceneColor,uv0+offset*.89).rgb)*.5;
    vec3 tint=mix(vec3(0.004,0.031,0.048),vec3(0.018,0.165,0.226),ndv);
    transmitted=mix(transmitted*vec3(0.83,1.,1.09),tint,0.24+0.12*depth);
    vec3 reflection=mix(vec3(0.010,0.042,0.063),vec3(0.16,0.31,0.39),smoothstep(0.04,0.72,r.y));
    float stripe=exp(-290.*pow(abs(r.y+0.31*r.x-0.58),2.));
    float light=studio(r,vec3(-0.68,0.65,0.41),55.)+studio(r,vec3(0.96,0.06,-0.2),80.);
    color=mix(transmitted,reflection,f)+vec3(0.83,0.98,1.)*(light*1.9+stripe*0.33+0.18*exp(-650.*pow(abs(r.x-.23*r.y+.68),2.)));
    color+=vec3(.65,.9,1.)*(softbox+.20*edge);
    color+=vec3(.22,.66,.94)*smoothstep(.56,1.,r.y)*.22;
    color+=vec3(0.17,0.65,0.97)*studio(r,vec3(0.05,-1.,-0.32),20.)*0.35;
  }
  gl_FragColor=vec4(color,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const uniform = (value) => ({ value });
export function waterPass(renderer, camera, capacity) {
  const scene = new T.Scene(),
    fluid = new T.Scene();
  const screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  scene.add(quad);
  const target = (depthBuffer = false, type = T.FloatType) =>
    new T.WebGLRenderTarget(1, 1, {
      type,
      format: type === T.FloatType ? T.RedFormat : T.RGBAFormat,
      depthBuffer,
      minFilter: T.NearestFilter,
      magFilter: T.NearestFilter,
    });
  const color = target(true, T.HalfFloatType),
    front = target(true),
    tmp = target(),
    blurred = target();
  color.depthTexture = new T.DepthTexture(1, 1);
  const points = new T.BufferGeometry();
  const position = new T.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(T.DynamicDrawUsage);
  points.setAttribute('position', position);
  const speed = new T.BufferAttribute(new Float32Array(capacity), 1).setUsage(T.DynamicDrawUsage);
  points.setAttribute('speed', speed);
  const planes = { nearPlane: uniform(camera.near), farPlane: uniform(camera.far) };
  const pixels = uniform(1),
    axis = uniform(new T.Vector2()),
    pixel = uniform(new T.Vector2());
  const scale = uniform(new T.Vector2()),
    surface = uniform(null);
  const droplets = new T.Points(
    points,
    new T.ShaderMaterial({
      uniforms: { ...planes, pixels },
      vertexShader: depthVertex,
      fragmentShader: depthFragment,
    }),
  );
  droplets.frustumCulled = false;
  fluid.add(droplets);
  const blur = new T.ShaderMaterial({
    uniforms: { surface, axis },
    vertexShader: quadVertex,
    fragmentShader: bilateral,
  });
  const finish = new T.ShaderMaterial({
    uniforms: {
      ...planes,
      scale,
      pixel,
      surface,
      sceneColor: uniform(color.texture),
      sceneDepth: uniform(color.depthTexture),
    },
    vertexShader: quadVertex,
    fragmentShader: shade,
  });
  return (world, data, start, count) => {
    const { width: w, height: h } = renderer.domElement;
    for (const rt of [color, front, tmp, blurred]) rt.setSize(w, h);
    pixels.value = h;
    planes.farPlane.value = camera.far;
    pixel.value.set(1 / w, 1 / h);
    scale.value.set(1 / camera.projectionMatrix.elements[0], 1 / camera.projectionMatrix.elements[5]);
    for (let i = 0; i < count; i++) {
      const off = (i + start) * 4;
      position.setXYZ(i, data[off], data[off + 1], data[off + 2]);
      speed.setX(i, data[off + 3]);
    }
    points.setDrawRange(0, count);
    position.needsUpdate = speed.needsUpdate = true;
    renderer.setRenderTarget(color);
    renderer.render(world, camera);
    renderer.setRenderTarget(front);
    renderer.render(fluid, camera);
    let current = front;
    if (count > 0) {
      quad.material = blur;
      const radius = Math.min(2.8, Math.max(0.85, h / 400));
      for (let i = 0; i < 4; i++) {
        surface.value = current.texture;
        const k = radius * (i < 2 ? 1 : 0.62);
        axis.value.set(i % 2 ? 0 : k / w, i % 2 ? k / h : 0);
        current = i % 2 ? blurred : tmp;
        renderer.setRenderTarget(current);
        renderer.render(scene, screen);
      }
    }
    surface.value = current.texture;
    quad.material = finish;
    renderer.setRenderTarget(null);
    renderer.render(scene, screen);
  };
}
