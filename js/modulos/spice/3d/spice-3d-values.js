/* =========================================================================
   SPICE Studio 3D — spice-3d-values.js
   Os valores das peças: o próximo da série E12, como escrever cada um e o
   modelo de LED de cada cor. Sem tela.
   ========================================================================= */
const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];
// Do menor ao maior que se acha para cada peça
const RANGE = {
  resistor: [1, 10e6], ceramic_disc: [1e-12, 1e-6], film_box: [1e-9, 10e-6], electrolytic_radial: [1e-6, 10e-3], tantalum_dip: [100e-9, 470e-6], inductor: [1e-6, 100e-3]
};
const UNIT = { resistor: "Ω", capacitor: "F", inductor: "H" };
const PREFIX = [[1e6, "meg", "M"], [1e3, "k", "k"], [1, "", ""], [1e-3, "m", "m"], [1e-6, "u", "µ"], [1e-9, "n", "n"], [1e-12, "p", "p"]];

const parts = (value) => { const [size, spice, shown] = PREFIX.find(([s]) => value >= s * 0.9999) || PREFIX.at(-1); return { n: Number((value / size).toPrecision(3)), spice, shown }; };
/** Como o SPICE escreve: "4.7k", "10meg", "100n". */
export const spiceValue = (value) => { const { n, spice } = parts(value); return `${n}${spice}`; };
/** Como se lê: "4,7 kΩ". */
export const shownValue = (value, kind) => { const { n, shown } = parts(value); return `${String(n).replace(".", ",")} ${shown}${UNIT[kind] || ""}`; };
/** Como vem escrito nas peças: "4k7", "470", "2n2". */
export const shortValue = (value) => { const { n, shown } = parts(value), [whole, rest] = String(n).split("."); return rest ? `${whole}${shown || "R"}${rest}` : `${whole}${shown}`; };

/** O valor `step` posições adiante na série E12, ou décadas, com decade. Fora da série, vai ao vizinho. null se não há para onde ir. */
export function nextValue(kind, pack, value, step, decade = false) {
  const [min, max] = RANGE[pack] || RANGE[kind] || [];
  if (!min || !(value > 0)) return null;
  const at = Math.log10(value), base = Math.floor(at + 1e-9), mantissa = 10 ** (at - base + 1);
  let k = E12.findIndex((m) => m >= mantissa * 0.999);
  if (k < 0) k = 12;
  const inSeries = k < 12 && Math.abs(E12[k] - mantissa) < mantissa * 0.002;
  // Entre dois da série, um passo leva ao vizinho daquele lado, e não ao seguinte
  let index = base * 12 + k + (decade ? step * 12 : inSeries || step < 0 ? step : step - 1);
  const next = E12[((index % 12) + 12) % 12] * 10 ** (Math.floor(index / 12) - 1);
  return next < min * 0.999 || next > max * 1.001 ? null : Number(next.toPrecision(3));
}

/**
 * O modelo de um LED pela cor dele: a tensão de um azul ou branco é bem maior que a de um vermelho. Só troca o modelo de fábrica;
 * um que a pessoa escolheu fica. São valores típicos de LEDs de 5 mm, a 20 mA: 1,95, 2,05, 2,15 e 3,1 V.
 */
export function ledModel(comp) {
  if (comp.model && comp.model !== "LED_GEN") return comp.model;
  const [r, g, b] = (/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(comp.color || "") || [0, "ff", "00", "00"]).slice(1).map((x) => parseInt(x, 16)), top = Math.max(r, g, b), low = Math.min(r, g, b);
  if (top - low < 40) return "LED_AZUL_BRANCO"; // branco: é um azul com fósforo
  const hue = (((top === r ? (g - b) / (top - low) : top === g ? 2 + (b - r) / (top - low) : 4 + (r - g) / (top - low)) * 60) + 360) % 360;
  return hue < 25 || hue >= 330 ? "LED_GEN" : hue < 70 ? "LED_AMARELO" : hue < 170 ? "LED_VERDE" : "LED_AZUL_BRANCO";
}
