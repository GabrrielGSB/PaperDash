/* =========================================================================
   SPICE Studio — spice-schematic-menu.js
   O que há no menu circular de inserir: categorias, grupos digitais, nomes curtos e o
   catálogo montado a partir dos símbolos. O menu aberto e a configuração da pessoa
   ficam em spice-schematic.js. Exposto em window.SpiceSchematicMenu.
========================================================================= */
(function (root) {
  "use strict";

  const { S } = root.SpiceSchematicHelpers;
  const { escapeAttr } = root.SpiceSchematicHtml;

  const SPICE_RADIAL_CATEGORIES = [
    {
      pageId: "passives",
      category: "Passivos",
      label: "Passivos",
      shortLabel: "Pass.",
      icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M3 12h3l2-5 3 10 3-10 2 5h5"/>`
    },
    {
      pageId: "sources",
      category: "Fontes",
      label: "Fontes",
      shortLabel: "Fontes",
      icon: `<circle cx="12" cy="12" r="8"/><path stroke-linecap="round" d="M12 7.5v3.5m-1.75-1.75h3.5M10.25 15.5h3.5"/>`
    },
    {
      pageId: "semis",
      category: "Semicondutores",
      label: "Semicondutores",
      shortLabel: "Semi.",
      icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 12h4m8 0h4M8 7l8 5-8 5V7zm8 0v10"/>`
    },
    {
      pageId: "control",
      category: "Controle",
      label: "Controle",
      shortLabel: "Ctrl.",
      icon: `<polygon points="12,4 20,12 12,20 4,12" stroke-linejoin="round"/><path stroke-linecap="round" d="M10 12h4"/>`
    },
    {
      pageId: "arduino",
      category: "Microcontroladores",
      label: "Microcontroladores",
      shortLabel: "Micro",
      icon: `<rect x="6" y="6" width="12" height="12" rx="1.5"/><rect x="10" y="10" width="4" height="4" rx="0.5"/><path stroke-linecap="round" d="M9 6V3M15 6V3M9 21v-3M15 21v-3M6 9H3M6 15H3M21 9h-3M21 15h-3"/>`
    },
    {
      pageId: "analog",
      category: "Analógico",
      label: "Analógico",
      shortLabel: "Anal.",
      icon: `<polygon points="5,5 5,19 19,12" stroke-linejoin="round"/><path stroke-linecap="round" d="M8 9.5h2.5M9.25 8.25v2.5M8 14.5h2.5"/>`
    },
    {
      pageId: "digital",
      category: "Digital",
      label: "Digital",
      shortLabel: "Digital",
      icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M3 8h4M3 16h4M7 5h5a7 7 0 0 1 0 14H7zM19 12h2"/>`
    },
    {
      pageId: "conn",
      category: "Conexões",
      label: "Conexões",
      shortLabel: "Conex.",
      icon: `<path stroke-linecap="round" d="M12 5v7M7 12h10M9 15.5h6M10.5 19h3"/>`
    }
  ];
  // Os grupos da pasta Digital (js/modulos/spice/modelos/spice-digital-models.js)
  const DIGITAL_GROUPS = {
    portas: ["Portas lógicas", "Portas", `<path stroke-linecap="round" stroke-linejoin="round" d="M3 8h4M3 16h4M7 5h5a7 7 0 0 1 0 14H7zM19 12h2"/>`],
    especiais: ["Schmitt e saídas especiais", "Schmitt", `<path stroke-linecap="round" stroke-linejoin="round" d="M4 18h9V6h7M9 18V6h4"/>`],
    flipflops: ["Latches e flip-flops", "Flip-flop", `<rect x="6" y="4" width="12" height="16" rx="1.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.500 8H6M2.500 15H6M18 8h3.500M18 15h3.500M6 12.500l3 2.500-3 2.500"/>`],
    combinacionais: ["Combinacionais", "Comb.", `<path stroke-linecap="round" stroke-linejoin="round" d="M7 3l10 5v8L7 21zM3 8h4M3 16h4M17 12h4"/>`],
    contadores: ["Contadores e registradores", "Contad.", `<path stroke-linecap="round" stroke-linejoin="round" d="M4 9h16M4 15h16M10 4L8 20M16 4l-2 16"/>`],
    memorias: ["Memórias", "Memória", `<path stroke-linejoin="round" d="M4 5h16v14H4zM4 9.700h16M4 14.300h16M12 5v14"/>`],
    temporizacao: ["Clock e temporização", "Clock", `<path stroke-linecap="round" stroke-linejoin="round" d="M3 17h4V7h5v10h5V7h4"/>`],
    interface: ["Interface", "Interf.", `<path stroke-linecap="round" stroke-linejoin="round" d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>`],
    comerciais: ["CIs comerciais", "CIs", `<rect x="7" y="4" width="10" height="16" rx="1.5"/><path stroke-linecap="round" d="M3 8h4M3 12h4M3 16h4M17 8h4M17 12h4M17 16h4"/>`]
  };
  // As pastas da página Microcontroladores, uma por família; as peças que servem a todas ficam ao lado delas
  const BOARD_FOLDERS = {
    arduino: ["Placas Arduino", "Arduino", `<path stroke-linecap="round" stroke-linejoin="round" d="M12 12c-2-3-3.500-4-5-4a4 4 0 0 0 0 8c1.500 0 3-1 5-4s3.500-4 5-4a4 4 0 0 1 0 8c-1.500 0-3-1-5-4M5.500 12h3M15.500 12h3M17 10.500v3"/>`],
    esp32: ["ESP32 e peças", "ESP32", `<rect x="7" y="10" width="10" height="11" rx="1.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 13.5H4M7 17.5H4M20 13.5h-3M20 17.5h-3M9.2 6.3a4.5 4.5 0 0 1 5.6 0M6.5 3.3a9 9 0 0 1 11 0"/>`]
  };
  // As placas ESP32 encolhidas ficariam iguais: um chip com antena e o nome dentro
  const chipIcon = (text) => `<rect x="4.5" y="9.5" width="15" height="12" rx="1.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M9.2 6.3a4.5 4.5 0 0 1 5.6 0M6.5 3.3a9 9 0 0 1 11 0"/><text x="12" y="18.4" font-size="8" font-weight="800" text-anchor="middle" fill="currentColor" stroke="none" font-family="system-ui, sans-serif">${text}</text>`;
  const BOARD_ICONS = { esp32_devkit: chipIcon("32"), esp32s3_devkit: chipIcon("S3") };
  const DEFAULT_RADIAL_IDS = [
    ...SPICE_RADIAL_CATEGORIES.map(cat => `page:${cat.pageId}`),
    "__wire__"
  ];
  const SPICE_EDITABLE_PAGES = [
    { id: "main", label: "Menu Principal" },
    ...SPICE_RADIAL_CATEGORIES.map(cat => ({ id: cat.pageId, label: cat.label })),
    { id: "subckts", label: "Subcircuitos" }
  ];
  const RADIAL_SHORT_LABELS = {
    resistor: "R",
    capacitor: "C",
    inductor: "L",
    transformer: "K",
    vsource: "V",
    isource: "I",
    diode: "D",
    led: "LED",
    zener: "DZ",
    bjt_npn: "NPN",
    bjt_pnp: "PNP",
    mos_n: "MOS",
    mos_p: "PMOS",
    sw_v: "SW",
    sw_man: "Chave",
    arduino_uno: "Uno",
    arduino_nano: "Nano",
    arduino_mega: "Mega",
    esp32_devkit: "ESP32",
    esp32s3_devkit: "ESP32\u2011S3", // com hífen que não quebra a linha
    touch_pad: "Toque",
    lcd1602: "LCD",
    servo: "Servo",
    hcsr04: "Ultrassom",
    dht11: "DHT11",
    keypad4x4: "Teclado",
    lcd_i2c: "LCD I2C",
    oled: "OLED",
    e_src: "E",
    g_src: "G",
    opamp_ideal: "OpAmp",
    ground: "GND",
    net_label: "Nó",
    __wire__: "Fio"
  };

  function buildSpiceRadialCatalog() {
    const topList = [];
    const map = new Map();
    const byPage = new Map();
    for (const cat of SPICE_RADIAL_CATEGORIES) byPage.set(cat.pageId, []);
    byPage.set("subckts", []);

    for (const cat of SPICE_RADIAL_CATEGORIES) {
      const iconSvg = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${cat.icon}</svg>`;
      const pageItem = {
        id: `page:${cat.pageId}`,
        kind: `page:${cat.pageId}`,
        pageId: cat.pageId,
        label: cat.label,
        shortLabel: cat.shortLabel,
        iconSvg,
        rawInnerHtml: `<span class="flex flex-col items-center justify-center gap-[1px] leading-none pointer-events-none">${iconSvg}<span class="spice-radial-name">${escapeAttr(cat.shortLabel)}</span></span>`
      };
      topList.push(pageItem);
      map.set(pageItem.id, pageItem);
    }

    // Digital: um submenu por grupo. O círculo mostra até 12 ícones; o que passar disso vai para "Mais"
    const digital = new Map(), folders = new Map();
    const pageOf = (pageId, label, shortLabel, icon) => {
      const iconSvg = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${icon}</svg>`;
      const item = { id: `page:${pageId}`, kind: `page:${pageId}`, pageId, label, shortLabel, iconSvg, rawInnerHtml: `<span class="flex flex-col items-center justify-center gap-[1px] leading-none pointer-events-none">${iconSvg}<span class="spice-radial-name">${escapeAttr(shortLabel)}</span></span>` };
      map.set(item.id, item);
      byPage.set(pageId, []);
      return item;
    };

    const syms = Object.values(S().SYMBOLS || {});
    for (const sym of syms) {
      const shortLabel = RADIAL_SHORT_LABELS[sym.kind] || (sym.category === "Digital" ? sym.label.slice(0, 9) : sym.prefix) || sym.label.slice(0, 4);
      const own = BOARD_ICONS[sym.kind], iconSvg = own ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${own}</svg>` : `<svg width="20" height="20" viewBox="${S().fitViewBox(sym.pins)}" aria-hidden="true">${sym.svgBody}</svg>`;
      const item = {
        id: sym.kind,
        kind: sym.kind,
        label: sym.label,
        shortLabel,
        category: sym.category,
        iconSvg,
        ownIcon: !!own, // no lugar do símbolo encolhido
        rawInnerHtml: `<span class="flex flex-col items-center justify-center gap-[1px] leading-none pointer-events-none">${iconSvg}<span class="spice-radial-name">${escapeAttr(shortLabel)}</span></span>`
      };
      map.set(item.id, item);
      const catDef = SPICE_RADIAL_CATEGORIES.find(c => c.category === sym.category);
      if (sym.group && DIGITAL_GROUPS[sym.group] && catDef?.pageId === "digital") {
        if (!digital.has(sym.group)) digital.set(sym.group, []);
        digital.get(sym.group).push(item);
      } else if (BOARD_FOLDERS[sym.folder] && catDef?.pageId === "arduino") {
        folders.set(sym.folder, [...(folders.get(sym.folder) || []), item]);
      } else if (catDef) {
        byPage.get(catDef.pageId).push(item);
      } else if (sym.isCustom || sym.category === "Subcircuitos") {
        byPage.get("subckts").push(item);
      }
    }

    const groupPages = [];
    for (const [group, [label, shortLabel, icon]] of Object.entries(DIGITAL_GROUPS)) {
      let rest = digital.get(group) || [], pageId = `digital_${group}`;
      if (!rest.length) continue;
      groupPages.push(pageOf(pageId, label, shortLabel, icon));
      for (let n = 2; rest.length > 12; n++) {
        const next = `digital_${group}_${n}`, more = pageOf(next, `${label}: mais`, "Mais", `<path stroke-linecap="round" d="M5 12h.01M12 12h.01M19 12h.01"/>`);
        byPage.get(pageId).push(...rest.slice(0, 11), more);
        rest = rest.slice(11);
        pageId = next;
      }
      byPage.get(pageId).push(...rest);
    }
    byPage.get("digital").unshift(...groupPages);

    const boardPages = [];
    for (const [folder, [label, shortLabel, icon]] of Object.entries(BOARD_FOLDERS)) {
      if (!folders.get(folder)?.length) continue;
      boardPages.push(pageOf(`${folder}_placas`, label, shortLabel, icon));
      byPage.get(`${folder}_placas`).push(...folders.get(folder));
    }
    byPage.get("arduino").unshift(...boardPages);

    if (byPage.get("subckts").length) {
      const subIcon = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2"/><path stroke-linecap="round" d="M8 9h8M8 13h5"/></svg>`;
      const subPageItem = {
        id: "page:subckts",
        kind: "page:subckts",
        pageId: "subckts",
        label: "Subcircuitos",
        shortLabel: "Subckt",
        iconSvg: subIcon,
        rawInnerHtml: `<span class="flex flex-col items-center justify-center gap-[1px] leading-none pointer-events-none">${subIcon}<span class="spice-radial-name">Subckt</span></span>`
      };
      topList.push(subPageItem);
      map.set(subPageItem.id, subPageItem);
    }

    const wireSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M4 18V10h16V6"/></svg>`;
    const wireItem = {
      id: "__wire__",
      kind: "__wire__",
      label: "Desenhar fio (W)",
      shortLabel: RADIAL_SHORT_LABELS.__wire__,
      iconSvg: wireSvg,
      rawInnerHtml: `<span class="flex flex-col items-center justify-center gap-[1px] leading-none pointer-events-none">${wireSvg}<span class="spice-radial-name">${escapeAttr(RADIAL_SHORT_LABELS.__wire__)}</span></span>`
    };
    topList.push(wireItem);
    map.set(wireItem.id, wireItem);

    return { topList, map, byPage };
  }

  function getDefaultSpicePageItems(pageId, catalog = null) {
    const cat = catalog || buildSpiceRadialCatalog();
    if (pageId === "main") {
      return DEFAULT_RADIAL_IDS.map(id => cat.map.get(id)).filter(Boolean);
    }
    return cat.byPage.get(pageId) || [];
  }

  root.SpiceSchematicMenu = { DEFAULT_RADIAL_IDS, SPICE_EDITABLE_PAGES, buildSpiceRadialCatalog, getDefaultSpicePageItems };
})(window);
