//coppied form week 9 lib.js.   //scatters stars, craters and astroids
export function rng(seed) {
  let s = seed >>> 0;                                // >>> 0 keeps it an unsigned 32-bit integer
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);            // integer multiply and bit mixing
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;    // → a number in [0, 1)
  };
}

//coppied form week 9 lib.js.   //creates random blobs, continents, nebula clouds, bumps in astroids
export function noise3(seed) {
  const R = rng(seed), H = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) H[i] = R();
  const hash = (x, y, z) => H[((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & 4095];
  const smooth = t => t * t * (3 - 2 * t);           // smoothstep: no kinks at the integer points
  const lerp = (a, b, t) => a + (b - a) * t;
  return (x, y, z) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
    const fx = smooth(x - X), fy = smooth(y - Y), fz = smooth(z - Z);
    // trilinear interpolation of the 8 corner values of the unit cube around (x, y, z)
    const z0 = lerp(lerp(hash(X, Y, Z), hash(X + 1, Y, Z), fx), lerp(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), fx), fy);
    const z1 = lerp(lerp(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), fx), lerp(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), fx), fy);
    return lerp(z0, z1, fz);
  };
}

//Fractial Noise            //stacks that pattern at several zoom levels, blobs get realistic, jagged coastlines, wispy clouds and rough rock surfaces.
export function fbm(noise, x, y, z, octaves = 5) {
  let sum = 0, amplitude = 0.5, frequency = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amplitude * noise(x * frequency, y * frequency, z * frequency);
    total += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;                               // not exactly 2: the octaves do not line up
  }
  return sum / total;                                // back into [0, 1)
}