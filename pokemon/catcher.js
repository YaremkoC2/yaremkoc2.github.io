// ===================== Pokémon Catcher — idle edition =====================
// Active play: click the Pokémon to throw your selected ball. Time it with the
// shrinking ring for a bonus. Passive play: the auto-thrower lobs Poké Balls on
// a timer, the ball maker produces Poké Balls, and progress continues (at a
// reduced rate) while you're away.

const SAVE_KEY = "pokemonIdleSave_v1";
const SPRITE_BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/";

const BALLS = {
    pokeball:   { name: "Poké Ball",   sprite: SPRITE_BASE + "poke-ball.png",   mult: 1.0, price: 10 },
    greatball:  { name: "Great Ball",  sprite: SPRITE_BASE + "great-ball.png",  mult: 1.5, price: 40 },
    ultraball:  { name: "Ultra Ball",  sprite: SPRITE_BASE + "ultra-ball.png",  mult: 2.0, price: 100 },
    masterball: { name: "Master Ball", sprite: SPRITE_BASE + "master-ball.png", mult: Infinity, price: 10000 },
};
const BALL_ORDER = ["pokeball", "greatball", "ultraball", "masterball"];

const UPGRADES = {
    // auto and maker max out where their interval reaches the 1s floor
    auto:  { name: "Auto-thrower", desc: "Throws Poké Balls faster", base: 75,   growth: 1.8, max: 20 },
    maker: { name: "Ball maker",   desc: "Makes Poké Balls faster", base: 60,   growth: 1.8, max: 22 },
    ring:  { name: "Steady hand",  desc: "Wider timing window",     base: 150,  growth: 1.8, max: 5 },
    lure:  { name: "Lure",         desc: "Rarer Pokémon spawn more", base: 1000, growth: 2.2, max: 10 },
    charm: { name: "Shiny charm",  desc: "Better shiny odds",       base: 2000, growth: 2.5, max: 5 },
};

// ---- Tuning ----
const MANUAL_BONUS = 1.15;       // hand throws catch better than auto
const MAX_CATCH = 0.98;          // non-Master Ball cap
const RING_PERIOD = 1600;        // ms per ring shrink cycle
const SPAWN_DELAY = 1200;        // ms between a Pokémon leaving and the next appearing
const LIFETIME_COMMON = 15000;   // ms before a Pokémon wanders off
const LIFETIME_RARE = 8000;
const RARE_RATE = 75;            // captureRate at or below this counts as rare
const MANUAL_COOLDOWN = 300;     // ms between hand throws
const OFFLINE_RATE = 0.5;        // offline progress runs at half speed
const OFFLINE_CAP = 8 * 3600 * 1000;
const BASE_SHINY_ODDS = 4096;

// ---- Derived values ----
const autoInterval = () => Math.max(1000, 8000 * Math.pow(0.9, state.upgrades.auto));
const makerInterval = () => Math.max(1000, 10000 * Math.pow(0.9, state.upgrades.maker));
// XP to go from `level` to the next. Grows faster than the XP per catch does, so
// later levels take hours. Rough targets with the auto-thrower and occasional
// check-ins: level 6 in ~2h, level 11 in ~10h, every Pokémon (level 16) in ~30h.
const xpToNext = level => Math.round(80 * Math.pow(level, 2.5));
const shinyOdds = () => Math.round(BASE_SHINY_ODDS / (1 + state.upgrades.charm * 0.5));
const upgradeCost = key => Math.round(UPGRADES[key].base * Math.pow(UPGRADES[key].growth, state.upgrades[key]));

// Level gates which Pokémon can appear at all (from the original design note)
function minCaptureRate(level) {
    if (level <= 5) return 150;
    if (level <= 10) return 120;
    if (level <= 15) return 80;
    return 0;
}
// Within the pool, weight = (captureRate/255)^k. High k = commons dominate.
// k eases down as you level and with the Lure upgrade, but rares stay rare.
function rarityExponent(level) {
    return Math.max(0.5, 3 - (level - 1) * 0.1 - state.upgrades.lure * 0.15);
}

const moneyFor = rate => Math.round(10 + Math.pow((255 - rate) / 255, 2) * 200);
const xpFor = rate => Math.round(5 + (255 - rate) / 4);

// ===================== State =====================
function freshState() {
    return {
        money: 100,
        level: 1, xp: 0, xpNeeded: xpToNext(1),
        balls: { pokeball: 15, greatball: 0, ultraball: 0, masterball: 0 },
        upgrades: { auto: 0, maker: 0, ring: 0, lure: 0, charm: 0 },
        collection: {},      // id -> { count, shiny }
        stats: { caught: 0, thrown: 0 },
        selectedBall: "pokeball",
        autoOn: true,
        lastSaved: Date.now(),
    };
}

let state = freshState();
let pokemonList = [];
let byId = {};
let pool = null;             // { list, cumulative, total } cached per level/lure

// Runtime (not saved)
let current = null;          // { data, isShiny, spawnedAt, lifetime }
let nextSpawnAt = 0;
let autoAcc = 0, makerAcc = 0;
let lastTick = performance.now();
let lastManual = 0;
let busy = false;            // during throw animation
let collectionDirty = true;

// ===================== Save / load =====================
function save() {
    state.lastSaved = Date.now();
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable */ }
}
function load() {
    try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) return false;
        const saved = JSON.parse(raw);
        const base = freshState();
        state = {
            ...base, ...saved,
            balls: { ...base.balls, ...saved.balls },
            upgrades: { ...base.upgrades, ...saved.upgrades },
            stats: { ...base.stats, ...saved.stats },
            collection: saved.collection || {},
        };
        // older saves used a gentler curve: keep the level, use the new requirement,
        // and don't let upgrades sit above the new maximums
        state.xpNeeded = xpToNext(state.level);
        state.xp = Math.min(state.xp, state.xpNeeded - 1);
        for (const key in UPGRADES) state.upgrades[key] = Math.min(state.upgrades[key], UPGRADES[key].max);
        return true;
    } catch (e) {
        return false;
    }
}
function resetGame() {
    if (!confirm("Erase all progress and start over?")) return;
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    state = freshState();
    pool = null;
    current = null;
    nextSpawnAt = 0;
    collectionDirty = true;
    document.getElementById("log").innerHTML = "";
    log("New game started. Good luck, trainer!");
    renderAll();
}

// ===================== Spawning =====================
function getPool() {
    const key = state.level + ":" + state.upgrades.lure;
    if (pool && pool.key === key) return pool;
    const min = minCaptureRate(state.level);
    const k = rarityExponent(state.level);
    const list = pokemonList.filter(p => p.captureRate >= min);
    const cumulative = [];
    let total = 0;
    for (const p of list) {
        total += Math.pow(p.captureRate / 255, k);
        cumulative.push(total);
    }
    pool = { key, list, cumulative, total };
    return pool;
}
function pickPokemon() {
    const { list, cumulative, total } = getPool();
    const r = Math.random() * total;
    let lo = 0, hi = cumulative.length - 1;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cumulative[mid] < r) lo = mid + 1; else hi = mid;
    }
    return list[lo];
}
function rollShiny() {
    return Math.random() * shinyOdds() < 1;
}

function spawn(now) {
    const data = pickPokemon();
    const rare = data.captureRate <= RARE_RATE;
    current = {
        data,
        isShiny: rollShiny(),
        spawnedAt: now,
        lifetime: rare ? LIFETIME_RARE : LIFETIME_COMMON,
        rare,
    };
    renderEncounter();
    if (current.isShiny) log(`✨ A shiny ${prettyName(data.name)} appeared!`, "shiny");
    else if (rare) log(`A rare ${prettyName(data.name)} appeared! It won't stay long…`, "rare");
}
function despawn(now) {
    current = null;
    nextSpawnAt = now + SPAWN_DELAY;
    renderEncounter();
}

// ===================== Catching =====================
function catchChance(rate, ballKey, bonus) {
    if (ballKey === "masterball") return 1;
    return Math.min(MAX_CATCH, (rate * BALLS[ballKey].mult / 255) * bonus);
}

// Ring scale goes 1 → 0.2 repeatedly. Smaller ring at throw time = bigger bonus.
function ringScale(now) {
    const t = (now % RING_PERIOD) / RING_PERIOD;
    return 1 - t * 0.8;
}
function ringGrade(scale) {
    const widen = state.upgrades.ring * 0.06;
    if (scale <= 0.35 + widen) return { label: "Excellent!", bonus: 1.5 };
    if (scale <= 0.6 + widen) return { label: "Great!", bonus: 1.25 };
    return { label: "Nice", bonus: 1.0 };
}

function manualThrow() {
    const now = performance.now();
    if (!current || busy || now - lastManual < MANUAL_COOLDOWN) return;
    const ballKey = state.selectedBall;
    if (state.balls[ballKey] <= 0) {
        log(`You're out of ${BALLS[ballKey].name}s!`, "warn");
        return;
    }
    lastManual = now;
    const grade = ringGrade(ringScale(now));
    flashGrade(grade.label);
    attemptCatch(ballKey, MANUAL_BONUS * grade.bonus, true);
}

function autoThrow() {
    if (!current || busy || state.balls.pokeball <= 0) return false;
    attemptCatch("pokeball", 1, false);
    return true;
}

function attemptCatch(ballKey, bonus, manual) {
    state.balls[ballKey]--;
    state.stats.thrown++;
    const p = current.data;
    const caught = Math.random() < catchChance(p.captureRate, ballKey, bonus);
    const name = prettyName(p.name);
    const who = manual ? "You" : "Auto-thrower";

    busy = true;
    const sprite = document.getElementById("encounter-sprite");
    const ballImg = document.getElementById("thrown-ball");
    ballImg.src = BALLS[ballKey].sprite;
    ballImg.classList.remove("throwing");
    void ballImg.offsetWidth;
    ballImg.classList.add("throwing");

    setTimeout(() => {
        busy = false;
        if (!current || current.data !== p) return;
        if (caught) {
            const shiny = current.isShiny;
            const money = moneyFor(p.captureRate) * (shiny ? 10 : 1);
            const xp = xpFor(p.captureRate) * (shiny ? 10 : 1);
            const isNew = registerCatch(p, shiny);
            state.money += money;
            log(`${who} caught ${shiny ? "✨ shiny " : ""}${name}! +$${money}, +${xp} XP${isNew ? " — new Pokédex entry!" : ""}`,
                shiny ? "shiny" : isNew ? "new" : "catch");
            gainXP(xp);
            sprite.classList.add("caught");
            setTimeout(() => despawn(performance.now()), 350);
        } else {
            log(`${name} broke free from ${who === "You" ? "your" : "the"} ${BALLS[ballKey].name}.`, "miss");
            sprite.classList.remove("shake");
            void sprite.offsetWidth;
            sprite.classList.add("shake");
        }
        renderStats();
        renderBalls();
    }, 450);
}

function registerCatch(p, shiny) {
    state.stats.caught++;
    const entry = state.collection[p.id];
    collectionDirty = true;
    if (!entry) {
        state.collection[p.id] = { count: 1, shiny };
        return true;
    }
    entry.count++;
    if (shiny) entry.shiny = true;
    return false;
}

function gainXP(amount, quiet) {
    state.xp += amount;
    while (state.xp >= state.xpNeeded) {
        state.xp -= state.xpNeeded;
        state.level++;
        state.xpNeeded = xpToNext(state.level);
        if (!quiet) {
            const min = minCaptureRate(state.level);
            const unlocked = min < minCaptureRate(state.level - 1);
            log(`🎉 Level ${state.level}!${unlocked ? " Tougher Pokémon can now appear." : ""}`, "level");
        }
    }
}

// ===================== Shop =====================
function buyBall(key, qty) {
    const cost = BALLS[key].price * qty;
    if (state.money < cost) return;
    state.money -= cost;
    state.balls[key] += qty;
    renderStats(); renderBalls(); renderShop();
}
function buyUpgrade(key) {
    if (state.upgrades[key] >= UPGRADES[key].max) return;
    const cost = upgradeCost(key);
    if (state.money < cost) return;
    state.money -= cost;
    state.upgrades[key]++;
    pool = null;
    log(`Upgraded ${UPGRADES[key].name} to level ${state.upgrades[key]}.`, "level");
    renderStats(); renderShop();
}

// ===================== Offline progress =====================
// Simulates the auto-thrower + ball maker for the time away, at OFFLINE_RATE.
function applyOfflineProgress(elapsedMs) {
    const elapsed = Math.min(elapsedMs, OFFLINE_CAP) * OFFLINE_RATE;
    if (elapsed < 5000) return;

    const made = Math.floor(elapsed / makerInterval());
    const startBalls = state.balls.pokeball;
    const throwsPossible = state.autoOn ? Math.floor(elapsed / (autoInterval() + 600)) : 0;
    const throws = Math.min(throwsPossible, startBalls + made);

    const before = { money: state.money, level: state.level, dex: Object.keys(state.collection).length };
    let caught = 0, shinies = 0, xp = 0;
    let target = null;
    for (let i = 0; i < throws; i++) {
        if (!target) target = { data: pickPokemon(), shiny: rollShiny() };
        if (Math.random() < catchChance(target.data.captureRate, "pokeball", 1)) {
            const m = target.shiny ? 10 : 1;
            registerCatch(target.data, target.shiny);
            state.money += moneyFor(target.data.captureRate) * m;
            xp += xpFor(target.data.captureRate) * m;
            gainXP(xpFor(target.data.captureRate) * m, true);
            caught++;
            if (target.shiny) shinies++;
            target = null;
        } else if (Math.random() < 0.25) {
            target = null; // it wandered off
        }
    }
    state.balls.pokeball = startBalls + made - throws;

    const newDex = Object.keys(state.collection).length - before.dex;
    showOfflineSummary({
        time: formatDuration(Math.min(elapsedMs, OFFLINE_CAP)),
        capped: elapsedMs > OFFLINE_CAP,
        made, throws, caught, shinies, newDex,
        money: state.money - before.money,
        xp, levels: state.level - before.level,
    });
}

function showOfflineSummary(s) {
    const lines = [
        `Ball maker produced <b>${s.made}</b> Poké Balls`,
        `Auto-thrower threw <b>${s.throws}</b> and caught <b>${s.caught}</b>`,
        `Earned <b>$${s.money.toLocaleString()}</b> and <b>${s.xp.toLocaleString()}</b> XP`,
    ];
    if (s.levels) lines.push(`Gained <b>${s.levels}</b> level${s.levels > 1 ? "s" : ""}`);
    if (s.newDex) lines.push(`<b>${s.newDex}</b> new Pokédex entr${s.newDex > 1 ? "ies" : "y"}`);
    if (s.shinies) lines.push(`✨ <b>${s.shinies}</b> shiny catch${s.shinies > 1 ? "es" : ""}!`);
    document.getElementById("offline-body").innerHTML =
        `<p>You were away for ${s.time}${s.capped ? " (progress caps at 8h)" : ""}.</p><ul>` +
        lines.map(l => `<li>${l}</li>`).join("") + "</ul>";
    document.getElementById("offline-modal").hidden = false;
    log(`Welcome back! ${s.caught} Pokémon caught while you were away.`, "level");
}

// ===================== Main loop =====================
function tick() {
    const now = performance.now();
    let dt = now - lastTick;
    lastTick = now;

    // Long gap (laptop asleep, tab frozen): treat as offline time
    if (dt > 60000) {
        applyOfflineProgress(dt);
        renderAll();
        dt = 0;
    }

    // Ball maker
    makerAcc += dt;
    const mi = makerInterval();
    if (makerAcc >= mi) {
        const n = Math.floor(makerAcc / mi);
        makerAcc -= n * mi;
        state.balls.pokeball += n;
        renderBalls();
    }

    // Spawning / wandering off
    if (!current && now >= nextSpawnAt && pokemonList.length) spawn(now);
    if (current && !busy && now - current.spawnedAt > current.lifetime) {
        log(`${prettyName(current.data.name)} wandered off.`, "miss");
        despawn(now);
    }

    // Auto-thrower
    if (state.autoOn) {
        autoAcc += dt;
        const ai = autoInterval();
        if (autoAcc >= ai) {
            if (autoThrow()) autoAcc = 0;
            else autoAcc = ai; // hold until a target/ball is available
        }
    }

    renderTimers(now);
    if (collectionDirty) renderCollection();
}

function animateRing() {
    const ring = document.getElementById("ring");
    if (ring) {
        const s = ringScale(performance.now());
        ring.style.transform = `translate(-50%, -50%) scale(${s})`;
        const g = ringGrade(s).bonus;
        ring.dataset.grade = g >= 1.5 ? "excellent" : g >= 1.25 ? "great" : "nice";
    }
    requestAnimationFrame(animateRing);
}

// ===================== Rendering =====================
function prettyName(name) {
    return name.split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}
function formatDuration(ms) {
    const m = Math.floor(ms / 60000);
    if (m < 60) return `${m} min`;
    return `${Math.floor(m / 60)}h ${m % 60}m`;
}

function log(msg, type = "") {
    const el = document.getElementById("log");
    const li = document.createElement("li");
    li.className = type;
    li.textContent = msg;
    el.prepend(li);
    while (el.children.length > 40) el.lastChild.remove();
}

function flashGrade(label) {
    const el = document.getElementById("grade");
    el.textContent = label;
    el.classList.remove("show");
    void el.offsetWidth;
    el.classList.add("show");
}

function renderStats() {
    document.getElementById("money").textContent = state.money.toLocaleString();
    document.getElementById("level").textContent = state.level;
    const bar = document.getElementById("xpBar");
    bar.max = state.xpNeeded;
    bar.value = state.xp;
    document.getElementById("xpText").textContent = `${state.xp} / ${state.xpNeeded}`;
    document.getElementById("dex-count").textContent = Object.keys(state.collection).length;
    document.getElementById("dex-total").textContent = pokemonList.length || "?";
    document.getElementById("pool-info").textContent =
        `${getPoolSafe()} Pokémon can appear at your level`;
}
function getPoolSafe() {
    return pokemonList.length ? getPool().list.length : 0;
}

function renderEncounter() {
    const box = document.getElementById("encounter");
    if (!current) {
        box.classList.add("empty");
        box.classList.remove("rare", "shiny");
        document.getElementById("encounter-name").textContent = "Searching the tall grass…";
        document.getElementById("encounter-sprite").src = "";
        document.getElementById("encounter-sprite").className = "";
        document.getElementById("encounter-rate").textContent = "";
        return;
    }
    const p = current.data;
    box.classList.remove("empty");
    box.classList.toggle("rare", current.rare);
    box.classList.toggle("shiny", current.isShiny);
    document.getElementById("encounter-name").textContent =
        (current.isShiny ? "✨ " : "") + prettyName(p.name) + (current.isShiny ? " ✨" : "");
    const sprite = document.getElementById("encounter-sprite");
    sprite.className = "";
    sprite.src = current.isShiny ? p.shiny : p.sprite;
    sprite.alt = prettyName(p.name);
    renderChance();
}
function renderChance() {
    if (!current) return;
    const ch = catchChance(current.data.captureRate, state.selectedBall, MANUAL_BONUS);
    document.getElementById("encounter-rate").textContent =
        `Catch rate ${current.data.captureRate} · ${Math.round(ch * 100)}% with ${BALLS[state.selectedBall].name} (before timing bonus)`;
}

function renderTimers(now) {
    const fleeBar = document.getElementById("flee-bar");
    fleeBar.value = current ? Math.max(0, 1 - (now - current.spawnedAt) / current.lifetime) : 0;

    const autoBar = document.getElementById("auto-bar");
    autoBar.value = state.autoOn ? Math.min(1, autoAcc / autoInterval()) : 0;
    document.getElementById("auto-rate").textContent =
        `every ${(autoInterval() / 1000).toFixed(1)}s` + (state.balls.pokeball <= 0 ? " — out of Poké Balls" : "");

    document.getElementById("maker-bar").value = Math.min(1, makerAcc / makerInterval());
    document.getElementById("maker-rate").textContent = `1 every ${(makerInterval() / 1000).toFixed(1)}s`;
}

function renderBalls() {
    const container = document.getElementById("ball-buttons");
    container.innerHTML = "";
    BALL_ORDER.forEach((key, i) => {
        const btn = document.createElement("button");
        btn.className = "ball-btn" + (state.selectedBall === key ? " selected" : "");
        btn.disabled = state.balls[key] <= 0 && state.selectedBall !== key;
        btn.title = `${BALLS[key].name} (key ${i + 1})`;
        btn.innerHTML = `<img src="${BALLS[key].sprite}" alt=""><span>${state.balls[key]}</span>`;
        btn.onclick = () => selectBall(key);
        container.appendChild(btn);
    });
    renderChance();
}
function selectBall(key) {
    state.selectedBall = key;
    renderBalls();
}

function renderShop() {
    const balls = document.getElementById("shop-balls");
    balls.innerHTML = "";
    for (const key of BALL_ORDER) {
        const b = BALLS[key];
        const row = document.createElement("div");
        row.className = "shop-row";
        row.innerHTML = `<img src="${b.sprite}" alt=""><div class="shop-info"><b>${b.name}</b><small>$${b.price.toLocaleString()} each</small></div>`;
        const qtys = key === "masterball" ? [1] : [1, 10];
        for (const q of qtys) {
            const btn = document.createElement("button");
            btn.textContent = `×${q}`;
            btn.disabled = state.money < b.price * q;
            btn.onclick = () => buyBall(key, q);
            row.appendChild(btn);
        }
        balls.appendChild(row);
    }

    const ups = document.getElementById("shop-upgrades");
    ups.innerHTML = "";
    for (const key in UPGRADES) {
        const u = UPGRADES[key];
        const lvl = state.upgrades[key];
        const maxed = lvl >= u.max;
        const row = document.createElement("div");
        row.className = "shop-row";
        row.innerHTML = `<div class="shop-info"><b>${u.name} <span class="lvl">Lv ${lvl}${maxed ? " (max)" : ""}</span></b><small>${u.desc}</small></div>`;
        const btn = document.createElement("button");
        btn.textContent = maxed ? "Maxed" : `$${upgradeCost(key).toLocaleString()}`;
        btn.disabled = maxed || state.money < upgradeCost(key);
        btn.onclick = () => buyUpgrade(key);
        row.appendChild(btn);
        ups.appendChild(row);
    }
}

// First level at which a Pokémon with this catch rate can appear
function levelFor(rate) {
    let level = 1;
    while (minCaptureRate(level) > rate) level++;
    return level;
}

// Does a Pokémon match the search text? Numbers match the Pokédex number
// ("25" or "#25"); anything else matches part of the name.
function matchesSearch(p, query) {
    const num = query.match(/^#?(\d+)$/);
    if (num) return p.id === Number(num[1]);
    return p.name.replace(/-/g, " ").includes(query);
}

const MAX_MISSING_SHOWN = 120;

function renderCollection() {
    collectionDirty = false;
    const el = document.getElementById("collection");
    const result = document.getElementById("dex-result");
    const query = document.getElementById("dex-search").value.trim().toLowerCase().replace(/-/g, " ");
    const caughtCount = Object.keys(state.collection).length;

    // No search: every Pokémon you've caught. Searching: every match in the
    // whole Pokédex, with the ones you haven't caught shown as silhouettes.
    const list = query
        ? pokemonList.filter(p => matchesSearch(p, query))
        : Object.keys(state.collection).map(id => byId[id]).filter(Boolean);
    // shinies first, then by Pokédex number
    const isShiny = p => !!state.collection[p.id]?.shiny;
    list.sort((a, b) => (isShiny(b) - isShiny(a)) || (a.id - b.id));

    const frag = document.createDocumentFragment();
    let missingShown = 0, missingHidden = 0, caughtMatches = 0;
    for (const p of list) {
        const c = state.collection[p.id];
        const li = document.createElement("li");
        li.dataset.id = p.id;
        li.tabIndex = 0; // focusable, so the stats card also works from the keyboard
        if (c) {
            caughtMatches++;
            li.setAttribute("aria-label", `#${p.id} ${prettyName(p.name)}, caught ${c.count}`);
            li.innerHTML = `<img src="${c.shiny ? p.shiny : p.sprite}" alt="" loading="lazy"><span>×${c.count}</span>${c.shiny ? '<i>✨</i>' : ""}`;
        } else {
            if (missingShown >= MAX_MISSING_SHOWN) { missingHidden++; continue; }
            missingShown++;
            li.className = "missing";
            li.setAttribute("aria-label", `#${p.id} ${prettyName(p.name)}, not caught yet`);
            li.innerHTML = `<img src="${p.sprite}" alt="" loading="lazy"><span>#${p.id}</span>`;
        }
        frag.appendChild(li);
    }
    el.innerHTML = "";
    el.appendChild(frag);
    refreshDexTip();

    if (!query) {
        result.textContent = "";
    } else if (!list.length) {
        result.textContent = `No Pokémon match "${query}".`;
    } else {
        const missing = list.length - caughtMatches;
        result.textContent = `${list.length} match${list.length === 1 ? "" : "es"} · ${caughtMatches} caught` +
            (missing ? ` · ${missing} not yet (shown faded)` : "") +
            (missingHidden ? ` · ${missingHidden} more not shown, try a longer search` : "");
    }
    document.getElementById("dex-count").textContent = caughtCount;
}

// ===================== Collection stats card =====================
// Hover, focus or tap a collection tile to see its stats.
let tipId = null;

// Chance that the next encounter is this Pokémon at your current level and Lure
function encounterChance(p) {
    const { list, total } = getPool();
    if (!list.includes(p)) return 0;
    return Math.pow(p.captureRate / 255, rarityExponent(state.level)) / total;
}

function rarityLabel(rate) {
    if (rate <= RARE_RATE) return "Rare";
    if (rate < 150) return "Uncommon";
    return "Common";
}

function formatChance(ch) {
    if (ch <= 0) return "—";
    const oneIn = 1 / ch;
    const pct = ch * 100;
    return `${pct >= 1 ? pct.toFixed(1) : pct.toPrecision(2)}% (1 in ${oneIn < 10 ? oneIn.toFixed(1) : Math.round(oneIn).toLocaleString()})`;
}

function dexTipHtml(p) {
    const c = state.collection[p.id];
    const level = levelFor(p.captureRate);
    const enc = encounterChance(p);
    const pct = ball => Math.round(catchChance(p.captureRate, ball, MANUAL_BONUS) * 100) + "%";
    const rows = [
        ["Caught", c ? `×${c.count}${c.shiny ? " · ✨ shiny" : ""}` : "Not yet"],
        ["Catch rate", `${p.captureRate} · ${rarityLabel(p.captureRate)}`],
        ["Appears", level <= state.level
            ? `${formatChance(enc)} of encounters`
            : `From level ${level} (you're ${state.level})`],
        ["Catch chance", `Poké ${pct("pokeball")} · Great ${pct("greatball")} · Ultra ${pct("ultraball")}`],
        ["Reward", `$${moneyFor(p.captureRate)} · ${xpFor(p.captureRate)} XP (×10 if shiny)`],
        ["Stays for", `${(p.captureRate <= RARE_RATE ? LIFETIME_RARE : LIFETIME_COMMON) / 1000}s`],
    ];
    // shiny art if you've caught a shiny; a silhouette if you haven't caught it at all
    const sprite = c?.shiny ? p.shiny : p.sprite;
    return `<div class="tip-head${c ? "" : " missing"}">` +
        `<span class="tip-sprite"><img src="${sprite}" alt=""></span>` +
        `<b class="tip-name">#${p.id} ${prettyName(p.name)}${c?.shiny ? " ✨" : ""}</b></div>` +
        `<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>` +
        `<small>Catch chance is for hand throws before the timing bonus. Shiny odds: 1 in ${shinyOdds().toLocaleString()}.</small>`;
}

function showDexTip(li) {
    const p = byId[li.dataset.id];
    if (!p) return;
    tipId = li.dataset.id;
    const tip = document.getElementById("dex-tip");
    tip.innerHTML = dexTipHtml(p);
    tip.hidden = false;
    placeDexTip(li);
}

// Beside the tile: to the left if there's room (the collection is the right
// column), otherwise to the right, otherwise below; always kept on screen.
function placeDexTip(li) {
    const tip = document.getElementById("dex-tip");
    const r = li.getBoundingClientRect();
    const w = tip.offsetWidth, h = tip.offsetHeight, gap = 8;
    let x = r.left - w - gap;
    let y = r.top;
    if (x < gap) x = r.right + gap;
    if (x + w > innerWidth - gap) { x = r.left + r.width / 2 - w / 2; y = r.bottom + gap; }
    x = Math.max(gap, Math.min(x, innerWidth - w - gap));
    y = Math.max(gap, Math.min(y, innerHeight - h - gap));
    tip.style.left = x + "px";
    tip.style.top = y + "px";
}

function hideDexTip() {
    tipId = null;
    document.getElementById("dex-tip").hidden = true;
}

// The collection redraws after every catch; keep an open card on its tile.
function refreshDexTip() {
    if (tipId == null) return;
    const li = document.querySelector(`#collection li[data-id="${tipId}"]`);
    if (li) showDexTip(li); else hideDexTip();
}

function setupDexTip() {
    const el = document.getElementById("collection");
    const tileFrom = e => e.target.closest("#collection li");
    el.addEventListener("mouseover", e => { const li = tileFrom(e); if (li) showDexTip(li); });
    el.addEventListener("mouseleave", hideDexTip);
    el.addEventListener("focusin", e => { const li = tileFrom(e); if (li) showDexTip(li); });
    el.addEventListener("focusout", hideDexTip);
    // taps on touch screens: tap a tile to show its card, tap elsewhere to close
    el.addEventListener("click", e => { const li = tileFrom(e); if (li) showDexTip(li); });
    document.addEventListener("click", e => { if (!e.target.closest("#collection li")) hideDexTip(); });
    el.addEventListener("scroll", hideDexTip);
    window.addEventListener("scroll", hideDexTip, { passive: true });
    document.addEventListener("keydown", e => { if (e.key === "Escape") hideDexTip(); });
}

function renderAll() {
    renderStats();
    renderBalls();
    renderShop();
    renderEncounter();
    collectionDirty = true;
    document.getElementById("auto-toggle").checked = state.autoOn;
}

// ===================== Init =====================
async function init() {
    const hadSave = load();

    try {
        const res = await fetch("./pokemon_data.json");
        pokemonList = await res.json();
        for (const p of pokemonList) byId[p.id] = p;
    } catch (e) {
        log("Couldn't load Pokémon data.", "warn");
        console.error(e);
        return;
    }

    if (hadSave) applyOfflineProgress(Date.now() - state.lastSaved);
    else log("Welcome, trainer! Click the Pokémon to throw — time it with the ring for a bonus.");

    // Events
    document.getElementById("encounter").addEventListener("click", manualThrow);
    document.getElementById("auto-toggle").addEventListener("change", e => { state.autoOn = e.target.checked; });
    document.getElementById("reset-btn").addEventListener("click", resetGame);
    document.getElementById("dex-search").addEventListener("input", renderCollection);
    setupDexTip();
    document.getElementById("offline-close").addEventListener("click", () => {
        document.getElementById("offline-modal").hidden = true;
    });
    document.addEventListener("keydown", e => {
        if (e.target.tagName === "INPUT") return;
        if (e.code === "Space") { e.preventDefault(); manualThrow(); }
        const n = parseInt(e.key, 10);
        if (n >= 1 && n <= 4) selectBall(BALL_ORDER[n - 1]);
    });
    document.addEventListener("visibilitychange", () => { if (document.hidden) save(); });
    window.addEventListener("beforeunload", save);

    renderAll();
    lastTick = performance.now();
    setInterval(tick, 100);
    setInterval(() => { save(); renderShop(); }, 2000);
    requestAnimationFrame(animateRing);
}

init();
