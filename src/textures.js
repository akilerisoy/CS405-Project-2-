import * as THREE from 'three/webgpu';
import { rng, noise3, fbm } from './randomness.js';
import { STAR_DIR } from './config.js';

// helpers 
const makeCanvas = (w, h) => { //creates canvas
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')];
};
const clamp01 = x => Math.min(1, Math.max(0, x)); //keep a number between 0 and 1 
const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }; // below a =, above b 1,
const mix = (a, b, t) => a + (b - a) * t; // blend two numbers
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]; //blend two colors

// picture to sphere.
function texelDirection(i, j, w, h) {
  const lon = ((i + 0.5) / w - 0.5) * 2 * Math.PI; // column I am in 
  const lat = (0.5 - (j + 0.5) / h) * Math.PI; // row I am in
  const c = Math.cos(lat); // how wide the world is at that height
  return [c * Math.cos(lon), Math.sin(lat), c * Math.sin(lon)]; // returns how far around and high up
}

// sphere to picture
function directionToPixel(d, w, h) {
  const u = Math.atan2(d.z, d.x) / (2 * Math.PI) + 0.5; // how far around the sphere
  const v = Math.asin(Math.max(-1, Math.min(1, d.y))) / Math.PI + 0.5; // how high up the sphere
  return [u * w, (1 - v) * h]; // 0-1 values to pixels, 1-v because rows count downwards
}

// create the picture (looks at the sphere for color)
function paintSphereMap(w, h, colourAt) {
  const [c, g] = makeCanvas(w, h); // creates a blank canvas, empty picture
  const img = g.createImageData(w, h), data = img.data; // raw list of pixel values to fill in
  for (let j = 0; j < h; j++) { // for each row
    for (let i = 0; i < w; i++) { // for each column
      const [x, y, z] = texelDirection(i, j, w, h); // pixels position on the sphere 
      const [r, gr, b] = colourAt(x, y, z); // color at that point 
      const k = (j * w + i) * 4; // where this pixel is at the list
      data[k] = clamp01(r) * 255; data[k + 1] = clamp01(gr) * 255; data[k + 2] = clamp01(b) * 255; data[k + 3] = 255; // write RGBA
    }
  }
  g.putImageData(img, 0, 0); // copy the finished list into the picture 
  return c; // return canvas, still flat picture
}

// paint the nebula sky (nebula gas -> stars -> bright star (sun)). Same as the f1 race clouds
export function paintNebulaSky() {

  // noise and colors
  const n1 = noise3(11), n2 = noise3(12), n3 = noise3(13); // 3 different noise patterns for big clouds, swirls, dust lanes
  const deep = [0.006, 0.010, 0.030]; // color of the void: almost black, a little blue
  const darkBlue = [0.04, 0.10, 0.38], brightBlue = [0.25, 0.55, 1.0], cyan = [0.08, 0.55, 0.70], ice = [0.65, 0.85, 1.0]; // blue palette

  // the nebula gas (1024x512 map)
  const small = paintSphereMap(1024, 512, (x, y, z) => {
    const a = fbm(n1, x * 1.7 + 3, y * 1.7, z * 1.7, 5); // big clouds
    const b = fbm(n2, x * 3.1 + a * 2.2, y * 3.1, z * 3.1 - a, 5); // swirls, bent by the big clouds (a)
    const lanes = smoothstep(0.42, 0.62, fbm(n3, x * 4, y * 4, z * 4, 4)); // dark dust lanes
    const density = smoothstep(0.38, 0.78, a * 0.6 + b * 0.5) * (0.45 + 0.55 * lanes); // how much gas 
    let col = mix3(darkBlue, brightBlue, smoothstep(0.45, 0.75, b)); // dark blue to bright blue where the swirls are strong
    col = mix3(col, cyan, smoothstep(0.55, 0.3, a) * 0.8); // cyan where the clouds are thin
    col = mix3(col, ice, smoothstep(0.62, 0.8, b) * smoothstep(0.5, 0.7, a) * 0.6); // a little icy white where both are strong
    const glow = Math.pow(density, 1.3) * 0.95; // more gas makes brighter colors
    return [deep[0] + col[0] * glow, deep[1] + col[1] * glow, deep[2] + col[2] * glow]; // returns color of the pixel
  });
  
  const W = 4096, H = 2048; // sky size, 4096x2048
  const [c, g] = makeCanvas(W, H); // new blank at that size
  g.imageSmoothingQuality = 'high'; // blend the pixels smoothly 
  g.drawImage(small, 0, 0, W, H); // strech the nebula to fit the sky size

  const random = rng(405); // random generator for the stars

  // draws 14000 stars in a loop
  for (let s = 0; s < 14000; s++) { 
    const lon = random() * 2 * Math.PI - Math.PI, lat = Math.asin(2 * random() - 1); // pick a random point in the sphere
    const px = (lon / (2 * Math.PI) + 0.5) * W, py = (0.5 - lat / Math.PI) * H; // turn that point into pixel in picture
    const bright = Math.pow(random(), 3); // how bright the star is
    const size = 0.8 + bright * 2.2; // bright stars are bigger
    const tint = random(); // star color randomizer
    const r = tint < 0.3 ? 0.75 : 1, b = tint > 0.8 ? 0.7 : 1; // stars differ some yellowish some blueish
    const v = 0.35 + 0.65 * bright; // Opacity 
    g.fillStyle = `rgba(${r * 255 | 0},${235 | 0},${b * 255 | 0},${v})`; // pens colors from those values, RGBA
    g.fillRect(px, py, size / Math.cos(lat) * 0.6 + 0.6, size); // draw the star as a rectangle
  }
  
  const [sx, sy] = directionToPixel(STAR_DIR, W, H); // find the pixels where stars belong 
  const glow = g.createRadialGradient(sx, sy, 0, sx, sy, 260); // a round color fade 
  glow.addColorStop(0, 'rgba(255,250,235,1)'); // at center
  glow.addColorStop(0.06, 'rgba(255,240,210,0.95)'); // a small bright core
  glow.addColorStop(0.2, 'rgba(255,200,170,0.35)');  // soft halo aroun it 
  glow.addColorStop(1, 'rgba(255,170,200,0)'); // at the edge nothing
  g.fillStyle = glow; g.fillRect(sx - 260, sy - 260, 520, 520); //the glow outside every star
  return c; // return the finished sky (nebula)
}


// paint the planet
export function paintPlanet(w = 4096, h = 2048 ) {
  const nLand = noise3(21), nDetail = noise3(22); // same as nebula noise, one noise for continents one for small surface detail
  
  // paint a 4096x2048 map
  return paintSphereMap(w, h, (x, y, z) => {
    const land = fbm(nLand, x * 1.8 + 7, y * 1.8, z * 1.8, 6); // continents
    const detail = fbm(nDetail, x * 9, y * 9, z * 9, 3); // small bumps
    const height = land + (detail - 0.5) * 0.08; // ground height for continents

    let col; // exists outside of if 

    // below 0.52 is ocean
    if (height < 0.52) {  // 0.38 to 0.52 teal, 0.0 to 0.38 dark blue
      col = mix3([0.01, 0.10, 0.17], [0.04, 0.38, 0.42], smoothstep(0.38, 0.52, height));
    } 
    
    // above 0.52 is ground
    else { 
      const up = smoothstep(0.52, 0.72, height); // 0 at coast, 1 at highest point 
      col = mix3([0.78, 0.62, 0.36], [0.62, 0.38, 0.14], smoothstep(0, 0.4, up)); // low land
      col = mix3(col, [0.40, 0.17, 0.09], smoothstep(0.4, 1, up)); // high land
    }

    // color of poles 
    const ice = smoothstep(0.80, 0.88, Math.abs(y) + (detail - 0.5) * 0.12);  // are we close to the poles if so ice appears
    return mix3(col, [0.86, 0.92, 0.97], ice); // color of poles (white-blue)
  });
}

// paint asteroids
export function paintRock(size = 512) {
  const n = noise3(31), random = rng(77); // noise for the bumps, random for the craters
  const height = new Float32Array(size * size); // height map, one number per pixel
  const tau = 2 * Math.PI; // full circle

  // bumps (noise on a circle so left and right edges match, no seam)
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const a = i / size * tau, v = j / size; // column to angle, row to 0-1
    height[j * size + i] = fbm(n, Math.cos(a) * 1.6, v * 5, Math.sin(a) * 1.6, 5); // bumps
  }

  // 70 craters
  for (let k = 0; k < 70; k++) {
    const cx = random() * size, cy = random() * size, r = 6 + Math.pow(random(), 2) * 40; // random place, mostly small some big
    for (let dy = -r * 1.4; dy <= r * 1.4; dy++) for (let dx = -r * 1.4; dx <= r * 1.4; dx++) { // every pixel around the crater
      const y = Math.round(cy + dy); if (y < 0 || y >= size) continue; // skip if outside top or bottom
      const x = ((Math.round(cx + dx) % size) + size) % size; // wrap left and right, no seam
      const d = Math.hypot(dx, dy) / r; // 0 at center, 1 at the edge
      const bowl = d < 1 ? -(1 - d * d) * 0.35 : 0; // inside the crater dips down
      const rim = 0.12 * Math.exp(-Math.pow((d - 1) / 0.18, 2)); // raised ring at the edge
      height[y * size + x] += bowl + rim; // dig it in
    }
  }

  // two blank pictures, one for color one for normal map
  const [colourCanvas, cg] = makeCanvas(size, size), [normalCanvas, ng] = makeCanvas(size, size);
  const colourImg = cg.createImageData(size, size), normalImg = ng.createImageData(size, size); // raw lists to fill in
  const at = (i, j) => height[Math.min(size - 1, Math.max(0, j)) * size + ((i + size) % size)]; // height at (i, j), wraps left and right
  const strength = 6; // how steep the bumps look

  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const k = (j * size + i) * 4, hgt = at(i, j); // where this pixel is at the list, and its height

    // color: low is dark, high is light, grey-brown
    const shade = 0.28 + 0.55 * clamp01(hgt);
    colourImg.data[k] = 255 * shade * 1.0; colourImg.data[k + 1] = 255 * shade * 0.9; colourImg.data[k + 2] = 255 * shade * 0.8; // write RGB
    colourImg.data[k + 3] = 255; // fully solid

    // normal map: an arrow from the slope of the height
    const dhdu = (at(i + 1, j) - at(i - 1, j)) * 0.5 * strength; // slope left to right
    const dhdv = -(at(i, j + 1) - at(i, j - 1)) * 0.5 * strength; // slope bottom to top, minus because rows count downwards
    const len = Math.hypot(dhdu, dhdv, 1); // arrow length, to make it length 1
    normalImg.data[k] = 255 * (-dhdu / len * 0.5 + 0.5); // arrow x, -1..1 to 0..255
    normalImg.data[k + 1] = 255 * (-dhdv / len * 0.5 + 0.5); // arrow y
    normalImg.data[k + 2] = 255 * (1 / len * 0.5 + 0.5); // arrow z (points out of the surface)
    normalImg.data[k + 3] = 255;
  }
  cg.putImageData(colourImg, 0, 0); ng.putImageData(normalImg, 0, 0); // copy the finished lists into the pictures
  return { colour: colourCanvas, normal: normalCanvas }; // return both pictures
}

// paint the ship hull
export function paintHull() {
  const [c, g] = makeCanvas(512, 512), random = rng(5); // blank picture, random for the grime
  g.fillStyle = '#c9ced8'; g.fillRect(0, 0, 512, 512); // light grey metal

  // grime, 3000 small random marks
  for (let s = 0; s < 3000; s++) {
    const v = 150 + random() * 70; // random grey
    g.fillStyle = `rgba(${v},${v},${v + 8},0.25)`; g.fillRect(random() * 512, random() * 512, 2 + random() * 6, 1 + random() * 3); // draw the mark
  }

  g.fillStyle = '#5b2d91'; g.fillRect(0, 300, 512, 56); // purple stripe
  g.fillStyle = '#2a1650'; g.fillRect(0, 356, 512, 10); // dark line under the stripe

  // emissive map: black = no glow, color = glows
  const [e, eg] = makeCanvas(512, 512);
  eg.fillStyle = '#000'; eg.fillRect(0, 0, 512, 512); // all black, nothing glows yet
  eg.fillStyle = '#39e6ff'; eg.fillRect(0, 296, 512, 4); eg.fillRect(0, 366, 512, 4); // cyan light strips at the stripe edges
  for (let x = 40; x < 512; x += 64) { eg.fillStyle = '#ffd27a'; eg.fillRect(x, 318, 18, 18); } // yellow windows
  return { colour: c, emissive: e }; // return both pictures
}


// paint alpha
export function paintFlameAlpha() {
  const [c, g] = makeCanvas(32, 256); // tall thin picture
  const grad = g.createLinearGradient(0, 256, 0, 0); // a fade from bottom to top
  grad.addColorStop(0, '#ffffff'); // bottom (at the engine): solid
  grad.addColorStop(0.35, '#b0b0b0'); // middle: a bit see through
  grad.addColorStop(1, '#000000'); // top (flame tip): invisible
  g.fillStyle = grad; g.fillRect(0, 0, 32, 256); // fill the picture with the fade
  return c;
}

// paint a soft round spot for the explosion flash
export function paintGlow() {
  const [c, g] = makeCanvas(128, 128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64); // a round fade from the center
  grad.addColorStop(0, 'rgba(255,255,255,1)'); // center: solid white
  grad.addColorStop(0.25, 'rgba(255,255,255,0.6)'); // a bit see through
  grad.addColorStop(1, 'rgba(255,255,255,0)'); // edge: invisible
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128); // fill the picture with the fade
  return c;
}

// canvas to texture
export function makeTexture(canvas, { isColour = true, repeat = false, anisotropy = 1 } = {}) {
  const t = new THREE.CanvasTexture(canvas); // picture to texture
  t.colorSpace = isColour ? THREE.SRGBColorSpace : THREE.NoColorSpace; // sRGB for colors, none for data (T1)
  t.generateMipmaps = true; // smaller copies for when it is far away (T5)
  t.minFilter = THREE.LinearMipmapLinearFilter; // far away: blend between the smaller copies
  t.magFilter = THREE.LinearFilter; // close up: blend neighbouring pixels
  t.anisotropy = anisotropy; // sharper when seen at a steep angle
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; // repeat the picture past its edges
  return t; // return the texture
}