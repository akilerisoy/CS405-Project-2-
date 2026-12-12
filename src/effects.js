import * as THREE from 'three/webgpu';
import { vec3 } from 'three/tsl';
import { CONFIG } from './config.js';

// laser bolts
export function makeLasers(scene) {
  const geometry = new THREE.BoxGeometry(0.22, 0.22, 9); // a 9 m long streak
  const material = new THREE.MeshBasicNodeMaterial(); // no lighting, the laser is light itself
  material.colorNode = vec3(0.3, 1.0, 4.0); // bright blue, above 1 so bloom catches it
  const bolts = [];
  for (let i = 0; i < 40; i++) { // make all 40 now, never during the game
    const mesh = new THREE.Mesh(geometry, material);
    mesh.visible = false; scene.add(mesh); // hidden until fired
    const bolt = { mesh, active: false, age: 0, previous: new THREE.Vector3(), velocity: new THREE.Vector3() };
    bolt.kill = () => { bolt.active = false; mesh.visible = false; }; // back into the pool
    bolts.push(bolt);
  }
  let cooldown = 0, nextGun = 0; // time until the next shot is allowed, which gun fires next
  return {
    bolts,
    // fire from the two guns at the front, if the fire rate allows it
    // the laser starts at the real gun tip and flies where the nose points, so it tilts with the ship
    tryFire(ship, shipVelocity) {
      if (cooldown > 0) return false; // too soon: limited fire rate
      const bolt = bolts.find(b => !b.active); // a free bolt from the pool
      if (!bolt) return false; // all 40 are flying
      cooldown = CONFIG.fireInterval; // wait this long before the next shot
      const gun = ship.guns[nextGun++ % 2]; // left gun, right gun, left gun...
      ship.root.updateMatrixWorld(); // make sure the ship's tilt from this frame is used
      gun.localToWorld(bolt.mesh.position.set(0, 0, -0.6)); // the gun tip (front end of the gun) in world space
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(ship.body.getWorldQuaternion(new THREE.Quaternion())); // where the nose points now
      bolt.previous.copy(bolt.mesh.position);
      bolt.velocity.copy(forward).multiplyScalar(CONFIG.laserSpeed).add(shipVelocity); // laser speed along the nose + the ship's own speed
      bolt.mesh.lookAt(bolt.previous.clone().add(bolt.velocity)); // turn the long box to point where it flies
      bolt.active = true; bolt.age = 0; bolt.mesh.visible = true;
      return true;
    },
    // every frame: move the bolts. previous -> new position is the segment the hit test uses
    update(dt) {
      cooldown = Math.max(0, cooldown - dt); // count down to the next allowed shot
      for (const b of bolts) {
        if (!b.active) continue;
        b.previous.copy(b.mesh.position); // remember where it was
        b.mesh.position.addScaledVector(b.velocity, dt); // move: speed × dt
        b.age += dt;
        if (b.age > CONFIG.laserLife) b.kill(); // too old: back into the pool
      }
    },
    reset() { cooldown = 0; bolts.forEach(b => b.kill()); }, // restart: no bolts flying
  };
}

// explosions, particle effects
export function makeExplosions(scene, glowTexture) {
  const maxFragments = 900;
  const fragmentGeometry = new THREE.TetrahedronGeometry(0.7); // a small pyramid
  const fragmentMaterial = new THREE.MeshBasicNodeMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }); // glowing, adds light
  fragmentMaterial.colorNode = vec3(2.0, 0.85, 0.3); // hot orange, above 1 so bloom catches it (the instance color fades it)
  const fragments = new THREE.InstancedMesh(fragmentGeometry, fragmentMaterial, maxFragments); // all fragments in one draw call
  fragments.instanceMatrix.setUsage(THREE.DynamicDrawUsage); // matrices change every frame
  fragments.frustumCulled = false;
  const black = new THREE.Color(0, 0, 0);
  for (let i = 0; i < maxFragments; i++) fragments.setColorAt(i, black); // black = invisible with additive blending
  scene.add(fragments);
  const parts = Array.from({ length: maxFragments }, () => ({ // game data for each fragment
    life: 0, maxLife: 1, position: new THREE.Vector3(), velocity: new THREE.Vector3(),
    axis: new THREE.Vector3(1, 0, 0), angle: 0, size: 1 }));
  let nextPart = 0; // the next fragment to reuse (the oldest)

  // flashes
  const flashes = [];
  for (let i = 0; i < 12; i++) {
    const material = new THREE.SpriteNodeMaterial({ map: glowTexture, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }); //sprite 
    material.color = new THREE.Color(2.2, 1.2, 0.6); // orange tint, above 1 so bloom catches it
    const sprite = new THREE.Sprite(material);// Sprite
    sprite.visible = false; scene.add(sprite);
    flashes.push({ sprite, life: 0, size: 1 });
  }

  const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), colour = new THREE.Color();
  return {
    // an explosion at position p, for an asteroid of radius r moving with velocity v
    spawn(p, r, v = new THREE.Vector3()) {  //throws the fragments outwards and they fade
      const n = Math.min(80, 20 + Math.round(r * 5)); // bigger asteroid equals more fragments
      for (let k = 0; k < n; k++) {
        const part = parts[nextPart]; nextPart = (nextPart + 1) % maxFragments; // reuse the oldest fragment
        const dir = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize(); // random direction
        part.position.copy(p).addScaledVector(dir, Math.random() * r * 0.6); // start inside the asteroid
        part.velocity.copy(dir).multiplyScalar(8 + Math.random() * 22 + r * 2).add(v); // fly outwards
        part.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(); // spin axis
        part.angle = Math.random() * 6; part.size = 0.25 + Math.random() * r * 0.07;
        part.maxLife = part.life = 0.8 + Math.random() * 0.9; // lives 0.8 - 1.7 seconds
      }
      const f = flashes.find(x => x.life <= 0) || flashes[0]; // a free flash
      f.life = 0.45; f.size = r * 3; f.sprite.position.copy(p); f.sprite.visible = true;
    },
    // every frame: move, spin, shrink and fade the fragments, grow and fade the flashes
    update(dt) {
      parts.forEach((part, i) => {
        if (part.life <= 0) { fragments.setMatrixAt(i, matrix.makeScale(0, 0, 0)); return; } // dead: size 0
        part.life -= dt;
        part.position.addScaledVector(part.velocity, dt); // fly
        part.angle += dt * 6; // spin
        const k = Math.max(0, part.life / part.maxLife); // 1 when born, 0 when dead
        q.setFromAxisAngle(part.axis, part.angle);
        matrix.compose(part.position, q, s.setScalar(part.size * (0.4 + 0.6 * k))); // shrinks as it dies
        fragments.setMatrixAt(i, matrix);
        fragments.setColorAt(i, colour.setRGB(k * k, k * k, k * k)); // fades to black (= invisible)
      });
      fragments.instanceMatrix.needsUpdate = true; // send to the GPU
      fragments.instanceColor.needsUpdate = true;
      for (const f of flashes) {
        if (f.life <= 0) { f.sprite.visible = false; continue; }
        f.life -= dt;
        const k = Math.max(0, f.life / 0.45); // 1 → 0 over 0.45 s
        f.sprite.scale.setScalar(f.size * (1.4 - k)); // grows
        f.sprite.material.opacity = k; // fades
      }
    },
    reset() { parts.forEach(p => { p.life = 0; }); flashes.forEach(f => { f.life = 0; f.sprite.visible = false; }); }, // restart: clear all
  };
}