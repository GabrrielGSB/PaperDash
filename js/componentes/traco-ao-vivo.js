/* O traço enquanto é feito, na Lousa e no Leitor de PDF: o que refazer a cada quadro e quanto a ponta anda na frente da caneta.
   Quem usa cuida do canvas e dos gestos.

   Não ligue `desynchronized` nesses canvas. Em alguns tablets, o navegador passa a mostrá-los por fora da página, sem transparência:
   enquanto a caneta desenha, tudo o que está atrás fica preto. O atraso é compensado aqui, com a previsão do movimento.

   A cada quadro só muda o fim do traço. O retângulo em volta dele é limpo, e volta só o que passa por ali. */
const LiveInk = {
  CHUNK: 16, // trechos por pedaço do traço
  PLAIN: [[0, 1]], // uma camada só. Cada uma é [quanto passa da largura do traço, em px, opacidade]; a primeira é a mais larga

  // look: { color, line, dpr, sx, sy, ox, oy, clip, layers }. Os pontos vêm em qualquer medida: sx, sy, ox e oy levam ao canvas, onde
  // valem `line` (a largura) e `clip` (até onde pintar). raw: onde a caneta está, se ainda não virou ponto; guess: a previsão
  stroke(look) {
    return { points: [], raw: null, guess: [], chunks: [], done: 0, tail: [], tip: null, dpr: 1, layers: this.PLAIN, ...look };
  },

  /* ---------- a previsão ---------- */
  // Aonde a caneta deve chegar enquanto o quadro não aparece, em pontos da tela: [{ x, y }]. O navegador prevê; aqui se decide quanto
  // vale. Escrevendo, até o tanto que ela andou no último quadro: mais que isso, a ponta sai do caminho nas curvas. Em um risco que segue
  // reto há alguns quadros, a metade a mais, se a mão não estiver freando: ela freia antes de virar.
  // track: { x, y } do evento anterior, guardado por quem chama. bold: arrisca sempre, para o que não fica no papel
  ahead(track, e, { max = 40, bold = false } = {}) {
    const dx = e.clientX - track.x, dy = e.clientY - track.y, moved = Math.hypot(dx, dy), before = Math.hypot(track.dx, track.dy) || 0;
    const turn = moved && before ? (dx * track.dx + dy * track.dy) / (moved * before) : 0; // 1: seguiu reto
    Object.assign(track, { x: e.clientX, y: e.clientY, dx, dy, straight: turn > 0.97 ? (track.straight || 0) + 1 : 0 });
    if (moved < 5 || e.pointerType === "mouse") return []; // devagar, a ponta já acompanha, e a previsão só tremeria
    const steady = bold || (track.straight > 3 && moved >= before * 0.95), reach = Math.min(steady ? max : 28, moved * (steady ? 1.5 : 1)), out = [];
    for (const ev of e.getPredictedEvents?.() || []) {
      const px = ev.clientX - e.clientX, py = ev.clientY - e.clientY, far = Math.hypot(px, py);
      if (px * dx + py * dy <= 0) break; // para trás não ajuda
      const cut = Math.min(1, reach / far);
      out.push({ x: e.clientX + px * cut, y: e.clientY + py * cut });
      if (cut < 1) break;
    }
    return out;
  },

  /* ---------- o desenho ---------- */
  // Um quadro. all: os traços que dividem o mesmo lugar no canvas, na ordem em que foram feitos
  draw(ctx, st, all = [st]) {
    const { points: p, done: from } = st, n = p.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (!n) return;
    if (!st.straight) {
      // O que não depende mais dos próximos pontos entra em um pedaço e não é mais refeito
      for (let k = from + 1; k <= n - 2; k++) {
        let chunk = st.chunks[st.chunks.length - 1];
        if (!chunk || chunk.to - chunk.from + 1 >= this.CHUNK) st.chunks.push(chunk = { from: k, to: k, box: [Infinity, Infinity, -Infinity, -Infinity] });
        chunk.to = st.done = k;
        for (const q of [p[k - 1], p[k], p[k + 1]]) this.widen(chunk.box, q);
      }
      // A ponta: do fim da parte firme até a caneta
      const last = p[n - 1], ahead = [...(n > 1 ? [last] : []), ...(st.raw && st.raw !== last ? [st.raw] : []), ...st.guess];
      st.tail = ahead.length ? [n > 2 ? mid(p[n - 2], last) : p[0], ...ahead] : [];
    }
    const box = st.tip ? [...st.tip] : [Infinity, Infinity, -Infinity, -Infinity];
    st.tip = [Infinity, Infinity, -Infinity, -Infinity];
    for (const q of st.tail) this.widen(st.tip, q);
    for (const q of [...(st.straight ? [] : p.slice(from)), ...st.tail]) this.widen(box, q);
    this.paint(ctx, st, this.area(st, box), all);
  },

  // A tela inteira do traço, de novo: ela mudou de lugar ou de tamanho
  redraw(ctx, st, all = [st]) {
    this.paint(ctx, st, st.clip, all);
  },

  // straight: uma forma, de linhas retas, que muda inteira a cada quadro
  drawShape(ctx, st, spots) {
    st.straight = true;
    st.tail = spots;
    this.draw(ctx, st);
  },

  widen(box, [x, y]) {
    if (x < box[0]) box[0] = x;
    if (y < box[1]) box[1] = y;
    if (x > box[2]) box[2] = x;
    if (y > box[3]) box[3] = y;
  },

  // Até onde o traço pinta, a partir do meio dele
  reach: (st) => (st.line + st.layers[0][0] * st.dpr) / 2 + 2,

  // A caixa, dos pontos para o canvas, com essa folga
  area(st, [x0, y0, x1, y1]) {
    const r = this.reach(st), [cx0, cy0, cx1, cy1] = st.clip;
    return [Math.max(cx0, Math.floor(x0 * st.sx + st.ox - r)), Math.max(cy0, Math.floor(y0 * st.sy + st.oy - r)), Math.min(cx1, Math.ceil(x1 * st.sx + st.ox + r)), Math.min(cy1, Math.ceil(y1 * st.sy + st.oy + r))];
  },

  // Cada camada é um traço só, do começo ao fim: assim a transparência não escurece nas emendas
  paint(ctx, { layers }, [x0, y0, x1, y1], all) {
    if (!(x1 > x0 && y1 > y0)) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, x1 - x0, y1 - y0);
    ctx.clip();
    ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
    ctx.lineCap = ctx.lineJoin = "round";
    for (const [extra, alpha] of layers) for (const st of all) {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = st.color;
      ctx.lineWidth = st.line + extra * st.dpr;
      this.trace(ctx, st, [x0, y0, x1, y1]);
    }
    ctx.restore();
  },

  // O traço dentro do retângulo. O trecho k faz a curva no ponto k, do meio do anterior ao meio do seguinte, como no traço pronto.
  // Os pedaços descartam de uma vez o que está longe; nos de perto, só entram os trechos que passam por ali
  trace(ctx, st, [x0, y0, x1, y1]) {
    const { points: p, tail } = st, X = (q) => q[0] * st.sx + st.ox, Y = (q) => q[1] * st.sy + st.oy;
    const half = (a, b) => [(X(a) + X(b)) / 2, (Y(a) + Y(b)) / 2], r = this.reach(st);
    const near = (a, b, c, d) => a * st.sx + st.ox - r <= x1 && c * st.sx + st.ox + r >= x0 && b * st.sy + st.oy - r <= y1 && d * st.sy + st.oy + r >= y0;
    ctx.beginPath();
    for (const { from, to, box } of st.chunks) {
      if (!near(...box)) continue;
      for (let k = from, on = false; k <= to; k++) {
        const a = p[k - 1], b = p[k], c = p[k + 1];
        if (!near(Math.min(a[0], b[0], c[0]), Math.min(a[1], b[1], c[1]), Math.max(a[0], b[0], c[0]), Math.max(a[1], b[1], c[1]))) { on = false; continue; }
        if (!on) ctx.moveTo(...(k === 1 ? [X(a), Y(a)] : half(a, b)));
        ctx.quadraticCurveTo(X(b), Y(b), ...half(b, c));
        on = true;
      }
    }
    if (tail.length > 1) {
      ctx.moveTo(X(tail[0]), Y(tail[0]));
      for (let i = 1; i < tail.length - 1; i++) {
        if (st.straight) ctx.lineTo(X(tail[i]), Y(tail[i]));
        else ctx.quadraticCurveTo(X(tail[i]), Y(tail[i]), ...half(tail[i], tail[i + 1]));
      }
      ctx.lineTo(X(tail[tail.length - 1]), Y(tail[tail.length - 1]));
    }
    ctx.stroke();
  }
};
