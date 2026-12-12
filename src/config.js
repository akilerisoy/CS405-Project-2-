import * as THREE from 'three/webgpu';

export const CONFIG = {
    //the planet
    planetDistance: 6000,  planetRadius: 700, winFactor: 1.5, 

    //the ship
    startSpeed: 60, minSpeed: 40, maxSpeed: 80,
    speedChange: 30, steerSpeed: 32, 
    corridorX: 35, corridorY: 40,
    shipRadius: 1.5, // used in collisions
    lives: 3, invulnerableTime: 2.0,

    //lasers
    laserSpeed: 500 , laserLife: 1.5, fireInterval: 0.15,// limited fire rate

    //asteroids
    asteroidCount: 150, asteroidStartZ: -250, // we fly towards -z, (+z is towards us)

    //the camera
    near: 0.5, far: 12000,
    skyRadius: 10000

}

// a unit vector pointing toward the star
export const STAR_DIR = new THREE.Vector3(1.0, 0.28, 0.18).normalize();

// the planets centre as a position: distance 6000 in the −z (forward) direction
export const PLANET_CENTRE = new THREE.Vector3(0, 0, -CONFIG.planetDistance);
