// Quick checks for the gate logic. Not loaded by the page; run it from the browser
// console on gates.html with:  await import('./test.js')
import { GATE_TYPES, InputNode, OutputNode, NOr, simulate } from './gates.js';

const TRUTH_TABLES = {
    AND:  [false, false, false, true],
    OR:   [false, true, true, true],
    XOR:  [false, true, true, false],
    NAND: [true, true, true, false],
    NOR:  [true, false, false, false],
    XNOR: [true, false, false, true],
};

let passed = 0;
let failed = 0;

function check(name, actual, expected) {
    if (actual === expected) {
        passed++;
    } else {
        failed++;
        console.error(`FAIL ${name}: got ${actual}, expected ${expected}`);
    }
}

// every gate against its truth table (inputs 00, 01, 10, 11)
for (const [type, expected] of Object.entries(TRUTH_TABLES)) {
    [[false, false], [false, true], [true, false], [true, true]].forEach(([a, b], row) => {
        const inA = new InputNode(a);
        const inB = new InputNode(b);
        const gate = new GATE_TYPES[type]();
        gate.inputs = [inA, inB];
        simulate([inA, inB, gate]);
        check(`${type}(${+a}, ${+b})`, gate.output, expected[row]);
    });
}

// SR latch from two cross-coupled NOR gates: feedback must settle, not crash
const set = new InputNode(false);
const reset = new InputNode(false);
const top = new NOr();
const bottom = new NOr();
const q = new OutputNode();
top.inputs = [reset, bottom];
bottom.inputs = [set, top];
q.inputs[0] = top;
const latch = [set, reset, top, bottom, q];

set.toggle(); simulate(latch); set.toggle(); simulate(latch);
check('latch remembers SET', q.output, true);
reset.toggle(); simulate(latch); reset.toggle(); simulate(latch);
check('latch remembers RESET', q.output, false);

// a NAND wired into itself never settles
const nand = new GATE_TYPES.NAND();
nand.inputs = [nand, nand];
check('oscillator is reported', simulate([nand]), false);

console.log(`Logic tests: ${passed} passed, ${failed} failed`);
export { passed, failed };
