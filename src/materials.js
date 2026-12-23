import * as T from 'three';

// The warp and weft alternate every cell. Texture coordinates belong to
// the rest mesh so moving the wet fabric never slides the weave across it.
function weave() {
  const size = 256,
    data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const x = i % size,
      y = Math.floor(i / size);
    const warp = (Math.floor(x / 8) + Math.floor(y / 8)) % 2;
    const t = warp ? x : y,
      u = warp ? y : x;
    const a = Math.sin((((t % 8) + 0.5) * Math.PI) / 8);
    const c = 115 + 105 * a + 14 * Math.sin(u * 2.45 + t) + 18 * warp;
    data[i * 4] = c;
    data[i * 4 + 1] = c;
    data[i * 4 + 2] = c;
    data[i * 4 + 3] = 255;
  }
  const map = new T.DataTexture(data, size, size);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.set(10, 8);
  map.generateMipmaps = true;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipMapLinearFilter;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}

export function silk(scene, sim) {
  const { nx, nz, cloth } = sim;
  const geom = new T.PlaneGeometry(1, 1, nx - 1, nz - 1);
  const pos = geom.attributes.position;
  const colors = new T.BufferAttribute(new Float32Array(cloth * 3), 3);
  geom.setAttribute('color', colors);
  const map = weave();
  const material = new T.MeshPhysicalMaterial({
    color: 0xffffff,
    side: T.DoubleSide,
    vertexColors: true,
    map,
    bumpMap: map,
    bumpScale: 0.001,
    sheen: 0.85,
    sheenColor: 0x2c9188,
    sheenRoughness: 0.5,
    roughness: 0.49,
  });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      vec2 rest=vMapUv/vec2(10.,8.);
      vec2 border=min(rest,1.-rest)*vec2(5.08,3.95);
      float edge=min(border.x,border.y);
      float along=border.x<border.y?rest.y*3.95:rest.x*5.08;
      float threads=sin(rest.x*970.)*sin(rest.y*880.);
      float fade=1.-smoothstep(.001,.004,max(fwidth(rest.x),fwidth(rest.y)));
      diffuseColor.rgb*=1.+.126*threads*fade;
      float hem=1.-smoothstep(.074,.082,edge);
      float stitch=(1.-smoothstep(.004,.009,abs(edge-.051)))*smoothstep(.11,.23,abs(fract(along*18.)-.5));
      float trim=1.-smoothstep(.003,.010,abs(edge-.089));
      diffuseColor.rgb*=1.-0.44*hem;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.53,.75,.61),.68*stitch+.38*trim);
    `,
    );
  };
  const clothMesh = new T.Mesh(geom, material);
  clothMesh.frustumCulled = false;
  clothMesh.castShadow = clothMesh.receiveShadow = true;
  scene.add(clothMesh);
  const edge = [];
  for (let i = 0; i < nx - 1; i++) edge.push(i);
  for (let i = 0; i < nz - 1; i++) edge.push((i + 1) * nx - 1);
  for (let i = 0; i < nx - 1; i++) edge.push(cloth - 1 - i);
  for (let i = 0; i < nz - 1; i++) edge.push((nz - 1 - i) * nx);
  edge.push(0);
  const hem = tubes(
    scene,
    1,
    edge.length,
    6,
    new T.MeshStandardMaterial({ color: 0x10696d, roughness: 0.66 }),
    0.014,
  );
  return {
    clothMesh,
    update(data) {
      for (let i = 0; i < cloth; i++) {
        const j = i * 4;
        pos.setXYZ(i, data[j], data[j + 1], data[j + 2]);
        const wet = data[j + 3],
          light = 1 - 0.58 * wet,
          t = (i % nx) / nx;
        colors.setXYZ(i, 0.005 * light, (0.045 + 0.046 * t) * light, (0.068 + 0.042 * t) * light);
      }
      hem((_, j, p) => p.fromArray(data, 4 * edge[j]));
      colors.needsUpdate = true;
      pos.needsUpdate = true;
      geom.computeVertexNormals();
    },
  };
}

// Parallel-transport a frame along each moving centreline. Reuse the
// buffers and the previous ring's axis to avoid discontinuities at bends.
function tubes(scene, count, points, sides, mat, radius, shades) {
  const geom = new T.BufferGeometry();
  const verts = count * points * sides;
  const attr = () => new T.BufferAttribute(new Float32Array(verts * 3), 3);
  const pos = attr(),
    normal = attr(),
    color = attr();
  const indices = [];
  const sin = [],
    cos = [];
  for (let k = 0; k < sides; k++) {
    sin.push(Math.sin((Math.PI * 2 * k) / sides));
    cos.push(Math.cos((Math.PI * 2 * k) / sides));
  }
  for (let i = 0; i < count; i++)
    for (let j = 0; j < points; j++)
      for (let k = 0; k < sides; k++) {
        const start = (i * points + j) * sides;
        const a = start + k,
          b = start + ((k + 1) % sides);
        if (j + 1 < points) indices.push(a, b, a + sides, b, b + sides, a + sides);
        if (shades) {
          const c = shades[i % shades.length];
          color.setXYZ(a, c.r, c.g, c.b);
        }
      }
  geom.setAttribute('position', pos);
  geom.setAttribute('normal', normal);
  if (shades) geom.setAttribute('color', color);
  geom.setIndex(indices);
  const mesh = new T.Mesh(geom, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
  const axis = new T.Vector3(),
    tangent = axis.clone(),
    side = axis.clone(),
    n = axis.clone();
  const centers = Array.from({ length: points }, () => new T.Vector3());
  return (point) => {
    for (let i = 0; i < count; i++) {
      for (let j = 0; j < points; j++) point(i, j, centers[j]);
      axis.set(0, 1, 0);
      for (let j = 0; j < points; j++) {
        const c = centers[j];
        tangent
          .subVectors(centers[Math.min(points - 1, j + 1)], centers[Math.max(0, j - 1)])
          .normalize();
        if (Math.abs(tangent.dot(axis)) > 0.999) axis.set(1, 0, 0);
        side.crossVectors(tangent, axis).normalize();
        axis.crossVectors(side, tangent);
        const r = radius * (shades ? Math.min(1, 0.15 + (points - 1 - j) * 0.11) : 1);
        for (let k = 0; k < sides; k++) {
          n.copy(axis).multiplyScalar(cos[k]).addScaledVector(side, sin[k]);
          const ix = (i * points + j) * sides + k;
          pos.setXYZ(ix, c.x + r * n.x, c.y + r * n.y, c.z + r * n.z);
          normal.setXYZ(ix, n.x, n.y, n.z);
        }
      }
    }
    pos.needsUpdate = normal.needsUpdate = true;
  };
}

export function hair(scene, sim) {
  const fibers = 8;
  const shades = [0xcb642a, 0x793216, 0xf0a555, 0xbc4d19, 0x9c4017, 0xebb060, 0x57210d, 0xff9944].map(
    (c) => new T.Color(c),
  );
  const update = tubes(
    scene,
    sim.strands * fibers,
    sim.points,
    5,
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.32 }),
    0.0075,
    shades,
  );
  // Fine fibres follow the simulated guides. Their offsets depend only on
  // the rest coordinate, never the clock.
  const offsets = [];
  for (let i = 0; i < sim.strands * fibers; i++) {
    const angle = i * 2.4;
    const r = i % fibers === 0 ? 0.054 : 0.021;
    offsets.push(
      Array.from(
        { length: sim.points },
        (_, j) =>
          new T.Vector3(
            0.009 * Math.cos(angle + j * 0.4),
            r * Math.cos(angle + j * 0.17),
            r * Math.sin(angle + j * 0.18) + 0.023 * Math.sin(i + j * 0.48),
          ),
      ),
    );
  }
  return (data) =>
    update((i, j, p) => {
      const a = sim.cloth + Math.floor(i / fibers) * sim.points + j;
      p.fromArray(data, 4 * a).add(offsets[i][j]);
    });
}
