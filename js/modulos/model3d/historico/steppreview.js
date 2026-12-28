// Cartão de um passo do histórico, completa o window.Model3DStudio: ao passar o mouse, mostra o que a
// operação fez (medidas, sentido) e anima o efeito numa pequena cena 3D, do "antes" para o "depois".
(() => {
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const num = (v) => String(Math.round(v * 100) / 100 || 0).replace(".", ",");
  const signed = (v) => (v > 0 ? "+" : "") + num(v);
  const AXES = [["+X (direita)", "−X (esquerda)"], ["+Y (para trás)", "−Y (para a frente)"], ["+Z (para cima)", "−Z (para baixo)"]];
  const PARAMS = { x: "Largura", y: "Profundidade", z: "Altura", r: "Raio", r2: "Raio do topo", h: "Altura", tube: "Raio do tubo", angle: "Ângulo", k: "Escala", radius: "Raio", thickness: "Espessura", distance: "Distância", h2: "Outro lado", taper: "Inclinação", t: "Espessura", d: "Medida", wall: "Parede", pitch: "Passo", turns: "Voltas", wire: "Seção" };
  const UNIT = { angle: "°", taper: "°", k: "×", turns: "voltas" };
  const LOOP = (l) => (l.type === "ellipse" ? `elipse ${num(2 * l.rx)} × ${num(2 * l.ry)}` : l.type === "rect" ? `retângulo ${num(l.w)} × ${num(l.h)}` : l.type === "circle" ? `círculo Ø ${num(2 * l.r)}`
    : !l.segments.length ? "ponto" : `contorno de ${l.segments.length} ${l.segments.length === 1 ? "trecho" : "trechos"}${l.open ? " (aberto)" : ""}`);

  let THREE = null, stage = null, card = null, current = null, timer = null, frame = 0;
  const meshes = new Map(); // malhas já calculadas, para o cartão abrir na hora

  const meshOf = (studio, f) => {
    const key = JSON.stringify([f.type, f.params, !!f.mirror, f.children]);
    if (!meshes.has(key)) {
      if (meshes.size > 80) meshes.clear();
      const job = studio.call("mesh", { feature: f, meshes: studio.meshesFor([f]) });
      job.catch(() => meshes.delete(key));
      meshes.set(key, job);
    }
    return meshes.get(key);
  };

  // Para onde aponta um vetor, em palavras
  const heading = (v) => {
    const i = [0, 1, 2].reduce((best, n) => (Math.abs(v[n]) > Math.abs(v[best]) ? n : best), 0);
    return Math.abs(v[i]) > 0.99 ? AXES[i][v[i] > 0 ? 0 : 1] : `inclinado (${v.map(num).join(" ; ")})`;
  };

  const rotate = (rotation, v) => new THREE.Vector3(...v).applyEuler(new THREE.Euler(...rotation.map(THREE.MathUtils.degToRad))).toArray();

  // Linhas do cartão para um item: [rótulo, valor]
  const rowsOf = (before, after) => {
    const f = after || before, p = f.params || {}, rows = [];
    if (!before || !after) {
      if (!after) rows.push(["Excluído", f.name]);
      if (f.type === "extrude") {
        rows.push(["Extrusão", `${num(p.h)} mm`], ["Sentido", heading(rotate(f.rotation, [0, 0, p.dir || 1]))], ["Perfil", p.loops.map(LOOP).join(", ")]);
        if (p.mode) rows.push(["Lados", p.mode === "sym" ? "simétrica" : `dois (o outro: ${num(p.h2)} mm)`]);
        if (p.taper) rows.push(["Inclinação", `${num(p.taper)}°`]);
        if (p.to) rows.push(["Término", "até a face"]);
      } else if (f.type === "revolve") {
        rows.push(["Giro", `${num(p.angle)}°${p.flip ? " invertido" : ""}`], ["Eixo", heading(rotate(f.rotation, p.axis?.dir ? [...p.axis.dir, 0] : p.axis === "x" ? [1, 0, 0] : [0, 1, 0])).replace(/^−/, "+").replace(/ \(.*\)$/, "")], ["Perfil", p.loops.map(LOOP).join(", ")]);
      } else if (f.type === "sketch") {
        rows.push(["Desenho", p.loops.map(LOOP).join(", ")]);
      } else if (f.children) {
        rows.push(["Peças unidas", f.children.map((c) => `${c.name}${c.hole ? " (furo)" : ""}`).join(", ")]);
      } else {
        for (const [key, value] of Object.entries(p)) if (PARAMS[key] && typeof value === "number") rows.push([(key === "d" && { pipe: "Diâmetro", emboss: "Altura" }[f.type]) || PARAMS[key], `${num(value)} ${UNIT[key] || "mm"}`]);
      }
      if (after && f.position) rows.push(["Posição", f.position.map(num).join(" ; ")]);
      return rows;
    }
    if (!same(before.position, after.position)) {
      const d = after.position.map((v, i) => v - before.position[i]);
      rows.push(["Deslocamento", `${num(Math.hypot(...d))} mm`]);
      d.forEach((v, i) => { if (Math.abs(v) > 0.0005) rows.push([`${"XYZ"[i]}`, `${signed(v)} mm → ${heading([0, 1, 2].map((n) => (n === i ? Math.sign(v) : 0)))}`]); });
    }
    if (!same(before.rotation, after.rotation)) {
      after.rotation.forEach((v, i) => { const d = v - before.rotation[i]; if (Math.abs(d) > 0.0005) rows.push([`Giro em ${"XYZ"[i]}`, `${signed(d)}° (agora ${num(v)}°)`]); });
    }
    for (const key of Object.keys(p)) {
      const old = before.params?.[key];
      if (same(old, p[key])) continue;
      if (key === "loops") rows.push(["Desenho", `${(old || []).map(LOOP).join(", ")} → ${p.loops.map(LOOP).join(", ")}`]);
      else if (key === "dir") rows.push(["Sentido", `invertido: ${heading(rotate(after.rotation, [0, 0, p.dir]))}`]);
      else if (PARAMS[key]) rows.push([PARAMS[key], `${num(old || 0)} → ${num(p[key])} ${UNIT[key] || "mm"}`]);
    }
    if (before.name !== after.name) rows.push(["Nome", `${before.name} → ${after.name}`]);
    if (!!before.hole !== !!after.hole) rows.push(["Tipo", after.hole ? "virou furo" : "virou sólido"]);
    if (before.color !== after.color) rows.push(["Cor", "alterada"]);
    return rows.length ? rows : [["Alteração", "acabamento ou organização"]];
  };

  const makeStage = () => {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio || 1);
    renderer.setSize(260, 170);
    const camera = new THREE.PerspectiveCamera(35, 260 / 170, 0.1, 100000);
    camera.up.set(0, 0, 1);
    return { renderer, camera };
  };

  // Malha com as arestas; `look` = "new" (roxo), "old" (fantasma), "gone" (vermelho) ou "other" (contexto)
  const solid = (data, look) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(data.vertices, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(data.normals, 3));
    geometry.setIndex(new THREE.BufferAttribute(data.triangles, 1));
    const [color, opacity, line] = { new: [0x818cf8, 0.95, 0xe0e7ff], old: [0x94a3b8, 0.07, 0x94a3b8], gone: [0xf87171, 0.8, 0xfecaca], other: [0x64748b, 0.22, 0x64748b] }[look];
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.55, transparent: true, opacity, depthWrite: look === "new" }));
    const edges = new THREE.BufferGeometry();
    edges.setAttribute("position", new THREE.BufferAttribute(data.edges, 3));
    mesh.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: line, transparent: true, opacity: look === "other" ? 0.35 : 1 })));
    return mesh;
  };

  const place = (object, f) => {
    object.position.fromArray(f.position);
    object.rotation.set(...f.rotation.map(THREE.MathUtils.degToRad));
    return object;
  };

  const arrow = (from, to) => {
    const way = to.clone().sub(from), length = way.length();
    if (length < 0.01) return null;
    const head = Math.min(length * 0.35, Math.max(2, length * 0.2));
    const helper = new THREE.ArrowHelper(way.normalize(), from, length, 0xfacc15, head, head * 0.6);
    for (const part of [helper.line, helper.cone]) { part.material.depthTest = false; part.material.transparent = true; part.renderOrder = 5; }
    return helper;
  };

  const sketchLines = (studio, f) => {
    const points = f.params.loops.flatMap((loop) => {
      const line = studio.outline(loop);
      return line.slice(1).flatMap((p, i) => [new THREE.Vector3(...line[i], 0.1), new THREE.Vector3(...p, 0.1)]);
    });
    return place(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: 0x38bdf8 })), f);
  };

  // Monta a cena do passo; devolve a função que põe tudo no instante t (0 = antes, 1 = depois)
  const build = async (studio, before, after, ids) => {
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.2);
    sun.position.set(1, -2, 3);
    scene.add(sun);
    const focus = new THREE.Box3(), moves = [];
    const watch = (object) => { object.updateMatrixWorld(); focus.expandByObject(object); };
    const size = (data) => {
      const box = new THREE.Box3().setFromArray(data.vertices);
      return box.getSize(new THREE.Vector3());
    };

    for (const id of ids) {
      const a = before.features.find((f) => f.id === id), b = after.features.find((f) => f.id === id);
      const f = b || a;
      if (studio.isFlat(f) && f.type !== "sketch") continue;
      if (f.type === "sketch") {
        if (a && b) { const old = sketchLines(studio, a); old.material.color.set(0x64748b); scene.add(old); watch(old); }
        const lines = sketchLines(studio, f);
        const total = lines.geometry.attributes.position.count;
        scene.add(lines);
        watch(lines);
        // O traço vai sendo desenhado
        moves.push((t) => lines.geometry.setDrawRange(0, b ? Math.ceil((total / 2) * t) * 2 : Math.ceil((total / 2) * (1 - t)) * 2));
        continue;
      }
      const data = await meshOf(studio, f);
      if (!a) {
        // Peça nova
        const mesh = place(solid(data, "new"), b);
        scene.add(mesh);
        watch(mesh);
        if (b.type === "extrude") {
          // Cresce a partir do plano do desenho, no sentido da extrusão
          const way = new THREE.Vector3(...rotate(b.rotation, [0, 0, b.params.dir || 1]));
          const [lo, hi] = studio.extrudeSpan(b.params);
          const rise = ((b.params.dir || 1) * (lo + hi)) / 2; // do desenho ao meio do sólido, no sentido da extrusão
          const base = new THREE.Vector3(...b.position).addScaledVector(way, -rise);
          const tip = arrow(base, base.clone().addScaledVector(way, b.params.h * 1.35));
          if (tip) { scene.add(tip); watch(tip); }
          moves.push((t) => {
            mesh.scale.z = Math.max(0.001, t);
            mesh.position.copy(base).addScaledVector(way, rise * t);
          });
        } else if (b.type === "revolve") {
          // Varre o ângulo em etapas
          const steps = await Promise.all(Array.from({ length: 7 }, (_, i) => meshOf(studio, { ...b, params: { ...b.params, angle: (b.params.angle * (i + 1)) / 8 } })));
          const parts = [...steps.map((d) => place(solid(d, "new"), b)), mesh];
          parts.slice(0, -1).forEach((p) => scene.add(p));
          moves.push((t) => parts.forEach((p, i) => { p.visible = i === Math.min(7, Math.floor(t * 8)); }));
        } else moves.push((t) => mesh.scale.setScalar(Math.max(0.001, t)));
      } else if (!b) {
        // Peça excluída: encolhe e some
        const mesh = place(solid(data, "gone"), a);
        scene.add(mesh);
        watch(mesh);
        moves.push((t) => { mesh.scale.setScalar(Math.max(0.001, 1 - t * 0.85)); mesh.material.opacity = 0.8 * (1 - t); });
      } else {
        // Peça alterada: o fantasma fica onde estava e a peça vai até como ficou
        const oldData = await meshOf(studio, a);
        const ghost = place(solid(oldData, "old"), a);
        const mesh = place(solid(data, "new"), b);
        scene.add(ghost, mesh);
        watch(ghost);
        watch(mesh);
        const from = ghost.quaternion.clone(), to = mesh.quaternion.clone();
        const s0 = size(oldData), s1 = size(data);
        const ratio = same(a.params, b.params) ? new THREE.Vector3(1, 1, 1) : new THREE.Vector3(...[0, 1, 2].map((i) => (s1.getComponent(i) > 0.001 ? s0.getComponent(i) / s1.getComponent(i) : 1)));
        const way = arrow(ghost.position, mesh.position);
        if (way) scene.add(way);
        moves.push((t) => {
          mesh.position.lerpVectors(ghost.position, new THREE.Vector3(...b.position), t);
          mesh.quaternion.slerpQuaternions(from, to, t);
          mesh.scale.copy(ratio).lerp(new THREE.Vector3(1, 1, 1), t);
        });
      }
    }

    // O resto do modelo, apagado, para situar
    for (const f of after.features.filter((i) => !ids.includes(i.id) && i.visible !== false && !studio.isFlat(i)).slice(0, 12)) {
      scene.add(place(solid(await meshOf(studio, f), "other"), f));
    }
    if (focus.isEmpty()) return null;
    const center = focus.getCenter(new THREE.Vector3());
    const radius = Math.max(5, focus.getSize(new THREE.Vector3()).length() / 2);
    const axes = new THREE.AxesHelper(radius * 0.45);
    axes.position.set(center.x - radius, center.y - radius * 0.4, focus.min.z);
    scene.add(axes);
    return { scene, center, radius, update: (t) => moves.forEach((move) => move(t)) };
  };

  const dispose = (scene) => scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });

  const hide = () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    current = null;
    card?.remove();
    card = null;
  };

  const animate = (anchor, view) => {
    const { renderer, camera } = stage;
    const start = performance.now();
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const loop = (now) => {
      if (current !== anchor || !anchor.isConnected) return hide();
      const time = (now - start) / 1000;
      // 1,3 s de movimento, 0,9 s parado no resultado, e de novo
      const k = still ? 1 : Math.min(1, (time % 2.2) / 1.3);
      view.update(k * k * (3 - 2 * k));
      const angle = -Math.PI / 3 + Math.sin(time * 0.5) * 0.25; // gira um pouco, para dar volume
      const reach = view.radius / Math.sin((camera.fov * Math.PI) / 360) * 1.05;
      camera.position.set(Math.cos(angle) * 0.82, Math.sin(angle) * 0.82, 0.58).multiplyScalar(reach).add(view.center);
      camera.lookAt(view.center);
      renderer.render(view.scene, camera);
      frame = requestAnimationFrame(loop);
    };
    let last = null;
    if (stage.view && stage.view !== view) last = stage.view;
    stage.view = view;
    if (last) dispose(last.scene);
    frame = requestAnimationFrame(loop);
  };

  const positionCard = (anchor) => {
    const r = anchor.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
    const above = r.top - h - 10;
    card.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)))}px`;
    card.style.top = `${Math.round(above >= 8 ? above : Math.min(window.innerHeight - h - 8, r.bottom + 10))}px`;
  };

  Object.assign(window.Model3DStudio, {
    async showStepCard(anchor, ids, index) {
      hide();
      current = anchor;
      const states = this.stepStates(ids, index);
      if (!states) return;
      THREE ||= await import("../../../../vendor/three/three.module.js"); // o texto também usa (sentido dos vetores)
      if (current !== anchor) return;
      const { step, before, after, branch } = states;
      const changed = step.ops.filter((op) => op.list === "features").map((op) => op.id);
      const find = (state, id) => state.features.find((f) => f.id === id);
      const shownRows = changed.slice(0, 3).flatMap((id) => {
        const a = find(before, id), b = find(after, id);
        const rows = rowsOf(a, b);
        return changed.length > 1 ? [[null, (b || a).name], ...rows.slice(0, 4)] : rows;
      });
      card = document.createElement("div");
      card.className = "m3d-step-card";
      card.innerHTML = `
        <header><b>${escapeHtml(step.label)}</b><small>${escapeHtml(`${branch ? `${branch} · ` : ""}passo ${index + 1} · ${new Date(step.at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`)}</small></header>
        <div class="m3d-step-view"><span>Montando a prévia…</span></div>
        <dl>${shownRows.map(([label, value]) => (label === null ? `<dt class="who">${escapeHtml(value)}</dt>` : `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>`)).join("")}
          ${changed.length > 3 ? `<dt class="who">e mais ${changed.length - 3} peça(s)</dt>` : ""}
          ${changed.length ? "" : "<dt>Junta</dt><dd>ligação entre peças</dd>"}</dl>`;
      this.root.querySelector(".m3d-body").appendChild(card);
      positionCard(anchor);
      const holder = card.querySelector(".m3d-step-view");
      try {
        const view = changed.length ? await build(this, clone(before), clone(after), changed) : null;
        if (current !== anchor) return view && dispose(view.scene);
        if (!view) return holder.remove();
        stage ||= makeStage();
        holder.replaceChildren(stage.renderer.domElement);
        animate(anchor, view);
      } catch (e) {
        if (current === anchor) holder.innerHTML = "<span>Prévia indisponível</span>";
        if (!e.cancelled) console.warn(e);
      }
    },

    hideStepCard: hide,
  });

  // Passar o mouse num passo (na janela de ramos ou na barra) abre o cartão
  const STEP = ".m3d-branches .m3d-node, .m3d-timeline .m3d-step";
  let hovered = null;
  document.addEventListener("pointerover", (e) => {
    const studio = window.Model3DStudio;
    const el = e.target.closest?.(STEP);
    if (el === hovered) return;
    hovered = el;
    if (!el) return hide();
    el.removeAttribute("title"); // o cartão substitui a dica do navegador
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    timer = setTimeout(() => {
      if (hovered !== el || !el.isConnected) return;
      const index = Number(el.dataset.at || el.dataset.go) - 1;
      studio.showStepCard(el, studio.branchIds(el.dataset.branch), index);
    }, 220);
  });
  document.addEventListener("pointerdown", () => { hovered = null; hide(); }, true);
})();
