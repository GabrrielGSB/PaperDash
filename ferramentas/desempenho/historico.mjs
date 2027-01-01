// Guarda e lê as medições de desempenho: as rodadas, o marco zero, os aceites e as cópias do código.
// Cada arquivo é uma chamada com um JSON dentro, para o painel abrir com duplo clique. Uma rodada nunca é reescrita.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { closeSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { FORMATO, pioras, resultado } from "./veredito.mjs";

const git = (raiz, ...args) => { const r = spawnSync("git", args, { cwd: raiz, encoding: "utf8" }); return r.status === 0 ? r.stdout.trimEnd() : null; };

/* ---- as datas, no horário do computador ---- */
const dois = (n) => String(n).padStart(2, "0");
export function agoraIso(d = new Date()) {
  const fuso = -d.getTimezoneOffset(), dia = `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
  return `${dia}T${dois(d.getHours())}:${dois(d.getMinutes())}:${dois(d.getSeconds())}${fuso < 0 ? "-" : "+"}${dois(Math.trunc(Math.abs(fuso) / 60))}:${dois(Math.abs(fuso) % 60)}`;
}
export const idDaRodada = (quando, modulo) => `${quando.slice(0, 10)}_${quando.slice(11, 19).replaceAll(":", "")}_${modulo}`;

// Os módulos, na ordem em que o painel os mostra. O id é a pasta em js/modulos/; "base" é js/base/ com os componentes
export const MODULOS = { quadro: "Quadro", lousa: "Lousa", markdown: "Markdown", latex: "LaTeX", pdf: "Leitor de PDF", estudo: "Estudo", model3d: "Modelagem 3D", spice: "SPICE Studio", graficos: "Gráficos", "cpp-studio": "C/C++ Studio", armazenamento: "Armazenamento", musica: "Música", tutoriais: "Tutoriais", base: "Base e componentes" };

/* ---- os arquivos ---- */
// Ao lado do repositório principal, mesmo quando o comando roda em uma cópia de trabalho do Git
export function pastaDados(raiz) {
  if (process.env.PAPERDASH_DESEMPENHO) return resolve(process.env.PAPERDASH_DESEMPENHO);
  const comum = git(raiz, "rev-parse", "--git-common-dir");
  return join(dirname(comum ? dirname(resolve(raiz, comum)) : resolve(raiz)), "Análises", "Desempenho", "dados");
}

export const embrulhar = (funcao, dados) => `desempenho.${funcao}(${JSON.stringify(dados, null, 1)});\n`;
export const desembrulhar = (texto) => JSON.parse(texto.slice(texto.indexOf("(") + 1, texto.lastIndexOf(")")));

// Escreve ao lado e troca: uma queda no meio não deixa um arquivo pela metade
function gravar(arquivo, texto) {
  mkdirSync(dirname(arquivo), { recursive: true });
  writeFileSync(`${arquivo}.novo`, texto);
  renameSync(`${arquivo}.novo`, arquivo);
}
const lerLista = (arquivo) => (existsSync(arquivo) ? desembrulhar(readFileSync(arquivo, "utf8")) : []);

export function abrirHistorico(dados) {
  const em = (...partes) => join(dados, ...partes), avisos = [];
  const h = {
    dados, avisos,
    // Da mais antiga à mais nova. Um arquivo cortado no meio, ou de um formato mais novo, fica de fora com um aviso
    rodadas(modulo = null) {
      if (!existsSync(em("rodadas"))) return [];
      return readdirSync(em("rodadas")).filter((f) => f.endsWith(".js") && (!modulo || f.endsWith(`_${modulo}.js`))).sort().flatMap((f) => {
        try {
          const r = desembrulhar(readFileSync(em("rodadas", f), "utf8"));
          if (!(r.formato <= FORMATO)) throw new Error("formato mais novo que este comando");
          return [r];
        } catch (e) { avisos.push(`A rodada ${f} não pôde ser lida: ${e.message}`); return []; }
      });
    },
    // Só uma rodada com veredito serve de ponto de comparação
    ultima: (modulo) => h.rodadas(modulo).findLast((r) => r.qualidade.ok) || null,
    referencias: (modulo) => lerLista(em("referencias", `${modulo}.js`)),
    aceites: (modulo) => lerLista(em("aceites", `${modulo}.js`)),
    gravarReferencias: (modulo, lista) => gravar(em("referencias", `${modulo}.js`), embrulhar("referencia", lista)),
    aceitar: (modulo, rodada, motivo, quando = agoraIso()) => gravar(em("aceites", `${modulo}.js`), embrulhar("aceite", [...h.aceites(modulo), { modulo, rodada, motivo, quando }])),
    gravarRodada(r) {
      const arquivo = em("rodadas", `${r.id}.js`);
      if (existsSync(arquivo)) throw new Error(`A rodada ${r.id} já existe.`);
      gravar(arquivo, embrulhar("rodada", r));
      h.refazerIndice();
    },
    // O bastante para o painel desenhar todos os módulos sem abrir cada rodada. Pode ser apagado: é refeito daqui
    refazerIndice() {
      const antes = avisos.length, todas = h.rodadas(), medidos = [...new Set(todas.map((r) => r.modulo))];
      const motivos = (lista) => new Map(medidos.flatMap(lista).filter((x) => x.rodada).map((x) => [x.rodada, x.motivo || ""]));
      const aceites = motivos(h.aceites), pisos = motivos((m) => h.referencias(m).filter((r) => !r.marcoZero));
      gravar(em("indice.js"), embrulhar("indice", {
        formato: FORMATO, geradoEm: agoraIso(), marcoZero: h.marcoZero()?.match(/\d{4}-\d\d-\d\d/)?.[0] || null,
        modulos: Object.entries(MODULOS).map(([id, nome]) => ({ id, nome })), avisos: avisos.splice(antes),
        rodadas: todas.map((r) => ({ ...linhaDoIndice(r, aceites.has(r.id)), ...(aceites.has(r.id) ? { motivo: aceites.get(r.id) } : {}), ...(pisos.has(r.id) ? { novoPiso: pisos.get(r.id) } : {}) }))
      }));
    },
    /* ---- as cópias do código ---- */
    codigo: (nome) => em("codigo", nome),
    temCodigo: (nome) => !!nome && existsSync(em("codigo", nome)),
    marcoZero: () => (existsSync(em("codigo")) ? readdirSync(em("codigo")).find((f) => /^marco-zero_.*\.tar\.gz$/.test(f)) || null : null),
    guardarCodigo(pasta, nome) { mkdirSync(em("codigo"), { recursive: true }); writeFileSync(em("codigo", `${nome}.novo`), compactar(pasta)); renameSync(em("codigo", `${nome}.novo`), em("codigo", nome)); },
    // Ficam a referência, a última rodada e a cópia do --antes. Só saem as deste módulo, que este comando criou
    limparCodigo(modulo, manter) {
      for (const f of readdirSync(em("codigo"))) if (new RegExp(`^${modulo}_([0-9a-f]{12}|antes)\\.tar\\.gz$`).test(f) && !manter.includes(f)) rmSync(em("codigo", f));
    }
  };
  return h;
}

export function linhaDoIndice(r, aceita) {
  const verditos = r.medidas.map((m) => m.veredito.anterior), pior = pioras(r.medidas).filter((m) => m.anterior > 0).sort((a, b) => b.agora / b.anterior - a.agora / a.anterior)[0];
  return {
    id: r.id, modulo: r.modulo, nome: r.nome, quando: r.quando, versao: r.codigo.versao, maquina: r.maquina.id, nivel: r.nivel, completo: r.completo, ok: r.qualidade.ok, marcoZero: !!r.marcoZero,
    saldo: r.saldo, resultado: resultado(r.medidas, r.qualidade.ok), aceita,
    pior: verditos.filter((v) => v === "piorou").length, melhor: verditos.filter((v) => v === "melhorou").length, igual: verditos.filter((v) => v === "igual").length,
    destaque: pior ? [pior.nome, pior.medida, pior.anterior, pior.agora, pior.unidade] : null, ateOndeVai: Object.values(r.ateOndeVai || {}).map((v) => [v.n, v.unidade])[0] || null, crescem: r.medidas.filter((m) => m.cresceDemais).length
  };
}

/* ---- o código medido ---- */
export const COMMIT_DO_MARCO_ZERO = "ff684f8c6d9a2ecd1750639d8cc9a8193269f91d"; // as bibliotecas que a cópia de 31/12/2026 usava
const SOLTOS = ["index.html", "boas-vindas.html", "sw.js", "manifest.webmanifest"];
const andar = (raiz, pasta) => (!existsSync(join(raiz, pasta)) ? [] : statSync(join(raiz, pasta)).isFile() ? [pasta] : readdirSync(join(raiz, pasta), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? andar(raiz, `${pasta}/${e.name}`) : [`${pasta}/${e.name}`])).sort());

// O código da pasta do projeto, para um lugar onde ninguém mexe. De vendor/, só o que mudou: o que a bancada usa vem de copiarVendor()
export function copiarCodigo(raiz, destino) {
  const mudados = (git(raiz, "status", "--porcelain", "-uall", "--", "vendor") || "").split("\n").filter((l) => l && l[1] !== "D" && l[0] !== "D").map((l) => l.slice(3).replaceAll('"', ""));
  for (const item of ["js", "css", ...SOLTOS, ...mudados]) if (existsSync(join(raiz, item))) cpSync(join(raiz, item), join(destino, item), { recursive: true });
}

export function extrairCodigo(arquivo, destino) {
  mkdirSync(destino, { recursive: true });
  const entrada = openSync(arquivo, "r"), r = spawnSync("tar", ["-xzf", "-"], { cwd: destino, stdio: [entrada, "ignore", "pipe"], encoding: "utf8" });
  closeSync(entrada);
  if (r.status !== 0) throw new Error(`A cópia do código não pôde ser aberta: ${r.stderr || r.error?.message}`);
}

// As bibliotecas que a bancada do módulo abre (`vendor`, na ficha): do commit daquele código ou, sem ele, as da pasta de agora.
// Vai antes do código, que traz por cima o que estava mudado
export function copiarVendor(raiz, commit, nomes, destino) {
  if (!nomes.length) return;
  mkdirSync(destino, { recursive: true });
  const pastas = nomes.map((n) => `vendor/${n}`), falta = pastas.find((p) => !existsSync(join(raiz, p)));
  if (falta) throw new Error(`A ficha pede ${falta}, que não existe.`);
  const a = commit && spawnSync("git", ["archive", "--format=tar", commit, ...pastas], { cwd: raiz, maxBuffer: 2 ** 29 });
  if (a?.status === 0 && spawnSync("tar", ["-xf", "-"], { cwd: destino, input: a.stdout }).status === 0) return;
  for (const p of pastas) cpSync(join(raiz, p), join(destino, p), { recursive: true });
}

// O código de um commit, para medir de novo uma rodada que não tem mais cópia
export function extrairDoCommit(raiz, commit, destino) {
  mkdirSync(destino, { recursive: true });
  const a = spawnSync("git", ["archive", "--format=tar", commit, "js", "css", ...SOLTOS], { cwd: raiz, maxBuffer: 2 ** 29 }), b = a.status === 0 && spawnSync("tar", ["-xf", "-"], { cwd: destino, input: a.stdout });
  if (!b || b.status !== 0) throw new Error(`O código do commit ${commit} não pôde ser lido: ${a.stderr}`);
}

// A página que mostra os resultados, para junto dos dados: abre com duplo clique. Só quando a pasta tem o nome que ela procura
export function copiarPainel(dados) {
  if (basename(dados) !== "dados") return;
  const origem = fileURLToPath(new URL("painel", import.meta.url)), destino = dirname(dados);
  for (const f of readdirSync(origem)) {
    const para = f.endsWith(".html") ? join(destino, f) : join(destino, "painel", f);
    mkdirSync(dirname(para), { recursive: true });
    cpSync(join(origem, f), para, { recursive: true });
  }
  // As fontes do app, que o estilo.css procura aqui
  const fontes = fileURLToPath(new URL("../../vendor/fonts", import.meta.url));
  for (const f of ["font-2.woff2", "font-4.woff2", "font-10.woff2"]) { mkdirSync(join(destino, "painel", "fontes"), { recursive: true }); cpSync(join(fontes, f), join(destino, "painel", "fontes", f)); }
}

// Um .tar.gz comum, feito aqui: o tar do sistema levava 10 segundos para o mesmo arquivo
function compactar(pasta) {
  const blocos = [];
  for (const nome of ["js", "css", "vendor"].flatMap((p) => andar(pasta, p)).concat(SOLTOS.filter((f) => existsSync(join(pasta, f))))) {
    const corpo = readFileSync(join(pasta, nome)), h = Buffer.alloc(512), corte = nome.length > 100 ? nome.indexOf("/", nome.length - 101) : -1;
    if (nome.length > 100 && (corte < 0 || corte > 155)) throw new Error(`Caminho comprido demais: ${nome}`);
    h.write(nome.slice(corte + 1), 0);
    h.write("0000644\0" + "0000000\0".repeat(2) + `${corpo.length.toString(8).padStart(11, "0")}\0` + "00000000000\0" + "        0", 100);
    h.write("ustar\0" + "00", 257);
    if (corte > 0) h.write(nome.slice(0, corte), 345);
    h.write(`${h.reduce((s, b) => s + b, 0).toString(8).padStart(6, "0")}\0 `, 148);
    blocos.push(h, corpo, Buffer.alloc((512 - (corpo.length % 512)) % 512));
  }
  return gzipSync(Buffer.concat([...blocos, Buffer.alloc(1024)]));
}

// Um código curto do conteúdo: diz se dois códigos são o mesmo. Fim de linha não conta
function marcar(raiz, arquivos) {
  const soma = createHash("sha256");
  for (const f of arquivos) soma.update(`${f}\n${readFileSync(join(raiz, f), "latin1").replaceAll("\r", "")}\n`);
  return soma.digest("hex").slice(0, 12);
}
export const marcas = (raiz, pastas, modulo) => ({
  modulo: marcar(raiz, pastas.flatMap((p) => andar(raiz, p))),
  base: marcar(raiz, ["js/base", "js/componentes"].flatMap((p) => andar(raiz, p))),
  css: marcar(raiz, andar(raiz, "css").filter((f) => f.includes(modulo)))
});

export function versaoDoCodigo(raiz) {
  return {
    versao: /^VERSION = "([^"]+)"/m.exec(readFileSync(join(raiz, "ferramentas", "gerar_manifesto.py"), "utf8"))?.[1] || null,
    commit: git(raiz, "rev-parse", "--short", "HEAD"), ramo: git(raiz, "branch", "--show-current"), semCommit: !!git(raiz, "status", "--porcelain", "--", "js", "css", "vendor")
  };
}
