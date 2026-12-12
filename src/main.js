// builds the scene once, then runs the game loop and the game states
import * as THREE from 'three/webgpu';
import { vec2, atan, asin, fract, select, abs, dFdx, dFdy, texture, positionGeometry } from 'three/tsl';
import { CONFIG, STAR_DIR, PLANET_CENTRE } from './config.js';
import { paintNebulaSky, paintPlanet, paintRock, paintHull, paintFlameAlpha, paintGlow, makeTexture } from './textures.js';
import { makeShip } from './ship.js';
import { makeAsteroids } from './asteroids.js';
import { makeLasers, makeExplosions } from './effects.js';
import { segmentHitsSphere } from './collision.js';
import { CameraDirector } from './cameras.js';
import { makePostProcessing } from './post.js';
import { makeHud } from './hud.js';

// renderer, scene, camera, lights.
const renderer = new THREE.WebGPURenderer({ antialias: true });
await renderer.init(); // ask the browser for the GPU
document.body.prepend(renderer.domElement); // canvas into the page, under the HUD
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, CONFIG.near, CONFIG.far); // far reaches the planet
const star = new THREE.DirectionalLight(0xfff2e0, 3.2); // the star is a directional light (S3)
star.position.copy(STAR_DIR).multiplyScalar(1000); // only its direction matters
scene.add(star);
scene.add(new THREE.AmbientLight(0x5a7ac8, 0.22)); // faint fill light so the night side is not pure black

// textures, painted in code (textures.js)
const anisotropy = renderer.getMaxAnisotropy(); // sharpest the GPU allows at steep angles
const rockPictures = paintRock();
const hullPictures = paintHull();
const tex = {
  sky: makeTexture(paintNebulaSky()),
  planet: makeTexture(paintPlanet(), { anisotropy }),
  rock: makeTexture(rockPictures.colour, { repeat: true, anisotropy }),
  rockNormal: makeTexture(rockPictures.normal, { isColour: false, repeat: true }), // data, not color
  hull: makeTexture(hullPictures.colour, { anisotropy }),
  hullLights: makeTexture(hullPictures.emissive),
  flameAlpha: makeTexture(paintFlameAlpha(), { isColour: false }), // data, not color
  glow: makeTexture(paintGlow()),
};

// spherical mapping in TSL (T2). Same as the f1 race step 5 (sphUV)
// a direction d -> (u, v): u = how far around = atan2(z, x) / 2π + ½, v = how high up = asin(y) / π + ½
const sphUV = d => vec2(atan(d.z, d.x).div(2 * Math.PI).add(0.5),
                        asin(d.y.clamp(-1, 1)).div(Math.PI).add(0.5));
// the seam fix. Same as the f1 race step 4 (wrapped)
// where u jumps from 1 back to 0, neighbouring pixels see a huge change in u, the GPU picks the tiniest mipmap: a line
// fix: also make a copy of u shifted by ½ (its jump is on the other side), and per pixel use whichever changes less
function seamless(map, st) {
  const shifted = vec2(fract(st.x.add(0.5)), st.y); // u + ½, wrapped back into 0..1
  const pick = d => select(abs(d(st).x).lessThan(abs(d(shifted).x)), d(st), d(shifted)); // the smaller change
  return texture(map, st).grad(pick(dFdx), pick(dFdy)); // read at the real (u, v), mipmap level from the smaller change
}

// the sky sphere (T3): always around the camera, drawn first, never hides anything. Same as the f1 race dome
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(CONFIG.skyRadius, 64, 32),
  new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false })); // seen from inside, no depth
skyDome.material.colorNode = seamless(tex.sky, sphUV(positionGeometry.normalize())).rgb.mul(1.25); // the sky in that direction, a bit brighter
skyDome.renderOrder = -1; // drawn before everything else
skyDome.frustumCulled = false; // never skipped
scene.add(skyDome);
const skyEnv = tex.sky.clone(); // the same picture as a reflection map for the ship, Environment mapping
skyEnv.mapping = THREE.EquirectangularReflectionMapping; // tell three.js it is a latitude longitude picture

// the planet (T2 + S3)
// positionGeometry = the vertex position inside the sphere itself (object space): the map stays glued while the planet turns
const planet = new THREE.Mesh(new THREE.SphereGeometry(CONFIG.planetRadius, 128, 64),
  new THREE.MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0 })); // lit: the star makes the day / night boundary
planet.position.copy(PLANET_CENTRE);
planet.rotation.z = 0.35; // a tilted axis
planet.material.colorNode = seamless(tex.planet, sphUV(positionGeometry.normalize())); // our own spherical mapping, not the sphere's uv
scene.add(planet);

// ship, asteroids, lasers, explosions, post-processing, cameras, HUD
const ship = makeShip({ hull: tex.hull, hullLights: tex.hullLights, flameAlpha: tex.flameAlpha }, skyEnv);
scene.add(ship.root);
const asteroids = makeAsteroids({ rock: tex.rock, rockNormal: tex.rockNormal });
scene.add(asteroids.mesh);
const lasers = makeLasers(scene);
const explosions = makeExplosions(scene, tex.glow);
const post = makePostProcessing(renderer, scene, camera);
const director = new CameraDirector(camera);
director.shipBody = ship.body; // the cockpit view banks with the ship
const hud = makeHud();

// game data
const game = {
  state: 'start', // start, intro, playing, paused, god, returning, gameover, win
  before: 'playing', // where to go back after God mode
  position: ship.root.position, // the SAME vector as the ship: moving this moves the ship on screen
  previous: new THREE.Vector3(), // position last frame (for the swept collision test)
  vx: 0, vy: 0, speed: CONFIG.startSpeed, // sideways, up/down, forward speed
  lives: CONFIG.lives, score: 0, invulnerable: 0, time: 0, runTime: 0, flash: 0,
};
// restart (R) without reloading: put everything back
function resetRun() {
  game.position.set(0, 0, 0); game.previous.set(0, 0, 0);
  game.vx = game.vy = 0; game.speed = CONFIG.startSpeed;
  game.lives = CONFIG.lives; game.score = 0; game.invulnerable = 0; game.time = 0; game.runTime = 0; game.flash = 0;
  ship.root.visible = true;
  asteroids.reset(); lasers.reset(); explosions.reset(); // same field again (same seed)
  director.startIntro();
  director.apply(game.position, 0);
  game.state = 'intro';
}
director.startIntro(); director.apply(game.position, 0); // the start screen shows the intro's first view

// input: keys and mouse. Same as the f1 race run() (lib.js)
const key = {}; // which keys are held down
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  key[k] = true; key[e.code] = true;
  if (e.code === 'Space' || e.key.startsWith('Arrow')) e.preventDefault(); // do not scroll the page
  if (e.repeat) return; // holding a key: only the first press changes the state
  const s = game.state;
  if (s === 'start' && (e.code === 'Enter' || e.code === 'Space')) resetRun(); // start
  else if (k === 'r' && s !== 'start' && s !== 'god' && s !== 'returning') resetRun(); // restart
  else if (k === 'p' && (s === 'playing' || s === 'paused')) game.state = s === 'playing' ? 'paused' : 'playing'; // pause
  else if (k === 'g' && (s === 'playing' || s === 'paused')) { game.before = s; game.state = 'god'; director.startFree(); } // God mode on
  else if (k === 'g' && s === 'god') { game.state = 'returning'; director.startReturn(game.position); } // God mode off: fly back
  else if (k === 'c' && s === 'playing') director.toggleView(); // chase <-> cockpit
});
addEventListener('keyup', e => { key[e.key.toLowerCase()] = false; key[e.code] = false; });
addEventListener('blur', () => { for (const k in key) key[k] = false; }); // no stuck keys after clicking away
director.onReturned = () => { game.state = game.before; }; // the fly-back curve is done: resume
const canvas = renderer.domElement;
let dragging = false, lastX = 0, lastY = 0; // mouse drag to look around in God mode
canvas.addEventListener('pointerdown', e => { dragging = true; lastX = e.clientX; lastY = e.clientY; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => {
  if (!dragging) return;
  if (game.state === 'god') director.turnFree(e.clientX - lastX, e.clientY - lastY);
  lastX = e.clientX; lastY = e.clientY;
});
canvas.addEventListener('pointerup', () => { dragging = false; });
const resize = () => { // window size changed
  renderer.setPixelRatio(Math.min(2, devicePixelRatio)); // sharp on retina, at most 2x
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; // keep circles round
  camera.updateProjectionMatrix();
};
addEventListener('resize', resize); resize();

// one step of the game (only while playing). Everything moves by speed × dt
function updatePlaying(dt) {
  game.runTime += dt; // seconds of flying (win screen)
  // G1: forward speed with W / S, between min and max
  game.speed = THREE.MathUtils.clamp(game.speed + ((key.w ? 1 : 0) - (key.s ? 1 : 0)) * CONFIG.speedChange * dt,
                                     CONFIG.minSpeed, CONFIG.maxSpeed);
  // G1: steering with the arrows, smooth (same at 60 and 144 Hz)
  const steerX = (key.arrowright ? 1 : 0) - (key.arrowleft ? 1 : 0);
  const steerY = (key.arrowup ? 1 : 0) - (key.arrowdown ? 1 : 0);
  const k = 1 - Math.exp(-6 * dt); // how much to move towards the wanted speed this frame
  game.vx += (steerX * CONFIG.steerSpeed - game.vx) * k;
  game.vy += (steerY * CONFIG.steerSpeed - game.vy) * k;
  game.previous.copy(game.position); // remember where we were
  game.position.x += game.vx * dt;
  game.position.y += game.vy * dt;
  game.position.z -= game.speed * dt; // always forward, towards the planet (-z)
  // stay inside the corridor
  if (Math.abs(game.position.x) > CONFIG.corridorX) { game.position.x = Math.sign(game.position.x) * CONFIG.corridorX; game.vx = 0; }
  if (Math.abs(game.position.y) > CONFIG.corridorY) { game.position.y = Math.sign(game.position.y) * CONFIG.corridorY; game.vy = 0; }

  // G4: the laser
  if (key.Space) lasers.tryFire(ship, new THREE.Vector3(game.vx, game.vy, -game.speed));
  lasers.update(dt);
  asteroids.update(dt);
  for (const bolt of lasers.bolts) {
    if (!bolt.active) continue;
    let best = -1, bestT = 2; // the FIRST asteroid along this frame's path
    asteroids.rocks.forEach((rock, i) => {
      if (!rock.alive) return;
      const t = segmentHitsSphere(bolt.previous, bolt.mesh.position, rock.position, rock.radius);
      if (t >= 0 && t < bestT) { bestT = t; best = i; }
    });
    if (best >= 0) { // hit
      const rock = asteroids.rocks[best];
      asteroids.destroy(best);
      explosions.spawn(rock.position, rock.radius, rock.velocity);
      bolt.kill();
      game.score += 1; // G6: one point per asteroid destroyed by the laser
    }
  }

  // G5: an asteroid hits the ship. Swept test: the path the ship moved this frame vs a sphere of r_rock + r_ship
  game.invulnerable = Math.max(0, game.invulnerable - dt);
  if (game.invulnerable === 0) {
    asteroids.rocks.forEach((rock, i) => {
      if (!rock.alive || game.invulnerable > 0) return;
      if (segmentHitsSphere(game.previous, game.position, rock.position, rock.radius + CONFIG.shipRadius) < 0) return; // no hit
      asteroids.destroy(i); // the asteroid is destroyed (no point for it)
      explosions.spawn(rock.position, rock.radius, rock.velocity);
      game.lives -= 1;
      game.flash = 1; director.shake = 0.8; // red flash + camera shake
      game.invulnerable = CONFIG.invulnerableTime; // 2 s of blinking
      if (game.lives <= 0) { // game over: the ship explodes
        explosions.spawn(game.position, 4);
        ship.root.visible = false;
        game.state = 'gameover';
      }
    });
  }
  // blinking while invulnerable: 0.1 s visible, 0.1 s hidden
  if (game.state === 'playing') ship.root.visible = game.invulnerable > 0 ? Math.floor(game.invulnerable * 10) % 2 === 0 : true;

  // G2: win inside the sphere of 1.5 × the planet's radius
  if (game.position.distanceTo(PLANET_CENTRE) < CONFIG.planetRadius * CONFIG.winFactor && game.state === 'playing') {
    game.state = 'win'; ship.root.visible = true;
  }
}

// the loop. Same as the f1 race run() (lib.js)
let last = performance.now();
window.__game = { game, director, camera, asteroids, renderer, key, scene, fixedDt: 0, frames: 0 }; // for testing
renderer.setAnimationLoop(() => {
  const now = performance.now();
  let realDt = Math.min(0.05, (now - last) / 1000); // seconds since the last frame (at most 0.05)
  last = now;
  if (window.__game.fixedDt) realDt = window.__game.fixedDt; // tests only
  const s = game.state;
  // two clocks: the GAME clock stops when paused / God mode (dt = 0) but the render loop keeps running (S4)
  const gameDt = s === 'playing' ? realDt : 0;
  const worldDt = (s === 'playing' || s === 'intro' || s === 'gameover' || s === 'win') ? realDt : 0; // tumbling, explosions, flames
  game.time += worldDt;

  if (s === 'playing') updatePlaying(gameDt);
  else if (s === 'intro' || s === 'gameover' || s === 'win') { asteroids.update(worldDt); lasers.update(worldDt); }
  explosions.update(worldDt);
  planet.rotation.y += worldDt * 0.015; // the planet turns, its map turns with it (object space)
  ship.update(game.time, (game.speed - CONFIG.minSpeed) / (CONFIG.maxSpeed - CONFIG.minSpeed), game.vx, game.vy, CONFIG.steerSpeed);

  // cameras: Bezier curves, or the free camera in God mode
  if (s === 'god') director.updateFree(realDt, key); // your keys
  else if (s === 'intro' || s === 'returning') director.update(realDt, game); // real time: the game clock is not running
  else if (s !== 'start') director.update(gameDt || (s === 'paused' ? 0 : realDt), game);
  if (s === 'intro' && director.introDone) game.state = 'playing'; // intro finished: go

  skyDome.position.copy(camera.position); // the sky moves with us: looks infinitely far
  game.flash = Math.max(0, game.flash - realDt * 2.0); // the red flash fades
  post.hitFlash.value = game.flash;
  post.pipeline.render(); // scene pass + bloom + final pass (post.js)

  hud.update(game, director, PLANET_CENTRE);
  window.__game.frames++;
});