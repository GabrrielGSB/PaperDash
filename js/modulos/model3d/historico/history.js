// Histórico da Modelagem 3D, completa o window.Model3DStudio:
// - linha do tempo (embaixo): cada mudança vira um passo; dá para voltar a qualquer ponto sem apagar os
//   seguintes, e fazer algo diferente ali abre outro ramo, que se troca na barra ou na janela de ramos;
// - versões do arquivo: retratos do modelo com número e descrição, para abrir ou restaurar.
(() => {
  const LISTS = ["features", "joints"];
  const LOOK = ["visible", "folder", "hideCotas"]; // mostrar e organizar não são passos da peça
  const BRANCHING = "paperdash-model3d-branching"; // "off" volta a inserir na linha única
  const LIMIT = 400; // passos guardados; os mais antigos viram o ponto de partida
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const stateOf = (model) => ({ features: model.features, joints: model.joints || [] });

  // O que mudou de um estado para o outro, item por item e campo por campo
  const diff = (a, b) => {
    const ops = [];
    for (const list of LISTS) {
      const before = new Map((a[list] || []).map((i) => [i.id, i]));
      const after = new Set((b[list] || []).map((i) => i.id));
      // Do excluído fica onde estava e de que peças ele veio: serve para refazer os passos depois de uma mudança
      const chain = (item) => (item.children ? [item.children[0].id, ...chain(item.children[0])] : []);
      for (const [id, old] of before) if (!after.has(id)) ops.push({ list, id, remove: true, ...(list === "features" && { was: { position: old.position, rotation: old.rotation, chain: chain(old) } }) });
      (b[list] || []).forEach((item, index) => {
        const old = before.get(item.id);
        if (!old) return ops.push({ list, id: item.id, index, add: clone(item) });
        const set = {}, unset = [], params = {}, dropped = [];
        for (const key of new Set([...Object.keys(old), ...Object.keys(item)])) {
          if (LOOK.includes(key) || same(old[key], item[key])) continue;
          if (key === "params" && old.params && item.params) {
            for (const p of new Set([...Object.keys(old.params), ...Object.keys(item.params)])) {
              if (same(old.params[p], item.params[p])) continue;
              if (item.params[p] === undefined) dropped.push(p);
              else params[p] = clone(item.params[p]);
            }
          } else if (item[key] === undefined) unset.push(key);
          else set[key] = clone(item[key]);
        }
        if (Object.keys(set).length || unset.length || Object.keys(params).length || dropped.length) ops.push({ list, id: item.id, set, unset, params, dropped });
      });
    }
    return ops;
  };

  // Aplica um passo; o que depende de um item que não existe mais é ignorado
  const apply = (state, ops) => {
    for (const op of ops) {
      const items = state[op.list];
      const at = items.findIndex((i) => i.id === op.id);
      if (op.remove) { if (at >= 0) items.splice(at, 1); continue; }
      if (op.add) { if (at < 0) items.splice(Math.min(op.index, items.length), 0, clone(op.add)); continue; }
      if (at < 0) continue;
      const item = items[at];
      Object.assign(item, clone(op.set));
      op.unset.forEach((key) => delete item[key]);
      if (item.params) {
        Object.assign(item.params, clone(op.params));
        op.dropped.forEach((key) => delete item.params[key]);
      }
    }
    return state;
  };

  const ICONS = {
    box: "M12 3l8 4.5v9L12 21l-8-4.500v-9zM12 12l8-4.500M12 12L4 7.500M12 12v9",
    cylinder: "M5 6c0-4 14-4 14 0s-14 4-14 0v12c0 4 14 4 14 0V6",
    sphere: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12c2 4 16 4 18 0",
    cone: "M12 3l7 15c0 4-14 4-14 0zM5 18c0-3 14-3 14 0",
    torus: "M12 6c12 0 12 12 0 12S0 6 12 6zM9 11c1 2 5 2 6 0",
    sketch: "M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3",
    extrude: "M5 15l7 4 7-4-7-4zM12 11V3M9 6l3-3 3 3",
    revolve: "M12 3v18M7 7c-5 2-5 8 0 10M17 7c5 2 5 8 0 10",
    sweep: "M5 19c0-9 4-13 14-13M5 16a3 3 0 1 0 .01 0M19 3v6",
    loft: "M5 19h14M8 5h8M5 19L8 5M19 19L16 5M12 5v14",
    pipe: "M4 8h9a7 7 0 0 1 7 7v5M4 12h9a3 3 0 0 1 3 3v5M4 8v4M16 20h4",
    standard: "M12 3l7 4v6l-7 4-7-4V7zM12 7a3 3 0 1 0 .01 0M12 17v4",
    coil: "M6 6c0 2 12 2 12 0s-12-2-12 0M6 11c0 3 12 3 12 0M6 16c0 3 12 3 12 0",
    rib: "M4 20h16M4 20V4M4 7l13 13",
    web: "M4 6h16v14H4zM4 13h16M12 6v14",
    emboss: "M3 17h18M7 17v-4h10v4M10 13V8h4v5",
    thicken: "M4 9c5-4 11-4 16 0M4 15c5-4 11-4 16 0M4 9v6M20 9v6",
    fill: "M4 4h11v11H4zM9 9h11v11H9z",
    fullfillet: "M7 20V10a5 5 0 0 1 10 0v10M4 20h16",
    presspull: "M4 17h16v4H4zM12 14V3M8 7l4-4 4 4",
    offsetface: "M4 8h16M4 16h16M12 14V10M9 12l3-3 3 3",
    replaceface: "M4 18h16M4 9l16-5M12 15v-4M9 13l3-3 3 3",
    deleteface: "M4 4h16v16H4zM9 9l6 6M15 9l-6 6",
    draft: "M7 4h10l4 16H3zM12 4v16",
    split: "M3 6h7v12H3zM14 6h7v12h-7zM12 3v18",
    splitface: "M4 4h16v16H4zM4 14l16-4",
    pattern: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 17h6M17 14v6",
    surface: "M3 17c4-8 8 4 12-4s5-5 6-6M3 21c4-8 8 4 12-4s5-5 6-6",
    mesh: "M4 20L12 4l8 16zM8 12h8",
    meshrepair: "M4 20L12 4l8 16zM12 10v4M10 12h4",
    meshreduce: "M3 19L12 4l9 15zM12 19l-4.500-7.500h9z",
    meshremesh: "M4 19h16L12 5zM8 12h8M12 19l-4-7M12 19l4-7",
    meshpart: "M3 18l5-11 4 11zM14 18l4-11 3 11zM12.500 4v3",
    meshsolid: "M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9M4 16.500l8-4.500",
    form: "M4 15c0-6 3-10 8-10s8 4 8 10c-4 4-12 4-16 0zM4 15c4-3 12-3 16 0M12 5c-3 4-3 9 0 13",
    group: "M4 4h10v10H4zM10 10h10v10H10z",
    move: "M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3",
    rotate: "M20 4v6h-6M19.500 10a8 8 0 1 0-1.500 7",
    size: "M3 8h18v8H3zM7 8v3M11 8v4M15 8v3",
    rename: "M4 7V5h16v2M12 5v14M9 19h6",
    remove: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
    joint: "M9 15l6-6M8 11l-3 3a4 4 0 0 0 5 5l3-3M16 13l3-3a4 4 0 0 0-5-5l-3 3",
    edit: "M12 3l9 9-9 9-9-9z",
    center: "M12 2v6M9 5.5l3 3 3-3M12 22v-6M9 18.5l3-3 3 3M2 12h6M5.5 9l3 3-3 3M22 12h-6M18.5 9l-3 3 3 3M12 12h.01", // setas para o meio
    thread: "M5 3h14v4H5zM9 7v11l3 3 3-3V7M9 11.5l6-2M9 15l6-2M9.500 18.300l5.500-1.800", // parafuso
    hole: "M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0zM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0z",
  };
  // Furo com rosca: vale também para passos gravados antes de o ícone existir
  const kindOf = (step) => {
    const made = step.ops?.find((op) => op.list === "features" && op.add?.type === "thread")?.add;
    return made ? (made.params.plain ? "hole" : "thread") : step.kind;
  };
  // Dia e hora de um passo. Montar o formato a cada passo levava mais que desenhar a barra
  const clock = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }), moments = new Map();
  const whenOf = (at) => {
    if (!moments.has(at)) {
      if (moments.size > 5000) moments.clear();
      const date = new Date(at);
      moments.set(at, Number.isNaN(date.getTime()) ? "Invalid Date" : clock.format(date));
    }
    return moments.get(at);
  };
  const icon = (kind) => `<svg width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[kind] || ICONS.edit}"/></svg>`;

  const FORK = '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16M7 13c0-4 10-3 10-8M17 5v0M7 4v0M7 20v0"/></svg>';
  // Quantos passos iniciais duas sequências têm em comum
  const shared = (a, b) => { let k = 0; while (k < a.length && k < b.length && a[k] === b[k]) k++; return k; };

  // Nome e ícone do passo a partir do que ele mudou
  const describe = (ops, before) => {
    const old = (op) => before[op.list].find((i) => i.id === op.id);
    const parts = ops.filter((op) => op.list === "features");
    const added = parts.filter((op) => op.add), removed = parts.filter((op) => op.remove), changed = parts.filter((op) => !op.add && !op.remove);
    const many = (list, name) => (list.length === 1 ? name(list[0]) : `${list.length} peças`);
    if (!parts.length) {
      const kinds = { group: "grupo rígido", link: "vínculo", contact: "contato" }, op = ops[0], type = op.add?.type || before[op.list].find((i) => i.id === op.id)?.type;
      return { label: `${op.add ? "Criar" : op.remove ? "Remover" : "Editar"} ${kinds[type] || "junta"}`, kind: "joint" };
    }
    if (added.length) {
      const item = added[0].add;
      const kind = ICONS[item.type] ? item.type : item.children ? "group" : "edit";
      // Um passo em cima de uma peça só (furo, filete…) leva o nome dele
      if (removed.length === 1 && item.children?.[0].id === removed[0].id) return { label: item.name, kind };
      if (removed.length && item.children) return { label: `${item.name} (${removed.length} peças)`, kind };
      if (removed.length) return { label: "Substituir peças", kind: "edit" };
      return { label: added.length > 1 ? `Criar ${added.length} peças` : `Criar ${item.name}`, kind };
    }
    if (removed.length) return { label: `Excluir ${many(removed, (op) => old(op)?.name)}`, kind: "remove" };
    const keys = new Set(changed.flatMap((op) => [...Object.keys(op.set), ...Object.keys(op.params).map((k) => `params.${k}`)]));
    const who = many(changed, (op) => old(op)?.name);
    if (keys.has("params.loops")) return { label: `Editar esboço de ${who}`, kind: "sketch" };
    if (keys.has("params.cage")) return { label: `Editar forma de ${who}`, kind: "form" };
    if (keys.has("params.solid")) return { label: changed.some((op) => op.params.solid) ? `Converter ${who}` : `${who} de volta a forma livre`, kind: "form" };
    if ([...keys].some((k) => k.startsWith("params."))) return { label: `Medidas de ${who}`, kind: changed.every((op) => old(op)?.type === "thread") ? (changed.every((op) => old(op).params.plain) ? "hole" : "thread") : "size" };
    if (keys.has("rotation")) return { label: `Girar ${who}`, kind: "rotate" };
    if (keys.has("position")) return { label: `Mover ${who}`, kind: "move" };
    if (keys.has("name")) return { label: `Renomear ${who}`, kind: "rename" };
    return { label: `Editar ${who}`, kind: "edit" };
  };

  Object.assign(window.Model3DStudio, {
    historyTools: { diff, apply, stateOf },
    stepPool: new Map(), // id → passo, para o desfazer voltar a linha do tempo sem copiá-la inteira

    branching() { return localStorage.getItem(BRANCHING) !== "off"; },

    // Os ramos já criados ficam guardados: voltam a aparecer ao ligar de novo
    toggleBranching() {
      localStorage.setItem(BRANCHING, this.branching() ? "off" : "on");
      this.syncBranching();
      this.refresh();
    },

    syncBranching() {
      this.root?.querySelector('[data-act="branching"]')?.setAttribute("aria-checked", String(this.branching()));
    },

    /* Um passo em cima de uma peça guarda a peça de antes, que já está no passo anterior. Em vez de outra cópia, aponta para a mesma:
       100 passos em sequência ocupavam 100 cópias, cada uma maior, e gravar o modelo travava a tela. O arquivo exportado não muda.
       O que está num passo nunca é alterado no lugar: quem usa faz uma cópia */
    shareSteps(ops) {
      const line = this.model.timeline;
      if (!line) return;
      const share = (item) => item.children?.forEach((child) => {
        let past = null;
        for (let i = line.steps.length - 1; i >= 0 && !past; i--) past = line.steps[i].ops?.find((op) => op.add?.id === child.id)?.add;
        for (const key of ["params", "children"]) if (past?.[key] && child[key] && same(past[key], child[key])) child[key] = past[key];
        if (!past?.children || child.children !== past.children) share(child);
      });
      ops.forEach((op) => op.list === "features" && op.add && share(op.add));
    },

    newStep(ops, before) {
      this.shareSteps(ops);
      return { id: this.uid("h"), at: new Date().toISOString(), ...describe(ops, before), ...this.naming, ops };
    },

    // Modelo que ainda não tinha linha do tempo: cada peça que já existe vira um passo de criação
    timeline(state = stateOf(this.model)) {
      if (!this.model.timeline) {
        const base = { features: [], joints: [] };
        const built = { features: [], joints: [] };
        const steps = [];
        for (const list of LISTS) {
          // Cada passo só acrescenta uma peça: não precisa comparar com todas as anteriores
          for (const item of state[list]) {
            steps.push(this.newStep([{ list, id: item.id, index: built[list].length, add: clone(item) }], built));
            built[list].push(item);
          }
        }
        this.model.timeline = { base, steps, marker: steps.length, look: {} };
      }
      const line = this.model.timeline;
      line.branches ||= [];
      line.stash ||= {};
      [...line.steps, ...Object.values(line.stash)].forEach((step) => this.stepPool.set(step.id, step));
      return line;
    },

    // Refaz o modelo até o passo `count`, a partir das formas atuais (parametric.js); anota os passos
    // suprimidos e os que perderam a base
    replay(count) {
      const line = this.timeline(), fold = this.foldTo(line, count);
      const state = structuredClone(fold.state), status = new Map(fold.status);
      for (const step of line.steps.slice(count)) if (step.off) status.set(step.id, "off");
      this.applyFeatureExpressions?.(state.features);
      this.stepStatus = status;
      return state;
    },

    /* O modelo refeito até um passo, guardado para a próxima vez: cada mudança confere a linha inteira, e refazê-la toda vez pesava em
       peças com muitos passos. Vale enquanto os passos forem os mesmos objetos (um passo mudado é sempre outro). De tantos em tantos
       fica um retrato, para voltar atrás sem recomeçar do zero */
    fold: null, // { model, base, steps, state, status, marks: [{ count, state, status }] }
    foldTo(line, count) {
      const EVERY = 20, steps = line.steps.slice(0, count), base = JSON.stringify(line.base);
      let fold = this.fold;
      if (fold?.model !== this.model || fold.base !== base) fold = this.fold = { model: this.model, base, steps: [], state: clone(line.base), status: new Map(), marks: [] };
      const equal = (seen, step) => seen.step === step && seen.ops === step.ops && seen.off === step.off;
      let same = 0;
      while (same < steps.length && same < fold.steps.length && equal(fold.steps[same], steps[same])) same++;
      if (same < fold.steps.length) {
        fold.marks = fold.marks.filter((m) => m.count <= same);
        const from = fold.marks.at(-1) || { count: 0, state: line.base, status: new Map() };
        Object.assign(fold, { steps: fold.steps.slice(0, from.count), state: structuredClone(from.state), status: new Map(from.status) });
      }
      for (const step of steps.slice(fold.steps.length)) {
        if (step.off) fold.status.set(step.id, "off");
        else if (!this.applyStep(fold.state, step)) fold.status.set(step.id, "broken");
        fold.steps.push({ step, ops: step.ops, off: step.off });
        if (fold.steps.length % EVERY === 0) fold.marks.push({ count: fold.steps.length, state: structuredClone(fold.state), status: new Map(fold.status) });
      }
      return fold;
    },
    // O primeiro passo virou ponto de partida: o que já foi refeito continua valendo
    foldShift(first) {
      const fold = this.fold;
      if (fold?.model !== this.model || fold.steps[0]?.step !== first) return void (this.fold = null);
      fold.steps.shift();
      fold.status.delete(first.id);
      fold.marks = fold.marks.map((m) => ({ ...m, count: m.count - 1 })).filter((m) => m.count > 0);
      fold.marks.forEach((m) => m.status.delete(first.id));
    },

    // Passos de um ramo (sem ramo, os da linha atual)
    branchIds(id) {
      const line = this.timeline();
      this.syncBranch();
      return line.branches.find((r) => r.id === id)?.ids || line.steps.map((s) => s.id);
    },

    // O modelo antes e depois do passo `index` de uma sequência, sem mexer no que está aberto
    stepStates(ids, index) {
      const line = this.timeline();
      const step = this.stepPool.get(ids[index]);
      if (!step) return null;
      const before = clone(line.base);
      for (const id of ids.slice(0, index)) {
        const earlier = this.stepPool.get(id);
        if (earlier && !earlier.off) this.applyStep(before, earlier);
      }
      const after = clone(before);
      this.applyStep(after, step);
      const branch = line.branches.find((r) => r.ids === ids)?.name;
      return { step, before, after, branch };
    },

    // Põe um passo no ponto em que a linha está. Feito pelo usuário no meio dela, abre outro ramo
    insertStep(ops, before, fork = false) {
      if (!ops.length) return;
      const line = this.model.timeline;
      if (fork && this.branching() && line.marker < line.steps.length) {
        // Igual ao passo seguinte: é só andar para a frente
        if (same(ops, line.steps[line.marker].ops)) { line.marker++; return; }
        if (this.forkLine(ops)) return;
      }
      const step = this.newStep(ops, before);
      this.stepPool.set(step.id, step);
      line.steps.splice(line.marker, 0, step);
      line.marker++;
      // Os passos mais antigos só viram ponto de partida se forem comuns a todos os ramos
      while (line.steps.length > LIMIT && line.marker > 0 && line.branches.every((r) => r.id === line.branch || r.ids[0] === line.steps[0].id)) {
        const first = line.steps.shift();
        if (!first.off) this.applyStep(line.base, first);
        this.foldShift(first);
        line.branches.forEach((r) => { if (r.ids[0] === first.id) r.ids.shift(); });
        line.marker--;
        if (this.fold) this.fold.base = null; // o ponto de partida mudou: a comparação é refeita abaixo
      }
      if (this.fold && this.fold.base === null) this.fold.base = JSON.stringify(line.base);
      this.syncBranch();
    },

    syncBranch() {
      const line = this.model.timeline;
      const current = line.branches.find((r) => r.id === line.branch);
      if (current) current.ids = line.steps.map((s) => s.id);
    },

    // Guarda à parte os passos dos ramos que não estão no atual
    tidyStash() {
      const line = this.model.timeline;
      const here = new Set(line.steps.map((s) => s.id));
      line.stash = {};
      for (const branch of line.branches) {
        for (const id of branch.ids) if (!here.has(id) && this.stepPool.has(id)) line.stash[id] = this.stepPool.get(id);
      }
    },

    useBranch(id) {
      const line = this.model.timeline;
      this.syncBranch();
      const branch = line.branches.find((r) => r.id === id);
      line.steps = branch.ids.map((step) => this.stepPool.get(step)).filter(Boolean);
      line.branch = id;
      this.tidyStash();
    },

    // Prepara o ramo novo a partir do marcador; devolve true quando já existia um com essa mesma ação
    forkLine(ops) {
      const line = this.model.timeline;
      const prefix = line.steps.slice(0, line.marker).map((s) => s.id);
      this.syncBranch();
      const twin = line.branches.find((r) => r.id !== line.branch && shared(r.ids, prefix) === prefix.length
        && same(this.stepPool.get(r.ids[prefix.length])?.ops, ops));
      if (twin) {
        this.useBranch(twin.id);
        line.marker++;
        return true;
      }
      const create = (ids) => {
        const n = Math.max(0, ...line.branches.map((r) => r.n)) + 1;
        const branch = { id: this.uid("b"), n, name: `Ramo ${n}`, ids };
        line.branches.push(branch);
        return branch;
      };
      if (!line.branches.length) line.branch = create(line.steps.map((s) => s.id)).id;
      line.branch = create(prefix).id;
      line.steps = line.steps.slice(0, line.marker);
      this.tidyStash();
      return false;
    },

    // Mudanças feitas por fora (colaboração, por exemplo) entram como um passo antes de seguir
    catchUp(state = stateOf(this.model)) {
      const line = this.timeline(state);
      if (this.editingStep) return;
      const expected = this.replay(line.marker);
      this.insertStep(diff(expected, state), expected);
    },

    recordStep(before) {
      // Editando um passo antigo, o que se faz passa a fazer parte dele (gravado ao concluir)
      if (this.editingStep) return;
      this.naming = this.stepNote; // nome e ícone próprios de quem fez a mudança
      this.insertStep(diff(before, stateOf(this.model)), before, true);
      this.naming = null;
    },

    // Posição da linha, leve o bastante para ir no desfazer
    lineRef() {
      const line = this.timeline();
      this.syncBranch();
      return { marker: line.marker, ids: line.steps.map((s) => s.id), branch: line.branch, branches: clone(line.branches), base: clone(line.base) };
    },

    restoreLine(ref) {
      if (!ref || !this.model.timeline) return;
      const steps = ref.ids.map((id) => this.stepPool.get(id)).filter(Boolean);
      Object.assign(this.model.timeline, { steps, marker: Math.min(ref.marker, steps.length), branch: ref.branch, branches: clone(ref.branches || []) });
      if (ref.base) this.model.timeline.base = clone(ref.base);
      this.tidyStash();
    },

    // Volta (ou avança) o modelo até depois do passo `count`
    goToStep(count) {
      if (this.editingStep) return showToast("Conclua a edição do passo primeiro.", "info");
      this.closeSketch?.();
      this.setTool(null);
      this.catchUp();
      const line = this.model.timeline;
      const next = Math.max(0, Math.min(line.steps.length, count));
      if (next !== line.marker) this.showStep(next);
    },

    // Passa para outro ramo (no fim dele, ou depois do passo `count`)
    switchBranch(id, count) {
      if (this.editingStep) return showToast("Conclua a edição do passo primeiro.", "info");
      this.closeSketch?.();
      this.setTool(null);
      this.catchUp();
      const line = this.model.timeline;
      if (!line.branches.some((r) => r.id === id)) return;
      if (id !== line.branch) this.useBranch(id);
      this.showStep(Math.max(0, Math.min(line.steps.length, count ?? line.steps.length)));
    },

    // Qualquer ramo pode sair. Excluir o que está em uso passa para o mais parecido com ele; excluir o
    // único zera o desenho. Os passos comuns a outros ramos continuam neles
    deleteBranch(id) {
      if (this.editingStep) return showToast("Conclua a edição do passo primeiro.", "info");
      this.closeSketch?.();
      this.setTool(null);
      this.catchUp();
      const line = this.model.timeline;
      this.syncBranch();
      const only = !line.branches.length;
      const branch = line.branches.find((r) => r.id === id);
      if (!only && !branch) return;
      const current = only || id === line.branch;
      const question = only ? "Excluir o Ramo 1 e todos os passos? O desenho começa do zero."
        : current ? `Excluir o ${branch.name}, que está em uso, e os passos só dele?`
          : `Excluir o ${branch.name} e os passos só dele?`;
      window.Model3DFiles.confirm(question, () => {
        // O desenho muda: o que havia fica também guardado como versão
        if (current) this.saveVersion(only ? "Antes de excluir o histórico" : `Antes de excluir o ${branch.name}`, true);
        this.undoStack.push(JSON.stringify([this.model.features, this.model.joints || [], this.lineRef()]));
        this.redoStack = [];
        if (only) {
          Object.assign(line, { base: { features: [], joints: [] }, steps: [], marker: 0, look: {}, stash: {} });
          Object.assign(this.model, { features: [], joints: [] });
          this.childPath = null;
          this.selection = [];
        } else {
          const others = line.branches.filter((r) => r.id !== id);
          if (current) {
            const [next] = [...others].sort((a, b) => shared(b.ids, branch.ids) - shared(a.ids, branch.ids) || b.n - a.n);
            this.useBranch(next.id);
            this.showStep(line.steps.length);
          }
          line.branches = others;
          if (others.length < 2) { line.branches = []; delete line.branch; }
          this.tidyStash();
        }
        this.save();
        this.refresh();
      });
    },

    showStep(next) {
      const line = this.model.timeline;
      // Guarda o que está oculto e em pasta, para a peça voltar igual quando a linha avançar
      for (const f of this.model.features) line.look[f.id] = { visible: f.visible, folder: f.folder, hideCotas: f.hideCotas };
      const state = this.replay(next);
      for (const f of state.features) Object.assign(f, line.look[f.id]);
      line.marker = next;
      this.model.features = state.features;
      this.model.joints = state.joints;
      this.childPath = null;
      this.selection = this.selection.filter((id) => state.features.some((f) => f.id === id));
      this.save();
      this.refresh();
    },

    // Onde os outros ramos saem do atual: nº de passos em comum → ramos
    forks() {
      const line = this.timeline();
      this.syncBranch();
      const ids = line.steps.map((s) => s.id), at = new Map();
      for (const branch of this.branching() ? line.branches : []) {
        if (branch.id === line.branch) continue;
        const k = shared(ids, branch.ids);
        at.set(k, [...(at.get(k) || []), branch]);
      }
      return at;
    },

    renderTimeline() {
      const bar = this.root?.querySelector(".m3d-timeline");
      if (!bar) return;
      const line = this.timeline();
      const nav = (to, title, path, off) => `<button type="button" class="m3d-btn" data-go="${to}" title="${title}" aria-label="${title}"${off ? " disabled" : ""}><svg width="13" height="13" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg></button>`;
      const start = line.marker === 0, end = line.marker === line.steps.length;
      const forks = this.forks();
      const current = line.branches.find((r) => r.id === line.branch);
      // Do ramo atual o clique vai ao anterior daquele ponto (e, do primeiro, ao mais novo)
      const fork = (at) => {
        const others = forks.get(at);
        if (!others) return "";
        const to = others.filter((r) => r.n < current.n).at(-1) || others.at(-1);
        const title = escapeHtml(`Aqui há outro caminho: trocar para o ${to.name}`);
        return `<button type="button" class="m3d-fork" data-branch="${to.id}" title="${title}" aria-label="${title}">${FORK}<b>${current.n}/${line.branches.length}</b></button>`;
      };
      const html = `
        ${nav(0, "Ir para o começo", "M5 5h2.500v14H5zM19 5v14l-10-7z", start)}
        ${nav(line.marker - 1, "Voltar um passo", "M17 5v14L6 12z", start)}
        <div class="m3d-steps">
          ${start ? '<span class="m3d-marker" title="Você está aqui"></span>' : ""}
          ${fork(0)}
          ${line.steps.map((step, i) => {
            const state = step.off ? "off" : this.stepStatus.get(step.id);
            const title = escapeHtml(`${i + 1}. ${step.label}${state === "off" ? " (suprimido)" : state === "broken" ? " (sem base)" : ""} · ${whenOf(step.at)}`);
            return `<button type="button" class="m3d-step${i >= line.marker ? " ahead" : ""}${state ? ` ${state}` : ""}" draggable="true" data-go="${i + 1}" title="${title}" aria-label="${title}">${icon(kindOf(step))}</button>${i + 1 === line.marker ? '<span class="m3d-marker" title="Você está aqui"></span>' : ""}${fork(i + 1)}`;
          }).join("")}
          ${line.steps.length ? "" : "<p>Os passos do modelo aparecem aqui.</p>"}
        </div>
        ${nav(line.marker + 1, "Avançar um passo", "M7 5v14l11-7z", end)}
        ${nav(line.steps.length, "Ir para o fim", "M16.500 5H19v14h-2.500zM5 5l10 7-10 7z", end)}
        ${this.branching() ? `<button type="button" class="m3d-btn m3d-dock" data-dock="branches" title="Expandir o histórico: ramos de edição" aria-label="Ramos de edição">${FORK}</button>` : ""}`;
      // Nada mudou na barra: escolher uma peça, por exemplo
      if (this.filled.get(bar) === html && bar.firstChild) return;
      if (bar.firstChild) this.patchHTML(bar, html); else bar.innerHTML = html;
      this.filled.set(bar, html);
      const steps = bar.querySelector(".m3d-steps");
      // O ponto em que se está fica à vista
      const marker = steps.querySelector(".m3d-marker");
      if (marker) {
        const x = marker.offsetLeft - steps.offsetLeft;
        if (x < steps.scrollLeft || x > steps.scrollLeft + steps.clientWidth - 8) steps.scrollLeft = x - steps.clientWidth / 2;
      }
    },

    // Janela de ramos: uma linha por ramo, saindo do ponto em que se separou
    renderBranches() {
      const panel = this.root?.querySelector(".m3d-branches");
      if (!panel) return;
      if (!this.branching()) return panel.classList.add("docked");
      const line = this.timeline();
      this.syncBranch();
      if (!this.windows.branches?.open) return this.fillPanel("branches", "Ramos de edição", "");
      const list = line.branches.length ? line.branches : [{ id: "", name: "Ramo 1", ids: line.steps.map((s) => s.id) }];
      const W = 36, H = 44;
      const x = (col) => 26 + col * W, y = (row) => H / 2 + row * H;
      // Cada ramo sai daquele, anterior a ele, com quem tem mais passos em comum
      const rows = list.map((branch, i) => {
        let parent = -1, start = 0;
        for (let j = 0; j < i; j++) {
          const k = shared(list[j].ids, branch.ids);
          if (parent < 0 || k > start) [parent, start] = [j, k];
        }
        return { branch, parent, start };
      });
      const owner = (row, col) => { while (rows[row].parent >= 0 && col < rows[row].start) row = rows[row].parent; return row; };
      let paths = "", nodes = "";
      rows.forEach(({ branch, parent, start }, i) => {
        const current = branch.id === line.branch || !line.branches.length;
        const cls = current ? ' class="on"' : "";
        if (parent >= 0 && start < branch.ids.length) {
          const from = owner(parent, start - 1);
          paths += `<path${cls} d="M${x(start - 1)} ${y(from)}C${x(start - 1)} ${y(i)} ${x(start - 1)} ${y(i)} ${x(start)} ${y(i)}"/>`;
        }
        if (branch.ids.length > start + 1) paths += `<path${cls} d="M${x(start)} ${y(i)}H${x(branch.ids.length - 1)}"/>`;
        if (parent < 0) paths += `<path${cls} d="M${x(-1) + 14} ${y(i)}H${x(0)}"/>`;
        branch.ids.slice(start).forEach((id, n) => {
          const col = start + n, step = this.stepPool.get(id);
          if (!step) return;
          const here = col + 1 === line.marker && line.steps[col]?.id === id;
          const title = escapeHtml(`${branch.name} · ${col + 1}. ${step.label}`);
          nodes += `<button type="button" class="m3d-node${line.steps[col]?.id === id ? " on" : ""}${here ? " here" : ""}" style="left:${x(col) - 15}px; top:${y(i) - 15}px" data-branch="${branch.id}" data-at="${col + 1}" title="${title}" aria-label="${title}">${icon(kindOf(step))}</button>`;
        });
      });
      const width = x(Math.max(0, ...list.map((r) => r.ids.length - 1))) + 26;
      const scroll = panel.querySelector(".m3d-graph")?.scrollLeft || 0;
      this.fillPanel("branches", "Ramos de edição", line.steps.length ? `
        <div class="m3d-lanes">
          <ul>${list.map((b) => {
            const current = b.id === line.branch || !line.branches.length;
            return `<li data-id="${b.id}"${current ? ' class="on"' : ""}>
              <input class="m3d-field" type="text" maxlength="60" value="${escapeHtml(b.name)}" aria-label="Nome do ramo"${b.id ? "" : " disabled"}>
              ${current ? '<span title="Ramo em uso">●</span>' : '<button type="button" class="m3d-btn" data-b="go" title="Ir para este ramo">Ir</button>'}
              <button type="button" class="m3d-btn" data-b="remove" title="${line.branches.length ? "Excluir este ramo" : "Excluir: o desenho começa do zero"}" aria-label="Excluir ${escapeHtml(b.name)}">✕</button>
            </li>`;
          }).join("")}</ul>
          <div class="m3d-graph">
            <div style="width:${width}px; height:${list.length * H}px">
              <svg width="${width}" height="${list.length * H}" aria-hidden="true">${paths}</svg>${nodes}
            </div>
          </div>
        </div>
        ${line.branches.length ? "" : "<p>Volte a um passo e faça algo diferente para abrir outro ramo.</p>"}` : "<p>Os ramos aparecem depois dos primeiros passos do modelo.</p>");
      const graph = panel.querySelector(".m3d-graph");
      if (graph) graph.scrollLeft = scroll;
    },

    bindBranches(panel) {
      panel.addEventListener("click", (e) => {
        const node = e.target.closest(".m3d-node");
        const id = e.target.closest("li")?.dataset.id;
        const action = e.target.closest("[data-b]")?.dataset.b;
        if (node) {
          if (node.dataset.branch) this.switchBranch(node.dataset.branch, Number(node.dataset.at));
          else this.goToStep(Number(node.dataset.at));
        } else if (action === "go") this.switchBranch(id);
        else if (action === "remove") this.deleteBranch(id);
      });
      panel.addEventListener("change", (e) => {
        const branch = this.timeline().branches.find((r) => r.id === e.target.closest("li")?.dataset.id);
        if (!branch) return;
        branch.name = e.target.value.trim() || `Ramo ${branch.n}`;
        this.save();
        this.refresh();
      });
      panel.addEventListener("keydown", (e) => { if (e.target.matches("input")) e.stopPropagation(); });
    },

    /* ---------------- versões do arquivo ---------------- */
    versions() { return (this.model.versions ||= []); },

    versionData() {
      const { features, joints = [], folders = [], images = {}, animations = [] } = this.model;
      return clone({ features, joints, folders, images, ...(animations.length && { animations }) });
    },

    // Há algo que a última versão não guarda?
    unsaved() {
      const last = this.versions().at(-1);
      return !last || !same(last.data, this.versionData());
    },

    saveVersion(note = "", quiet = false) {
      if (!this.unsaved()) {
        if (!quiet) showToast(`Nada mudou desde a versão ${this.versions().at(-1).n}.`, "info");
        return null;
      }
      const version = {
        id: this.uid("v"), n: (this.versions().at(-1)?.n || 0) + 1, at: new Date().toISOString(),
        note: note.trim(), milestone: false, thumb: this.view?.thumbnail?.() || "", data: this.versionData(),
      };
      this.versions().push(version);
      this.save();
      this.renderVersions();
      if (!quiet) showToast(`Versão ${version.n} salva.`, "success");
      return version;
    },

    // A versão escolhida vira o estado atual; o que havia antes fica guardado como outra versão
    restoreVersion(id) {
      const version = this.versions().find((v) => v.id === id);
      if (!version) return;
      this.closeSketch?.();
      this.setTool(null);
      this.saveVersion(`Antes de restaurar a versão ${version.n}`, true);
      const data = clone(version.data);
      this.selection = [];
      this.childPath = null;
      this.model.folders = data.folders;
      this.model.images = data.images;
      this.changeAnimations?.((list) => list.splice(0, list.length, ...(data.animations || [])));
      this.change((list) => {
        list.splice(0, list.length, ...data.features);
        this.model.joints = data.joints;
      });
      this.save();
      this.refresh();
      this.saveVersion(`Restaurada da versão ${version.n}`, true);
      showToast(`Versão ${version.n} restaurada.`, "success");
    },

    // Abre a versão como um modelo à parte, sem mexer neste
    openVersionCopy(id) {
      const version = this.versions().find((v) => v.id === id);
      if (!version) return;
      const copy = clone(this.model);
      delete copy.versions;
      delete copy.timeline;
      // Como na cópia do gerenciador: não vira uma segunda montagem
      delete copy.assembly;
      delete copy.detachedFrom;
      Object.assign(copy, clone(version.data), { model_id: this.uid("m"), name: this.freeName(`${this.model.name} (V${version.n})`) });
      this.models.push(copy);
      this.persist(copy);
      this.openModel(copy.model_id);
    },

    // Apaga só o retrato guardado; o modelo atual não muda
    deleteVersion(id) {
      const model = this.model;
      const version = this.versions().find((v) => v.id === id);
      if (!version) return;
      window.Model3DFiles.confirm(`Excluir a versão ${version.n}? Isso não pode ser desfeito. O modelo atual não muda.`, () => {
        if (this.model !== model) return;
        model.versions = this.versions().filter((v) => v.id !== id);
        this.save();
        this.renderVersions();
        showToast(`Versão ${version.n} excluída.`, "success");
      });
    },

    // Janela de versões: abre, move e redimensiona como Peças e Propriedades
    renderVersions() {
      const chip = this.root?.querySelector(".m3d-version-n");
      if (!chip) return;
      const last = this.model.versions?.at(-1);
      chip.textContent = last ? `V${last.n}` : "";
      chip.hidden = !last;
      const panel = this.root.querySelector(".m3d-history");
      if (!this.windows.history?.open) return this.fillPanel("history", "Versões", "");
      // O que estava sendo digitado sobrevive ao redesenho
      const draft = panel.querySelector("form input");
      const typed = draft && panel.dataset.model === this.model.model_id ? draft.value : "";
      const focused = document.activeElement === draft;
      panel.dataset.model = this.model.model_id;
      const list = [...this.versions()].reverse();
      this.fillPanel("history", "Versões", `
        <form>
          <input class="m3d-field" type="text" maxlength="2000" placeholder="O que mudou?" aria-label="Descrição da versão" value="${escapeHtml(typed)}">
          <button type="submit" class="m3d-btn" title="Ctrl+S">Salvar versão</button>
        </form>
        <ol>${list.map((v, i) => `
          <li data-id="${v.id}">
            ${v.thumb ? `<img src="${v.thumb}" alt="">` : "<span></span>"}
            <div>
              <p><b>V${v.n}</b>${i === 0 ? " · mais recente" : ""} <small>${new Date(v.at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</small></p>
              <span class="m3d-note" data-text="${escapeHtml(v.note)}"><textarea class="m3d-field" rows="1" maxlength="2000" placeholder="Sem descrição" aria-label="Descrição da versão ${v.n}">${escapeHtml(v.note)}</textarea></span>
              <div>
                <button type="button" class="m3d-btn" data-v="star" aria-pressed="${v.milestone}" aria-label="Marco" title="${v.milestone ? "Tirar o marco" : "Marco: destaca as versões importantes"}"><svg width="14" height="14" viewBox="0 -0.8 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.94 6.26 6.56.8-4.85 4.6 1.27 6.72L12 17.1l-5.92 3.28 1.27-6.72-4.85-4.6 6.56-.8z"/></svg></button>
                <button type="button" class="m3d-btn" data-v="restore" title="O estado atual é guardado antes">Restaurar</button>
                <button type="button" class="m3d-btn" data-v="copy" title="Abre como outro modelo">Abrir cópia</button>
                <button type="button" class="m3d-btn" data-v="delete" aria-label="Excluir a versão ${v.n}" title="Excluir esta versão"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>
              </div>
            </div>
          </li>`).join("")}</ol>
        ${list.length ? "" : "<p>Nenhuma versão ainda. Salve uma para poder voltar a ela depois.</p>"}`);
      if (focused) panel.querySelector("form input").focus();
    },

    bindVersions(panel) {
      panel.addEventListener("submit", (e) => {
        e.preventDefault();
        const input = panel.querySelector("form input"), note = input.value;
        input.value = "";
        if (!this.saveVersion(note)) input.value = note;
      });
      // Guarda a cada tecla, para um redesenho da janela não perder o que está sendo escrito
      panel.addEventListener("input", (e) => {
        const version = this.versions().find((v) => v.id === e.target.closest("li")?.dataset.id);
        if (!version) return;
        version.note = e.target.value;
        e.target.parentElement.dataset.text = e.target.value;
        this.save();
      });
      panel.addEventListener("click", (e) => {
        const action = e.target.closest("[data-v]")?.dataset.v;
        const id = e.target.closest("li")?.dataset.id;
        if (action === "copy") this.openVersionCopy(id);
        else if (action === "restore") this.restoreVersion(id);
        else if (action === "delete") this.deleteVersion(id);
        else if (action === "star") {
          const version = this.versions().find((v) => v.id === id);
          version.milestone = !version.milestone;
          this.save();
          this.renderVersions();
        }
      });
      // Os atalhos da cena não agem enquanto se digita na janela
      panel.addEventListener("keydown", (e) => { if (e.target.matches("input, textarea") && !(e.ctrlKey || e.metaKey)) e.stopPropagation(); });
    },

    bindHistory(root) {
      this.bindVersions(root.querySelector(".m3d-history"));
      this.bindBranches(root.querySelector(".m3d-branches"));
      this.syncBranching();
      const bar = root.querySelector(".m3d-timeline");
      this.bindStepBar(bar);
      // A roda do mouse sobre a barra corre os passos para os lados, sem dar zoom na cena
      bar.addEventListener("wheel", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const steps = bar.querySelector(".m3d-steps");
        if (steps) steps.scrollLeft += (e.deltaY || e.deltaX) * (e.deltaMode === 1 ? 33 : 1);
      }, { passive: false });
      bar.addEventListener("click", (e) => {
        const to = e.target.closest(".m3d-fork");
        if (to) return this.switchBranch(to.dataset.branch);
        const go = e.target.closest("[data-go]");
        if (go && !go.disabled) this.goToStep(Number(go.dataset.go));
      });
    },
  });

  // Ctrl+S salva uma versão do modelo aberto
  document.addEventListener("keydown", (e) => {
    const studio = window.Model3DStudio;
    if (APP.activeTab !== "model3d" || !studio.root?.isConnected || studio.sketch) return;
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== "s") return;
    e.preventDefault();
    e.stopPropagation();
    studio.saveVersion();
  }, true);
})();
