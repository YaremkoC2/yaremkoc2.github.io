// Import tetrominos
import { Tetromino, IShape, JShape, LShape, OShape, SShape, TShape, ZShape} from './tetromino.js';

// classic random function for arrays
Array.prototype.random = function () 
{
    return this[Math.floor((Math.random()*this.length))];
}

// array to pick random pieces from 
const pieces = [IShape, JShape, LShape, OShape, SShape, TShape, ZShape];

// Game class
class Game 
{
    constructor(cells, grid, next, held) 
    {
        this.grid = grid;        // reference to the DOM grid
        this.cells = cells;      // array of cells in the grid
        this.linesCleared = 0;   // used for level up
        this.score = 0;          // current score
        this.level = 1;          // current level
        this.speed = 1000;       // initial speed (tick rate)
        this.intervalId = null;  // for game loop
        this.next = next;        // reference to the next piece display
        this.held = held;        // reference to the held piece display
        this.heldPiece = null;   // no held piece initially
        this.heldFlag = false;   // flag to check if a piece has been held
        this.over = false;       // set once the game ends; ignores input after that

        // Initialize the game with random pieces
        this.nextPiece = new (pieces.random())(this.cells, this.next, this.held);
        this.nextPiece.draw(this.nextPiece.display, this.nextPiece.next);
        this.currentPiece = new (pieces.random())(this.cells, this.next, this.held);
        this.currentPiece.draw(this.currentPiece.rotations[this.currentPiece.index], this.currentPiece.cells, this.currentPiece.position);
    }

    // Game tick (also used for soft drop with the down arrow)
    tick()
    {
        if (this.over) return;

        // Move the current piece down; nothing else to do if it moved
        if (this.currentPiece.moveDown()) return;

        // The piece locked. Clear lines and spawn the next piece right away, so the
        // locked piece can never be moved again (that used to leave invisible blocks)
        this.clearLines();
        this.updateScore();
        this.checkGameOver();
        if (!this.over) this.spawnNextPiece();
    }

    // Move next piece to current and create a new next piece
    spawnNextPiece()
    {
        this.currentPiece = this.nextPiece;
        this.nextPiece.erase(this.nextPiece.display, this.nextPiece.next);
        this.nextPiece = new (pieces.random())(this.cells, this.next, this.held);
        this.nextPiece.draw(this.nextPiece.display, this.nextPiece.next);
        this.heldFlag = false; // reset held flag for next piece

        // No room to spawn: the stack has reached the top
        if (!this.currentPiece.isValidPosition()) this.gameOver();

        this.currentPiece.draw(this.currentPiece.rotations[this.currentPiece.index], this.currentPiece.cells, this.currentPiece.position);
    }

    // Player input, ignored once the game is over
    moveLeft()  { if (!this.over) this.currentPiece.moveLeft(); }
    moveRight() { if (!this.over) this.currentPiece.moveRight(); }
    rotate()    { if (!this.over) this.currentPiece.rotate(); }
    softDrop()  { this.tick(); }

    // Check for completed lines
    clearLines() 
    {
        let numCleared = 0; // track number of cleared lines on this tick

        // Check each row for completed lines
        for (let row = 0; row < 20; row++) 
        {
            const start = row * 10;
            const line = this.cells.slice(start, start + 10);

            if (line.every(cell => cell.classList.contains('taken'))) 
            {
                // Clear the line
                line.forEach(cell => {
                    cell.classList.remove('taken');
                    cell.style.backgroundColor = '';
                });

                // Remove cleared cells from the DOM and array
                this.cells.splice(start, 10);

                // Create 10 new empty cells at the top
                const newCells = Array(10).fill(null).map(() => {
                    const cell = document.createElement('div');
                    cell.classList.add('cell');
                    return cell;
                });

                // Insert new cells at the beginning
                this.cells.unshift(...newCells);

                // Rebuild the grid DOM
                this.grid.innerHTML = ''; // Clear grid
                this.cells.forEach(cell => this.grid.appendChild(cell)); // Re-render

                numCleared++;
            }
        }
        
        // Update score based on number of cleared lines
        if (numCleared == 1) this.score += 100 * this.level;
        if (numCleared == 2) this.score += 300 * this.level;
        if (numCleared == 3) this.score += 500 * this.level;
        if (numCleared == 4) this.score += 800 * this.level;

        // Update lines cleared
        this.linesCleared += numCleared;
        if (this.linesCleared >= 10) 
        {
            this.level++;
            this.linesCleared -= 10;
            this.speed = Math.max(100, this.speed - 100);
            this.startGameLoop(); 
        }
    }

    // Update the score display
    updateScore() 
    {
        const scoreDisplay = document.getElementById('score');
        scoreDisplay.innerText = `Score : ${this.score}`;
        const levelDisplay = document.getElementById('level');
        levelDisplay.innerText = `Level : ${this.level}`;
    }

    // method to start or restart the game loop
    startGameLoop() 
    {
        if (this.intervalId) clearInterval(this.intervalId);
        this.intervalId = setInterval(() => this.tick(), this.speed);
    }

    // method to hold the current piece
    holdPiece() 
    {
        if (this.over || this.heldFlag) return; // can't hold again until next piece is placed

        this.currentPiece.erase(this.currentPiece.rotations[this.currentPiece.index], this.currentPiece.cells, this.currentPiece.position);

        // The piece going into hold always comes back out at the top, unrotated
        // (before, the first held piece kept the spot it had fallen to)
        const goingIntoHold = this.currentPiece;
        goingIntoHold.position = 4;
        goingIntoHold.index = 0;

        if (this.heldPiece)
        {
            // Swap current piece with held piece
            this.heldPiece.erase(this.heldPiece.display, this.held);
            this.currentPiece = this.heldPiece;
        }
        else
        {
            // If no held piece, the next piece becomes current
            this.nextPiece.erase(this.nextPiece.display, this.nextPiece.next);
            this.currentPiece = this.nextPiece;
            this.nextPiece = new (pieces.random())(this.cells, this.next, this.held);
            this.nextPiece.draw(this.nextPiece.display, this.nextPiece.next);
        }

        this.heldPiece = goingIntoHold;
        this.heldPiece.draw(this.heldPiece.display, this.held);

        if (!this.currentPiece.isValidPosition()) this.gameOver();
        this.currentPiece.draw(this.currentPiece.rotations[this.currentPiece.index], this.currentPiece.cells, this.currentPiece.position);

        // Set flag to prevent holding again until next piece is placed
        this.heldFlag = true;
    }

    // check for game over
    checkGameOver()
    {
        // If the top row has any taken cells, game over
        if (this.cells.slice(0, 10).some(cell => cell.classList.contains('taken')))
        {
            this.gameOver();
        }
    }

    gameOver()
    {
        if (this.over) return;
        this.over = true;
        clearInterval(this.intervalId);
        // let the last piece render before the alert blocks the page
        setTimeout(() => alert('Game Over! Your score: ' + this.score), 50);
    }
}

export { Game };
