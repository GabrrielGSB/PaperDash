/* Motor puro de animações da Lousa (Etapa 1).
 * Sem dependências de DOM: pode ser testado diretamente em Node (`tests/board/animation.test.mjs`).
 * Regra de ouro: `poseAt()` nunca modifica `board`; apenas calcula valores no instante `t`.
 */
(function (root) {
  "use strict";

  const has = Object.prototype.hasOwnProperty;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const finite = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

  /* ---------- curvas de suavização (easing) ---------- */

  function cubicBezierY(x1, y1, x2, y2, u) {
    const cx = 3 * x1;
    const bx = 3 * (x2 - x1) - cx;
    const ax = 1 - cx - bx;
    const cy = 3 * y1;
    const by = 3 * (y2 - y1) - cy;
    const ay = 1 - cy - by;
    const sampleX = (s) => ((ax * s + bx) * s + cx) * s;
    const sampleY = (s) => ((ay * s + by) * s + cy) * s;
    const derivX = (s) => (3 * ax * s + 2 * bx) * s + cx;

    if (u <= 0) return 0;
    if (u >= 1) return 1;

    // Newton-Raphson com fallback para bisseção
    let s = u;
    for (let i = 0; i < 6; i++) {
      const err = sampleX(s) - u;
      if (Math.abs(err) < 1e-7) return sampleY(s);
      const d = derivX(s);
      if (Math.abs(d) < 1e-6) break;
      s -= err / d;
    }
    let lo = 0, hi = 1;
    s = u;
    for (let i = 0; i < 20; i++) {
      const x = sampleX(s);
      if (Math.abs(x - u) < 1e-7) break;
      if (x < u) lo = s;
      else hi = s;
      s = (lo + hi) * 0.5;
    }
    return sampleY(s);
  }

  function easeBounceOut(t) {
    const n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) { t -= 1.5 / d1; return n1 * t * t + 0.75; }
    if (t < 2.5 / d1) { t -= 2.25 / d1; return n1 * t * t + 0.9375; }
    t -= 2.625 / d1;
    return n1 * t * t + 0.984375;
  }

  const EASINGS = Object.create(null);
  EASINGS.linear = (t) => t;
  EASINGS.smooth = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  EASINGS["in-out"] = EASINGS.smooth;
  EASINGS.in = (t) => t * t;
  EASINGS.out = (t) => 1 - (1 - t) * (1 - t);
  EASINGS.hold = (t) => (t < 1 ? 0 : 1);
  EASINGS.spring = (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return 1 - Math.exp(-6.5 * t) * Math.cos(13.5 * t);
  };
  EASINGS.bounce = easeBounceOut;
  EASINGS.elastic = (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
  };

  function ease(spec, u) {
    const t = clamp01(finite(u, 0));
    if (t === 0) return 0;
    if (t === 1) return 1;
    if (Array.isArray(spec) && spec.length === 4 && spec.every(n => Number.isFinite(Number(n)))) {
      return cubicBezierY(clamp01(Number(spec[0])), Number(spec[1]), clamp01(Number(spec[2])), Number(spec[3]), t);
    }
    if (typeof spec === "string" && has.call(EASINGS, spec)) {
      return EASINGS[spec](t);
    }
    return EASINGS.smooth(t);
  }

  /* ---------- tempo e modos de repetição ---------- */

  function timeAt(anim, elapsed) {
    const dur = Math.max(0, finite(anim?.duration, 0));
    const speed = finite(anim?.speed, 1);
    const raw = Math.max(0, finite(elapsed, 0)) * (speed > 0 ? speed : 1);
    if (dur <= 0) return 0;
    const mode = anim?.loop || "once";
    if (mode === "loop") {
      return raw % dur;
    }
    if (mode === "pingpong") {
      const cycle = dur * 2;
      const m = raw % cycle;
      return m <= dur ? m : cycle - m;
    }
    if (mode === "repeat") {
      const count = Math.max(1, Math.floor(finite(anim?.repeatCount, 1)));
      const total = dur * count;
      if (raw >= total) return dur;
      return raw % dur;
    }
    return Math.min(dur, raw);
  }

  // Pose no tempo da própria animação (o do cursor da linha do tempo): sem velocidade nem repetição
  function poseAtTime(board, anim, t) {
    return poseAt(board, anim && { ...anim, speed: 1, loop: "once" }, t);
  }

  // Segundos reais de um vídeo exportado: um ciclo completo na velocidade escolhida
  function playbackSeconds(anim) {
    const dur = Math.max(0.1, finite(anim?.duration, 1));
    const speed = finite(anim?.speed, 1) > 0 ? finite(anim?.speed, 1) : 1;
    const cycles = anim?.loop === "pingpong" ? 2 : anim?.loop === "repeat" ? Math.max(1, Math.floor(finite(anim?.repeatCount, 1))) : 1;
    return (dur * cycles) / speed;
  }

  /* ---------- interpolação de valores ---------- */

  function parseHex(str) {
    if (typeof str !== "string") return null;
    const s = str.trim();
    if (/^#[0-9a-fA-F]{3}$/.test(s)) {
      return [parseInt(s[1] + s[1], 16), parseInt(s[2] + s[2], 16), parseInt(s[3] + s[3], 16)];
    }
    if (/^#[0-9a-fA-F]{6}$/.test(s)) {
      return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
    }
    return null;
  }

  function toHex(r, g, b) {
    const c = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
    return `#${c(r)}${c(g)}${c(b)}`;
  }

  function interpAngle(a, b, p, turns = false) {
    if (turns) return a + (b - a) * p;
    const diff = ((((b - a) % 360) + 540) % 360) - 180;
    return a + diff * p;
  }

  function interpValue(a, b, p, opts = {}) {
    if (p <= 0) return a;
    if (p >= 1) return b;
    if (typeof a === "number" && typeof b === "number") {
      return opts.isAngle ? interpAngle(a, b, p, !!opts.turns) : a + (b - a) * p;
    }
    if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
      return a.map((v, i) => interpValue(v, b[i], p, opts));
    }
    const ca = parseHex(a);
    const cb = parseHex(b);
    if (ca && cb) {
      return toHex(ca[0] + (cb[0] - ca[0]) * p, ca[1] + (cb[1] - ca[1]) * p, ca[2] + (cb[2] - ca[2]) * p);
    }
    return p < 1 ? a : b;
  }

  /* ---------- avaliador seguro de fórmulas (sem eval / Function) ---------- */

  const EXPR_CONSTS = Object.create(null);
  EXPR_CONSTS.pi = Math.PI;
  EXPR_CONSTS.e = Math.E;
  EXPR_CONSTS.tau = Math.PI * 2;

  const EXPR_FUNCS = Object.create(null);
  EXPR_FUNCS.sin = Math.sin;
  EXPR_FUNCS.cos = Math.cos;
  EXPR_FUNCS.tan = Math.tan;
  EXPR_FUNCS.asin = Math.asin;
  EXPR_FUNCS.acos = Math.acos;
  EXPR_FUNCS.atan = Math.atan;
  EXPR_FUNCS.atan2 = Math.atan2;
  EXPR_FUNCS.abs = Math.abs;
  EXPR_FUNCS.sqrt = Math.sqrt;
  EXPR_FUNCS.pow = Math.pow;
  EXPR_FUNCS.min = Math.min;
  EXPR_FUNCS.max = Math.max;
  EXPR_FUNCS.floor = Math.floor;
  EXPR_FUNCS.ceil = Math.ceil;
  EXPR_FUNCS.round = Math.round;
  EXPR_FUNCS.exp = Math.exp;
  EXPR_FUNCS.log = Math.log;
  EXPR_FUNCS.sign = Math.sign;
  EXPR_FUNCS.clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  EXPR_FUNCS.lerp = (a, b, t) => a + (b - a) * t;
  EXPR_FUNCS.step = (edge, x) => (x < edge ? 0 : 1);
  EXPR_FUNCS.smoothstep = (e0, e1, x) => {
    const t = clamp01((x - e0) / (e1 - e0 || 1));
    return t * t * (3 - 2 * t);
  };

  function tokenizeExpr(src) {
    const tokens = [];
    let i = 0;
    const s = String(src || "");
    while (i < s.length) {
      const ch = s[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (/[0-9.]/.test(ch)) {
        const m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(s.slice(i));
        if (!m) return null;
        tokens.push({ t: "num", v: Number(m[0]) });
        i += m[0].length;
        continue;
      }
      if (/[a-zA-Z_]/.test(ch)) {
        const m = /^[a-zA-Z_][a-zA-Z0-9_]*/.exec(s.slice(i));
        tokens.push({ t: "id", v: m[0] });
        i += m[0].length;
        continue;
      }
      if ("+-*/%^(),".includes(ch)) {
        tokens.push({ t: ch, v: ch });
        i++;
        continue;
      }
      return null;
    }
    return tokens;
  }

  const tokenLists = new Map(); // fórmula → pedaços dela: a mesma fórmula é calculada a cada quadro
  function tokensOf(expr) {
    let tokens = tokenLists.get(expr);
    if (tokens === undefined) {
      if (tokenLists.size > 400) tokenLists.clear();
      tokenLists.set(expr, tokens = tokenizeExpr(expr));
    }
    return tokens;
  }

  function evalExpr(expr, vars = {}) {
    const tokens = tokensOf(expr);
    if (!tokens || !tokens.length) return NaN;
    let pos = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];

    function parseAdd() {
      let left = parseMul();
      while (peek() && (peek().t === "+" || peek().t === "-")) {
        const op = next().t;
        const right = parseMul();
        left = op === "+" ? left + right : left - right;
      }
      return left;
    }

    function parseMul() {
      let left = parsePow();
      while (peek() && (peek().t === "*" || peek().t === "/" || peek().t === "%")) {
        const op = next().t;
        const right = parsePow();
        left = op === "*" ? left * right : op === "/" ? left / right : left % right;
      }
      return left;
    }

    function parsePow() {
      let left = parseUnary();
      if (peek() && peek().t === "^") {
        next();
        const right = parsePow();
        left = Math.pow(left, right);
      }
      return left;
    }

    function parseUnary() {
      if (peek() && peek().t === "+") { next(); return +parseUnary(); }
      if (peek() && peek().t === "-") { next(); return -parseUnary(); }
      return parsePrimary();
    }

    function parsePrimary() {
      const tok = next();
      if (!tok) return NaN;
      if (tok.t === "num") return tok.v;
      if (tok.t === "(") {
        const v = parseAdd();
        if (!peek() || peek().t !== ")") return NaN;
        next();
        return v;
      }
      if (tok.t === "id") {
        const name = tok.v;
        if (peek() && peek().t === "(") {
          if (!has.call(EXPR_FUNCS, name)) return NaN;
          next(); // "("
          const args = [];
          if (!peek() || peek().t !== ")") {
            while (true) {
              args.push(parseAdd());
              if (peek() && peek().t === ",") { next(); continue; }
              break;
            }
          }
          if (!peek() || peek().t !== ")") return NaN;
          next(); // ")"
          return EXPR_FUNCS[name](...args);
        }
        if (vars && has.call(vars, name)) return Number(vars[name]);
        const low = name.toLowerCase();
        if (has.call(EXPR_CONSTS, low)) return EXPR_CONSTS[low];
        return NaN;
      }
      return NaN;
    }

    try {
      const val = parseAdd();
      if (pos !== tokens.length) return NaN;
      return Number.isFinite(val) ? val : NaN;
    } catch (_) {
      return NaN;
    }
  }

  /* ---------- trajetória curva (motionPath) ---------- */

  function evalCubicPt(p0, c1, c2, p3, u) {
    const m = 1 - u;
    const w0 = m * m * m, w1 = 3 * m * m * u, w2 = 3 * m * u * u, w3 = u * u * u;
    const x = w0 * p0.x + w1 * c1.x + w2 * c2.x + w3 * p3.x;
    const y = w0 * p0.y + w1 * c1.y + w2 * c2.y + w3 * p3.y;
    const dx = 3 * m * m * (c1.x - p0.x) + 6 * m * u * (c2.x - c1.x) + 3 * u * u * (p3.x - c2.x);
    const dy = 3 * m * m * (c1.y - p0.y) + 6 * m * u * (c2.y - c1.y) + 3 * u * u * (p3.y - c2.y);
    return { x, y, angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI };
  }

  function evalMotionPath(path, p) {
    const pts = path?.points;
    if (!path?.enabled || !Array.isArray(pts) || pts.length < 2) return null;
    const segs = pts.length - 1;
    const u = clamp01(finite(p, 0)) * segs;
    const idx = Math.min(segs - 1, Math.floor(u));
    const local = u - idx;
    const a = pts[idx], b = pts[idx + 1];
    if (a.c2 || b.c1) {
      const c1 = a.c2 || a;
      const c2 = b.c1 || b;
      return evalCubicPt(a, c1, c2, b, local);
    }
    const x = a.x + (b.x - a.x) * local;
    const y = a.y + (b.y - a.y) * local;
    return { x, y, angleDeg: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI };
  }

  /* ---------- geometria compatível com board-rotate.js ---------- */

  function rotatePoint(x, y, cx, cy, deg) {
    if (!deg) return [x, y];
    const quarter = deg / 90;
    const [cos, sin] = Number.isInteger(quarter)
      ? [[1, 0], [0, 1], [-1, 0], [0, -1]][((quarter % 4) + 4) % 4]
      : [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    const dx = x - cx, dy = y - cy;
    return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
  }

  function resolveNodePort(baseNode, pose, rx, ry) {
    const w = pose.w ?? baseNode.w ?? 0;
    const h = pose.h ?? baseNode.h ?? 0;
    const x = pose.x ?? baseNode.x ?? 0;
    const y = pose.y ?? baseNode.y ?? 0;
    const sx = pose.scaleX ?? 1;
    const sy = pose.scaleY ?? 1;
    const angle = pose.angle ?? baseNode.angle ?? 0;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const px = cx + (w * (rx - 0.5)) * sx;
    const py = cy + (h * (ry - 0.5)) * sy;
    const [rxp, ryp] = rotatePoint(px, py, cx, cy, angle);
    return { x: rxp, y: ryp };
  }

  /* ---------- utilitários de dados e quadros-chave ---------- */

  function tidyTrack(track) {
    if (!track || !Array.isArray(track.keys)) return track;
    track.keys = track.keys
      .filter(k => k && typeof k.prop === "string" && Number.isFinite(Number(k.t)))
      .map(k => ({ ...k, t: Math.max(0, Number(k.t)) }))
      .sort((a, b) => a.prop.localeCompare(b.prop) || a.t - b.t);
    return track;
  }

  function setKey(track, key, eps = 1e-4) {
    if (!track) return track;
    if (!Array.isArray(track.keys)) track.keys = [];
    const t = Math.max(0, finite(key?.t, 0));
    const idx = track.keys.findIndex(k => k.prop === key.prop && Math.abs(k.t - t) <= eps);
    const clean = { t, prop: key.prop, v: key.v, ease: key.ease || "smooth" };
    if (idx >= 0) track.keys[idx] = clean;
    else track.keys.push(clean);
    return tidyTrack(track);
  }

  function removeKey(track, prop, t, eps = 1e-4) {
    if (!track || !Array.isArray(track.keys)) return track;
    track.keys = track.keys.filter(k => !(k.prop === prop && Math.abs(k.t - t) <= eps));
    return track;
  }

  function validKeyIndices(track, indices) {
    if (!track || !Array.isArray(track.keys) || !indices) return [];
    const seen = new Set();
    const out = [];
    for (const raw of indices) {
      const i = Number(raw);
      if (Number.isInteger(i) && i >= 0 && i < track.keys.length && !seen.has(i)) {
        seen.add(i);
        out.push(i);
      }
    }
    return out;
  }

  function moveKeys(track, indices, dt, { snapStep = 0 } = {}) {
    const idxs = validKeyIndices(track, indices);
    const delta = finite(dt, 0);
    if (!idxs.length || delta === 0) return track;
    const step = finite(snapStep, 0);
    for (const i of idxs) {
      const k = track.keys[i];
      let nextT = Math.max(0, finite(k.t, 0) + delta);
      if (step > 0) nextT = Math.max(0, Math.round(nextT / step) * step);
      k.t = Number(nextT.toFixed(4));
    }
    return tidyTrack(track);
  }

  function invertKeys(track, indices) {
    const idxs = validKeyIndices(track, indices);
    if (idxs.length < 2) return track;
    let minT = Infinity, maxT = -Infinity;
    for (const i of idxs) {
      const kt = finite(track.keys[i].t, 0);
      if (kt < minT) minT = kt;
      if (kt > maxT) maxT = kt;
    }
    for (const i of idxs) {
      const k = track.keys[i];
      k.t = Number(Math.max(0, minT + maxT - finite(k.t, 0)).toFixed(4));
    }
    return tidyTrack(track);
  }

  function distributeKeys(track, indices) {
    const idxs = validKeyIndices(track, indices);
    if (idxs.length < 3) return track;
    const byProp = new Map();
    for (const i of idxs) {
      const prop = track.keys[i].prop;
      if (!byProp.has(prop)) byProp.set(prop, []);
      byProp.get(prop).push(i);
    }
    let distributedAny = false;
    for (const group of byProp.values()) {
      if (group.length < 3) continue;
      distributedAny = true;
      group.sort((a, b) => finite(track.keys[a].t, 0) - finite(track.keys[b].t, 0));
      const minT = finite(track.keys[group[0]].t, 0);
      const maxT = finite(track.keys[group[group.length - 1]].t, 0);
      const span = maxT - minT;
      if (span <= 0) continue;
      for (let j = 0; j < group.length; j++) {
        track.keys[group[j]].t = Number((minT + (span * j) / (group.length - 1)).toFixed(4));
      }
    }
    if (!distributedAny) {
      idxs.sort((a, b) => finite(track.keys[a].t, 0) - finite(track.keys[b].t, 0));
      const minT = finite(track.keys[idxs[0]].t, 0);
      const maxT = finite(track.keys[idxs[idxs.length - 1]].t, 0);
      const span = maxT - minT;
      if (span > 0) {
        for (let j = 0; j < idxs.length; j++) {
          track.keys[idxs[j]].t = Number((minT + (span * j) / (idxs.length - 1)).toFixed(4));
        }
      }
    }
    return tidyTrack(track);
  }

  function addMark(anim, { id, t, label, color } = {}) {
    if (!anim) return null;
    if (!Array.isArray(anim.marks)) anim.marks = [];
    const mark = {
      id: id || `mrk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      t: Number(Math.max(0, finite(t, 0)).toFixed(4)),
      label: String(label || "Marcador").trim() || "Marcador",
      color: typeof color === "string" && color.trim() ? color.trim() : "#f59e0b"
    };
    anim.marks.push(mark);
    anim.marks.sort((a, b) => finite(a.t, 0) - finite(b.t, 0));
    return mark;
  }

  function removeMark(anim, id) {
    if (!anim || !Array.isArray(anim.marks)) return false;
    const before = anim.marks.length;
    anim.marks = anim.marks.filter(m => m && m.id !== id);
    return anim.marks.length < before;
  }

  function createAnimation(partial = {}) {
    return {
      id: partial.id || `anim_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: String(partial.name || "Nova animação"),
      duration: Math.max(0.1, finite(partial.duration, 4)),
      fps: Math.max(1, Math.min(120, Math.round(finite(partial.fps, 30)))),
      loop: ["once", "loop", "pingpong", "repeat"].includes(partial.loop) ? partial.loop : "once",
      repeatCount: Math.max(1, Math.floor(finite(partial.repeatCount, 1))),
      speed: finite(partial.speed, 1) > 0 ? finite(partial.speed, 1) : 1,
      scope: partial.scope && typeof partial.scope === "object" ? { ...partial.scope } : { kind: "board", frameId: null },
      tracks: Array.isArray(partial.tracks) ? partial.tracks.map(t => ({ ...t })) : [],
      marks: Array.isArray(partial.marks) ? partial.marks.map(m => ({ ...m })) : [],
      updatedAt: Number.isFinite(Number(partial.updatedAt)) ? Number(partial.updatedAt) : Date.now()
    };
  }

  function normalizeAnimations(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(a => a && typeof a === "object" && a.id).map(a => createAnimation(a));
  }

  /* ---------- avaliação de uma faixa ---------- */

  // As chaves de uma faixa separadas por propriedade e em ordem. Vale enquanto ninguém mexer nelas: a linha do tempo muda as chaves
  // no lugar, então as que decidem a ordem (quem, tempo e propriedade) são conferidas
  const sortedKeys = new WeakMap(); // lista de chaves → { refs, times, props, byProp }
  function keysByProp(list) {
    const had = sortedKeys.get(list);
    if (had && had.refs.length === list.length) {
      let same = true;
      for (let i = 0; i < list.length && same; i++) same = had.refs[i] === list[i] && had.times[i] === list[i]?.t && had.props[i] === list[i]?.prop;
      if (same) return had.byProp;
    }
    const byProp = new Map();
    for (const k of list) {
      if (!k || typeof k.prop !== "string" || !Number.isFinite(Number(k.t))) continue;
      if (!byProp.has(k.prop)) byProp.set(k.prop, []);
      byProp.get(k.prop).push(k);
    }
    for (const keys of byProp.values()) keys.sort((a, b) => Number(a.t) - Number(b.t));
    sortedKeys.set(list, { refs: list.slice(), times: list.map((k) => k?.t), props: list.map((k) => k?.prop), byProp });
    return byProp;
  }

  // Uma predefinição vira sempre as mesmas chaves, enquanto ela e o lugar do elemento forem os mesmos
  const presetKeys = new WeakMap();
  function compiledPreset(preset, base) {
    const sign = `${JSON.stringify(preset)}|${base?.x}|${base?.y}|${base?.angle}`, had = presetKeys.get(preset);
    if (had?.sign === sign) return had.compiled;
    const compiled = root.BoardAnimPresets.compilePreset(preset, base);
    presetKeys.set(preset, { sign, compiled });
    return compiled;
  }

  function evalTrackProps(track, t, duration, problems, targetBase = null) {
    const out = {};
    if (!track || track.muted) return out;
    const effT = track.reverse ? Math.max(0, duration - t) : t;

    // 0. Preset rápido (compilado em memória se ainda não foi convertido em quadros-chave)
    let activeKeys = track.keys;
    let activeExpr = track.expr;
    if (track.preset && (!Array.isArray(activeKeys) || !activeKeys.length) && !activeExpr && root.BoardAnimPresets) {
      const compiled = compiledPreset(track.preset, targetBase);
      activeKeys = compiled.keys;
      activeExpr = compiled.expr;
    }

    // 1. Quadros-chave agrupados por propriedade
    if (Array.isArray(activeKeys) && activeKeys.length) {
      for (const [prop, keys] of keysByProp(activeKeys)) {
        const isAngle = prop === "angle";
        if (keys.length === 1 || effT <= Number(keys[0].t)) {
          out[prop] = keys[0].v;
        } else if (effT >= Number(keys[keys.length - 1].t)) {
          out[prop] = keys[keys.length - 1].v;
        } else {
          for (let i = 0; i < keys.length - 1; i++) {
            const k0 = keys[i], k1 = keys[i + 1];
            const t0 = Number(k0.t), t1 = Number(k1.t);
            if (effT >= t0 && effT <= t1) {
              const span = t1 - t0;
              const rawU = span > 0 ? (effT - t0) / span : 1;
              const p = ease(k0.ease || "smooth", rawU);
              out[prop] = interpValue(k0.v, k1.v, p, { isAngle, turns: !!track.turns });
              break;
            }
          }
        }
      }
    }

    // 2. Trajetória curva (motionPath)
    if (track.motionPath?.enabled) {
      const prog = out.pathProgress !== undefined ? out.pathProgress : (duration > 0 ? effT / duration : 0);
      const mp = evalMotionPath(track.motionPath, prog);
      if (mp) {
        if (track.motionPath.anchor === "center" && targetBase && Number.isFinite(Number(targetBase.w)) && Number.isFinite(Number(targetBase.h))) {
          out.x = mp.x - Number(targetBase.w) / 2;
          out.y = mp.y - Number(targetBase.h) / 2;
        } else {
          out.x = mp.x;
          out.y = mp.y;
        }
        if (track.motionPath.orientToPath) out.angle = mp.angleDeg + finite(track.motionPath.angleOffset, 0);
      }
    }

    // 3. Fórmulas seguras (somam/substituem propriedades)
    if (activeExpr && typeof activeExpr === "object") {
      const vars = { t: effT, duration, progress: duration > 0 ? effT / duration : 0 };
      for (const [prop, rawExpr] of Object.entries(activeExpr)) {
        if (typeof rawExpr !== "string" || !rawExpr.trim()) continue;
        const val = evalExpr(rawExpr, vars);
        if (Number.isNaN(val)) {
          if (problems && track.id) problems.set(track.id, "formula");
        } else {
          out[prop] = val;
        }
      }
    }

    return out;
  }

  /* ---------- avaliação global da pose (ordem fixa) ---------- */

  function itemCenter(kind, item) {
    if (kind === "node") return { x: (item.x || 0) + (item.w || 0) / 2, y: (item.y || 0) + (item.h || 0) / 2 };
    if (kind === "arrow") return { x: ((item.x1 || 0) + (item.x2 || 0)) / 2, y: ((item.y1 || 0) + (item.y2 || 0)) / 2 };
    if (kind === "stroke" && Array.isArray(item.points) && item.points.length) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of item.points) {
        if (p[0] < minX) minX = p[0];
        if (p[1] < minY) minY = p[1];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] > maxY) maxY = p[1];
      }
      return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
    }
    return { x: item.x || 0, y: item.y || 0 };
  }

  /* ---------- índice da Lousa ---------- */

  // Quem é cada id, quem está em cada grupo e que setas estão presas. Fica pronto de um quadro para o outro: refazê-lo a cada
  // faixa e a cada quadro é o que pesava na apresentação. Quem muda a Lousa chama forget()
  const indexes = new WeakMap();
  let version = 0;

  function forget() { version++; }

  function indexOf(board) {
    const lists = [board.nodes || [], board.arrows || [], board.strokes || [], board.cadShapes || []], had = indexes.get(board);
    if (had && had.version === version && lists.every((list, i) => list.length === had.sizes[i] && (list === had.lists[i] || !list.length))) return had;
    const [nodes, arrows, strokes, cad] = lists.map((list) => new Map(list.map((item) => [item.id, item])));
    const index = { version, lists, sizes: lists.map((list) => list.length), nodes, arrows, strokes, cad, groups: new Map(), byNode: new Map(), jointed: [] };
    ["node", "arrow", "stroke", "cad"].forEach((kind, i) => {
      for (const item of lists[i]) {
        if (!item.groupId) continue;
        if (!index.groups.has(item.groupId)) index.groups.set(item.groupId, []);
        index.groups.get(item.groupId).push({ kind, item });
      }
    });
    for (const arr of lists[1]) {
      for (const id of new Set([arr.startBind?.nodeId, arr.endBind?.nodeId])) {
        if (!id) continue;
        if (!index.byNode.has(id)) index.byNode.set(id, []);
        index.byNode.get(id).push(arr);
      }
      if (arr.startBind?.arrowId || arr.endBind?.arrowId) index.jointed.push(arr);
    }
    indexes.set(board, index);
    return index;
  }

  function mergePose(map, id, patch) {
    const prev = map.get(id) || {};
    map.set(id, { ...prev, ...patch });
  }

  // `follow: false` deixa as setas presas para depois: quem junta várias poses chama followArrows() uma vez, no fim
  function poseAt(board, anim, elapsed = 0, { follow = true } = {}) {
    const duration = Math.max(0, finite(anim?.duration, 0));
    const t = timeAt(anim, elapsed);
    const nodes = new Map();
    const arrows = new Map();
    const strokes = new Map();
    const cadShapes = new Map();
    const problems = new Map();
    let camera = null;

    if (!board || !anim || !Array.isArray(anim.tracks)) {
      return { t, duration, nodes, arrows, strokes, cadShapes, camera, problems };
    }

    const { nodes: baseNodes, arrows: baseArrows, strokes: baseStrokes, cad: baseCad, groups } = indexOf(board);

    const hasSolo = anim.tracks.some(tr => tr && tr.solo && !tr.muted);
    const byKind = { group: [], node: [], arrow: [], stroke: [], cad: [], camera: [] };
    for (const trk of anim.tracks) {
      if (!trk || !trk.target || trk.muted || (hasSolo && !trk.solo)) continue;
      const k = trk.target.kind;
      if (has.call(byKind, k)) byKind[k].push(trk);
    }

    // 1. Grupos (composição sobre os membros)
    for (const trk of byKind.group) {
      const gid = trk.target.id;
      const members = groups.get(gid) || [];
      if (!members.length) {
        if (trk.id) problems.set(trk.id, "missing");
        continue;
      }
      const p = evalTrackProps(trk, t, duration, problems);
      if (!Object.keys(p).length) continue;

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const m of members) {
        const c = itemCenter(m.kind, m.item);
        const hw = m.kind === "node" ? (m.item.w || 0) / 2 : 0;
        const hh = m.kind === "node" ? (m.item.h || 0) / 2 : 0;
        minX = Math.min(minX, c.x - hw);
        minY = Math.min(minY, c.y - hh);
        maxX = Math.max(maxX, c.x + hw);
        maxY = Math.max(maxY, c.y + hh);
      }
      const gcx = (minX + maxX) / 2;
      const gcy = (minY + maxY) / 2;
      const gdx = finite(p.dx, 0);
      const gdy = finite(p.dy, 0);
      const gang = finite(p.angle, 0);
      const gsx = p.scaleX !== undefined ? finite(p.scaleX, 1) : (p.scale !== undefined ? finite(p.scale, 1) : 1);
      const gsy = p.scaleY !== undefined ? finite(p.scaleY, 1) : (p.scale !== undefined ? finite(p.scale, 1) : 1);
      const gop = p.opacity !== undefined ? finite(p.opacity, 1) : undefined;

      for (const m of members) {
        const c = itemCenter(m.kind, m.item);
        const scaledX = gcx + (c.x - gcx) * gsx;
        const scaledY = gcy + (c.y - gcy) * gsy;
        const [rx, ry] = rotatePoint(scaledX, scaledY, gcx, gcy, gang);
        const dx = rx - c.x + gdx;
        const dy = ry - c.y + gdy;
        if (m.kind === "node") {
          const patch = {
            x: (m.item.x || 0) + dx,
            y: (m.item.y || 0) + dy,
            angle: (m.item.angle || 0) + gang
          };
          if (gsx !== 1) patch.scaleX = gsx;
          if (gsy !== 1) patch.scaleY = gsy;
          if (gop !== undefined) patch.opacity = gop;
          mergePose(nodes, m.item.id, patch);
        } else if (m.kind === "arrow") {
          const [x1, y1] = rotatePoint(gcx + ((m.item.x1 || 0) - gcx) * gsx, gcy + ((m.item.y1 || 0) - gcy) * gsy, gcx, gcy, gang);
          const [x2, y2] = rotatePoint(gcx + ((m.item.x2 || 0) - gcx) * gsx, gcy + ((m.item.y2 || 0) - gcy) * gsy, gcx, gcy, gang);
          const patch = { x1: x1 + gdx, y1: y1 + gdy, x2: x2 + gdx, y2: y2 + gdy };
          if (gop !== undefined) patch.opacity = gop;
          mergePose(arrows, m.item.id, patch);
        } else if (m.kind === "stroke") {
          const patch = { dx, dy, angle: gang, scale: (gsx + gsy) / 2 };
          if (gop !== undefined) patch.opacity = gop;
          mergePose(strokes, m.item.id, patch);
        } else if (m.kind === "cad") {
          const patch = { dx, dy, angle: gang, scale: (gsx + gsy) / 2 };
          if (gop !== undefined) patch.opacity = gop;
          mergePose(cadShapes, m.item.id, patch);
        }
      }
    }

    // 2. Nós (compõe sobre eventual pose de grupo)
    for (const trk of byKind.node) {
      const base = baseNodes.get(trk.target.id);
      if (!base) {
        if (trk.id) problems.set(trk.id, "missing");
        continue;
      }
      const p = evalTrackProps(trk, t, duration, problems, base);
      if (!Object.keys(p).length) continue;
      const cur = nodes.get(base.id) || {};
      const next = { ...cur };
      if (p.x !== undefined) next.x = p.x;
      if (p.y !== undefined) next.y = p.y;
      if (p.dx !== undefined) next.x = (next.x !== undefined ? next.x : (base.x || 0)) + p.dx;
      if (p.dy !== undefined) next.y = (next.y !== undefined ? next.y : (base.y || 0)) + p.dy;
      if (p.w !== undefined) next.w = p.w;
      if (p.h !== undefined) next.h = p.h;
      if (p.angle !== undefined) next.angle = p.angle;
      if (p.scale !== undefined) { next.scaleX = p.scale * (cur.scaleX ?? 1); next.scaleY = p.scale * (cur.scaleY ?? 1); }
      if (p.scaleX !== undefined) next.scaleX = p.scaleX;
      if (p.scaleY !== undefined) next.scaleY = p.scaleY;
      if (p.opacity !== undefined) next.opacity = clamp01(p.opacity) * (cur.opacity ?? 1);
      if (p.blur !== undefined) next.blur = Math.max(0, p.blur);
      if (p.color !== undefined) next.color = p.color;
      if (p.textColor !== undefined) next.textColor = p.textColor;
      nodes.set(base.id, next);
    }

    // 3. Setas (faixas diretas + acompanhamento automático de nós presos)
    for (const trk of byKind.arrow) {
      const base = baseArrows.get(trk.target.id);
      if (!base) {
        if (trk.id) problems.set(trk.id, "missing");
        continue;
      }
      const p = evalTrackProps(trk, t, duration, problems, base);
      if (!Object.keys(p).length) continue;
      const cur = arrows.get(base.id) || {};
      const next = { ...cur, ...p };
      if (p.opacity !== undefined) next.opacity = clamp01(p.opacity) * (cur.opacity ?? 1);
      if (p.drawProgress !== undefined) next.drawProgress = clamp01(p.drawProgress);
      arrows.set(base.id, next);
    }

    if (follow) followArrows(board, { nodes, arrows });

    // 4. Traços livres (strokes)
    for (const trk of byKind.stroke) {
      const base = baseStrokes.get(trk.target.id);
      if (!base) {
        if (trk.id) problems.set(trk.id, "missing");
        continue;
      }
      const p = evalTrackProps(trk, t, duration, problems, base);
      if (!Object.keys(p).length) continue;
      const cur = strokes.get(base.id) || {};
      const next = { ...cur, ...p };
      if (p.opacity !== undefined) next.opacity = clamp01(p.opacity) * (cur.opacity ?? 1);
      if (p.drawProgress !== undefined) next.drawProgress = clamp01(p.drawProgress);
      strokes.set(base.id, next);
    }

    // 5. Formas CAD
    for (const trk of byKind.cad) {
      const base = baseCad.get(trk.target.id);
      if (!base) {
        if (trk.id) problems.set(trk.id, "missing");
        continue;
      }
      const p = evalTrackProps(trk, t, duration, problems, base);
      if (!Object.keys(p).length) continue;
      const cur = cadShapes.get(base.id) || {};
      const next = { ...cur, ...p };
      if (p.opacity !== undefined) next.opacity = clamp01(p.opacity) * (cur.opacity ?? 1);
      if (p.drawProgress !== undefined) next.drawProgress = clamp01(p.drawProgress);
      cadShapes.set(base.id, next);
    }

    // 6. Câmera
    for (const trk of byKind.camera) {
      const p = evalTrackProps(trk, t, duration, problems);
      if (Object.keys(p).length) camera = { ...(camera || {}), ...p };
    }

    return { t, duration, nodes, arrows, strokes, cadShapes, camera, problems };
  }

  // As setas presas a um bloco que se mexe vão junto
  function followArrows(board, { nodes, arrows }) {
    const { nodes: baseNodes, byNode } = indexOf(board), seen = new Set();
    for (const id of nodes.keys()) for (const arr of byNode.get(id) || []) seen.add(arr);
    for (const arr of seen) {
      const startPose = arr.startBind?.nodeId ? nodes.get(arr.startBind.nodeId) : null;
      const endPose = arr.endBind?.nodeId ? nodes.get(arr.endBind.nodeId) : null;
      if (!startPose && !endPose) continue;
      const patch = { ...(arrows.get(arr.id) || {}) };
      if (startPose) {
        const bn = baseNodes.get(arr.startBind.nodeId);
        if (bn) {
          const pt = resolveNodePort(bn, startPose, arr.startBind.rx ?? 0.5, arr.startBind.ry ?? 0.5);
          patch.x1 = pt.x;
          patch.y1 = pt.y;
          if (startPose.opacity !== undefined && patch.opacity === undefined && endPose?.opacity !== undefined) {
            patch.opacity = Math.min(startPose.opacity, endPose.opacity);
          }
        }
      }
      if (endPose) {
        const bn = baseNodes.get(arr.endBind.nodeId);
        if (bn) {
          const pt = resolveNodePort(bn, endPose, arr.endBind.rx ?? 0.5, arr.endBind.ry ?? 0.5);
          patch.x2 = pt.x;
          patch.y2 = pt.y;
        }
      }
      arrows.set(arr.id, patch);
    }
  }

  function createMotionPath(baseNode, dx = 220, dy = 0) {
    const cx = (finite(baseNode?.x, 0)) + (finite(baseNode?.w, 0)) / 2;
    const cy = (finite(baseNode?.y, 0)) + (finite(baseNode?.h, 0)) / 2;
    const offX = finite(dx, 220);
    const offY = finite(dy, 0);
    return {
      enabled: true,
      anchor: "center",
      orientToPath: false,
      angleOffset: 0,
      points: [
        { x: Number(cx.toFixed(1)), y: Number(cy.toFixed(1)), c2: { x: Number((cx + offX * 0.35).toFixed(1)), y: Number((cy - 60).toFixed(1)) } },
        { x: Number((cx + offX).toFixed(1)), y: Number((cy + offY).toFixed(1)), c1: { x: Number((cx + offX * 0.65).toFixed(1)), y: Number((cy + offY - 60).toFixed(1)) } }
      ]
    };
  }

  function addMotionPathPoint(path, pt, afterIdx = -1) {
    if (!path || !Array.isArray(path.points) || !pt) return path;
    const x = Number(finite(pt.x, 0).toFixed(1));
    const y = Number(finite(pt.y, 0).toFixed(1));
    const pts = path.points;
    const idx = (Number.isInteger(afterIdx) && afterIdx >= 0 && afterIdx < pts.length) ? afterIdx + 1 : pts.length;
    const prev = pts[Math.max(0, idx - 1)];
    const next = pts[Math.min(pts.length - 1, idx)];
    const tx = ((next?.x ?? x) - (prev?.x ?? x)) * 0.25;
    const ty = ((next?.y ?? y) - (prev?.y ?? y)) * 0.25;
    const node = {
      x,
      y,
      c1: pt.c1 ? { x: Number(finite(pt.c1.x, x).toFixed(1)), y: Number(finite(pt.c1.y, y).toFixed(1)) } : { x: Number((x - tx).toFixed(1)), y: Number((y - ty).toFixed(1)) },
      c2: pt.c2 ? { x: Number(finite(pt.c2.x, x).toFixed(1)), y: Number(finite(pt.c2.y, y).toFixed(1)) } : { x: Number((x + tx).toFixed(1)), y: Number((y + ty).toFixed(1)) }
    };
    pts.splice(idx, 0, node);
    return path;
  }

  function removeMotionPathPoint(path, idx) {
    if (!path || !Array.isArray(path.points) || path.points.length <= 2) return false;
    if (!Number.isInteger(idx) || idx < 0 || idx >= path.points.length) return false;
    path.points.splice(idx, 1);
    return true;
  }

  function cubicBezierFromEase(easeSpec) {
    if (Array.isArray(easeSpec) && easeSpec.length === 4 && easeSpec.every(n => Number.isFinite(Number(n)))) {
      return [
        clamp01(Number(easeSpec[0])),
        Number(easeSpec[1]),
        clamp01(Number(easeSpec[2])),
        Number(easeSpec[3])
      ];
    }
    if (easeSpec === "linear") return [0, 0, 1, 1];
    if (easeSpec === "in") return [0.42, 0, 1, 1];
    if (easeSpec === "out") return [0, 0, 0.58, 1];
    return [0.42, 0, 0.58, 1];
  }

  function trackDuration(track) {
    if (!track) return 0.6;
    if (track.preset) {
      return (Number(track.preset.start) || 0) + (Number(track.preset.delay) || 0) + Math.max(0.05, Number(track.preset.duration) || 0.6);
    }
    if (Array.isArray(track.keys) && track.keys.length) {
      let maxT = 0.1;
      for (const k of track.keys) {
        const t = Number(k?.t);
        if (Number.isFinite(t) && t > maxT) maxT = t;
      }
      return maxT;
    }
    return 0.6;
  }

  function planSlideSteps(tracks) {
    const enterGroup = { items: [], totalDuration: 0 };
    const steps = [];
    const continuous = [];
    if (!Array.isArray(tracks) || !tracks.length) return { enterGroup, steps, continuous };

    const ordered = tracks
      .map((track, idx) => ({ track, idx, order: Number.isFinite(Number(track?.trigger?.stepIndex)) ? Number(track.trigger.stepIndex) : idx }))
      .filter(x => x.track && !x.track.muted)
      .sort((a, b) => a.order - b.order || a.idx - b.idx);

    let activeGroup = null;
    for (const { track } of ordered) {
      const type = track.trigger?.type || "on-click";
      const dur = trackDuration(track);
      const delay = Math.max(0, Number(track.trigger?.delay) || 0);

      if (type === "continuous") {
        continuous.push({ track, offset: 0, duration: dur });
        continue;
      }
      if (type === "on-slide-enter") {
        activeGroup = enterGroup;
        const offset = delay;
        enterGroup.items.push({ track, offset, duration: dur });
        enterGroup.totalDuration = Math.max(enterGroup.totalDuration, offset + dur);
        continue;
      }
      if (type === "with-previous" && activeGroup && activeGroup.items.length) {
        const prev = activeGroup.items[activeGroup.items.length - 1];
        const offset = prev.offset + delay;
        activeGroup.items.push({ track, offset, duration: dur });
        activeGroup.totalDuration = Math.max(activeGroup.totalDuration, offset + dur);
        continue;
      }
      if (type === "after-previous" && activeGroup && activeGroup.items.length) {
        const prev = activeGroup.items[activeGroup.items.length - 1];
        const offset = prev.offset + prev.duration + delay;
        activeGroup.items.push({ track, offset, duration: dur });
        activeGroup.totalDuration = Math.max(activeGroup.totalDuration, offset + dur);
        continue;
      }
      const step = { index: steps.length, items: [{ track, offset: delay, duration: dur }], totalDuration: delay + dur };
      steps.push(step);
      activeGroup = step;
    }

    return { enterGroup, steps, continuous };
  }

  root.BoardAnimCore = {
    EASINGS,
    timeAt,
    poseAtTime,
    playbackSeconds,
    ease,
    interpValue,
    evalExpr,
    evalMotionPath,
    createMotionPath,
    addMotionPathPoint,
    removeMotionPathPoint,
    cubicBezierFromEase,
    trackDuration,
    planSlideSteps,
    rotatePoint,
    resolveNodePort,
    tidyTrack,
    setKey,
    removeKey,
    moveKeys,
    invertKeys,
    distributeKeys,
    addMark,
    removeMark,
    createAnimation,
    normalizeAnimations,
    evalTrackProps,
    poseAt,
    followArrows,
    indexOf,
    forget
  };
})(typeof window !== "undefined" ? window : globalThis);
