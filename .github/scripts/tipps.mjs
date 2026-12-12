// Gibt die Tipp-Schluessel nach Zeitplan frei. Laeuft in GitHub Actions.
// NFC_START (Repo-Variable, Unix-Sekunden) = Startzeit. TIP_KEYS (Secret) = Schluessel.
import { readFileSync, writeFileSync } from "node:fs";
const start = Number(process.env.NFC_START || 0);
const keys = JSON.parse(process.env.TIP_KEYS || "[]");
const hint = readFileSync("nfc/hint.js", "utf8");
const stunden = JSON.parse(hint.slice(hint.indexOf("{"), hint.lastIndexOf("}") + 1)).stunden;
const now = Math.floor(Date.now() / 1000);
let out = { start: start || null, released: [], next: null };
if (start) {
  stunden.forEach((h, i) => { if (now >= start + h * 3600 && keys[i]) out.released.push(keys[i]); });
  const nx = stunden.find((h) => now < start + h * 3600);
  out.next = nx === undefined ? null : start + nx * 3600;
}
const file = "nfc/keys.json", old = (() => { try { return readFileSync(file, "utf8"); } catch { return ""; } })();
const s = JSON.stringify(out) + "\n";
if (s !== old) { writeFileSync(file, s); console.log("keys.json aktualisiert:", out.released.length, "Tipps frei"); }
else console.log("keine Aenderung");
