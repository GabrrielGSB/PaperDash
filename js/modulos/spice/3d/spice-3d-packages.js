/* =========================================================================
   SPICE Studio 3D — spice-3d-packages.js
   Dos terminais de uma peça de verdade para os pinos do SPICE, sempre pelo
   nome: a ordem no encapsulamento é outra (o MOSFET é G, D, S; o SPICE usa
   D, G, S), e há peças com mais terminais do que o símbolo. Sem tela.

   pins    cada pino do SPICE e os terminais que são ele. Mais de um terminal:
           a peça os une por dentro, mesmo que a pessoa use só um
   unused  terminais que existem na peça e não entram na simulação
   Os nomes são os de userData.pins, em js/componentes/eletronica-3d/.
   ========================================================================= */
const TWO = { pins: { 1: ["1"], 2: ["2"] } };
const POLAR = { pins: { 1: ["+"], 2: ["-"] } };
const DIODE = { pins: { A: ["A"], K: ["K"] } };
const BJT = { pins: { C: ["C"], B: ["B"], E: ["E"] } };
const MOS = { pins: { D: ["D"], G: ["G"], S: ["S"] } };

// O primeiro encapsulamento de cada tipo é o que vale quando a peça não diz o dela
const PACKAGES = {
  resistor: { axial_carbon: TWO, axial_metal: TWO, axial_power: TWO },
  capacitor: { electrolytic_radial: TWO, ceramic_disc: TWO, film_box: TWO, tantalum_dip: POLAR },
  inductor: { toroid_vertical: TWO, inductor_axial: TWO },
  led: { led_5mm: DIODE },
  diode: { "DO-41": DIODE, "DO-35": DIODE },
  zener: { "DO-35": DIODE },
  bjt_npn: { "TO-92": BJT },
  bjt_pnp: { "TO-92": BJT },
  mos_n: { "TO-220": MOS },
  mos_p: { "TO-220": MOS },
  // A pinagem do 741. O amp-op ideal não usa a alimentação (7 e 4) nem o ajuste (1 e 5)
  opamp_ideal: { "DIP-8": { pins: { "in+": ["3"], "in-": ["2"], out: ["6"] }, unused: ["1", "4", "5", "7", "8"] } },
  // Os terminais frente a frente são um só; o botão une os dois lados
  sw_man: { tactile_6x6: { pins: { 1: ["1a", "1b"], 2: ["2a", "2b"] } } },
  vsource: { battery_9v: { pins: { "+": ["+"], "-": ["-"] } }, mb102_psu: { pins: { "+": ["+top", "+bot"], "-": ["-top", "-bot"] } } },
  ground: { wire: { pins: { 0: ["0"] } } }
};

/** O encapsulamento de uma peça: { id, pins, unused, terminals }, ou null se ela ainda não simula na bancada. */
export function packageOf(comp) {
  const family = Object.hasOwn(PACKAGES, comp?.kind ?? "") ? PACKAGES[comp.kind] : null;
  if (!family) return null;
  const id = comp.package || Object.keys(family)[0];
  if (!Object.hasOwn(family, id)) return null;
  const { pins, unused = [] } = family[id];
  return { id, pins, unused, terminals: [...Object.values(pins).flat(), ...unused] };
}

/** [{ kind, package }] de tudo o que simula na bancada. */
export const listPackages = () => Object.entries(PACKAGES).flatMap(([kind, family]) => Object.keys(family).map((id) => ({ kind, package: id })));
