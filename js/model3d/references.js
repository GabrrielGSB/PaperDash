// Referências entre passos: uma medida pode ser uma conta com os parâmetros com nome e com as medidas de
// outras peças ("[Caixa 1].x / 2"). Também a escala de cada eixo. Completa o window.Model3DStudio.
(() => {
  const studio = window.Model3DStudio;
  const round = (v) => Math.round(v * 1000) / 1000 || 0;
  const NUMBER = /^\s*[-+]?\d+([.,]\d+)?\s*$/;
  // "[Nome da peça].medida" ou, sem espaços no nome, "Nome.medida"
  const REFERENCE = /\[([^\]]+)\]\.([\p{L}_][\p{L}\p{N}_]*)|(?<![\p{L}\p{N}_.\]])([\p{L}_][\p{L}\p{N}_]*)\.([\p{L}_][\p{L}\p{N}_]*)/gu;
  const AXES = { px: ["position", 0], py: ["position", 1], pz: ["position", 2], rx: ["rotation", 0], ry: ["rotation", 1], rz: ["rotation", 2] };
  const plain = (name) => name.toLocaleLowerCase("pt-BR").replace(/\s+/g, "");

  // Todas as peças, também as guardadas dentro de acabamentos e grupos
  const every = (list, out = []) => {
    for (const f of list) {
      out.push(f);
      if (f.children) every(f.children, out);
    }
    return out;
  };

  // Uma peça com acabamento é uma pilha: o passo por fora e a original em children[0]. Grupo não
  const stack = (f) => {
    const out = [f];
    while (f.type !== "group" && f.children?.length) out.push((f = f.children[0]));
    return out;
  };

  // Da peça de fora até a procurada, passando pelas que a guardam
  const lineage = (list, target) => {
    for (const f of list) {
      if (f === target) return [f];
      const inside = f.children && lineage(f.children, target);
      if (inside) return [f, ...inside];
    }
    return null;
  };

  const POSE = ["position", "rotation"].flatMap((group) => [0, 1, 2].map((i) => `${group}.${i}`));
  const isPose = (path) => !path.startsWith("params.");

  Object.assign(studio, {
    // Troca cada referência por um nome provisório, para a conta poder ser lida
    prepareFormula(source) {
      const refs = [];
      const text = String(source).replace(REFERENCE, (match, a, b, c, d) => {
        refs.push([(a ?? c).trim(), b ?? d]);
        return `__ref${refs.length - 1}`;
      });
      return { text, refs };
    },

    findReferenced(name, list = this.model.features) {
      const all = every(list);
      return all.find((f) => f.name === name) || all.find((f) => plain(f.name) === plain(name)) || null;
    },

    // Medida de uma peça: parâmetro, posição (px, py, pz), rotação (rx, ry, rz) ou escala (sx, sy, sz)
    referenceValue(name, field, seen = [], list = this.formulaList || this.model.features) {
      const found = this.findReferenced(name, list);
      if (!found) throw new Error(`Não há peça chamada "${name}".`);
      const axis = AXES[field];
      const path = axis ? `${axis[0]}.${axis[1]}` : `params.${field}`;
      const scale = ["sx", "sy", "sz"].includes(field);
      const family = lineage(list, found) || [found];
      // A posição é a da peça inteira: a de fora, quando só há acabamentos no caminho
      const whole = family.slice(0, -1).every((f) => f.type !== "group");
      // Medida que o passo de fora não tem é procurada na peça guardada nele
      const holder = axis ? stack(whole ? family[0] : found).find((f) => f.expr?.[path])
        : scale ? found : stack(found).find((f) => f.expr?.[path] || typeof f.params[field] === "number");
      const target = axis && whole ? family[0] : holder || found;
      const key = `${target.id}:${path}`;
      if (seen.includes(key)) throw new Error(`"${name}.${field}" depende dele mesmo.`);
      if (holder?.expr?.[path]) return this.formulaValue(holder.expr[path], [...seen, key]);
      let value;
      // Corpo dentro de um grupo: a posição no mundo passa pelas transformações de quem o guarda
      if (axis && !whole) value = family.slice(1).reduce((out, f) => ({ ...f, ...this.view?.compose(out, f) }), family[0])[axis[0]][axis[1]];
      else if (axis) value = target[axis[0]][axis[1]];
      else value = scale ? found.params[field] ?? 1 : holder?.params[field];
      if (typeof value !== "number") throw new Error(`"${found.name}" não tem a medida "${field}".`);
      return value;
    },

    // Limites de cada medida: as mesmas regras de quando ela é digitada
    clampParam(f, key, value) {
      if (["sx", "sy", "sz"].includes(key)) return Math.min(100, Math.max(0.01, value));
      if (this.CONSTRUCTION?.includes(f.type)) return value;
      // Distâncias, ângulo de inclinação e passos do padrão podem ser negativos
      const signed = (f.type === "surface" && ["d", "h", "angle", "distance"].includes(key)) || (key === "d" && ["presspull", "offsetface"].includes(f.type))
        || (key === "angle" && ["draft", "pattern"].includes(f.type)) || /^d[xyz]$/.test(key);
      if (signed) return value || f.params[key];
      if (key === "t" && f.type === "thicken") return value || f.params.t;
      if (["wall", "gap", "limit"].includes(key)) return Math.max(0, value);
      if (key === "keep") return Math.min(100, Math.max(0.1, value));
      if (key === "sharp") return Math.min(180, Math.max(0, value));
      if (key === "taper") return Math.min(60, Math.max(-60, value));
      if (key === "r2") return Math.max(0, value);
      if (key === "angle") return Math.min(360, Math.max(1, value));
      return Math.max(0.001, value);
    },

    // Põe um valor numa medida da peça (`path`: "params.x", "position.0"…)
    writeMeasure(f, path, value) {
      const [group, key] = path.split(".");
      if (group !== "params") { f[group][Number(key)] = round(value); return; }
      const next = round(this.clampParam(f, key, value));
      if (["sx", "sy", "sz"].includes(key) && next === 1) delete f.params[key];
      else f.params[key] = next;
      if (f.type === "torus") f.params.tube = Math.min(f.params.tube, Math.max(0.001, f.params.r - 0.001));
      if (this.CONSTRUCTION?.includes(f.type)) Object.assign(f, this.placeConstruction(f));
    },

    // Refaz todas as contas; a que não dá (peça apagada, por exemplo) deixa o último valor
    applyFeatureExpressions(list) {
      if (!every(list).some((f) => f.expr)) return;
      // `whole`: a peça que leva a posição; dentro de um grupo, a posição é relativa e não se mexe
      const walk = (f, whole) => {
        for (const [path, source] of Object.entries(f.expr || {})) {
          const target = isPose(path) ? whole : f;
          if (!target) continue;
          try {
            this.writeMeasure(target, path, this.formulaValue(source, [`${target.id}:${path}`]));
          } catch (_) { /* referência quebrada: fica como está */ }
        }
        f.children?.forEach((child, i) => walk(child, f.type !== "group" && i === 0 ? whole : null));
      };
      this.formulaList = list;
      try {
        list.forEach((f) => walk(f, f));
      } finally {
        this.formulaList = null;
      }
    },

    // A conta de uma medida; a de posição pode estar na peça guardada dentro dos acabamentos
    expressionOf(f, path) {
      return (isPose(path) ? stack(f) : [f]).find((layer) => layer.expr?.[path])?.expr[path];
    },

    // Peça movida à mão (gizmo, alinhar, centralizar, encostar): a conta que discorda do novo lugar deixa de valer
    releaseMoved(past, list) {
      if (this.keepFormulas) return;
      const before = new Map(past.map((f) => [f.id, f]));
      for (const f of list) {
        const old = before.get(f.id);
        if (!old) continue;
        for (const path of POSE) {
          const [group, i] = path.split(".");
          const source = this.expressionOf(f, path);
          // Conta nova ou trocada agora: é ela que manda
          if (!source || source !== this.expressionOf(old, path) || Math.abs(f[group][i] - old[group][i]) < 1e-3) continue;
          let agrees = false;
          this.formulaList = list;
          try { agrees = Math.abs(this.formulaValue(source, [`${f.id}:${path}`]) - f[group][i]) < 1e-3; } catch (_) { /* quebrada: sai */ }
          this.formulaList = null;
          if (!agrees) this.dropExpressions(f, [path]);
        }
      }
    },

    // Cópia ou corpo de grupo: vai para outro lugar, sem as contas de posição
    unpin(f) {
      this.dropExpressions(f, POSE);
      return f;
    },

    // Cotas de esboço que citam medidas de peças: são recalculadas quando o modelo muda
    hasSketchReferences() {
      return every(this.model.features).some((f) => f.params?.constraints?.some((c) => c.expr && this.prepareFormula(c.expr).refs.length));
    },

    hasFeatureExpressions() {
      return every(this.model.features).some((f) => f.expr);
    },

    // Campo das propriedades: número ou conta. Devolve false quando a conta não serve
    setMeasure(f, path, raw) {
      const source = String(raw).trim();
      if (NUMBER.test(source)) {
        this.dropExpressions(f, [path]);
        this.writeMeasure(f, path, parseFloat(source.replace(",", ".")));
        return true;
      }
      if (!source) return false;
      let value;
      try {
        value = this.formulaValue(source, [`${f.id}:${path}`]);
      } catch (e) {
        showToast(e.message, "warning");
        return false;
      }
      this.dropExpressions(f, [path]);
      (f.expr ||= {})[path] = source;
      this.writeMeasure(f, path, value);
      return true;
    },

    // Mexida à mão (gizmo, régua): a conta daquela medida deixa de valer
    dropExpressions(f, paths) {
      for (const path of paths) {
        for (const layer of isPose(path) ? stack(f) : [f]) {
          if (!layer.expr) continue;
          delete layer.expr[path];
          if (!Object.keys(layer.expr).length) delete layer.expr;
        }
      }
    },

    // Peça renomeada: as contas que a citam passam a usar o nome novo
    renameReferences(before, after) {
      if (!before || before === after) return;
      const swap = (source) => String(source).replace(REFERENCE, (match, a, field, c, d) => {
        const name = (a ?? c).trim();
        return name === before || (c !== undefined && plain(name) === plain(before)) ? `[${after}].${field ?? d}` : match;
      });
      for (const f of every(this.model.features)) {
        for (const path of Object.keys(f.expr || {})) f.expr[path] = swap(f.expr[path]);
        for (const c of f.params?.constraints || []) if (c.expr) c.expr = swap(c.expr);
      }
      for (const variable of this.model.variables || []) variable.expr = swap(variable.expr);
    },

    // Como uma medida é citada em contas
    referenceName(f, path) {
      const [group, key] = path.split(".");
      const field = group === "params" ? key : `${group === "position" ? "p" : "r"}${"xyz"[Number(key)]}`;
      return `[${f.name}].${field}`;
    },

    // Sugestões para os campos: parâmetros com nome e medidas das outras peças
    referenceOptions(except) {
      const names = (this.model.variables || []).map((v) => v.name);
      for (const f of every(this.model.features)) {
        if (f === except || f.id === except?.id) continue;
        for (const [key, value] of Object.entries(f.params || {})) {
          if (typeof value === "number" && !["dir", "k", "size"].includes(key)) names.push(`[${f.name}].${key}`);
        }
      }
      return [...new Set(names)].slice(0, 200);
    },
  });
})();
