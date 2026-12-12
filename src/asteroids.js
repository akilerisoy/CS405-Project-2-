import * as THREE from 'three/webgpu';
import { texture, uv, instancedBufferAttribute, normalMap } from 'three/tsl';
import { rng, noise3, fbm } from './randomness.js';
import { CONFIG } from './config.js';

// one lumpy rock shape, shared by every asteroid
function makeRockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 5); // a round ball made of ~720 triangles, has uv already
  const n = noise3(41), p = g.attributes.position; // noise for the bumps, the list of corner positions
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { // for each corner
    v.fromBufferAttribute(p, i); // read the corner, a point on the ball
    const bump = fbm(n, v.x * 1.3 + 5, v.y * 1.3, v.z * 1.3, 4); // same point = same bump, so no cracks
    v.multiplyScalar(0.72 + 0.55 * bump); // push it in or out
    p.setXYZ(i, v.x, v.y, v.z); // write it back
  }

  // smooth shading: corners at the same place get the same normal (average of their triangles)
  g.computeVertexNormals(); // first: one flat normal per triangle
  const nrm = g.attributes.normal, sum = new Map();
  const key = i => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`; // a name for a position
  for (let i = 0; i < p.count; i++) { // add up the normals of corners at the same place
    const k = key(i), s = sum.get(k) || new THREE.Vector3();
    s.x += nrm.getX(i); s.y += nrm.getY(i); s.z += nrm.getZ(i); sum.set(k, s);
  }
  for (let i = 0; i < p.count; i++) { // give every corner the averaged normal
    const s = sum.get(key(i)).clone().normalize();
    nrm.setXYZ(i, s.x, s.y, s.z);
  }
  g.computeBoundingSphere();
  return g;
}
const ROCK_EXTENT = 1.27; // the furthest a corner can be pushed out (0.72 + 0.55): the rock's radius at size 1

export function makeAsteroids(textures) {
  const count = CONFIG.asteroidCount;
  const geometry = makeRockGeometry();

  // per-instance texture offset: 2 numbers per asteroid, so each shows a different part of the rock picture
  const uvOffsets = new Float32Array(count * 2);
  const offsetAttribute = new THREE.InstancedBufferAttribute(uvOffsets, 2);
  const shiftedUV = uv().add(instancedBufferAttribute(offsetAttribute)); // each rock has different texture offset, Instancing

  // material: rock color + crater normal map, both read at the shifted uv
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 }); // rough, not metal
  material.colorNode = texture(textures.rock, shiftedUV); // color picture (T1), the instance color multiplies it
  material.normalNode = normalMap(texture(textures.rockNormal, shiftedUV), new THREE.Vector2(1.2, 1.2)); // craters (T4)

  const mesh = new THREE.InstancedMesh(geometry, material, count); // one mesh, count copies, 3.3 Instancing technique
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); // matrices change every frame
  mesh.frustumCulled = false; // asteroids are spread over 5 km, never skip the whole set

  const rocks = []; // game data for each asteroid (position, speed, spin, size, alive)
  const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const palette = [[0.80, 0.74, 0.68], [0.62, 0.58, 0.54], [0.86, 0.60, 0.44], [0.58, 0.64, 0.78], [0.74, 0.56, 0.70]]; // rock colors

  // build the whole field. At the start and on restart (R): same seed = same field
  function reset() {
    const random = rng(2026);
    rocks.length = 0; // empty the list
    const end = -(CONFIG.planetDistance - CONFIG.planetRadius * CONFIG.winFactor) + 150; // last asteroid, 150 m before the finish
    for (let i = 0; i < count; i++) {
      const z = CONFIG.asteroidStartZ + (end - CONFIG.asteroidStartZ) * (i + random() * 0.8) / count; // spread along the route
      const spread = random() < 0.35 ? 10 : 1; // a third near the centre line, the rest anywhere
      const fx = (random() * 2 - 1) / spread, fy = (random() * 2 - 1) / spread; // where across the corridor: -1 left/bottom edge, 1 right/top edge
      const big = random() < 0.12; // a few big ones
      const base = big ? 9 + random() * 6 : 2.2 + random() * 4.5; // size
      const scale = new THREE.Vector3(base * (0.75 + random() * 0.5), base * (0.75 + random() * 0.5), base * (0.75 + random() * 0.5)); // stretched differently in x y z
      const radius = Math.max(scale.x, scale.y, scale.z) * ROCK_EXTENT * 0.85; // bounding sphere for collisions
      const x = fx * (CONFIG.corridorX - radius), y = fy * (CONFIG.corridorY - radius); // the whole rock inside the corridor, not only its centre
      const drifting = random() < 0.4; // 40% drift sideways
      rocks.push({
        position: new THREE.Vector3(x, y, z),
        velocity: drifting ? new THREE.Vector3(random() * 2 - 1, (random() * 2 - 1) * 0.6, 0).normalize().multiplyScalar(3 + random() * 7)
                           : new THREE.Vector3(), // 3-10 m/s sideways, or still
        axis: new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), // tumbling axis
        angle: random() * Math.PI * 2, // starting rotation
        spin: (0.2 + random() * 0.9) * (random() < 0.5 ? -1 : 1), // tumbling speed, radians per second
        scale,
        radius,
        alive: true,
      });
      const c = palette[Math.floor(random() * palette.length)], shade = 0.8 + random() * 0.4; // pick a color, a bit lighter or darker
      mesh.setColorAt(i, new THREE.Color(c[0] * shade, c[1] * shade, c[2] * shade)); // each rock gets different color
      uvOffsets[i * 2] = random(); uvOffsets[i * 2 + 1] = random(); // perinstance texture offset
    }
    mesh.instanceColor.needsUpdate = true; // send the new colors to the GPU
    offsetAttribute.needsUpdate = true; // send the new offsets to the GPU
    writeMatrices();
  }

  // game data to GPU: one matrix per asteroid
  function writeMatrices() {
    rocks.forEach((r, i) => {
      if (!r.alive) { mesh.setMatrixAt(i, zero); return; } // destroyed rock gets size 0, no rebuilding the mesh, Instancing
      q.setFromAxisAngle(r.axis, r.angle); // rotation from axis + angle
      matrix.compose(r.position, q, r.scale); // model matrix = T · R · S
      mesh.setMatrixAt(i, matrix); // gives each rock its own position
    });
    mesh.instanceMatrix.needsUpdate = true; // send the matrices to the GPU
  }

  // every frame: tumble, drift, bounce back into the corridor (speed × dt, same at 60 and 144 Hz)
  function update(dt) {
    if (dt === 0) return; // paused: nothing moves
    
    for (const r of rocks) {
      if (!r.alive) continue;
      r.angle += r.spin * dt; // tumble
      r.position.addScaledVector(r.velocity, dt); // drift
      const limitX = CONFIG.corridorX - r.radius, limitY = CONFIG.corridorY - r.radius; // the rock's edge touches the corridor wall here
      if (Math.abs(r.position.x) > limitX) { r.position.x = Math.sign(r.position.x) * limitX; r.velocity.x *= -1; } // put it back on the wall and bounce
      if (Math.abs(r.position.y) > limitY) { r.position.y = Math.sign(r.position.y) * limitY; r.velocity.y *= -1; }
    }
    writeMatrices();
  }

  function destroy(i) { rocks[i].alive = false; } // hit by laser or ship: gone

  reset();
  return { mesh, rocks, reset, update, destroy };
}