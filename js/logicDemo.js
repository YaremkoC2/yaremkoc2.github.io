// Lab preview of the logic simulator: two inputs into an XOR gate. Click the inputs to flip them.
import { Xor, InputNode, OutputNode, simulate, drawCircuit } from '../logic/gates.js';

const canvas = document.getElementById('logic');
const ctx = canvas.getContext('2d');

// draw at the screen's pixel density so it stays sharp; CSS scales it to fit the card
const WIDTH = 300;
const HEIGHT = 200;
const dpr = window.devicePixelRatio || 1;
canvas.width = WIDTH * dpr;
canvas.height = HEIGHT * dpr;
canvas.style.width = WIDTH + 'px';
canvas.style.height = 'auto';
ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

const inputA = new InputNode();
inputA.setPosition(20, 30);

const inputB = new InputNode(true);
inputB.setPosition(20, 130);

const xorGate = new Xor();
xorGate.setPosition(125, 80);

const output = new OutputNode();
output.setPosition(220, 80);

xorGate.inputs = [inputA, inputB];
output.inputs[0] = xorGate;

const gates = [inputA, inputB, xorGate, output];

function render() {
    simulate(gates);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    drawCircuit(ctx, gates);
}

// pointer position in drawing coordinates, even when the card shrinks the canvas
function toCanvas(e) {
    const rect = canvas.getBoundingClientRect();
    return {
        x: (e.clientX - rect.left) * (WIDTH / rect.width),
        y: (e.clientY - rect.top) * (HEIGHT / rect.height),
    };
}

function inputAt(e) {
    const { x, y } = toCanvas(e);
    return gates.find(g => g instanceof InputNode && g.isInside(x, y));
}

canvas.addEventListener('pointerup', (e) => {
    const input = inputAt(e);
    if (input) {
        input.toggle();
        render();
    }
});

canvas.addEventListener('pointermove', (e) => {
    canvas.style.cursor = inputAt(e) ? 'pointer' : 'default';
});

render();
document.fonts?.ready.then(render);
