// Lance tous les tests/*.test.js, plusieurs à la fois ; échoue si l'un échoue.
//   npm test            (npm test -- belote rules : seulement ceux-là)
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";

const filtres = process.argv.slice(2);
const file = fs
  .readdirSync("tests")
  .filter((f) => f.endsWith(".test.js") && (!filtres.length || filtres.some((x) => f.includes(x))));
if (!file.length) throw new Error("Aucun test ne correspond.");
const rates = [];

async function suite() {
  for (let f; (f = file.shift()); ) {
    const t0 = Date.now();
    let out = "";
    const code = await new Promise((fin) => {
      const p = spawn(process.execPath, [`tests/${f}`]);
      p.stdout.on("data", (d) => (out += d));
      p.stderr.on("data", (d) => (out += d));
      p.on("close", fin);
    });
    if (code !== 0) rates.push(f);
    console.log(`${code === 0 ? "ok   " : "RATÉ "} ${f} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    if (code !== 0) console.log(out);
  }
}
// La moitié des cœurs, 6 au plus : les bots réfléchissent à la durée près.
await Promise.all(Array.from({ length: Math.max(1, Math.min(6, os.cpus().length >> 1)) }, suite));
if (rates.length) {
  console.log(`${rates.length} test(s) raté(s) : ${rates.join(", ")}`);
  process.exit(1);
}
