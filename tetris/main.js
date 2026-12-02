// import game logic 
import { Game } from './game.js';

// Initialize
let game;
document.getElementById('game-container').style.display = 'none';

// Set up the game grid
const gameGrid = document.getElementById('tetris-grid');
for (let i = 0; i < 200; i++) 
{
  const cell = document.createElement('div');
  cell.classList.add('cell');
  gameGrid.appendChild(cell);
}

// set up next piece display
const nextGrid = document.getElementById('next-piece');
for (let i = 0; i < 16; i++) 
{
  const cell = document.createElement('div');
  cell.classList.add('cell');
  nextGrid.appendChild(cell);
}

// set up the held piece display
const heldGrid = document.getElementById('held-piece');
for (let i = 0; i < 16; i++) 
{
  const cell = document.createElement('div');
  cell.classList.add('cell');
  heldGrid.appendChild(cell);
}

// get all cells from the grids
const gameCells = Array.from(gameGrid.children);
const nextCells = Array.from(nextGrid.children);
const heldCells = Array.from(heldGrid.children);

// Start game when button is clicked
document.getElementById('start-btn').addEventListener('click', e => {
    e.currentTarget.blur(); // otherwise Space (hold) would also "click" this button again
    document.getElementById('game-container').style.display = 'flex';

    // Start a fresh game the first time, or after a game over
    if (!game || game.over) {
        if (game) {
            gameCells.forEach(cell => {
                cell.classList.remove('taken');
                cell.style.backgroundColor = '';
            });
            [...nextCells, ...heldCells].forEach(cell => cell.style.backgroundColor = '');
        }
        game = new Game(gameCells, gameGrid, nextCells, heldCells);
        game.updateScore();
    }
    game.startGameLoop();
});

// Modal functionality
const modal = document.getElementById('modal');
const controlsBtn = document.getElementById('controls-btn');
const closeModal = document.getElementById('close-modal');

controlsBtn.addEventListener('click', () => {
    modal.style.display = 'flex';
});

closeModal.addEventListener('click', () => {
    modal.style.display = 'none';
});

window.addEventListener('click', (e) => {
    if (e.target === modal) modal.style.display = 'none';
});

// Add event listeners for controls
document.addEventListener('keydown', e => {
    if (!game) return; // keys do nothing before the game starts

    const actions = {
        ArrowLeft: () => game.moveLeft(),
        ArrowRight: () => game.moveRight(),
        ArrowDown: () => game.softDrop(),
        ArrowUp: () => game.rotate(),
        ' ': () => game.holdPiece(),
    };
    const action = actions[e.key];
    if (!action) return;

    e.preventDefault(); // stop arrows/space from scrolling the page
    action();
});
