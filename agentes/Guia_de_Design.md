# Guia de design do PaperDash

O visual que o app tem hoje, para tela nova nascer igual ao resto. Levantado do código em 30/12/2026.

- **Use este guia** antes de criar ou mudar algo que aparece na tela.
- Cada padrão cita o arquivo de onde vem. Na dúvida, o código vale: copie o vizinho e corrija o guia.
- **Recomendado** é o que usar em coisa nova. **Divergências** (parte 16) são diferenças que já existem; não as espalhe, e só as conserte se alguém pedir.
- O Tailwind é um arquivo pronto (`vendor/tailwind.min.css`): classe que não está nele fica em `css/base/utilitarios.css` (cores `dark:` em `tema-escuro.css`). Sem regra, a classe não faz nada e não dá erro. Regras completas na parte 5 do [Guia do Projeto](Guia_do_Projeto.md).

---

## 1. Ideia geral

1. Base **slate** (cinza-azulado) com destaque **índigo**. Claro e escuro, sempre os dois.
2. **Controles afundados:** o botão parece um rebaixo na superfície e afunda mais ao apertar. **Ligado fica roxo.**
3. **Janelas soltas de vidro:** meio transparentes, com espessura embaixo e à direita.
4. **Ações de janela nos cantos:** fechar, ajuda, salvar e excluir são formas presas à borda, e não botões no meio.
5. Movimento curto, que começa rápido e assenta devagar.
6. Texto pequeno e denso, em português, com frases curtas.

---

## 2. Cores

São as cores do Tailwind. `brand` é o índigo. Origem: `vendor/tailwind.min.css`, `css/base/tema-escuro.css`, `index.html`.

### Superfícies e texto

| Uso | Claro | Escuro |
|---|---|---|
| Fundo da página | `slate-50` #f8fafc | `slate-950` #020617 |
| Cartão, janela opaca, popover | #ffffff | `slate-900` #0f172a |
| Cabeçalho | #eaeff6 | #0a1122 |
| Poço (botão ou campo afundado) | `slate-200` #e2e8f0 | #050914 |
| Poço sob o mouse | #e2e8f0, mais claro | #1a2440 |
| Borda | `slate-200` #e2e8f0 ou `slate-300` #cbd5e1 | `slate-800` #1e293b ou `slate-700` #334155 |
| Texto | #0f172a a #1e293b | #f1f5f9 |
| Texto secundário | `slate-600` #475569 | `slate-300` #cbd5e1 |
| Texto apagado | `slate-500` #64748b | `slate-400` #94a3b8 ou #a9b6c9 (sobre vidro) |

Sobre vidro, o texto apagado sobe um degrau: #334155 no claro e #cbd5e1 no escuro (`css/componentes/vidro.css`, `css/modulos/lousa/lousa.css`). `slate-400` como texto no claro é fraco: não use.

### Destaque e estados

| Uso | Claro | Escuro |
|---|---|---|
| Destaque (foco, contorno, seleção) | `brand-500` #6366f1 | #6366f1 ou #818cf8 |
| Botão principal, ligado | #4f46e5; degradê `linear-gradient(#4f46e5, #6366f1)` | o mesmo |
| Texto ou ícone de destaque | #4f46e5 | #a5b4fc ou #c7d2fe |
| Fundo de item selecionado | `rgba(99, 102, 241, 0.14)` | `rgba(99, 102, 241, 0.24)` |
| Sucesso, salvar, rodar | #059669 ou #15803d | #10b981 ou #4ade80 |
| Aviso | #d97706 (texto #b45309) | #fbbf24 |
| Erro, excluir | #dc2626 (botão `rose-600` #e11d48) | #f87171 ou #fda4af |

Cor nunca é o único sinal: junte forma, ícone ou texto.

---

## 3. Tipografia

Origem: `vendor/fonts/fonts.css`, `vendor/tailwind.min.css`.

- **Inter** (400 a 700) para a interface. **JetBrains Mono** (400 e 500) para código, valores e medidas. Nada de outra fonte nem de CDN.
- Números que mudam: `font-variant-numeric: tabular-nums`.

| Papel | Tamanho e peso |
|---|---|
| Título de janela | 14 a 16px (`text-base`), 700 |
| Título de seção ou de campo | 12px, 700, maiúsculas, `tracking-wider`, apagado |
| Texto, botão, item de lista | 12px (`text-xs`), 600 nos botões |
| Explicação abaixo do título | 11px |
| Selo, legenda | 10 a 11px, 700 |
| Campo de texto | 12 a 14px (`text-xs sm:text-sm`) |

**Recomendado:** 11, 12, 13 e 14px. Não crie tamanhos quebrados (11,5 e 12,5px existem em muitos lugares). Abaixo de 10px, só rótulo dentro de desenho.

---

## 4. Espaçamentos

Origem: classes do Tailwind em `index.html` e `css/componentes/`.

- Passos de 4px: 4, 8, 12, 16. Meios passos de 2px (6, 10, 14) para ajuste fino.
- Entre botões de uma barra: 4 a 8px.
- Entre campos de uma janela: 8 a 16px (`space-y-2`, `space-y-4`).
- Folga interna: janela 16 a 20px (`p-4`, `p-5`); barra 6 a 8px por 10 a 12px; cartão 10 a 14px.
- Entre o painel flutuante e a borda da área: 10px.

---

## 5. Cantos

| Onde | Raio | Origem |
|---|---|---|
| Selo, contador, pílula | `999px` | geral |
| Botão redondo, botão flutuante | `50%` | `lousa.css`, `tela-cheia.css` |
| Botão pequeno de ferramenta (2rem) | `0.6rem` (~10px) | `quadro.css`, `lousa.css` |
| Botão do cabeçalho | `0.75rem` (12px) | `css/base/shell.css` |
| Campo e botão de texto | `rounded-xl` (12px) | `index.html` |
| Item de lista, menu suspenso | `rounded-lg` (8px) a 10px | `pd-select.css` |
| Cartão, seção | `rounded-2xl` (16px) | `index.html` |
| Janela de vidro | 22px | `vidro.css` |
| Editor do menu circular | 26px | `menu-circular.css` |

**Recomendado:** 8, 10, 12, 16, 22 e 999px.

---

## 6. Sombras e relevo

### O poço (controle afundado)

Origem: `css/componentes/relevo.css` (`.nav-icon-3d.header-action-3d`).

```css
/* claro */  background: #e2e8f0;
box-shadow: inset 0 3px 6px rgba(15, 23, 42, 0.3), inset 0 -1px 0 rgba(255, 255, 255, 0.8), 0 1px 0 rgba(255, 255, 255, 0.7);
/* escuro */ background: #050914;
box-shadow: inset 0 4px 8px rgba(0, 0, 0, 0.85), inset 0 -1px 1px rgba(148, 163, 184, 0.2), 0 1px 0 rgba(148, 163, 184, 0.22);
/* ligado, nos dois */ background: linear-gradient(#4f46e5, #6366f1); color: #fff;
box-shadow: inset 0 3px 4px -1px #3730a3, inset 0 -1px 0 #a5b4fc, 0 1px 0 rgba(165, 180, 252, 0.45);
```

Botão e campo de texto usam o mesmo desenho; no campo a sombra é um pouco mais fraca (`quadro.css`, janela do cartão).

### O cartão com espessura

Para blocos grandes sobre a página (barra, coluna, cartão): degradê 160°, borda #dbe3ee (escuro #2b3a57) e quatro sombras de 1px em escada, mais uma difusa. Origem: `quadro.css` (`.kanban-toolbar`, `.kanban-column`), `pdf.css` (`--pdf-card-shadow`).

### Flutuantes

Menu e popover: `0 12px 28px rgba(15, 23, 42, 0.16 a 0.22)`; no escuro, preto com 0.45 a 0.55.

---

## 7. Vidro

Para janelas e painéis que flutuam sobre o conteúdo. Origem: `css/componentes/vidro.css` (receita das janelas de arquivos), `menu-circular.css` (`.radial-ed-win`).

**Recomendado:**

```css
border: 2.5px solid rgba(100, 116, 139, 0.45); border-radius: 22px;
backdrop-filter: blur(10px) saturate(1.8) brightness(1.1); /* e -webkit- */
background: linear-gradient(155deg, rgba(255, 255, 255, 0.7), rgba(226, 232, 240, 0.55));
box-shadow: 1px 1px 0, 2px 2px 0, 3px 3px 0, 4px 4px 0 (rgba(100, 116, 139, 0.3)), 12px 20px 40px rgba(15, 23, 42, 0.3);
/* escuro */
border-color: rgba(203, 213, 225, 0.16);
background: linear-gradient(155deg, rgba(30, 42, 74, 0.56), rgba(15, 23, 42, 0.46) 55%, rgba(10, 15, 31, 0.54));
```

- Um `::after` faz o chanfro iluminado por dentro.
- Se a janela abre menus próprios, ponha o vidro no `::before`: `backdrop-filter` na janela prende os menus dentro dela.
- Dentro do vidro, só véus: `rgba(15, 23, 42, 0.06)` no claro, `rgba(2, 6, 23, 0.26)` no escuro; linhas `rgba(100, 116, 139, 0.28)` e `rgba(148, 163, 184, 0.16)`.
- **Sobre Lousa, canvas ou 3D**, que redesenham sempre: sem `backdrop-filter`; use fundo quase opaco (0.96). Na Lousa, respeite `body.board-lite-blur` (`lousa.css`).
- O fundo atrás de uma janela de vidro escurece pouco (`rgba(15, 23, 42, 0.3)`), sem desfoque.

---

## 8. Botões

| Tipo | Quando | Como | Origem |
|---|---|---|---|
| **Afundado com ícone** (recomendado para ferramentas) | barras, cabeçalho, dentro de janelas | `nav-icon-3d header-action-3d` mais a classe de tamanho do módulo | `relevo.css`, `shell.css` |
| **Principal** | a ação da janela | `bg-brand-600 hover:bg-brand-700 text-white rounded-xl px-4 py-2 text-xs font-semibold` | `index.html` |
| **Secundário** | Cancelar | texto slate, sem fundo; `hover:bg-slate-100` (escuro `slate-800`) | `index.html` |
| **Perigo** | excluir | `bg-rose-600 hover:bg-rose-700 text-white` | `index.html` (`confirm-modal`) |
| **Plano pequeno** | barras de texto dentro do SPICE | `.spice-btn`, `.spice-btn-primary` | `spice.css` |

**Tamanhos do afundado:** cabeçalho 2,65rem; ação de módulo 2,4 a 2,5rem; ferramenta 2rem; mínimo 1,6rem. Ícone com 1,05 a 1,25rem.

**Comportamento:** sob o mouse, desce 1px e clareia (no escuro, fundo #1a2440 e `brightness(1.2)`); apertado, desce 2px; desligado, opacidade 0.4 a 0.45 sem cursor de clique; ligado, `data-active="true"`.

### Ações nos cantos da janela

| Ação | Forma | Cor ao apontar | Classe |
|---|---|---|---|
| Fechar | quarto de círculo de 52px no canto superior direito | vermelho #e11d48 | `.files-win-close` (janelas listadas em `vidro.css`) ou `.radial-ed-close-btn` |
| Ajuda | névoa que desce da borda, à esquerda do fechar | roxo | `.files-win-help` |
| Salvar | quarto de círculo no canto inferior direito | verde #059669 | `.radial-ed-save-btn` |
| Excluir, Duplicar | quarto de círculo e meia-lua no canto inferior esquerdo | vermelho, índigo | `.kb-win-edge-btn` |

Em repouso ficam cinza ou fracos (opacidade 0.75) e acendem com `drop-shadow` da própria cor.

### Ligar, desligar e escolher

| Controle | Quando | Origem |
|---|---|---|
| `.opt-toggle` (item inteiro é o botão, barra lateral acende) | configurações com explicação | `css/acabamento/configuracoes.css` |
| `.pd-tog` (quadrado com ícone e risco) | configurações só com ícone | o mesmo arquivo |
| Segmentado (poço com metades; a escolhida roxa) | 2 ou 3 opções curtas, como 2D e 3D | `spice.css` (`.spice-view-switch`) |
| Lista `.pd-select` | 4 ou mais opções | `pd-select.css`, `initCustomSelects()` |

Use `role="switch"` com `aria-checked` para ligar e desligar, e `radiogroup` para escolha única.

---

## 9. Janelas

Origem: `js/componentes/janelas.js` (`openModal`, `closeModal`), `index.html`, `vidro.css`, `arquivos.css`.

| Tipo | Quando | Como |
|---|---|---|
| **Modal simples** | formulário curto, confirmação | fundo `fixed inset-0`, caixa `rounded-2xl`, borda, `shadow-2xl`, `max-w-sm` a `max-w-md`, título, texto e botões à direita |
| **Modal de vidro** | janelas ricas (cartão, configurações, editor) | parte 7, com as ações nos cantos |
| **Janela solta** | arquivos, camadas, gráficos: fica aberta enquanto se trabalha | arrastável pelo título, redimensionável, 580 x 440px de partida (`.md-studio-files-win`) |
| **Popover** | cor, ajuda, menu de um botão | junto do botão, fecha ao clicar fora (`popover-arrastavel.js`, `.kb-color-popover`, `.keys-help`) |
| **Confirmação** | apagar | `#confirm-modal`: Cancelar e Excluir em vermelho, com o nome do que será apagado |

- Título com ícone de 15px em índigo e, ao lado, o selo do módulo (`.files-win-title`, `.files-win-module`).
- O cabeçalho guarda 52px à direita para o fechar.
- O corpo rola; título, rodapé e cantos ficam parados.
- **Esc fecha** o que está por cima; a confirmação fecha antes do gerenciador (`js/componentes/arquivos/fechar-com-esc.js`).
- Janela que nasce de um botão cresce dele e volta para ele: 420 a 500ms abrindo, 240 a 380ms fechando (`lousa/board-settings-menu.js`, `radial-editor.js`).

### Camadas (`z-index`)

| Faixa | O quê |
|---|---|
| 1 a 9 | dentro de um componente; fechar de janela é 9, chanfro é 8 |
| 10 a 40 | barras e painéis sobre a área de um módulo |
| 45 | tela cheia de um módulo |
| 50 | modais |
| 60 | avisos |
| 65 a 100 | popovers, listas e janelas soltas |
| 1100 a 1300 | editor do menu circular, ajuda de botão |
| 1600 | confirmação (`#confirm-modal`, em `base.css`), acima das janelas soltas |

Não invente valores altos. Se algo ficar por baixo, veja primeiro o contexto de empilhamento.

---

## 10. Listas e grades

Origem: `css/componentes/arquivos.css`, `pd-select.css`, `menu-circular.css`, `quadro.css`.

- **Linha de lista:** 32px de altura (40px no toque), ícone, nome com reticências, ações à direita que aparecem ao apontar (sempre visíveis em `hover: none`).
- **Selecionado:** fundo índigo translúcido; na árvore, sem mudar o tamanho da linha.
- **Grade de arquivos:** ícone em cima, nome embaixo. Ao apontar, o cartão sobe 4px, cresce 4% e ganha sombra.
- **Surgir e sumir:** `pd-item-in` (0,35s) e `pd-item-out` (0,25s), com `PDFileFx.enter()` e `.leave()`.
- **Lista vazia:** uma frase curta dizendo o que fazer, apagada e centralizada.
- **Menu de contexto:** mesmo desenho do popover, com separador de 1px; excluir por último, em vermelho.
- **Nome longo:** reticências e o nome inteiro no `title`.

---

## 11. Avisos

Origem: `js/componentes/janelas.js` (`showToast`, `ToastManager`), `css/base/base.css`.

| Aviso | Quando |
|---|---|
| `showToast(mensagem, "success" \| "info" \| "warning" \| "error")` | resultado de uma ação. Sobe do centro de baixo, empilha e some em 2,8s; o mouse em cima segura |
| Barra de estado do módulo | estado que dura (simulação, compilação) |
| Cartão âmbar dentro da janela | falta algo para continuar; traz os botões (`.ard-setup`) |
| Texto junto do campo | dado inválido: borda vermelha e uma frase |
| Cobertura da área | erro que impede o módulo: título, motivo e "Tentar de novo" |
| Carregando | pílula com anel girando e "Carregando X..." (`js/base/modulos.js`); só se demorar |
| Barra de progresso | 8px, arredondada, #6366f1, com o quanto falta em texto |

Cores do `showToast`, iguais no claro e no escuro: `success` verde, `error` vermelho, `info` cinza-escuro (claro no tema escuro) e `warning` âmbar #fbbf24 com texto #451a03 (`.toast-warning*`, em `base.css`).

Mensagem: uma ou duas frases, o que houve e o que fazer. Sem código de erro na frente da pessoa.

---

## 12. Menus circulares

Origem: `css/componentes/menu-circular.css`, `js/componentes/radial-sectors.js`, `radial-editor.js`, `roda-de-ajuste.js`.

- 224 x 224px, centrado no ponteiro, mantido dentro da tela.
- Anel branco (no escuro, o fundo do tema), miolo azul-claro de 92px com o botão de fechar ou voltar (38px).
- Itens de 44px num raio de 78px (86px ao apontar), começando no alto, no sentido do relógio. Até 12 é o confortável; o teto é 16.
- Nome curto embaixo do ícone (7 a 9px) e nome inteiro na legenda ao apontar.
- Abre em 0,22s, de 74% para 100%, com opacidade.
- Submenu: o miolo vira **Voltar**. Esc e clique fora fecham tudo.
- Abre com o botão direito e, no toque, segurando o dedo.
- Menu novo usa as classes `.pdf-radial-*`, para ficar igual aos outros, e é editável pela pessoa quando insere coisas.

---

## 13. Ícones

Origem: `js/componentes/file-icons.js`, SVGs em `index.html` e em `js/`.

- SVG no próprio código, sem biblioteca nem fonte de ícones.
- `viewBox="0 0 24 24"`, `fill="none"`, `stroke="currentColor"`, **traço 2**, pontas e junções redondas.
- Preenchimento leve (`fill-opacity` 0.12 a 0.2) para dar corpo, como na barra do SPICE.
- Tamanho 16px em botão pequeno, 18 a 20px no cabeçalho, 13 a 15px em título.
- Traços de 1,8 a 2,6 aparecem em vários lugares; em coisa nova use 2 (2,4 só no X e no + pequenos).
- Ícone repetido: reaproveite o que o módulo já tem (lixeira, duplicar, fechar). Um desenho, um sentido.
- Todo botão só com ícone tem `aria-label` e `title`; o atalho vai no `title`. Ícone decorativo leva `aria-hidden="true"`.
- Emoji não é ícone.

---

## 14. Animações

| Uso | Duração | Curva |
|---|---|---|
| Apontar, apertar, mudar cor | 0,15s (0,12 a 0,18) | `ease` |
| Menu, popover, aparecer | 0,18 a 0,24s | `cubic-bezier(0.22, 1, 0.36, 1)` |
| Abrir ou recolher um bloco | 0,34 a 0,45s | a mesma |
| Janela que nasce de um botão | 0,42 a 0,5s | a mesma |
| Sair, fechar | 0,13 a 0,38s, mais curto que abrir | `cubic-bezier(0.5, 0, 0.75, 0)` ou `ease-in` |
| Estalo (bolinha, marca, ícone que surge) | 0,22 a 0,45s | `cubic-bezier(0.34, 1.56, 0.64, 1)` |

- **Curva padrão: `cubic-bezier(0.22, 1, 0.36, 1)`.**
- Anime `transform` e `opacity`. Para altura, use `grid-template-rows` de `0fr` a `1fr` (grupo do Quadro) ou meça e use `element.animate`.
- Recolhido também leva `visibility: hidden`, para não receber foco.
- Troca de tema: classe `theme-anim` por 450ms (`js/base/configuracoes.js`).
- Nada de animação contínua sobre canvas ou 3D, e nada de `filter` em algo grande que muda a cada quadro.
- **`prefers-reduced-motion`:** toda animação nova desliga. No CSS, um `@media` junto da regra; no JS, confira com `matchMedia("(prefers-reduced-motion: reduce)").matches` antes de `element.animate`. O resultado continua igual, só sem o caminho.

---

## 15. Telas estreitas, toque e acessibilidade

### Telas estreitas

| Ponto de quebra | Sentido |
|---|---|
| 1023px / 1024px | abaixo: sem barra lateral de computador, abas no rodapé |
| 767px / 768px | ajustes de celular e tablet |
| 639px / 640px | celular |

- **Recomendado:** 640, 768 e 1024px. Não crie outros.
- Área de módulo que divide a tela (com o PDF ao lado): use `@container`, e não a largura da janela.
- No celular: janela solta ocupa a largura menos 8px de cada lado; painel lateral vira folha ou prateleira embaixo; barra de ferramentas rola para o lado ou quebra linha.
- Altura com `100dvh`, e não só `100vh`.
- Sempre confira em 360px.

### Toque

- Em `@media (pointer: coarse)`, alvo de **40 a 44px**. Aumente a área, e não o desenho (um `::before` com `inset` negativo).
- O que só aparece ao apontar precisa aparecer em `@media (hover: none)`. Efeito de apontar fica em `@media (hover: hover)`.
- Botão direito tem par no toque longo ou em um botão visível.
- Área de desenho: `touch-action: none`; lista que rola de lado: `pan-x`.
- Em botão e rótulo, `user-select: none`, para segurar o dedo não selecionar texto.

### Acessibilidade

- Foco visível: `outline: 2px solid #6366f1; outline-offset: 2px` em `:focus-visible`. Campos do Tailwind: `focus:ring-2 focus:ring-brand-500`.
- Nunca `outline: none` sem pôr outro sinal no lugar.
- Janela: `role="dialog"` e `aria-label`; modal que prende o uso: `aria-modal="true"` e Esc.
- Estado: `aria-pressed`, `aria-expanded`, `aria-checked`.
- Texto que muda sozinho: `role="status"`; erro urgente: `role="alert"`. O que muda muitas vezes por segundo fica fora disso.
- Tudo o que se faz arrastando tem outro caminho (clique, menu ou teclado).
- Texto de fora só com `escapeHtml()`.

---

## 16. Divergências de hoje

Levantadas em 30/12/2026, por varredura do código e conferência na tela (computador, 360px, claro e escuro; sem o Leitor de PDF, as abas de estudo e os blocos C/C++ da Lousa). Depois das correções do mesmo dia, a lista foi revista só no código. Não mude o app só por estarem aqui.

| # | O que diverge | Onde | Usar em coisa nova |
|---|---|---|---|
| 1 | Quatro receitas de vidro: desfoque de 3, 9, 10, 12 e 16px, opacidades e raios 22 e 26px | `menu-circular.css`, `vidro.css`, `lousa.css`, `quadro.css`, `animacoes.css` | a da parte 7 (janelas de arquivos) |
| 2 | O poço é escrito à mão em cada módulo, sem variável comum; a força da sombra varia | `relevo.css`, `quadro.css`, `lousa.css`, `spice.css`, `voz.css`, `musica.css` | a classe `header-action-3d`; se copiar, os valores da parte 6 |
| 3 | Duas famílias de botão: afundado e plano (`.spice-btn`, raio 6px) | `spice.css`, `arduino.css` | afundado para ferramenta; plano só onde o SPICE já usa |
| 4 | Cada módulo tem suas variáveis de cor (`--lx-*`, `--pdf-*`, `--m3d-*`, `--voice-*`, `--music-*`, `.graf-root`), com escuros diferentes (#0f172a, #0b1220, #131e33) | `latex.css`, `pdf.css`, `model3d.css`, `voz.css`, `graficos.css` | dentro do módulo, as dele; fora, a tabela da parte 2 |
| 5 | Janelas antigas são modais planos com Tailwind; as novas, de vidro com ações nos cantos | `index.html` | vidro para janela rica; plano para confirmação e formulário curto |
| 6 | Fechar tem várias formas: quarto de círculo, "×" de texto, botão `.spice-btn` com ✕ | `vidro.css`, `index.html`, `spice-studio-html.js` | quarto de círculo |
| 7 | Segmentado e escolha única têm vários desenhos | `.spice-view-switch`, `.board-perf`, `.kb-choice`, segmentos do Markdown e do LaTeX | o segmentado da parte 8 |
| 8 | Botão flutuante: translúcido com desfoque na base, afundado na Lousa e no SPICE | `tela-cheia.css`, `lousa.css`, `spice.css` | afundado |
| 9 | Foco: quase sempre 2px #6366f1; há anel por `box-shadow` e o editor do cartão com 3px | `pd-select.css`, `quadro.css` | contorno de 2px |
| 10 | Cerca de vinte pontos de quebra (379 a 1000px) | `css/modulos/` | 640, 768, 1024px e `@container` |
| 11 | Quase 30 raios e 30 tamanhos de fonte diferentes, muitos quebrados | `css/` | as escalas das partes 3 e 5 |
| 12 | A página bloqueia o zoom do navegador (`user-scalable=no`) | `index.html` | não dependa do zoom: texto mínimo de 10px e alvos grandes |
| 13 | Texto em `slate-400` sobre fundo claro: resta o item concluído e riscado da checklist do cartão. Os demais usos são botões de ícone, itens desativados ou texto em caixa escura | `quadro/cartao/card-modal.js` | `text-slate-500 dark:text-slate-400` em texto |

---

## 17. Antes de terminar uma tela

- [ ] Claro e escuro, sem texto sumindo.
- [ ] Controle igual ao vizinho: poço, roxo quando ligado, cantos certos.
- [ ] Mouse, teclado e toque.
- [ ] 360px e com o PDF ao lado.
- [ ] `prefers-reduced-motion`.
- [ ] Toda classe usada tem regra (testes `tests/js/classes-utilitarias.test.mjs` e `classes-do-tema-escuro.test.mjs`).
- [ ] Padrão novo ou mudado: este guia atualizado.

Conferir no navegador só com permissão da pessoa.
