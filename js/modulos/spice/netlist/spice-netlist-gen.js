/* =========================================================================
   SPICE Studio — spice-netlist-gen.js
   Extração de netlist SPICE a partir do esquemático 2D usando Union-Find
   (DSU) + ERC (Electrical Rule Check). Sem DOM.
   Exposto em window.SpiceNetlistGen (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  const getSymbols = () => root.SpiceSymbols || (typeof require === "function" ? require("../esquematico/spice-symbols.js") : null);
  const getUtils = () => root.SpiceUtils || (typeof require === "function" ? require("../spice-utils.js") : null);
  const getModelsExplorer = () => root.SpiceModelsExplorer || null;

  const key = (x, y) => `${x},${y}`;

  class UnionFind {
    constructor() { this.parent = new Map(); }
    add(k) { if (!this.parent.has(k)) this.parent.set(k, k); }
    find(k) {
      this.add(k);
      let r = k;
      while (this.parent.get(r) !== r) r = this.parent.get(r);
      let c = k;
      while (this.parent.get(c) !== r) {
        const p = this.parent.get(c);
        this.parent.set(c, r);
        c = p;
      }
      return r;
    }
    union(a, b) {
      const ra = this.find(a), rb = this.find(b);
      if (ra !== rb) this.parent.set(rb, ra);
    }
  }

  function pointOnSegment(px, py, x0, y0, x1, y1) {
    if (x0 === x1 && px === x0) return py >= Math.min(y0, y1) && py <= Math.max(y0, y1);
    if (y0 === y1 && py === y0) return px >= Math.min(x0, x1) && px <= Math.max(x0, x1);
    return false;
  }

  /**
   * generate(schematicData, options)
   * schematicData: { components: [...], wires: [...] }
   * options: { title, directives: [".tran 10u 5m"] }
   * Retorna: { netlist, netMap, erc: [{ severity, code, message, refDes }], warnings, errors, arduino }
   * arduino: null, ou { id, pins: { d13: "nó" }, reset, aref, light, parts } só com os pinos que o tempo real precisa simular (ver arduino-sync.js)
   */
  const SIM_CONVERGENCE_MAP = {
    standard: ".options method=trap reltol=1e-3",
    power: ".options method=gear maxord=2 reltol=3e-3 abstol=1e-9 chgtol=1e-13 gmin=1e-11",
    precision: ".options method=trap reltol=1e-5 abstol=1e-12 vntol=1e-7"
  };

  /* Peças simuladas junto do Arduino (LCD, servo, ultrassônico, DHT11, teclado e displays I2C). Aqui, só a parte elétrica; o que elas fazem sai dos pinos do Arduino, no
     tempo real. Devolve o que o arduino-sync.js precisa: { parts, light } */
  const PART_LOGIC = { lcd1602: /^(RS|RW|E|D[0-7])$/, servo: /^SIG$/, hcsr04: /^(TRIG|ECHO)$/, dht11: /^DATA$/, touch_pad: /^T$/, keypad4x4: /^[RC][1-4]$/, lcd_i2c: /^(SDA|SCL)$/, oled: /^(SDA|SCL)$/ };
  // LEDs de outras cores, a 20 mA: 2,05 V, 2,15 V e 3,1 V. O vermelho é o LED_GEN
  const LED_COLORS = { LED_AMARELO: "D(IS=1.2e-19 N=1.9 RS=5 CJO=5p)", LED_VERDE: "D(IS=1.3e-19 N=2 RS=5 CJO=5p)", LED_AZUL_BRANCO: "D(IS=3.3e-19 N=3 RS=5 CJO=5p)" };
  const LCD_OHMS = 100; // o resistor que vem na placa da luz de fundo
  // Os pinos que o programa comanda, e o nome da placa nos avisos
  const isIo = (sym, name) => (sym?.io || /^[DA]\d/).test(name), ofBoard = (board) => (board && root.SpiceSymbols?.getSymbol(board.c.kind)?.esp ? "ESP32" : "Arduino");
  const touchNames = (sym) => (/^\d+$/.test(sym.touch[0]) ? `GPIO ${sym.touch[0]} a ${sym.touch[sym.touch.length - 1]}` : sym.touch.map((p) => p.toUpperCase()).join(", "));
  // Sensor de toque: uma placa de metal num pino que sente o toque. Não é elétrico: quem o percebe é o próprio chip
  function touchPart({ c, S, on, at, boardPins, board, addErc }) {
    const sym = board && S.getSymbol(board.c.kind), pins = boardPins.get(at("T")) || [];
    if (!on("T")) addErc("warning", "TOUCH_PAD", `O ${c.id} está solto: ligue-o a um pino do ESP32 que sente o toque.`, c.id);
    else if (board && !sym.touch) addErc("warning", "TOUCH_BOARD", `O ${c.id} só funciona com um ESP32: o Arduino não sente o toque.`, c.id);
    else if (board && !pins.some((p) => sym.touch.includes(p))) addErc("warning", "TOUCH_PIN", `O ${c.id} precisa vir direto de um pino que sente o toque: ${touchNames(sym)}.`, c.id);
    return { id: c.id, kind: "touch_pad", pins: {}, vdd: null, vss: null, v0: null, lamp: null, set: S.partSet(c) };
  }
  function lcdPart({ c, at, on, node, addErc, neededModels, bodyLines }) {
    const part = { id: c.id, kind: "lcd1602", pins: {}, vdd: node("VDD"), vss: node("VSS"), v0: node("V0"), lamp: null };
    if (part.vdd && part.vss) bodyLines.push(`R${c.id}_VDD ${part.vdd} ${part.vss} 4.7k`);
    else addErc("warning", "LCD_POWER", `O ${c.id} está sem alimentação: ligue o VDD aos 5 V e o VSS ao GND.`, c.id);
    if (part.v0 && part.vdd) { if (part.v0 !== part.vdd && part.v0 !== "0") bodyLines.push(`R${c.id}_V0 ${part.vdd} ${part.v0} 11k`); }
    else if (part.vdd && part.vss) addErc("warning", "LCD_V0", `O V0 do ${c.id}, que faz o contraste, está solto: o texto não aparece. Ligue-o ao GND com um resistor de 1k.`, c.id);
    if (on("A") && on("K") && at("A") !== at("K")) {
      neededModels.add("LCD_LUZ");
      part.lamp = [at("A"), `${c.id}_LUZ`, LCD_OHMS];
      bodyLines.push(`R${c.id}_LUZ ${at("A")} ${c.id}_LUZ ${LCD_OHMS}`, `D${c.id}_LUZ ${c.id}_LUZ ${at("K")} LCD_LUZ`);
    }
    if (!on("RW")) addErc("warning", "LCD_RW", `O RW do ${c.id} está solto, e solto ele fica em leitura: ligue-o ao GND.`, c.id);
    return part;
  }
  function servoPart({ c, on, node, addErc, bodyLines }) {
    const part = { id: c.id, kind: "servo", pins: {}, vdd: node("VCC"), vss: node("GND"), v0: null, lamp: null };
    if (part.vdd && part.vss) bodyLines.push(`R${c.id}_VCC ${part.vdd} ${part.vss} 500`); // parado; a corrente do motor andando não é simulada
    else addErc("warning", "SERVO_POWER", `O ${c.id} está sem alimentação: ligue o VCC aos 5 V e o GND ao terra.`, c.id);
    if (!on("SIG")) addErc("warning", "SERVO_SIG", `O SIG do ${c.id} está solto: ligue-o ao pino da placa que comanda o servo.`, c.id);
    return part;
  }
  function sonarPart({ c, S, on, node, addErc, bodyLines }) {
    const part = { id: c.id, kind: "hcsr04", pins: {}, vdd: node("VCC"), vss: node("GND"), v0: null, lamp: null, set: S.partSet(c) };
    if (part.vdd && part.vss) bodyLines.push(`R${c.id}_VCC ${part.vdd} ${part.vss} 330`);
    else addErc("warning", "SONAR_POWER", `O ${c.id} está sem alimentação: ligue o VCC aos 5 V e o GND ao terra.`, c.id);
    for (const [pin, what] of [["TRIG", "ao pino da placa que dispara a medida"], ["ECHO", "ao pino da placa que mede o tempo"]]) if (!on(pin)) addErc("warning", `SONAR_${pin}`, `O ${pin} do ${c.id} está solto: ligue-o ${what}.`, c.id);
    return part;
  }
  function dhtPart({ c, S, on, node, addErc, bodyLines }) {
    const part = { id: c.id, kind: "dht11", pins: {}, vdd: node("VCC"), vss: node("GND"), v0: null, lamp: null, set: S.partSet(c) };
    if (part.vdd && part.vss) bodyLines.push(`R${c.id}_VCC ${part.vdd} ${part.vss} 5k`);
    else addErc("warning", "DHT_POWER", `O ${c.id} está sem alimentação: ligue o VCC aos 5 V e o GND ao terra.`, c.id);
    if (!on("DATA")) addErc("warning", "DHT_DATA", `O DATA do ${c.id} está solto: ligue-o a um pino da placa.`, c.id);
    return part;
  }
  // Displays I2C. O barramento é o da placa: SDA no A4 e SCL no A5 ou, no Mega, 20 e 21
  function i2cPart({ c, S, at, on, node, boardPins, board, addErc, bodyLines }) {
    const part = { id: c.id, kind: c.kind, pins: {}, vdd: node("VCC"), vss: node("GND"), v0: null, lamp: null, set: S.partSet(c) }, bus = board ? S.getSymbol(board.c.kind).i2c : [];
    if (part.vdd && part.vss) bodyLines.push(`R${c.id}_VCC ${part.vdd} ${part.vss} ${c.kind === "oled" ? 330 : 200}`);
    else addErc("warning", "I2C_POWER", `O ${c.id} está sem alimentação: ligue o VCC aos 5 V e o GND ao terra.`, c.id);
    if (board && !bus) { // no ESP32, quaisquer pinos de saída servem
      if (["SDA", "SCL"].some((pin) => !on(pin) || (boardPins.get(at(pin)) || []).filter((p) => !S.getSymbol(board.c.kind).inputOnly.includes(p)).length !== 1)) addErc("warning", "I2C_PINS", `O SDA e o SCL do ${c.id} precisam ir direto a dois pinos do ESP32 que também são saída, como o ${S.getSymbol(board.c.kind).wire}.`, c.id);
    } else if (board && [["SDA", bus[0]], ["SCL", bus[1]]].some(([pin, want]) => !on(pin) || !(boardPins.get(at(pin)) || []).includes(want))) addErc("warning", "I2C_PINS", `O SDA do ${c.id} vai ao ${bus[0].toUpperCase()} do Arduino, e o SCL, ao ${bus[1].toUpperCase()}.`, c.id);
    return part;
  }
  /* Teclado: 16 chaves entre linhas e colunas. Com todos os fios indo só ao Arduino, ele fica no emulador; senão, são resistores
     no circuito, e os nós dele passam a precisar do ngspice (others) */
  const KEY_OHMS = 100, OPEN_OHMS = "1G";
  function keypadPart({ c, S, nodes, on, live, alone, pinOf, others, addErc, bodyLines }) {
    const names = ["R1", "R2", "R3", "R4", "C1", "C2", "C3", "C4"], used = names.map(on), { down } = S.partSet(c);
    if (!used.slice(0, 4).some(Boolean) || !used.slice(4).some(Boolean)) addErc("warning", "KEYPAD_WIRES", `O ${c.id} precisa de ao menos uma linha (R1 a R4) e uma coluna (C1 a C4) ligadas.`, c.id);
    if (live && names.every((n, i) => !used[i] || alone(nodes[i]))) return { id: c.id, kind: "keypad4x4", pins: Object.fromEntries(names.map((n, i) => [n.toLowerCase(), used[i] ? { pin: pinOf(nodes[i]) } : {}])), vdd: null, vss: null, v0: null, lamp: null, set: S.partSet(c) };
    for (let k = 0; k < 16; k++) bodyLines.push(`R${c.id}_K${k} ${nodes[k >> 2]} ${nodes[4 + (k & 3)]} ${down.includes(k) ? KEY_OHMS : OPEN_OHMS}`);
    names.forEach((n, i) => { if (used[i]) others.set(nodes[i], [...(others.get(nodes[i]) || []), c]); });
    return null;
  }
  function readParts(found, { comps, compPins, getNetName, usedNet, live, board, addErc, neededModels, bodyLines, S }) {
    const parts = [], light = {}, others = new Map(), boardPins = new Map();
    if (!found.length) return { parts, light };
    // Nós com algo além do Arduino e da lógica das peças: esses precisam do circuito
    for (const c of comps) for (const p of compPins.get(c.id) || []) if (c.kind !== "net_label" && c.kind !== "sim_control" && !PART_LOGIC[c.kind]?.test(p.name) && !(c === board?.c && isIo(S.getSymbol(c.kind), p.name))) { const n = getNetName(p.x, p.y); others.set(n, [...(others.get(n) || []), c]); }
    board?.pins.forEach((p, i) => { if (isIo(S.getSymbol(board.c.kind), p.name)) boardPins.set(board.nodes[i], [...(boardPins.get(board.nodes[i]) || []), p.name.toLowerCase()]); });
    const pads = found.filter((f) => f.c.kind === "keypad4x4"), pinOf = (n) => boardPins.get(n)[0];
    for (const { c, pins, nodes } of pads) {
      const alone = (n) => n !== "0" && boardPins.get(n)?.length === 1 && !others.has(n) && !pads.some((o) => o.c !== c && o.nodes.includes(n)), at = (name) => nodes[pins.findIndex((p) => p.name === name)];
      const part = keypadPart({ c, S, nodes, on: (name) => at(name) === "0" || usedNet(at(name)), live, alone, pinOf, others, addErc, bodyLines });
      if (part) parts.push(part);
    }
    for (const part of parts) for (const { pin } of Object.values(part.pins)) if (pin) light[pin] = board.nodes[board.pins.findIndex((p) => p.name.toLowerCase() === pin)];
    for (const { c, pins, nodes } of found) {
      if (c.kind === "keypad4x4") continue;
      const at = (name) => nodes[pins.findIndex((p) => p.name === name)], on = (name) => at(name) === "0" || usedNet(at(name)), node = (name) => (on(name) ? at(name) : null);
      const part = { servo: servoPart, lcd1602: lcdPart, hcsr04: sonarPart, dht11: dhtPart, touch_pad: touchPart, lcd_i2c: i2cPart, oled: i2cPart }[c.kind]({ c, S, at, on, node, boardPins, board, addErc, neededModels, bodyLines });
      if (!board) addErc("warning", "PART_ARDUINO", `O ${c.id} só funciona com um Arduino ou um ESP32 no circuito.`, c.id);
      pins.forEach((p, i) => {
        if (!PART_LOGIC[c.kind].test(p.name)) return;
        const n = nodes[i], k = p.name.toLowerCase(), from = boardPins.get(n) || [], down = p.name === "E" || p.name === "SIG" || p.name === "TRIG" || !part.vdd;
        if (!on(p.name)) { part.pins[k] = {}; return; }
        // Um resistor de pull-up no DATA do DHT11 ou nos fios do I2C não muda nada no sinal
        const pullUp = (r) => ["DATA", "SDA", "SCL"].includes(p.name) && r.kind === "resistor" && compPins.get(r.id).some((q) => getNetName(q.x, q.y) === part.vdd), alone = live && n !== "0" && from.length === 1 && (others.get(n) || []).every(pullUp);
        part.pins[k] = n !== "0" && from.length === 1 ? { pin: from[0] } : { node: n };
        if (p.name === "TRIG" && !from.length) addErc("warning", "SONAR_TRIG", `O TRIG do ${c.id} precisa vir direto de um pino do ${ofBoard(board)}.`, c.id);
        if (p.name === "DATA" && from.length !== 1) addErc("warning", "DHT_DATA", `O DATA do ${c.id} precisa vir direto de um pino do ${ofBoard(board)}, e de um só.`, c.id);
        // O ECHO e o DATA saem do sensor: com outra peça no fio, ele e o Arduino se encontram no circuito
        if ((p.name === "ECHO" || p.name === "DATA") && n !== "0" && !alone) { part.pins[k] = { node: n, ...(p.name === "DATA" && from.length === 1 ? { from: from[0] } : {}) }; return; }
        if (alone) light[from[0]] = n;
        else if (p.name === "T") return; // a placa de metal não muda o circuito
        else if (n !== "0" && n !== part.vdd) bodyLines.push(down ? `R${c.id}_${p.name} ${n} 0 1e7` : `R${c.id}_${p.name} ${part.vdd} ${n} 100k`); // o pull-up de dentro do LCD
      });
      parts.push(part);
    }
    return { parts, light };
  }

  /* A parte elétrica de um ESP32 ligado pelo USB: 3,3 V do regulador e, no pino sym.usb, os 5 V do USB depois do diodo da placa. O sym.reset faz o papel do
     RESET. Devolve o que o arduino-sync.js precisa, como o Arduino */
  function espBoard({ c, pins, nodes, S, used, live, extras, addErc, neededModels, bodyLines }) {
    const sym = S.getSymbol(c.kind), at = (name) => nodes[pins.findIndex((p) => p.name === name)], map = {}, v33 = at("3V3"), { usb, reset, straps, serial } = sym;
    if (used(v33)) bodyLines.push(`V${c.id}_3V3 ${c.id}_3V3 0 3.3`, `R${c.id}_3V3 ${c.id}_3V3 ${v33} 0.3`);
    if (used(at(usb))) { neededModels.add("USB_DIODO"); bodyLines.push(`V${c.id}_USB ${c.id}_USB 0 5`, `D${c.id}_USB ${c.id}_USB ${at(usb)} USB_DIODO`, `R${c.id}_VIN ${at(usb)} 0 10k`); }
    if (used(at(reset))) bodyLines.push(`V${c.id}_EN ${c.id}_EN 0 3.3`, `R${c.id}_EN ${c.id}_EN ${at(reset)} 10k`);
    if (at(reset) === "0") addErc("warning", "ESP32_EN", `O ${reset} está ligado direto ao terra: o programa nunca roda.`, c.id);
    for (const [name, high, text] of straps)
      if (high ? used(v33) && at(name) === v33 : at(name) === "0") addErc("warning", "ESP32_STRAP", text, c.id);
    for (const [name, what] of [[serial[0], "a saída"], [serial[1], "a entrada"]]) if (used(at(name)) || at(name) === "0") addErc("warning", "ESP32_SERIAL", `O ${name} é ${what} do Monitor Serial: outra peça nele atrapalha as mensagens e a gravação.`, c.id);
    const grounded = pins.filter((p, i) => isIo(sym, p.name) && !sym.inputOnly.includes(p.name.toLowerCase()) && nodes[i] === "0" && !straps.some(([name, high]) => !high && name === p.name)).map((p) => p.name);
    if (grounded.length) addErc("warning", "ESP32_GND", `${grounded.map((n) => (/^\d/.test(n) ? `GPIO ${n}` : n)).join(", ")} direto no terra: em alto, o pino queimaria.`, c.id);
    pins.forEach((p, i) => {
      const name = p.name.toLowerCase();
      if (!isIo(sym, p.name) || nodes[i] === "0" || extras.light[name]) return;
      if (used(nodes[i]) || name === sym.led) map[name] = nodes[i];
      if (!live && used(nodes[i])) bodyLines.push(`R${c.id}_${p.name} ${nodes[i]} 0 1e8`);
    });
    if (!live) addErc("warning", "ARDUINO_LIVE", "O ESP32 só roda na análise Tempo real: nas outras, os pinos ficam soltos.", c.id);
    return { id: c.id, board: sym.board, pins: map, reset: used(at(reset)) ? at(reset) : null, aref: null, stuck: at(reset) === "0", ...(extras.parts.length ? extras : {}) };
  }

  // Quantos segundos de circuito passam em um segundo de relógio, na simulação em tempo real
  const liveSpeedOf = (c) => {
    const v = Number(c?.liveSpeed);
    return v > 0 && Number.isFinite(v) ? v : 1;
  };

  /* Passo máximo do tempo real, derivado do conteúdo do circuito. O teto não é o passo: o ngspice encurta
     sozinho perto de borda e de transiente rápido (erro local), e os cantos das fontes e os "stop when" das
     entradas do Arduino continuam guardando cada cruzamento. O teto só decide quantos pontos um trecho calmo
     grava — teto baixo demais grava mil pontos por segundo simulado à toa num circuito lento.
     Base: 5 ms com placa, 10 ms sem. Fonte ou relógio rápido derruba o teto para 50 passos por ciclo.
     Circuito só de R, C e L com a menor constante de tempo conhecida e lenta sobe até 25 ms (um décimo dela).
     Passo fixado pela pessoa no controle (liveStep) vale como está, sem adaptação por cima. */
  function liveStep(c, lines, arduino) {
    const U = getUtils(), own = U?.parseSpiceNumber(String(c?.liveStep || ""));
    if (own > 0) return own;
    const pace = Math.min(1, liveSpeedOf(c)); // reprodução lenta pede curva mais fina no mesmo trecho de relógio
    let step = (arduino ? 5e-3 : 1e-2) * pace;
    const ohms = new Map(), reactive = [];
    let plain = true; // só R, C, L e fontes: sem peça que possa oscilar ou chavear por conta própria
    for (const line of lines) {
      const m = /\b(SIN|PULSE)\s*\(([^()]*)\)/i.exec(line), v = m && U?.parseSpiceNumber(m[2].trim().split(/[\s,]+/)[m[1].toUpperCase() === "SIN" ? 2 : 6] || "");
      if (v > 0) step = Math.min(step, (m[1].toUpperCase() === "SIN" ? 1 / v : v) / 50);
      const f = /\bFREQ\s*=\s*(\S+)/i.exec(line), hz = f && U?.parseSpiceNumber(f[1]);
      if (hz > 0) step = Math.min(step, 1 / hz / 50); // relógio de bloco digital
      const w = line.trim().split(/\s+/), kind = (w[0] || "")[0]?.toLowerCase(), value = U?.parseSpiceNumber(w[3] || "");
      if (kind === "r" && value > 0) for (const node of [w[1], w[2]]) {
        const at = ohms.get(node) || [Infinity, 0];
        ohms.set(node, [Math.min(at[0], value), Math.max(at[1], value)]);
      } else if ((kind === "c" || kind === "l") && value > 0) reactive.push([kind, w[1], w[2], value]);
      else if (!"vi".includes(kind || "")) plain = false;
    }
    if (plain && reactive.length) {
      let tau = Infinity;
      for (const [kind, a, b, value] of reactive) {
        const near = [ohms.get(a), ohms.get(b)].filter(Boolean);
        if (!near.length) { tau = 0; break; } // sem resistor vizinho, a constante não é conhecida: não sobe
        // Capacitor descarrega pelo menor resistor vizinho; indutor, pelo maior: a menor constante manda
        tau = Math.min(tau, kind === "c" ? value * Math.min(...near.map((r) => r[0])) : value / Math.max(...near.map((r) => r[1])));
      }
      if (tau > 0) step = Math.max(step, Math.min(2.5e-2, tau / 10) * pace);
    }
    return Math.max(1e-10, Number(step.toPrecision(4)));
  }

  /* A memória dos blocos digitais (js/modulos/spice/modelos/spice-digital-models.js) é um capacitor de 0,5 pF segurado por 1 GΩ: ela
     só guarda o bit com passos menores que 0,5 ms. Em passos maiores (clocks lentos), o capacitor cresce junto */
  function steadyMemories(lines, step) {
    if (!(step > 1e-4)) return lines;
    const c = `${Number((step * 5e3).toPrecision(3))}p`; // 5 passos de retenção
    return lines.map((l) => l.replace(/^(C(\S+) \2 0 )0\.5p$/gm, `$1${c}`));
  }

  // O maior passo que o ngspice pode dar no .tran
  function tranStep(directives) {
    const U = getUtils(), m = directives.map((d) => /^\s*\.tran\s+(.+)$/i.exec(d)).find(Boolean);
    if (!m || !U) return 0;
    const [step, stop, start = 0, max] = m[1].split(/\s+/).filter((x) => !/^uic$/i.test(x)).map((x) => U.parseSpiceNumber(x));
    return max > 0 ? max : Math.min(step, (stop - (start || 0)) / 50) || 0;
  }

  function buildSimControlDirectives(c, lines, arduino) {
    const out = [];
    const type = String(c?.analysisType || "tran").toLowerCase();
    if (type === "tran") {
      const parts = [".tran", c.tstep || "10u", c.tstop || "5m"];
      if (c.tstart) parts.push(c.tstart);
      if (c.tmax) {
        if (!c.tstart) parts.push("0");
        parts.push(c.tmax);
      }
      if (c.uic) parts.push("uic");
      out.push(parts.join(" "));
    } else if (type === "live") {
      const step = liveStep(c, lines, arduino);
      out.push(`.tran ${step} ${Number((step * 1000).toPrecision(4))}${c.liveUic === false ? "" : " uic"}`);
    } else if (type === "ac") {
      out.push(`.ac ${c.acSweep || "dec"} ${c.acPoints || "40"} ${c.fstart || "1"} ${c.fstop || "100k"}`);
    } else if (type === "dc") {
      out.push(`.dc ${c.dcSource || "V1"} ${c.dcStart ?? "0"} ${c.dcStop ?? "5"} ${c.dcStep || "0.1"}`);
    } else if (type === "op") {
      out.push(".op");
    }

    const conv = String(c?.convergence || "standard");
    if (conv === "custom" && c.customOptions && String(c.customOptions).trim()) {
      const rawOpt = String(c.customOptions).trim();
      out.push(rawOpt.startsWith(".") ? rawOpt : `.options ${rawOpt}`);
    } else if (SIM_CONVERGENCE_MAP[conv]) {
      out.push(SIM_CONVERGENCE_MAP[conv]);
    }

    if (c.extraDirectives && String(c.extraDirectives).trim()) {
      for (const line of String(c.extraDirectives).split(/\r?\n/)) {
        const t = line.trim();
        if (t) out.push(t);
      }
    }
    return out;
  }

  function generate(schematicData, options = {}) {
    const S = getSymbols();
    const U = getUtils();
    const comps = Array.isArray(schematicData?.components) ? schematicData.components : [];
    const wires = Array.isArray(schematicData?.wires) ? schematicData.wires : [];
    const directives = Array.isArray(options.directives) ? options.directives : [".op"];
    const title = options.title || "PaperDash SPICE Schematic";

    const uf = new UnionFind();
    const erc = [];
    const addErc = (severity, code, message, refDes) => erc.push({ severity, code, message, refDes: refDes || null });

    // 1) Registrar todos os segmentos de fio e todos os pontos de pino
    const segments = [];
    for (const w of wires) {
      const pts = w.points || [];
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
        const k0 = key(x0, y0), k1 = key(x1, y1);
        uf.add(k0); uf.add(k1);
        uf.union(k0, k1);
        segments.push([x0, y0, x1, y1]);
      }
    }

    const compPins = new Map();
    const seenIds = new Set();
    const groundKeys = [];
    const labelGroups = new Map();

    for (const c of comps) {
      if (c.kind !== "ground" && c.kind !== "net_label") {
        if (seenIds.has(c.id)) addErc("error", "DUP_REF", `Referência duplicada: ${c.id}.`, c.id);
        seenIds.add(c.id);
      }
      const pins = S ? S.getPinsWorld(c) : [];
      compPins.set(c.id, pins);
      for (const p of pins) {
        const pk = key(p.x, p.y);
        uf.add(pk);
        if (c.kind === "ground" || (S.isBoard(c) && p.name === "GND")) groundKeys.push(pk);
        // Pinos repetidos da placa, como os dois RESET do Nano, são um só por dentro
        const twin = S.isBoard(c) && pins.find((q) => q.name === p.name);
        if (twin && twin !== p) { uf.add(key(twin.x, twin.y)); uf.union(key(twin.x, twin.y), pk); }
        if (c.kind === "net_label") {
          const nm = String(c.name || "NET").trim().toLowerCase();
          if (!labelGroups.has(nm)) labelGroups.set(nm, []);
          labelGroups.get(nm).push({ key: pk, display: String(c.name || "NET").trim() });
        }
      }
    }

    // 2) Conectar qualquer pino/junção que esteja sobre um segmento de fio (junção T)
    const allPts = [...uf.parent.keys()].map(k => {
      const [x, y] = k.split(",").map(Number);
      return { k, x, y };
    });
    for (const [x0, y0, x1, y1] of segments) {
      const segKey = key(x0, y0);
      for (const pt of allPts) {
        if (pointOnSegment(pt.x, pt.y, x0, y0, x1, y1)) {
          uf.union(segKey, pt.k);
        }
      }
    }

    // 3) Unir todos os grounds e todos os net_labels com mesmo nome
    for (let i = 1; i < groundKeys.length; i++) uf.union(groundKeys[0], groundKeys[i]);
    const rootToLabel = new Map();
    for (const list of labelGroups.values()) {
      for (let i = 1; i < list.length; i++) uf.union(list[0].key, list[i].key);
      rootToLabel.set(uf.find(list[0].key), list[0].display);
    }

    const rootToLabelNames = new Set([...rootToLabel.values()]);

    const groundRoot = groundKeys.length ? uf.find(groundKeys[0]) : null;
    if (!groundRoot) {
      addErc("error", "NO_GROUND", "Circuito sem referência de terra (símbolo Terra / nó 0).");
    }

    // 4) Atribuir nomes limpos aos nós. netHints ("R1:0" → nome) mantém os nomes de antes em um circuito que está rodando
    const rootToNet = new Map(), hinted = new Set();
    for (const [pin, name] of Object.entries(options.netHints || {})) {
      const at = pin.lastIndexOf(":"), p = compPins.get(pin.slice(0, at))?.[Number(pin.slice(at + 1))], r = p && uf.find(key(p.x, p.y));
      if (!r || r === groundRoot || name === "0" || rootToLabel.has(r) || rootToNet.has(r) || hinted.has(name) || labelGroups.has(name.toLowerCase())) continue;
      rootToNet.set(r, name);
      hinted.add(name);
    }
    let netCounter = 1;
    const getNetName = (x, y) => {
      const r = uf.find(key(x, y));
      if (groundRoot && r === groundRoot) return "0";
      if (!rootToNet.has(r)) {
        if (rootToLabel.has(r)) rootToNet.set(r, rootToLabel.get(r));
        else {
          let name;
          do name = `N${String(netCounter++).padStart(3, "0")}`; while (hinted.has(name));
          rootToNet.set(r, name);
        }
      }
      return rootToNet.get(r);
    };

    // 5) Gerar linhas de componentes + contagem de grau por nó (para ERC)
    const netDegree = new Map();
    const found = []; // peças simuladas junto do Arduino
    const spareOutputs = new Set(); // saídas digitais: ficar sem ligação é normal
    const bumpDeg = (n) => netDegree.set(n, (netDegree.get(n) || 0) + 1);
    const bodyLines = [];
    const neededModels = new Set();
    const customSubckts = new Map();
    const customModels = new Map();
    const explorer = getModelsExplorer();
    const tryInjectExplorerModel = (modelName) => {
      if (!explorer || typeof explorer.findModelCodeByName !== "function" || !modelName) return false;
      const found = explorer.findModelCodeByName(modelName);
      if (!found || !found.code || !String(found.code).trim()) return false;
      const key = String(found.name || modelName).toLowerCase();
      if (found.spiceKind === "subckt") {
        if (!customSubckts.has(key)) customSubckts.set(key, String(found.code).trim());
      } else {
        if (!customModels.has(key)) customModels.set(key, String(found.code).trim());
      }
      return true;
    };
    const simControls = [], boards = [];
    let needsOpampSubckt = false;

    for (const c of comps) {
      if (c.kind === "ground" || c.kind === "net_label") continue;
      if (c.kind === "sim_control") {
        if (simControls.length) addErc("warning", "MANY_SIM", `Há mais de um controle de simulação: só vale o ${simControls[0].id}. Apague o ${c.id}.`, c.id);
        else simControls.push(c); // depois dos componentes: o passo do tempo real depende das fontes
        continue;
      }
      const pins = compPins.get(c.id) || [];
      const nodes = pins.map(p => getNetName(p.x, p.y));
      const board = S?.isBoard(c);
      nodes.forEach((n, i) => { if (!board || pins.findIndex((p) => p.name === pins[i].name) === i) bumpDeg(n); });
      if (board) {
        nodes.forEach((n) => spareOutputs.add(n));
        if (boards.length) addErc("error", "MANY_ARDUINO", `Só uma placa com programa por esquemático: apague a ${c.id}.`, c.id);
        else boards.push({ c, pins, nodes });
        continue;
      }
      if (PART_LOGIC[c.kind]) { nodes.forEach((n) => spareOutputs.add(n)); found.push({ c, pins, nodes }); continue; } // D0 a D3 do LCD costumam ficar soltos
      const digital = S?.getSymbol(c.kind);
      if (digital?.group) nodes.forEach((n, i) => { if (digital.pins[i]?.role === "output") spareOutputs.add(n); });

      if (U && c.value) {
        const amb = U.detectAmbiguousUnit(c.value, c.kind === "resistor" ? "resistor" : "generic");
        if (amb) addErc("warning", amb.code, `${c.id}: ${amb.message}`, c.id);
      }

      switch (c.kind) {
        case "resistor":
        case "capacitor":
        case "inductor":
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${c.value || "1k"}${c.ic ? ` IC=${c.ic}` : ""}`);
          break;
        case "sw_man":
          bodyLines.push(`R${c.id} ${nodes[0]} ${nodes[1]} ${c.closed ? "10m" : "1G"}`);
          break;
        case "vsource":
        case "isource":
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${c.value || "DC 5"}`);
          break;
        case "diode":
        case "led":
        case "zener": {
          const m = c.model || (c.kind === "zener" ? "DZ_5V1" : c.kind === "led" ? "LED_GEN" : "D_IDEAL");
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${m}`);
          if (!tryInjectExplorerModel(m) && (m === "D_IDEAL" || m === "DZ_5V1" || m === "LED_GEN" || LED_COLORS[m])) neededModels.add(m);
          break;
        }
        case "bjt_npn":
        case "bjt_pnp": {
          const m = c.model || (c.kind === "bjt_npn" ? "NPN_GEN" : "PNP_GEN");
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${nodes[2]} ${m}`);
          if (!tryInjectExplorerModel(m) && (m === "NPN_GEN" || m === "PNP_GEN")) neededModels.add(m);
          break;
        }
        case "mos_n":
        case "mos_p": {
          const m = c.model || (c.kind === "mos_n" ? "NMOS_GEN" : "PMOS_GEN");
          // Bulk (pino 4) amarrado ao Source (pino 3)
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${nodes[2]} ${nodes[2]} ${m} W=${c.W || "100u"} L=${c.L || "1u"}`);
          if (!tryInjectExplorerModel(m) && (m === "NMOS_GEN" || m === "PMOS_GEN")) neededModels.add(m);
          break;
        }
        case "sw_v": {
          const m = c.model || "SWMOD";
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${nodes[2]} ${nodes[3]} ${m}`);
          if (!tryInjectExplorerModel(m)) neededModels.add("SWMOD");
          break;
        }
        case "e_src":
        case "g_src":
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${nodes[2]} ${nodes[3]} ${c.gain || "10"}`);
          break;
        case "opamp_ideal": {
          const sub = c.subckt || "PD_OPAMP_IDEAL";
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${nodes[2]} ${sub}`);
          if (!tryInjectExplorerModel(sub) && sub === "PD_OPAMP_IDEAL") needsOpampSubckt = true;
          break;
        }
        case "transformer": {
          const l1 = `L${c.id}_1`, l2 = `L${c.id}_2`;
          bodyLines.push(`${l1} ${nodes[0]} ${nodes[1]} ${c.L1 || "10m"}`);
          bodyLines.push(`${l2} ${nodes[2]} ${nodes[3]} ${c.L2 || "10m"}`);
          bodyLines.push(`${c.id} ${l1} ${l2} ${c.k || "0.99"}`);
          break;
        }
        default: {
          const sym = S ? S.getSymbol(c.kind) : null;
          if (sym && sym.spiceKind === "model" && sym.modelName) {
            const pfx = String(sym.prefix || "D").toUpperCase();
            const ref = c.id.toUpperCase().startsWith(pfx) ? c.id : `${pfx}${c.id}`;
            const mName = c.model || sym.modelName;
            const vdmos = /^\s*\.model\s+\S+\s+vdmos\b/im.test(explorer?.findModelCodeByName?.(mName)?.code || sym.modelDef || ""); // MOSFET de potência: sem o pino do substrato
            const nodeList = (pfx === "M" && nodes.length === 3 && !vdmos) ? [...nodes, nodes[2]] : nodes;
            bodyLines.push(`${ref} ${nodeList.join(" ")} ${mName}`);
            if (!tryInjectExplorerModel(mName) && sym.modelDef) {
              const key = mName.toLowerCase();
              if (!customModels.has(key)) customModels.set(key, sym.modelDef);
            }
          } else if (sym && (sym.subcktName || sym.modelName)) {
            // O valor pode trazer parâmetros depois do nome: "NAND2 VDD=3.3 TPD=5n"
            const [subName, ...paramWords] = String(c.subckt || sym.subcktName || sym.modelName).trim().replace(/\s*=\s*/g, "=").split(/\s+/);
            const ref = /^x/i.test(c.id) ? c.id : `X${c.id}`;
            const symPorts = Array.isArray(sym.ports) ? sym.ports : (Array.isArray(sym.pins) ? sym.pins : []);
            const codeEntry = explorer?.findModelCodeByName?.(subName) || null;
            const codePinCount = Array.isArray(codeEntry?.extractedPins) ? codeEntry.extractedPins.length : 0;
            let orderedNodes = nodes;
            let paramExtras = paramWords.length ? ` ${paramWords.join(" ")}` : "";
            if (codePinCount > 0 && symPorts.length > codePinCount && symPorts.some(p => p.role === "config")) {
              const elecNodes = [];
              const params = [];
              symPorts.forEach((p, idx) => {
                if (p.role === "config") {
                  if (p.defaultValue !== undefined && p.defaultValue !== "") params.push(`${p.name}=${p.defaultValue}`);
                } else if (nodes[idx] !== undefined) {
                  elecNodes.push(nodes[idx]);
                }
              });
              orderedNodes = elecNodes;
              if (params.length) paramExtras = ` ${params.join(" ")}${paramExtras}`;
            }
            bodyLines.push(`${ref} ${orderedNodes.join(" ")} ${subName}${paramExtras}`);
            if (!tryInjectExplorerModel(subName) && sym.subcktDef && !customSubckts.has(subName.toLowerCase())) {
              customSubckts.set(subName.toLowerCase(), sym.subcktDef);
            }
          } else {
            addErc("warning", "UNKNOWN_KIND", `Componente "${c.kind}" ignorado na extração.`, c.id);
          }
          break;
        }
      }
    }

    // Arduino: aqui, só a alimentação. Os pinos do programa entram no tempo real (js/modulos/spice/arduino/arduino-sync.js)
    let arduino = null;
    const usedNet = (n) => n !== "0" && (netDegree.get(n) > 1 || rootToLabelNames.has(n));
    const extras = readParts(found, { comps, compPins, getNetName, usedNet, live: simControls[0]?.analysisType === "live", board: boards[0], addErc, neededModels, bodyLines, S });
    for (const { c, pins, nodes } of boards) {
      if (S.getSymbol(c.kind).esp) { arduino = espBoard({ c, pins, nodes, S, used: usedNet, live: simControls[0]?.analysisType === "live", extras, addErc, neededModels, bodyLines }); continue; }
      const sym = S.getSymbol(c.kind), used = usedNet, at = (name) => nodes[pins.findIndex((p) => p.name === name)];
      for (const [name, volts, ohms] of [["5V", 5, 0.1], ["3V3", 3.3, 0.5]]) if (used(at(name))) bodyLines.push(`V${c.id}_${name} ${c.id}_${name} 0 ${volts}`, `R${c.id}_${name} ${c.id}_${name} ${at(name)} ${ohms}`);
      if (used(at("VIN"))) bodyLines.push(`R${c.id}_VIN ${at("VIN")} 0 10k`);
      if (used(at("AREF"))) bodyLines.push(`R${c.id}_AREF ${at("AREF")} 0 32k`);
      if (used(at("RESET"))) bodyLines.push(`V${c.id}_RESET ${c.id}_RESET 0 5`, `R${c.id}_RESET ${c.id}_RESET ${at("RESET")} 10k`); // pull-up da placa
      if (at("RESET") === "0") addErc("warning", "ARDUINO_RESET", "O RESET está ligado direto ao terra: o programa nunca roda.", c.id);
      if (nodes.some((n, i) => /^[DA]\d/.test(pins[i].name) && !(sym.analogOnly || []).includes(pins[i].name) && n === "0")) addErc("warning", "ARDUINO_GND", "Há um pino do Arduino ligado direto ao terra: em alto, ele queimaria.", c.id);
      const live = simControls[0]?.analysisType === "live", map = {};
      pins.forEach((p, i) => {
        if (!/^[DA]\d/.test(p.name) || nodes[i] === "0") return;
        if (extras.light[p.name.toLowerCase()]) return;
        if (used(nodes[i]) || p.name === "D13") map[p.name.toLowerCase()] = nodes[i]; // o 13 tem um LED na placa
        if (!live && used(nodes[i])) bodyLines.push(`R${c.id}_${p.name} ${nodes[i]} 0 1e8`);
      });
      if (!live) addErc("warning", "ARDUINO_LIVE", "O Arduino só roda na análise Tempo real: nas outras, os pinos ficam soltos.", c.id);
      arduino = { id: c.id, board: sym.board, pins: map, reset: used(at("RESET")) ? at("RESET") : null, aref: used(at("AREF")) ? at("AREF") : null, stuck: at("RESET") === "0", ...(extras.parts.length ? extras : {}) };
    }

    for (const [net, deg] of netDegree.entries()) {
      if (net !== "0" && deg < 2 && !spareOutputs.has(net)) {
        addErc("warning", "FLOATING_NET", `Nó "${net}" está conectado a apenas ${deg} pino(s) (possível fio solto).`);
      }
    }

    const modelLines = [];
    if (neededModels.has("D_IDEAL")) modelLines.push(".model D_IDEAL D(IS=1e-14 N=1.0 RS=0.05 CJO=5p)");
    if (neededModels.has("LED_GEN")) modelLines.push(".model LED_GEN D(IS=1e-19 N=1.8 RS=5 CJO=5p)");
    for (const [name, line] of Object.entries(LED_COLORS)) if (neededModels.has(name)) modelLines.push(`.model ${name} ${line}`);
    if (neededModels.has("USB_DIODO")) modelLines.push(".model USB_DIODO D(IS=1e-6 N=1.05 RS=0.1)"); // Schottky: uns 0,3 V
    if (neededModels.has("LCD_LUZ")) modelLines.push(".model LCD_LUZ D(IS=1e-20 N=2.75 RS=5 CJO=5p)");
    if (neededModels.has("DZ_5V1")) modelLines.push(".model DZ_5V1 D(IS=1e-14 N=1.0 BV=5.1 IBV=1m)");
    if (neededModels.has("NPN_GEN")) modelLines.push(".model NPN_GEN NPN(BF=100 IS=1e-14)");
    if (neededModels.has("PNP_GEN")) modelLines.push(".model PNP_GEN PNP(BF=100 IS=1e-14)");
    if (neededModels.has("NMOS_GEN")) modelLines.push(".model NMOS_GEN NMOS(VTO=1.5 KP=0.05)");
    if (neededModels.has("PMOS_GEN")) modelLines.push(".model PMOS_GEN PMOS(VTO=-1.5 KP=0.05)");
    if (neededModels.has("SWMOD")) modelLines.push(".model SWMOD SW(Vt=2.5 Vh=0.1 Ron=0.05 Roff=1e6)");
    if (needsOpampSubckt) {
      modelLines.push(
        ".subckt PD_OPAMP_IDEAL inp inm out",
        "E1 out 0 VALUE = { max(-15, min(15, 1e5 * (V(inp) - V(inm)))) }",
        "Rout out 0 1e6",
        ".ends PD_OPAMP_IDEAL"
      );
    }

    const customSubcktLines = [];
    for (const def of customModels.values()) {
      customSubcktLines.push(def);
    }
    for (const def of customSubckts.values()) {
      customSubcktLines.push(def);
    }

    const simControlDirectives = simControls.flatMap((c) => buildSimControlDirectives(c, bodyLines, arduino));
    const finalDirectives = simControlDirectives.length ? simControlDirectives : directives;
    const lines = [`* ${title}`, ...modelLines, ...steadyMemories(customSubcktLines, tranStep(finalDirectives)), ...bodyLines, ...finalDirectives, ".end"];
    const netMap = {};
    for (const [k, r] of uf.parent.entries()) {
      netMap[k] = (groundRoot && r === groundRoot) ? "0" : (rootToNet.get(r) || rootToLabel.get(r) || r);
    }

    const pinNets = {};
    for (const [id, pins] of compPins) pins.forEach((p, i) => { pinNets[`${id}:${i}`] = netMap[key(p.x, p.y)]; });

    return {
      netlist: lines.join("\n"),
      netMap,
      pinNets,
      arduino,
      erc,
      errors: erc.filter(e => e.severity === "error"),
      warnings: erc.filter(e => e.severity === "warning")
    };
  }

  // Só os nós com rótulo podem ser pinos (available, da esquerda para a direita); o terra é sempre o mesmo dentro e fora
  function extractSubcircuit(data, { name, exposedNets } = {}) {
    const S = getSymbols(), safeName = String(name || "SUBCKT").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9_]/g, "_").replace(/^_+/, "") || "SUBCKT";
    const components = (Array.isArray(data?.components) ? data.components : []).filter((c) => c.kind !== "sim_control"); // a análise é de quem usa o bloco
    const labels = components.filter((c) => c.kind === "net_label"), parts = components.filter((c) => c.kind !== "net_label" && c.kind !== "ground");
    const gen = generate({ components, wires: Array.isArray(data?.wires) ? data.wires : [] }, { title: safeName, directives: [] });

    const partIds = new Set(parts.map((c) => c.id)), used = new Set(Object.entries(gen.pinNets).filter(([pin]) => partIds.has(pin.slice(0, pin.lastIndexOf(":")))).map(([, net]) => net));
    const available = [...new Set([...labels].sort((a, b) => a.x - b.x || a.y - b.y).map((c) => gen.pinNets[`${c.id}:0`]))].filter((n) => used.has(n) && !/^(0|gnd)$/i.test(n));
    const wanted = Array.isArray(exposedNets) ? exposedNets.map((n) => String(n).trim()).filter(Boolean) : available;
    const find = (n) => available.find((a) => a.toLowerCase() === n.toLowerCase());
    const pins = [...new Set(wanted.map(find).filter(Boolean))];

    const errors = gen.errors.filter((e) => e.code !== "NO_GROUND").map((e) => e.message);
    const unfit = parts.filter((c) => S?.isBoard(c) || PART_LOGIC[c.kind]).map((c) => c.id), unknown = gen.erc.filter((e) => e.code === "UNKNOWN_KIND").map((e) => e.refDes);
    const usesItself = parts.filter((c) => String(c.subckt || S?.getSymbol(c.kind)?.subcktName || "").trim().split(/\s+/)[0].toLowerCase() === safeName.toLowerCase()).map((c) => c.id);
    const missing = wanted.filter((n) => !find(n)), odd = pins.filter((n) => /[\s=(),;]/.test(n));
    if (!parts.length) errors.push("O esquema não tem componentes.");
    else if (!available.length) errors.push("Ponha um Rótulo de Nó em cada fio que vai virar pino.");
    else if (!pins.length) errors.push("Escolha pelo menos um pino.");
    if (missing.length) errors.push(`Nenhum componente está ligado ao rótulo ${missing.join(", ")}.`);
    if (odd.length) errors.push(`Tire espaços e sinais do rótulo ${odd.join(", ")}.`);
    if (unfit.length) errors.push(`As placas com programa e as peças que elas controlam não funcionam dentro de um subcircuito: ${unfit.join(", ")}.`);
    if (unknown.length) errors.push(`Não sei escrever estes componentes: ${unknown.join(", ")}.`);
    if (usesItself.length) errors.push(`O esquema já usa ${safeName} (${usesItself.join(", ")}): um subcircuito não pode conter a si mesmo.`);

    const lines = gen.netlist.split(/\r?\n/).filter((line) => line.trim() && !line.trim().startsWith("*") && line.trim().toLowerCase() !== ".end");
    return {
      ok: !errors.length, subcktName: safeName, pins, available, errors,
      sources: parts.filter((c) => c.kind === "vsource" || c.kind === "isource").map((c) => c.id),
      subcktDef: [`.subckt ${safeName} ${pins.join(" ")}`, ...lines, `.ends ${safeName}`].join("\n")
    };
  }

  const api = { UnionFind, generate, extractSubcircuit, buildSimControlDirectives };
  root.SpiceNetlistGen = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
