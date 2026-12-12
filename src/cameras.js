import * as THREE from 'three/webgpu';
import { BezierPath, BezierMover } from './bezier.js';

// where the camera sits in each view (from the ship)
export const CHASE_OFFSET = new THREE.Vector3(0, 2.6, 9.5); // behind (+z) and above the ship
export const CHASE_LOOK = new THREE.Vector3(0, 0.8, -14); // a point ahead of the ship
export const COCKPIT_OFFSET = new THREE.Vector3(0, 0.72, 1.5); // inside the canopy 
export const COCKPIT_LOOK = new THREE.Vector3(0, 0.55, -40); // straight ahead

// timings (seconds)
const CHASE_REBUILD = 0.1; // the chase curve is rebuilt every 0.1 s
const CHASE_DURATION = 0.45; // each chase curve would reach its target in 0.45 s
const SWITCH_DURATION = 1.2; // chase <-> cockpit (C key)
const RETURN_DURATION = 1.6; // God mode back to the game camera
const INTRO_SEGMENT = 2.2; // each part of the intro fly-in

export class CameraDirector {
  constructor(camera) {
    this.camera = camera;
    this.view = 'chase'; // the chosen view: 'chase' or 'cockpit'
    this.mode = 'intro'; // what moves the camera now: intro, chase, cockpit, switch, free, return
    this.offset = new THREE.Vector3(); // where the camera is, from the ship
    this.look = new THREE.Vector3(); // what it looks at, from the ship
    this.posMover = new BezierMover(); // curve for the position
    this.lookMover = new BezierMover(); // curve for the look-at point
    this.rebuildTimer = 0; // time until the next chase curve
    this.introTime = 0; // seconds into the intro
    this.shake = 0; // shake after a hit, fades out
    this.onReturned = null; // main.js puts a function here: called when the God mode return is done
    this.free = null; // God mode data { yaw, pitch, velocity }
    this.shipBody = null; // the ship's body (main.js sets it): the cockpit view banks with it
    this.rollWeight = 0; // 0 = chase (no bank), 1 = cockpit (full bank)
    this.buildIntro();
  }

  // (a) intro: a path of joined Bezier curves (C1, no corners), ending at the chase position
  buildIntro() {
    const knots = [new THREE.Vector3(26, 13, -38), // ahead of the ship, right, high up
                   new THREE.Vector3(16, 4, -6), // beside the ship
                   new THREE.Vector3(7, 3, 16), // behind, to the right
                   CHASE_OFFSET.clone()]; // the chase position: the game camera takes over here
    // velocity at each knot: from the previous knot towards the next (Catmull-Rom idea), start and end at rest
    const T = INTRO_SEGMENT, tangents = knots.map((k, i) => {
      if (i === 0 || i === knots.length - 1) return new THREE.Vector3(); // at rest
      return knots[i + 1].clone().sub(knots[i - 1]).divideScalar(2 * T);
    });
    this.introPath = new BezierPath(knots, tangents, T);
  }
  startIntro() { // (re)start the intro from the beginning
    this.mode = 'intro'; this.introTime = 0;
    this.introPath.at(0, this.offset); // camera at the first knot
    this.look.set(0, 0, 0); // look at the ship first...
    this.lookMover.start(this.look, new THREE.Vector3(), CHASE_LOOK, this.introPath.duration); // ...then turn to look ahead
    this.posMover.vel.set(0, 0, 0);
  }
  get introDone() { return this.mode !== 'intro'; } // main.js checks this to start playing

  targetOffset() { return this.view === 'cockpit' ? COCKPIT_OFFSET : CHASE_OFFSET; } // where the chosen view sits
  targetLook() { return this.view === 'cockpit' ? COCKPIT_LOOK : CHASE_LOOK; } // where the chosen view looks

  // (c) C key: switch view, the move is a Bezier curve
  toggleView() {
    if (this.mode === 'intro' || this.mode === 'free' || this.mode === 'return') return; // not now
    this.view = this.view === 'chase' ? 'cockpit' : 'chase';
    this.mode = 'switch';
    // start from where the camera is WITH its current velocity (P1 = P0 + v·T/3): no jerk, even if C is pressed mid-switch
    this.posMover.start(this.offset, this.posMover.vel, this.targetOffset(), SWITCH_DURATION);
    this.lookMover.start(this.look, this.lookMover.vel, this.targetLook(), SWITCH_DURATION);
  }

  // every frame. ship = { position, vx, vy, speed }
  update(dt, ship) {
    if (this.mode === 'free') return; // God mode: updateFree moves the camera instead
    if (this.mode === 'intro') {
      this.introTime += dt;
      const { vel } = this.introPath.at(this.introTime, this.offset); // position on the intro path
      this.posMover.vel.copy(vel); // remember the velocity, the chase camera starts with it
      this.look.copy(this.lookMover.update(dt));
      if (this.introTime >= this.introPath.duration) { this.mode = 'chase'; this.rebuildTimer = 0; } // intro done
    } else if (this.mode === 'chase') {
      // (b) chase: every 0.1 s a new curve from where the camera is (with its velocity) to where it should be.
      // the target lags behind the steering: move right -> the camera is left behind a little
      this.rebuildTimer -= dt;
      if (this.rebuildTimer <= 0) {
        this.rebuildTimer += CHASE_REBUILD;
        const wantPos = CHASE_OFFSET.clone().add(new THREE.Vector3(-ship.vx * 0.12, -ship.vy * 0.08, (ship.speed - 60) * 0.035)); // lag + further back when fast
        const wantLook = CHASE_LOOK.clone().add(new THREE.Vector3(ship.vx * 0.3, ship.vy * 0.2, 0)); // look where the ship is steering
        this.posMover.start(this.offset, this.posMover.vel, wantPos, CHASE_DURATION);
        this.lookMover.start(this.look, this.lookMover.vel, wantLook, CHASE_DURATION);
      }
      this.offset.copy(this.posMover.update(dt));
      this.look.copy(this.lookMover.update(dt));
    } else if (this.mode === 'cockpit') {
      // fixed to the ship, no curve needed
      this.offset.copy(COCKPIT_OFFSET); this.look.copy(COCKPIT_LOOK);
      this.posMover.vel.set(0, 0, 0); this.lookMover.vel.set(0, 0, 0);
    } else if (this.mode === 'switch' || this.mode === 'return') {
      this.offset.copy(this.posMover.update(dt)); // follow the switch / return curve
      this.look.copy(this.lookMover.update(dt));
      if (this.posMover.done) { // curve finished: hand over to chase or cockpit
        const wasReturn = this.mode === 'return';
        this.mode = this.view; this.rebuildTimer = 0;
        if (wasReturn && this.onReturned) this.onReturned(); // tell main.js: resume the game
      }
    }
    this.apply(ship.position, dt);
  }

  // place the camera in the world: ship position + offset, then look at ship position + look
  apply(shipPosition, dt) {
    const cam = this.camera;
    // in the cockpit the camera banks with the ship. rollWeight slides 0 -> 1 during the switch
    const wantRoll = this.view === 'cockpit' && (this.mode === 'cockpit' || this.mode === 'switch') ? 1 : 0;
    this.rollWeight += THREE.MathUtils.clamp(wantRoll - this.rollWeight, -dt / SWITCH_DURATION, dt / SWITCH_DURATION);
    const roll = new THREE.Quaternion();
    if (this.shipBody) roll.slerp(this.shipBody.quaternion, this.rollWeight); // no rotation -> the body's rotation
    const offset = this.offset.clone().applyQuaternion(roll), look = this.look.clone().applyQuaternion(roll); // bank the offset and look
    cam.up.set(0, 1, 0).applyQuaternion(roll); // bank the camera's up direction too
    cam.position.copy(shipPosition).add(offset);
    if (this.shake > 0) { // short random shake after a hit
      cam.position.x += (Math.random() - 0.5) * this.shake;
      cam.position.y += (Math.random() - 0.5) * this.shake;
      this.shake = Math.max(0, this.shake - dt * 2); // fades out
    }
    cam.lookAt(shipPosition.clone().add(look));
    const fov = this.view === 'cockpit' && this.mode === 'cockpit' ? 75 : 65; // wider view in the cockpit
    if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }

  // S4: God mode. The camera leaves the curves and follows your keys and mouse.
  // Same as the f1 race free camera (CameraRig in lib.js)
  startFree() {
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir); // where the camera looks now
    this.free = { yaw: Math.atan2(dir.x, dir.z), pitch: Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)), // turn it into yaw + pitch
                  velocity: new THREE.Vector3() };
    this.mode = 'free';
  }
  turnFree(dx, dy) { // mouse drag in pixels
    if (!this.free) return;
    this.free.yaw -= dx * 0.004; // left / right
    this.free.pitch = THREE.MathUtils.clamp(this.free.pitch - dy * 0.004, -1.5, 1.5); // up / down, not past straight up or down
  }
  forwardFree() { // yaw + pitch -> the direction the free camera looks
    const { yaw, pitch } = this.free;
    return new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  }
  updateFree(realDt, key) { // real time, because the game clock is stopped
    const fwd = this.forwardFree();
    const right = new THREE.Vector3(-Math.cos(this.free.yaw), 0, Math.sin(this.free.yaw)); // flat, to the right of fwd
    const move = new THREE.Vector3();
    if (key.w) move.add(fwd); // forward
    if (key.s) move.sub(fwd); // back
    if (key.d) move.add(right); // right
    if (key.a) move.sub(right); // left
    if (key.e) move.y += 1; // up
    if (key.q) move.y -= 1; // down
    const speed = key.shift ? 450 : 30; // m/s, Shift = faster
    if (move.lengthSq() > 0) move.normalize(); // diagonal is not faster
    this.free.velocity.copy(move).multiplyScalar(speed); // remembered: the return curve starts with it
    this.camera.position.addScaledVector(this.free.velocity, realDt);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.camera.position.clone().add(fwd));
  }
  // G again: fly back to the game camera along a Bezier curve, then the game resumes
  startReturn(shipPosition) {
    const start = this.camera.position.clone().sub(shipPosition); // free camera position, measured from the ship
    const lookStart = this.camera.position.clone().addScaledVector(this.forwardFree(), 25).sub(shipPosition); // what it looks at
    this.offset.copy(start); this.look.copy(lookStart);
    this.posMover.start(start, this.free.velocity, this.targetOffset(), RETURN_DURATION); // starts with the free camera's velocity: no jerk
    this.lookMover.start(lookStart, new THREE.Vector3(), this.targetLook(), RETURN_DURATION);
    this.free = null;
    this.mode = 'return';
  }
}