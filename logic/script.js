// Logic gate simulator: place gates, wire them up, and flip inputs.
//
// Mouse and touch:
//   - drag a gate to move it; click an INPUT to flip it
//   - drag from an output pin to an input pin to wire them
//     (or click the output pin, then click the input pin)
//   - drag a wire off an input pin to remove it
//   - drop a gate on the side panel, right-click it, or press Delete over it to remove it
import { GATE_TYPES, InputNode, simulate, drawCircuit, drawWire } from './gates.js';

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const controlWrapper = document.getElementById('controlWrapper');
const controls = document.getElementById('controls');
const toggleTab = document.getElementById('toggleTab');
const statusEl = document.getElementById('status');

const SAVE_KEY = 'logicCircuit_v1';
const DRAG_THRESHOLD = 5;

let gates = loadCircuit();
let drag = null;    // { gate, offsetX, offsetY, startX, startY, moved }
let wire = null;    // { from, startX, startY, sticky, pickedUp } while drawing a wire
let hover = null;   // pin under the pointer: { gate, kind: 'in' | 'out', index }
let cursor = { x: 0, y: 0 };
let spawnCount = 0;
let controlsVisible = true;

// ---------- Canvas size (sharp on high-DPI screens) ----------
function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
}

window.addEventListener('resize', resizeCanvas);

// ---------- Side panel ----------
toggleTab.addEventListener('click', () => {
    controlsVisible = !controlsVisible;
    controlWrapper.style.transform = controlsVisible ? 'translateX(0)' : 'translateX(calc(-100% + 2rem))';
    toggleTab.textContent = controlsVisible ? '↓' : '↑';
});

document.querySelectorAll('.gateButton').forEach(button => {
    button.addEventListener('click', () => addGate(button.dataset.type));
});

document.getElementById('clearButton').addEventListener('click', () => {
    if (gates.length && confirm('Remove every gate and wire?')) {
        gates = [];
        spawnCount = 0;
        changed();
    }
});

// New gates appear just right of the panel, each a little lower and to the
// right of the last so they don't stack on top of each other.
function addGate(type) {
    const GateClass = GATE_TYPES[type];
    if (!GateClass) return;

    const gate = new GateClass();
    const panel = controlWrapper.getBoundingClientRect();
    const step = (spawnCount++ % 8) * 26;
    // beside the panel, or below it on narrow screens where there's no room beside it
    const besidePanel = Math.max(panel.right, 0) + 40 + 8 * 26 + 60 < window.innerWidth;
    const x = besidePanel ? Math.max(panel.right, 0) + 40 + step : 30 + step;
    const y = besidePanel ? 40 + step : panel.bottom + 30 + step;
    gate.setPosition(clamp(x, 0, window.innerWidth - 70), clamp(y, 0, window.innerHeight - 50));
    gates.push(gate);
    changed();
}

// ---------- Hit testing ----------
function pinAt(x, y, radius) {
    for (let i = gates.length - 1; i >= 0; i--) {
        const gate = gates[i];
        if (gate.hasOutput) {
            const p = gate.getOutputPosition();
            if (Math.hypot(p.x - x, p.y - y) < radius) return { gate, kind: 'out', index: 0 };
        }
        for (let k = 0; k < gate.inputCount; k++) {
            const p = gate.getInputPosition(k);
            if (Math.hypot(p.x - x, p.y - y) < radius) return { gate, kind: 'in', index: k };
        }
    }
    return null;
}

function gateAt(x, y) {
    for (let i = gates.length - 1; i >= 0; i--) {
        if (gates[i].isInside(x, y)) return gates[i];
    }
    return null;
}

function hitRadius(e) {
    return e.pointerType === 'touch' ? 18 : 10;
}

function overPanel(x, y) {
    const r = controls.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

// ---------- Editing ----------
function connect(from, to, index) {
    to.inputs[index] = from; // replaces any wire already on that pin
}

function removeGate(gate) {
    gates = gates.filter(g => g !== gate);
    for (const g of gates) {
        g.inputs = g.inputs.map(source => (source === gate ? null : source));
    }
}

// ---------- Pointer input ----------
canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return; // right-click is handled by contextmenu
    const x = e.clientX;
    const y = e.clientY;
    cursor = { x, y };
    const pin = pinAt(x, y, hitRadius(e));

    // finishing a click-click wire
    if (wire && wire.sticky) {
        if (pin && pin.kind === 'in') connect(wire.from, pin.gate, pin.index);
        wire = null;
        changed();
        return;
    }

    if (pin && pin.kind === 'out') {
        wire = { from: pin.gate, startX: x, startY: y, sticky: false, pickedUp: false };
    } else if (pin && pin.kind === 'in' && pin.gate.inputs[pin.index]) {
        // pick the wire up off this input; drop it on another input or let go to delete it
        wire = { from: pin.gate.inputs[pin.index], startX: x, startY: y, sticky: false, pickedUp: true };
        pin.gate.inputs[pin.index] = null;
        simulate(gates);
    } else {
        const gate = gateAt(x, y);
        if (!gate) return;
        // bring it to the front
        gates = gates.filter(g => g !== gate);
        gates.push(gate);
        drag = { gate, offsetX: x - gate.x, offsetY: y - gate.y, startX: x, startY: y, moved: false };
    }

    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    draw();
});

canvas.addEventListener('pointermove', (e) => {
    const x = e.clientX;
    const y = e.clientY;
    cursor = { x, y };

    if (drag) {
        if (!drag.moved && Math.hypot(x - drag.startX, y - drag.startY) > DRAG_THRESHOLD) {
            drag.moved = true;
        }
        if (drag.moved) {
            drag.gate.setPosition(
                clamp(x - drag.offsetX, 0, window.innerWidth - 60),
                clamp(y - drag.offsetY, 0, window.innerHeight - 40)
            );
            controls.classList.toggle('trash', overPanel(x, y));
        }
        draw();
        return;
    }

    const pin = pinAt(x, y, hitRadius(e));
    hover = wire ? (pin && pin.kind === 'in' ? pin : null) : pin;

    if (hover) canvas.style.cursor = 'crosshair';
    else if (wire) canvas.style.cursor = 'crosshair';
    else {
        const gate = gateAt(x, y);
        canvas.style.cursor = gate ? (gate instanceof InputNode ? 'pointer' : 'grab') : 'default';
    }
    draw();
});

canvas.addEventListener('pointerup', (e) => {
    const x = e.clientX;
    const y = e.clientY;

    if (wire) {
        const pin = pinAt(x, y, hitRadius(e));
        if (pin && pin.kind === 'in') {
            connect(wire.from, pin.gate, pin.index);
            wire = null;
        } else if (!wire.pickedUp && Math.hypot(x - wire.startX, y - wire.startY) < DRAG_THRESHOLD) {
            wire.sticky = true; // it was a click: the next click picks the input
        } else {
            wire = null; // dropped on nothing: no wire
        }
        changed();
        return;
    }

    if (drag) {
        const { gate, moved } = drag;
        drag = null;
        controls.classList.remove('trash');

        if (!moved && gate instanceof InputNode) {
            gate.toggle();
        } else if (moved && overPanel(x, y)) {
            removeGate(gate);
        }
        changed();
    }
});

canvas.addEventListener('pointercancel', () => {
    drag = null;
    wire = null;
    controls.classList.remove('trash');
    changed();
});

// right-click: remove the wire on an input pin, or the gate under the pointer
canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const pin = pinAt(e.clientX, e.clientY, 10);
    if (pin && pin.kind === 'in' && pin.gate.inputs[pin.index]) {
        pin.gate.inputs[pin.index] = null;
    } else {
        const gate = gateAt(e.clientX, e.clientY);
        if (gate) removeGate(gate);
    }
    hover = null;
    changed();
});

window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && wire) {
        wire = null;
        changed();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
        const gate = gateAt(cursor.x, cursor.y);
        if (gate) {
            removeGate(gate);
            changed();
        }
    }
});

// ---------- Simulation, drawing and saving ----------
function changed() {
    const stable = simulate(gates);
    statusEl.textContent = stable ? '' : 'This circuit never settles (it oscillates).';
    draw();
    saveCircuit();
}

function draw() {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    drawCircuit(ctx, gates, hover);

    if (wire) {
        const to = hover && hover.kind === 'in' ? hover.gate.getInputPosition(hover.index) : cursor;
        drawWire(ctx, wire.from.getOutputPosition(), to, wire.from.value, true);
    }
}

function saveCircuit() {
    const data = gates.map(g => ({
        type: g.type,
        x: Math.round(g.x),
        y: Math.round(g.y),
        state: g instanceof InputNode ? g.state : undefined,
        inputs: g.inputs.map(source => (source ? gates.indexOf(source) : -1)),
    }));
    try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch { /* storage unavailable */ }
}

function loadCircuit() {
    try {
        const data = JSON.parse(localStorage.getItem(SAVE_KEY) || '[]');
        const loaded = data.map(d => {
            const GateClass = GATE_TYPES[d.type];
            const gate = GateClass === InputNode ? new InputNode(!!d.state) : new GateClass();
            gate.setPosition(d.x, d.y);
            return gate;
        });
        data.forEach((d, i) => {
            d.inputs.forEach((source, k) => {
                if (source >= 0 && loaded[source]) loaded[i].inputs[k] = loaded[source];
            });
        });
        return loaded;
    } catch {
        return [];
    }
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

resizeCanvas();
changed();
// redraw once the web font has loaded so the gate labels use it
document.fonts?.ready.then(draw);
