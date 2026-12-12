// |c1 - c2| < r1 + r2
export function spheresOverlap(c1, r1, c2, r2) {
  const sum = r1 + r2;
  return c1.distanceToSquared(c2) < sum * sum;
}

export function segmentHitsSphere(a, b, c, r) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; // d = b - a, the move this frame
  const fx = c.x - a.x, fy = c.y - a.y, fz = c.z - a.z; // f = c - a, from the start to the centre
  const dd = dx * dx + dy * dy + dz * dz; // length of d, squared
  let t = dd > 0 ? (fx * dx + fy * dy + fz * dz) / dd : 0; // how far along d the centre is (projection)
  t = Math.max(0, Math.min(1, t)); // stay on the segment, not past its ends
  const px = fx - t * dx, py = fy - t * dy, pz = fz - t * dz; // from the closest point to the centre
  return px * px + py * py + pz * pz < r * r ? t : -1; // closer than r: hit
}