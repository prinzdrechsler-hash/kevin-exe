"use strict";
(() => {
  // ---------- Grundgeruest ----------
  const W = 320, H = 180, T = 10, COLS = 64, LW = COLS * T;
  const cv = document.getElementById("c");
  const ctx = cv.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const isTouchOnly = matchMedia("(pointer: coarse)").matches && !matchMedia("(pointer: fine)").matches;
  if (isTouchOnly) { document.getElementById("mobile").style.display = "block"; return; }

  function fit() {
    const s = Math.max(1, Math.floor(Math.min(innerWidth / W, innerHeight / H)));
    cv.style.width = W * s + "px"; cv.style.height = H * s + "px";
  }
  addEventListener("resize", fit); fit();

  const spr = new Image();
  spr.src = "assets/sprites.png";

  // ---------- Level ----------
  const GROUND_ROW = 15;
  let solids = [];      // {x,y,w,h,kind}
  let ghost = [];       // unsichtbare Kollisionsboxen (Koordinaten)
  function buildLevel() {
    solids = [];
    const ground = (c0, c1) => { for (let c = c0; c <= c1; c++) for (let r = GROUND_ROW; r < 18; r++) solids.push({ x: c * T, y: r * T, w: T, h: T, kind: r === GROUND_ROW ? "ground" : "dirt" }); };
    ground(0, 20);
    ground(42, COLS - 1);
    // ein paar Steine als Deko/Hindernis
    [[8, 14], [9, 14], [9, 13], [48, 14], [52, 14], [52, 13], [53, 14]].forEach(([c, r]) => solids.push({ x: c * T, y: r * T, w: T, h: T, kind: "brick" }));
    // Waende links/rechts
    solids.push({ x: -T, y: -200, w: T, h: 400, kind: "wall" }, { x: LW, y: -200, w: T, h: 400, kind: "wall" });
    if (secret) {
      secret.bridge.forEach(([c, r, w]) => { for (let i = 0; i < w; i++) solids.push({ x: (c + i) * T, y: r * T, w: T, h: 3, kind: "plat" }); });
    }
  }
  const FLAG = { x: 60 * T, y: (GROUND_ROW - 2) * T, w: T, h: 2 * T };

  // 3x5-Font fuer die Koordinaten im Collision-Layer
  const F = {
    "0": "111101101101111", "1": "010110010010111", "2": "111001111100111", "3": "111001111001111",
    "4": "101101111001001", "5": "111100111001111", "6": "111100111101111", "7": "111001001001001",
    "8": "111101111101111", "9": "111101111001111", ".": "000000000000010", ",": "000000000010100",
    "N": "101111111101101", "E": "111100110100111", "°": "010101010000000", " ": "000000000000000",
  };
  function buildGhost() {
    ghost = [];
    if (!secret) return;
    const px = 3, x0 = 420, y0 = 14;
    [...secret.koordinaten].forEach((ch, i) => {
      const g = F[ch] || F[" "];
      for (let k = 0; k < 15; k++) if (g[k] === "1") ghost.push({ x: x0 + i * 4 * px + (k % 3) * px, y: y0 + Math.floor(k / 3) * px, w: px, h: px });
    });
  }

  // ---------- Zustand ----------
  let secret = null;
  let state = "title";
  let deaths = 0, runDeaths = 0, hitbox = false, toast = "", toastT = 0, tick = 0;
  const vars = { gravity: null, jump: null };
  const P = { x: 30, y: 100, vx: 0, vy: 0, w: 6, h: 10, on: false, face: 1, anim: 0 };
  const PH = { g: 0.3, jv: -4.6, sp: 1.5, max: 6 };
  function respawn() { P.x = 30; P.y = GROUND_ROW * T - P.h - 1; P.vx = 0; P.vy = 0; }
  function say(t, n = 180) { toast = t; toastT = n; }
  // gestufte Hinweise, je oefter Kevin in die Luecke faellt
  const HINTS = [
    [1, ["Die Luecke ist zu breit. Die Physik ist kaputt."]],
    [3, ["CRASH-LOG: physics.cfg ist beschaedigt.", "Reparieren geht nur ueber die Debug-Konsole."]],
    [5, ["Debug-Konsole: Taste [T]"]],
    [8, ["Der Grafiker hat sich die Tastenkombi notiert.", "Er legt alles im Ordner assets/ ab."]],
    [12, ["Datei: assets/sprites.png", "(einfach hinten an die Adresse haengen)"]],
  ];
  let hint = null;
  function updateHint() { for (const [n, l] of HINTS) if (deaths >= n) hint = l; }
  buildLevel(); respawn();
  if (location.hostname === "localhost") window.__kx = { P, info: () => ({ state, deaths, runDeaths, unlocked: !!secret }) };

  // ---------- Eingabe ----------
  const keys = {};
  const SEQ_HASH = "80da2a0fdd15a1da89f1db6cac973caf569de6ee7a3e9cea74afa8794d06e0c0";
  const buf = [];
  async function sha(s) { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join(""); }
  addEventListener("keydown", async (e) => {
    if (conOpen) { if (e.key === "Escape") closeCon(); return; }
    keys[e.key] = true;
    if (e.key === "t" || e.key === "T") { if (state === "play") say("Konsole im Release gesperrt. Nur per Tastenkombi.", 240); return; }
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) e.preventDefault();
    if (state === "title" && e.key === "Enter") { state = "play"; say("physics.cfg: CORRUPT", 240); }
    if (state === "credits" && e.key === "Enter") { state = "play"; respawn(); }
    buf.push(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    if (buf.length > 8) buf.shift();
    if (buf.length === 8 && (await sha(buf.join(","))) === SEQ_HASH) { buf.length = 0; openCon(); }
  });
  addEventListener("keyup", (e) => { keys[e.key] = false; });

  // ---------- Konsole ----------
  const con = document.getElementById("con"), out = document.getElementById("out"), inp = document.getElementById("in");
  let conOpen = false, firstOpen = true, fails = 0;
  const hist = []; let hi = 0;
  function print(t, cls) { const d = document.createElement("div"); if (cls) d.className = cls; d.textContent = t; out.appendChild(d); out.scrollTop = out.scrollHeight; }
  function openCon() {
    conOpen = true; con.classList.add("open"); Object.keys(keys).forEach((k) => (keys[k] = false));
    if (firstOpen) { firstOpen = false; print("KEVIN.EXE debug console (dev build)", "ok"); print("Wer hat dir den Shortcut verraten? Egal. Tipp 'help', fang mit 'ls' an.", "dim"); }
    setTimeout(() => inp.focus(), 0);
  }
  function closeCon() { conOpen = false; con.classList.remove("open"); inp.blur(); }

  const FILES = {
    "patchnotes.txt": () =>
      "KEVIN.EXE – Patch 24.12\n-----------------------\n" +
      "[!] physics.cfg ist beim Merge kaputtgegangen.\n" +
      "    Die Engine braucht zwei Werte, beide im Format TTMMJJJJ:\n\n" +
      "    gravity = " + PAYLOAD.gravityFrage + "\n" +
      "    jump    = " + PAYLOAD.jumpFrage + "\n\n" +
      "[i] Falsche Werte -> Checksumme passt nicht -> Build wird abgelehnt.",
    "physics.cfg": () => "gravity = ########   # corrupt\njump    = ########   # corrupt\n\n# signiert: AES-256-GCM, Schluessel via PBKDF2-SHA256, " + PAYLOAD.iter + " Iterationen.\n# (Brute Force kannst du knicken.)",
    "todo.txt": () => "TODO vor Release\n[x] Dev-Shortcut aus den Assets entfernen      <- aehm.\n[ ] Koordinaten aus dem Collision-Layer loeschen!!\n[ ] Credits nur zeigen, wenn seit dem letzten reload niemand gestorben ist.",
    "credits.txt": () => "Zugriff verweigert. Credits gibt's nur im Spiel.",
  };

  const CMDS = {
    help: () => print("help            diese Hilfe\nls              Dateien\ncat <datei>     Datei anzeigen\nset <var> <wert>\nget <var>\nreload          Build neu laden\ndebug <option>  Debug-Optionen (siehe: debug)\nwhoami          wer bin ich, wer ist admin\nclear           Konsole leeren\nexit            zurueck ins Spiel (oder ESC)"),
    ls: () => print(Object.keys(FILES).join("    ")),
    cat: (a) => { const f = FILES[a[0]]; f ? print(f()) : print("cat: " + (a[0] || "") + ": Datei nicht gefunden", "err"); },
    set: (a) => {
      const k = a[0], v = (a[1] || "").replace(/\D/g, "");
      if (!(k in vars)) return print("set: unbekannte Variable '" + (k || "") + "'", "err");
      if (v.length !== 8) return print("set: " + k + " erwartet 8 Ziffern (TTMMJJJJ)", "err");
      vars[k] = v; print(k + " = " + v);
    },
    get: (a) => { const k = a[0]; k in vars ? print(k + " = " + (vars[k] || "(leer)")) : print("get: unbekannte Variable", "err"); },
    debug: (a) => {
      if (!a[0]) return print("debug hitbox on|off   Kollisionsboxen anzeigen\ndebug fps             Bildrate anzeigen");
      if (a[0] === "hitbox") { hitbox = a[1] !== "off"; return print("hitbox = " + (hitbox ? "on" : "off")); }
      if (a[0] === "fps") { showFps = !showFps; return print("fps = " + (showFps ? "on" : "off")); }
      print("debug: unbekannte Option", "err");
    },
    reload: async () => {
      if (!vars.gravity || !vars.jump) return print("reload: gravity und jump muessen gesetzt sein", "err");
      print("pruefe Signatur ...", "dim");
      try {
        const s = await unlock(vars.gravity + ":" + vars.jump);
        secret = s; buildLevel(); buildGhost(); runDeaths = 0; respawn();
        print("Checksumme OK. physics.cfg repariert. Build 24.12 signiert.", "ok");
        print("Hinweis: Credits nur ohne Tod seit diesem reload. Und lies mal todo.txt.", "dim");
      } catch (e) {
        print("CHECKSUM MISMATCH. Build abgelehnt.", "err");
        if (++fails >= 2) print("Tipp: Datum ohne Punkte, z. B. 24.12.1990 -> 24121990. Wer der Admin ist, verraet 'whoami'.", "dim");
      }
    },
    clear: () => { out.textContent = ""; },
    exit: () => closeCon(),
    whoami: () => print("kevin (gast)\nadmin: max"),
    sudo: () => print("kevin ist nicht in der sudoers-Datei. Dieser Vorfall wird gemeldet.", "err"),
    noclip: () => print("Nicht in diesem Build. Netter Versuch.", "err"),
    god: () => print("Gott spielt hier nicht mit.", "err"),
  };
  inp.addEventListener("keydown", async (e) => {
    if (e.key === "ArrowUp") { if (hi > 0) inp.value = hist[--hi]; e.preventDefault(); return; }
    if (e.key === "ArrowDown") { inp.value = hi < hist.length - 1 ? hist[++hi] : ((hi = hist.length), ""); e.preventDefault(); return; }
    if (e.key !== "Enter") return;
    const line = inp.value.trim(); inp.value = "";
    if (!line) return;
    hist.push(line); hi = hist.length;
    print("$ " + line, "dim");
    const [c, ...a] = line.split(/\s+/);
    const f = CMDS[c.toLowerCase()];
    f ? await f(a) : print(c + ": Befehl nicht gefunden", "err");
  });

  // ---------- Krypto ----------
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function unlock(pass) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: b64(PAYLOAD.salt), iterations: PAYLOAD.iter }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(PAYLOAD.iv) }, key, b64(PAYLOAD.data));
    return JSON.parse(new TextDecoder().decode(pt));
  }

  // ---------- Physik ----------
  const hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  function step() {
    tick++;
    if (toastT > 0) toastT--;
    if (state !== "play" || conOpen) return;
    if (window.__kx && window.__kx.bot) window.__kx.bot();
    const L = keys.ArrowLeft || keys.a, R = keys.ArrowRight || keys.d, J = keys.ArrowUp || keys[" "] || keys.w;
    P.vx = (R ? PH.sp : 0) - (L ? PH.sp : 0);
    if (P.vx) P.face = Math.sign(P.vx);
    if (J && P.on) { P.vy = PH.jv; P.on = false; }
    if (!J && P.vy < -1.5) P.vy = -1.5; // variable Sprunghoehe
    P.vy = Math.min(P.vy + PH.g, PH.max);
    const all = solids.concat(ghost);
    P.x += P.vx;
    for (const s of all) if (hit(P, s)) { P.x = P.vx > 0 ? s.x - P.w : s.x + s.w; }
    P.y += P.vy; P.on = false;
    for (const s of all) if (hit(P, s)) {
      if (P.vy > 0) { P.y = s.y - P.h; P.on = true; } else { P.y = s.y + s.h; }
      P.vy = 0;
    }
    P.anim = P.vx && P.on ? P.anim + 1 : 0;
    if (P.y > H + 20) {
      deaths++; if (secret) runDeaths++;
      if (secret) say("Tod #" + deaths, 150); else if (firstOpen) updateHint();
      respawn();
    }
    if (hit(P, FLAG)) {
      if (!secret) { say("Build nicht signiert."); respawn(); }
      else if (runDeaths > 0) { say(runDeaths + " Tode seit reload. Credits nur ohne Tod.", 240); respawn(); }
      else { state = "credits"; creditsT = 0; }
    }
  }

  // ---------- Zeichnen ----------
  let showFps = false, fps = 0, creditsT = 0;
  function sprite(sx, sy, sw, sh, dx, dy, flip) {
    if (!spr.complete) return;
    if (flip) { ctx.save(); ctx.translate(dx + sw, dy); ctx.scale(-1, 1); ctx.drawImage(spr, sx, sy, sw, sh, 0, 0, sw, sh); ctx.restore(); }
    else ctx.drawImage(spr, sx, sy, sw, sh, dx, dy, sw, sh);
  }
  function txt(s, x, y, c = "#e8f5e9", size = 8, align = "left") {
    ctx.fillStyle = c; ctx.font = size + "px 'Courier New', monospace"; ctx.textAlign = align; ctx.textBaseline = "top"; ctx.fillText(s, x, y);
  }
  function draw() {
    // Himmel
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#1b2340"); g.addColorStop(1, "#3c5a7a");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (state === "title") return drawTitle();
    if (state === "credits") return drawCredits();
    const cx = Math.round(Math.max(0, Math.min(LW - W, P.x - W / 2)));
    // Huegel (Parallax)
    ctx.fillStyle = "#2a3d52";
    for (let i = -1; i < 8; i++) { const hx = i * 90 - (cx * 0.3) % 90; ctx.beginPath(); ctx.arc(hx, 160, 60, Math.PI, 0); ctx.fill(); }
    ctx.save(); ctx.translate(-cx, 0);
    for (const s of solids) {
      if (s.kind === "ground") sprite(40, 0, T, T, s.x, s.y);
      else if (s.kind === "dirt") sprite(40, 3, T, 7, s.x, s.y), sprite(40, 3, T, 3, s.x, s.y + 7);
      else if (s.kind === "brick") sprite(50, 0, T, T, s.x, s.y);
      else if (s.kind === "plat") sprite(60, 0, T, 3, s.x, s.y);
    }
    sprite(70, 0, T, 20, FLAG.x, FLAG.y);
    const fr = !P.on ? 3 : P.vx ? 1 + (Math.floor(P.anim / 6) % 2) : 0;
    sprite(fr * 8, 0, 8, 10, Math.round(P.x) - 1, Math.round(P.y), P.face < 0);
    if (hitbox) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = "#3cff6e"; for (const s of solids) ctx.strokeRect(s.x + 0.5, s.y + 0.5, s.w - 1, s.h - 1);
      ctx.strokeStyle = "#ff4df0"; for (const s of ghost) ctx.strokeRect(s.x + 0.5, s.y + 0.5, s.w - 1, s.h - 1);
      ctx.strokeStyle = "#ffd23c"; ctx.strokeRect(FLAG.x + 0.5, FLAG.y + 0.5, FLAG.w - 1, FLAG.h - 1);
      ctx.strokeStyle = "#ff3c3c"; ctx.strokeRect(P.x + 0.5, P.y + 0.5, P.w - 1, P.h - 1);
    }
    ctx.restore();
    // HUD
    txt("DEATHS " + deaths, 4, 4, "#ffd6d6");
    if (!secret && Math.floor(tick / 30) % 2) txt("physics.cfg: CORRUPT", W - 4, 4, "#ff7b7b", 8, "right");
    if (secret) txt("BUILD 24.12 SIGNED", W - 4, 4, "#7dffa0", 8, "right");
    if (hint && !secret && firstOpen && toastT <= 0) {
      ctx.fillStyle = "rgba(0,0,0,.55)"; ctx.fillRect(0, 16, W, 6 + hint.length * 11);
      hint.forEach((l, i) => txt(l, W / 2, 19 + i * 11, i ? "#c9d6e2" : "#ffd23c", 8, "center"));
    }
    if (toastT > 0) { ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(0, 150, W, 14); txt(toast, W / 2, 153, "#fff", 8, "center"); }
    if (showFps) txt(fps + " fps", 4, 14, "#9fe8a8");
  }
  function drawTitle() {
    txt("KEVIN.EXE", W / 2, 50, "#7dffa0", 20, "center");
    txt("build 24.12 (release)", W / 2, 76, "#9fb7c9", 8, "center");
    if (Math.floor(tick / 30) % 2) txt("ENTER druecken", W / 2, 110, "#fff", 8, "center");
    txt("Pfeiltasten / WASD   Springen: Pfeil hoch oder Leertaste", W / 2, 160, "#6e8499", 6, "center");
  }
  function drawCredits() {
    creditsT++;
    const lines = [
      ["KEVIN.EXE", "#7dffa0", 14], ["", "", 8],
      ["Programmierung ...... Max", "#e8f5e9", 8], ["Leveldesign ......... Max", "#e8f5e9", 8], ["QA .................. Kevin", "#e8f5e9", 8],
      ["", "", 8], ["Ohne Tod geschafft. Respekt.", "#9fb7c9", 8], ["", "", 8],
      ["ZIFFER 1:  " + secret.ziffer, "#ffd23c", 14], ["", "", 8],
      [secret.naechster_halt, "#e8f5e9", 7], ["", "", 8],
      ["Wohin? Steht im Collision-Layer.", "#9fb7c9", 7], ["", "", 8], ["ENTER = zurueck", "#6e8499", 7],
    ];
    const total = lines.reduce((a, l) => a + l[2] + 5, 0);
    let y = Math.max(Math.min(12, H - total - 6), H - creditsT * 0.5);
    for (const [s, c, z] of lines) { if (s) txt(s, W / 2, y, c, z, "center"); y += z + 5; }
  }

  // ---------- Loop ----------
  let last = performance.now(), acc = 0, fc = 0, ft = 0;
  function loop(now) {
    acc += Math.min(100, now - last); fc++; ft += now - last; last = now;
    if (ft > 1000) { fps = fc; fc = 0; ft = 0; }
    while (acc >= 1000 / 60) { step(); acc -= 1000 / 60; }
    draw();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
