/* =========================================================================
   SPICE Studio — spice-templates.js
   Templates didáticos livres (sem modelos proprietários/cifrados) com
   esquemático completo e conectado na grade GRID=20.
   Exposto em window.SpiceTemplates (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  const clone = (v) => JSON.parse(JSON.stringify(v));

  // Convenção de pinos (SpiceSymbols):
  //  - 2 pinos (R, C, L, V, D) rot=0:   pin1=(x, y-40), pin2=(x, y+40)
  //  - 2 pinos (R, C, L, V, D) rot=90:  pin1=(x+40, y), pin2=(x-40, y)
  //  - 2 pinos (R, C, L, V, D) rot=180: pin1=(x, y+40), pin2=(x, y-40)
  //  - 2 pinos (R, C, L, V, D) rot=270: pin1=(x-40, y), pin2=(x+40, y)
  //  - opamp_ideal rot=0: in+=(x-40,y-20), in-=(x-40,y+20), out=(x+40,y)
  //  - sw_v rot=0: n+=(x+20,y-40), n-=(x+20,y+40), nc+=(x-40,y-20), nc-=(x-40,y+20)

  const TEMPLATES = [
    {
      id: "divider_op",
      title: "Divisor Resistivo",
      category: "Básico",
      analysis: "op",
      description: "Ponto de operação DC (.op) de um divisor 10 V com R1 = 1 kΩ e R2 = 2 kΩ.",
      netlist: `* Divisor Resistivo (.op)
V1 in 0 DC 10
R1 in out 1k
R2 out 0 2k
.op
.end`,
      schematic: {
        components: [
          { id: "V1", kind: "vsource", x: 100, y: 160, rot: 0, value: "DC 10" },
          { id: "R1", kind: "resistor", x: 200, y: 100, rot: 270, value: "1k" },
          { id: "R2", kind: "resistor", x: 280, y: 160, rot: 0, value: "2k" },
          { id: "G1", kind: "ground", x: 100, y: 240, rot: 0 },
          { id: "L_IN", kind: "net_label", x: 120, y: 100, rot: 0, name: "IN" },
          { id: "L_OUT", kind: "net_label", x: 280, y: 100, rot: 0, name: "OUT" }
        ],
        wires: [
          { id: "w1", points: [[100, 120], [100, 100], [160, 100]] },
          { id: "w2", points: [[240, 100], [280, 100], [280, 120]] },
          { id: "w3", points: [[100, 200], [100, 240]] },
          { id: "w4", points: [[280, 200], [280, 240], [100, 240]] }
        ]
      }
    },
    {
      id: "rc_step",
      title: "Filtro RC — Resposta ao Degrau",
      category: "Básico",
      analysis: "tran",
      description: "Resposta ao degrau com τ = R·C = 1 ms. Em t = 1 ms espera-se V(out) ≈ 3,1606 V.",
      netlist: `* Filtro RC — Resposta ao Degrau (.tran)
V1 in 0 PULSE(0 5 0 1n 1n 5m 10m)
R1 in out 1k
C1 out 0 1u
.tran 10u 5m
.end`,
      schematic: {
        components: [
          { id: "V1", kind: "vsource", x: 100, y: 160, rot: 0, value: "PULSE(0 5 0 1n 1n 5m 10m)" },
          { id: "R1", kind: "resistor", x: 200, y: 100, rot: 270, value: "1k" },
          { id: "C1", kind: "capacitor", x: 280, y: 160, rot: 0, value: "1u" },
          { id: "G1", kind: "ground", x: 100, y: 240, rot: 0 },
          { id: "L_IN", kind: "net_label", x: 120, y: 100, rot: 0, name: "IN" },
          { id: "L_OUT", kind: "net_label", x: 280, y: 100, rot: 0, name: "OUT" }
        ],
        wires: [
          { id: "w1", points: [[100, 120], [100, 100], [160, 100]] },
          { id: "w2", points: [[240, 100], [280, 100], [280, 120]] },
          { id: "w3", points: [[100, 200], [100, 240]] },
          { id: "w4", points: [[280, 200], [280, 240], [100, 240]] }
        ]
      }
    },
    {
      id: "rc_bode",
      title: "Filtro RC — Diagrama de Bode",
      category: "Filtros",
      analysis: "ac",
      description: "Resposta em frequência AC (.ac). Frequência de corte fc = 1/(2πRC) ≈ 159 Hz.",
      netlist: `* Filtro RC — Diagrama de Bode (.ac)
V1 in 0 DC 0 AC 1
R1 in out 1k
C1 out 0 1u
.ac dec 40 1 100k
.end`,
      schematic: {
        components: [
          { id: "V1", kind: "vsource", x: 100, y: 160, rot: 0, value: "DC 0 AC 1" },
          { id: "R1", kind: "resistor", x: 200, y: 100, rot: 270, value: "1k" },
          { id: "C1", kind: "capacitor", x: 280, y: 160, rot: 0, value: "1u" },
          { id: "G1", kind: "ground", x: 100, y: 240, rot: 0 },
          { id: "L_IN", kind: "net_label", x: 120, y: 100, rot: 0, name: "IN" },
          { id: "L_OUT", kind: "net_label", x: 280, y: 100, rot: 0, name: "OUT" }
        ],
        wires: [
          { id: "w1", points: [[100, 120], [100, 100], [160, 100]] },
          { id: "w2", points: [[240, 100], [280, 100], [280, 120]] },
          { id: "w3", points: [[100, 200], [100, 240]] },
          { id: "w4", points: [[280, 200], [280, 240], [100, 240]] }
        ]
      }
    },
    {
      id: "rlc_damping",
      title: "Filtro RLC — Amortecimento (.step)",
      category: "Filtros",
      analysis: "tran",
      description: "Varredura de R para comparar subamortecido (50 Ω), crítico (200 Ω) e superamortecido (500 Ω).",
      stepSweep: { param: "rdamp", values: ["50", "200", "500"] },
      netlist: `* Filtro RLC Série — Amortecimento (.tran + .step)
.param rdamp=200
V1 in 0 PULSE(0 5 0 10n 10n 2m 4m)
R1 in n1 {rdamp}
L1 n1 out 10m
C1 out 0 1u
.tran 5u 1.5m
.end`,
      schematic: {
        components: [
          { id: "V1", kind: "vsource", x: 80, y: 160, rot: 0, value: "PULSE(0 5 0 10n 10n 2m 4m)" },
          { id: "R1", kind: "resistor", x: 180, y: 100, rot: 270, value: "{rdamp}" },
          { id: "L1", kind: "inductor", x: 300, y: 100, rot: 270, value: "10m" },
          { id: "C1", kind: "capacitor", x: 380, y: 160, rot: 0, value: "1u" },
          { id: "G1", kind: "ground", x: 80, y: 240, rot: 0 },
          { id: "L_IN", kind: "net_label", x: 100, y: 100, rot: 0, name: "IN" },
          { id: "L_OUT", kind: "net_label", x: 380, y: 100, rot: 0, name: "OUT" }
        ],
        wires: [
          { id: "w1", points: [[80, 120], [80, 100], [140, 100]] },
          { id: "w2", points: [[220, 100], [260, 100]] },
          { id: "w3", points: [[340, 100], [380, 100], [380, 120]] },
          { id: "w4", points: [[80, 200], [80, 240]] },
          { id: "w5", points: [[380, 200], [380, 240], [80, 240]] }
        ]
      }
    },
    {
      id: "bridge_rectifier",
      title: "Retificador em Ponte Completa",
      category: "Potência",
      analysis: "tran",
      description: "Ponte retificadora com 4 diodos genéricos, filtro capacitivo e carga resistiva.",
      netlist: `* Retificador Ponte Completa com Filtro Capacitivo
.model DGEN D(IS=1e-14 N=1.0 RS=0.1 CJO=5p)
V1 a b SIN(0 12 60)
D1 a out DGEN
D2 b out DGEN
D3 0 a DGEN
D4 0 b DGEN
C1 out 0 470u
Rload out 0 100
.tran 100u 60m
.end`,
      schematic: {
        components: [
          { id: "V1", kind: "vsource", x: 80, y: 180, rot: 0, value: "SIN(0 12 60)" },
          // Ramo A (x=180): D3 (0->a) embaixo, D1 (a->out) em cima
          { id: "D1", kind: "diode", x: 180, y: 120, rot: 180, model: "D_IDEAL" },
          { id: "D3", kind: "diode", x: 180, y: 240, rot: 180, model: "D_IDEAL" },
          // Ramo B (x=280): D4 (0->b) embaixo, D2 (b->out) em cima
          { id: "D2", kind: "diode", x: 280, y: 120, rot: 180, model: "D_IDEAL" },
          { id: "D4", kind: "diode", x: 280, y: 240, rot: 180, model: "D_IDEAL" },
          // Filtro e carga
          { id: "C1", kind: "capacitor", x: 380, y: 180, rot: 0, value: "470u" },
          { id: "Rload", kind: "resistor", x: 460, y: 180, rot: 0, value: "100" },
          { id: "G1", kind: "ground", x: 280, y: 300, rot: 0 },
          { id: "L_A", kind: "net_label", x: 120, y: 140, rot: 0, name: "A" },
          { id: "L_B", kind: "net_label", x: 280, y: 180, rot: 0, name: "B" },
          { id: "L_OUT", kind: "net_label", x: 380, y: 80, rot: 0, name: "OUT" }
        ],
        wires: [
          // V1+ -> nó A (180,180) e V1- -> nó B (280,180) ; o fio de B cruza a coluna de A sem ligar (nenhum pino no cruzamento)
          { id: "w1", points: [[80, 140], [180, 140], [180, 160]] },
          { id: "w2", points: [[80, 220], [140, 220], [140, 180], [280, 180]] },
          // D1 A->(180,160), K->(180,80); D2 A->(280,160), K->(280,80)
          { id: "w3", points: [[180, 160], [180, 200]] },
          { id: "w4", points: [[280, 160], [280, 200]] },
          // Barramento positivo (OUT): y=80
          { id: "w5", points: [[180, 80], [280, 80], [380, 80], [460, 80]] },
          { id: "w6", points: [[380, 80], [380, 140]] },
          { id: "w7", points: [[460, 80], [460, 140]] },
          // Barramento negativo (GND): y=280 -> (280,300)
          { id: "w8", points: [[180, 280], [280, 280], [380, 280], [460, 280]] },
          { id: "w9", points: [[380, 220], [380, 280]] },
          { id: "w10", points: [[460, 220], [460, 280]] },
          { id: "w11", points: [[280, 280], [280, 300]] }
        ]
      }
    },
    {
      id: "opamp_inverter",
      title: "Amp-Op Inversor (Subcircuito Ideal)",
      category: "Analógico",
      analysis: "tran",
      description: "Amplificador inversor com ganho Av = -Rf/Rin = -2 usando subcircuito ideal.",
      netlist: `* Amp-Op Inversor (Subcircuito Ideal, Av = -2)
.subckt OPAMP_IDEAL inp inm out
E1 out 0 VALUE = { max(-15, min(15, 1e5 * (V(inp) - V(inm)))) }
Rout out 0 1e6
.ends OPAMP_IDEAL

Vin in 0 SIN(0 1 1k)
Rin in inv 1k
Rf inv out 2k
X1 0 inv out OPAMP_IDEAL
.tran 10u 4m
.end`,
      schematic: {
        components: [
          { id: "Vin", kind: "vsource", x: 80, y: 200, rot: 0, value: "SIN(0 1 1k)" },
          { id: "Rin", kind: "resistor", x: 180, y: 160, rot: 270, value: "1k" },
          { id: "X1", kind: "opamp_ideal", x: 300, y: 140, rot: 0, subckt: "PD_OPAMP_IDEAL" },
          { id: "Rf", kind: "resistor", x: 300, y: 60, rot: 270, value: "2k" },
          { id: "G1", kind: "ground", x: 80, y: 260, rot: 0 },
          { id: "G2", kind: "ground", x: 240, y: 120, rot: 0 },
          { id: "L_IN", kind: "net_label", x: 100, y: 160, rot: 0, name: "IN" },
          { id: "L_OUT", kind: "net_label", x: 380, y: 140, rot: 0, name: "OUT" }
        ],
        wires: [
          { id: "w1", points: [[80, 160], [140, 160]] },
          { id: "w2", points: [[80, 240], [80, 260]] },
          { id: "w3", points: [[220, 160], [260, 160]] },
          // Malha de realimentação Rf: inv (260,160) -> (240,160)? Não, sobe por x=220 para não tocar em G2
          { id: "w4", points: [[220, 160], [220, 60], [260, 60]] },
          { id: "w5", points: [[340, 60], [380, 60], [380, 140], [340, 140]] },
          { id: "w6", points: [[260, 120], [240, 120]] }
        ]
      }
    },
    {
      id: "buck_converter",
      title: "Conversor Buck (Chave SW + Snubber)",
      category: "Potência",
      analysis: "tran",
      description: "Buck 12 V → 5 V (D ≈ 0,42 @ 50 kHz) com chave controlada SW, diodo Schottky genérico e snubber RC.",
      netlist: `* Conversor Buck — 12V para ~5V @ 50kHz
.model SWMOD SW(Vt=2.5 Vh=0.1 Ron=0.05 Roff=1e6)
.model DSKY D(IS=1e-7 N=1.05 RS=0.05 CJO=100p)

Vin in 0 DC 12
Vpwm ctrl 0 PULSE(0 5 0 20n 20n 8.4u 20u)
S1 in sw ctrl 0 SWMOD
D1 0 sw DSKY
Rsnub sw ns 100
Csnub ns 0 1n
L1 sw out 100u
Cout out 0 47u IC=0
Rload out 0 10

.options method=gear maxord=2 reltol=3e-3 abstol=1e-9 chgtol=1e-13 gmin=1e-11
.tran 0.2u 1.5m uic
.end`,
      schematic: {
        components: [
          { id: "Vin", kind: "vsource", x: 80, y: 180, rot: 0, value: "DC 12" },
          { id: "Vpwm", kind: "vsource", x: 140, y: 200, rot: 0, value: "PULSE(0 5 0 20n 20n 8.4u 20u)" },
          // S1 em (240,140): n+=(260,100), n-=(260,180), nc+=(200,120), nc-=(200,160)
          { id: "S1", kind: "sw_v", x: 240, y: 140, rot: 0, model: "SWMOD" },
          // D1 roda-livre: catodo em sw (300,180), anodo em GND (300,260)
          { id: "D1", kind: "diode", x: 300, y: 220, rot: 180, model: "D_IDEAL" },
          // L1 de sw (340,180) para out (420,180)
          { id: "L1", kind: "inductor", x: 380, y: 180, rot: 270, value: "100u" },
          // Cout e Rload em out
          { id: "Cout", kind: "capacitor", x: 460, y: 220, rot: 0, value: "47u", ic: "0" },
          { id: "Rload", kind: "resistor", x: 540, y: 220, rot: 0, value: "10" },
          { id: "G1", kind: "ground", x: 80, y: 280, rot: 0 },
          { id: "L_SW", kind: "net_label", x: 300, y: 180, rot: 0, name: "SW" },
          { id: "L_OUT", kind: "net_label", x: 460, y: 180, rot: 0, name: "OUT" }
        ],
        wires: [
          // Vin+ -> S1.n+
          { id: "w1", points: [[80, 140], [80, 100], [260, 100]] },
          // Vpwm+ -> S1.nc+
          { id: "w2", points: [[140, 160], [140, 120], [200, 120]] },
          // S1.nc- -> Vpwm- -> GND
          { id: "w3", points: [[200, 160], [180, 160], [180, 260], [140, 260]] },
          // S1.n- -> D1.K -> L1.1 (nó SW)
          { id: "w4", points: [[260, 180], [340, 180]] },
          // L1.2 -> Cout.1 -> Rload.1 (nó OUT)
          { id: "w5", points: [[420, 180], [540, 180]] },
          // Barramento GND (y=260) -> (80,280)
          { id: "w6", points: [[80, 220], [80, 260], [540, 260]] },
          { id: "w7", points: [[80, 260], [80, 280]] },
          { id: "w8", points: [[140, 240], [140, 260]] }
        ]
      }
    }
  ];

  function getAll() {
    return TEMPLATES.map(t => clone(t));
  }

  function getById(id) {
    const found = TEMPLATES.find(t => t.id === id);
    return found ? clone(found) : null;
  }

  function getCategories() {
    return [...new Set(TEMPLATES.map(t => t.category))];
  }

  const api = { TEMPLATES, getAll, getById, getCategories };
  root.SpiceTemplates = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
