/* Editor de curvas da linha do tempo: o valor de uma faixa ao longo do tempo, com os quadros e as alças de cada trecho para puxar.
   Mostra uma faixa por vez, na mesma escala de tempo da régua. Completa o window.Model3DStudio. */
import { KEYS as JOINT, limited } from "../montagem/joints-solve.js";
import { moveKeys, pickOf, setKey, snapTime, valueAt } from "./animation-core.js";
import { handlesOf, isGraph, mainAxis, ticks } from "./animation-tools.js";

const S = window.Model3DStudio, COLORS = ["#ef4444", "#22c55e", "#3b82f6"];
const PART = { position: ["Posição", "mm"], rotation: ["Rotação", "°"], opacity: ["Opacidade", ""] };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const text = (v) => String(Math.round(v * 1000) / 1000).replace(".", ",");
const list = (v) => [v].flat(), clone = (v) => JSON.parse(JSON.stringify(v));

Object.assign(S, {
  graphs() { return (this.currentAnimation()?.tracks || []).filter(isGraph); },
  // A faixa aberta no editor: a escolhida, a do quadro escolhido, a da peça selecionada ou a primeira
  graphNow() {
    const all = this.graphs(), { curve, picked } = this.anim, joints = new Map((this.model.joints || []).map((j) => [j.id, j]));
    const chosen = all.find((t) => t.id === curve) || all.find((t) => t.keys.some((k) => picked.has(pickOf(t, k.t)))) || all.find((t) => this.selection.includes(t.target.kind === "joint" ? joints.get(t.target.id)?.child : t.target.id)) || all[0] || null;
    if (chosen) this.anim.curve = chosen.id;
    return chosen;
  },
  graphName({ target: { kind, id, key, name } }) {
    if (kind === "param") return [name, "Parâmetro", ""];
    if (kind === "explode") return ["Vista explodida", "Abertura", ""];
    if (kind === "joint") { const joint = this.model.joints?.find((j) => j.id === id); return [joint?.name || "Junta apagada", JOINT[key]?.label || key, JOINT[key]?.unit || ""]; }
    return [this.model.features.find((f) => f.id === id)?.name || "Peça apagada", ...(PART[key] || [key, ""])];
  },
  // Valor que a faixa aceita: entre 0 e 1, dentro do limite da junta, ou qualquer um
  graphLimit({ target }, v) {
    if (target.kind === "explode" || target.key === "opacity") return Math.min(1, Math.max(0, v));
    const joint = target.kind === "joint" && this.model.joints?.find((j) => j.id === target.id);
    return joint ? limited(joint, target.key, v) : v;
  },
  // De que valor a que valor o desenho vai, com folga para as alças
  graphRange(track, seconds) {
    const all = track.keys.flatMap((k) => list(k.v));
    for (let i = 0; i <= 100; i++) all.push(...list(valueAt(track, (seconds * i) / 100)));
    const low = Math.min(...all), high = Math.max(...all), room = Math.max((high - low) * 0.15, 1e-3, high === low ? Math.max(1, Math.abs(high) * 0.1) : 0);
    return [low - room, high + room];
  },
  // `held`: { track, range } durante um arraste
  curvesHTML(scale, width, height, held) {
    const animation = this.currentAnimation(), track = held?.track || this.graphNow(), { picked } = this.anim;
    if (!track) return '<p class="m3d-anim-empty">Ainda não há valores para mostrar em curva. Grave dois quadros de uma peça, junta ou parâmetro.</p>';
    const [low, high] = held?.range || (this.anim.range = this.graphRange(track, animation.seconds)), X = (t) => (t * scale).toFixed(1), Y = (v) => (((high - v) / (high - low)) * height).toFixed(1), many = Array.isArray(track.keys[0].v), [, , unit] = this.graphName(track);
    const last = Math.max(animation.seconds, track.keys.at(-1).t), steps = Math.min(1500, Math.ceil((last * scale) / 3)), times = [...new Set([...Array.from({ length: steps + 1 }, (_, i) => (last * i) / steps), ...track.keys.flatMap((k) => [Math.max(0, k.t - 1e-5), k.t])])].sort((a, b) => a - b), values = times.map((t) => list(valueAt(track, t)));
    const lines = values[0].map((_, c) => `<path d="M${times.map((t, i) => `${X(t)} ${Y(values[i][c])}`).join("L")}" stroke="${many ? COLORS[c] : "#818cf8"}"/>`).join("");
    const chosen = track.keys.map((k, i) => (picked.has(pickOf(track, k.t)) ? i : -1)).filter((i) => i >= 0);
    const handles = [...new Set(chosen.flatMap((i) => [i - 1, i]))].filter((i) => i >= 0 && i < track.keys.length - 1).map((i) => {
      const h = handlesOf(track, i);
      if (!h) return "";
      const c = mainAxis(track, i), a = track.keys[i], b = track.keys[i + 1], va = list(a.v)[c], vb = list(b.v)[c], at = (x, y) => [X(a.t + (b.t - a.t) * x), Y(va + (vb - va) * y)], [p, q] = [at(h[0], h[1]), at(h[2], h[3])];
      return `<path class="arm" d="M${X(a.t)} ${Y(va)}L${p.join(" ")}M${X(b.t)} ${Y(vb)}L${q.join(" ")}"/>${[p, q].map(([x, y], side) => `<circle class="grip" r="4.5" cx="${x}" cy="${y}" data-seg="${i}" data-side="${side}"><title>Puxe para mudar a curva</title></circle>`).join("")}`;
    }).join("");
    const dots = track.keys.map((k, i) => list(k.v).map((v, c) => `<circle class="dot${chosen.includes(i) ? " on" : ""}" r="5.5" cx="${X(k.t)}" cy="${Y(v)}" fill="${many ? COLORS[c] : "#f59e0b"}" data-dot="${i}" data-c="${c}"><title>${text(k.t)} s: ${text(v)} ${unit}</title></circle>`).join("")).join("");
    const grid = ticks(low, high).map((v) => `<path class="grid" d="M0 ${Y(v)}H${width}"/>`).join(""), marks = ticks(low, high).map((v) => `<span style="top:${Y(v)}px">${text(v)}${unit}</span>`).join("");
    const only = chosen.length === 1 ? track.keys[chosen[0]] : null;
    return `<div class="m3d-curve" style="height:${height}px"><div class="m3d-curve-names">${this.graphs().map((t) => { const [name, what] = this.graphName(t); return `<button type="button" data-anim="graph" data-graph="${esc(t.id)}" aria-pressed="${t.id === track.id}" title="${esc(name)}, ${esc(what)}">${esc(name)} <small>${esc(what)}</small></button>`; }).join("")}
        ${only ? `<div class="m3d-curve-value">${list(only.v).map((v, c) => `<input class="m3d-field" data-k="keyvalue" data-c="${c}" value="${text(v)}" style="${many ? `border-color:${COLORS[c]}` : ""}" aria-label="Valor do quadro${many ? `, eixo ${"XYZ"[c]}` : ""}">`).join("")}</div>` : ""}</div>
      <div class="m3d-curve-marks">${marks}</div><svg class="m3d-curve-plot" width="${width}" height="${height}" data-graph="${esc(track.id)}">${grid}<g fill="none" stroke-width="2">${lines}</g>${handles}${dots}</svg></div>`;
  },
  // Clique ou arraste no desenho. `drag` e `timeAt` são os da linha do tempo
  curvePointer(e, plot, drag, timeAt) {
    e.preventDefault();
    document.activeElement?.blur?.();
    Object.assign(this.anim, { note: null, mark: null, aiming: false });
    const mode = this.anim, animation = this.currentAnimation(), track = animation.tracks.find((t) => t.id === plot.dataset.graph), { range } = mode, box = plot.getBoundingClientRect(), worth = (y) => ((y - e.clientY) / box.height) * (range[0] - range[1]);
    const next = clone(track), dot = e.target.dataset?.dot, seg = e.target.dataset?.seg;
    let moved = false, change = null;
    const far = (ev) => (moved ||= Math.abs(ev.clientX - e.clientX) > 3 || Math.abs(ev.clientY - e.clientY) > 3), show = (now) => this.drawAnimationRows({ track: now, range });
    if (dot !== undefined) {
      const i = Number(dot), c = Number(e.target.dataset.c), key = track.keys[i], from = list(key.v)[c], [before, after] = [track.keys[i - 1]?.t ?? -Infinity, track.keys[i + 1]?.t ?? Infinity], frame = 1 / animation.fps;
      mode.picked = new Set([pickOf(track, key.t)]);
      return drag(e, (ev) => {
        if (!far(ev)) return;
        // Shift prende na direção em que o mouse mais andou
        const flat = ev.shiftKey && Math.abs(ev.clientX - e.clientX) > Math.abs(ev.clientY - e.clientY), tall = ev.shiftKey && !flat;
        const t = tall ? key.t : Math.min(after - frame, Math.max(before + frame, snapTime(animation, key.t + timeAt(ev.clientX) - timeAt(e.clientX)))), v = flat ? from : Math.round(this.graphLimit(track, from + worth(ev.clientY)) * 1000) / 1000;
        change = { t: Math.round(t * 1e6) / 1e6, v: Array.isArray(key.v) ? key.v.map((x, k) => (k === c ? v : x)) : v };
        Object.assign(next.keys[i], change);
        mode.picked = new Set([pickOf(track, change.t)]);
        show(next);
      }, (ev) => {
        if (this.anim !== mode) return;
        if (!ev || !change) { mode.picked = new Set([pickOf(track, key.t)]); if (ev && !moved) this.seekAnimation(key.t); return this.drawAnimation(); }
        this.editAnimation((a) => { const own = a.tracks.find((t) => t.id === track.id); if (!own) return; setKey(own, key.t, change.v); if (change.t !== key.t) moveKeys(a, new Set([pickOf(own, key.t)]), change.t - key.t); });
        mode.picked = new Set([pickOf(track, change.t)]);
        this.drawAnimation();
      });
    }
    if (seg !== undefined) {
      const i = Number(seg), side = Number(e.target.dataset.side) * 2, a = track.keys[i], b = track.keys[i + 1], c = mainAxis(track, i), rise = list(b.v)[c] - list(a.v)[c], start = handlesOf(track, i);
      return drag(e, (ev) => {
        if (!far(ev)) return;
        change = [...start];
        change[side] = Math.min(1, Math.max(0, start[side] + (timeAt(ev.clientX) - timeAt(e.clientX)) / (b.t - a.t)));
        change[side + 1] = start[side + 1] + worth(ev.clientY) / rise;
        change = change.map((v) => Math.round(v * 1e4) / 1e4);
        next.keys[i].ease = change;
        show(next);
      }, (ev) => { if (this.anim !== mode) return; if (ev && change) this.editAnimation((x) => { const own = x.tracks.find((t) => t.id === track.id)?.keys?.[i]; if (own) own.ease = change; }); this.drawAnimation(); });
    }
    // No vazio: um clique leva o cursor; dois põem um quadro sobre a curva
    drag(e, () => {}, (ev) => {
      if (!ev || this.anim !== mode) return;
      const t = snapTime(animation, timeAt(e.clientX)), again = this.curveClick && ev.timeStamp - this.curveClick.time < 400 && Math.abs(ev.clientX - this.curveClick.x) < 6;
      this.curveClick = again ? null : { time: ev.timeStamp, x: ev.clientX };
      mode.picked = new Set(again ? [pickOf(track, t)] : []);
      if (again && !track.keys.some((k) => Math.abs(k.t - t) < 1e-6)) this.editAnimation((a) => { const own = a.tracks.find((x) => x.id === track.id); this.splitCurve(own, t); });
      this.seekAnimation(t);
      this.drawAnimation();
    });
  },
  // Um quadro no meio de um trecho sem mudar o movimento: a curva é partida em duas
  splitCurve(track, t) {
    const v = valueAt(track, t), i = track.keys.findLastIndex((k) => k.t < t), a = track.keys[i], b = track.keys[i + 1], h = a && b && handlesOf(track, i);
    const round = (x) => (Array.isArray(x) ? x.map((y) => Math.round(y * 1e4) / 1e4) : Math.round(x * 1e4) / 1e4);
    if (!a || !b || !h || (a.ease === "flow" && Array.isArray(a.v))) return setKey(track, t, round(v), a?.ease);
    const [x1, y1, x2, y2] = h, u = (t - a.t) / (b.t - a.t);
    let low = 0, high = 1;
    for (let n = 0; n < 50; n++) { const s = (low + high) / 2; if (3 * (1 - s) ** 2 * s * x1 + 3 * (1 - s) * s * s * x2 + s ** 3 < u) low = s; else high = s; }
    const s = (low + high) / 2, mix = (p, q) => p.map((n, k) => n + (q[k] - n) * s), P = [[0, 0], [x1, y1], [x2, y2], [1, 1]], A = mix(P[0], P[1]), M = mix(P[1], P[2]), C = mix(P[2], P[3]), D = mix(A, M), E = mix(M, C), F = mix(D, E);
    // Um pedaço sem subida não tem como guardar a curva em proporção: fica como estava, sem partir
    if (Math.abs(F[1]) < 1e-3 || Math.abs(1 - F[1]) < 1e-3) return setKey(track, t, round(v), "smooth");
    const fit = (n) => Math.round(n * 1e4) / 1e4, clip = (n) => Math.min(1, Math.max(0, n));
    setKey(track, t, round(v), [clip((E[0] - F[0]) / (1 - F[0])), (E[1] - F[1]) / (1 - F[1]), clip((C[0] - F[0]) / (1 - F[0])), (C[1] - F[1]) / (1 - F[1])].map(fit));
    a.ease = [clip(A[0] / F[0]), A[1] / F[1], clip(D[0] / F[0]), D[1] / F[1]].map(fit);
  },
  // Valor escrito para o quadro escolhido
  writeKey(c, words) {
    const track = this.graphNow(), key = track?.keys.find((k) => this.anim.picked.has(pickOf(track, k.t)));
    let v = Number(String(words).trim().replace(",", "."));
    if (!String(words).trim() || !Number.isFinite(v)) try { v = this.formulaValue(words); } catch (_) { v = NaN; }
    if (!key || !Number.isFinite(v)) return this.drawAnimation();
    v = this.graphLimit(track, v);
    this.editAnimation((a) => setKey(a.tracks.find((t) => t.id === track.id), key.t, Array.isArray(key.v) ? key.v.map((x, k) => (k === c ? v : x)) : v));
    this.drawAnimation();
  },
});
