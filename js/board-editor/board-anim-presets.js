/* Presets rápidos de animação da Lousa (Etapa 2).
 * Módulo puro, sem DOM: compila presets em quadros-chave/expressões avaliados por `BoardAnimCore`.
 */
(function (root) {
  "use strict";

  const CATEGORIES = [
    { id: "enter", label: "Entrada" },
    { id: "emphasis", label: "Ênfase" },
    { id: "exit", label: "Saída" },
    { id: "draw", label: "Desenho" },
    { id: "motion", label: "Movimento" }
  ];

  const dirVec = (dir, dist) => {
    const d = Number.isFinite(Number(dist)) ? Number(dist) : 64;
    if (dir === "right") return { dx: d, dy: 0 };
    if (dir === "up") return { dx: 0, dy: -d };
    if (dir === "down") return { dx: 0, dy: d };
    return { dx: -d, dy: 0 };
  };

  const PRESETS = [
    // Entrada
    { id: "fade-in", category: "enter", label: "Surgir", duration: 0.6, ease: "out", targets: ["node", "arrow", "stroke", "cad", "group"], icon: "M12 3v18M5 12h14", params: {} },
    { id: "slide-in", category: "enter", label: "Deslizar", duration: 0.6, ease: "out", directional: true, targets: ["node", "arrow", "stroke", "cad", "group"], icon: "M5 12h14M13 6l6 6-6 6", params: { direction: "left", distance: 64 } },
    { id: "zoom-in", category: "enter", label: "Aproximar", duration: 0.6, ease: "out", targets: ["node", "stroke", "cad", "group"], icon: "M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7", params: {} },
    { id: "pop-in", category: "enter", label: "Pop", duration: 0.55, ease: "spring", targets: ["node", "stroke", "cad", "group"], icon: "M12 2l2.4 7.2H22l-6 4.4 2.3 7.2L12 16.4 5.7 20.8 8 13.6 2 9.2h7.6z", params: {} },
    { id: "spin-in", category: "enter", label: "Girar", duration: 0.7, ease: "out", targets: ["node", "stroke", "cad", "group"], icon: "M4 12a8 8 0 1 1 2.3 5.7M4 12V7m0 5h5", params: {} },
    { id: "blur-in", category: "enter", label: "Focar", duration: 0.7, ease: "out", targets: ["node"], icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4a5 5 0 1 1 0 10 5 5 0 0 1 0-10z", params: {} },

    // Ênfase
    { id: "pulse", category: "emphasis", label: "Pulsar", duration: 0.9, ease: "smooth", targets: ["node", "stroke", "cad", "group"], icon: "M3 12h4l3-7 4 14 3-7h4", params: {} },
    { id: "bounce", category: "emphasis", label: "Quicar", duration: 0.85, ease: "bounce", directional: false, targets: ["node", "stroke", "cad", "group"], icon: "M4 19h16M7 15l5-10 5 10", params: { distance: 26 } },
    { id: "shake", category: "emphasis", label: "Tremer", duration: 0.55, ease: "linear", targets: ["node", "stroke", "cad", "group"], icon: "M4 12h2l2-5 3 10 3-10 2 5h4", params: { distance: 12 } },
    { id: "wiggle", category: "emphasis", label: "Balançar", duration: 0.75, ease: "smooth", targets: ["node", "stroke", "cad", "group"], icon: "M12 3v3M5 10c3-4 11-4 14 0M7 16c2 2 8 2 10 0", params: {} },
    { id: "flash", category: "emphasis", label: "Piscar", duration: 0.7, ease: "linear", targets: ["node", "arrow", "stroke", "cad", "group"], icon: "M13 2L4 14h7l-1 8 9-12h-7z", params: {} },

    // Saída
    { id: "fade-out", category: "exit", label: "Sumir", duration: 0.6, ease: "in", targets: ["node", "arrow", "stroke", "cad", "group"], icon: "M3 12h18M9 6l-6 6 6 6", params: {} },
    { id: "slide-out", category: "exit", label: "Sair deslizando", duration: 0.6, ease: "in", directional: true, targets: ["node", "arrow", "stroke", "cad", "group"], icon: "M19 12H5m6-6l-6 6 6 6", params: { direction: "right", distance: 64 } },
    { id: "zoom-out", category: "exit", label: "Encolher", duration: 0.55, ease: "in", targets: ["node", "stroke", "cad", "group"], icon: "M4 14h6v6M20 10h-6V4M14 10l7-7M10 14l-7 7", params: {} },

    // Desenho / Fluxo
    { id: "draw-stroke", category: "draw", label: "Desenhar", duration: 1.1, ease: "smooth", targets: ["arrow", "stroke", "cad"], icon: "M4 20l4-1L19 8l-3-3L5 16z", params: {} },
    { id: "flow-dashes", category: "draw", label: "Fluxo", duration: 1.2, ease: "linear", targets: ["arrow", "stroke", "cad"], icon: "M4 12h4m4 0h4m4 0h2", params: { distance: 48 } },

    // Movimento contínuo
    { id: "float", category: "motion", label: "Flutuar", duration: 2.6, ease: "smooth", targets: ["node", "stroke", "cad", "group"], icon: "M4 14c4-6 12-6 16 0M12 4v4", params: { distance: 16 } },
    { id: "orbit", category: "motion", label: "Órbita", duration: 3.0, ease: "linear", targets: ["node", "stroke", "cad", "group"], icon: "M12 4a8 8 0 1 0 8 8M20 6v4h-4", params: { distance: 26 } },
    { id: "patrol", category: "motion", label: "Vai e volta", duration: 2.2, ease: "smooth", directional: true, targets: ["node", "stroke", "cad", "group"], icon: "M5 12h14M9 8l-4 4 4 4M15 8l4 4-4 4", params: { direction: "right", distance: 60 } }
  ];

  const get = (id) => PRESETS.find(p => p.id === id) || null;
  const list = (category = null) => (category ? PRESETS.filter(p => p.category === category) : PRESETS.slice());

  function compilePreset(preset, targetBase = null) {
    if (!preset || !preset.id) return { keys: [], expr: null };
    const def = get(preset.id);
    if (!def) return { keys: [], expr: null };
    const start = Math.max(0, Number(preset.start) || 0) + Math.max(0, Number(preset.delay) || 0);
    const dur = Math.max(0.05, Number(preset.duration) || def.duration || 0.6);
    const ease = preset.ease || def.ease || "smooth";
    const params = { ...(def.params || {}), ...(preset.params || {}) };
    const baseX = Number(targetBase?.x) || 0;
    const baseY = Number(targetBase?.y) || 0;
    const baseAng = Number(targetBase?.angle) || 0;
    const hasPos = targetBase && targetBase.x !== undefined && targetBase.y !== undefined;
    const k = (frac, prop, v, e = ease) => ({ t: Number((start + dur * frac).toFixed(4)), prop, v, ease: e });
    const posKey = (frac, ox, oy, e = ease) => (
      hasPos
        ? [k(frac, "x", baseX + ox, e), k(frac, "y", baseY + oy, e)]
        : [k(frac, "dx", ox, e), k(frac, "dy", oy, e)]
    );

    const dv = dirVec(params.direction, params.distance);
    const dist = Number.isFinite(Number(params.distance)) ? Number(params.distance) : 24;

    switch (preset.id) {
      case "fade-in":
        return { keys: [k(0, "opacity", 0), k(1, "opacity", 1, "linear")], expr: null };
      case "slide-in":
        return { keys: [k(0, "opacity", 0), k(0.45, "opacity", 1, "linear"), ...posKey(0, dv.dx, dv.dy), ...posKey(1, 0, 0, "linear")], expr: null };
      case "zoom-in":
        return { keys: [k(0, "opacity", 0), k(0.4, "opacity", 1, "linear"), k(0, "scaleX", 0.25), k(0, "scaleY", 0.25), k(1, "scaleX", 1, "linear"), k(1, "scaleY", 1, "linear")], expr: null };
      case "pop-in":
        return { keys: [k(0, "opacity", 0), k(0.25, "opacity", 1, "linear"), k(0, "scaleX", 0.1), k(0, "scaleY", 0.1), k(1, "scaleX", 1, "linear"), k(1, "scaleY", 1, "linear")], expr: null };
      case "spin-in":
        return { keys: [k(0, "opacity", 0), k(0.4, "opacity", 1, "linear"), k(0, "angle", baseAng - 180), k(1, "angle", baseAng, "linear"), k(0, "scaleX", 0.5), k(0, "scaleY", 0.5), k(1, "scaleX", 1, "linear"), k(1, "scaleY", 1, "linear")], expr: null };
      case "blur-in":
        return { keys: [k(0, "opacity", 0), k(0.5, "opacity", 1, "linear"), k(0, "blur", 14), k(1, "blur", 0, "linear")], expr: null };
      case "pulse":
        return { keys: [k(0, "scaleX", 1), k(0, "scaleY", 1), k(0.5, "scaleX", 1.14), k(0.5, "scaleY", 1.14), k(1, "scaleX", 1, "linear"), k(1, "scaleY", 1, "linear")], expr: null };
      case "bounce":
        return { keys: [...posKey(0, 0, -Math.abs(dist), "bounce"), ...posKey(1, 0, 0, "linear")], expr: null };
      case "shake":
        return { keys: [...posKey(0, 0, 0, "linear"), ...posKey(0.2, -dist, 0, "linear"), ...posKey(0.4, dist, 0, "linear"), ...posKey(0.6, -dist * 0.6, 0, "linear"), ...posKey(0.8, dist * 0.4, 0, "linear"), ...posKey(1, 0, 0, "linear")], expr: null };
      case "wiggle":
        return { keys: [k(0, "angle", baseAng), k(0.25, "angle", baseAng - 9), k(0.5, "angle", baseAng + 9), k(0.75, "angle", baseAng - 5), k(1, "angle", baseAng, "linear")], expr: null };
      case "flash":
        return { keys: [k(0, "opacity", 1, "linear"), k(0.25, "opacity", 0.15, "linear"), k(0.5, "opacity", 1, "linear"), k(0.75, "opacity", 0.15, "linear"), k(1, "opacity", 1, "linear")], expr: null };
      case "fade-out":
        return { keys: [k(0, "opacity", 1), k(1, "opacity", 0, "linear")], expr: null };
      case "slide-out":
        return { keys: [k(0, "opacity", 1), k(1, "opacity", 0, "linear"), ...posKey(0, 0, 0), ...posKey(1, dv.dx, dv.dy, "linear")], expr: null };
      case "zoom-out":
        return { keys: [k(0, "opacity", 1), k(1, "opacity", 0, "linear"), k(0, "scaleX", 1), k(0, "scaleY", 1), k(1, "scaleX", 0.25, "linear"), k(1, "scaleY", 0.25, "linear")], expr: null };
      case "draw-stroke":
        return { keys: [k(0, "drawProgress", 0), k(1, "drawProgress", 1, "linear")], expr: null };
      case "flow-dashes":
        return { keys: [k(0, "flowOffset", 0, "linear"), k(1, "flowOffset", -Math.abs(dist || 48), "linear")], expr: null };
      case "float":
        return { keys: [...posKey(0, 0, 0), ...posKey(0.5, 0, -Math.abs(dist)), ...posKey(1, 0, 0, "linear")], expr: null };
      case "orbit": {
        const r = Math.abs(dist || 26);
        const w = `((t - ${start}) / ${dur}) * tau`;
        return hasPos
          ? { keys: [], expr: { x: `${baseX} + cos(${w}) * ${r}`, y: `${baseY} + sin(${w}) * ${r}` } }
          : { keys: [], expr: { dx: `cos(${w}) * ${r}`, dy: `sin(${w}) * ${r}` } };
      }
      case "patrol":
        return { keys: [...posKey(0, 0, 0), ...posKey(0.5, dv.dx, dv.dy), ...posKey(1, 0, 0, "linear")], expr: null };
      default:
        return { keys: [], expr: null };
    }
  }

  function convertTrackToKeys(track, targetBase = null) {
    if (!track || !track.preset) return track;
    const compiled = compilePreset(track.preset, targetBase);
    track.keys = Array.isArray(compiled.keys) ? compiled.keys.slice() : [];
    if (compiled.expr) track.expr = { ...compiled.expr };
    delete track.preset;
    return track;
  }

  root.BoardAnimPresets = {
    CATEGORIES,
    PRESETS,
    list,
    get,
    compilePreset,
    convertTrackToKeys
  };
})(typeof window !== "undefined" ? window : globalThis);
