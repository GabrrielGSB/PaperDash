// Acabamentos (fase 4): filete, chanfro, casca e furo com rosca. Completa o window.Model3DStudio.
// Cada acabamento é um passo que guarda a peça original dentro dele, então ela continua editável.
(() => {
  const KINDS = {
    fillet: { label: "Filete", params: { r: 2 }, icon: "M4 20V12a8 8 0 0 1 8-8h8" },
    chamfer: { label: "Chanfro", params: { d: 2 }, icon: "M4 20v-9l7-7h9" },
    shell: { label: "Casca", params: { t: 2 }, icon: "M4 4v16h16V4M8 4v12h8V4" },
    thread: { label: "Furo com rosca", params: { m: 6, depth: 10 }, icon: "M8 3v18M16 3v18M8 7l8 3M8 12l8 3M8 17l8 3" },
  };
  const clone = (v) => JSON.parse(JSON.stringify(v));
  // A medida que se ajusta na tela, antes de aplicar
  const VALUE = { fillet: ["r", "Raio"], chamfer: ["d", "Distância"], shell: ["t", "Espessura"], thread: ["depth", "Profundidade"] };
  const SIZES = [3, 4, 5, 6, 8, 10];
  // Furo liso (Shift sobre "Furo com rosca"): diâmetro da broca para abrir a rosca de cada M
  const DRILL = { 3: 2.5, 4: 3.3, 5: 4.2, 6: 5, 8: 6.8, 10: 8.5 };
  const HOLE_ICON = "M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0zM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0z";
  const BOLT_ICON = "M7 3h10v5H7zM9 8h6v13H9zM9 11l6 2M9 15l6 2";
  const ROUND_ICON = "M7 20V10a5 5 0 0 1 10 0v10M4 20h16";
  const PLAIN_VARIANT = {
    fillet: { Shift: ["fullfillet", "Filete completo", ROUND_ICON] },
    thread: { Shift: ["hole", "Furo", HOLE_ICON], Control: ["bolt", "Rosca externa", BOLT_ICON] },
  };
  // Tabela de roscas: [nome, diâmetro, passo] em mm. Passo 0: o normal da métrica
  const STANDARDS = [
    ["Métrica (ISO)", [2, 2.5, 3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 24].map((m) => [`M${String(m).replace(".", ",")}`, m, 0])],
    ["Métrica fina (ISO)", [[8, 1], [10, 1.25], [10, 1], [12, 1.5], [12, 1.25], [16, 1.5], [20, 1.5], [24, 2]].map(([m, p]) => [`M${m} × ${String(p).replace(".", ",")}`, m, p])],
    ["UNC (polegada)", [["#4-40", 2.845, 0.635], ["#6-32", 3.505, 0.794], ["#8-32", 4.166, 0.794], ["#10-24", 4.826, 1.058], ["1/4-20", 6.35, 1.27], ["5/16-18", 7.938, 1.411], ["3/8-16", 9.525, 1.588], ["1/2-13", 12.7, 1.954]]],
    ["UNF (polegada)", [["#10-32", 4.826, 0.794], ["1/4-28", 6.35, 0.907], ["5/16-24", 7.938, 1.058], ["3/8-24", 9.525, 1.058], ["1/2-20", 12.7, 1.27]]],
  ];
  const sizeKey = (m, pitch) => `${m}|${pitch || 0}`;
  const holeName = (tool) => (tool.plain ? "Furo" : "Rosca");
  const stepName = (tool) => (tool.external ? "Rosca externa" : tool.plain ? "Furo" : KINDS.thread.label);
  const radiusOf = (tool, m) => (!tool.plain ? m : !tool.pitch && DRILL[m] ? DRILL[m] : m - (tool.pitch || m * 0.15)) / 2;
  const number = (v) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  const RULER_ICON = "M3 8h18v8H3zM7 8v3M11 8v4M15 8v3";
  // Último clique: o menu que abre em seguida precisa ficar ao alcance do mouse
  let pointer = null;
  window.addEventListener("pointerdown", (e) => { pointer = { x: e.clientX, y: e.clientY, shift: e.shiftKey }; }, true);

  // Comprimentos de parafuso mais usados de cada rosca (série ISO 4762 / DIN 912), em mm
  const LENGTHS = {
    3: [5, 6, 8, 10, 12, 16, 20, 25], 4: [6, 8, 10, 12, 16, 20, 25, 30], 5: [8, 10, 12, 16, 20, 25, 30, 40],
    6: [10, 12, 16, 20, 25, 30, 40, 50], 8: [12, 16, 20, 25, 30, 40, 50, 60], 10: [16, 20, 25, 30, 40, 50, 60, 80],
  };

  // Botão dos menus da rosca: o texto em cima e, embaixo, um parafuso com a grossura do M.
  // `body` é o tamanho do corpo no desenho (no menu de comprimentos, proporcional ao comprimento)
  const screwIcon = (m, text = `M${m}`, body = 11.1) => {
    const width = m * 0.8, left = 12 - width / 2, right = 12 + width / 2, head = width + 3.6;
    const end = 12.5 + body;
    const threads = [15.2, 17.2, 19.2, 21.2].filter((y) => y < end - 0.8).map((y) => `M${left - 0.5} ${y + 0.5}L${right + 0.5} ${y - 0.7}`).join("");
    return `<text x="12" y="7" text-anchor="middle" font-size="7.5" font-weight="700" fill="currentColor">${text}</text>`
      + `<g fill="currentColor"><rect x="${12 - head / 2}" y="9.5" width="${head}" height="3" rx="0.8"/>`
      + `<path opacity="0.45" d="M${left} 12.5h${width}v${body - 1.6}L12 ${end} ${left} ${end - 1.6}z"/></g>`
      + `<path d="${threads}" stroke="currentColor" stroke-width="0.9" stroke-linecap="round" fill="none"/>`;
  };
  const read = (text) => parseFloat(String(text).replace(",", "."));

  Object.assign(window.Model3DStudio, {
    REFINE_KINDS: KINDS,
    // Botão direito numa peça que não está selecionada: o alvo é só o vértice, a aresta ou a face.
    // Devolve false quando não há elemento ali
    openElementMenu(x, y) {
      const found = this.view.elementAt(x, y);
      const f = found && this.model.features.find((i) => i.id === found.id);
      if (!f || this.selection.includes(f.id) || this.isFreeForm?.(f)) return false;
      if (this.selection.length) this.select(null);
      const face = found.kind === "face";
      const exact = !this.isFacets(f);
      const sheet = this.isSurface(f); // superfície aberta: sem acabamentos de sólido
      const existing = this.findMeasure(f.id, found);
      const items = [
        ...(exact ? [["measure", existing ? "Remover medida" : "Medir", RULER_ICON]] : []),
        ...(exact && !sheet ? Object.entries(KINDS).filter(([kind]) => face || kind !== "shell").map(([kind, k]) => [kind, k.label, k.icon]) : []),
        ...(face ? [["sketch", "Esboçar nesta face", "M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"]] : []),
        ...(face && exact ? [["thicken", "Engrossar", this.SOLID_ICONS.thicken]] : []),
        ...(face && exact && !sheet ? [["faceops", "Editar face", this.SOLID_ICONS.faceops]] : []),
        ...(exact && found.kind !== "vertex" ? [["surfaceops", "Superfície", this.SOLID_ICONS.surfaces]] : []),
        ["construct", "Construção (plano, eixo, ponto)", this.SOLID_ICONS.construct],
      ];
      if (!items.length) return false;
      items.variants = PLAIN_VARIANT;
      // O menu abre ao lado do ponteiro, para não cobrir o elemento escolhido
      const side = x + 250 < window.innerWidth ? 125 : -125;
      this.openRadial(x + side, y, items, (action) => {
        if (action === "sketch") return this.startSketch(found);
        if (action === "thicken") return this.startOperation("thicken", { id: f.id, face: found });
        if (action === "faceops") return this.openFaceMenu(f.id, found, x, y);
        if (action === "surfaceops") return this.openSurfaceElementMenu(f.id, found, x + side, y, () => this.openElementMenu(x, y));
        if (action === "construct") return this.openConstructMenu(x + side, y, found, () => this.openElementMenu(x, y));
        if (action === "fullfillet") return this.startOperation("fullfillet", { id: f.id, face: face ? found : null });
        if (action === "measure") return this.toggleMeasure(f.id, found);
        this.startRefine(action, f.id, true); // veio de uma face, aresta ou vértice: só ele fica destacado
        this.refinePick({ element: () => found }); // já entra com o elemento escolhido
      }, undefined, false, "element");
      // O elemento fica marcado enquanto o menu está aberto
      this.view.setMarks([found.ref]);
      this.elementMarked = true;
      return true;
    },

    /* ---------------- medidas fixas ---------------- */
    findMeasure(id, { kind, ref }) {
      const same = (a, b) => !a || !b || a.every((v, i) => Math.abs(v - b[i]) < 0.01);
      return (this.model.measures || []).find((m) => m.id === id && m.kind === kind && same(m.at, ref.at) && same(m.dir, ref.dir));
    },

    toggleMeasure(id, found) {
      const existing = this.findMeasure(id, found);
      if (existing) return this.removeMeasure(existing);
      (this.model.measures ||= []).push({ id, kind: found.kind, at: found.ref.at, dir: found.ref.dir || null });
      this.save();
      this.updateMeasures();
    },

    removeMeasure(measure) {
      this.model.measures = (this.model.measures || []).filter((m) => m !== measure);
      this.save();
      this.updateMeasures();
    },

    // Os valores vêm do motor (exatos) e são refeitos quando a peça muda; o lugar vem da malha na tela
    async updateMeasures() {
      if (!this.view) return;
      const model = this.model;
      const round = (this.measureRound = (this.measureRound || 0) + 1);
      const cache = (this.measureCache ||= new Map());
      const items = [];
      const busy = this.sketch || this.tool?.type === "refine";
      for (const m of busy ? [] : model.measures || []) {
        const f = model.features.find((i) => i.id === m.id);
        if (!f || !this.isShown(f)) continue;
        const key = JSON.stringify([f.type, f.params, !!f.mirror, f.children, m.kind, m.at, m.dir]);
        if (!cache.has(key)) {
          const request = this.call("measure", { feature: f, meshes: this.meshesFor([f]), kind: m.kind, ref: { at: m.at, dir: m.dir } });
          cache.set(key, request.catch(() => null));
          if (cache.size > 200) cache.delete(cache.keys().next().value);
        }
        const value = await cache.get(key);
        if (round !== this.measureRound || model !== this.model) return;
        const list = m.kind === "edge" ? { edges: [m] } : m.kind === "face" ? { faces: [m] } : { corners: [m] };
        const [spot] = this.view.restoreRefs(f.id, list);
        if (!value || !spot) continue;
        const item = { remove: () => this.removeMeasure(m), lines: [], texts: [] };
        // Arco do ângulo entre duas arestas que saem de um canto (reflexo: passa por fora)
        const angle = (corner, u, v, degrees, radius, reflex) => {
          const at = (t) => {
            const mix = u.map((x, i) => x * (1 - t) + v[i] * t);
            const length = (Math.hypot(...mix) || 1) * (reflex ? -1 : 1);
            return corner.map((c, i) => c + (mix[i] / length) * radius);
          };
          const arc = [];
          for (let i = 0; i < 12; i++) arc.push(at(i / 12), at((i + 1) / 12));
          if (reflex) arc.push(corner.map((c, i) => c + u[i] * radius), at(0), at(1), corner.map((c, i) => c + v[i] * radius));
          item.lines.push(arc);
          item.texts.push({ at: at(0.5), text: `${number(reflex ? 360 - degrees : degrees)}°` });
        };
        if (m.kind === "edge") {
          const points = spot.points.map((p) => p.toArray());
          item.lines.push(points);
          item.texts.push({ at: points[Math.floor(points.length / 4) * 2], text: `${number(value.length)} mm` });
          // Aresta reta tem um segmento só: o valor fica no meio dele
          if (points.length === 2) item.texts[0].at = points[0].map((v, i) => (v + points[1][i]) / 2);
        } else if (m.kind === "face") {
          item.face = spot.face.map((p) => p.toArray());
          // O valor da área fica no meio do maior triângulo: sempre dentro da face e longe dos cantos
          const at = this.view.roomiest(item.face);
          item.texts.push({ at, text: `${number(value.area)} mm²` });
          for (const side of value.sides) item.texts.push({ at: this.view.worldPoint(f.id, side.middle), text: `${number(side.length)} mm` });
          for (const c of value.corners) {
            const corner = this.view.worldPoint(f.id, c.point);
            const u = this.view.worldDirection(f.id, c.a), v = this.view.worldDirection(f.id, c.b);
            // Se a bissetriz cai fora da face, o canto é reentrante (mais de 180 graus)
            const probe = corner.map((x, i) => x + (u[i] + v[i]) * 0.1);
            const reflex = c.degrees < 179 && !this.view.onTriangles(item.face, probe);
            angle(corner, u, v, c.degrees, 3, reflex);
          }
        } else {
          const corner = spot.point.toArray();
          const radius = Math.max(2, Math.min(8, (this.view.bounds(f.id)?.max[2] - this.view.bounds(f.id)?.min[2]) / 4 || 4));
          for (const { degrees, a, b } of value.angles) {
            const u = this.view.worldDirection(f.id, a), v = this.view.worldDirection(f.id, b);
            angle(corner, u, v, degrees, radius, false);
            item.lines.push([corner, corner.map((c, i) => c + u[i] * radius)], [corner, corner.map((c, i) => c + v[i] * radius)]);
          }
        }
        items.push(item);
      }
      if (round === this.measureRound) this.view.setMeasures(items);
    },

    // Submenu de uma face: o que dá para fazer com ela
    openFaceMenu(id, found, x, y) {
      const items = ["presspull", "offsetface", "replaceface", "deleteface", "draft", "splitface"].map((kind) => [kind, this.SOLID_OPS[kind].label, this.SOLID_ICONS[kind]]);
      const side = x + 250 < window.innerWidth ? 125 : -125;
      this.openRadial(x + side, y, items, (kind) => this.startOperation(kind, { id, face: found }), undefined, false, undefined, { back: () => this.openElementMenu(x, y) });
    },

    openRefineKinds(id, x, y) {
      const f = this.model.features.find((i) => i.id === id);
      if (this.isFacets(f)) return this.openMeshMenu(id, x, y);
      const sheet = this.isSurface(f);
      const items = sheet ? [["trim", "Aparar superfície", this.SOLID_ICONS.trim]] : Object.entries(KINDS).map(([kind, k]) => [kind, k.label, k.icon]);
      if (!sheet) items.push(["splitbody", "Dividir corpo", this.SOLID_ICONS.splitbody], ...(f?.children?.length ? [["patternfeature", "Repetir recurso", this.SOLID_ICONS.patternfeature]] : []));
      items.push(["continuity", "Continuidade", this.SOLID_ICONS.continuity]);
      if (!sheet) items.variants = PLAIN_VARIANT;
      this.openRadial(x, y, items, (kind) => (KINDS[kind] || kind === "hole" || kind === "bolt" ? this.startRefine(kind, id) : this.startOperation(kind, { id })));
    },

    startRefine(kind, id, element) {
      const plain = kind === "hole"; // o furo liso é o mesmo passo, sem os filetes
      const external = kind === "bolt"; // a rosca externa também
      if (plain || external) kind = "thread";
      const f = this.model.features.find((i) => i.id === id);
      if (!f) return;
      if (this.holing.has(id)) return showToast("Espere o furo desta peça terminar.", "info");
      if (this.isFacets(f)) return showToast("Esta peça é só triângulos: use Modificar › Converter em sólido antes dos acabamentos.", "info");
      const hint = {
        fillet: "Clique em arestas, vértices ou faces · roda do mouse ou digite o valor · Enter aplica · Esc cancela",
        chamfer: "Clique em arestas, vértices ou faces · roda do mouse ou digite o valor · Enter aplica · Esc cancela",
        shell: "Clique nas faces que ficarão abertas · Enter aplica · Esc cancela",
        thread: "Clique na face, aresta ou vértice onde vai o centro do furo · Esc cancela",
      }[kind];
      this.selection = [id];
      this.refresh();
      this.setTool({ type: "refine", kind, id, plain, external, hint: external ? "Clique na ponta redonda do pino onde a rosca começa · Esc cancela" : hint, picks: new Map(), value: VALUE[kind] && KINDS[kind].params[VALUE[kind][0]] });
      if (element) { this.tool.element = true; this.refresh(); }
      if (kind !== "thread") this.openRefineBox();
    },

    refineLabel(f) {
      return f?.params?.external ? "rosca externa" : f?.params?.plain ? "furo" : KINDS[f?.type]?.label.toLowerCase() || null;
    },

    // Reabre um acabamento já aplicado (path: ids até o passo), mostrando a forma de antes dele
    async editRefine(path) {
      const node = this.resolve(path);
      if (!KINDS[node?.type]) return;
      const top = this.model.features.find((f) => f.id === path[0]);
      if (this.holing.has(top.id)) return showToast("Espere o furo desta peça terminar.", "info");
      this.childPath = null;
      this.selection = [top.id];
      this.refresh();
      const p = node.params;
      const hint = p.external ? "Clique em outra ponta redonda para mover a rosca · Enter aplica · Esc cancela"
        : node.type === "thread" ? "Clique em outro ponto para mover o furo · Enter aplica · Esc cancela"
        : "Clique para marcar ou desmarcar · roda do mouse ou digite o valor · Enter aplica · Esc cancela";
      const tool = { type: "refine", kind: node.type, id: top.id, path, hint, picks: new Map(), value: p[VALUE[node.type][0]], end: p.r2 || 0, swap: !!p.swap };
      if (node.type === "thread") Object.assign(tool, { holes: clone(p.holes || []), plain: !!p.plain, external: !!p.external, pitch: p.pitch || 0, head: p.head || "", fit: p.fit || "", m: p.m, spot: { at: p.at, normal: p.normal } });
      this.setTool(tool);
      const base = clone(node.children[0]);
      const data = await this.call("mesh", { feature: base, meshes: this.meshesFor([base]) });
      if (this.tool !== tool) return;
      const world = this.worldOf(path);
      this.view.setGeometry(top.id, data);
      this.view.place({ ...base, id: top.id, position: world.position, rotation: world.rotation, visible: true, hole: false }, false);
      for (const ref of this.view.restoreRefs(top.id, p)) tool.picks.set(ref.key, ref);
      this.view.setMarks([...tool.picks.values()]);
      if (tool.spot) tool.spotArrow = this.view.spotArrow(top.id, tool.spot.at, tool.spot.normal);
      this.openRefineBox();
      this.previewRefine();
    },

    /* ---------------- valor com prévia ---------------- */
    // Um só lugar para mudar o valor: caixa, roda do mouse e seta passam por aqui
    setRefineValue(value) {
      const tool = this.tool;
      if (tool?.type !== "refine" || !(value > 0)) return;
      tool.value = value;
      const input = this.refineBox?.box.querySelector("input");
      if (input && document.activeElement !== input) input.value = String(value).replace(".", ",");
      this.updateRefineArrow();
      this.previewRefine();
    },

    // Fundo do furo destacado: na profundidade sendo ajustada ou no comprimento apontado no menu
    updateDepthMark(menu) {
      const tool = this.tool;
      const thread = tool?.type === "refine" && tool.kind === "thread";
      const arrow = thread && (menu?.arrow || (this.refineBox && tool.spotArrow));
      this.view?.setDepthMark(arrow ? { id: tool.id, ...arrow, radius: radiusOf(tool, menu?.m || tool.m), depth: menu?.depth || tool.value } : null);
    },

    // A seta fica na última escolha feita
    updateRefineArrow() {
      const tool = this.tool;
      const last = tool?.type === "refine" && this.refineBox ? [...tool.picks.values()].at(-1) : null;
      if (last && last.arrow === undefined) last.arrow = this.view.refArrow(tool.id, last);
      const arrow = tool?.kind === "thread" && this.refineBox ? tool.spotArrow : last?.arrow;
      this.view?.setArrow(arrow ? { ...arrow, value: tool.value, onChange: (value) => this.setRefineValue(value) } : null);
      this.updateDepthMark();
      this.placeRefineBox();
    },

    // A caixa fica junto do local da operação (última escolha; sem escolha, o alto da peça) e a
    // acompanha quando a vista muda. Ela vai para o lado oposto ao da seta só o bastante para não a cobrir
    placeRefineBox() {
      const tool = this.tool, box = this.refineBox?.box;
      if (tool?.type !== "refine" || !box) return;
      const inward = tool.kind === "thread" && !!tool.spotArrow; // a caixa fica fora da peça, oposta à seta
      const arrow = inward ? tool.spotArrow : [...tool.picks.values()].at(-1)?.arrow;
      const bounds = arrow ? null : this.view.bounds(tool.id);
      if (!arrow && !bounds) return;
      const point = arrow?.point || [0, 1, 2].map((i) => (i === 2 ? bounds.max[2] : (bounds.min[i] + bounds.max[i]) / 2));
      const area = this.view.el.getBoundingClientRect();
      const [x, y] = this.view.worldScreen(point);
      let dx = 0, dy = -1;
      if (arrow) {
        const [tx, ty] = this.view.worldScreen(point.map((v, i) => v + arrow.dir[i]));
        const length = Math.hypot(tx - x, ty - y);
        if (length > 0.5) { dx = (tx - x) / length; dy = (ty - y) / length; }
        if (inward) { dx = -dx; dy = -dy; }
      }
      const w = box.offsetWidth, h = box.offsetHeight;
      const reach = 70 + Math.abs(dx) * (w / 2) + Math.abs(dy) * (h / 2);
      const clamp = (v, max) => Math.max(8, Math.min(max - 8, v));
      box.classList.add("anchored");
      box.style.left = `${Math.round(clamp(x - area.left + dx * reach - w / 2, area.width - w))}px`;
      box.style.top = `${Math.round(clamp(y - area.top + dy * reach - h / 2, area.height - h))}px`;
    },

    openRefineBox() {
      const tool = this.tool;
      const [, label] = VALUE[tool.kind];
      const box = document.createElement("div");
      box.className = "m3d-value";
      box.innerHTML = `<label>${label}<input class="m3d-field" type="text" inputmode="decimal" value="${tool.value}"> mm</label>
        ${tool.kind === "fillet" ? `<label title="Raio na outra ponta das arestas; vazio deixa o raio igual">até<input class="m3d-field" data-end type="text" inputmode="decimal" value="${tool.end || ""}" placeholder="igual"> mm</label>
        <button type="button" class="m3d-btn" data-swap title="Trocar as pontas">⇆</button>` : ""}
        ${tool.kind === "thread" ? `<select class="m3d-field" data-size aria-label="Rosca" title="Tabela de roscas">${STANDARDS.map(([group, list]) => `<optgroup label="${group}">${list.map(([name, m, pitch]) => `<option value="${sizeKey(m, pitch)}"${sizeKey(m, pitch) === sizeKey(tool.m, tool.pitch) ? " selected" : ""}>${name}</option>`).join("")}</optgroup>`).join("")}</select>` : ""}
        ${tool.kind === "thread" && !tool.external ? `<select class="m3d-field" data-head aria-label="Boca do furo" title="Boca do furo, para esconder a cabeça do parafuso"><option value="">Boca reta</option><option value="bore">Rebaixo</option><option value="sink">Escareado</option></select>` : ""}
        ${tool.plain ? `<select class="m3d-field" data-fit aria-label="Diâmetro" title="Diâmetro do furo"><option value="">Para rosquear</option><option value="pass">Passante (folga)</option></select>` : ""}
        <button type="button" class="m3d-btn on" data-ok title="Aplicar (Enter)">✓</button>
        <button type="button" class="m3d-btn" data-no title="Cancelar (Esc)">✕</button>
        <p hidden></p>`;
      const input = box.querySelector("input");
      input.addEventListener("input", () => this.setRefineValue(read(input.value)));
      input.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") this.applyRefine();
        else if (e.key === "Escape") this.setTool(null);
      });
      const end = box.querySelector("[data-end]");
      end?.addEventListener("input", () => {
        const value = read(end.value);
        tool.end = value > 0 ? value : 0;
        this.previewRefine();
      });
      end?.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") this.applyRefine();
        else if (e.key === "Escape") this.setTool(null);
      });
      box.querySelector("[data-swap]")?.addEventListener("click", () => {
        tool.swap = !tool.swap;
        this.previewRefine();
      });
      const [head, fit] = ["[data-head]", "[data-fit]"].map((selector) => box.querySelector(selector));
      if (head) head.value = tool.head || "";
      if (fit) fit.value = tool.fit || "";
      box.querySelector("[data-size]")?.addEventListener("change", (e) => {
        [tool.m, tool.pitch] = e.target.value.split("|").map(Number);
        this.updateDepthMark();
        this.previewRefine();
      });
      head?.addEventListener("change", () => {
        tool.head = head.value;
        // Com a cabeça escondida o parafuso atravessa o furo: ele passa a ter folga
        if (fit && tool.head) fit.value = tool.fit = "pass";
        this.previewRefine();
      });
      fit?.addEventListener("change", () => {
        tool.fit = fit.value;
        this.previewRefine();
      });
      box.querySelector("[data-ok]").addEventListener("click", () => this.applyRefine());
      box.querySelector("[data-no]").addEventListener("click", () => this.setTool(null));
      // A roda ajusta o valor depois da primeira escolha (ou sobre a caixa); Shift ou Ctrl+roda dão zoom
      const wheel = (e) => {
        if (e.ctrlKey || e.shiftKey || tool.applying || !(tool.picks.size || tool.path || tool.spot || box.contains(e.target))) return;
        e.preventDefault();
        e.stopPropagation();
        const step = e.altKey ? 0.1 : 0.5;
        const up = (e.deltaY || e.deltaX) < 0;
        input.blur();
        this.setRefineValue(Math.max(0.001, Math.round((tool.value + (up ? step : -step)) * 1000) / 1000));
      };
      const view = this.view.el;
      view.addEventListener("wheel", wheel, { capture: true, passive: false });
      view.appendChild(box);
      this.refineBox = { box, remove: () => { view.removeEventListener("wheel", wheel, { capture: true }); box.remove(); } };
      this.updateRefineArrow();
      this.view.setFrameHook(() => this.placeRefineBox());
    },

    clearRefine() {
      this.stopPlacing();
      this.view?.setHoleCursor(null);
      this.view?.setHoleMarks?.();
      if (this.refineBox) this.view?.setFrameHook(null);
      this.refineBox?.remove();
      this.refineBox = null;
      this.view?.setPreview(null);
      this.view?.setArrow(null);
      this.view?.setDepthMark(null);
      // Editando, a cena estava com a forma de antes: volta a calcular a peça como ela é
      if (this.tool?.path) {
        this.meshKeys.delete(this.tool.id);
        const tool = this.tool;
        this.tool = null;
        if (this.view) this.syncScene();
        this.tool = tool;
      }
    },

    refineParams(tool, extra) {
      const chosen = [...tool.picks.values()];
      const picks = chosen.filter((ref) => !ref.corner).map(({ at, dir }) => ({ at, dir }));
      const params = { ...KINDS[tool.kind].params, ...extra };
      if (tool.value) params[VALUE[tool.kind][0]] = tool.value;
      if (tool.kind === "fillet") {
        delete params.r2;
        delete params.swap;
        if (tool.end > 0) Object.assign(params, { r2: tool.end }, tool.swap && { swap: true });
      }
      if (tool.kind === "shell") params.faces = picks;
      else if (tool.kind === "thread") {
        if (tool.spot) Object.assign(params, { m: tool.m, at: tool.spot.at, normal: tool.spot.normal });
        if (tool.plain) params.plain = true;
        if (tool.external) params.external = true;
        for (const key of ["pitch", "head", "fit"]) {
          if (tool[key]) params[key] = tool[key];
          else delete params[key];
        }
        const holes = (tool.holes || []).filter((h) => !h.id || h.id === tool.id);
        if (holes.length) params.holes = holes.map(({ m, at, normal }) => ({ m, at, normal }));
      } else {
        params.edges = chosen.length ? picks : null; // nada escolhido: todas as arestas
        params.corners = chosen.filter((ref) => ref.corner).map(({ at }) => ({ at }));
      }
      return params;
    },

    // O passo que seria criado com as escolhas e o valor atuais
    refineFeature(tool, extra) {
      const target = this.model.features.find((i) => i.id === tool.id);
      const kind = KINDS[tool.kind];
      const label = tool.kind === "thread" ? stepName(tool) : kind.label;
      let n = 1;
      while (this.model.features.some((f) => f.name === `${label} ${n}`)) n++;
      return {
        id: this.uid("f"), type: tool.kind, name: `${label} ${n}`, params: this.refineParams(tool, extra),
        position: target.position, rotation: target.rotation, visible: true, hole: target.hole, folder: target.folder,
        children: [{ ...clone(target), position: [0, 0, 0], rotation: [0, 0, 0], visible: true, hole: false, folder: undefined }],
      };
    },

    async applyEdit() {
      const tool = this.tool;
      if (tool.kind === "shell" && !tool.picks.size) return showToast("Escolha pelo menos uma face para abrir.", "info");
      const params = this.refineParams(tool);
      const top = clone(this.model.features.find((f) => f.id === tool.id));
      this.resolve(tool.path, [top]).params = params;
      if (tool.applying) return;
      tool.applying = true;
      let data;
      const bar = tool.kind === "thread" && tool.path.length === 1 && params.at ? this.showSpotBar(top.id, params.at, params.depth / (params.m * 0.16), tool.plain, params.holes) : null;
      if (bar) this.bars.set(top.id, bar);
      try {
        // O furo liso é rápido demais para se ver o carregamento: ele fica na tela um instante
        const seenBar = bar && tool.plain && new Promise((done) => setTimeout(done, 600));
        data = await this.call("mesh", { feature: top, meshes: this.meshesFor([top]) });
        await seenBar;
      } catch (e) {
        tool.applying = false;
        return showToast(`Não foi possível aplicar: ${e.message}`, "error");
      } finally {
        bar?.end();
      }
      if (this.tool !== tool) return;
      const seen = tool.picks.size > 0 || tool.kind !== "shell";
      this.setTool(null);
      this.commitSmooth(top.id, top.id, seen, data, () => this.change((list) => { this.resolve(tool.path, list).params = params; }));
    },

    // Calcula uma prévia por vez; mudanças no meio do caminho pedem outra em seguida
    async previewRefine() {
      const tool = this.tool;
      if (tool?.type !== "refine" || !this.refineBox) return;
      if (tool.busy) return (tool.again = true);
      tool.busy = true;
      do {
        tool.again = false;
        let data = null, problem = "";
        const on = tool.id;
        if (tool.picks.size || tool.spot || (tool.path && tool.kind !== "shell")) {
          try {
            // Editando, a prévia é o próprio passo sobre a forma de antes
            const draft = tool.kind === "thread" ? { preview: true } : undefined;
            const feature = tool.path ? { ...clone(this.resolve(tool.path)), params: { ...this.refineParams(tool), ...draft } } : this.refineFeature(tool, draft);
            data = await this.call("mesh", { feature, meshes: this.meshesFor([feature]) });
          } catch (e) {
            problem = `${e.message[0].toUpperCase()}${e.message.slice(1)}.`;
          }
        }
        if (this.tool !== tool) return;
        if (tool.id !== on) { tool.again = true; continue; } // o furo mudou de peça no meio do cálculo
        this.view.setPreview(tool.id, data);
        const note = this.refineBox.box.querySelector("p");
        note.textContent = problem;
        note.hidden = !problem;
      } while (tool.again);
      tool.busy = false;
    },

    refinePick(hit) {
      const tool = this.tool;
      const found = hit?.element?.();
      if (!found || found.id !== tool.id) return;
      if (tool.kind === "thread") {
        if (tool.external) return this.pickBolt(found);
        if (!tool.path) return this.openThreadMenu(found);
        // Movendo um furo já feito, o ímã vale igual (Shift+clique solta)
        const spot = (pointer && this.view.placeAt(tool.id, { clientX: pointer.x, clientY: pointer.y }, pointer.shift)) || found;
        tool.spot = { at: spot.at, normal: spot.localNormal };
        tool.spotArrow = this.view.spotArrow(tool.id, spot.at, spot.localNormal);
        this.updateRefineArrow();
        return this.previewRefine();
      }
      let chosen = [];
      if (tool.kind === "shell") chosen = found.kind === "face" ? [found.ref] : [];
      else if (found.kind === "edge") chosen = [found.ref];
      else if (found.kind === "vertex") chosen = [found.ref]; // só aquele canto
      else if (found.kind === "face") chosen = found.edges;
      if (!chosen.length) return;
      // Clicar de novo desmarca (numa face, desmarca se todas as arestas dela já estavam)
      const remove = chosen.every((ref) => tool.picks.has(ref.key));
      for (const ref of chosen) remove ? tool.picks.delete(ref.key) : tool.picks.set(ref.key, ref);
      this.view.setMarks([...tool.picks.values()]);
      this.updateRefineArrow();
      this.previewRefine();
    },

    // Rosca externa: o motor diz o diâmetro e o centro da ponta clicada; a rosca sai no maior M que cabe
    async pickBolt(found) {
      const tool = this.tool;
      const base = clone(tool.path ? this.resolve(tool.path).children[0] : this.model.features.find((f) => f.id === tool.id));
      Object.assign(base, { position: [0, 0, 0], rotation: [0, 0, 0] });
      let pin = null;
      try {
        pin = await this.call("pin", { feature: base, meshes: this.meshesFor([base]), at: found.at, normal: found.localNormal });
      } catch (e) { console.error(e); }
      if (this.tool !== tool) return;
      const fits = pin && STANDARDS[0][1].filter(([, m]) => m <= pin.diameter + 0.01).at(-1);
      if (!fits) return showToast(pin ? `O pino de ${number(pin.diameter)} mm é fino demais para rosca.` : "Clique na ponta redonda de um pino.", "info");
      // Mantém o tamanho escolhido se ele couber
      if (!tool.m || tool.m > pin.diameter + 0.01) Object.assign(tool, { m: fits[1], pitch: 0 });
      Object.assign(tool, { spot: { at: pin.at, normal: found.localNormal }, spotArrow: this.view.spotArrow(tool.id, pin.at, found.localNormal) });
      tool.hint = `Pino de ${number(pin.diameter)} mm · comprimento: arraste a seta, use a roda ou digite · Enter aplica · Esc cancela`;
      this.showHint();
      if (this.refineBox) {
        this.refineBox.box.querySelector("[data-size]").value = sizeKey(tool.m, tool.pitch);
        this.updateRefineArrow();
      } else this.openRefineBox();
      this.previewRefine();
    },

    openRefineMenu(x, y) {
      const tool = this.tool;
      if (tool.placing) return;
      if (tool.kind === "thread" && !tool.path && !tool.spot) return this.setTool(null);
      this.openRadial(x, y, [
        ["apply", tool.picks.size ? "Aplicar no que foi escolhido" : tool.kind === "shell" ? "Aplicar" : "Aplicar em todas as arestas", "M5 13l4 4L19 7"],
        ["cancel", "Cancelar", "M6 6l12 12M18 6L6 18"],
      ], (choice) => (choice === "apply" ? this.applyRefine() : this.setTool(null)));
    },

    // Ponto ao lado da peça inteira, na altura do furo: um menu ali não a cobre
    besidePart(spot) {
      const r = this.view.el.getBoundingClientRect();
      const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => this.view.screenAt(spot.id, [i & 1, (i >> 1) & 1, (i >> 2) & 1])).filter(Boolean);
      const on = this.view.screenAt(spot.id, spot.at);
      let x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (on && corners.length) {
        const left = r.left + Math.min(...corners.map((c) => c.x)) - 128, right = r.left + Math.max(...corners.map((c) => c.x)) + 128;
        const fits = (v) => v - 112 >= r.left && v + 112 <= r.right;
        const [near, far] = pointer && pointer.x < r.left + on.x - 5 ? [left, right] : [right, left];
        x = fits(near) || !fits(far) ? near : far;
        y = r.top + on.y;
      }
      return [x, y];
    },

    // Os menus da rosca abrem ao lado da peça inteira, para não a cobrir. Se isso os deixar longe do
    // mouse, eles só passam a se fechar por distância depois que o mouse chegar perto
    openThreadMenu(spot) {
      this.stopPlacing();
      const [x, y] = this.besidePart(spot);
      this.openRadial(x, y, [3, 4, 5, 6, 8, 10].map((m) => [String(m), this.tool?.plain ? `Furo M${m} · ⌀ ${number(DRILL[m])} mm` : `Rosca M${m}`, screwIcon(m)]),
        (m) => this.placeThread(spot, Number(m)));
      const menu = document.getElementById("m3d-context-menu");
      if (!menu) return;
      menu.dataset.far = "1";
      // Segurar um tamanho e arrastar: o círculo sai do menu e é solto onde o furo vai
      const held = new AbortController();
      menu.addEventListener("pointerdown", (down) => {
        const hovered = () => menu.querySelector('[data-item-id][data-hovered="true"]:not([data-item-id="hub"])')?.dataset.itemId;
        const m = Number(down.target.closest("[data-item-id]")?.dataset.itemId || hovered());
        if (down.button !== 0 || !m) return;
        down.target.releasePointerCapture?.(down.pointerId);
        const move = (e) => {
          if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 8) return;
          stop();
          this.closeRadial(true);
          this.placeThread(spot, m, e);
        };
        const stop = () => {
          window.removeEventListener("pointermove", move, true);
          window.removeEventListener("pointerup", stop, true);
        };
        window.addEventListener("pointermove", move, true);
        window.addEventListener("pointerup", stop, true);
      }, { signal: held.signal });
    },

    // Posicionar o furo: o círculo segue o mouse sobre a peça (Shift solta do ímã). Clicar, ou soltar
    // depois de arrastar, fixa o local e abre o menu de comprimentos. `dragging`: evento do arraste
    placeThread(start, m, dragging) {
      const tool = this.tool;
      if (tool?.type !== "refine" || tool.kind !== "thread") return;
      this.stopPlacing();
      const stop = new AbortController(), { signal } = stop;
      const el = this.view.el;
      let last = null, spot = null, down = dragging ? { x: -99, y: -99 } : null;
      // O furo vai na peça que estiver sob o mouse, não só naquela onde a ferramenta começou
      const aim = (e, free) => {
        const hit = this.view.faceAt(e.clientX, e.clientY);
        return this.view.placeAt(hit && this.canHole(hit.id) ? hit.id : tool.id, e, free);
      };
      const show = () => {
        const found = last && aim(last, last.shiftKey);
        spot = found || null;
        const first = !last && this.view.spotArrow(start.id, start.at, start.localNormal);
        const at = found ? { point: found.point, normal: found.normal, snap: found.snap }
          : first ? { point: first.point, normal: first.dir.map((v) => -v), snap: "centro" } : null;
        this.view.setHoleCursor(at && { ...at, radius: radiusOf(tool, m) });
        this.showHint(`Posicione o furo M${m}${found?.snap ? ` · preso: ${found.snap}` : ""} · clique para fixar · com Ctrl, marca e escolhe outro (em qualquer peça) · botão direito encerra as marcas · Shift solta do ímã · Esc cancela`);
      };
      const over = (e) => el.contains(e.target) && e.target.tagName === "CANVAS";
      tool.placing = stop;
      this.view.setPickMode({});
      this.view.setArrow(null);
      this.view.setDepthMark(null);
      window.addEventListener("pointermove", (e) => {
        last = { clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey };
        show();
      }, { capture: true, signal });
      for (const type of ["keydown", "keyup"]) {
        window.addEventListener(type, (e) => {
          if (e.key !== "Shift" || !last) return;
          last.shiftKey = type === "keydown";
          show();
        }, { signal });
      }
      // Sobre a peça, o botão esquerdo posiciona; fora dela continua girando a vista
      el.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || !over(e) || !aim(e, e.shiftKey)) return;
        e.stopPropagation();
        down = { x: e.clientX, y: e.clientY };
      }, { capture: true, signal });
      window.addEventListener("pointerup", (e) => {
        if (e.button !== 0 || !down) return;
        down = null;
        const found = over(e) && aim(e, e.shiftKey);
        if (!found) return;
        e.stopPropagation(); // este clique é do posicionamento, não uma nova escolha na cena
        this.moveTool(found.id);
        this.stopPlacing();
        // Ctrl ao soltar: este furo fica marcado e o menu volta para o próximo
        if (e.ctrlKey || e.metaKey) {
          (tool.holes ||= []).push({ id: found.id, m, at: found.at, normal: found.localNormal, point: found.point, facing: found.normal });
          this.view.setHoleMarks(tool.holes.map((h) => ({ point: h.point, normal: h.facing, radius: radiusOf(tool, h.m) })));
          return this.openThreadMenu(found);
        }
        const [x, y] = this.besidePart(found);
        this.openThreadLengths(found, m, x, y);
        const menu = document.getElementById("m3d-context-menu");
        if (menu) menu.dataset.far = "1";
        this.view.setHoleCursor({ point: found.point, normal: found.normal, radius: radiusOf(tool, m), snap: found.snap });
        // O círculo fica no lugar escolhido até o comprimento ser apontado
        const gone = new MutationObserver(() => {
          if (!menu?.dataset.closing) return;
          gone.disconnect();
          this.view.setHoleCursor(null);
        });
        if (menu) gone.observe(menu, { attributes: true, attributeFilter: ["data-closing"] });
      }, { capture: true, signal });
      if (dragging) last = { clientX: dragging.clientX, clientY: dragging.clientY, shiftKey: dragging.shiftKey };
      show();
    },

    // Botão direito com furos marcados: não vem mais nenhum (Ctrl sem querer). O último marcado vira o
    // furo final e abre o menu de profundidade
    finishMarks() {
      const tool = this.tool;
      if (tool?.type !== "refine" || tool.kind !== "thread" || tool.path || tool.spot || !tool.holes?.length) return false;
      const menu = document.getElementById("m3d-context-menu");
      if (menu && !menu.dataset.closing && menu.querySelector('[data-item-id^="L"]')) return true; // já está aberto
      const mark = tool.holes.at(-1);
      this.stopPlacing();
      this.closeRadial(true);
      const spot = { id: mark.id, at: mark.at, localNormal: mark.normal, point: mark.point, normal: mark.facing, mark };
      this.openThreadLengths(spot, mark.m, ...this.besidePart(spot));
      const lengths = document.getElementById("m3d-context-menu");
      if (lengths) lengths.dataset.far = "1";
      return true;
    },

    canHole(id) {
      const f = this.model.features.find((i) => i.id === id);
      return !!f && !this.isFlat(f) && !this.isFacets(f) && !this.holing.has(id);
    },

    // A ferramenta de furo passa para outra peça (os furos marcados nas anteriores continuam guardados)
    moveTool(id) {
      const tool = this.tool;
      if (tool.path || id === tool.id) return;
      Object.assign(tool, { id, spot: null, spotArrow: null });
      this.view.setPreview(null);
      this.view.setArrow(null);
      this.view.setDepthMark(null);
    },

    stopPlacing() {
      const tool = this.tool;
      if (!tool?.placing) return;
      tool.placing.abort();
      tool.placing = null;
      this.view?.setHoleCursor(null);
      this.view?.setPickMode({ only: tool.id, dot: true });
      this.showHint();
    },

    // Depois da rosca, o comprimento do parafuso: ele vira a profundidade, que ainda pode ser ajustada
    openThreadLengths(spot, m, x, y) {
      const list = LENGTHS[m];
      this.openRadial(x, y, list.map((length, i) => [`L${length}`, `${holeName(this.tool)} M${m} · ${length} mm`, screwIcon(m, `${length}`, 3.6 + i)]),
        (id) => this.setThreadSpot(spot, m, Number(id.slice(1))), undefined, false, undefined, { back: () => this.openThreadMenu(spot) });
      // Apontar um comprimento já mostra onde o furo vai parar
      const menu = document.getElementById("m3d-context-menu");
      if (!menu) return;
      const arrow = this.view.spotArrow(spot.id, spot.at, spot.localNormal);
      const watch = new MutationObserver(() => {
        if (menu.dataset.closing) {
          watch.disconnect();
          return this.updateDepthMark();
        }
        const id = menu.querySelector('[data-item-id^="L"][data-hovered="true"]')?.dataset.itemId;
        this.updateDepthMark(id && { arrow, m, depth: Number(id.slice(1)) });
      });
      watch.observe(menu, { subtree: true, attributes: true, attributeFilter: ["data-hovered", "data-open", "data-closing"] });
    },

    // Escolhida a rosca, a profundidade se ajusta como a medida do chanfro: seta, roda ou digitando
    setThreadSpot(found, m, depth) {
      const tool = this.tool;
      if (tool?.type !== "refine" || tool.kind !== "thread") return;
      if (depth) tool.value = depth;
      if (found.mark) tool.holes = tool.holes.filter((h) => h !== found.mark); // o marcado virou o furo principal
      if (m !== tool.m) tool.pitch = 0;
      this.moveTool(found.id);
      // A prévia mostra os furos marcados desta peça; os das outras continuam desenhados
      this.view.setHoleMarks((tool.holes || []).filter((h) => h.id !== tool.id).map((h) => ({ point: h.point, normal: h.facing, radius: radiusOf(tool, h.m) })));
      Object.assign(tool, { m, spot: { at: found.at, normal: found.localNormal }, spotArrow: this.view.spotArrow(tool.id, found.at, found.localNormal) });
      tool.hint = "Profundidade: arraste a seta, use a roda do mouse ou digite · Enter aplica · Esc cancela";
      this.showHint();
      if (this.refineBox) {
        this.refineBox.box.querySelector("[data-size]").value = sizeKey(m, tool.pitch);
        this.refineBox.box.querySelector("input").value = String(tool.value).replace(".", ",");
        this.updateRefineArrow();
      } else this.openRefineBox();
      this.previewRefine();
    },

    // Indicador circular preso ao ponto do furo enquanto o motor gera a rosca. O motor avisa a etapa;
    // dentro dela o avanço é estimado pelo tempo
    showSpotBar(id, at, turns, plain, holes = []) {
      // Furos da mesma peça saem de um cálculo só: um indicador em cada, todos avançando juntos
      const spots = [at, ...holes.map((h) => h.at)], count = spots.length;
      const boxes = spots.map(() => {
        const box = document.createElement("div");
        box.className = count > 1 ? "m3d-spot small" : "m3d-spot";
        box.setAttribute("role", "progressbar");
        box.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="45"/><circle cx="50" cy="50" r="45" pathLength="100"/></svg><b></b><em></em>`;
        this.view.el.appendChild(box);
        return box;
      });
      // Gerando, a caixa e a seta saem da frente do indicador
      if (this.refineBox) {
        this.refineBox.box.style.display = "none";
        this.view.setArrow(null);
      }
      // Tempos medidos numa M6 de 10 mm (10 voltas); mais voltas, mais demora
      const slow = 0.5 + turns / 20;
      const stages = { wait: ["Preparando", 0, 12, 1000 * slow], "thread-ridge": ["Abrindo os filetes", 12, 28, 1200 * slow], "thread-core": ["Furando o miolo", 28, 94, 5500 * slow], "thread-mesh": ["Finalizando", 94, 98, 300] };
      if (plain) stages.wait = ["Furando", 0, 98, 600];
      // Vários furos: um só avanço do começo ao fim
      if (count > 1) stages.wait = [`${count} juntos`, 0, 97, (plain ? 400 : 8000 * slow) * count];
      let [label, from, to, ms] = stages.wait, since = performance.now(), value = 0, frame = 0;
      // A posição segue o desenho da cena; o anel, o relógio
      const unfollow = this.view.follow(() => {
        boxes.forEach((box, i) => {
          const point = this.view.screenAt(id, spots[i]);
          if (point) box.style.translate = `${point.x}px ${point.y}px`;
        });
      });
      const draw = () => {
        value = Math.max(value, from + (to - from) * Math.min(1, (performance.now() - since) / ms)); // nunca volta
        for (const box of boxes) {
          box.querySelector("b").textContent = label;
          box.querySelector("em").textContent = `${Math.floor(value)}%`;
          box.querySelector("circle + circle").style.strokeDasharray = `${value} 100`;
          box.setAttribute("aria-valuenow", Math.floor(value));
        }
        frame = requestAnimationFrame(draw);
      };
      draw();
      const spot = {
        stage: (name) => { if (stages[name]) { [label, from, to, ms] = stages[name]; since = performance.now(); } },
        end: () => {
          cancelAnimationFrame(frame);
          unfollow();
          boxes.forEach((box) => box.remove());
        },
      };
      return spot;
    },

    async applyRefine(extra) {
      const tool = this.tool;
      if (tool?.type !== "refine") return;
      if (tool.path) return this.applyEdit();
      if (tool.kind === "thread" && !tool.spot) return showToast("Escolha o local do furo.", "info");
      if (tool.kind === "shell" && !tool.picks.size) return showToast("Escolha pelo menos uma face para abrir.", "info");
      const kind = KINDS[tool.kind];
      const target = this.model.features.find((i) => i.id === tool.id);
      const feature = this.refineFeature(tool, extra);
      if (tool.applying) return;
      if (tool.kind === "thread") {
        // Furos marcados em outras peças viram um passo em cada uma, todos calculados ao mesmo tempo
        const jobs = [[tool, target, feature]];
        for (const id of new Set((tool.holes || []).map((h) => h.id))) {
          if (!id || id === tool.id || !this.canHole(id)) continue;
          const [first, ...rest] = tool.holes.filter((h) => h.id === id);
          const part = { ...tool, id, m: first.m, spot: { at: first.at, normal: first.normal }, holes: rest };
          jobs.push([part, this.model.features.find((f) => f.id === id), this.refineFeature(part, extra)]);
        }
        return jobs.forEach((job) => this.applyHole(...job));
      }
      tool.applying = true;
      let data;
      try {
        // Confere antes de mexer no modelo: raio grande demais não vira um passo quebrado.
        // A prévia fica na tela enquanto isso
        data = await this.call("mesh", { feature, meshes: this.meshesFor([feature]) });
      } catch (e) {
        if (this.tool === tool) this.setTool(null);
        return showToast(`Não foi possível aplicar ${kind.label.toLowerCase()}: ${e.message}`, "error");
      }
      if (this.tool !== tool) return;
      const seen = tool.picks.size > 0 || !!tool.spot;
      this.setTool(null);
      if (!tool.element) this.selection = [feature.id];
      this.commitSmooth(target.id, feature.id, seen, data,
        () => this.change((list) => list.splice(list.findIndex((f) => f.id === target.id), 1, feature)));
    },

    // Furo: a ferramenta fecha na hora e o cálculo segue em segundo plano, com o indicador na peça.
    // Dá para furar outras peças enquanto isso
    async applyHole(tool, target, feature) {
      const model = this.model;
      const shape = (f) => JSON.stringify([f.type, f.params, f.children, !!f.mirror]);
      const before = shape(target);
      this.holing.add(target.id);
      this.setTool(null);
      const bar = this.showSpotBar(target.id, feature.params.at, feature.params.depth / (feature.params.m * 0.16), tool.plain, feature.params.holes);
      this.bars.set(feature.id, bar);
      let data;
      try {
        const seenBar = tool.plain && new Promise((done) => setTimeout(done, 600));
        data = await this.call("mesh", { feature, meshes: this.meshesFor([feature]) });
        await seenBar;
      } catch (e) {
        if (!e.cancelled) showToast(`Não foi possível ${tool.external ? "rosquear" : "furar"} "${target.name}": ${e.message}`, "error");
        return;
      } finally {
        bar.end();
        this.bars.delete(feature.id);
        this.holing.delete(target.id);
      }
      const now = this.model === model && this.model.features.find((f) => f.id === target.id);
      if (!now) return;
      if (shape(now) !== before) return showToast(`"${now.name}" mudou durante o cálculo: faça o furo de novo.`, "warning");
      // O que pode ter mudado sem mexer na forma vem da peça como está agora
      Object.assign(feature, { position: now.position, rotation: now.rotation, hole: now.hole, folder: now.folder });
      let n = 1;
      const label = stepName(tool);
      while (this.model.features.some((f) => f.name === `${label} ${n}`)) n++;
      feature.name = `${label} ${n}`;
      if (this.selection.includes(now.id)) this.selection = this.selection.map((id) => (id === now.id ? feature.id : id));
      this.commitSmooth(now.id, feature.id, false, data,
        () => this.change((list) => list.splice(list.findIndex((f) => f.id === now.id), 1, feature)));
    },

    // Troca a forma antiga pela nova: a antiga se desfaz por cima da nova, já pronta.
    // Se a prévia estava na tela (seen), a antiga já parte quase transparente, como era vista
    commitSmooth(from, to, seen, data, commit) {
      this.view?.dissolve?.(from, seen ? 0.12 : 1);
      this.ready = { id: to, data };
      try {
        commit();
        this.refresh();
      } finally {
        this.ready = null;
      }
    },
  });

  document.addEventListener("keydown", (e) => {
    const studio = window.Model3DStudio;
    if (e.key !== "Enter" || studio.tool?.type !== "refine" || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    // Com o menu aberto (medida da rosca, comprimento) ou em outro módulo, o Enter não é da ferramenta
    if (APP.activeTab !== "model3d" || document.querySelector("#m3d-context-menu:not([data-closing])")) return;
    e.preventDefault();
    studio.applyRefine();
  });
})();
