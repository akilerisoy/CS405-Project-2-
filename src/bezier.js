import * as THREE from 'three/webgpu';

//de Casteljau; P0, P1, P2, P3 and t
export function bezierPoint(p0, p1, p2, p3, t, out = new THREE.Vector3()) {
  const a = p0.clone().lerp(p1, t), b = p1.clone().lerp(p2, t), c = p2.clone().lerp(p3, t);     //round1 
  const d = a.lerp(b, t), e = b.lerp(c, t);     //round2
  return out.copy(d.lerp(e, t));    //round3
}

//curve velocity, P'(t) = 3 [(1−t)² (P1 − P0) + 2(1−t)t (P2 − P1) + t² (P3 − P2)]
export function bezierDerivative(p0, p1, p2, p3, t, out = new THREE.Vector3()) {
  const s = 1 - t;
  out.set(0, 0, 0)
    .addScaledVector(p1.clone().sub(p0), 3 * s * s) //.clone() protect P1 control point,
    .addScaledVector(p2.clone().sub(p1), 6 * s * t) // same as P1
    .addScaledVector(p3.clone().sub(p2), 3 * t * t);
  return out;
}

//intro camera curve (intro fly-in), fixed curve 
export class BezierPath {
  constructor(knots, tangents, segmentDuration) {  //knots: the point it must pass through
                                                   //tangents: velocity at each knot
                                                   //segmentDuration: second per segment(K1 to K2)
    this.duration = segmentDuration * (knots.length - 1);
    this.segmentDuration = segmentDuration;
    this.segments = [];
    const h = segmentDuration / 3; // T/3 turns a velocity into a control-point offset: P'(0) = 3(P1 − P0)
    for (let i = 0; i + 1 < knots.length; i++) {
      this.segments.push([
        knots[i].clone(),   //P0 = Ki
        knots[i].clone().addScaledVector(tangents[i], h),   //P1 = Ki + Vi.T/3
        knots[i + 1].clone().addScaledVector(tangents[i + 1], -h),     //P2 = Ki+1 − Vi+1·T/3
        knots[i + 1].clone(),   // P3 = Ki+1
      ]);
    }
  }
  at(time, outPos = new THREE.Vector3(), outVel = new THREE.Vector3()) { //at finds where are we
    const clamped = Math.min(Math.max(time, 0), this.duration - 1e-6); 
    const i = Math.floor(clamped / this.segmentDuration); //which segment, 5.0/2.2 = 2.7, inside i=2
    const t = clamped / this.segmentDuration - i; // how far in the segment 

    const [p0, p1, p2, p3] = this.segments[i]; 
    bezierPoint(p0, p1, p2, p3, t, outPos); // positions of that segment
    bezierDerivative(p0, p1, p2, p3, t, outVel).divideScalar(this.segmentDuration); // velocity in that segment 
    return { pos: outPos, vel: outVel };
  }
}

//Godmode switch, C switch, Chase camera
export class BezierMover {
  constructor() { //memory
    this.p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]; // four control points P0-3
    this.duration = 1; // how many second current curve takes 
    this.t = 1; // progress 0 to 1, starts at 1 because nothing is moving yet
    this.pos = new THREE.Vector3(); // current pos
    this.vel = new THREE.Vector3(); // current vel
  }
  start(from, fromVelocity, to, duration) { // we build a new curve
    this.p[0].copy(from); //P0 = where we are now
    this.p[1].copy(from).addScaledVector(fromVelocity, duration / 3); //P1 = P0 + V.T/3
    this.p[2].copy(to); //P2 = target, P2 is equal to target beacuse we want to control the arriving speed. To prevent instant stop.
    this.p[3].copy(to); //P3 = target, P2=P3 is my choice for the motion.
    this.duration = duration; //how many seconds for the curve
    this.t = 0; //start at beginning, we go to t=1 (end of the curve)
    this.pos.copy(from); this.vel.copy(fromVelocity); // the curves own values at t = 0, ready before the first update
  }
  get done() { return this.t >= 1; } //checks whether the curve is finished, is t=1
  update(dt) { //moves one frame forward, is t=1 after this frame
    this.t = Math.min(1, this.t + dt / this.duration);
    const [p0, p1, p2, p3] = this.p;
    bezierPoint(p0, p1, p2, p3, this.t, this.pos);
    bezierDerivative(p0, p1, p2, p3, this.t, this.vel).divideScalar(this.duration);
    return this.pos;
  }
}