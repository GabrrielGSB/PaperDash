/* =========================================================================
   SPICE Studio 3D — spice-breadboard-model.js
   A protoboard como conta, sem tela nem Three.js: onde fica cada furo, quais
   furos são o mesmo nó por dentro, o furo mais próximo de um ponto e se um
   conjunto de furos está livre. Medidas em mm, com o centro da placa em 0,0.
   Os ids e as posições são os de createBreadboard3D (eletronica-3d); o teste
   spice-3d-breadboard confere que os dois continuam iguais.
   ========================================================================= */
export const PITCH = 2.54;

export const BOARD_KINDS = {
  breadboard_830: { label: "Protoboard 830 pontos", cols: 63, railGroups: 10, width: 165, depth: 55, height: 8.5 },
  breadboard_400: { label: "Protoboard 400 pontos", cols: 30, railGroups: 5, width: 82.5, depth: 55, height: 8.5 }
};

// Distância do centro da placa a cada fileira, em passos. A valeta fica entre E e F
const ROWS = { a: -5.5, b: -4.5, c: -3.5, d: -2.5, e: -1.5, f: 1.5, g: 2.5, h: 3.5, i: 4.5, j: 5.5 };
const RAILS = { top_pos: -8.8, top_neg: -7.8, bot_pos: 7.8, bot_neg: 8.8 };

/**
 * createBreadboardModel("breadboard_830", { splitRails })
 * splitRails: os trilhos da placa de 830 são cortados no meio (1 a 25 e 26 a 50 ficam em nós separados).
 * Tipo desconhecido vira a placa de 830, para um circuito de versão mais nova ainda abrir.
 */
export function createBreadboardModel(kind = "breadboard_830", { splitRails = false } = {}) {
  const type = Object.hasOwn(BOARD_KINDS, kind) ? kind : "breadboard_830";
  const { label, cols, railGroups, width, depth, height } = BOARD_KINDS[type];
  const split = !!splitRails && type === "breadboard_830";
  const holes = [], byId = new Map(), byNet = new Map();

  const add = (id, x, z, net) => {
    const hole = { id, x, z, net };
    holes.push(hole);
    byId.set(id, hole);
    if (!byNet.has(net)) byNet.set(net, []);
    byNet.get(net).push(hole);
  };

  for (let c = 1; c <= cols; c++) {
    const x = (c - 1 - (cols - 1) / 2) * PITCH;
    for (const [row, z] of Object.entries(ROWS)) add(`c${c}_${row}`, x, z * PITCH, `col_${z < 0 ? "top" : "bot"}_${c}`);
  }
  // Os trilhos têm grupos de 5 furos com um vão entre eles
  const perRail = railGroups * 5, railStart = -(railGroups * 6 - 1) / 2;
  for (const [rail, z] of Object.entries(RAILS)) {
    for (let i = 0; i < perRail; i++) {
      const net = split ? `${rail}_${i < perRail / 2 ? "l" : "r"}` : rail;
      add(`${rail}_${i + 1}`, (railStart + i + Math.floor(i / 5)) * PITCH, z * PITCH, net);
    }
  }

  /** O furo com este id, ou null. */
  const hole = (id) => byId.get(id) || null;

  /** Todos os furos do mesmo nó interno, com o próprio furo. Lista vazia se ele não existe. */
  const connected = (id) => byNet.get(byId.get(id)?.net) || [];

  /** O furo mais próximo de um ponto, ou null se nenhum estiver a até `reach` mm. */
  const nearest = (x, z, reach = PITCH * 0.71) => {
    let best = null, least = reach * reach;
    for (const h of holes) {
      const d = (h.x - x) ** 2 + (h.z - z) ** 2;
      if (d <= least) { least = d; best = h; }
    }
    return best;
  };

  /**
   * O que impede de usar estes furos: [{ index, id, reason }], com reason "fora" (não há furo),
   * "repetido" (dois pinos no mesmo furo) ou "ocupado". Lista vazia quando está tudo livre.
   * ids aceita null, para um pino que caiu fora da placa. taken é um Set ou Map com os furos em uso.
   */
  const conflicts = (ids, taken = new Set()) => {
    const seen = new Set(), found = [];
    ids.forEach((id, index) => {
      const reason = !byId.has(id) ? "fora" : seen.has(id) ? "repetido" : taken.has(id) ? "ocupado" : null;
      if (reason) found.push({ index, id: id ?? null, reason });
      seen.add(id);
    });
    return found;
  };

  return { kind: type, label, cols, width, depth, height, splitRails: split, holes, nets: byNet, hole, connected, nearest, conflicts };
}
