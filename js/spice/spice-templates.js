/* =========================================================================
   SPICE Studio — spice-templates.js
   Templates didáticos livres (sem modelos proprietários/cifrados).
   Exposto em window.SpiceTemplates.
========================================================================= */
(function (root) {
  "use strict";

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
.end`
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
.end`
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
.end`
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
.end`
    },
    {
      id: "bridge_rectifier",
      title: "Retificador em Ponte Completa",
      category: "Potência",
      analysis: "tran",
      description: "Ponte retificadora com 4 diodos genéricos, filtro capacitivo e carga resistiva.",
      netlist: `* Retificador Ponte Completa com Filtro Capacitivo
.model DGEN D(IS=1e-14 N=1.0 RS=0.1)
V1 a b SIN(0 12 60)
D1 a out DGEN
D2 b out DGEN
D3 0 a DGEN
D4 0 b DGEN
C1 out 0 470u
Rload out 0 100
.tran 100u 60m
.end`
    },
    {
      id: "opamp_inverter",
      title: "Amp-Op Inversor (Subcircuito Ideal)",
      category: "Analógico",
      analysis: "tran",
      description: "Amplificador inversor com ganho Av = -Rf/Rin = -2 usando subcircuito ideal.",
      netlist: `* Amp-Op Inversor (Subcircuito Ideal, Av = -2)
.subckt OPAMP_IDEAL inp inm out
E1 out 0 VALUE = { LIMIT(1e5 * (V(inp) - V(inm)), -15, 15) }
Rout out 0 1e6
.ends OPAMP_IDEAL

Vin in 0 SIN(0 1 1k)
Rin in inv 1k
Rf inv out 2k
X1 0 inv out OPAMP_IDEAL
.tran 10u 4m
.end`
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
.end`
    }
  ];

  function getAll() {
    return TEMPLATES.map(t => ({ ...t }));
  }

  function getById(id) {
    const found = TEMPLATES.find(t => t.id === id);
    return found ? { ...found } : null;
  }

  function getCategories() {
    return [...new Set(TEMPLATES.map(t => t.category))];
  }

  root.SpiceTemplates = { TEMPLATES, getAll, getById, getCategories };
})(window);
