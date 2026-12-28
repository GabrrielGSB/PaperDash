/* =========================================================================
   SPICE Studio — spice-digital-templates.js
   Circuitos digitais prontos (pasta Digital dos Arquivos), feitos com os modelos de
   spice-digital-models.js. Entram em SpiceTemplates, e de lá o spice-examples-explorer.js
   os coloca nos Arquivos uma única vez.
========================================================================= */
(function (root) {
  "use strict";

  const need = (name, file) => root[name] || (typeof require === "function" ? require(file) : null);
  const Digital = need("SpiceDigitalModels", "../modelos/spice-digital-models.js"), Templates = need("SpiceTemplates", "./spice-templates.js");
  if (!Digital || !Templates) return;

  // Pinos dos componentes comuns: 1 em cima e 2 embaixo, como em spice-symbols.js
  const TWO = [{ name: "1", x: 0, y: -40 }, { name: "2", x: 0, y: 40 }];
  const TURN = { 0: (x, y) => [x, y], 90: (x, y) => [-y, x], 180: (x, y) => [-x, -y], 270: (x, y) => [y, -x] };

  // tran: [passo, fim, uic]. Um oscilador não tem ponto de repouso: sem uic, o QSPICE trava procurando um
  /* O desenho é escrito com três comandos:
     put(id, modelo ou tipo, x, y, valor)   ·   gnd(ponto)   ·   wire(de, canais..., até)
     Um ponto é "X1.CLK" ou [x, y]; um canal é o x por onde o fio sobe ou desce. tag(nome, ponto) dá nome ao nó */
  function circuit(id, title, description, tran, draw) {
    const components = [{ id: "SIM", kind: "sim_control", x: 0, y: -140, rot: 0, analysisType: "tran", tstep: tran[0], tstop: tran[1], uic: !!tran[2], convergence: "standard" }], wires = [], pins = new Map();
    const at = (p) => {
      if (Array.isArray(p)) return p;
      const found = pins.get(p);
      if (!found) throw new Error(`${id}: pino ${p} não existe`);
      return found;
    };
    const c = {
      put(ref, what, x, y, value, { rot = 0, hide = false } = {}) {
        const model = Digital.MODELS.find((m) => m.name === what);
        const comp = { id: ref, kind: model ? `subckt_${what.toLowerCase()}` : what, x, y, rot };
        if (model) comp.subckt = value || model.value;
        else if (what === "diode" || what === "led") comp.model = value;
        else comp.value = value;
        if (hide) Object.assign(comp, hide === "value" ? { hideValue: true } : { hideName: true, hideValue: true });
        components.push(comp);
        // Dois pinos com o mesmo rótulo (Q e Q barrado): o segundo vira "QN"
        const seen = new Set();
        for (const p of model ? model.ports : TWO) {
          const name = seen.has(p.name) ? `${p.name}N` : p.name, [dx, dy] = TURN[rot](p.x, p.y);
          seen.add(name);
          pins.set(`${ref}.${name}`, [x + dx, y + dy]);
        }
      },
      gnd(p) { const [x, y] = at(p); components.push({ id: `G${components.length}`, kind: "ground", x, y, rot: 0 }); },
      tag(name, p) { const [x, y] = at(p); components.push({ id: `L_${name}`, kind: "net_label", x, y, rot: 0, name }); },
      wire(...path) {
        const points = [at(path[0]).slice()], go = (x, y) => { const [px, py] = points.at(-1); if (px !== x || py !== y) points.push([x, y]); };
        for (const step of path.slice(1)) {
          const [px, py] = points.at(-1);
          if (typeof step === "number") { go(step, py); continue; }
          const [x, y] = at(step);
          go(px, y);
          go(x, y);
        }
        wires.push({ id: `w${wires.length + 1}`, points });
      }
    };
    draw(c);
    // Onde um fio termina no meio de outro, o outro ganha um vértice: é o que faz o esquemático desenhar a bolinha da junção
    const ends = wires.flatMap((w) => [w.points[0], w.points.at(-1)]);
    for (const w of wires) {
      w.points = w.points.flatMap((p, i) => {
        const q = w.points[i + 1];
        if (!q) return [p];
        const inside = ends.filter(([x, y]) => (x === p[0] && x === q[0] && (y - p[1]) * (y - q[1]) < 0) || (y === p[1] && y === q[1] && (x - p[0]) * (x - q[0]) < 0));
        return [p, ...inside.sort((a, b) => Math.abs(a[0] - p[0]) + Math.abs(a[1] - p[1]) - Math.abs(b[0] - p[0]) - Math.abs(b[1] - p[1])).map((x) => x.slice())];
      });
    }
    Templates.TEMPLATES.push({ id, title, category: "Digital", analysis: "tran", description, netlist: `* ${title}\n.tran ${tran.slice(0, 2).join(" ")}${tran[2] ? " uic" : ""}\n.end`, schematic: { components, wires } });
  }
  // Liga pinos que estão frente a frente: bus("X2.Q", "X3.D", 4) faz Q0 com D0, Q1 com D1...
  const bus = (c, a, b, n) => { for (let k = 0; k < n; k++) c.wire(`${a}${k}`, `${b}${k}`); };
  const load = (c, ref, name, from, x, y) => { c.put(ref, "resistor", x, y + 40, "10k"); c.wire(from, `${ref}.1`); c.gnd(`${ref}.2`); c.tag(name, [x - 40, y]); };

  circuit("dig_meio_somador", "Meio somador com portas", "Soma de dois bits: S = A ⊕ B e CO = A·B. Os dois clocks passam pelas quatro combinações.", ["5u", "4m"], (c) => {
    c.put("X1", "CLOCK", 0, 0, "CLOCK FREQ=1k");
    c.put("X2", "CLOCK", 0, 120, "CLOCK FREQ=500");
    c.put("X3", "XOR2", 280, 0);
    c.put("X4", "AND2", 280, 120);
    c.wire("X1.CLK", 160, "X3.A");
    c.wire([160, 0], "X4.A");
    c.wire("X2.CLK", 200, "X4.B");
    c.wire([200, 120], "X3.B");
    c.tag("A", [80, 0]);
    c.tag("B", [80, 120]);
    load(c, "R1", "S", "X3.Y", 400, 0);
    load(c, "R2", "CO", "X4.Y", 480, 120);
  });

  circuit("dig_latch_nand", "Latch SR com portas NAND", "Duas NAND em laço guardam um bit. SN em 0 grava 1 e RN em 0 grava 0; com as duas em 1, Q mantém o valor.", ["5u", "8m"], (c) => {
    c.put("V1", "vsource", 0, 40, "PULSE(5 0 1m 1u 1u 0.5m 4m)");
    c.put("V2", "vsource", 60, 220, "PULSE(5 0 3m 1u 1u 0.5m 4m)");
    c.put("X1", "NAND2", 240, 20);
    c.put("X2", "NAND2", 240, 160);
    c.wire("V1.1", "X1.A");
    c.wire("V2.1", "X2.B");
    c.wire("X1.Y", [380, 20]);
    c.wire("X2.Y", [380, 160]);
    c.wire([320, 20], [320, 80], 160, "X2.A");
    c.wire([340, 160], [340, 100], 180, "X1.B");
    c.gnd("V1.2");
    c.gnd("V2.2");
    c.tag("SN", [80, 0]);
    c.tag("RN", [100, 180]);
    c.tag("Q", [380, 20]);
    c.tag("QN", [380, 160]);
  });

  circuit("dig_divisor", "Divisor de frequência com flip-flops D", "Cada flip-flop com D ligado em Q barrado divide o clock por 2: 8 kHz, 4 kHz, 2 kHz e 1 kHz.", ["2u", "3m"], (c) => {
    c.put("X0", "CLOCK", 0, 20, "CLOCK FREQ=8k");
    c.tag("CLK", [60, 20]);
    c.gnd([0, 100]);
    [240, 540, 840].forEach((x, k) => {
      const ff = `X${k + 1}`;
      c.put(ff, "DFF", x, 0);
      c.wire(k ? `X${k}.QN` : "X0.CLK", `${ff}.CLK`);
      if (k === 2) c.wire(`${ff}.QN`, [x + 140, 20]);
      c.wire([x + 140, 20], [x + 140, -80], x - 80, `${ff}.D`);
      c.tag(`Q${k + 1}`, `${ff}.Q`);
    });
  });

  circuit("dig_osc_schmitt", "Oscilador com Schmitt trigger", "O capacitor carrega e descarrega entre os dois limiares do inversor. Período ≈ 0,81·R·C, cerca de 12 kHz.", ["0.5u", "500u", true], (c) => {
    c.put("X1", "NOT_ST", 200, 0);
    c.put("R1", "resistor", 200, -80, "10k", { rot: 270 });
    c.put("C1", "capacitor", 80, 40, "10n");
    c.wire("C1.1", "X1.A");
    c.wire("X1.A", "R1.1");
    c.wire("X1.Y", "R1.2");
    c.wire("X1.Y", [320, 0]);
    c.gnd("C1.2");
    c.tag("VC", [80, 0]);
    c.tag("SAIDA", [320, 0]);
  });

  circuit("dig_ne555", "NE555 astável", "Onda quadrada com o 555: f ≈ 1,44 / ((R1 + 2·R2)·C1), cerca de 6,9 kHz.", ["1u", "1m", true], (c) => {
    c.put("V1", "vsource", 0, 40, "DC 5");
    c.put("X1", "NE555", 200, 100);
    c.put("R1", "resistor", 340, 40, "1k");
    c.put("R2", "resistor", 340, 160, "10k");
    c.put("C1", "capacitor", 340, 260, "10n");
    c.put("C2", "capacitor", 60, 180, "10n");
    c.put("R3", "resistor", 440, 140, "10k");
    c.wire("V1.1", "R1.1");
    c.wire([200, 0], "X1.VCC");
    c.wire("X1.RESET", 60, [60, 0]);
    c.wire("X1.DISCH", [340, 120]);
    c.wire("R1.2", "R2.1");
    c.wire("R2.2", "C1.1");
    c.wire("X1.TRIG", 120, "C1.1");
    c.wire("X1.THRES", [120, 100]);
    c.wire("X1.CTRL", "C2.1");
    c.wire("X1.OUT", "R3.1");
    ["V1.2", "X1.GND", "C1.2", "C2.2", "R3.2"].forEach(c.gnd);
    c.tag("VCAP", [240, 220]);
    c.tag("SAIDA", [380, 100]);
  });

  circuit("dig_contador_display", "Contador de 0 a 9 com display", "Contador de década, decodificador e display de 7 segmentos. O reset ao ligar segura o contador em 0 no início.", ["10u", "11m"], (c) => {
    c.put("X1", "CLOCK", 0, 0, "CLOCK FREQ=1k");
    c.put("X2", "LOGIC1", 60, 80);
    c.put("X3", "POR", 60, 180, "POR TR=200u");
    c.put("X4", "CNT_BCD", 260, 20);
    c.put("X5", "BCD7SEG", 460, 0);
    c.put("X6", "DISPLAY7", 780, 0);
    c.wire("X1.CLK", "X4.CLK");
    c.wire("X2.Y", 140, "X4.EN");
    c.wire("X3.RST", 160, "X4.CLR");
    bus(c, "X4.Q", "X5.D", 4);
    [..."abcdefg"].forEach((s, k) => {
      c.put(`R${k + 1}`, "resistor", 620, -60 + 20 * k, "330", { rot: 270, hide: true });
      c.wire(`X5.${s}`, `R${k + 1}.1`);
      c.wire(`R${k + 1}.2`, `X6.${s}`);
    });
    c.wire("X6.DP", [680, 80]);
    c.gnd([680, 80]);
    c.gnd("X6.COM");
    c.tag("CLK", [80, 0]);
    for (let k = 0; k < 4; k++) c.tag(`Q${k}`, [340, -20 + 20 * k]);
  });

  circuit("dig_rampa", "Rampa com contador e conversor D/A", "O contador de 8 bits percorre 0 a 255 e o conversor D/A transforma o número numa tensão em degraus.", ["1u", "3m"], (c) => {
    c.put("X1", "CLOCK", 0, 0, "CLOCK FREQ=100k");
    c.put("X2", "LOGIC1", 60, 80);
    c.put("X3", "POR", 60, 180, "POR TR=2u");
    c.put("X4", "CNT8", 260, 20);
    c.put("X5", "DAC8", 460, 0);
    c.wire("X1.CLK", "X4.CLK");
    c.wire("X2.Y", 140, "X4.EN");
    c.wire("X3.RST", 160, "X4.CLR");
    bus(c, "X4.Q", "X5.D", 8);
    load(c, "R1", "RAMPA", "X5.OUT", 620, 0);
    c.tag("CLK", [80, 0]);
  });

  circuit("dig_rom_seno", "Senoide guardada numa ROM", "O contador lê 16 amostras da ROM, o conversor D/A gera os degraus e o filtro RC suaviza a onda de 1 kHz. As amostras são W0 a W15, no valor da ROM.", ["5u", "4m"], (c) => {
    const wave = Array.from({ length: 16 }, (_, k) => `W${k}=${Math.round(7.5 + 7.5 * Math.sin((k * Math.PI) / 8))}`).join(" ");
    c.put("X1", "CLOCK", 0, 0, "CLOCK FREQ=16k");
    c.put("X2", "LOGIC1", 60, 80);
    c.put("X3", "POR", 60, 180, "POR TR=10u");
    c.put("X4", "CNT4", 260, 20);
    c.put("X5", "ROM16X4", 460, 0, `ROM16X4 ${wave}`, { hide: "value" });
    c.put("X6", "DAC4", 660, 0);
    c.put("R1", "resistor", 860, 0, "1k", { rot: 270 });
    c.put("C1", "capacitor", 940, 40, "47n");
    c.wire("X1.CLK", "X4.CLK");
    c.wire("X2.Y", 140, "X4.EN");
    c.wire("X3.RST", 160, "X4.CLR");
    bus(c, "X4.Q", "X5.A", 4);
    bus(c, "X5.Q", "X6.D", 4);
    c.wire("X6.OUT", "R1.1");
    c.wire("R1.2", "C1.1");
    c.gnd("C1.2");
    c.tag("DEGRAUS", [740, 0]);
    c.tag("SENO", [940, 0]);
  });

  circuit("dig_adc_dac", "Conversão A/D e D/A", "A senoide vira um número de 4 bits a cada clock e volta a ser tensão. Troque os conversores pelos de 8 bits e compare os degraus.", ["2u", "3m"], (c) => {
    c.put("V1", "vsource", 0, 80, "SIN(2.5 2.4 1k)");
    c.put("X1", "CLOCK", 60, 180, "CLOCK FREQ=20k");
    c.put("X2", "ADC4", 260, 40);
    c.put("X3", "DAC4", 460, 40);
    c.wire("V1.1", "X2.IN");
    c.wire("X1.CLK", 160, "X2.CLK");
    bus(c, "X2.D", "X3.D", 4);
    c.gnd("V1.2");
    load(c, "R1", "SAIDA", "X3.OUT", 620, 40);
    c.tag("ENTRADA", [40, 40]);
    for (let k = 0; k < 4; k++) c.tag(`D${k}`, [340, 20 + 20 * k]);
  });

  circuit("dig_somador4", "Somador de 4 bits", "O contador gera todas as somas de A (bits baixos) com B (bits altos). S3 a S0 e CO formam o resultado, de 0 a 30.", ["1u", "2.6m"], (c) => {
    c.put("X1", "CLOCK", 0, -20, "CLOCK FREQ=100k");
    c.put("X2", "LOGIC1", 60, 60);
    c.put("X3", "POR", 60, 160, "POR TR=2u");
    c.put("X4", "CNT8", 260, 0);
    c.put("X5", "ADD4", 480, 0);
    c.put("X6", "LOGIC0", 340, 140);
    c.wire("X1.CLK", "X4.CLK");
    c.wire("X2.Y", 140, "X4.EN");
    c.wire("X3.RST", 160, "X4.CLR");
    for (let k = 0; k < 8; k++) {
      const name = k < 4 ? `A${k}` : `B${k - 4}`;
      c.wire(`X4.Q${k}`, `X5.${name}`);
      c.tag(name, [340, -80 + 20 * k]);
    }
    c.wire("X6.Y", 400, "X5.CI");
    c.gnd([0, 60]);
    for (const s of ["S0", "S1", "S2", "S3", "CO"]) c.tag(s, `X5.${s}`);
  });

  circuit("dig_lfsr", "Gerador pseudoaleatório (LFSR)", "Registrador de deslocamento realimentado por uma XNOR: a sequência só se repete depois de 127 clocks.", ["10u", "15m"], (c) => {
    c.put("X1", "CLOCK", 160, 120, "CLOCK FREQ=10k");
    c.put("X2", "POR", 160, 220, "POR TR=20u");
    c.put("X3", "XNOR2", 200, -20);
    c.put("X4", "SHIFT_SIPO8", 400, 0);
    c.wire("X3.Y", "X4.DS");
    c.wire("X1.CLK", 280, "X4.CLK");
    c.wire("X2.RST", 300, "X4.CLR");
    c.wire("X4.Q5", 540, [540, -120], 120, "X3.A");
    c.wire("X4.Q6", 560, [560, -140], 100, "X3.B");
    c.gnd([400, 160]);
    for (let k = 0; k < 8; k++) c.tag(`Q${k}`, `X4.Q${k}`);
  });

  circuit("dig_cd4017", "Luzes em sequência com CD4017", "O CD4017 acende um LED por vez. Q4 ligado no reset faz a volta ter quatro passos.", ["10u", "10m"], (c) => {
    c.put("X1", "CD4017", 300, 0);
    c.put("X2", "CLOCK", 540, -20, "CLOCK FREQ=1k", { rot: 180 });
    c.put("V1", "vsource", 660, 0, "DC 5");
    c.wire("X1.VDD", 420, [660, -100], "V1.1");
    c.wire("X1.RST", 400, "X1.Q4");
    c.wire("X2.CLK", "X1.CLK");
    c.wire("X1.INH", [440, 0]);
    c.gnd([440, 0]);
    c.gnd("X1.VSS");
    c.gnd("V1.2");
    c.tag("CLK", [440, -20]);
    [["Q3", 180], ["Q2", 120], ["Q0", 60], ["Q1", 0]].forEach(([q, x]) => {
      const k = q[1];
      c.put(`R${k}`, "resistor", x, 180, "330", { hide: "value" });
      c.put(`D${k}`, "led", x, 260, "LED_GEN", { hide: "value" });
      c.wire(`X1.${q}`, x, `R${k}.1`);
      c.gnd(`D${k}.2`);
      c.tag(q, [x, 100]);
    });
  });
})(typeof window !== "undefined" ? window : globalThis);
