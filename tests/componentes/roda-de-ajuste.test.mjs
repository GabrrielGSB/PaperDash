// O ajuste pela roda: um passo por clique do mouse, e poucos passos num gesto do touchpad, que manda dezenas de eventos.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

let now = 0;
const ctx = vm.createContext({ performance: { now: () => now }, Math });
vm.runInContext(readFileSync(new URL("../../js/componentes/roda-de-ajuste.js", import.meta.url), "utf8"), ctx);
const pen = (events) => {
  const step = vm.runInContext("wheelStepper({ every: 100 })", ctx);
  let total = 0;
  for (const { wait = 16, ...e } of events) { now += wait; total += step({ deltaY: 0, deltaX: 0, deltaMode: 0, ctrlKey: false, ...e }); }
  return total;
};

test("mouse: cada clique da roda vale um passo, nos dois sentidos", () => {
  assert.equal(pen(Array(5).fill({ deltaY: -100, wait: 150 })), 5);
  assert.equal(pen(Array(5).fill({ deltaY: 100, wait: 150 })), -5);
  assert.equal(pen(Array(3).fill({ deltaY: -3, deltaMode: 1, wait: 150 })), 3);
});
test("touchpad: um gesto curto dá poucos passos, e um forte não dispara", () => {
  assert.equal(pen(Array(20).fill({ deltaY: -10 })), 2);
  assert.ok(pen(Array(60).fill({ deltaY: -60 })) <= 10); // quase 1 s de gesto forte: antes, 60 passos
});
test("pinça no touchpad: abrir os dedos engrossa aos poucos", () => {
  const steps = pen(Array(35).fill({ deltaY: -2, ctrlKey: true })); // dobrar o tamanho
  assert.ok(steps >= 1 && steps <= 4, String(steps));
});
test("parar ou inverter recomeça a conta", () => {
  assert.equal(pen([{ deltaY: -70 }, { deltaY: -70, wait: 500 }]), 0);
  assert.equal(pen([{ deltaY: -70 }, { deltaY: 70 }]), 0);
});
