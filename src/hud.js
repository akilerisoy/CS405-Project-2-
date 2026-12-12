import { CONFIG } from './config.js';

// controls
const CONTROLS = `<pre>
arrows  steer
W / S   speed
Space   fire
C       chase / cockpit view
P       pause
G       God mode (drag, W A S D, Q E, Shift)
R       restart</pre>`; // all the keys for the start screen

export function makeHud() {
  const hud = document.getElementById('hud'), stateLine = document.getElementById('state'), overlay = document.getElementById('overlay'); // find the boxes
  const cache = {}; // what each box shows now
  const set = (el, name, html) => { if (cache[name] !== html) { el.innerHTML = html; cache[name] = html; } }; // only touch the page when the text changes
  return {
    update(game, director, planetCentre) { // every frame
      const toSurface = Math.max(0, game.position.distanceTo(planetCentre) - CONFIG.planetRadius); // distance to the planet's surface
      set(hud, 'hud', `LIVES ${Math.max(0, game.lives)}<br>SCORE ${game.score}<br>DISTANCE ${Math.round(toSurface)} m<br>SPEED ${Math.round(game.speed)} m/s`); // G7
      const s = game.state;
      set(stateLine, 'state', s === 'paused' ? 'PAUSED · P to continue' : s === 'god' ? 'GOD MODE · drag to look · W A S D Q E move · G to go back'
        : s === 'returning' ? 'returning to the ship' : ''); // one line for pause and God mode
      let card = ''; // the card in the middle: start, game over, win (G8)
      if (s === 'start') card = `<h1>SPACE RACER</h1>${CONTROLS}<p>Enter to start</p>`;
      if (s === 'gameover') card = `<h1>GAME OVER</h1><p>Score ${game.score}</p><p>R to restart</p>`;
      if (s === 'win') card = `<h1>YOU WIN</h1><p>Score ${game.score}</p><p>R to restart</p>`;
      set(overlay, 'overlay', card ? `<div class="card">${card}</div>` : ''); // no card while playing
    },
  };
}