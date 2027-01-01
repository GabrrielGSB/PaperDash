// Medição de desempenho do Player de música. Não é um teste: roda com  node ferramentas/desempenho.mjs musica
// Só quando a pessoa pedir expressamente: agentes/Guia_do_Projeto.md, receita 7.27
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { openApp } from "../base/app.mjs";

export const ficha = {
  modulo: "musica", nome: "Música",
  volumes: { faixas: { unidade: "faixas no player", pequeno: 10, medio: 60, grande: 500, extremo: 7680 } },
  contagens: { telas: "janelas montadas", leituras: "leituras do banco", gravacoes: "gravações" },
  tamanhos: { bytes: "bytes", html: "letras de HTML" },
  trocados: ["a página", "IndexedDB", "localStorage", "o áudio do navegador", "o player do YouTube", "as animações da janela de arquivos"],
  naoMede: ["o desenho na tela", "a leitura do HTML pelo navegador", "a leitura dos arquivos de áudio", "o YouTube", "a espera do banco", "as capas dos vídeos", "a pasta do computador", "as animações", "o custo das regras de estilo"],
  naoSeAplica: {}
};

/* ---- as faixas: sempre as mesmas para a mesma quantidade, com a ordem guardada ao contrário ---- */
const faixa = (i) => ({ track_id: `t${i}`, name: `Música número ${i} do álbum`, added_at: `2026-01-02T03:04:${String(i % 60).padStart(2, "0")}.${String(i % 1000).padStart(3, "0")}Z`, ...(i % 3 === 2 ? { kind: "yt-video", videoId: `video${i}`, url: `https://youtu.be/video${i}` } : { kind: "local", mime: "audio/mpeg", size: 4e6, blob: { size: 4e6 } }) });

class No {
  constructor() { this.achados = new Map(); this.dataset = {}; this.style = { setProperty() {} }; this.html = ""; this.textContent = ""; this.attrs = {}; }
  get classList() { return { add() {}, remove() {}, toggle() {}, contains: () => false }; }
  set innerHTML(v) { this.html = String(v); this.aoMudar?.(this.html); } get innerHTML() { return this.html; } insertAdjacentHTML() {}
  addEventListener() {} querySelector(q) { if (/rename-inp/.test(q)) return null; if (!this.achados.has(q)) this.achados.set(q, new No()); return this.achados.get(q); } querySelectorAll() { return []; }
  setAttribute(k, v) { this.attrs[k] = v; } getAttribute(k) { return this.attrs[k] ?? null; } appendChild() {} closest() { return null; } focus() {}
}
class Audio {
  constructor() { this.ouve = {}; this.paused = true; this.src = ""; this.duration = 200; this.currentTime = 30; }
  addEventListener(t, f) { (this.ouve[t] ||= []).push(f); } avisar(t) { for (const f of this.ouve[t] || []) f(); }
  async play() { this.paused = false; this.avisar("play"); } pause() { if (!this.paused) { this.paused = true; this.avisar("pause"); } } removeAttribute() { this.src = ""; }
}
// O banco de mentira responde com setTimeout sem espera, que no Windows leva até 15 ms
const comEspera = globalThis.setTimeout;
globalThis.setTimeout = (f, ms, ...resto) => (ms ? comEspera(f, ms, ...resto) : setImmediate(f, ...resto));

export async function preparar(volume, n) {
  const ordem = JSON.stringify(Array.from({ length: n }, (_, i) => `t${n - 1 - i}`)), pastas = JSON.stringify({ folders: Array.from({ length: 12 }, (_, i) => ({ id: `f${i}`, name: `Pasta ${i}`, parentId: null })), where: Object.fromEntries(Array.from({ length: n }, (_, i) => [`t${i}`, i % 2 ? `f${i % 12}` : ""]).filter(([, p]) => p)) });
  const app = openApp({ stores: { audio_tracks: Array.from({ length: n }, (_, i) => faixa(i)) }, local: { "paperdash-musica-order": ordem, "paperdash-musica-files": pastas } }), { ctx, DB } = app;
  const contas = { html: 0, telas: 0, leituras: 0, gravacoes: 0 }, real = DB._tx, nos = new Map();
  DB._tx = function (tabela, modo, ...resto) { contas[modo === "readwrite" ? "gravacoes" : "leituras"]++; return real.call(this, tabela, modo, ...resto); };
  const no = (id) => { if (!nos.has(id)) { const x = new No(); if (id === "music-player-popover") x.aoMudar = (h) => { contas.html += h.length; contas.telas++; }; nos.set(id, x); } return nos.get(id); };
  ctx.document = { documentElement: new No(), body: new No(), head: new No(), createElement: () => new No(), getElementById: no, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  Object.assign(ctx, { Audio, PDFileFx: { enter() {}, leave: (_g, _k, f) => f() }, setTimeout: () => 0, clearTimeout() {}, CSS: { escape: String } });
  ctx.navigator.onLine = false; // nada do YouTube é chamado
  ctx.URL = Object.assign(class extends URL {}, { createObjectURL: (b) => `blob:${b.size}-${Math.random()}`, revokeObjectURL() {} });
  for (const f of ["player", "youtube", "playlists", "tracks", "popover", "files"]) vm.runInContext(readFileSync(new URL(`../../js/modulos/musica/music-${f}.js`, import.meta.url), "utf8"), ctx, { filename: `music-${f}.js` });
  const m = { ...app, P: vm.runInContext("MusicPlayer", ctx), F: ctx.MusicFiles, contas, no, volume, n, ordem, pastas, contando: false };
  await m.P.init();
  m.F.el = no("music-files-win");
  for (let i = 0; i < Math.min(60, 6000 / n); i++) m.P.renderPopover(); // o JavaScript só acelera a montagem depois de umas dezenas de vezes
  return m;
}
export const contas = (m) => ({ ...m.contas });

const aberto = (m) => { m.P.isOpen = true; m.F.open = false; };
const fechado = (m) => { m.P.isOpen = false; m.F.open = false; };
const quantas = (html, trecho) => html.split(trecho).length - 1;
const local = (m, i) => { const l = (m.locais ||= m.P.tracks.filter((t) => t.kind === "local").map((t) => t.track_id)); return l[i % l.length]; };

// Abrir e fechar como o app: as faixas relidas, a janela, uma música e o fechamento
export async function ciclo(m) {
  await m.P.init();
  m.P.openPopover();
  await m.P.playTrack(local(m, 0));
  m.P.audio.pause();
  m.P.closePopover();
}

export const acoes = [
  {
    id: "carregar-faixas", nome: "Carregar as faixas ao abrir o app", grupo: "carregar", volume: "faixas", tipo: "abrir", contar: ["leituras"],
    antes(m) { fechado(m); m.P.tracks = []; },
    fazer: (m) => m.P.init(),
    conferir(m) { assert.equal(m.P.tracks.length, m.n); assert.equal(m.P.tracks[0].track_id, `t${m.n - 1}`); }
  },
  {
    id: "abrir-player", nome: "Abrir o player", grupo: "abrir", volume: "faixas", tipo: "abrir", contar: ["html", "telas"],
    antes: fechado,
    fazer: (m) => m.P.openPopover(),
    conferir: (m) => assert.equal(quantas(m.no("music-player-popover").innerHTML, "data-track-id="), m.n)
  },
  {
    id: "tocar-faixa", nome: "Tocar outra música, com o player aberto", grupo: "acoes", volume: "faixas", tipo: "clique", contar: ["telas"],
    antes(m, i) { aberto(m); m.vez = local(m, i + 1); },
    fazer: (m) => m.P.playTrack(m.vez),
    conferir(m) { assert.equal(m.P.currentTrackId, m.vez); assert.equal(m.P.isPlaying, true); }
  },
  {
    id: "andar-barra", nome: "Avançar a barra de progresso", grupo: "acoes", volume: "faixas", tipo: "gesto",
    antes(m, i) { aberto(m); m.P.audio.currentTime = i % 190; },
    fazer: (m) => m.P.updateProgressUI(),
    conferir: (m) => assert.equal(m.no("music-time-current").textContent, "0:00")
  },
  {
    id: "mudar-volume", nome: "Mudar o volume", grupo: "acoes", volume: "faixas", tipo: "gesto",
    fazer: (m, i) => m.P.setVolume((1 + (i % 9)) / 10),
    conferir: (m) => assert.equal(m.P.volume, 0.1)
  },
  {
    id: "reordenar", nome: "Mudar a ordem das faixas", grupo: "acoes", volume: "faixas", tipo: "clique",
    antes(m, i) { fechado(m); const ids = m.P.tracks.map((t) => t.track_id); ids.push(...ids.splice(i % 5, 1)); m.ids = ids; },
    fazer: (m) => m.P.reorderTracks(m.ids),
    conferir: (m) => assert.deepEqual(m.P.tracks.map((t) => t.track_id), m.ids)
  },
  {
    id: "abrir-gerenciador", nome: "Abrir o gerenciador de músicas", grupo: "abrir", volume: "faixas", tipo: "abrir",
    antes(m) { fechado(m); m.F.folderId = null; },
    fazer: (m) => m.F.toggle(true),
    conferir: (m) => assert.equal(quantas(m.no("music-files-win").querySelector(".md-studio-ex-grid").innerHTML, "data-key="), Math.ceil(m.n / 2) + 12)
  },
  {
    id: "renomear-faixa", nome: "Renomear uma faixa", grupo: "salvar", volume: "faixas", tipo: "salvar", contar: ["gravacoes", "telas"],
    antes: aberto,
    fazer: (m, i) => m.P.renameTrack("t0", `Nome novo ${i}`),
    conferir: async (m) => assert.equal((await m.DB.getAudioTrack("t0")).name, "Nome novo 0")
  },
  {
    id: "tamanho-guardado", nome: "Tamanho da ordem e das pastas", grupo: "tamanho", volume: "faixas",
    valor: (m) => ({ bytes: Buffer.byteLength(m.ordem) + Buffer.byteLength(m.pastas) })
  }
];
