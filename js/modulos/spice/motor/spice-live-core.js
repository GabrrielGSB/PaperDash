/* =========================================================================
   SPICE Studio — spice-live-core.js
   Simulação em tempo real no ngspice: o transiente roda em pedaços ("stop when" + "resume"), e só os pontos
   novos saem de cada um. Para mudar o circuito, ou para esvaziar a memória, ele recomeça do estado em que
   estava: tensões dos nós, correntes dos indutores e fase das fontes. Sem DOM: usado pelo Worker e nos testes.
   Exposto em globalThis.SpiceLiveCore (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  const MAX_STORED = 3e6; // valores guardados pelo ngspice antes de recomeçar (~24 MB)
  const MAX_LOST = 3e5;   // KB: o interpretador do ngspice perde ~2 KB por pedaço e ~1 KB por comando; passando disso, motor novo
  const ANALYSIS = /^\s*\.(tran|ac|dc|op|noise|save|print|plot|probe|end)\b/i;
  const num = (v) => Number(v.toPrecision(12)); // o "stop when" tropeça em números com mais casas

  // Texto dos parênteses que começam em `from`, respeitando os de dentro
  function closing(text, from) {
    for (let i = from, depth = 0; i < text.length; i++) {
      if (text[i] === "(") depth++;
      else if (text[i] === ")" && --depth === 0) return i;
    }
    return -1;
  }

  const SCALE = { t: 1e12, g: 1e9, meg: 1e6, k: 1e3, mil: 25.4e-6, m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15, a: 1e-18 };
  // "10us" vira 0.00001; "{1/F}" vira "(1/F)"
  function term(arg) {
    const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(meg|mil|[tgkmunpfa])?[a-z]*$/i.exec(arg);
    return m ? String(num(Number(m[1]) * (SCALE[(m[2] || "").toLowerCase()] || 1))) : `(${arg.replace(/^\{|\}$/g, "")})`;
  }

  /* As fontes continuam de onde estavam quando t0 > 0. O pulso é reescrito para começar na próxima borda (as do
     meio do ciclo o ngspice não marcaria, e o passo pularia por cima): em nível alto, ele segue invertido.
     edge: a subida e a descida de quem não as escreveu, que seriam do tamanho do passo de gravação */
  function moveSource(line, t0, edge) {
    const m = /\b(PULSE|SIN|PWL)\s*\(/i.exec(line);
    if (!m) return line;
    const open = m.index + m[0].length - 1, end = closing(line, open);
    if (end < 0) return line;
    const args = line.slice(open + 1, end).match(/\{[^}]*\}|[^\s,{}]+/g) || [];
    const put = (list) => `${line.slice(0, open + 1)}${list.join(" ")}${line.slice(end)}`;
    if (m[1].toUpperCase() === "PWL") {
      // Os cantos são tempos do circuito: no recomeço, eles andam para trás junto com o relógio do ngspice.
      // Sem isso, um botão escrito como PWL apertaria de novo, atrasado pelo tempo já simulado.
      // Só pares tempo/valor escritos como números; opção (td=, r=) ou expressão fica como está
      if (!t0 || args.length < 2 || args.length % 2) return line;
      const points = [];
      for (let i = 0; i < args.length; i += 2) {
        const t = Number(term(args[i])), v = Number(term(args[i + 1]));
        if (!Number.isFinite(t) || !Number.isFinite(v)) return line;
        points.push([t, v]);
      }
      const out = [];
      for (let i = 0; i < points.length; i++) {
        const [t, v] = points[i];
        if (t < t0) continue;
        if (!out.length && t > t0) { // o valor no instante do recomeço, interpolado entre os cantos vizinhos
          const [pt, pv] = i ? points[i - 1] : [t, v];
          out.push([0, t > pt ? pv + (v - pv) * (t0 - pt) / (t - pt) : v]);
        }
        out.push([t - t0, v]);
      }
      if (!out.length) out.push([0, points[points.length - 1][1]]);
      return put(out.flatMap(([t, v]) => [num(t), num(v)]));
    }
    if (m[1].toUpperCase() === "SIN") {
      if (!t0) return line;
      while (args.length < 4) args.push("0");
      args[3] = `{${term(args[3])}-(${t0})}`;
      return put(args);
    }
    const own = args.slice(0, 7).map(term), positive = (v) => v !== undefined && Number(v) !== 0;
    const v1 = own[0] || "0", v2 = own[1] || "0", td = own[2] || "0", tr = positive(own[3]) ? own[3] : String(edge), tf = positive(own[4]) ? own[4] : String(edge);
    const pw = positive(own[5]) ? own[5] : "1e6", per = positive(own[6]) ? own[6] : "4e6";
    if (!t0) return put([v1, v2, td, tr, tf, pw, per].map((v) => `{${v}}`));
    const past = `(${t0}-${td})`, at = `(${past}-${per}*floor(${past}/${per}))`; // desde o começo; desde o começo deste ciclo
    const when = (cond, a, b) => `ternary_fcn(${cond},${a},${b})`;
    const high = (a, b) => when(`${past}<0`, b, when(`${at}<${tr}`, b, when(`${at}<${tr}+${pw}+${tf}`, a, b)));
    const wait = when(`${past}<0`, `0-${past}`, when(`${at}<${tr}`, "0", when(`${at}<${tr}+${pw}+${tf}`, `max(0,${tr}+${pw}-${at})`, `${per}-${at}`)));
    return put([high(v2, v1), high(v1, v2), wait, high(tf, tr), high(tr, tf), high(`${per}-${tr}-${pw}-${tf}`, pw), per].map((v) => `{${v}}`));
  }

  /* A netlist que o motor recebe. state: null no começo, ou { t0, ic: Map(nó → V), il: Map(indutor → A) } */
  function buildNetlist(netlist, { maxStep, uic = true, state = null }) {
    const out = [];
    const edge = num(maxStep / 1000);
    let depth = 0;
    for (const raw of String(netlist).split(/\r?\n/)) {
      if (ANALYSIS.test(raw)) { // .ends começa como .end
        if (!/^\s*\.ends\b/i.test(raw)) continue;
      }
      if (/^\s*\.subckt\b/i.test(raw)) depth++;
      if (/^\s*\.ends\b/i.test(raw)) depth--;
      let line = moveSource(raw, state ? state.t0 : 0, edge);
      if (state) {
        if (/^\s*\.ic\b/i.test(line)) continue;
        // A condição inicial escrita no componente valia só para o começo
        if (/^\s*[cl]/i.test(line)) line = line.replace(/\s+ic\s*=\s*(\{[^}]*\}|\S+)/gi, "");
        const il = depth === 0 && /^\s*(l\S*)\s/i.exec(line);
        if (il && state.il.has(il[1].toLowerCase())) line += ` IC=${state.il.get(il[1].toLowerCase())}`;
      }
      out.push(line);
    }
    while (out.length && !out[out.length - 1].trim()) out.pop();
    if (state) for (const [node, v] of state.ic) out.push(`.ic v(${node})=${v}`);
    // Passo de gravação e fim grandes: o ngspice reserva memória para (fim ÷ passo de gravação) pontos
    out.push(`.tran 1 1e5 0 ${maxStep}${uic || state ? " uic" : ""}`, ".end");
    return out.join("\n");
  }

  // Do nome no arquivo .raw para o que se escreve num "let"
  function vectorOf(name) {
    const device = /^i\((@.+)\)$/.exec(name);
    if (device) return device[1];
    // Sem aspas, "v(5v)" seria o número 5
    const node = /^v\((\d.*)\)$/.exec(name);
    return node ? `v("${node[1]}")` : name;
  }

  /* O estado sem a tensão dos nós que não guardam nada: só um capacitor lembra a dele. Um nó que estava solto pode ter
     ficado em 9 V, e recomeçar com isso direto num LED não converge. Os de dentro dos blocos ficam, por não se saber */
  function onlyStored(netlist, state) {
    const kept = new Set();
    let depth = 0;
    for (const line of String(netlist).split(/\r?\n/)) {
      if (/^\s*\.subckt\b/i.test(line)) depth++;
      if (/^\s*\.ends\b/i.test(line)) depth--;
      const c = depth === 0 && /^\s*[cx]\S*\s+(.+)$/i.exec(line); // no X, os pinos podem ter um capacitor por dentro
      if (c) for (const word of c[1].toLowerCase().split(/\s+/)) kept.add(word);
    }
    return { ...state, ic: new Map([...state.ic].filter(([node]) => kept.has(node) || node.includes("."))) };
  }

  class LiveRunner {
    // sim: Simulation do eecircuit-engine já iniciada; parse: SpiceRawParser.parseNgspiceRaw; renew: função que devolve outra, no lugar dela
    constructor(sim, parse, renew = null) {
      this.sim = sim;
      this.renew = renew;
      this.lost = 0;  // KB, estimativa
      this.maxLost = MAX_LOST;
      this.parse = parse;
      this.t0 = 0;    // tempo de circuito em que esta execução começou
      this.time = 0;  // tempo de circuito agora
      this.maxStored = MAX_STORED;
    }

    get FS() { return this.sim.__getSpiceModuleForTests().FS; }

    // save: nomes a guardar (".save"); sem eles, tudo
    start(netlist, { maxStep, uic = true, save = [] }) {
      Object.assign(this, { netlist, maxStep, uic, save, t0: 0, time: 0 });
      this.load(null);
    }

    load(state) {
      let text = buildNetlist(this.netlist, { maxStep: this.maxStep, uic: this.uic, state });
      if (this.save.length) {
        const lines = [];
        for (let i = 0; i < this.save.length; i += 12) lines.push(`.save ${this.save.slice(i, i + 12).join(" ")}`);
        text = text.replace(/\.end$/, `${lines.join("\n")}\n.end`);
      }
      this.sim.netList = text.normalize("NFD").replace(/[^\x00-\x7f]/g, "");
      this.t0 = state ? state.t0 : 0;
      this.fresh = true;
      this.resumed = state; // até o primeiro pedaço dar certo
      this.count = 0;
      this.names = null;
    }

    async command(list) {
      this.sim.commandList = list;
      await this.sim.runSim();
      return this.sim.getInfo?.() || this.sim.info || "";
    }

    read(name) {
      const bytes = this.FS.readFile(name);
      return this.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)).plots[0];
    }

    // Avança dt segundos de circuito. Devolve { time, names, cols }: só os pontos novos, em tempo absoluto
    async advance(dt) {
      const got = await this.go([`stop when time > ${num(this.time - this.t0 + dt)}`]);
      if (this.full) await this.restart();
      return got;
    }

    get worn() { return !!this.renew && this.lost > this.maxLost; }
    get full() { return this.worn || this.count * (this.names.length + 1) > this.maxStored; }

    // Se o recomeço falha, tenta uma vez sem as tensões que só estavam ali por acaso
    async go(before) {
      try {
        const got = await this.run(before);
        this.resumed = null;
        return got;
      } catch (error) {
        if (!this.resumed) throw error;
        const state = onlyStored(this.netlist, this.resumed);
        this.load(state);
        this.resumed = null;
        return this.run(before);
      }
    }

    // Roda até uma das paradas; `before` são comandos dados com o circuito parado (os tempos são desta execução, sem t0)
    async run(before) {
      const FS = this.FS;
      try { FS.unlink("live.raw"); } catch (e) { /* ainda não existia */ }
      try { FS.unlink("out.raw"); } catch (e) { /* o motor o leria a cada pedaço */ }
      const list = this.fresh ? [] : ["delete all"];
      list.push(...before, this.fresh ? "run" : "resume");
      if (this.names) {
        // Um bloco só com os pontos novos, com a escala dele
        list.push("let pdn = length(time)-1", `let pd0 = time[${this.count},pdn]`);
        this.names.forEach((n, i) => list.push(`let pd${i + 1} = ${vectorOf(n)}[${this.count},pdn]`));
        list.push("setscale pd0", `write live.raw pd0 ${this.names.map((_, i) => `pd${i + 1}`).join(" ")}`, "setscale time");
      } else list.push("write live.raw");
      // Numa linha só: a entrada do ngspice perde quase 5 KB de memória por linha
      this.lost += 2 + list.length;
      const line = list.join("; "), info = await this.command(this.fresh ? [" ", "source test.cir", "destroy all", line] : [line]);
      this.fresh = false;
      const trouble = /timestep too small[^\n]*|circuit not parsed|simulation interrupted due to error|singular matrix[^\n]*|unknown subckt[^\n]*|could not find a valid modelname[^\n]*|can't allocate[^\n]*|simulation\(s\) aborted/i.exec(info);
      if (trouble) throw Object.assign(new Error(trouble[0]), { log: info });
      let plot;
      try { plot = this.read("live.raw"); } catch (e) { throw Object.assign(new Error("O ngspice não entregou os pontos."), { log: info }); }
      const time = plot.xData, cols = plot.traces.map((t) => t.data);
      if (!time?.length || !(time[time.length - 1] + this.t0 > this.time)) throw Object.assign(new Error("A simulação não avançou."), { log: info });
      this.names ||= plot.traces.map((t) => t.name);
      this.count += time.length;
      for (let i = 0; i < time.length; i++) time[i] += this.t0;
      this.time = time[time.length - 1];
      const names = this.names;
      this.last = new Map(names.map((n, i) => [n, cols[i]?.[time.length - 1]]));
      return { time, names, cols };
    }

    /* Recomeça de onde está. change: { netlist, maxStep, save, from } — from: nó novo → nó antigo de onde vem a tensão */
    async restart(change = {}) {
      let state = null;
      if (this.time > 0) {
        if (!this.fresh) {
          await this.command(["wrnodev live.ic"]);
          this.ic = new Map();
          for (const m of this.FS.readFile("live.ic", { encoding: "utf8" }).matchAll(/^\.ic\s+v\((.+?)\)\s*=\s*(\S+)/gim)) this.ic.set(m[1].toLowerCase(), m[2]);
          // Mais casas nos nós que estão no gráfico
          for (const [n, v] of this.last) { const node = /^v\((.+)\)$/.exec(n)?.[1]; if (node && this.ic.has(node) && Number.isFinite(v)) this.ic.set(node, v); }
          this.il = new Map();
          for (const [n, v] of this.last) { const l = /^i\((l.*)\)$/.exec(n)?.[1] || /^(l.*)#branch$/.exec(n)?.[1]; if (l && Number.isFinite(v)) this.il.set(l, v); }
        }
        const ic = new Map(this.ic);
        for (const [to, source] of Object.entries(change.from || {})) if (this.ic.has(source.toLowerCase())) ic.set(to.toLowerCase(), this.ic.get(source.toLowerCase()));
        state = { t0: this.time, ic, il: this.il };
      }
      if (this.worn) { this.sim = await this.renew(); this.lost = 0; }
      for (const k of ["netlist", "maxStep", "save"]) if (change[k] !== undefined) this[k] = change[k];
      this.load(state);
    }
  }

  const api = { LiveRunner, buildNetlist, moveSource };
  root.SpiceLiveCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : self);
