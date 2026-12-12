"use strict";
(() => {
  // ---------- Grundgeruest ----------
  const W = 320, H = 180, T = 10, COLS = 64, LW = COLS * T;
  const cv = document.getElementById("c");
  const ctx = cv.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const isTouchOnly = matchMedia("(pointer: coarse)").matches && !matchMedia("(pointer: fine)").matches;
  if (isTouchOnly) { document.getElementById("mobile").style.display = "block"; return; }

  // Intern in voller Bildschirmaufloesung zeichnen: Pixelgrafik bleibt kantig, Text wird scharf
  let K = 1;
  function fit() {
    const s = Math.max(1, Math.floor(Math.min(innerWidth / W, innerHeight / H)));
    cv.style.width = W * s + "px"; cv.style.height = H * s + "px";
    K = Math.max(1, Math.round(s * (window.devicePixelRatio || 1)));
    cv.width = W * K; cv.height = H * K;
    ctx.imageSmoothingEnabled = false;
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
    if (secret) built.forEach(([c, r]) => solids.push({ x: c * T, y: r * T, w: T, h: 3, kind: "plat" }));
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
  const built = [];            // selbst gebaute Bauteile [spalte, zeile]
  const BUDGET = 4, BAU_C = [21, 41], BAU_R = [6, 14];
  let raster = false, passed = false;
  // Intro-Story zum Durchklicken
  const STORY = [
    ["Lieber Kevin,", "", "frohe Weihnachten von deinem kleinen Bruder."],
    ["Du hast dich schon durch Bauschaum gekämpft.", "", "Du hast dich schon durch Beton gekämpft."],
    ["Aber dieses Jahr bringen wir das Ganze", "auf ein neues Level.", "", "Dieses Jahr brauchst du dein Gehirn."],
    ["Vor dir steht ein Tresor.", "Der Code hat 5 Ziffern.", "", "Jede Station dieser Reise verrät dir eine davon."],
    ["Station 1 ist dieses Spiel.", "", "Du entwickelst ja Spiele.", "Also ... angeblich. Mit KI."],
    ["Darum gibt's heute eine kleine Lernstunde:", "", "PROGRAMMIEREN OHNE KI.", "", "Copilot aus. ChatGPT aus. Gehirn an."],
    ["Das wird dauern.", "Deutlich länger als Beton.", "", "Und wenn's dauert: Du bist selbst schuld."],
    ["Dein Ziel: Knack den Code.", "", "Viel Glück.", "", "- Max"],
  ];
  let page = 0, chars = 0;
  const pageLen = () => STORY[page].join("\n").length;
  let storySeen = false; try { storySeen = localStorage.getItem("kx_story") === "1"; } catch (e) {}
  function startPlay() { state = "play"; try { localStorage.setItem("kx_story", "1"); } catch (e) {} say("Lektion 1: Komm über die Lücke. Ohne KI.", 240); }
  let deaths = 0, runDeaths = 0, hitbox = false, toast = "", toastT = 0, tick = 0;
  const vars = { gravity: null, jump: null };
  const P = { x: 30, y: 100, vx: 0, vy: 0, w: 6, h: 10, on: false, face: 1, anim: 0 };
  const PH = { g: 0.3, jv: -4.6, sp: 1.5, max: 6 };
  function respawn() { P.x = 30; P.y = GROUND_ROW * T - P.h - 1; P.vx = 0; P.vy = 0; }
  function say(t, n = 180) { toast = t; toastT = n; }
  // gestufte Hinweise, je oefter Kevin in die Luecke faellt
  const HINTS = [
    [1, ["Die Lücke ist zu breit.", "Und nein, keine KI baut dir eine Brücke."]],
    [3, ["Lehrer: physics.cfg ist kaputt.", "Repariert wird in der Debug-Konsole. Selbst, Kevin."]],
    [5, ["Die Konsole? Drück mal [T]."]],
    [8, ["Ein echter Entwickler liest seine eigenen Dateien.", "Der Grafiker legt alles im Ordner assets/ ab."]],
    [12, ["Okay, ich helf dir. So wie die KI es tun würde:", "assets/sprites.png hinten an die Adresse hängen."]],
  ];
  const ROASTS = [
    "Frag doch ChatGPT, wie man springt.", "Copilot hätte das auch nicht geschafft.", "Kein Prompt hilft dir hier.",
    "Hast du die Brücke etwa vibe-gecodet?", "Tab drücken und hoffen klappt hier nicht.", "Stack Overflow ist heute zu.",
    "Die KI sagt: Du bist gestorben.", "Vielleicht mal selbst nachdenken?",
  ];
  let hint = null;
  function updateHint() { for (const [n, l] of HINTS) if (deaths >= n) hint = l; }
  buildLevel(); respawn();
  if (location.hostname === "localhost") window.__kx = { P, built, rebuild: () => buildLevel(), info: () => ({ state, deaths, runDeaths, unlocked: !!secret }) };

  // ---------- Eingabe ----------
  const keys = {};
  const SEQ_HASH = "80da2a0fdd15a1da89f1db6cac973caf569de6ee7a3e9cea74afa8794d06e0c0";
  const buf = [];
  async function sha(s) { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join(""); }
  addEventListener("keydown", async (e) => {
    if (conOpen) { if (e.key === "Escape") closeCon(); return; }
    keys[e.key] = true;
    if (e.key === "t" || e.key === "T") { if (state === "play") say("Gesperrt. Die Tastenkombi hat der Grafiker.", 240); return; }
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) e.preventDefault();
    if (state === "title" && e.key === "Enter") { state = "story"; page = 0; chars = 0; return; }
    if (state === "story") {
      if (["Enter", " ", "ArrowRight"].includes(e.key)) {
        if (chars < pageLen()) chars = pageLen();
        else if (page < STORY.length - 1) { page++; chars = 0; }
        else startPlay();
      } else if (e.key === "ArrowLeft" && page > 0) { page--; chars = pageLen(); }
      else if ((e.key === "s" || e.key === "S") && storySeen) startPlay();
      return;
    }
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
    if (firstOpen) { firstOpen = false; print("KEVIN.EXE debug console (dev build)", "ok"); print("Lektion 1 bestanden: Konsole gefunden. Ganz ohne KI. Stolz auf dich.", "ok"); print("Weiter mit 'help' und 'ls'.", "dim"); }
    setTimeout(() => inp.focus(), 0);
  }
  function closeCon() { conOpen = false; con.classList.remove("open"); inp.blur(); }

  const locked = () => "Gesperrt. Erst Lektion 2 bestehen.";
  const read = new Set();   // gelesene Lektionen
  // Reihenfolge: lektionN braucht lektion(N-1) gelesen, ab 3 zusaetzlich Lektion 2 bestanden
  function gate(name) {
    const m = name.match(/^lektion(\d)\.txt$/);
    if (m) {
      const n = +m[1];
      if (n > 1 && !read.has(n - 1)) return "Gesperrt. Erst lektion" + (n - 1) + ".txt lesen. Schön der Reihe nach, Kevin.";
      if (n > 2 && !secret) return "Gesperrt. Erst Lektion 2 bestehen.";
      read.add(n);
    }
    if (name === "pruefung.txt" && !read.has(4)) return "Gesperrt. Erst lektion4.txt lesen.";
    return null;
  }
  const need = (n, cmd) => (read.has(n) ? null : cmd + ": Erst lektion" + n + ".txt lesen.");
  const FILES = {
    "lektion1.txt": () => "LEKTION 1: DATEIEN LESEN\nBestanden. Du hast die Konsole selbst gefunden.\nDie KI war dabei keine Hilfe. Merk dir das Gefühl.",
    "lektion2.txt": () =>
      "LEKTION 2: VARIABLEN\n--------------------\n" +
      "physics.cfg ist kaputt. Die Engine braucht zwei Werte, Format TTMMJJJJ:\n\n" +
      "  gravity = " + PAYLOAD.gravityFrage + "\n" +
      "  jump    = " + PAYLOAD.jumpFrage + "\n\n" +
      "Die KI kennt deine Familie nicht. Du hoffentlich schon.\n" +
      "Setzen mit: set <variable> <wert>   danach: reload",
    "lektion3.txt": () => !secret ? locked() :
      "LEKTION 3: SELBST BAUEN\n-----------------------\n" +
      "Die Brücke baut dir keiner. Auch keine KI.\n\n" +
      "  bau <spalte> <zeile>      ein Bauteil setzen\n" +
      "  abriss <spalte> <zeile>   ein Bauteil entfernen\n" +
      "  plan                      zeigt deine Bauteile\n\n" +
      "Budget: " + BUDGET + " Bauteile. Mehr gibt's nicht.\n" +
      "Erlaubt: Spalte " + BAU_C[0] + "-" + BAU_C[1] + ", Zeile " + BAU_R[0] + "-" + BAU_R[1] + ".\n" +
      "Welche Spalte wo ist? debug raster on\nWie weit du springen kannst? Ausprobieren. So lernt man.",
    "lektion4.txt": () => !secret ? locked() :
      "LEKTION 4: DEBUGGING\n--------------------\nIn der Kollisionsebene hat jemand Koordinaten vergessen.\nUnsichtbar. Für dich: debug hitbox on\nDie brauchst du für die Abgabe.",
    "pruefung.txt": () => !secret ? locked() :
      "ABSCHLUSSPRÜFUNG\n----------------\n1. Von links bis zur Flagge, ohne zu sterben.\n   Gezählt wird ab dem letzten reload. Wer stirbt, muss nachsitzen.\n2. Abgabe: Wohin geht's als Nächstes? Koordinaten abgeben mit\n   abgabe <breite> <länge>\n   Ohne Abgabe kein Zeugnis.",
    "physics.cfg": () => "gravity = ########   # kaputt\njump    = ########   # kaputt\n\n# verschlüsselt: AES-256-GCM, PBKDF2-SHA256, " + PAYLOAD.iter + " Runden.\n# Brute Force kannst du knicken. Die KI übrigens auch.",
    "zeugnis.txt": () => "Gibt's erst nach der Prüfung.",
  };

  const CMDS = {
    help: () => print("help            diese Hilfe\nls              Dateien\ncat <datei>     Datei anzeigen\nset <var> <wert>\nget <var>\nreload          Build neu laden\nbau / abriss / plan   (ab Lektion 3)\nabgabe <breite> <länge>   (nach der Prüfung)\ndebug <option>  Debug-Optionen (siehe: debug)\nwhoami          wer bin ich, wer ist admin\nclear           Konsole leeren\nexit            zurück ins Spiel (oder ESC)\n\nCopy-Paste ist deaktiviert. Tippen, Kevin."),
    ls: () => print(Object.keys(FILES).join("    ")),
    cat: (a) => {
      const f = FILES[a[0]];
      if (!f) return print("cat: " + (a[0] || "") + ": Datei nicht gefunden", "err");
      const g = gate(a[0]); g ? print(g, "err") : print(f());
    },
    set: (a) => {
      if (need(2, "set")) return print(need(2, "set"), "err");
      const k = a[0], v = (a[1] || "").replace(/\D/g, "");
      if (!(k in vars)) return print("set: unbekannte Variable '" + (k || "") + "'", "err");
      if (v.length !== 8) return print("set: " + k + " erwartet 8 Ziffern (TTMMJJJJ)", "err");
      vars[k] = v; print(k + " = " + v);
    },
    get: (a) => { const k = a[0]; k in vars ? print(k + " = " + (vars[k] || "(leer)")) : print("get: unbekannte Variable", "err"); },
    debug: (a) => {
      if (!a[0]) return print("debug hitbox on|off   Kollisionsboxen anzeigen\ndebug raster on|off   Spalten und Zeilen anzeigen\ndebug fps             Bildrate anzeigen");
      if (a[0] === "raster" && need(3, "debug raster")) return print(need(3, "debug raster"), "err");
      if (a[0] === "hitbox" && need(4, "debug hitbox")) return print(need(4, "debug hitbox"), "err");
      if (a[0] === "raster") { raster = a[1] !== "off"; return print("raster = " + (raster ? "on" : "off")); }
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
        print("Checksumme OK. Lektion 2 bestanden. Siehst du, geht doch ohne KI.", "ok");
        print("Aber die Lücke ist immer noch da. Weiter mit lektion3.txt.", "dim");
      } catch (e) {
        print("CHECKSUM MISMATCH. Build abgelehnt.", "err");
        if (++fails >= 2) print("Tipp: Datum ohne Punkte, z. B. 24.12.1990 -> 24121990. Wer der Admin ist, verraet 'whoami'.", "dim");
      }
    },
    clear: () => { out.textContent = ""; },
    exit: () => closeCon(),
    whoami: () => print("kevin (schüler)\nadmin: max (lehrer)"),
    bau: (a) => {
      if (!secret) return print("bau: gesperrt. Erst Lektion 2.", "err");
      if (need(3, "bau")) return print(need(3, "bau"), "err");
      const c = parseInt(a[0], 10), r = parseInt(a[1], 10);
      if (isNaN(c) || isNaN(r)) return print("bau: Syntax ist 'bau <spalte> <zeile>'. Steht in lektion3.txt.", "err");
      if (c < BAU_C[0] || c > BAU_C[1] || r < BAU_R[0] || r > BAU_R[1]) return print("bau: nur Spalte " + BAU_C[0] + "-" + BAU_C[1] + " und Zeile " + BAU_R[0] + "-" + BAU_R[1] + ".", "err");
      if (built.some(([x, y]) => x === c && y === r)) return print("bau: da steht schon was.", "err");
      if (built.length >= BUDGET) return print("bau: Budget aufgebraucht (" + BUDGET + "). Erst was abreißen. Gutes Design spart.", "err");
      built.push([c, r]); buildLevel(); print("Bauteil gesetzt: Spalte " + c + ", Zeile " + r + "  (" + built.length + "/" + BUDGET + ")");
    },
    abriss: (a) => {
      const c = parseInt(a[0], 10), r = parseInt(a[1], 10);
      const i = built.findIndex(([x, y]) => x === c && y === r);
      if (i < 0) return print("abriss: da steht nichts.", "err");
      built.splice(i, 1); buildLevel(); print("Abgerissen. (" + built.length + "/" + BUDGET + ")");
    },
    abgabe: (a) => {
      if (!secret) return print("abgabe: Erst Lektion 2.", "err");
      if (need(4, "abgabe")) return print(need(4, "abgabe"), "err");
      if (!passed) return print("abgabe: Erst die Prüfung bestehen. Siehe pruefung.txt.", "err");
      const want = (secret.koordinaten.match(/\d+[.,]\d+/g) || []).map((x) => parseFloat(x.replace(",", ".")));
      const got = (a.join(" ").match(/\d+[.,]\d+/g) || []).map((x) => parseFloat(x.replace(",", ".")));
      const ok = want.length === 2 && got.length === 2 && want.every((w, i) => Math.abs(w - got[i]) < 0.0002);
      if (!ok) return print("Falsch. Wo hat jemand Koordinaten vergessen? Lektion 4.", "err");
      print("Abgabe angenommen. Zeugnis wird gedruckt ...", "ok");
      setTimeout(() => { closeCon(); state = "credits"; creditsT = 0; }, 900);
    },
    plan: () => print(built.length ? built.map(([c, r]) => "Spalte " + c + ", Zeile " + r).join("\n") + "\n(" + built.length + "/" + BUDGET + ")" : "Noch nichts gebaut."),
    sudo: () => print("kevin ist nicht in der sudoers-Datei. Dieser Vorfall wird gemeldet.", "err"),
    noclip: () => print("Nicht in diesem Build. Netter Versuch.", "err"),
    god: () => print("Gott spielt hier nicht mit.", "err"),
  };
  const PASTE = ["Copy-Paste erkannt. Hat dir das wieder die KI gegeben? Tipp es selbst.", "Schon wieder? Tippen, Kevin. T-I-P-P-E-N.", "Copy-Paste bleibt aus. Deine Finger funktionieren noch."];
  let pastes = 0;
  ["paste", "drop"].forEach((ev) => inp.addEventListener(ev, (e) => { e.preventDefault(); print(PASTE[Math.min(pastes++, PASTE.length - 1)], "err"); }));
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
      if (secret) say(ROASTS[deaths % ROASTS.length], 150); else if (firstOpen) updateHint();
      respawn();
    }
    if (hit(P, FLAG)) {
      if (!secret) { say("Nicht signiert."); respawn(); }
      else if (runDeaths > 0) { say("Nachsitzen! " + runDeaths + "x gestorben. Prüfung nur ohne Tod (reload).", 240); respawn(); }
      else { passed = true; say("Prüfung bestanden! Letzte Aufgabe: abgabe in der Konsole.", 420); respawn(); }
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
    ctx.font = "600 " + size + "px Menlo, Consolas, 'DejaVu Sans Mono', monospace"; ctx.textAlign = align; ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(0,0,0,.55)"; ctx.fillText(s, x + 0.35, y + 0.35);
    ctx.fillStyle = c; ctx.fillText(s, x, y);
  }
  function draw() {
    ctx.setTransform(K, 0, 0, K, 0, 0); ctx.imageSmoothingEnabled = false;
    // Himmel
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#1b2340"); g.addColorStop(1, "#3c5a7a");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (state === "title") return drawTitle();
    if (state === "story") return drawStory();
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
    if (raster) {
      ctx.lineWidth = 1; ctx.strokeStyle = "rgba(255,255,255,.12)";
      for (let c = 18; c <= 44; c++) { ctx.beginPath(); ctx.moveTo(c * T + 0.5, 50); ctx.lineTo(c * T + 0.5, H); ctx.stroke(); }
      for (let r = 5; r <= 17; r++) { ctx.beginPath(); ctx.moveTo(18 * T, r * T + 0.5); ctx.lineTo(45 * T, r * T + 0.5); ctx.stroke(); }
      for (let c = 18; c <= 44; c++) txt(String(c), c * T + 5, 52, c >= BAU_C[0] && c <= BAU_C[1] ? "#ffd23c" : "#a9bccd", 6, "center");
      for (let r = BAU_R[0]; r <= 17; r++) txt(String(r), Math.max(cx + 2, 18 * T - 9), r * T + 2, r <= BAU_R[1] ? "#ffd23c" : "#a9bccd", 6, "left");
    }
    if (hitbox) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = "#3cff6e"; for (const s of solids) ctx.strokeRect(s.x + 0.5, s.y + 0.5, s.w - 1, s.h - 1);
      ctx.strokeStyle = "#ff4df0"; for (const s of ghost) ctx.strokeRect(s.x + 0.5, s.y + 0.5, s.w - 1, s.h - 1);
      ctx.strokeStyle = "#ffd23c"; ctx.strokeRect(FLAG.x + 0.5, FLAG.y + 0.5, FLAG.w - 1, FLAG.h - 1);
      ctx.strokeStyle = "#ff3c3c"; ctx.strokeRect(P.x + 0.5, P.y + 0.5, P.w - 1, P.h - 1);
    }
    ctx.restore();
    // HUD
    txt("TODE " + deaths, 4, 4, "#ffd6d6");
    if (!secret && Math.floor(tick / 30) % 2) txt("physics.cfg: CORRUPT", W - 4, 4, "#ff7b7b", 8, "right");
    if (secret) txt("BAUTEILE " + built.length + "/" + BUDGET, W - 4, 4, "#7dffa0", 8, "right");
    if (hint && !secret && firstOpen && toastT <= 0) {
      ctx.fillStyle = "rgba(0,0,0,.55)"; ctx.fillRect(0, 16, W, 6 + hint.length * 11);
      hint.forEach((l, i) => txt(l, W / 2, 19 + i * 11, i ? "#c9d6e2" : "#ffd23c", 8, "center"));
    }
    if (toastT > 0) { ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(0, 150, W, 14); txt(toast, W / 2, 153, "#fff", 8, "center"); }
    if (showFps) txt(fps + " fps", 4, 14, "#9fe8a8");
  }
  function drawStory() {
    ctx.fillStyle = "rgba(6,9,14,.85)"; ctx.fillRect(0, 0, W, H);
    if (chars < pageLen() && tick % 2 === 0) chars++;
    const lines = STORY[page];
    let left = chars, y = 90 - lines.length * 7;
    for (const l of lines) {
      const shown = l.slice(0, Math.max(0, left));
      txt(shown, W / 2, y, l === l.toUpperCase() && l.length > 3 ? "#7dffa0" : "#e8f5e9", 8, "center");
      left -= l.length + 1; y += 13;
    }
    txt((page + 1) + "/" + STORY.length, W - 8, 8, "#a9bccd", 7, "right");
    if (chars >= pageLen() && Math.floor(tick / 30) % 2) txt(page < STORY.length - 1 ? "ENTER = weiter" : "ENTER = Lernstunde beginnen", W / 2, 158, "#ffd23c", 8, "center");
    if (page > 0) txt("<- zurück", 8, 166, "#a9bccd", 6, "left");
    if (storySeen) txt("S = überspringen", W - 8, 166, "#a9bccd", 6, "right");
  }
  function drawTitle() {
    txt("KEVIN.EXE", W / 2, 28, "#7dffa0", 20, "center");
    txt("Programmieren ohne KI – eine Lernstunde", W / 2, 54, "#d2e0ec", 8, "center");
    txt("Copilot: deaktiviert", W / 2, 76, "#ff7b7b", 8, "center");
    txt("ChatGPT: deaktiviert", W / 2, 87, "#ff7b7b", 8, "center");
    txt("Gehirn: bitte einschalten", W / 2, 98, "#ffd23c", 8, "center");
    if (Math.floor(tick / 30) % 2) txt("ENTER drücken", W / 2, 124, "#fff", 8, "center");
    txt("Pfeiltasten / WASD   Springen: Pfeil hoch oder Leertaste", W / 2, 160, "#a9bccd", 6, "center");
  }
  function drawCredits() {
    creditsT++;
    const lines = [
      ["ZEUGNIS", "#7dffa0", 14], ["", "", 4],
      ["Fach ........ Programmieren ohne KI", "#e8f5e9", 8], ["Schüler ..... Kevin", "#e8f5e9", 8], ["Lehrer ...... Max", "#e8f5e9", 8],
      ["Note ........ ausreichend", "#e8f5e9", 8], ["", "", 4],
      ["Bemerkung: Kann ohne KI immerhin springen.", "#d2e0ec", 7], ["Bitte weiter üben.", "#d2e0ec", 7], ["", "", 8],
      ["ZIFFER 1:  " + secret.ziffer, "#ffd23c", 14], ["", "", 8],
      ...secret.naechster_halt.split("|").map((l) => [l, "#e8f5e9", 7]), ["", "", 8],
      ["Ziel: " + secret.koordinaten, "#d2e0ec", 7], ["", "", 8], ["ENTER = zurueck", "#a9bccd", 7],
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
