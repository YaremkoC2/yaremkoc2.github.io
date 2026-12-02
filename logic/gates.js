// Logic gates shared by the simulator (script.js) and the Lab demo (js/logicDemo.js).
//
// Each gate stores its current value. simulate() recomputes every gate in
// repeated passes until nothing changes, so circuits with feedback (like an
// SR latch) settle instead of recursing forever.

export const COLORS = {
    ink: '#0F172A',
    muted: '#64748B',
    body: '#FFFFFF',
    on: '#4F46E5',        // indigo: a 1
    off: '#94A3B8',       // slate: a 0
    offFill: '#E2E8F0',
    highlight: '#06B6D4', // cyan ring around the pin under the pointer
};

const W = 60;
const H = 40;

class Gate {
    static type = 'GATE';
    static inputCount = 2;
    static hasOutput = true;
    static negated = false;

    constructor() {
        this.x = 0;
        this.y = 0;
        this.inputs = [null, null]; // the gates wired into each input pin
        this.value = false;         // current output
    }

    get type() { return this.constructor.type; }
    get inputCount() { return this.constructor.inputCount; }
    get hasOutput() { return this.constructor.hasOutput; }
    get output() { return this.value; }

    inputValue(index) {
        return this.inputs[index]?.value ?? false;
    }

    // The gate's logic. Subclasses override this.
    evaluate(a, b) {
        return false;
    }

    compute() {
        const result = this.evaluate(this.inputValue(0), this.inputValue(1));
        return this.constructor.negated ? !result : result;
    }

    setPosition(x, y) {
        this.x = x;
        this.y = y;
    }

    isInside(x, y) {
        return x >= this.x && x <= this.x + W && y >= this.y && y <= this.y + H;
    }

    getOutputPosition() {
        return { x: this.x + W, y: this.y + H / 2 };
    }

    getInputPosition(index) {
        return { x: this.x, y: this.y + (index === 0 ? 10 : 30) };
    }

    // Outline of the gate symbol. Subclasses override this.
    bodyPath(ctx, x, y) {
        ctx.rect(x + 8, y, 44, H);
    }

    draw(ctx) {
        const { x, y } = this;

        // short leads from the pins to the body, coloured by their value
        ctx.lineWidth = 2;
        for (let i = 0; i < this.inputCount; i++) {
            const p = this.getInputPosition(i);
            line(ctx, p.x, p.y, x + 14, p.y, this.inputValue(i) ? COLORS.on : COLORS.off);
        }
        line(ctx, x + 42, y + H / 2, x + W, y + H / 2, this.value ? COLORS.on : COLORS.off);

        // the symbol
        ctx.beginPath();
        this.bodyPath(ctx, x, y);
        ctx.fillStyle = COLORS.body;
        ctx.fill();
        ctx.strokeStyle = COLORS.ink;
        ctx.stroke();

        // the small circle on NAND, NOR and XNOR
        if (this.constructor.negated) {
            ctx.beginPath();
            ctx.arc(x + 51, y + H / 2, 4, 0, Math.PI * 2);
            ctx.fillStyle = COLORS.body;
            ctx.fill();
            ctx.stroke();
        }

        ctx.fillStyle = COLORS.muted;
        ctx.font = '600 9px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.type, x + 26, y + H / 2 + 0.5);
    }

    // Pin dots. highlight is the pin under the pointer, if any: { gate, kind, index }.
    drawPins(ctx, highlight) {
        const pins = [];
        for (let i = 0; i < this.inputCount; i++) {
            pins.push({ pos: this.getInputPosition(i), on: this.inputValue(i), kind: 'in', index: i });
        }
        if (this.hasOutput) {
            pins.push({ pos: this.getOutputPosition(), on: this.value, kind: 'out', index: 0 });
        }

        for (const pin of pins) {
            const lit = highlight && highlight.gate === this &&
                highlight.kind === pin.kind && (highlight.index ?? 0) === pin.index;
            if (lit) {
                ctx.beginPath();
                ctx.arc(pin.pos.x, pin.pos.y, 9, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(6, 182, 212, 0.2)';
                ctx.fill();
                ctx.lineWidth = 2;
                ctx.strokeStyle = COLORS.highlight;
                ctx.stroke();
            }
            ctx.beginPath();
            ctx.arc(pin.pos.x, pin.pos.y, 4, 0, Math.PI * 2);
            ctx.fillStyle = pin.on ? COLORS.on : COLORS.body;
            ctx.fill();
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = COLORS.ink;
            ctx.stroke();
        }
    }
}

// D-shaped AND symbol
function andPath(ctx, x, y) {
    ctx.moveTo(x + 8, y);
    ctx.lineTo(x + 26, y);
    ctx.arc(x + 26, y + H / 2, H / 2, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(x + 8, y + H);
    ctx.closePath();
}

// curved OR symbol
function orPath(ctx, x, y) {
    ctx.moveTo(x + 8, y);
    ctx.quadraticCurveTo(x + 32, y, x + 47, y + H / 2);
    ctx.quadraticCurveTo(x + 32, y + H, x + 8, y + H);
    ctx.quadraticCurveTo(x + 20, y + H / 2, x + 8, y);
    ctx.closePath();
}

class And extends Gate {
    static type = 'AND';
    evaluate(a, b) { return a && b; }
    bodyPath(ctx, x, y) { andPath(ctx, x, y); }
}

class Or extends Gate {
    static type = 'OR';
    evaluate(a, b) { return a || b; }
    bodyPath(ctx, x, y) { orPath(ctx, x, y); }
}

class Xor extends Gate {
    static type = 'XOR';
    evaluate(a, b) { return a !== b; }
    bodyPath(ctx, x, y) { orPath(ctx, x, y); }

    draw(ctx) {
        super.draw(ctx);
        // the extra curve behind the OR shape
        const { x, y } = this;
        ctx.beginPath();
        ctx.moveTo(x + 2, y);
        ctx.quadraticCurveTo(x + 14, y + H / 2, x + 2, y + H);
        ctx.lineWidth = 2;
        ctx.strokeStyle = COLORS.ink;
        ctx.stroke();
    }
}

class NAnd extends And {
    static type = 'NAND';
    static negated = true;
}

class NOr extends Or {
    static type = 'NOR';
    static negated = true;
}

class XNor extends Xor {
    static type = 'XNOR';
    static negated = true;
}

// A switch you click to flip between 0 and 1.
class InputNode extends Gate {
    static type = 'INPUT';
    static inputCount = 0;

    constructor(initial = false) {
        super();
        this.state = initial;
        this.value = initial;
    }

    compute() {
        return this.state;
    }

    toggle() {
        this.state = !this.state;
        this.value = this.state;
    }

    draw(ctx) {
        const { x, y } = this;
        ctx.lineWidth = 2;
        line(ctx, x + 50, y + H / 2, x + W, y + H / 2, this.state ? COLORS.on : COLORS.off);

        ctx.beginPath();
        ctx.roundRect(x + 2, y + 4, 48, 32, 8);
        ctx.fillStyle = this.state ? COLORS.on : COLORS.offFill;
        ctx.fill();
        ctx.strokeStyle = COLORS.ink;
        ctx.stroke();

        ctx.fillStyle = this.state ? '#FFFFFF' : COLORS.ink;
        ctx.font = '700 15px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.state ? '1' : '0', x + 26, y + H / 2 + 1);
    }
}

// A lamp that shows the value wired into it.
class OutputNode extends Gate {
    static type = 'OUTPUT';
    static inputCount = 1;
    static hasOutput = false;

    compute() {
        return this.inputValue(0);
    }

    getInputPosition() {
        return { x: this.x, y: this.y + H / 2 };
    }

    draw(ctx) {
        const { x, y } = this;
        ctx.lineWidth = 2;
        line(ctx, x, y + H / 2, x + 22, y + H / 2, this.value ? COLORS.on : COLORS.off);

        ctx.beginPath();
        ctx.arc(x + 38, y + H / 2, 16, 0, Math.PI * 2);
        ctx.fillStyle = this.value ? COLORS.on : COLORS.offFill;
        ctx.fill();
        if (this.value) {
            ctx.shadowColor = 'rgba(79, 70, 229, 0.6)';
            ctx.shadowBlur = 12;
            ctx.fill();
            ctx.shadowBlur = 0;
        }
        ctx.strokeStyle = COLORS.ink;
        ctx.stroke();

        ctx.fillStyle = this.value ? '#FFFFFF' : COLORS.ink;
        ctx.font = '700 15px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.value ? '1' : '0', x + 38, y + H / 2 + 1);
    }
}

function line(ctx, x1, y1, x2, y2, color) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = color;
    ctx.stroke();
}

// Gate classes by the type names used on the buttons and in saved circuits.
export const GATE_TYPES = {
    AND: And, OR: Or, XOR: Xor, NAND: NAnd, NOR: NOr, XNOR: XNor,
    INPUT: InputNode, OUTPUT: OutputNode,
};

// Recompute every gate until the circuit is stable. Gates update one at a time
// using their neighbours' latest values, which lets latches settle. Returns
// false if the circuit is still changing after maxPasses (an oscillator).
export function simulate(gates, maxPasses = 50) {
    for (let pass = 0; pass < maxPasses; pass++) {
        let changed = false;
        for (const gate of gates) {
            const next = gate.compute();
            if (next !== gate.value) {
                gate.value = next;
                changed = true;
            }
        }
        if (!changed) return true;
    }
    return false;
}

// A curved wire from an output pin to an input pin.
export function drawWire(ctx, from, to, on, preview = false) {
    const bend = Math.max(30, Math.abs(to.x - from.x) / 2);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.bezierCurveTo(from.x + bend, from.y, to.x - bend, to.y, to.x, to.y);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = on ? COLORS.on : COLORS.off;
    ctx.setLineDash(preview ? [6, 5] : []);
    ctx.stroke();
    ctx.setLineDash([]);
}

// Draw every wire, then the gates on top, then their pins.
export function drawCircuit(ctx, gates, highlight = null) {
    ctx.lineCap = 'round';
    for (const gate of gates) {
        for (let i = 0; i < gate.inputCount; i++) {
            const source = gate.inputs[i];
            if (source) {
                drawWire(ctx, source.getOutputPosition(), gate.getInputPosition(i), source.value);
            }
        }
    }
    for (const gate of gates) gate.draw(ctx);
    for (const gate of gates) gate.drawPins(ctx, highlight);
}

export { Gate, And, Or, Xor, NAnd, NOr, XNor, InputNode, OutputNode };
