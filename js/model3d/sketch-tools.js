// Ferramentas do esboço 2D: [id, nome, ícone] e as variantes de cada uma. Usadas na Modelagem 3D e no desenho técnico da Lousa.
(() => {
  const TOOLS = [
    ["ruler", "Régua: cota entre dois pontos", "M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l3 3M13 6l2 2"],
    ["select", "Selecionar", "M5 3l14 8-6 2-3 6z"],
    ["line", "Linha (Shift: construção; Ctrl: centro)", "M6.800 17.200L17.200 6.800M2.500 19a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0zM16.500 5a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0z"],
    ["arc", "Arco", "M3 18A9.200 9.200 0 1 1 21 18M1.5 18a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM10.5 7a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM19.5 18a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    ["rect", "Retângulo", "M4 6h16v12H4zM2.5 18a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM18.5 6a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    ["circle", "Círculo", "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0zM12 12l6.400-6.400M10.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    ["polygon", "Polígono", "M12 3l9 6.600-3.400 10.600H6.400L3 9.600zM12 12.500l9-2.900M10.5 12.5a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM19.5 9.6a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    ["ellipse", "Elipse", "M3 12a9 6.500 0 1 0 18 0a9 6.500 0 1 0-18 0zM12 12h9M12 12V5.500M10.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM19.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM10.5 5.5a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    ["slot", "Rasgo", "M7 7h10a5 5 0 0 1 0 10H7A5 5 0 0 1 7 7zM5.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM15.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    ["fillet", "Filete (Shift: chanfro)", "M4 20V12a8 8 0 0 1 8-8h8M2.500 20a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM18.5 4a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    ["trim", "Aparar (Shift: estender; Ctrl: quebrar)", "M4 4l12.500 12.500M4 20L16.500 7.500M16 19a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0zM16 5a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0z"],
    ["offset", "Deslocar", "M4 20V10a6 6 0 0 1 6-6h10M9 20v-9a2 2 0 0 1 2-2h9"],
    ["mirror", "Espelhar", "M12 3v3M12 10.500v3M12 18v3M9 6L3 18h6zM15 6l6 12h-6z"],
    ["pattern", "Padrão retangular (Shift: circular)", "M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h6v6h-6z"],
    ["spline", "Spline por pontos de ajuste", "M3 17C7 3 11 3 12 12s5 9 9-5M1.5 17a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM10.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM19.5 7a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    ["conic", "Curva cônica", "M4 19C8 5 16 5 20 19M4 19L12 5l8 14M2.5 19a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM10.5 5a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM18.5 19a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    ["point", "Ponto", "M12 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4zM12 3v4M12 17v4M3 12h4M17 12h4"],
    ["text", "Texto", "M5 6V4h14v2M12 4v16M9 20h6"],
  ];

  // Com Shift ou Ctrl, o botão do menu circular vira uma variante
  const VARIANTS = { line: {
    Shift: ["lineguide", "Linha de construção", "M4 20l3-3M10 14l4-4M17 7l3-3"],
    Control: ["linecenter", "Linha de centro", "M3 21l7-7M12 12l.01 0M14 10l7-7"],
  }, pattern: {
    Shift: ["patterncircle", "Padrão circular", "M12 2.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM12 16.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM4.5 9.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 1 0 0-5zM19.5 9.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 1 0 0-5zM12 11.5v1"],
  }, trim: {
    Shift: ["extend", "Estender", "M3 4v16M21 12H8M12 8l-4 4 4 4"],
    Control: ["break", "Quebrar", "M3 12h6M15 12h6M13 5l-2 14"],
  }, fillet: {
    Shift: ["chamfer", "Chanfro", "M4 20v-9l7-7h9M2.500 20a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM18.5 4a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
  }, rect: {
    Shift: ["rectcenter", "Retângulo pelo centro", "M4 5h16v14H4zM12 12l8-7M10.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM18.5 5a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    Control: ["rect3", "Retângulo por 3 pontos", "M3 10L15 4l5 10-12 6zM1.5 10a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM13.5 4a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM18.5 14a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
  }, arc: {
    Shift: ["arccenter", "Arco pelo centro", "M20 19A15 15 0 0 0 5 4M5 19V8M5 19h11M3.5 19a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM3.5 4a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM18.5 19a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    Control: ["arctan", "Arco tangente", "M3 19h9a9 9 0 0 0 9-9V8M10.5 19a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM19.5 6a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
  }, polygon: {
    Shift: ["polycircum", "Polígono circunscrito", "M12 3l9 6.600-3.400 10.600H6.400L3 9.600zM12 12.500l4.500-6.200M10.5 12.5a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM15 6.3a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    Control: ["polyedge", "Polígono por um lado", "M12 3l9 6.600-3.400 10.600H6.400L3 9.600zM4.9 20.2a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM16.1 20.2a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
  }, slot: {
    Shift: ["slotcenter", "Rasgo pelo centro", "M7 7h10a5 5 0 0 1 0 10H7A5 5 0 0 1 7 7zM12 12h5M10.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM15.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    Control: ["slotends", "Rasgo pelo comprimento total", "M7 7h10a5 5 0 0 1 0 10H7A5 5 0 0 1 7 7zM0.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM20.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
  }, spline: {
    Shift: ["splinectl", "Spline por pontos de controle", "M3 18C5 6 19 6 21 18M3 18L7 5M7 5h10M17 5l4 13M5.5 5a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM15.5 5a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
  }, circle: {
    Shift: ["circle2", "Círculo por 2 pontos", "M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0zM6.300 17.700L17.700 6.300M4.8 17.7a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM16.2 6.3a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    Control: ["circle3", "Círculo por 3 pontos", "M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0zM10.5 4a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM3.6 16a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM17.4 16a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    Alt: ["circletan", "Círculo tangente", "M3 3v18h18M3 14a7 7 0 1 0 14 0a7 7 0 1 0-14 0z"],
  } };

  window.SketchTools = { TOOLS, VARIANTS };
})();
