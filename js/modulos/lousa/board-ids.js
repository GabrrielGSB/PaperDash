/* A Lousa para quem age sobre os elementos por fora dela: listar, achar num ponto, selecionar. Hoje, os comandos de voz.
   O contrato está em js/modulos/_modelo/LEIA-ME.md, em `elementos`. */
Object.assign(BoardEditor, {
  elementos: (() => {
    const KINDS = ["node", "arrow", "stroke", "cad"], MARKS = KINDS.map((kind) => `[data-${kind}-id]`).join();
    const NAMES = { arrow: "Seta", stroke: "Traço", cad: "Desenho" };
    const kindOf = (id) => KINDS.find((kind) => BoardEditor.findItem(kind, id));
    const labelOf = (kind, item) => NAMES[kind] || BoardEditor.getPaletteShapeDef(item.type)?.label || "Elemento";
    return {
      // Botões que só existem para o que está selecionado
      ui: "#board-context-bar, #board-color-arc, #board-rotate-handle",
      list: () => (BoardEditor.board ? KINDS.flatMap((kind) => (BoardEditor.listOf(kind) || []).map((item) => ({ id: item.id, label: labelOf(kind, item) }))) : []),
      at(node, x, y) {
        const el = node?.closest?.("#board-viewport") && node.closest(MARKS), kind = el && KINDS.find((k) => el.dataset[`${k}Id`]);
        if (kind) return el.dataset[`${kind}Id`];
        return BoardEditor.isFar() ? BoardEditor.farHit(x, y)?.id || null : null;
      },
      node: (id) => document.querySelector(`#board-viewport [data-${kindOf(id)}-id="${CSS.escape(id)}"]`),
      box(id) {
        const kind = kindOf(id), e = kind && BoardEditor.entryOf(kind, id), view = document.getElementById("board-viewport")?.getBoundingClientRect();
        if (!e || !view || e.x0 !== e.x0) return null;
        const a = BoardEditor.worldToScreen(e.x0, e.y0), b = BoardEditor.worldToScreen(e.x1, e.y1);
        return { left: view.left + a.x, top: view.top + a.y, width: b.x - a.x, height: b.y - a.y };
      },
      selected: () => BoardEditor.getSingleSelected()?.id || null,
      select(id) {
        const kind = kindOf(id);
        if (!kind) return false;
        BoardEditor.setSingleSelected(kind, id);
        BoardEditor.syncSelectionDOMClasses();
        return true;
      }
    };
  })()
});
