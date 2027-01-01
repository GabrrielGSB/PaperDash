// Painel de desempenho: lê os dados. Cada arquivo de dados/ é uma chamada, como desempenho.rodada({...}), que cai aqui.
// Com <script>, e não com fetch: em uma página aberta do disco, o navegador não deixa ler arquivos de outro jeito.
// O original fica em ferramentas/desempenho/painel/. A cópia junto dos dados é refeita a cada medição: não a edite.
(function (root) {
  "use strict";
  const FORMATO = 1; // o mais novo que esta página entende
  const guardado = { indice: null, rodadas: new Map() };

  root.desempenho = {
    indice(d) { guardado.indice = d; },
    rodada(d) { guardado.rodadas.set(d.id, d); }
  };

  // Um arquivo que falta ou está cortado não impede os outros
  const carregar = (caminho) => new Promise((pronto) => {
    const s = root.document.createElement("script");
    s.src = caminho;
    s.onload = () => { s.remove(); pronto(true); };
    s.onerror = () => { s.remove(); pronto(false); };
    root.document.head.appendChild(s);
  });
  // Os nomes vêm do índice: só passa o que o comando de medir escreveria
  const nomeSeguro = (n) => /^[\w-]+$/.test(n);

  async function indice() {
    await carregar("dados/indice.js");
    const i = guardado.indice;
    if (!i || !Array.isArray(i.rodadas)) return { situacao: "sem-indice" };
    if (i.formato > FORMATO) return { situacao: "formato-novo" };
    return { situacao: i.rodadas.length ? "ok" : "vazio", indice: i };
  }

  // As rodadas de um módulo, da mais antiga à mais nova, e as que não abriram
  async function modulo(id, linhas) {
    const falhas = [], doModulo = linhas.filter((r) => r.modulo === id && nomeSeguro(r.id));
    await Promise.all(doModulo.filter((r) => !guardado.rodadas.has(r.id)).map((r) => carregar(`dados/rodadas/${r.id}.js`)));
    const rodadas = doModulo.flatMap((l) => {
      const r = guardado.rodadas.get(l.id);
      if (r && r.formato <= FORMATO && Array.isArray(r.medidas)) return [r];
      falhas.push({ id: l.id, quando: l.quando, motivo: r ? "formato-novo" : "nao-abriu" });
      return [];
    });
    return { rodadas, falhas };
  }

  root.PainelLeitura = { FORMATO, indice, modulo };
})(window);
