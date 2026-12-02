// Mini version of the Pokémon Catcher for the Lab page preview.
// Same core loop as the full game (click to throw, time the ring, an
// auto-thrower in the background) but no shop, levels or saving.

const RING_PERIOD = 1600;   // ms per ring shrink cycle
const AUTO_INTERVAL = 5000; // ms between auto throws
const LIFETIME = 10000;     // ms before a Pokémon wanders off
const MANUAL_BONUS = 1.15;

const $ = id => document.getElementById(id);
const sprite = $("sprite"), ring = $("ring"), ball = $("ball");

let pool = [];
let current = null;
let spawnedAt = 0;
let busy = false;
let autoAcc = 0;
let last = performance.now();
let caught = 0;
const dex = new Set();

const prettyName = n => n.split("-").map(w => w[0].toUpperCase() + w.slice(1)).join(" ");

function ringScale(now) {
  return 1 - ((now % RING_PERIOD) / RING_PERIOD) * 0.8;
}
function ringGrade(s) {
  if (s <= 0.35) return { label: "Excellent!", bonus: 1.5, cls: "excellent" };
  if (s <= 0.6) return { label: "Great!", bonus: 1.25, cls: "great" };
  return { label: "", bonus: 1, cls: "" };
}

// Common Pokémon only, weighted toward the easiest catches (like level 1 in the full game)
function pick() {
  let total = 0;
  for (const p of pool) total += Math.pow(p.captureRate / 255, 3);
  let r = Math.random() * total;
  for (const p of pool) {
    r -= Math.pow(p.captureRate / 255, 3);
    if (r <= 0) return p;
  }
  return pool[pool.length - 1];
}

function spawn() {
  current = pick();
  spawnedAt = performance.now();
  sprite.className = "";
  sprite.src = current.sprite;
  sprite.alt = prettyName(current.name);
}

function say(text) {
  $("msg").textContent = text;
}

function throwBall(manual) {
  if (!current || busy) return;
  busy = true;
  let bonus = 1;
  if (manual) {
    const g = ringGrade(ringScale(performance.now()));
    bonus = MANUAL_BONUS * g.bonus;
    if (g.label) {
      const el = $("grade");
      el.textContent = g.label;
      el.classList.remove("show");
      void el.offsetWidth;
      el.classList.add("show");
    }
  }
  ball.classList.remove("throwing");
  void ball.offsetWidth;
  ball.classList.add("throwing");

  const p = current;
  const success = Math.random() < Math.min(0.98, (p.captureRate / 255) * bonus);
  const who = manual ? "You" : "Auto-thrower";

  setTimeout(() => {
    if (current !== p) { busy = false; return; }
    if (success) {
      caught++;
      dex.add(p.id);
      $("caught").textContent = caught;
      $("dex").textContent = dex.size;
      say(`${who} caught ${prettyName(p.name)}!`);
      sprite.classList.add("gone");
      current = null;
      setTimeout(() => { busy = false; spawn(); }, 600);
    } else {
      say(`${prettyName(p.name)} broke free!`);
      sprite.classList.remove("shake");
      void sprite.offsetWidth;
      sprite.classList.add("shake");
      busy = false;
    }
  }, 450);
}

function loop(now) {
  const dt = Math.min(now - last, 1000);
  last = now;

  const s = ringScale(now);
  ring.style.transform = `translate(-50%, -50%) scale(${s})`;
  ring.className = current ? ringGrade(s).cls : "";
  ring.style.opacity = current ? 1 : 0;

  if (current && !busy && now - spawnedAt > LIFETIME) {
    say(`${prettyName(current.name)} wandered off.`);
    spawn();
  }

  autoAcc += dt;
  if (autoAcc >= AUTO_INTERVAL && current && !busy) {
    autoAcc = 0;
    throwBall(false);
  }
  $("auto-fill").style.width = `${Math.min(100, (autoAcc / AUTO_INTERVAL) * 100)}%`;

  requestAnimationFrame(loop);
}

async function init() {
  try {
    const res = await fetch("pokemon_data.json");
    const all = await res.json();
    pool = all.filter(p => p.captureRate >= 150);
  } catch (e) {
    say("Couldn't load Pokémon data.");
    return;
  }
  $("stage").addEventListener("click", () => throwBall(true));
  spawn();
  requestAnimationFrame(loop);
}

init();
