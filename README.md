# CS405 Project 2 Space Racer

Ahmet Kağan İlerisoy 35901

GitHub repository: https://github.com/akilerisoy/CS405-Project-2-

Fly through a blue nebula to a far-away planet, shoot asteroids on the way, and get there before you lose your three lives.

## How to run

Needs Node.js and a current Chrome or Edge.

```
npm install && npm run dev
```

Vite opens the game at http://localhost:5173. three.js is pinned to 0.187.0 in `package.json`.
The textures are painted in code when the page loads, so the first frame takes a few seconds.

## Controls

| Key | Action |
|---|---|
| Arrow keys | steer left / right / up / down |
| W / S | faster / slower (speed stays between 40 and 80 m/s) |
| Space | fire the laser (limited fire rate) |
| C | switch between chase and cockpit view |
| P | pause / continue |
| G | God mode on / off (the camera flies back along a Bézier curve) |
| God mode | mouse drag to look, W A S D to move, Q / E down / up, Shift to move faster |
| R | restart without reloading |
| Enter | start from the start screen |

## Files

| File | What it does |
|---|---|
| `index.html` | the canvas, the HUD boxes and an error box |
| `src/main.js` | renderer, scene, planet, sky, game state, input, game loop |
| `src/config.js` | all game numbers (speeds, corridor, lives, distances, near / far) |
| `src/randomness.js` | seeded random numbers, 3D value noise, fbm |
| `src/textures.js` | every texture, painted in code on canvases |
| `src/bezier.js` | cubic Bézier curves: point, derivative, piecewise path, mover |
| `src/cameras.js` | intro, chase, cockpit, view switch, God mode camera, return curve |
| `src/ship.js` | the ship scene graph |
| `src/asteroids.js` | the asteroid field (one InstancedMesh) |
| `src/effects.js` | laser bolts and explosions |
| `src/collision.js` | sphere-sphere and segment-sphere tests |
| `src/post.js` | post-processing passes |
| `src/hud.js` | HUD and the start / game over / win screens |
| `report.pdf` | the report: problems I met and how I fixed them |

## Technique table

### Gameplay

| ID | Where in the code | Where it shows in the game |
|---|---|---|
| G1 | `main.js` `updatePlaying` (speed with W/S, smooth steering, corridor) | the ship always moves forward, speed 40-80 m/s (a full run takes about 60-125 s) |
| G2 | `main.js` planet mesh + win test at the end of `updatePlaying` (1.5 × radius) | the planet is ahead from the start and grows; "YOU WIN" screen |
| G3 | `asteroids.js` `makeAsteroids`, `reset`, `update` | 150 asteroids, different size / shape / colour / texture offset, tumbling, 40% drifting, kept inside the corridor |
| G4 | `effects.js` `makeLasers` `tryFire`; hit test in `main.js` `updatePlaying` | blue bolts from the two guns at the front, they tilt with the ship; hit = explosion + 1 point |
| G5 | `main.js` `updatePlaying` (ship vs asteroid, lives, 2 s invulnerability) | red flash + shake, LIVES goes down, the ship blinks for 2 s |
| G6 | `main.js` `game.score`, `hud.js` | SCORE in the HUD and on the win / game over screens |
| G7 | `hud.js` `makeHud` `update` | LIVES, SCORE, DISTANCE, SPEED in the top left corner |
| G8 | `main.js` keydown handler, `resetRun`, the loop; `hud.js` | start, intro, playing, paused, God mode, game over, win; R restarts |

Collision tests (`collision.js`, written by hand):
`spheresOverlap` checks |c1 - c2| < r1 + r2.
`segmentHitsSphere` checks the segment an object moved this frame against a sphere, so a fast laser bolt cannot jump over an asteroid between two frames. The ship uses the same swept test.
Everything moves by speed × dt.

### Texture mapping

| ID | Where in the code | Where it shows in the game |
|---|---|---|
| T1 | `textures.js` `paintHull`, `paintRock`, `makeTexture` (sRGB for colour maps, NoColorSpace for data maps) | the hull with its stripe and windows; the rock texture on every asteroid |
| T2 | `main.js` `sphUV` (spherical UVs from `positionGeometry`, object space) and `seamless` (seam fix with `grad`); `textures.js` `paintPlanet` | the planet: the map turns with the planet, no line at the seam |
| T3 | `textures.js` `paintNebulaSky`; `main.js` sky dome (BackSide, no depth writes, follows the camera) | the blue nebula and stars all around |
| T4 | `textures.js` `paintRock` (normal map from a height map); `asteroids.js` `normalMap(...)` | craters on the asteroids |
| T5 | `textures.js` `makeTexture` (`generateMipmaps`, `LinearMipmapLinearFilter`, anisotropy) | far asteroids and the planet stay smooth, no shimmering |
| T6 | `textures.js` `paintHull` (emissive map), `paintFlameAlpha` (alpha map), `paintGlow`; `ship.js` | glowing hull lights, see-through engine flames, explosion flashes |

### Scene, cameras and lighting

| ID | Where in the code | Where it shows in the game |
|---|---|---|
| S1 | `ship.js` `makeShip`: root → body → hull → wing → engine → flame; hull → guns, canopy | the ship banks / pitches / yaws when steering, the flames flicker and grow with speed |
| S2 | `bezier.js` (de Casteljau `bezierPoint`, `bezierDerivative`, `BezierPath` with C1 joints, `BezierMover`); `cameras.js` `CameraDirector` `buildIntro`, `update`, `toggleView`, `startReturn` | the intro fly-in, the chase camera, the C view switch, the God mode return |
| S3 | `main.js` `DirectionalLight` (the star) + `MeshStandardNodeMaterial` (PBR) on the planet, ship and asteroids | the planet has a lit day side and a dark night side |
| S4 | `cameras.js` `startFree`, `turnFree`, `updateFree`, `startReturn`; `main.js` (two clocks: the game clock stops, the render loop keeps running) | G freezes asteroids, lasers, timers and score; free camera; G flies back along a curve |

### Further techniques (3.3)

| Technique | Where in the code | Where it shows in the game |
|---|---|---|
| Instancing | `asteroids.js` `makeAsteroids`: one `InstancedMesh`, `setMatrixAt` (T·R·S per rock), `setColorAt`, a per-instance UV offset with `instancedBufferAttribute`; a destroyed rock gets a size-0 matrix | all 150 asteroids in one draw call, no two look the same |
| Multi-pass post-processing | `post.js` `makePostProcessing`: scene pass → bloom pass → final pass (add glow, vignette, red hit flash) | glowing lasers, flames and hull lights; dark corners; red flash on a hit |
| Environment mapping | `main.js` `skyEnv` (the sky texture with `EquirectangularReflectionMapping`); `ship.js` `envMap` on hull, engines and canopy | the ship's metal and the cockpit glass reflect the nebula |
| Particle effects (extra) | `effects.js` `makeExplosions`: fragments in one InstancedMesh + a glow sprite | explosions when an asteroid is destroyed or hits the ship |

## What I reused

The base is the Week 9 race game (CS405 Grand Prix), adapted to this game:

| From the race code | Used in |
|---|---|
| renderer setup, `await renderer.init()`, the animation loop (step 1, `lib.js` `run`) | `main.js` |
| the error box in `index.html` | `index.html` |
| seeded random numbers `rng` (mulberry32), value noise `noise3` and the fbm loop (`lib.js`) | `randomness.js` |
| `sphUV` spherical mapping (step 5) and the seam fix with `grad` (step 4) | `main.js` `sphUV`, `seamless` |
| the sky dome idea (step 5) | `main.js` sky dome |
| environment map from the sky (step 6) | `main.js` `skyEnv`, `ship.js` |
| bloom and vignette post-processing (step 9) | `post.js` |
| InstancedMesh for many objects (trees and tyre stacks in `lib.js`) | `asteroids.js`, `effects.js` |
| the car as a scene graph (`lib.js` `makeCar`) | `ship.js` (same idea, new ship) |
| the free camera (`lib.js` `CameraRig`) | `cameras.js` God mode |

Written for this project: the Bézier curves and all camera motion, the collision tests, the asteroid field, lasers and explosions, the ship, all textures, the HUD and the game states.

## Assets

There are no downloaded models, textures or fonts.
Every texture is painted in code in `src/textures.js` (nebula sky, planet, rock colour + normal map, hull colour + emissive map, flame alpha, glow).
Every model is built from three.js geometry in code (ship, asteroids, lasers, explosion fragments).

Library: three.js 0.187.0 (MIT licence), installed with npm. Vite is used to run the game.

## AI Use

Had help explaining the game in readme and report. Asked to make a clean structure for the reused code from the race code.
