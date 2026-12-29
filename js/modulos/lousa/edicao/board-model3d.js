/**
 * Visualizador 3D na Lousa: nó "model3d" com uma cópia só de leitura de um modelo.
 * Um único contexto WebGL desenha todos os visualizadores (cada um é um canvas 2D comum).
 */
Object.assign(BoardEditor, {
  model3dViewers: new Map(),
  _model3dKit: null,

  renderModel3dNodeHTML(n, isSel, handles, showHandles) {
    // Com cor escolhida: borda e luz de fundo nela. Neutro fica sem luz. As versões translúcidas (73 = 45%, 8c = 55%) saem prontas
    // daqui: com color-mix, no CSS, o html2canvas não entende a cor e a exportação inteira falha
    const color = n.color && n.color !== "neutral" && (this.isHexColor(n.color) ? n.color : this.COLORS[n.color]?.swatch);
    return `
      <div data-node-id="${n.id}" style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px;${color ? ` --m3d-color:${color}; --m3d-glow:${color}73; --m3d-line:${color}8c;` : ""}"
        class="board-node board-m3d ${color ? "is-tinted" : ""} ${isSel ? "is-selected" : ""}">
        <div class="board-m3d-title"><span>${escapeHtml(n.name || "Modelo 3D")}</span><small>3D · arraste aqui para mover</small></div>
        <div class="board-m3d-stage" data-m3d-stage="${n.id}"></div>
        ${showHandles ? handles.map(h => `<div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>`).join("") : ""}
      </div>
    `;
  },

  // Recoloca os canvas depois que o HTML dos nós é refeito
  mountModel3dViewers(host) {
    host.querySelectorAll("[data-m3d-stage]").forEach(stage => {
      const node = this.nodeById(stage.dataset.m3dStage);
      if (!node) return;
      let viewer = this.model3dViewers.get(node.id);
      if (!viewer) {
        viewer = this.createModel3dViewer(node.id);
        this.model3dViewers.set(node.id, viewer);
      }
      stage.appendChild(viewer.canvas);
      viewer.draw();
    });
  },

  createModel3dViewer(nodeId) {
    const canvas = document.createElement("canvas");
    canvas.className = "board-m3d-canvas";
    canvas.title = "Arraste para girar · botão direito para deslocar · roda para zoom · duplo clique para recentralizar";
    const viewer = { canvas, assetId: null, scene: null, queued: false };
    const node = () => this.nodeById(nodeId);

    viewer.draw = () => {
      if (viewer.queued) return;
      viewer.queued = true;
      requestAnimationFrame(async () => {
        viewer.queued = false;
        const n = node();
        if (!n || !canvas.isConnected) return;
        const data = this.assetCache.get(n.assetId);
        if (!data) return;
        try {
          const kit = await this.loadModel3dKit();
          if (viewer.assetId !== n.assetId) {
            viewer.assetId = n.assetId;
            viewer.scene = await kit.build(data);
          }
          const ratio = Math.min(3, (window.devicePixelRatio || 1) * Math.max(1, this.board.viewport.zoom));
          kit.draw(viewer.scene, canvas, n.view || {}, Math.round(canvas.clientWidth * ratio), Math.round(canvas.clientHeight * ratio));
        } catch (e) {
          console.warn("Aviso ao desenhar o modelo 3D na lousa:", e);
        }
      });
    };
    new ResizeObserver(() => viewer.draw()).observe(canvas);

    // Com as outras ferramentas (caneta, borracha...), os gestos continuam sendo da lousa
    const mine = () => this.activeTool === "select" && !this.spaceHeld;
    const change = (fn) => {
      const n = node();
      if (!n) return;
      const view = { az: -0.885, el: 0.51, zoom: 1, pan: [0, 0], ...n.view };
      fn(view);
      n.view = view;
      viewer.draw();
      this.noteChange("node", n.id);
      this.scheduleSave(true);
    };

    const pointers = new Map();
    canvas.addEventListener("pointerdown", (e) => {
      if (!mine()) return;
      e.preventDefault();
      e.stopPropagation();
      canvas.setPointerCapture?.(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pan: e.button !== 0 || e.shiftKey });
    });
    canvas.addEventListener("pointermove", (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      e.stopPropagation();
      const size = canvas.getBoundingClientRect().height || 1;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      const other = [...pointers.entries()].find(([id]) => id !== e.pointerId)?.[1];
      change((view) => {
        if (other) {
          // Dois dedos: aproximar/afastar e deslocar
          const before = Math.hypot(p.x - other.x, p.y - other.y);
          const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
          if (before > 1) view.zoom = Math.max(0.15, Math.min(12, view.zoom * (after / before)));
          view.pan = [view.pan[0] + dx / size / 2, view.pan[1] + dy / size / 2];
        } else if (p.pan) {
          view.pan = [view.pan[0] + dx / size, view.pan[1] + dy / size];
        } else {
          view.az -= (dx / size) * Math.PI;
          view.el = Math.max(-1.55, Math.min(1.55, view.el + (dy / size) * Math.PI));
        }
      });
      Object.assign(p, { x: e.clientX, y: e.clientY });
    });
    const release = (e) => { if (pointers.delete(e.pointerId)) e.stopPropagation(); };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("wheel", (e) => {
      if (e.ctrlKey) return; // Ctrl + roda continua sendo o zoom da lousa
      e.preventDefault();
      e.stopPropagation();
      change((view) => { view.zoom = Math.max(0.15, Math.min(12, view.zoom * Math.exp(-e.deltaY * 0.0015))); });
    }, { passive: false });
    canvas.addEventListener("dblclick", (e) => {
      if (!mine()) return;
      e.stopPropagation();
      change((view) => Object.assign(view, { az: -0.885, el: 0.51, zoom: 1, pan: [0, 0] }));
    });
    canvas.addEventListener("contextmenu", (e) => { e.preventDefault(); e.stopPropagation(); });
    return viewer;
  },

  loadModel3dKit() {
    return (this._model3dKit ||= import("../../../../vendor/three/three.module.js").then((THREE) => {
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100000);
      camera.up.set(0, 0, 1);
      const sun = new THREE.DirectionalLight(0xffffff, 1.3);
      sun.position.set(1, 1, 1);
      camera.add(sun);
      const decode = (text, Type) => new Type(Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer);

      return {
        async build(dataUrl) {
          const { meshes } = await (await fetch(dataUrl)).json();
          const scene = new THREE.Scene();
          const model = new THREE.Group();
          for (const data of meshes) {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute("position", new THREE.BufferAttribute(decode(data.v, Float32Array), 3));
            geometry.setAttribute("normal", new THREE.BufferAttribute(decode(data.n, Float32Array), 3));
            geometry.setIndex(new THREE.BufferAttribute(decode(data.t, Uint32Array), 1));
            const edges = new THREE.BufferGeometry();
            edges.setAttribute("position", new THREE.BufferAttribute(decode(data.e, Float32Array), 3));
            model.add(
              new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x818cf8, roughness: 0.55 })),
              new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x1e1b4b })),
            );
          }
          scene.add(model, new THREE.HemisphereLight(0xffffff, 0x334155, 2.1), camera);
          const sphere = new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere());
          scene.userData = { center: sphere.center, radius: sphere.radius || 1 };
          return scene;
        },

        draw(scene, canvas, view, width, height) {
          if (!width || !height) return;
          const { az = -0.885, el = 0.51, zoom = 1, pan = [0, 0] } = view;
          const { center, radius } = scene.userData;
          camera.aspect = width / height;
          const half = THREE.MathUtils.degToRad(camera.fov / 2);
          const distance = (radius * 1.1) / Math.sin(Math.min(half, Math.atan(Math.tan(half) * camera.aspect))) / zoom;
          camera.position.set(Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)).multiplyScalar(distance).add(center);
          camera.lookAt(center);
          camera.updateMatrixWorld();
          // Deslocamento: fração da altura visível
          const visible = 2 * distance * Math.tan(half);
          camera.position.add(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(-pan[0] * visible))
            .add(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(pan[1] * visible));
          camera.updateProjectionMatrix();
          scene.add(camera);
          renderer.setSize(width, height, false);
          renderer.render(scene, camera);
          canvas.width = width;
          canvas.height = height;
          canvas.getContext("2d").drawImage(renderer.domElement, 0, 0);
        },
      };
    }));
  },

  // Cria o nó no meio da parte visível da lousa atual
  async addModel3dNode(snapshot, name) {
    await this.loadForCurrentContext();
    const bytes = new TextEncoder().encode(JSON.stringify(snapshot));
    const dataUrl = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(new Blob([bytes], { type: "application/json" }));
    });
    const assetId = this.genId("m3d");
    this.assetCache.set(assetId, dataUrl);
    if (DB.available) await DB.saveBoardAsset({ asset_id: assetId, data_url: dataUrl, mime: "application/json", created_at: new Date().toISOString() });
    const { panX, panY, zoom } = this.board.viewport;
    const w = 420, h = 340;
    const offset = (this.board.nodes.filter(n => n.type === "model3d").length % 6) * 28;
    const node = {
      id: this.genId("node"), type: "model3d", assetId, name, w, h, color: "neutral",
      x: this.snap((window.innerWidth / 2 - panX) / zoom - w / 2 + offset),
      y: this.snap((window.innerHeight / 2 - panY) / zoom - h / 2 + offset),
    };
    this.board.nodes.push(node);
    this.setSingleSelected("node", node.id);
    this.activeTool = "select";
    this.scheduleSave();
    return node;
  },
});
