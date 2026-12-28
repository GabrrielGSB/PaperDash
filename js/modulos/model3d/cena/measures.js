// Medidas fixas na cena: linhas, áreas e arcos com o valor escrito ao lado. Clicar no valor remove.
import * as THREE from "../../../../vendor/three/three.module.js";

export function createMeasures({ scene, camera, el, canvas, render }) {
  const group = new THREE.Group();
  scene.add(group);
  let labels = [];

  const clear = () => {
    for (const o of group.children) { o.geometry.dispose(); o.material.dispose(); }
    group.clear();
    labels.forEach((l) => l.node.remove());
    labels = [];
  };
  const add = (object, order) => {
    object.renderOrder = order;
    object.frustumCulled = false;
    group.add(object);
  };
  const vector = (p) => new THREE.Vector3(...p);

  // Chamado a cada quadro: os valores acompanham a câmera
  const update = () => {
    for (const { node, at } of labels) {
      const p = at.clone().project(camera);
      node.hidden = p.z > 1;
      node.style.left = `${((p.x + 1) / 2) * canvas.clientWidth}px`;
      node.style.top = `${((1 - p.y) / 2) * canvas.clientHeight}px`;
    }
  };

  return {
    update,
    // items: [{ lines: [[p, p, ...]], face: [p...], texts: [{ at, text, icon }], remove, color, className, title }]
    set(items) {
      clear();
      for (const item of items) {
        for (const points of item.lines || []) {
          add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points.map(vector)), new THREE.LineBasicMaterial({ color: item.color || 0xfb923c, depthTest: false })), 15);
        }
        if (item.face) {
          add(new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(item.face.map(vector)), new THREE.MeshBasicMaterial({
            color: 0xfb923c, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3,
          })), 9);
        }
        for (const { at, text, icon, tint } of item.texts) {
          const node = document.createElement("button");
          node.type = "button";
          node.className = item.className || "m3d-measure";
          node.textContent = text;
          if (tint) node.style.background = tint;
          if (icon) node.insertAdjacentHTML("afterbegin", icon);
          node.title = item.title || "Clique para remover a medida";
          node.addEventListener("click", item.remove);
          el.appendChild(node);
          labels.push({ node, at: vector(at) });
        }
      }
      update();
      render();
    },
  };
}
