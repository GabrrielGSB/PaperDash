// Peças padrão: medidas das normas (mm) e o nome de cada uma. Usado pelo motor e pelas janelas.
(() => {
  // d: diâmetro nominal; b: comprimento roscado dos parafusos de rosca parcial
  const table = (columns, rows) => rows.trim().split("\n").map((row) => { const [size, ...v] = row.trim().split(/\s+/); return { size, ...Object.fromEntries(columns.split(" ").map((c, i) => [c, Number(v[i])])) }; });
  const LENGTHS = [3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 28, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 90, 100, 110, 120, 140, 160];
  const KINDS = {
    capscrew: { label: "Parafuso Allen cabeça cilíndrica", norm: "ISO 4762", group: "Parafusos", length: [1, 10], thread: true, sizes: table("d dk k s t b", `
      M2 2 3.8 2 1.5 1 16
      M2.5 2.5 4.5 2.5 2 1.1 17
      M3 3 5.5 3 2.5 1.3 18
      M4 4 7 4 3 2 20
      M5 5 8.5 5 4 2.5 22
      M6 6 10 6 5 3 24
      M8 8 13 8 6 4 28
      M10 10 16 10 8 5 32
      M12 12 18 12 10 6 36
      M16 16 24 16 14 8 44
      M20 20 30 20 17 10 52
      M24 24 36 24 19 12 60`) },
    flatscrew: { label: "Parafuso Allen cabeça chata", norm: "ISO 10642", group: "Parafusos", length: [1, 10], thread: true, sizes: table("d dk k s t b", `
      M3 3 6.72 1.86 2 1.1 18
      M4 4 8.96 2.48 2.5 1.5 20
      M5 5 11.2 3.1 3 1.9 22
      M6 6 13.44 3.72 4 2.2 24
      M8 8 17.92 4.96 5 3 28
      M10 10 22.4 6.2 6 3.6 32
      M12 12 26.88 7.44 8 4.3 36
      M16 16 33.6 8.8 10 4.8 44`) },
    hexbolt: { label: "Parafuso sextavado", norm: "ISO 4017", group: "Parafusos", length: [1, 10], thread: true, sizes: table("d s k", `
      M3 3 5.5 2
      M4 4 7 2.8
      M5 5 8 3.5
      M6 6 10 4
      M8 8 13 5.3
      M10 10 16 6.4
      M12 12 18 7.5
      M16 16 24 10
      M20 20 30 12.5
      M24 24 36 15`) },
    setscrew: { label: "Parafuso Allen sem cabeça", norm: "ISO 4026", group: "Parafusos", length: [1, 4], thread: true, sizes: table("d s t", `
      M3 3 1.5 2
      M4 4 2 2.5
      M5 5 2.5 3
      M6 6 3 3.5
      M8 8 4 5
      M10 10 5 6
      M12 12 6 8`) },
    nut: { label: "Porca sextavada", norm: "ISO 4032", group: "Porcas", thread: true, sizes: table("d s m", `
      M2 2 4 1.6
      M2.5 2.5 5 2
      M3 3 5.5 2.4
      M4 4 7 3.2
      M5 5 8 4.7
      M6 6 10 5.2
      M8 8 13 6.8
      M10 10 16 8.4
      M12 12 18 10.8
      M16 16 24 14.8
      M20 20 30 18
      M24 24 36 21.5`) },
    locknut: { label: "Porca autotravante", norm: "DIN 985", group: "Porcas", thread: true, sizes: table("d s m", `
      M3 3 5.5 4
      M4 4 7 5
      M5 5 8 5
      M6 6 10 6
      M8 8 13 8
      M10 10 17 10
      M12 12 19 12
      M16 16 24 16
      M20 20 30 20`) },
    washer: { label: "Arruela lisa", norm: "ISO 7089", group: "Arruelas e pinos", sizes: table("d d1 d2 h", `
      M2 2 2.2 5 0.3
      M2.5 2.5 2.7 6 0.5
      M3 3 3.2 7 0.5
      M4 4 4.3 9 0.8
      M5 5 5.3 10 1
      M6 6 6.4 12 1.6
      M8 8 8.4 16 1.6
      M10 10 10.5 20 2
      M12 12 13 24 2.5
      M16 16 17 30 3
      M20 20 21 37 3
      M24 24 25 44 4`) },
    dowel: { label: "Pino cilíndrico", norm: "ISO 2338", group: "Arruelas e pinos", length: [2, 5], sizes: table("d c", `
      2 2 0.35
      3 3 0.5
      4 4 0.63
      5 5 0.8
      6 6 1.2
      8 8 1.6
      10 10 2
      12 12 2.5`) },
    bearing: { label: "Rolamento de esferas", norm: "ISO 15", group: "Rolamentos", sizes: table("d D B", `
      623 3 10 4
      624 4 13 5
      625 5 16 5
      626 6 19 6
      688 8 16 5
      608 8 22 7
      6000 10 26 8
      6001 12 28 8
      6002 15 32 9
      6003 17 35 10
      6004 20 42 12
      6005 25 47 12
      6006 30 55 13
      6200 10 30 9
      6201 12 32 10
      6202 15 35 11
      6203 17 40 12
      6204 20 47 14
      6205 25 52 15`) },
    linear: { label: "Rolamento linear", norm: "LM-UU", group: "Rolamentos", sizes: table("d D L", `
      LM6UU 6 12 19
      LM8UU 8 15 24
      LM10UU 10 19 29
      LM12UU 12 21 30
      LM16UU 16 28 37`) },
  };
  const row = (p) => KINDS[p.kind]?.sizes.find((s) => s.size === p.size);
  const name = (p) => {
    const kind = KINDS[p.kind];
    return `${kind.label} ${p.kind === "dowel" ? `Ø${p.size}` : p.size}${kind.length ? ` × ${String(p.length).replace(".", ",")}` : ""}`;
  };
  // Menor comprimento que faz sentido, e o que se oferece
  const shortest = (kind, size) => { const s = row({ kind, size }); return kind === "setscrew" ? Math.max(3, Math.ceil(s.t + s.d * 0.15)) : kind === "flatscrew" ? s.k + s.d * 0.6 : kind === "dowel" ? s.c * 3 : 1; };
  const lengths = (kind, size) => { const def = KINDS[kind], s = row({ kind, size }); return def.length ? LENGTHS.filter((l) => l >= Math.max(shortest(kind, size), s.d * def.length[0]) && l <= Math.max(20, s.d * def.length[1])) : []; };
  // Quanto a peça desce abaixo da própria origem (para nascer apoiada na mesa)
  const below = (p) => { const s = row(p); return KINDS[p.kind].length ? (p.kind === "dowel" || p.kind === "setscrew" ? p.length / 2 : p.length) : (s.m ?? s.h ?? s.B ?? s.L) / 2; };
  globalThis.StandardParts = { KINDS, row, name, shortest, lengths, below };
})();
