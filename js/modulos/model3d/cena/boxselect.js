// Seleção das peças da cena 3D pelo retângulo (ver marquee.js).
import * as THREE from "../../../../vendor/three/three.module.js";
import { createMarquee, segmentHits, contains } from "../esboco/marquee.js";

const inTriangle = (p, a, b, c) => {
  const side = (u, v) => Math.sign((v[0] - u[0]) * (p[1] - u[1]) - (v[1] - u[1]) * (p[0] - u[0]));
  const s = [side(a, b), side(b, c), side(c, a)];
  return !(s.includes(1) && s.includes(-1));
};

export function createBoxSelect({ camera, el, canvas, objects, enabled, onBox }) {
  // Pontos da peça na tela
  const project = (object, size) => {
    const position = object.geometry.attributes.position;
    const v = new THREE.Vector3();
    object.updateMatrixWorld();
    return Array.from({ length: position?.count || 0 }, (_, i) => {
      v.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld).project(camera);
      return [((v.x + 1) / 2) * size.width, ((1 - v.y) / 2) * size.height];
    });
  };

  const inside = (box, full) => {
    const size = canvas.getBoundingClientRect();
    return objects().filter((object) => {
      const points = project(object, size);
      if (!points.length) return false;
      if (full) return points.every((p) => contains(box, p));
      const index = object.geometry.index;
      if (!index) {
        // Esboço: pares de pontos formam linhas
        for (let i = 0; i + 1 < points.length; i += 2) if (segmentHits(points[i], points[i + 1], box)) return true;
        return false;
      }
      for (let i = 0; i < index.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => points[index.getX(i + k)]);
        if (segmentHits(a, b, box) || segmentHits(b, c, box) || segmentHits(c, a, box) || inTriangle([box.left, box.top], a, b, c)) return true;
      }
      return false;
    }).map((object) => object.userData.id);
  };

  return createMarquee({
    el, canvas, enabled,
    onDrag(box, full, additive, drag) {
      const ids = inside(box, full);
      const key = ids.join();
      if (key === drag.last) return;
      drag.last = key;
      onBox(ids, additive, drag);
    },
  });
}
