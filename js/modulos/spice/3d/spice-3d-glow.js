/* =========================================================================
   SPICE Studio 3D — spice-3d-glow.js
   A luz do LED aceso: um clarão na placa e um halo em volta da lente. Não há
   luz de verdade: são dois desenhos por LED, com uma textura só.
   ========================================================================= */
import * as THREE from "../../../../vendor/three/three.module.js";

const HIDDEN = 0.02;

function softDisc() {
  const canvas = document.createElement("canvas"), size = canvas.width = canvas.height = 64, pen = canvas.getContext("2d"), g = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  pen.fillStyle = g;
  pen.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

export function createGlow() {
  const group = new THREE.Group(), lights = new Map(), disc = new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2);
  let map = null, dark = false;
  const COLD = new THREE.Color(0x93c5fd), isWhite = (c) => Math.min(c.r, c.g, c.b) > 0.7; // 0,85 na tela
  const paint = ({ pool, halo, level, color }) => {
    // Luz branca some sobre a placa marfim: ali ela vira o branco frio de um LED de verdade
    pool.material.color.copy(isWhite(color) ? COLD : color);
    halo.material.color.copy(isWhite(color) && !dark ? COLD : color);
    pool.visible = halo.visible = level >= HIDDEN;
    pool.material.opacity = 0.5 * level;
    // Somar luz só aparece sobre fundo escuro; no claro, o halo cobre
    halo.material.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
    halo.material.opacity = (dark ? 0.55 : 0.38) * level;
  };
  const remove = (id) => {
    const l = lights.get(id);
    if (!l) return;
    group.remove(l.pool, l.halo);
    l.pool.material.dispose();
    l.halo.material.dispose();
    lights.delete(id);
  };
  return {
    group,
    /** Acende o LED `id`. at: { x, y, z }, o centro da lente. */
    set(id, at, color, level) {
      map ||= softDisc();
      if (!lights.has(id)) {
        const look = { map, transparent: true, depthWrite: false, toneMapped: false };
        const pool = new THREE.Mesh(disc, new THREE.MeshBasicMaterial(look)), halo = new THREE.Sprite(new THREE.SpriteMaterial(look));
        halo.scale.set(15, 15, 1);
        halo.renderOrder = 4;
        group.add(pool, halo);
        lights.set(id, { pool, halo, level: 0, color: new THREE.Color() });
      }
      const l = lights.get(id);
      l.level = Math.min(1, level);
      l.pool.position.set(at.x, 0.07, at.z);
      l.halo.position.set(at.x, at.y, at.z);
      l.color.set(color);
      paint(l);
    },
    /** Alarga o halo: 0 é o tamanho normal, 1 o maior. */
    grow(id, k) { const l = lights.get(id); if (l) l.halo.scale.set(15 + 5 * k, 15 + 5 * k, 1); },
    remove,
    setDark(on) { dark = on; for (const l of lights.values()) paint(l); },
    dispose() { for (const id of [...lights.keys()]) remove(id); disc.dispose(); map?.dispose(); }
  };
}
