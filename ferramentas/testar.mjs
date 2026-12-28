// Roda os testes do PaperDash em paralelo e mostra só o que falhou.
//   node ferramentas/testar.mjs            todos
//   node ferramentas/testar.mjs latex 3d   só os que têm "latex" ou "3d" no caminho
import { spawn } from "node:child_process";
import { globSync } from "node:fs";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PYTHON = process.platform === "win32" ? "py" : "python3";
const LIMIT = 5 * 60 * 1000; // um teste travado não segura os outros para sempre
// Os mais demorados começam primeiro, para não sobrar um deles sozinho no fim
const SLOW = ["arduino-juntas", "test_arduino_bridge", "arduino-pwm", "arduino-threads", "digital-models", "digital-templates", "collab.test", "arduino-restart", "collab3d", "arduino-sync", "arduino-ultrassom", "arduino-teclado"];
const rank = (file) => { const i = SLOW.findIndex((name) => file.includes(name)); return i < 0 ? SLOW.length : i; };

const filters = process.argv.slice(2);
const files = globSync(["tests/**/*.test.mjs", "tests/**/test_*.py"], { cwd: ROOT })
  .map((file) => file.replaceAll("\\", "/"))
  .filter((file) => !filters.length || filters.some((f) => file.includes(f)))
  .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
if (!files.length) {
  console.error("Nenhum teste encontrado.");
  process.exit(1);
}

const run = (file) => new Promise((resolve) => {
  const start = Date.now();
  const child = spawn(file.endsWith(".py") ? PYTHON : process.execPath, [file], { cwd: ROOT, timeout: LIMIT, env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
  let output = "";
  child.stdout.setEncoding("utf8").on("data", (text) => { output += text; });
  child.stderr.setEncoding("utf8").on("data", (text) => { output += text; });
  child.on("error", (error) => resolve({ file, ok: false, seconds: 0, output: error.message }));
  child.on("close", (code, signal) => {
    if (signal) output += "\nInterrompido: passou do tempo limite.";
    resolve({ file, ok: code === 0, seconds: (Date.now() - start) / 1000, output });
  });
});

const started = Date.now(), queue = [...files], failed = [];
await Promise.all(Array.from({ length: Math.min(4, availableParallelism(), files.length) }, async () => {
  while (queue.length) {
    const result = await run(queue.shift());
    console.log(`${result.ok ? "ok    " : "FALHOU"} ${result.seconds.toFixed(0).padStart(3)} s  ${result.file}`);
    if (!result.ok) failed.push(result);
  }
}));

for (const { file, output } of failed) console.log(`\n===== ${file}\n${output.trim().split("\n").slice(-60).join("\n")}`);
console.log(`\n${files.length - failed.length} de ${files.length} passaram em ${((Date.now() - started) / 1000).toFixed(0)} s`);
process.exit(failed.length ? 1 : 0);
