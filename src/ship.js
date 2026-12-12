import * as THREE from 'three/webgpu';
import { vec3 } from 'three/tsl';

// root (position) -> body (banks when steering) -> hull -> wing -> engine -> flame (animated), hull -> guns, canopy
// ship flies towards -z, y is up, +x is right
export function makeShip(textures, skyEnv) {
  const root = new THREE.Group(); // moves the whole ship, main.js moves this
  const body = new THREE.Group(); root.add(body); // tilts the ship when steering

  // materials
  const hullMat = new THREE.MeshStandardNodeMaterial({ // the hull: lit metal
    map: textures.hull, // color picture (T1)
    emissiveMap: textures.hullLights, // where the hull glows (T6)
    emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 3, // glow strength, above 1 so bloom catches it
    metalness: 0.7, roughness: 0.3, // shiny metal
    envMap: skyEnv, envMapIntensity: 1.2, // reflects the nebula, Environment mapping
  });
  const engineMat = new THREE.MeshStandardNodeMaterial({ // the engines: dark metal, also reflects the sky
    color: 0x4a4f5c, metalness: 0.9, roughness: 0.35, envMap: skyEnv }); // Enviroment mapping
  const canopyMat = new THREE.MeshPhysicalNodeMaterial({ // the cockpit glass: a dark mirror
    color: 0x1b2a4a, metalness: 1, roughness: 0.04, clearcoat: 1, envMap: skyEnv, envMapIntensity: 1.5 }); // Enviroment mapping
  const flameMat = new THREE.MeshBasicNodeMaterial({ // the flame: no lighting, it is light itself
    alphaMap: textures.flameAlpha, // how see through the flame is (T6)
    transparent: true, depthWrite: false, // see through, does not hide things behind it
    blending: THREE.AdditiveBlending, // adds light on top: looks like a glow
    side: THREE.DoubleSide, // visible from inside and outside
  });
  flameMat.colorNode = vec3(0.35, 0.75, 1.9); // blue-white, above 1 so bloom catches it

  // the ship is a T seen from above: the hull is the | , the wings are the - at the back
  // hull: a long box, 0.9 wide, 0.55 tall, 5 long (front end at z = -2.5, back end at z = 2.5)
  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 5), hullMat);
  body.add(hull);

  // canopy: a half sphere on top, at the back of the hull
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.4, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), canopyMat); // top half of a sphere only
  canopy.scale.set(1, 0.8, 2.0); // squashed and long
  canopy.position.set(0, 0.27, 1.5); // on top of the hull, near the back
  hull.add(canopy);

  // guns: two thin tubes sticking out of the front of the hull, the lasers come out of their tips
  const gunGeometry = new THREE.CylinderGeometry(0.07, 0.07, 1.2, 12);
  gunGeometry.rotateX(Math.PI / 2); // cylinder from standing up to lying along z
  const guns = [];
  for (const side of [-1, 1]) { // -1 left, 1 right
    const gun = new THREE.Mesh(gunGeometry, engineMat);
    gun.position.set(side * 0.3, 0, -3.0); // half inside the hull, tip at z = -3.6
    hull.add(gun);
    guns.push(gun);
  }

  // wings, each with an engine and a flame
  const wings = [], engines = [], flames = [];
  const flameLength = 2.2;
  for (const side of [-1, 1]) { // -1 left, 1 right
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 1.2), hullMat); // 2.2 wide, flat, straight (no sweep)
    wing.position.set(side * 1.55, 0, 1.9); // right next to the hull (0.45 + 1.1), at its back end
    hull.add(wing);

    const engineGeometry = new THREE.CylinderGeometry(0.3, 0.36, 1.7, 24);
    engineGeometry.rotateX(Math.PI / 2); // cylinder from standing up to lying along z
    const engine = new THREE.Mesh(engineGeometry, engineMat);
    engine.position.set(side * 1.1, 0, 0); // position inside the wing: at the wing tip
    wing.add(engine);

    const flameGeometry = new THREE.ConeGeometry(0.22, flameLength, 20, 1, true); // open cone
    flameGeometry.rotateX(Math.PI / 2); // cone tip from +y to +z (backwards)
    flameGeometry.translate(0, 0, flameLength / 2); // base at 0, so scaling z makes it longer from the engine
    const flame = new THREE.Mesh(flameGeometry, flameMat);
    flame.position.z = 0.85; // position inside the engine: at its back end
    engine.add(flame);

    wings.push(wing); engines.push(engine); flames.push(flame);
  }

  return {
    root, body, hull, wings, engines, flames, canopy, guns,
    // every frame: tilt the body, flicker the flames
    // time: game time, speedFraction: 0 slowest 1 fastest, vx vy: steering speed
    update(time, speedFraction, vx, vy, steerSpeed) {
      body.rotation.z = -vx / steerSpeed * 0.6; // bank: moving right, right wing down
      body.rotation.x = vy / steerSpeed * 0.25; // pitch: moving up, nose up
      body.rotation.y = -vx / steerSpeed * 0.2; // yaw: moving right, nose turns right
      flames.forEach((f, i) => { // the animated part (S1)
        const flicker = 0.85 + 0.15 * Math.sin(time * 40 + i * 2.1) * Math.sin(time * 23 + i); // two fast waves = flicker
        f.scale.set(1, 1, (0.5 + 0.8 * speedFraction) * flicker); // longer when faster
      });
    },
  };
}