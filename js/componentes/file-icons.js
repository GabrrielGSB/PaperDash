/* Ícones dos arquivos, um desenho por tipo. O mesmo tipo tem o mesmo ícone em todos os
   gerenciadores: os dos módulos, a pasta do computador, a Biblioteca e o Backup em pasta. */
(function (root) {
  "use strict";

  const sheet = '<path d="M16 3h22l12 12v34a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.6" stroke-linejoin="round"/><path d="M38 3v8a4 4 0 0 0 4 4h8z" fill="#cbd5e1"/>';
  const line = (color, width, d) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

  // Todos em 64 × 56; o do modelo 3D é mais alto
  const ART = {
    // Quadro negro com moldura
    lousa: `<rect x="3" y="6" width="58" height="42" rx="4" fill="#8a5c32"/><rect x="7" y="10" width="50" height="34" rx="2" fill="#2a5a45"/>
      <g fill="none" stroke="#f1f5f9" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="13" y="17" width="13" height="10" rx="2"/><path d="M27 22h9M33 19l3 3-3 3"/><circle cx="45" cy="22" r="6"/><path d="M14 36c5-5 8 4 13 0s8 3 12 0"/></g>
      <rect x="40" y="44" width="11" height="4" rx="1.5" fill="#f8fafc"/>`,
    // O símbolo do Markdown: M e a seta para baixo
    markdown: `<rect x="4.500" y="9.500" width="55" height="37" rx="6" fill="#f8fafc" stroke="#475569" stroke-width="3"/>${line("#334155", 4.4, "M13 37V20l8 9 8-9v17")}${line("#0ea5e9", 4.4, "M46 19v17M39.500 30l6.500 7 6.500-7")}`,
    // Folha com uma fórmula
    tex: `${sheet}${line("#7c3aed", 3.4, "M34 21H19l8 8-8 8h15")}${line("#a78bfa", 2.4, "M39 29h6M42 26v6")}${line("#cbd5e1", 2.2, "M18 45h26")}`,
    // Livros na estante
    bib: `<rect x="8" y="9" width="13" height="38" rx="2" fill="#d97706"/><rect x="22" y="5" width="12" height="42" rx="2" fill="#0d9488"/><path d="M36.500 12.500l10.500-3.500 11.500 34.500-10.500 3.500z" fill="#be123c" stroke="#be123c" stroke-width="2" stroke-linejoin="round"/>
      ${line("#fef3c7", 2.2, "M11 16h7M11 20h7M11 40h7")}${line("#ccfbf1", 2.2, "M25 12h6M25 40h6")}${line("#ffe4e6", 2.2, "M40 18l7-2.300M47 39l7-2.300")}<rect x="4" y="47" width="56" height="5" rx="2" fill="#92400e"/>`,
    // Página dividida em blocos
    cls: `${sheet}<rect x="17" y="20" width="28" height="6" rx="1.5" fill="#7c3aed"/><rect x="17" y="29" width="12.500" height="18" rx="1.5" fill="#c4b5fd"/><rect x="32.500" y="29" width="12.500" height="8" rx="1.5" fill="#a78bfa"/><rect x="32.500" y="40" width="12.500" height="7" rx="1.5" fill="#ddd6fe"/>`,
    // Paleta de pintura
    sty: `<path d="M32 5C16 5 4 15 4 28s12 23 27 23c5 0 7-3 6-7-1-5 2-8 7-8h7c6 0 9-4 9-9C60 14 48 5 32 5z" fill="#e7c08a" stroke="#a16207" stroke-width="1.6"/>
      <circle cx="17" cy="24" r="4.500" fill="#ef4444"/><circle cx="29" cy="15" r="4.500" fill="#f59e0b"/><circle cx="43" cy="16" r="4.500" fill="#22c55e"/><circle cx="51" cy="26" r="4" fill="#3b82f6"/><circle cx="18" cy="37" r="4.500" fill="#8b5cf6"/>`,
    image: `<rect x="5" y="7" width="54" height="42" rx="5" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.6"/><rect x="9" y="11" width="46" height="34" rx="2" fill="#38bdf8"/><circle cx="20" cy="21" r="5" fill="#fde047"/><path d="M9 42l14-14 9 9 9-12 14 16v2a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2z" fill="#16a34a"/>`,
    // Malha com fonte, resistor e capacitor
    spice: `<rect x="4" y="5" width="56" height="46" rx="6" fill="#fffbeb" stroke="#d97706" stroke-width="3"/>
      ${line("#92400e", 2.6, "M15 21v-6h8l2-4 4 8 4-8 4 8 2-4h10v10M49 32v10H15v-7M43 25h12M43 32h12")}<circle cx="15" cy="28" r="7" fill="#fde68a" stroke="#92400e" stroke-width="2.6"/>${line("#92400e", 2, "M15 25v6M12 28h6")}`,
    // Componente com pinos
    chip: `${line("#94a3b8", 4, "M8 16h8M8 28h8M8 40h8M48 16h8M48 28h8M48 40h8")}<rect x="14" y="5" width="36" height="46" rx="4" fill="#475569" stroke="#94a3b8" stroke-width="1.4"/><path d="M27 5a5 5 0 0 0 10 0z" fill="#94a3b8"/>${line("#fbbf24", 2.8, "M20 29h5l3-7 6 13 3-6h7")}`,
    model3d: '<path d="M28 6 52 19 28 32 4 19z" fill="#c7d2fe"/><path d="M4 19 28 32v26L4 45z" fill="#6366f1"/><path d="M52 19 28 32v26l24-13z" fill="#4338ca"/>',
    // Capa com o disco saindo
    audio: `<circle cx="41" cy="28" r="20" fill="#1e293b" stroke="#94a3b8" stroke-width="1.4"/><circle cx="41" cy="28" r="14.500" fill="none" stroke="#475569" stroke-width="1.4"/><circle cx="41" cy="28" r="6" fill="#f472b6"/>
      <rect x="3" y="6" width="40" height="44" rx="4" fill="#6d28d9"/>${line("#fff", 3, "M18 36V19l13-3v17")}<circle cx="14.500" cy="36" r="4" fill="#fff"/><circle cx="27.500" cy="33" r="4" fill="#fff"/>`,
    video: '<rect x="4" y="8" width="56" height="40" rx="11" fill="#ef4444"/><path d="M26 18.500l17 9.500-17 9.500z" fill="#fff" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>',
    // Eixos com duas curvas
    graficos: `<rect x="4" y="5" width="56" height="46" rx="6" fill="#f0f9ff" stroke="#0891b2" stroke-width="3"/>${line("#64748b", 2.2, "M14 12v32M10 36h44")}${line("#f97316", 2.8, "M16 40c12 0 24-6 35-26")}${line("#0891b2", 3, "M16 30c5-16 11-16 17-4s12 10 18 0")}`,
    // Tela com o ponteiro
    tutorial: `<rect x="4" y="5" width="56" height="38" rx="5" fill="#4f46e5"/><rect x="8" y="9" width="48" height="30" rx="2" fill="#e0e7ff"/><path d="M25 43h14l2 8H23z" fill="#818cf8"/>
      <rect x="13" y="14" width="18" height="10" rx="3" fill="#fbbf24"/>${line("#a5b4fc", 2.6, "M13 30h10M13 34h7")}<path d="M31 18l17 7-7 2.500 4.500 6.500-3.500 2.500-4.500-6.500-4.500 5z" fill="#1e1b4b" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>`,
    // Livro aberto
    paper: `<path d="M3 12h58v37H36l-4 3-4-3H3z" fill="#1d4ed8"/><path d="M32 13C25 7 15 6 7 8v36c8-2 18-1 25 5z" fill="#f8fafc"/><path d="M32 13c7-6 17-7 25-5v36c-8-2-18-1-25 5z" fill="#e2e8f0"/>
      ${line("#94a3b8", 2, "M12 16c5-.500 10 .500 15 3M12 23c5-.500 10 .500 15 3M12 30c5-.500 10 .500 15 3M52 16c-5-.500-10 .500-15 3M52 23c-5-.500-10 .500-15 3M52 30c-5-.500-10 .500-15 3")}`,
    pdf: `${sheet}<rect x="6" y="24" width="50" height="19" rx="4" fill="#dc2626"/><text x="31" y="38.500" text-anchor="middle" font-size="14.500" font-weight="800" font-family="system-ui, sans-serif" letter-spacing="0.6" fill="#fff">PDF</text>`,
    // Caixa de arquivo
    backup: `<path d="M8 19h48v28a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z" fill="#14b8a6"/><rect x="4" y="6" width="56" height="14" rx="3" fill="#0f766e"/>${line("#f0fdfa", 3.6, "M32 26v16M24.500 35l7.500 7.500 7.500-7.500")}`,
    // JSON que não é de nenhum módulo
    json: `${sheet}${line("#475569", 3, "M26 23c-5 0-3 5-3 7s-2 4-4 4c2 0 4 2 4 4s-2 7 3 7M36 23c5 0 3 5 3 7s2 4 4 4c-2 0-4 2-4 4s2 7-3 7")}`
  };

  const BY_EXT = { md: "markdown", markdown: "markdown", tex: "tex", bib: "bib", cls: "cls", sty: "sty", png: "image", jpg: "image", jpeg: "image", pdf: "pdf", mp3: "audio", m4a: "audio", wav: "audio", ogg: "audio", flac: "audio", aac: "audio" };

  root.FileIcons = {
    // cls: a classe do ícone na janela que o mostra
    svg(type, cls = "md-studio-ex-icon-svg") {
      // Módulo novo: o desenho pode vir da ficha dele ("arquivos.icone", em 64 × 56)
      const own = !ART[type] && root.PAPERDASH_MODULE_MANIFEST?.modules.find((m) => m.id === type)?.files?.icon;
      if (own) return `<svg class="${cls}" viewBox="0 0 64 56" aria-hidden="true">${own}</svg>`;
      const kind = ART[type] ? type : "json";
      return `<svg class="${cls}" viewBox="${kind === "model3d" ? "0 0 56 64" : "0 0 64 56"}" aria-hidden="true">${ART[kind]}</svg>`;
    },
    // Tipo pela extensão do nome; fallback quando ela não diz nada
    typeOf: (name, fallback = "json") => BY_EXT[(/\.([^.]+)$/.exec(name || "")?.[1] || "").toLowerCase()] || fallback
  };
})(window);
