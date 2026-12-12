import * as THREE from 'three/webgpu';
import { vec3, vec4, float, pass, uniform, screenUV, mix } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';

// multi-pass post-processing. Same as the f1 race step 9
// pass 1: draw the scene into a texture (not the screen)
// then full-screen passes read it: bloom (blur the bright parts), then the last pass adds the glow,
// darkens the corners (vignette) and flashes red when the ship is hit
export function makePostProcessing(renderer, scene, camera) {
  const pipeline = new THREE.RenderPipeline(renderer); // used instead of renderer.render in the loop
  const colour = pass(scene, camera).getTextureNode('output'); // pass 1 is the scene drawn in to a texture
  const glow = bloom(colour, 0.85, 0.45, 0.82); // bloom finds pixels brighter than 0.82
  const hitFlash = uniform(0); // 1 right after a hit, fades to 0 (main.js sets it)
  const toCentre = screenUV.sub(0.5); // from the screen centre to this pixel
  const edge = toCentre.length().mul(1.41); // 0 in the centre, 1 in the corners
  const vignette = float(1).sub(edge.mul(0.75).pow(2.2)); // 1 in the middle, darker towards the corners
  let result = colour.rgb.add(glow.rgb).mul(vignette); // scene + glow, then darken the corners
  result = mix(result, vec3(0.9, 0.05, 0.05), hitFlash.mul(float(0.12).add(edge.mul(0.5)))); // red flash, stronger at the edges
  pipeline.outputNode = vec4(result, 1); // what goes to the screen
  return { pipeline, hitFlash };
}