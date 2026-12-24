# PaperDash — Plano de implementação do módulo Gráficos

> **Para a IA que vai implementar (Antigravity):** este documento descreve a
> criação do módulo **Gráficos** (nome provisório) do PaperDash, um módulo
> novo de plotagem matemática inspirado no GeoGebra, pedido por Gabriel e
> **prototipado e aprovado por ele em 2026-12-23**, iterado ideia por ideia
> numa sessão só. O código HTML/CSS/JS completo do protótipo aprovado está
> no **Apêndice B** deste arquivo e é a referência visual e de comportamento
> — reproduza a cara e as interações dele, adaptando o código ao padrão do
> PaperDash (módulos globais, `styles.css`, Tailwind local, vendor 100%
> local, PWA offline, lazy loading). As equações e valores iniciais do
> protótipo são de exemplo.
>
> **Versão de referência do código:** v1.10.0, commit `7247aa8`
> ("feat(Modelagem 3D): versão 1.10.0"), já com o módulo Modelagem 3D.
> `CACHE_NAME` atual do service worker: `paperdash-pwa-v284`.
>
> **Regras de interface que Gabriel repetiu em todos os módulos** (valem
> aqui também): **sem selo de "protótipo/valores de exemplo"**, **sem textos
> explicativos** na tela (nada de parágrafos de ajuda, dicas sob controles
> ou subtítulos — ele mandou remover todos os que existiam no protótipo),
> **sem botão de tema na página** (tema claro/escuro é das configurações
> gerais do app), ícones no padrão visual do PaperDash, estado mostrado
> visualmente em vez de rótulo escrito quando der.

## 0. Contexto rápido (estado verificado no código)

Base factual: clone do repositório em `main`, HEAD `7247aa8` (v1.10.0),
conferido em 2026-12-23.

### 0.1 Como um módulo novo entra hoje

- São **14 módulos** em `MODULES` (`js/app.js`, linha ~401): `overview`
  (Visão Geral), `sections` (Trilha de Seções), `glossary` (Glossário),
  `vault` (Cofre Técnico), `results` (Críticas), `study` (Estudo Ativo),
  `board` (Lousa), `kanban` (Quadro), `pdf` (Leitor de PDF), `cpp` (C/C++
  Studio), `markdown` (Markdown), `latex` (LaTeX), `spice` (SPICE Studio) e
  `model3d` (Modelagem 3D, último, depois do SPICE). Cada um tem `id`,
  `label`, `short` e `icon` (SVG próprio no design `.nav-icon-3d` do
  `styles.css`: caixinha de 28px com gradiente/borda/sombras, ícone de 16px
  com traço 1,8, brilho violeta no item ativo, hover com elevação). A
  ordem/visibilidade das abas é personalizável (`paperdash-nav-tab-order`,
  `paperdash-hidden-nav-tabs` no `localStorage`) — módulo novo entra no fim
  da ordem padrão e respeita esse mecanismo sem código extra.
- **Módulos "livres"** (funcionam sem paper importado): `pdf`, `board`,
  `kanban`, `cpp`, `markdown`, `latex`, `spice`, `model3d` — a lista está
  repetida em três lugares de `js/app.js` (`free` em `renderNavigation`,
  `enabled`, `isEnabled`, linhas ~2161–2190). O Gráficos é um módulo livre:
  entra nas três listas.
- **Lazy loading**: `cpp`, `markdown`, `latex`, `spice`, `pdf` e `model3d`
  carregam ao abrir a aba, via `loadScriptOnce(src)` (definido em
  `js/app.js` ~linha 4604, exposto em `window.loadScriptOnce`). O padrão em
  `renderActiveModule()` para o `model3d` (linhas ~3423–3438) é o modelo a
  copiar: se `window.Model3DStudio` já existe, chama `renderWorkspace()`;
  senão mostra "Carregando…", guarda a promessa em
  `APP._model3dLoadPromise ||= loadScriptOnce("./js/model3d-studio.js")` e,
  em caso de erro, zera a promessa e mostra mensagem com o nome do arquivo.
  O Gráficos segue o mesmo desenho: **um arquivo só**,
  `js/graficos-studio.js`, expondo `window.GraficosStudio.renderWorkspace()`.
- **Service worker**: `sw.js` tem um cache único
  `CACHE_NAME = "paperdash-pwa-v284"` com 143 assets em `PRECACHE_ASSETS`
  (~9,85 MiB medidos na v1.10.0). Módulo novo = adicionar
  `"./js/graficos-studio.js"` ao precache e **subir o `CACHE_NAME`** (o
  bump é manual e já foi esquecido antes — não esquecer). HTML/JS/CSS são
  Network-First com fallback no cache; o resto, Cache-First.
- **CSS**: `styles.css` é um monolito (~8.310 linhas) com as regras de
  todos os módulos, tema escuro via classe `html.dark`, Tailwind local
  (`vendor/tailwind.min.css`) para utilitários. O CSS do Gráficos entra no
  `styles.css` com prefixo próprio (sugestão: `.graf-`), seguindo o padrão
  dos outros studios. Nada de CDN, nada de fonte externa: o app é
  offline-first e o protótipo já funciona sem rede (as fontes Inter/
  JetBrains Mono dele são só do ambiente de prototipação — no app, usar as
  fontes locais do PaperDash; para a exportação acadêmica, as famílias
  serifada/sans/mono são pilhas de fontes do sistema, ver seção 7.4).
- **Sem bibliotecas novas.** O protótipo inteiro (parser, renderizadores
  2D/3D, exportador PNG/SVG/PDF) é JavaScript puro em canvas 2D, sem
  nenhuma dependência — é assim que ele deve entrar no app. Não adicionar
  Plotly, Math.js, Three.js nem gerador de PDF de terceiros: o código do
  Apêndice B já resolve, é leve e mantém o precache sob controle.

### 0.2 Persistência hoje

- `PaperDashDB` (IndexedDB) está na **versão 9**, com 11 stores: `papers`,
  `user_states`, `pdfs`, `pdf_annotations`, `boards`, `board_assets`,
  `kanbans`, `audio_tracks`, `circuits`, `spice_models` e `models3d`
  (criação em `js/app.js`, linhas ~10–48, sempre com
  `if (!db.objectStoreNames.contains(...))`). Os helpers seguem o padrão
  `getAllX()` / `saveX(rec)` / `deleteX(id)` sobre `this._tx(store, modo,
  fn)`, e os módulos mais novos (`circuits`, `models3d`, `spice_models`)
  têm **fallback em memória** (`APP.spiceCircuitMemory`,
  `APP.model3dMemory`) quando o IndexedDB está indisponível — copiar esse
  padrão.
- Existem ainda `PaperDashLatexDB` e `PaperDashFolder` (handle da pasta de
  backup) em outros arquivos; o Gráficos **não** precisa de banco próprio:
  entra no `PaperDashDB` com stores novos (seção 9), subindo a versão para
  **10**.
- No protótipo, presets de exportação e snapshots de estilo vivem em
  `localStorage` (`paperdash-graficos-export-presets-v1` e
  `paperdash-graficos-export-style-snapshots-v1`). No app real isso migra
  para o IndexedDB (seção 9) — o `localStorage` do PaperDash já tem um
  ponto fraco conhecido (documentos do Markdown Studio) e não deve ganhar
  mais um.

### 0.3 Relação com o futuro módulo de Armazenamento

Gabriel aprovou, no mesmo dia, o plano do módulo de Armazenamento
(`plano-gerenciamento-armazenamento.md`): o app baixa só o núcleo e os
módulos sob demanda (ao abrir ou pelo botão Baixar), excluir módulo ≠
apagar dados, e a seção "Dados guardados" lista os registros do IndexedDB
agrupados por módulo. O Gráficos já nasce compatível: código num arquivo
lazy único (baixável/excluível como os demais) e dados em stores próprios
identificáveis (`graphs`, `graph_presets` — seção 9), para aparecerem em
"Dados guardados" sem retrabalho. Se o Armazenamento ainda não tiver sido
implementado quando este plano for executado, nada aqui depende dele; só
não quebrar essas duas propriedades.

## 1. Objetivo e decisões de produto (aprovadas por Gabriel em 2026-12-23)

Um módulo para **plotar gráficos 2D e 3D e malhas a partir de equações
matemáticas**, com o GeoGebra como inspiração de uso (painel de equações +
área de plotagem viva), e uma **janela de exportação de nível acadêmico**:
preview fiel ao arquivo final e controles para deixar o gráfico com cara de
figura de artigo (estilos de periódico, vetor, tamanho físico, anotações,
subfiguras). Decisões registradas na sessão de prototipação, na ordem em
que foram pedidas:

1. **Protótipo primeiro, um HTML só, editado ideia por ideia** — o fluxo de
   sempre. A sidebar do protótipo usa os **ícones reais** copiados do
   código; o módulo novo entra **depois da Modelagem 3D**, com ícone novo
   de **eixos com curva** desenhado no mesmo estilo (o SVG exato está no
   Apêndice B, chave `graficos` do objeto `ICONS` — reaproveitar verbatim).
2. **Janela de exportação com preview ao vivo** do resultado final antes de
   exportar, com controles de cor, grossura, tipo de ponto, posição
   (arrastar/zoom no preview) e nome dos eixos — tudo dentro da janela.
3. **Seletor de quadrante** na exportação: exportar só o 1º, 2º, 3º ou 4º
   quadrante, ou todos.
4. **Sem textos explicativos**: removidos a dica sob o preview, a explicação
   dos quadrantes (a seção ficou só com o quadrado 2×2 e o botão "Todos os
   quadrantes"), o parágrafo de sintaxe do painel de Equações e o subtítulo
   da janela de exportação. Não recolocar nenhum.
5. **Painel de Equações redimensionável** arrastando a borda (no celular, a
   gaveta inferior muda de altura pela borda superior).
6. **Presets de exportação**: salvar a configuração inteira com nome para
   exportar exatamente igual outra vez. O botão **Presets fica no rodapé**
   da janela de exportação e abre um **menu flutuante à parte** listando os
   presets atuais, com as opções clássicas de **editar** (renomear +
   atualizar com a configuração atual) e **excluir**.
7. **As 18 opções acadêmicas** (lista pedida por Gabriel e implementada
   inteira): estilos de periódico, vetor SVG/PDF, tamanho em cm + DPI,
   fonte e tamanhos em pt, eixos/grade estilo artigo, escala log,
   intervalos manuais, notação e separador decimal, unidades com itálico,
   legenda editável com borda, paletas para daltonismo e preto e branco,
   anotações com seta e linhas de referência, área sombreada, barras de
   erro, subfiguras, margens e modo Artigo. Detalhadas na seção 7.
8. **Trocar de estilo não apaga o anterior**: cada estilo (IEEE, Nature,
   ABNT, Artigo e o personalizado) guarda snapshot próprio dos ajustes;
   voltar ao estilo restaura exatamente como estava. Os presets salvos pelo
   usuário não são tocados ao trocar de estilo.

Nome **"Gráficos" é provisório** (Gabriel não decidiu nome final; `short`
sugerido: `"Gráf."` ou o próprio `"Gráficos"` se couber na nav mobile —
conferir com os outros `short`). O `id` interno sugerido é `graficos`.

## 2. A tela do módulo (interface aprovada, elemento a elemento)

Layout geral, dentro da área principal do app (a sidebar de módulos é a do
PaperDash, não recriar): **painel de Equações à esquerda**, **área de
plotagem** ocupando o resto, **barra superior fina** do módulo. Tema escuro
padrão do app (slate/índigo/violeta), tema claro funcionando pelo mecanismo
geral (`html.dark`) — o canvas lê o tema atual e redesenha na troca, como
o protótipo faz com `readTheme()`.

### 2.1 Barra superior do módulo

Da esquerda para a direita (ícones com tooltip, sem texto explicativo):

- **Nome do gráfico**, editável inline (campo de texto discreto; é o nome
  salvo do gráfico e a base do nome do arquivo exportado).
- **Alternância 2D / 3D** (segmentado).
- **Grade** liga/desliga (ícone).
- **Pontos notáveis** liga/desliga (ícone; só 2D).
- **Recentralizar** a vista (ícone de mira).
- **Exportar** (botão com ícone de download; abre a janela da seção 6).
- **Tela cheia** (ícone; Fullscreen API sobre a área do módulo).

No protótipo também há zoom +/− sobre o canvas e leitura de coordenadas;
manter os dois (seção 2.3).

### 2.2 Painel de Equações

- Lista de equações do modo atual (2D e 3D têm listas **separadas**, como
  no protótipo: `exprs2d` e `exprs3d`). Cada linha: **bolinha de cor**
  (clicar troca a cor da curva — amostras + seletor), **campo de texto**
  com a expressão, **olho** mostrar/ocultar, **excluir** (lixeira). Erro de
  sintaxe: aviso discreto na própria linha (borda/texto em tom de erro),
  sem quebrar as outras curvas nem apagar o que foi digitado.
- Campo **adicionar equação** no fim da lista (Enter adiciona e já foca a
  nova linha). Equação nova entra visível, com a próxima cor da paleta.
- **Sliders de parâmetros**: se uma equação usa letra livre (ex.
  `a*sin(b*x)`), surgem automaticamente sliders para `a` e `b` abaixo da
  lista, cada um com valor, faixa mín/máx editável e botão **play/pause**
  que anima o parâmetro varrendo a faixa (vai e volta). Mexer no slider
  redesenha na hora. Parâmetro que some de todas as equações some da lista;
  o valor é lembrado se ele voltar.
- No **3D**, a seção do painel troca os sliders de malha: **densidade da
  malha** (slider) e **preenchimento** liga/desliga (superfície preenchida
  com sombreamento × só arame).
- **Redimensionável**: arrastar a borda direita do painel muda a largura
  (limites do protótipo: 220–560px, pegada de ~14px, cursor de
  redimensionar; o canvas redesenha durante o arrasto). No celular
  (largura estreita), o painel vira **gaveta inferior** e arrastar a borda
  superior muda a altura. A largura escolhida pode ser lembrada em
  `localStorage` (preferência de interface, não dado do usuário — mesmo
  critério da ordem das abas).
- **Sem parágrafo de sintaxe** no rodapé do painel (removido a pedido).

Equações iniciais de um gráfico novo (as do protótipo, como ponto de
partida editável — não são "dados de exemplo" para esconder depois):
2D: `sin(x)` visível, `x^2/4 - 1` visível, `a*sin(b*x)` oculta (para o
usuário descobrir os sliders ao mostrar); 3D: `sin(x)*cos(y)` visível,
`(x^2+y^2)/4 - 2` oculta.

### 2.3 Área de plotagem 2D

- Canvas próprio (sem biblioteca), **grade e eixos numerados**, números
  legíveis nos dois temas.
- **Pan** arrastando, **zoom** com roda do mouse (centrado no cursor),
  pinça de dois dedos e botões +/−; **recentralizar** volta à vista padrão
  (origem no centro, escala inicial do protótipo: 56 px por unidade).
- Curvas suaves com amostragem densa e **quebra em assíntotas** — `tan(x)`
  não pode ligar os ramos através da assíntota (o protótipo quebra o traço
  quando o salto vertical entre amostras vizinhas é grande demais; manter a
  técnica).
- **Hover**: passar o mouse sobre uma curva mostra o ponto e as coordenadas
  (x, y) dele; leitura de coordenadas do cursor num canto da área.
- **Pontos notáveis** (toggle): raízes e extremos locais marcados com
  pontinhos; clicar num deles fixa a leitura do valor. Cálculo numérico
  sobre a função compilada (varredura + refinamento), como `findNotables()`
  do protótipo — é aproximação numérica e deve ser tratada como tal (sem
  prometer exatidão simbólica).
- Toque: arrastar move, pinça dá zoom, toque curto sobre ponto notável
  fixa a leitura. Nada de hover obrigatório para usar.

### 2.4 Área de plotagem 3D

- Superfícies **z = f(x, y)** em **malha** (wireframe) com **sombreamento
  por altura** (cor da curva clareada/escurecida conforme z), desenhadas em
  canvas 2D com algoritmo do pintor (ordenar as células pela profundidade)
  — sem WebGL, sem biblioteca, como no protótipo (`render3d()`).
- **Girar arrastando** (azimute/elevação), zoom com roda/pinça/botões,
  recentralizar volta ao ângulo padrão (az −0,65, el 1,02 no protótipo).
- **Eixos x/y/z coloridos e rotulados** (x vermelho, y verde, z azul nas
  paletas do protótipo), caixa de referência discreta.
- Densidade da malha e preenchimento vêm do painel (seção 2.2). Superfícies
  ocultas pelo olho não desenham; duas superfícies visíveis se intersectam
  visualmente (pintor por célula resolve a maior parte; interseção perfeita
  não é requisito).
- Valores não finitos (divisão por zero, `sqrt` de negativo) viram buraco na
  malha, sem quebrar o desenho.

## 3. Parser de expressões

Parser próprio, descendente recursivo, **sem `eval`/`Function`** (o
protótipo já é assim: `tokenize` → `parseExprText` → AST → `evalAst`).
Requisitos, todos já demonstrados no protótipo:

- Variáveis `x` (2D) e `x`, `y` (3D); constantes `pi`/`π` e `e`.
- Operadores `+ - * / ^` (potência associativa à direita, unário com
  precedência correta: `-x^2` é `-(x^2)`), parênteses.
- **Multiplicação implícita**: `2x`, `2(x+1)`, `x sin(x)`, `(x+1)(x-1)`,
  `2pi`.
- **Vírgula decimal** (`1,5x`) além do ponto — Gabriel digita em português.
- Prefixos aceitos e ignorados: `f(x)=`, `y=`, `z=` (o `stripPrefix` do
  protótipo).
- Funções: `sin cos tan asin acos atan sinh cosh tanh exp ln log log2
  log10 sqrt abs floor ceil round sign` (conferir a lista exata no
  Apêndice B e manter pelo menos ela). `log` é base 10 ou natural?
  Manter o que o protótipo faz e documentar no código — não mudar
  silenciosamente.
- **Letras livres** (qualquer identificador de uma letra que não seja
  x/y/e/pi nem função) viram **parâmetros** com slider (seção 2.2).
  Identificador desconhecido com mais de uma letra é erro de sintaxe.
- Erro de sintaxe não lança exceção para fora: a equação fica marcada com
  erro, as outras continuam plotando, e corrigir o texto replota na hora
  (compilar a cada edição, com debounce curto se precisar).
- Avaliação rápida: a AST compilada é avaliada milhares de vezes por quadro
  (curvas, malha, pontos notáveis). Manter `evalAst` enxuto; se o perfil
  mostrar gargalo, compilar a AST para uma closure por equação — mas sem
  `eval` de texto do usuário.

## 4. Renderizador 2D

Um único caminho de desenho serve a tela principal, o preview de exportação
e o arquivo final — **o preview é fiel porque é o mesmo renderizador** em
resolução menor (decisão central do desenho; não criar um segundo
renderizador "de exportação" que possa divergir).

- `render2d(ctx, W, H, interactive, opts)`: recebe contexto, tamanho e
  opções (vista, domínio, grade, eixos, fontes, paleta, estilos por curva,
  anotações etc.). Na tela, `opts` vem do estado do módulo; na exportação,
  da configuração da janela (seções 6–8).
- Domínio a partir da vista (centro + escala) ou dos intervalos manuais;
  ticks "bonitos" (`niceStep`) ou passo manual; escala log transforma o
  mapeamento e troca os ticks por décadas (seção 7.6).
- Ordem de desenho: fundo → grade → área sombreada → linhas de referência →
  eixos → curvas (com marcadores e barras de erro) → pontos notáveis →
  anotações → legenda/título/nomes dos eixos (na exportação).
- Recorte (clip) na área do gráfico: curva nenhuma vaza para cima de
  título/legenda/margens.
- DPR: canvas da tela dimensionado com `devicePixelRatio` para ficar nítido
  no tablet; redesenho via `requestAnimationFrame` agrupando pedidos
  (`requestDraw()` do protótipo) e `ResizeObserver` no contêiner.

## 5. Renderizador 3D

- `render3d(ctx, W, H, opts)`: projeção ortográfica com azimute/elevação,
  escala ajustada ao tamanho (`fitScale3`), domínio quadrado
  `[-range, range]²` (padrão 5,5) amostrado na densidade escolhida.
- Células da malha ordenadas por profundidade (pintor), preenchimento com
  sombreamento por altura média da célula, arestas na cor da curva.
- Eixos e caixa desenhados com o mesmo projetor; rótulos x/y/z (e nomes
  personalizados na exportação).
- Mesmo princípio do 2D: tela, preview e arquivo usam o mesmo código.

## 6. Janela de exportação

Modal grande no visual do PaperDash. **Preview ao vivo** à esquerda/centro
(o gráfico exatamente como sairá no arquivo: fundo, margens, título, eixos
nomeados, legenda, proporção do tamanho escolhido), **controles** à direita
em seções colapsáveis, **rodapé** com **Presets** (à esquerda), Cancelar e
**Exportar** (com o formato no rótulo, ex. "Exportar PNG").

### 6.1 Preview e enquadramento

- Arrastar dentro do preview **posiciona** o gráfico (pan no 2D, gira a
  superfície no 3D); roda do mouse dá zoom. Botões **Vista atual** (copia o
  enquadramento da tela principal) e **Recentralizar**.
- O preview redesenha a cada ajuste de controle, sem botão "aplicar".
- Fundo transparente é mostrado com xadrez no preview (o arquivo sai com
  alfa de verdade no PNG/SVG; no PDF, fundo branco — PDF não tem alfa
  simples aqui, e isso deve ser o comportamento, sem aviso na tela).

### 6.2 Controles básicos (pedido original)

- **Por curva visível**: cor (amostras + seletor de cor), **grossura** da
  linha (slider), **traço** (contínua/tracejada/pontilhada), **tipo de
  ponto/marcador** (nenhum, círculo, quadrado, triângulo, cruz, X) com
  **tamanho** e **espaçamento** ao longo da curva. Esses estilos valem
  **também na vista principal** (consistência: o que ele ajusta para
  exportar é o estilo da curva, não uma cópia).
- **Título** do gráfico (campo; vazio = sem título — o modo Artigo usa
  isso) e **nomes dos eixos** X/Y (e Z no 3D).
- **Legenda** liga/desliga e **posição**: quatro cantos ou fora (abaixo).
- **Fundo**: branco / escuro (do tema) / transparente.
- **Grade** liga/desliga com intensidade; **eixos** liga/desliga;
  **pontos notáveis** na exportação liga/desliga.
- **Resolução**: presets de pixels (1200×900 até 2400×1800, incluindo
  quadrado e largo 1920×1080) — o preview mostra a proporção. (Convive com
  o tamanho físico em cm + DPI da seção 7.3; o seletor se chama
  "Resolução" para não confundir com os presets salvos.)

### 6.3 Seletor de quadrante (só 2D)

- Seção **Quadrante** no topo dos controles, **só no modo 2D** (oculta no
  3D): **mini-diagrama 2×2 clicável** com os eixos desenhados — **2º/1º em
  cima, 3º/4º embaixo**, cada célula com os sinais de x e y — mais o botão
  **Todos os quadrantes**. **Sem texto explicativo** abaixo (removido a
  pedido).
- Escolher um quadrante enquadra preview e arquivo só naquela região, com a
  **origem no canto correspondente** e os eixos nas bordas; números dos
  eixos passam para dentro da imagem para não serem cortados. Título,
  legenda, nomes e demais ajustes se mantêm.
- Arrastar/zoom no preview continua funcionando depois da escolha (o
  quadrante define o enquadramento inicial); **Vista atual** e
  **Recentralizar** desmarcam o quadrante.
- Nome do arquivo ganha sufixo **`-quadrante-N`** (ex.
  `meu-grafico-quadrante-1.png`).

### 6.4 Presets de exportação

- Botão **Presets** (com contador) no **rodapé** da janela, à esquerda de
  Cancelar/Exportar. Abre **menu flutuante ancorado no botão**, listando os
  presets atuais; fecha clicando fora, no botão de novo, no X ou com
  Escape. **Não** existe seção fixa de presets nos controles.
- No menu: lista de presets (nome + resumo curto: 2D/3D, resolução,
  quadrante, fundo), campo de nome com sugestão automática ("Preset 1",
  editável) e botão **Salvar preset** no rodapé do menu.
- **Salvar** guarda a **configuração inteira**: estilos por curva, título e
  eixos (nomes, unidades, itálico), legenda e posição, fonte e tamanhos,
  fundo, grade, eixos, pontos notáveis, resolução/tamanho físico/DPI,
  formato, quadrante, enquadramento (vista 2D ou ângulo 3D), escala log,
  intervalos manuais, anotações, área sombreada, barras de erro,
  subfiguras, margens, paleta e estilo de periódico ativo — ou seja, tudo
  que as seções 6–8 definem. A captura/aplicação é
  `captureExportConfig()`/`applyExportConfig()` do protótipo, com validação
  defensiva na leitura (`numOr`, `enumOr` etc.): preset antigo ou
  corrompido nunca quebra a janela, campo inválido cai no padrão.
- **Aplicar**: clicar no preset aplica tudo e atualiza o preview (o menu
  fecha). O preset igual à configuração atual fica **destacado** na lista.
- **Editar** (lápis): renomear inline e **"Atualizar com a configuração
  atual"**, que sobrescreve o preset com a configuração da janela.
- **Excluir** (lixeira) com confirmação inline.
- Estilos por curva aplicam **por posição** das curvas visíveis (1ª curva
  recebe o estilo da 1ª etc.); curvas a mais mantêm o estilo atual.
- Persistência: IndexedDB (seção 9). No protótipo é `localStorage`; a
  estrutura do objeto não muda.

## 7. Opções acadêmicas (as 18)

Organizadas nas seções colapsáveis dos controles: **Estilo**, **Eixos**,
**Curvas**, **Anotações**, **Tamanho e formato** (além de Quadrante, seção
6.3). Tudo entra nos presets salvos e nos snapshots de estilo (seção 8).
No 3D, os controles só-2D (quadrante, log, anotações, área, barras de erro,
subfiguras) ficam **ocultos**; fonte, fundo, legenda, tamanho, formato e
margens valem também para o 3D.

### 7.1 Estilos de periódico e modo Artigo (itens 1 e 18)

Botões **IEEE / Nature / ABNT / Artigo** na seção Estilo. Aplicar um estilo
pela primeira vez ajusta de uma vez: fonte, tamanhos em pt, fundo branco,
título desligado (em artigo o título vai na legenda do texto), grade,
estilo de eixos/ticks, legenda, separador decimal, paleta, margens e
tamanho físico + DPI. Valores exatos do protótipo (`JOURNAL_STYLES`):

| Estilo | Fonte | Título/Eixo/Números/Legenda (pt) | Tamanho | DPI | Grade | Eixos | Ticks | Legenda | Decimal | Paleta |
|---|---|---|---|---|---|---|---|---|---|---|
| IEEE | serifada | 10/9/8/8 | 8,9×6,7 cm | 600 | desligada | só inf.+esq. | dentro, 4 | com borda 0,8 | ponto | atual |
| Nature | sans | 10/8/7/7 | 8,9×7,0 cm | 300 | desligada | só inf.+esq. | fora, 3,5 | sem borda | ponto | Okabe-Ito |
| ABNT | serifada | 12/11/10/10 | 16×11 cm | 300 | só horizontal, tracejada, 0,35 | caixa | fora, 5 | com borda 0,8 | vírgula | atual |
| Artigo | serifada | 12/11/10/10 | 12×9 cm | 300 | desligada | só inf.+esq. | fora, 5 | sem borda | vírgula | atual |

Margens dos estilos: IEEE/Nature 4/8/8/8 (topo/baixo/esq./dir.), ABNT e
Artigo 6/10/10/10. O **Artigo** é o "modo artigo" genérico: um clique
desliga título e grade e aplica o visual acadêmico básico. A semântica de
troca entre estilos (snapshot por estilo) está na seção 8 — **não**
implementar estilo como simples "aplicar padrões por cima", que apaga os
ajustes do estilo anterior (foi o último pedido de Gabriel).

### 7.2 Formato: PNG, SVG e PDF vetorial (item 2)

- **PNG**: renderiza o mesmo desenho num canvas fora da tela na resolução
  final e baixa via `toBlob`. Fundo transparente com alfa real.
- **SVG**: vetor de verdade, gerado sem biblioteca pelo **gravador** do
  protótipo (`createRecorder`): o renderizador desenha sobre uma interface
  de contexto que grava caminhos e textos; `buildSVG()` serializa paths
  como `<path>`, textos como `<text>`, com clip da área do gráfico. É esse
  desenho que vai para o LaTeX e escala sem perder qualidade.
- **PDF**: vetor de uma página, gerado à mão a partir do mesmo gravador
  (`buildPDF()`): operadores de caminho e texto do PDF, fontes base-14
  (Times/Helvetica/Courier conforme a família escolhida, com itálico/
  negrito), transparência via ExtGState quando há alfa. Texto extraível,
  página no tamanho físico escolhido. Fundo transparente vira branco.
- O gravador é a peça que garante **preview = arquivo** nos três formatos:
  qualquer elemento novo de desenho precisa funcionar nos dois contextos
  (canvas real e gravador). Não desenhar nada na exportação por fora dessa
  interface.

### 7.3 Tamanho físico e DPI (item 3)

- Campos **largura/altura em cm** com atalhos **coluna simples (8,5 cm)** e
  **coluna dupla (17 cm)**, e **DPI 150/300/600**; os pixels finais são
  `cm / 2,54 × DPI`. Alterna com o modo Resolução em pixels (seção 6.2):
  os dois modos descrevem o mesmo tamanho final, e trocar de modo não muda
  o enquadramento (a escala da vista é corrigida pela razão das áreas
  úteis, como em `applyJournal`/`setExportSize` do protótipo).
- Tamanhos de fonte em pt são convertidos pelo DPI efetivo
  (`fontPx(pt, W)`), para 10 pt ser 10 pt de verdade na coluna do artigo.

### 7.4 Fonte (item 4)

- Família: **serifada** (pilha Times), **sans** (pilha Helvetica/Arial/
  Inter do sistema) ou **mono** (pilha Courier/JetBrains Mono do sistema).
  Pilhas de fontes do sistema, sem baixar fonte nenhuma — no PDF elas mapeiam
  para as fontes base-14 equivalentes.
- Tamanhos em **pt separados** para título, nomes dos eixos, números dos
  eixos e legenda (sliders com valor).

### 7.5 Eixos e grade estilo artigo (itens 5 e 6)

- **Estilo de eixos**: cruz (eixos pelo zero, padrão da tela), **caixa**
  fechada, ou **só inferior + esquerdo** (estilo artigo). Quando o domínio
  não contém o zero (quadrante, intervalo manual), os eixos vão para as
  bordas correspondentes.
- **Ticks**: para **dentro**, para **fora** ou ambos; **comprimento**
  ajustável.
- **Grade**: desligada / completa / **só horizontal**; estilo **sólida,
  tracejada ou pontilhada**; **intensidade** (alfa) ajustável.

### 7.6 Escala logarítmica (item 7)

- **Log em x**, **log em y**, ou ambos (toggles na seção Eixos, só 2D).
- Ticks de **década** rotulados (0,1; 1; 10; 100…) com linhas menores
  entre décadas; domínio log sempre positivo (intervalo manual inválido é
  corrigido, não quebra).
- Curva com valor ≤ 0 no eixo log é **cortada** naquele trecho (quebra o
  traço, igual à assíntota), nunca desenhada no lugar errado nem vira NaN
  na tela inteira.

### 7.7 Intervalos e ticks manuais (item 8)

- Campos **xmin, xmax, ymin, ymax** e **passo dos ticks** de x e de y;
  vazio = automático (vista atual / passo bonito). Aceita vírgula decimal.
- Intervalo manual congela o domínio da exportação (arrastar no preview
  volta ao modo vista e limpa o manual, ou o manual tem precedência até ser
  apagado — manter o comportamento do protótipo).

### 7.8 Números dos eixos (item 9)

- **Notação**: automática, científica sempre, ou decimal sempre.
- **Separador decimal**: vírgula ou ponto (ABNT/Artigo usam vírgula;
  IEEE/Nature, ponto).
- **Casas decimais**: automática ou número fixo.
- Expoente em sobrescrito quando couber (o protótipo usa `toSuperscript`
  nos rótulos de década/notação).

### 7.9 Unidades e itálico (item 10)

- Campo de **unidade por eixo** (X/Y/Z), exibida como **"Tempo (s)"**:
  nome + unidade entre parênteses. Unidade vazia não mostra parênteses.
- Toggle **itálico** no nome da variável (convenção de artigo: variável em
  itálico, unidade em romano).

### 7.10 Legenda (item 11)

- Liga/desliga, posição (seção 6.2), **borda liga/desliga** e espessura da
  borda.
- **Texto editável por curva** (campo na seção Curvas; vazio usa a equação,
  prefixada com `y = ` no 2D e `z = ` no 3D).

### 7.11 Paletas (item 12)

- **Atual** (cores escolhidas por curva), **Okabe-Ito** (segura para
  daltonismo, aplicada por posição) e **preto e branco** (curvas pretas,
  distinguíveis por **traço + marcador automáticos** por posição, para
  impressão P&B). Trocar de paleta não apaga as cores escolhidas: voltar
  para "atual" restaura as cores de cada curva (`effectiveStyle` do
  protótipo resolve o estilo efetivo sem destruir o guardado).

### 7.12 Anotações (item 13, só 2D)

- **Texto livre** posicionável: adicionar, editar o texto, **arrastar no
  preview** para posicionar, excluir. Posição guardada em coordenadas do
  gráfico (acompanha pan/zoom e entra no preset), não em pixels da janela.
- **Seta**: de um texto até um ponto do gráfico (coordenada digitada ou
  clicada), desenhada com ponta de seta.
- **Linhas de referência**: vertical em `x = valor` e/ou horizontal em
  `y = valor`, tracejadas, com **rótulo opcional**.
- Lista de anotações nos controles, cada uma com excluir. Anotação também
  desenha no SVG/PDF pelo gravador (texto como texto, seta como caminho).

### 7.13 Área sombreada (item 14, só 2D)

- Por curva: **preencher sob a curva** até y=0 (ou até a borda do domínio),
  com **transparência** ajustável.
- **Entre duas curvas** escolhidas (seletores A/B + transparência), na
  interseção dos domínios visíveis.

### 7.14 Barras de erro (item 15, só 2D)

- Por curva: **erro vertical** ± valor absoluto ou ± porcentagem, desenhado
  nos pontos amostrados/marcadores com tampinhas horizontais. (É o desenho
  pronto para quando entrarem dados experimentais — seção 12; por ora o
  erro é um número único por curva.)

### 7.15 Subfiguras (item 16, só 2D)

- Exportar **2 painéis lado a lado** ou **4 em grade 2×2**, com letras
  **(a), (b), (c), (d)** no canto de cada painel.
- Implementação do protótipo (manter): **um painel por curva visível**, até
  4, todos com o **mesmo domínio/escala** para serem comparáveis, cada um
  com sua legenda/eixos conforme os ajustes. Painel sem curva correspondente
  não é desenhado (2 curvas + grade 2×2 = 2 painéis).
- Título geral e margens valem para a figura inteira.

### 7.16 Margens (item 17)

- Sliders de **margem superior, inferior, esquerda e direita** da imagem
  exportada (espaço ao redor da área do gráfico, para encaixar na coluna
  do artigo). Título, nomes dos eixos e legenda de fora ocupam esse espaço
  sem sobrepor o gráfico (`exportLayout` calcula a área útil).

## 8. Snapshot por estilo (não apagar o estilo anterior)

Requisito explícito de Gabriel, o último da sessão: **ao trocar entre
estilos, o anterior não é apagado**.

- Cada estilo — `ieee`, `nature`, `abnt`, `artigo` e o **personalizado**
  (`journal = ""`) — guarda um **snapshot da configuração inteira** de
  exportação (o mesmo objeto que um preset guarda, seção 6.4).
- Ao **sair** de um estilo, o snapshot dele é atualizado com a configuração
  atual (`snapshotCurrentStyle`, com debounce nas edições para não gravar a
  cada tecla: `scheduleStyleSnapshot`).
- Ao **entrar** num estilo com snapshot, ele é **restaurado exatamente**
  como estava (toast discreto "Estilo IEEE restaurado."). Os **padrões** da
  tabela 7.1 só são aplicados na **primeira vez** que o estilo é escolhido
  — e já viram o snapshot inicial dele.
- **Clicar no estilo ativo** volta ao personalizado, também restaurando o
  snapshot dele; sem snapshot personalizado ainda, a configuração atual
  passa a ser a do personalizado (nada se perde).
- Trocar de estilo **não muda 2D/3D** nem toca nos **presets salvos pelo
  usuário** — snapshots e presets são coleções separadas.
- Persistência junto dos presets no IndexedDB (seção 9); no protótipo são
  duas chaves de `localStorage` lado a lado. Sobrevive a recarregar a
  página e a fechar/abrir a janela de exportação.

## 9. Modelo de dados e persistência

### 9.1 Stores novos no `PaperDashDB` (versão 9 → 10)

Seguindo o padrão dos stores existentes (criação condicional no
`onupgradeneeded`, helpers `getAll/save/delete` com fallback em memória):

| Store | keyPath | Conteúdo |
|---|---|---|
| `graphs` | `graph_id` | Um registro por gráfico salvo (seção 9.2) |
| `graph_presets` | `preset_id` | Presets de exportação do usuário (seção 6.4) |
| `graph_style_snapshots` | `style_id` | Snapshot por estilo: `ieee`, `nature`, `abnt`, `artigo`, `custom` (seção 8) |

Helpers em `js/app.js` no mesmo estilo dos de `models3d`:
`getAllGraphs/saveGraph/deleteGraph`, `getAllGraphPresets/saveGraphPreset/
deleteGraphPreset`, `getAllGraphStyleSnapshots/saveGraphStyleSnapshot`,
com `APP.graphMemory` etc. como fallback quando o IndexedDB não estiver
disponível. Subir `indexedDB.open("PaperDashDB", 10)` — upgrade aditivo,
nenhum store existente é tocado, quem já usa não perde nada.

### 9.2 Registro de um gráfico

```js
{
  graph_id: "graf-...",          // id único (timestamp + aleatório, padrão do app)
  name: "Meu gráfico",           // nome editável da barra superior
  mode: "2d" | "3d",
  showGrid: true, showNotable: true,
  density: 36, fillSurface: true,          // 3D
  exprs2d: [ /* equações, ver abaixo */ ],
  exprs3d: [ /* idem */ ],
  params: { a: { value, min, max }, ... }, // sliders (sem estado de play)
  view2: { cx, cy, scale },
  view3: { az, el, scale, range },
  createdAt: 0, updatedAt: 0
}
```

Equação guardada (só o que é do usuário; AST compilada **não** se guarda —
recompila ao abrir):

```js
{
  id: "...", text: "a*sin(b*x)", color: "#...", visible: true,
  width, dash, marker, markerSize, markerStep,   // estilo da curva (seção 6.2)
  legendText: "",                                 // vazio = equação
  fillUnder: false, fillAlpha: 0.22,              // área sob a curva
  errMode: "none" | "abs" | "pct", errValue: 0    // barras de erro
}
```

Comportamento de salvamento:

- O módulo abre no **último gráfico editado** (id lembrado em
  `localStorage`, preferência de interface) ou num gráfico novo com as
  equações iniciais da seção 2.2 se não houver nenhum.
- **Autosave** com debounce curto a cada edição (equação, slider, vista,
  modo, nome, estilo de curva): o usuário nunca aperta "salvar gráfico".
  Vista (pan/zoom/rotação) também salva, com debounce maior para não gravar
  a cada quadro do arrasto.
- Lista de gráficos salvos: o protótipo não tem tela de arquivos; o mínimo
  viável no app é **novo / abrir / excluir** a partir do nome na barra
  superior (menu simples com os gráficos do store, ordenados por
  `updatedAt`). Se reaproveitar o padrão de janela de arquivos flutuante dos
  outros studios (Markdown/LaTeX/SPICE têm explorador flutuante), melhor
  ainda — mas sem inventar uma biblioteca nova.
- Excluir gráfico pede confirmação e apaga só o registro dele; presets e
  snapshots são globais do módulo, não do gráfico.

### 9.3 Presets e snapshots

- Preset: `{ preset_id, name, createdAt, updatedAt, config }`, onde
  `config` é o objeto de `captureExportConfig()` (seção 6.4), incluindo o
  campo `journal` (estilo ativo quando foi salvo) e o modo 2D/3D.
- Snapshot de estilo: `{ style_id, config, updatedAt }`, um por estilo.
- Leitura sempre defensiva (validação campo a campo como no protótipo):
  config de versão antiga do app, com campo faltando ou inválido, cai no
  padrão daquele campo — nunca quebra a janela nem apaga o preset.

### 9.4 Integração com Armazenamento (futuro)

Quando o módulo de Armazenamento existir: `graphs`, `graph_presets` e
`graph_style_snapshots` aparecem agrupados sob **Gráficos** em "Dados
guardados" (nome do gráfico / nome do preset como rótulo do item), e
`js/graficos-studio.js` entra no manifesto como módulo baixável/excluível
(código no cache, dados no IndexedDB — excluir o módulo não apaga os
gráficos). Nada a fazer agora além de manter stores e arquivo separados,
como este plano já define.

## 10. Arquitetura do código

Um arquivo novo, **`js/graficos-studio.js`**, lazy, expondo
`window.GraficosStudio = { renderWorkspace }`, no padrão dos outros
studios. Por dentro, a organização do protótipo (Apêndice B) já é a
arquitetura — portar mantendo os blocos e, quando possível, os nomes:

| Bloco | Funções do protótipo (referência) |
|---|---|
| Parser | `normalizeExpr`, `stripPrefix`, `tokenize`, `parseExprText`, `evalAst`, `compileAll`, `paramNames`, `ensureParams`, `envFor` |
| Painel | `renderPanel`, `wireEqRows`, `addEquation`, `renderParams`, `startAnim`/`animStep`, `renderMeshSec`, `initPanelResize` |
| Render 2D | `renderScene`, `render2d`, `niceStep`, `ticksFor`, `domainFor`, `fmtTick`, `fmtNumExp`, `drawMarker`, `dashPattern`, `findNotables`, `effectiveStyle` |
| Render 3D | `render3d`, `fitScale3`, `hexRgb`/`mixRgb`/`rgba` |
| Interação | `canvasPos`, `toWorld`, `zoomAt`, `updateHover`, `clickNotable`, `updateCoords`, handlers de pointer/pinça |
| Exportação | `exportLayout`, `renderExport`, `exportOptsBase`, `legendEntries`, `drawExportLegend`, `frameQuadrant`/`setQuadrant`, `sizePreview`, `requestPreview` |
| Vetor | `createRecorder`, `renderToRecorder`, `buildSVG`, `buildPDF`, `pdfText`, `pdfFontName` |
| Estilos | `JOURNAL_STYLES`, `applyJournal`, `snapshotCurrentStyle`, `loadStyleSnapshots`/`persistStyleSnapshots` |
| Presets | `captureExportConfig`, `applyExportConfig`, `loadExportPresets`/`persistExportPresets`, `renderPresetList`, `setPresetMenu`, `saveCurrentPreset` |
| Controles | `initExportControls`, `syncExportControls`, `buildCurveControls`, `buildAnnotations`, `buildFillBetween`, `setExportSize`, `applyPhysicalSize` |

Adaptações ao portar (o resto é portar como está):

1. **Estado**: o `state`/`exp` globais do protótipo viram estado interno do
   módulo, inicializado a partir do gráfico salvo (seção 9.2); sair e
   voltar à aba não reseta o gráfico. Parar a animação dos sliders e
   remover listeners globais ao sair da aba (o padrão dos outros studios
   para não vazar `requestAnimationFrame`/resize).
2. **DOM**: o HTML estático do protótipo vira template montado por
   `renderWorkspace()` dentro da área principal, com classes `.graf-*` no
   `styles.css` + utilitários Tailwind. A sidebar do protótipo **não** é
   portada (é a do app); os ícones internos (olho, lixeira, play etc.)
   podem ir como SVG inline no padrão do app.
3. **Tema**: cores da tela leem o tema do app (`html.dark`); as paletas de
   exportação (`EXPORT_PALETTES`: branca/escura/transparente) são do
   arquivo e não mudam com o tema — fundo escuro de exportação é escolha
   explícita na janela.
4. **Persistência**: trocar `localStorage` de presets/snapshots pelos
   helpers do IndexedDB (seção 9); autosave do gráfico (seção 9.2).
5. **Toasts e confirmações**: usar os mecanismos do app se existirem
   equivalentes; senão, portar o toast discreto do protótipo com classe
   própria. Confirmação de excluir preset/gráfico inline, como no
   protótipo, sem `confirm()` nativo.
6. **Acessibilidade mínima que o protótipo já tem**: `aria-label`/`title`
   nos botões de ícone, foco visível, Escape fecha menu de presets e a
   janela, setas do teclado redimensionam o painel quando o separador está
   focado. Manter.

Desempenho: redesenho agrupado por `requestAnimationFrame`; amostragem de
curva proporcional à largura em pixels; malha 3D limitada pela densidade
(padrão 36; teto que não trave o tablet); preview de exportação em
resolução de tela, arquivo final renderizado uma vez no clique. Testar no
tablet de Gabriel (Lenovo Idea Tab) é o critério real — pan, pinça e
rotação 3D precisam estar fluidos nele.

## 11. Mapa exato de arquivos

### Criar

- `js/graficos-studio.js` — o módulo inteiro (parser, renderizadores,
  exportador, janela de exportação), portado do Apêndice B.
- `tests/graficos/` (seguindo `tests/latex/` e `tests/spice/`) — testes do
  parser e do exportador vetorial, se o padrão de testes do repo comportar;
  no mínimo, os casos da seção 13.2 como script executável.

### Modificar

- `js/app.js`:
  - `MODULES`: nova entrada `graficos` **depois de `model3d`**, com o ícone
    do Apêndice B.
  - Listas de módulos livres (três lugares, ~linhas 2161–2190): incluir
    `"graficos"`.
  - `renderActiveModule()`: ramo `graficos` no padrão do `model3d`
    (lazy via `loadScriptOnce("./js/graficos-studio.js")`, promessa em
    `APP._graficosLoadPromise`, erro com nome do arquivo).
  - IndexedDB: versão **10**, stores `graphs`, `graph_presets`,
    `graph_style_snapshots` + helpers com fallback em memória (seção 9.1).
- `styles.css`: regras `.graf-*` (painel, canvas, janela de exportação,
  menu de presets, seções colapsáveis, quadrante 2×2, gaveta mobile),
  claro e `html.dark`.
- `sw.js`: `"./js/graficos-studio.js"` em `PRECACHE_ASSETS` e **bump do
  `CACHE_NAME`** (`paperdash-pwa-v284` → próximo número).
- Versão do app: seguir o padrão das releases anteriores (badge na sidebar
  e o que mais a release tocar — conferir como a v1.10.0 fez; o badge
  mostra só maior.menor).

### Não modificar

- Nenhum outro módulo, nenhum vendor, `index.html` (o script é lazy, não
  entra nos `defer` da abertura).
- O comportamento de ordem/visibilidade de abas, tema e configurações
  gerais: o módulo só consome.

## 12. Fora de escopo (futuro, não implementar agora)

- **Dados experimentais importados** (CSV/planilha, pontos com x/y reais) —
  as barras de erro atuais são um número por curva, preparando o terreno.
- **Ajuste de curva (fitting)** e regressões.
- **Geometria dinâmica** estilo GeoGebra completo (pontos livres, retas,
  círculos, construções) — o módulo é de funções/superfícies.
- **CAS simbólico** (derivada/integral exatas, simplificação) — pontos
  notáveis são numéricos.
- Equações implícitas (`x² + y² = 1`), paramétricas e polares — não foram
  pedidas; se entrarem um dia, é outro plano.
- Compartilhar gráfico por link, colaboração em tempo real no módulo,
  sincronização entre aparelhos (o app não tem isso para os outros módulos
  de documento; não inventar aqui).

## 13. Checklist de conferência

### 13.1 Interface e comportamento (comparar com o protótipo aprovado)

- [ ] Aba Gráficos depois da Modelagem 3D, ícone de eixos+curva no padrão
      `.nav-icon-3d`, funciona sem paper importado, respeita ordem/
      visibilidade personalizadas.
- [ ] Sem selo de protótipo, sem texto explicativo em nenhum lugar, sem
      botão de tema na página; tema claro e escuro do app funcionam.
- [ ] 2D: `sin(x)`, `x^2/4 - 1`, `tan(x)` (assíntotas quebradas), `2x`,
      `1,5x`, `f(x)=exp(-x^2)` plotam; equação inválida marca erro na linha
      e as outras seguem; olho oculta/mostra; excluir remove; adicionar
      foca a nova linha.
- [ ] Sliders: mostrar `a*sin(b*x)` cria sliders de `a` e `b`; mexer muda a
      curva; faixa editável; play anima e pausa; esconder a equação não
      apaga os valores.
- [ ] Pan, zoom (roda/pinça/botões), recentralizar, hover com coordenadas,
      pontos notáveis clicáveis com valor fixado.
- [ ] Painel redimensionável pela borda (220–560px), gráfico redesenha;
      no celular, gaveta inferior com altura ajustável.
- [ ] 3D: `sin(x)*cos(y)` em malha sombreada, gira arrastando, zoom,
      eixos x/y/z rotulados, densidade e preenchimento funcionam, segunda
      superfície oculta/mostrada pelo olho, buraco onde a função não existe.
- [ ] Barra superior: nome editável, 2D/3D, grade, pontos notáveis,
      recentralizar, tela cheia, Exportar.

### 13.2 Exportação

- [ ] Preview fiel: mudar qualquer controle reflete no preview; o arquivo
      baixado é o preview em resolução final (conferir abrindo o arquivo).
- [ ] Por curva: cor, grossura, traço, marcador (5 tipos, tamanho,
      espaçamento) — e o estilo vale também na tela principal.
- [ ] Título, nomes e unidades dos eixos (com itálico), legenda com
      posição (4 cantos + fora), borda e texto editável por curva.
- [ ] Fundo branco/escuro/transparente (xadrez no preview, alfa real no
      PNG/SVG, branco no PDF).
- [ ] Arrastar/zoom no preview posiciona (3D gira); Vista atual e
      Recentralizar funcionam.
- [ ] Quadrante: 1º/2º/3º/4º enquadram só a região, origem no canto,
      arquivo com sufixo `-quadrante-N`; Todos restaura; seção some no 3D;
      nenhum texto explicativo na seção.
- [ ] Presets: botão no rodapé abre menu à parte; salvar com nome, aplicar
      clicando, editar (renomear + atualizar com a configuração atual),
      excluir com confirmação; preset ativo destacado; sobrevive a
      recarregar a página; aplicar em gráfico com curvas diferentes usa a
      posição.
- [ ] Estilos IEEE/Nature/ABNT/Artigo aplicam os padrões da tabela 7.1 na
      primeira vez; **trocar de estilo e voltar restaura os ajustes** de
      cada um; clicar no estilo ativo volta ao personalizado preservado;
      presets do usuário intocados; snapshots sobrevivem a recarregar.
- [ ] PNG, SVG (abre, é vetor, texto selecionável) e PDF (1 página, vetor,
      texto extraível, tamanho físico certo) baixam e conferem com o
      preview.
- [ ] Tamanho em cm (8,5/17) + DPI 150/300/600 gera os pixels certos;
      fonte em pt sai no tamanho físico certo.
- [ ] Log x, log y e log-log com décadas rotuladas; curva cortada onde
      ≤ 0; intervalos e passo manuais; notação científica; vírgula/ponto;
      casas decimais.
- [ ] Paletas Okabe-Ito e preto e branco (traço+marcador distinguem as
      curvas); voltar à paleta atual restaura as cores.
- [ ] Anotações: texto arrastável, seta até o ponto, linhas de referência
      com rótulo; saem no PNG, SVG e PDF; excluir funciona.
- [ ] Área sob a curva e entre duas curvas com transparência; barras de
      erro ± valor e ± %.
- [ ] Subfiguras: 2 painéis e 2×2 com (a)–(d), mesmo domínio nos painéis.
- [ ] Margens ajustáveis sem sobrepor título/legenda/eixos.

### 13.3 Persistência e integração

- [ ] Gráfico salvo automaticamente: editar, sair da aba, voltar — está
      como ficou; recarregar o app — idem; novo/abrir/excluir funcionam.
- [ ] `PaperDashDB` v10 abre sobre uma base v9 existente sem perder dados
      dos outros módulos (testar com base real, não só vazia).
- [ ] Sem IndexedDB (modo privado/erro), o módulo funciona em memória e
      não quebra a aba.
- [ ] `sw.js`: arquivo novo no precache e `CACHE_NAME` subido; PWA atualiza
      e o módulo abre offline depois da primeira visita.
- [ ] Nenhum outro módulo quebrou: abrir Lousa, Quadro, Markdown, LaTeX,
      SPICE e Modelagem 3D depois da mudança.
- [ ] Fluidez no tablet: pan/pinça 2D, rotação 3D e sliders sem travar.

## Apêndice A — assinaturas e estruturas sugeridas

```js
// js/app.js — entrada em MODULES (depois de model3d)
{
  id: "graficos",
  label: "Gráficos",
  short: "Gráficos",
  icon: `<rect stroke="none" x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 7v9.5h10.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 14.5c1.8 0 1.8-5 3.6-5s1.8 5 3.6 5 1.8-3.4 3.3-3.4"/><circle stroke="none" cx="14.2" cy="14.5" r="1.35" fill="currentColor" fill-opacity="0.45"/><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/>`
}

// js/app.js — ramo em renderActiveModule(), padrão do model3d
if (APP.activeTab === "graficos") {
  syncPdfLayout();
  const open = () => {
    if (APP.activeTab === "graficos") window.GraficosStudio.renderWorkspace();
  };
  if (window.GraficosStudio) open();
  else {
    main.innerHTML = `<div class="min-h-[50vh] flex items-center justify-center text-xs font-medium text-slate-500">Carregando Gráficos…</div>`;
    APP._graficosLoadPromise ||= loadScriptOnce("./js/graficos-studio.js");
    APP._graficosLoadPromise.then(open).catch(() => {
      APP._graficosLoadPromise = null;
      if (APP.activeTab === "graficos") main.innerHTML = `<div class="p-6 text-center text-sm text-rose-600 dark:text-rose-400">Não foi possível carregar o módulo <code class="font-mono">js/graficos-studio.js</code>.</div>`;
    });
  }
  return;
}

// js/app.js — IndexedDB v10, no onupgradeneeded, padrão existente
if (!db.objectStoreNames.contains("graphs")) {
  db.createObjectStore("graphs", { keyPath: "graph_id" });
}
if (!db.objectStoreNames.contains("graph_presets")) {
  db.createObjectStore("graph_presets", { keyPath: "preset_id" });
}
if (!db.objectStoreNames.contains("graph_style_snapshots")) {
  db.createObjectStore("graph_style_snapshots", { keyPath: "style_id" });
}

// js/graficos-studio.js — superfície pública mínima
window.GraficosStudio = { renderWorkspace };
```

Objeto de configuração de exportação (o que preset e snapshot guardam) —
campos conforme `captureExportConfig()` do protótipo; a lista abaixo é o
contrato, nomes podem seguir os do protótipo:

```js
{
  mode: "2d" | "3d", journal: "" | "ieee" | "nature" | "abnt" | "artigo",
  title, axisX, axisY, axisZ, unitX, unitY, unitZ, axisItalic,
  showLegend, legendPos, legendBorder, legendBorderW,
  fontFamily, fontTitlePt, fontAxisPt, fontTickPt, fontLegendPt,
  bg, gridMode, gridStyle, gridI, showAxes, showNotable,
  axisStyle, tickDir, tickLen,
  logX, logY, xmin, xmax, ymin, ymax, stepX, stepY,
  numFormat, decimalSep, decimals, paletteMode,
  format, sizeMode, widthCm, heightCm, dpi, presetW, presetH, subfig,
  margins: { top, bottom, left, right },
  annotations: [ /* texto/seta/referência, coordenadas do gráfico */ ],
  fillBetween: { aIndex, bIndex, alpha },
  quadrant, view2: { cx, cy, scale }, view3: { az, el, scale, range },
  curveStyles: [ /* por posição: cor, grossura, traço, marcador, legenda,
                    área, erro */ ]
}
```

## Apêndice B — código completo do protótipo aprovado

Protótipo aprovado por Gabriel em 2026-12-23 (Space `graficos-prototipo`,
exportado no mesmo dia). É a referência visual e de comportamento: sidebar
com os ícones reais do PaperDash e o módulo Gráficos ativo depois da
Modelagem 3D, painel de equações redimensionável, plotagem 2D/3D em canvas
próprio, janela de exportação com preview fiel, seletor de quadrante,
presets no rodapé com menu à parte, as 18 opções acadêmicas e snapshot por
estilo. No app real, a sidebar é a do PaperDash (não portar a do
protótipo), os presets/snapshots migram de `localStorage` para o
IndexedDB (seção 9) e as fontes externas do ambiente de prototipação são
substituídas pelas pilhas locais (seção 7.4).

```html
<!doctype html>
<html lang="pt-BR" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="color-scheme" content="light dark" />
<link rel="icon" href="data:," />
<title>Gráficos — Protótipo</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;600;700&display=swap" rel="stylesheet" />
<style>
  button,[role="button"],select,summary,input:not([type="checkbox"],[type="radio"]){min-height:2rem}
  body{padding-bottom:max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px))}

  /* Paleta do PaperDash (mesma do protótipo de Armazenamento) */
  :root{
    --bg:#f1f5f9; --bg-grad:#e2e8f0; --card:#ffffff; --card2:#f8fafc;
    --border:#e2e8f0; --border2:#cbd5e1;
    --text:#0f172a; --muted:#64748b; --faint:#94a3b8;
    --brand:#4f46e5; --brand2:#6366f1; --brand-soft:rgba(99,102,241,.12);
    --red:#dc2626; --red-soft:rgba(239,68,68,.12);
    --rail:rgba(255,255,255,.5); --shadow:0 10px 30px rgba(15,23,42,.08);
    --nav-text:#475569; --nav-hover:rgba(241,245,249,.8);
    --nav-active:#6d28d9; --nav-version:#475569;
    --plot-bg:#ffffff; --grid:rgba(100,116,139,.14); --grid-major:rgba(100,116,139,.26);
    --axis:rgba(71,85,105,.75); --label:#64748b; --overlay:rgba(255,255,255,.88);
  }
  html[data-theme="dark"]{
    --bg:#020617; --bg-grad:#0b1120; --card:#0f172a; --card2:#111c33;
    --border:#1e293b; --border2:#334155;
    --text:#f1f5f9; --muted:#94a3b8; --faint:#64748b;
    --brand:#818cf8; --brand2:#6366f1; --brand-soft:rgba(99,102,241,.18);
    --red:#f87171; --red-soft:rgba(248,113,113,.13);
    --rail:rgba(15,23,42,.3); --shadow:0 14px 34px rgba(0,0,0,.35);
    --nav-text:#cbd5e1; --nav-hover:rgba(30,41,59,.6);
    --nav-active:#c4b5fd; --nav-version:#cbd5e1;
    --plot-bg:#0a1120; --grid:rgba(100,116,139,.16); --grid-major:rgba(100,116,139,.30);
    --axis:rgba(148,163,184,.8); --label:#7d8da6; --overlay:rgba(15,23,42,.88);
  }
  *{box-sizing:border-box}
  html,body{margin:0;padding:0;height:100%}
  body{
    font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
    background:linear-gradient(180deg,var(--bg-grad),var(--bg) 260px);
    color:var(--text); overflow:hidden;
    -webkit-font-smoothing:antialiased;
  }
  button{font:inherit;cursor:pointer;color:inherit;background:none;border:none}
  input{font:inherit;color:inherit}
  .mono{font-family:"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace}

  /* ---------- shell: sidebar do PaperDash ---------- */
  .shell{display:flex;height:100dvh}
  .rail{
    position:relative;width:190px;flex:0 0 auto;height:100%;
    background:var(--rail);border-right:1px solid var(--border);
    display:flex;flex-direction:column;
    padding:16px 8px calc(16px + max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px)));
    transition:width .8s cubic-bezier(.22,1,.36,1);
    overflow:clip;z-index:30;
  }
  .rail[data-collapsed="true"]{width:58px}
  .rail-sticky{display:flex;flex-direction:column;gap:6px;min-height:0;flex:1}
  .rail-toggle-row{display:flex;align-items:center;justify-content:flex-end;margin-bottom:4px}
  .rail-toggle{
    width:40px;height:36px;display:flex;align-items:center;justify-content:center;
    border-radius:12px;color:var(--muted);transition:background .15s,color .15s;
  }
  .rail-toggle:hover{background:var(--nav-hover);color:var(--text)}
  .rail-toggle svg{width:16px;height:16px;flex:0 0 auto;transition:transform .28s cubic-bezier(.22,1,.36,1)}
  .rail[data-collapsed="true"] .rail-toggle{width:100%}
  .rail[data-collapsed="true"] .rail-toggle svg{transform:rotate(180deg)}
  .rail-nav{
    display:flex;flex-direction:column;gap:4px;flex:0 1 auto;min-height:0;
    overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;
    margin:-4px;padding:4px;scrollbar-width:none;
  }
  .rail-nav::-webkit-scrollbar{display:none}
  .rail-nav>*{flex-shrink:0}
  .rail-btn{
    position:relative;width:100%;display:flex;align-items:center;
    padding:8px 10px 8px 6.5px;border-radius:12px;
    font-size:14px;font-weight:500;color:var(--nav-text);text-align:left;
    transition:background-color .2s ease,color .2s ease;user-select:none;
  }
  .rail-btn:hover{background:var(--nav-hover)}
  .rail-btn.active{color:var(--nav-active);font-weight:600}
  .rail[data-collapsed="true"] .rail-btn{padding-right:6.5px}
  .rail .sidebar-label{
    display:inline-block;margin-left:10px;max-width:170px;opacity:1;
    white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
    transition:opacity .18s ease,max-width .28s cubic-bezier(.22,1,.36,1),margin-left .28s cubic-bezier(.22,1,.36,1);
  }
  .rail[data-collapsed="true"] .sidebar-label{opacity:0;max-width:0;margin-left:0}
  .rail .version{
    padding:8px 12px 0;font-size:11px;white-space:nowrap;overflow:hidden;
    font-family:"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace;
    color:var(--nav-version);user-select:none;
  }
  /* Ícones 3D da navegação — copiado de styles.css (.nav-icon-3d) */
  .nav-icon-3d{
    position:relative;z-index:1;display:inline-flex;align-items:center;justify-content:center;
    width:1.75rem;height:1.75rem;border-radius:.55rem;flex-shrink:0;
    background:linear-gradient(145deg,#ffffff 0%,#e2e8f0 100%);
    border:1px solid rgba(148,163,184,.35);
    box-shadow:0 3px 6px -1px rgba(15,23,42,.14),0 1px 2px rgba(15,23,42,.08),
      inset 0 1px 0 rgba(255,255,255,.95),inset 0 -1.5px 0 rgba(148,163,184,.35);
    transition:transform .2s cubic-bezier(.22,1,.36,1),box-shadow .2s ease,background .2s ease,color .2s ease;
  }
  html[data-theme="dark"] .nav-icon-3d{
    background:linear-gradient(145deg,#1e293b 0%,#0f172a 100%);
    border-color:rgba(71,85,105,.55);
    box-shadow:0 3px 8px rgba(0,0,0,.45),
      inset 0 1px 0 rgba(255,255,255,.12),inset 0 -1.5px 0 rgba(0,0,0,.55);
  }
  .nav-icon-3d[data-active="true"]{
    background:linear-gradient(145deg,#ffffff 0%,#ede9fe 100%);
    color:#6d28d9;border-color:rgba(139,92,246,.35);
    box-shadow:0 4px 12px rgba(139,92,246,.28),
      inset 0 1px 0 rgba(255,255,255,.95),inset 0 -1.5px 0 rgba(167,139,250,.35);
  }
  html[data-theme="dark"] .nav-icon-3d[data-active="true"]{
    background:linear-gradient(145deg,rgba(76,29,149,.65) 0%,rgba(30,27,75,.88) 100%);
    color:#ddd6fe;border-color:rgba(167,139,250,.45);
    box-shadow:0 4px 14px rgba(139,92,246,.35),
      inset 0 1px 0 rgba(255,255,255,.25),inset 0 -1.5px 0 rgba(17,12,46,.65);
  }
  .nav-icon-3d[data-active="true"]::before{
    content:"";position:absolute;inset:-10px;border-radius:9999px;
    background:radial-gradient(circle,rgba(139,92,246,.55) 0%,rgba(124,58,237,.24) 45%,transparent 72%);
    filter:blur(8px);z-index:-1;pointer-events:none;
  }
  html[data-theme="dark"] .nav-icon-3d[data-active="true"]::before{
    background:radial-gradient(circle,rgba(167,139,250,.6) 0%,rgba(139,92,246,.28) 46%,transparent 74%);
  }
  button:hover .nav-icon-3d{transform:translateY(-1px) scale(1.06)}
  .nav-icon-3d svg{width:16px;height:16px;flex:0 0 auto;filter:drop-shadow(0 1.5px 1.5px rgba(15,23,42,.22))}

  /* ---------- módulo ---------- */
  main{flex:1;min-width:0;display:flex;flex-direction:column;height:100%}
  .topbar{
    flex:0 0 auto;display:flex;align-items:center;gap:8px;flex-wrap:wrap;
    padding:8px 14px;border-bottom:1px solid var(--border);
    background:var(--rail);
  }
  .graph-title{
    font-size:16px;font-weight:700;letter-spacing:-.01em;
    background:transparent;border:1px solid transparent;border-radius:10px;
    padding:5px 10px;width:210px;min-width:0;
  }
  .graph-title:hover{border-color:var(--border)}
  .graph-title:focus{outline:none;border-color:var(--brand2);background:var(--card)}
  .topbar .spacer{flex:1}
  .segmented{
    display:inline-flex;gap:3px;padding:3px;border-radius:12px;
    border:1px solid var(--border);background:var(--card2);
  }
  .segmented button{
    min-height:34px;padding:4px 16px;border-radius:9px;
    font-size:13.5px;font-weight:700;color:var(--muted);transition:.15s;
  }
  .segmented button[aria-pressed="true"]{
    background:linear-gradient(145deg,#6366f1,#4f46e5);color:#fff;
    box-shadow:0 4px 12px rgba(79,70,229,.35);
  }
  .icon-btn{
    width:40px;height:40px;border-radius:12px;display:inline-flex;flex:0 0 auto;
    align-items:center;justify-content:center;color:var(--muted);
    border:1px solid var(--border);background:var(--card2);transition:.15s;
  }
  .icon-btn:hover{color:var(--brand);border-color:var(--brand2)}
  .icon-btn[aria-pressed="true"]{color:var(--brand);border-color:var(--brand2);background:var(--brand-soft)}
  .icon-btn svg{width:18px;height:18px}
  .export-btn{
    height:40px;padding:0 14px;border-radius:12px;display:inline-flex;flex:0 0 auto;
    align-items:center;gap:7px;font-size:13.5px;font-weight:700;color:#fff;
    background:linear-gradient(145deg,#6366f1,#4f46e5);
    box-shadow:0 4px 12px rgba(79,70,229,.35);transition:.15s;
  }
  .export-btn:hover{filter:brightness(1.1)}
  .export-btn svg{width:17px;height:17px}

  .workspace{flex:1;display:flex;min-height:0;min-width:0}

  /* painel de equações (largura ajustável pela borda direita) */
  .panel{
    flex:0 0 var(--panel-w,304px);width:var(--panel-w,304px);
    min-height:0;overflow-y:auto;overscroll-behavior:contain;
    border-right:1px solid var(--border);background:var(--card);
    display:flex;flex-direction:column;
  }
  /* pegada de 14px sobre a borda, sem ocupar espaço no layout */
  .panel-resizer{
    flex:0 0 14px;margin:0 -7px;position:relative;z-index:6;
    cursor:ew-resize;touch-action:none;outline:none;
  }
  .panel-resizer::after{
    content:"";position:absolute;top:0;bottom:0;left:50%;width:3px;
    transform:translateX(-50%);border-radius:2px;background:transparent;
    transition:background .15s;
  }
  .panel-resizer:hover::after,.panel-resizer:focus-visible::after,
  .panel-resizer.is-dragging::after{background:var(--brand2)}
  body.is-resizing-panel{user-select:none;-webkit-user-select:none}
  body.is-resizing-panel-x{cursor:ew-resize}
  body.is-resizing-panel-y{cursor:ns-resize}
  .panel.is-resizing{transition:none!important}
  .panel-head{
    display:flex;align-items:baseline;gap:8px;padding:14px 16px 8px;
  }
  .panel-head h2{font-size:14px;margin:0;letter-spacing:-.01em}
  .panel-head .form{margin-left:auto;font-size:12px;color:var(--faint)}
  .eq-row{
    display:flex;align-items:flex-start;gap:4px;flex-wrap:wrap;
    padding:6px 10px 6px 14px;border-bottom:1px solid var(--border);
  }
  .eq-row:focus-within{background:var(--card2)}
  .eq-dot{
    width:26px;height:36px;flex:0 0 auto;display:flex;align-items:center;justify-content:center;
  }
  .eq-dot i{
    width:14px;height:14px;border-radius:50%;display:block;
    box-shadow:inset 0 1px 2px rgba(255,255,255,.5),0 1px 3px rgba(0,0,0,.35);
    transition:transform .15s;
  }
  .eq-dot:hover i{transform:scale(1.2)}
  .eq-row.is-hidden .eq-dot i{opacity:.3}
  .eq-prefix{
    flex:0 0 auto;padding-top:9px;font-size:13.5px;color:var(--faint);
    font-family:"JetBrains Mono",ui-monospace,Menlo,monospace;user-select:none;
  }
  .eq-input{
    flex:1;min-width:0;background:transparent;border:none;outline:none;
    font-family:"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace;
    font-size:14.5px;padding:7px 2px;
  }
  .eq-row.is-hidden .eq-input{opacity:.42}
  .eq-row.has-error .eq-input{color:var(--red)}
  .eq-actions{display:flex;flex:0 0 auto}
  .eq-actions button{
    width:34px;height:36px;display:flex;align-items:center;justify-content:center;
    border-radius:9px;color:var(--faint);transition:.15s;
  }
  .eq-actions button:hover{color:var(--brand);background:var(--brand-soft)}
  .eq-actions button.del:hover{color:var(--red);background:var(--red-soft)}
  .eq-actions svg{width:17px;height:17px}
  .eq-error{
    flex:1 1 100%;padding:0 0 4px 30px;font-size:12px;color:var(--red);
  }
  .add-row{
    display:flex;align-items:center;gap:4px;padding:8px 10px 8px 14px;
    border-bottom:1px solid var(--border);
  }
  .add-row .plus{
    width:26px;height:36px;flex:0 0 auto;display:flex;align-items:center;justify-content:center;
    color:var(--brand);border-radius:9px;
  }
  .add-row .plus:hover{background:var(--brand-soft)}
  .add-row .plus svg{width:17px;height:17px}
  .add-row input{
    flex:1;min-width:0;background:transparent;border:none;outline:none;
    font-family:"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace;
    font-size:14px;padding:7px 2px;
  }
  .add-row input::placeholder{color:var(--faint);font-family:Inter,system-ui,sans-serif;font-size:13px}
  .panel-sec{padding:14px 16px 6px}
  .panel-sec h3{
    font-size:11.5px;margin:0 0 10px;color:var(--muted);
    text-transform:uppercase;letter-spacing:.07em;font-weight:700;
  }
  .param{margin-bottom:14px}
  .param-main{display:flex;align-items:center;gap:8px}
  .param-letter{
    flex:0 0 auto;width:26px;height:26px;border-radius:8px;
    display:flex;align-items:center;justify-content:center;
    background:var(--brand-soft);color:var(--brand);
    font-family:"JetBrains Mono",ui-monospace,Menlo,monospace;
    font-size:13.5px;font-weight:700;font-style:italic;
  }
  .param input[type="range"]{flex:1;min-width:0;accent-color:var(--brand2);height:36px;margin:0}
  .param-val{
    flex:0 0 62px;width:62px;text-align:right;background:var(--card2);
    border:1px solid var(--border);border-radius:9px;padding:4px 7px;
    font-family:"JetBrains Mono",ui-monospace,Menlo,monospace;font-size:13px;
  }
  .param-val:focus{outline:none;border-color:var(--brand2)}
  .param-play{
    flex:0 0 auto;width:36px;height:36px;border-radius:10px;
    display:flex;align-items:center;justify-content:center;color:var(--muted);
    border:1px solid var(--border);background:var(--card2);transition:.15s;
  }
  .param-play:hover{color:var(--brand);border-color:var(--brand2)}
  .param-play[aria-pressed="true"]{color:var(--brand);border-color:var(--brand2);background:var(--brand-soft)}
  .param-play svg{width:15px;height:15px}
  .param-range{display:flex;align-items:center;gap:6px;margin:2px 0 0 34px;font-size:11.5px;color:var(--faint)}
  .param-range input{
    width:54px;background:transparent;border:1px solid var(--border);border-radius:7px;
    padding:2px 5px;font-size:12px;text-align:center;min-height:26px;
    font-family:"JetBrains Mono",ui-monospace,Menlo,monospace;color:var(--muted);
  }
  .param-range input:focus{outline:none;border-color:var(--brand2)}
  .mesh-row{display:flex;align-items:center;gap:10px;font-size:13px;color:var(--muted);margin-bottom:10px}
  .mesh-row input[type="range"]{flex:1;min-width:0;accent-color:var(--brand2);height:36px;margin:0}
  .mesh-row .val{font-family:"JetBrains Mono",ui-monospace,Menlo,monospace;font-size:12.5px;color:var(--text);min-width:26px;text-align:right}
  .chip-toggle{
    display:inline-flex;align-items:center;gap:7px;min-height:36px;padding:0 12px;
    border:1px solid var(--border);border-radius:11px;background:var(--card2);
    font-size:13px;font-weight:600;color:var(--muted);transition:.15s;
  }
  .chip-toggle[aria-pressed="true"]{color:var(--brand);border-color:var(--brand2);background:var(--brand-soft)}

  /* área de plotagem */
  .plot-wrap{flex:1;position:relative;min-width:0;min-height:0;background:var(--plot-bg)}
  #plot{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:grab}
  #plot.dragging{cursor:grabbing}
  .zoom-ctl{
    position:absolute;right:14px;bottom:calc(14px + max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px)));
    display:flex;flex-direction:column;gap:6px;z-index:5;
  }
  .zoom-ctl button{
    width:40px;height:40px;border-radius:12px;display:flex;align-items:center;justify-content:center;
    background:var(--overlay);backdrop-filter:blur(6px);
    border:1px solid var(--border);color:var(--muted);box-shadow:var(--shadow);transition:.15s;
    font-size:19px;font-weight:600;line-height:1;
  }
  .zoom-ctl button:hover{color:var(--brand);border-color:var(--brand2)}
  .zoom-ctl svg{width:18px;height:18px}
  .coords{
    position:absolute;left:14px;bottom:calc(14px + max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px)));
    z-index:5;padding:6px 10px;border-radius:10px;
    background:var(--overlay);backdrop-filter:blur(6px);
    border:1px solid var(--border);color:var(--muted);
    font-family:"JetBrains Mono",ui-monospace,Menlo,monospace;font-size:12px;
    pointer-events:none;white-space:nowrap;
  }
  .coords:empty{display:none}
  .drawer-handle{display:none}

  .toasts{
    position:fixed;left:50%;transform:translateX(-50%);
    bottom:calc(22px + max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px)));
    z-index:60;display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none;
    width:min(480px,calc(100vw - 32px));
  }
  .toast{
    background:var(--card);border:1px solid var(--border2);border-radius:14px;
    padding:11px 16px;font-size:13.5px;box-shadow:var(--shadow);text-align:center;
    animation:toast-in .25s cubic-bezier(.22,1,.36,1);
  }
  @keyframes toast-in{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}

  /* ---------- janela de exportação ---------- */
  .modal-backdrop{
    position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;
    padding:18px;background:rgba(2,6,23,.62);backdrop-filter:blur(5px);
  }
  .modal-backdrop[hidden]{display:none}
  .modal{
    width:min(1180px,100%);height:min(860px,100%);display:flex;flex-direction:column;
    background:var(--card);border:1px solid var(--border2);border-radius:20px;
    box-shadow:0 30px 80px rgba(0,0,0,.45);overflow:hidden;
    animation:modal-in .22s cubic-bezier(.22,1,.36,1);
  }
  @keyframes modal-in{from{opacity:0;transform:translateY(14px) scale(.99)}to{opacity:1;transform:none}}
  .modal-head{
    flex:0 0 auto;display:flex;align-items:center;gap:10px;
    padding:14px 18px;border-bottom:1px solid var(--border);
  }
  .modal-head h2{font-size:16.5px;margin:0;letter-spacing:-.01em}
  .modal-close{
    margin-left:auto;width:38px;height:38px;border-radius:11px;flex:0 0 auto;
    display:flex;align-items:center;justify-content:center;color:var(--muted);
    border:1px solid var(--border);background:var(--card2);transition:.15s;
  }
  .modal-close:hover{color:var(--red);border-color:var(--red)}
  .modal-close svg{width:17px;height:17px}
  .modal-body{flex:1;display:flex;min-height:0;min-width:0}
  .preview-col{
    flex:1;min-width:0;display:flex;flex-direction:column;gap:10px;
    padding:16px;background:var(--card2);border-right:1px solid var(--border);
  }
  .preview-frame{
    flex:1;min-height:0;display:flex;align-items:center;justify-content:center;
  }
  .preview-checker{
    max-width:100%;max-height:100%;border-radius:10px;overflow:hidden;line-height:0;
    box-shadow:0 12px 36px rgba(2,6,23,.28);border:1px solid var(--border2);
    background:
      conic-gradient(#cbd5e1 25%,#f8fafc 0 50%,#cbd5e1 0 75%,#f8fafc 0) 0 0/22px 22px;
  }
  #previewCanvas{display:block;width:100%;height:100%;touch-action:none;cursor:grab}
  #previewCanvas.dragging{cursor:grabbing}
  .preview-bar{
    flex:0 0 auto;display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;
  }
  .small-btn{
    min-height:36px;padding:0 12px;border-radius:10px;font-size:12.5px;font-weight:600;
    border:1px solid var(--border);background:var(--card);color:var(--muted);transition:.15s;
    display:inline-flex;align-items:center;gap:6px;
  }
  .small-btn:hover{color:var(--brand);border-color:var(--brand2)}
  .small-btn svg{width:15px;height:15px}
  .controls-col{
    flex:0 0 348px;width:348px;min-height:0;overflow-y:auto;overscroll-behavior:contain;
    padding:6px 18px 18px;
  }
  .ctl-sec{padding:14px 0 4px;border-bottom:1px solid var(--border)}
  .ctl-sec:last-child{border-bottom:none}
  .ctl-sec>h3{
    font-size:11.5px;margin:0 0 12px;color:var(--muted);
    text-transform:uppercase;letter-spacing:.07em;font-weight:700;
  }
  .ctl-row{display:flex;align-items:center;gap:10px;margin-bottom:11px;font-size:13px;color:var(--muted)}
  .ctl-row>label{flex:0 0 104px}
  .ctl-row input[type="range"]{flex:1;min-width:0;accent-color:var(--brand2);height:34px;margin:0}
  .ctl-row .val{
    flex:0 0 44px;text-align:right;color:var(--text);font-size:12.5px;
    font-family:"JetBrains Mono",ui-monospace,Menlo,monospace;
  }
  .ctl-row select,.ctl-row input[type="text"]{
    flex:1;min-width:0;min-height:38px;padding:6px 10px;border-radius:10px;
    border:1px solid var(--border);background:var(--card2);color:var(--text);font-size:13.5px;
  }
  .ctl-row select:focus,.ctl-row input[type="text"]:focus{outline:none;border-color:var(--brand2)}
  .ctl-row input[type="text"].mono{font-family:"JetBrains Mono",ui-monospace,Menlo,monospace}
  .ctl-toggles{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
  .curve-card{
    border:1px solid var(--border);border-radius:14px;background:var(--card2);
    padding:11px 12px 3px;margin-bottom:12px;
  }
  .curve-head{display:flex;align-items:center;gap:9px;margin-bottom:9px;min-width:0}
  .curve-head i{
    width:15px;height:15px;border-radius:50%;flex:0 0 auto;
    box-shadow:inset 0 1px 2px rgba(255,255,255,.5),0 1px 3px rgba(0,0,0,.35);
  }
  .curve-head .eq{
    font-family:"JetBrains Mono",ui-monospace,Menlo,monospace;font-size:13px;
    white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  }
  .swatches{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:11px}
  .swatch{
    width:26px;height:26px;min-height:26px;border-radius:50%;flex:0 0 auto;
    box-shadow:inset 0 1px 2px rgba(255,255,255,.5),0 1px 3px rgba(0,0,0,.3);
    border:2px solid transparent;transition:transform .12s;
  }
  .swatch:hover{transform:scale(1.15)}
  .swatch[aria-pressed="true"]{border-color:var(--text)}
  .color-pick{
    position:relative;width:30px;height:30px;flex:0 0 auto;border-radius:9px;overflow:hidden;
    border:1px solid var(--border2);cursor:pointer;
  }
  .color-pick input{position:absolute;inset:0;width:100%;height:100%;cursor:pointer;padding:0;border:none;background:none}
  .color-pick input::-webkit-color-swatch-wrapper{padding:0}
  .color-pick input::-webkit-color-swatch{border:none;border-radius:8px}
  .color-pick input::-moz-color-swatch{border:none;border-radius:8px}
  .curve-card .ctl-row>label{flex-basis:92px}
  .curve-card .is-off{opacity:.38;pointer-events:none}
  .seg-ctl{display:inline-flex;gap:3px;padding:3px;border-radius:11px;border:1px solid var(--border);background:var(--card2);flex-wrap:wrap}
  .seg-ctl button{
    min-height:32px;padding:3px 11px;border-radius:8px;font-size:12.5px;font-weight:600;color:var(--muted);transition:.15s;
  }
  .seg-ctl button[aria-pressed="true"]{background:linear-gradient(145deg,#6366f1,#4f46e5);color:#fff}
  /* seletor de quadrante: mini-diagrama 2×2 com os eixos */
  .quad-wrap{display:flex;gap:14px;align-items:stretch;margin-bottom:12px}
  .quad-diagram{
    position:relative;flex:0 0 116px;width:116px;height:116px;
    display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;
    border:1px solid var(--border2);border-radius:14px;overflow:hidden;
    background:var(--card2);
  }
  .quad-diagram::before,.quad-diagram::after{
    content:"";position:absolute;background:var(--faint);opacity:.8;
    z-index:2;pointer-events:none;
  }
  .quad-diagram::before{left:50%;top:0;bottom:0;width:1.5px;transform:translateX(-50%)}
  .quad-diagram::after{top:50%;left:0;right:0;height:1.5px;transform:translateY(-50%)}
  .quad-cell{
    position:relative;z-index:1;display:flex;align-items:center;justify-content:center;
    font-size:16px;font-weight:700;color:var(--muted);transition:background .15s,color .15s;
  }
  .quad-cell span{display:flex;flex-direction:column;align-items:center;gap:1px;line-height:1.15}
  .quad-cell small{
    font-size:9.5px;font-weight:500;opacity:.75;white-space:nowrap;
    font-family:"JetBrains Mono",ui-monospace,Menlo,monospace;
  }
  .quad-cell:hover{background:var(--brand-soft);color:var(--brand)}
  .quad-cell[aria-pressed="true"]{
    background:linear-gradient(145deg,#6366f1,#4f46e5);color:#fff;
  }
  .quad-axis-label{
    position:absolute;z-index:3;pointer-events:none;
    font-size:10.5px;font-style:italic;font-weight:700;color:var(--faint);
    font-family:"JetBrains Mono",ui-monospace,Menlo,monospace;
  }
  .quad-axis-y{top:3px;left:calc(50% + 5px)}
  .quad-axis-x{right:5px;top:calc(50% + 4px)}
  .quad-side{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center}
  .quad-all{
    min-height:42px;padding:0 12px;border-radius:11px;font-size:13.5px;font-weight:700;
    border:1px solid var(--border);background:var(--card2);color:var(--muted);transition:.15s;
  }
  .quad-all:hover{color:var(--brand);border-color:var(--brand2)}
  .quad-all[aria-pressed="true"]{
    background:linear-gradient(145deg,#6366f1,#4f46e5);color:#fff;border-color:transparent;
    box-shadow:0 4px 12px rgba(79,70,229,.35);
  }
  /* presets de exportação: botão no rodapé + menu flutuante ancorado nele */
  .preset-menu-wrap{position:relative;flex:0 0 auto}
  .btn-presets{
    min-height:42px;padding:0 16px;border-radius:12px;font-size:14px;font-weight:700;
    border:1px solid var(--border);background:var(--card2);color:var(--muted);transition:.15s;
    display:inline-flex;align-items:center;gap:7px;white-space:nowrap;
  }
  .btn-presets:hover{color:var(--brand);border-color:var(--brand2)}
  .btn-presets[aria-expanded="true"]{color:var(--brand);border-color:var(--brand2);background:var(--brand-soft)}
  .btn-presets svg{width:16px;height:16px;flex:0 0 auto}
  .btn-presets .preset-chevron{display:inline-flex;transition:transform .18s}
  .btn-presets .preset-chevron svg{width:14px;height:14px}
  .btn-presets[aria-expanded="true"] .preset-chevron{transform:rotate(180deg)}
  .preset-count{
    min-width:21px;height:21px;padding:0 6px;border-radius:999px;
    display:inline-flex;align-items:center;justify-content:center;
    background:var(--brand-soft);color:var(--brand);
    font-size:11.5px;font-weight:700;
    font-family:"JetBrains Mono",ui-monospace,Menlo,monospace;
  }
  .preset-count[hidden]{display:none}
  .preset-menu{
    position:absolute;left:0;bottom:calc(100% + 10px);z-index:40;
    width:min(372px,calc(100vw - 36px));
    max-height:min(560px,calc(100dvh - 150px));
    display:flex;flex-direction:column;gap:12px;
    padding:14px;border-radius:16px;
    background:var(--card);border:1px solid var(--border2);
    box-shadow:0 24px 60px rgba(0,0,0,.42);
    transform-origin:bottom left;
    animation:preset-menu-in .18s cubic-bezier(.22,1,.36,1);
  }
  .preset-menu[hidden]{display:none}
  .preset-menu:focus{outline:none}
  @keyframes preset-menu-in{from{opacity:0;transform:translateY(8px) scale(.98)}to{opacity:1;transform:none}}
  .preset-menu-head{display:flex;align-items:center;gap:8px}
  .preset-menu-head h3{font-size:14.5px;margin:0;letter-spacing:-.01em}
  .preset-menu-close{
    margin-left:auto;width:34px;height:34px;border-radius:10px;flex:0 0 auto;
    display:flex;align-items:center;justify-content:center;color:var(--muted);
    border:1px solid var(--border);background:var(--card2);transition:.15s;
  }
  .preset-menu-close:hover{color:var(--red);border-color:var(--red)}
  .preset-menu-close svg{width:15px;height:15px}
  .preset-save-row{
    display:flex;gap:8px;flex:0 0 auto;
    border-top:1px solid var(--border);padding-top:12px;
  }
  .preset-save-row input{
    flex:1;min-width:0;min-height:40px;padding:6px 11px;border-radius:11px;
    border:1px solid var(--border);background:var(--card2);color:var(--text);font-size:13.5px;
  }
  .preset-save-row input:focus{outline:none;border-color:var(--brand2)}
  .preset-save-btn{
    flex:0 0 auto;min-height:40px;padding:0 14px;border-radius:11px;
    display:inline-flex;align-items:center;gap:7px;
    font-size:13px;font-weight:700;color:#fff;
    background:linear-gradient(145deg,#6366f1,#4f46e5);
    box-shadow:0 4px 12px rgba(79,70,229,.35);transition:.15s;
  }
  .preset-save-btn:hover{filter:brightness(1.1)}
  .preset-save-btn svg{width:15px;height:15px}
  .preset-list{
    display:flex;flex-direction:column;gap:8px;
    min-height:0;overflow-y:auto;overscroll-behavior:contain;
    margin:-2px;padding:2px;
  }
  .preset-list:empty{display:none}
  .preset-item{
    display:flex;align-items:center;gap:4px;padding:4px 4px 4px 6px;
    border:1px solid var(--border);border-radius:13px;background:var(--card2);
    transition:border-color .15s,background .15s;
  }
  .preset-item.is-active{border-color:var(--brand2);background:var(--brand-soft)}
  .preset-apply{
    flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:1px;
    padding:6px 8px;border-radius:9px;text-align:left;
  }
  .preset-apply:hover{background:var(--brand-soft)}
  .preset-name{
    max-width:100%;font-size:13.5px;font-weight:700;color:var(--text);
    white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  }
  .preset-meta{
    max-width:100%;font-size:11.5px;color:var(--faint);
    white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
    font-family:"JetBrains Mono",ui-monospace,Menlo,monospace;
  }
  .preset-icon-btn{
    flex:0 0 auto;width:36px;height:36px;border-radius:10px;
    display:flex;align-items:center;justify-content:center;color:var(--faint);transition:.15s;
  }
  .preset-icon-btn:hover{color:var(--brand);background:var(--brand-soft)}
  .preset-icon-btn.del:hover{color:var(--red);background:var(--red-soft)}
  .preset-icon-btn svg{width:16px;height:16px}
  .preset-confirm{
    flex:0 0 auto;min-height:36px;padding:0 12px;border-radius:10px;
    font-size:12.5px;font-weight:700;color:#fff;background:var(--red);transition:.15s;
  }
  .preset-confirm:hover{filter:brightness(1.1)}
  .preset-rename-input{
    flex:1;min-width:0;min-height:38px;padding:5px 10px;border-radius:10px;
    border:1px solid var(--brand2);background:var(--card);color:var(--text);font-size:13.5px;
  }
  .preset-rename-input:focus{outline:none}
  .preset-item.is-editing{flex-wrap:wrap;padding:8px;border-color:var(--brand2)}
  .preset-item.is-editing .preset-rename-input{flex:1 1 150px}
  .preset-update-btn{
    flex:1 1 100%;min-height:38px;padding:0 12px;border-radius:10px;
    border:1px solid var(--brand2);background:var(--brand-soft);color:var(--brand);
    font-size:13px;font-weight:700;transition:.15s;
    display:inline-flex;align-items:center;justify-content:center;gap:7px;
  }
  .preset-update-btn:hover{filter:brightness(1.08)}
  .preset-update-btn svg{width:15px;height:15px}
  .modal-foot{
    position:relative;z-index:30;
    flex:0 0 auto;display:flex;align-items:center;gap:10px;flex-wrap:wrap;
    padding:13px 18px calc(13px + max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px)));
    border-top:1px solid var(--border);background:var(--card);
  }
  .modal-foot .size-info{
    font-size:12.5px;color:var(--faint);margin-right:auto;
    font-family:"JetBrains Mono",ui-monospace,Menlo,monospace;
  }
  .btn-cancel{
    min-height:42px;padding:0 18px;border-radius:12px;font-size:14px;font-weight:600;
    border:1px solid var(--border);background:var(--card2);color:var(--muted);transition:.15s;
  }
  .btn-cancel:hover{color:var(--text);border-color:var(--border2)}
  .btn-export{
    min-height:42px;padding:0 22px;border-radius:12px;font-size:14px;font-weight:700;color:#fff;
    background:linear-gradient(145deg,#6366f1,#4f46e5);
    box-shadow:0 6px 16px rgba(79,70,229,.4);transition:.15s;
    display:inline-flex;align-items:center;gap:8px;
  }
  .btn-export:hover{filter:brightness(1.1)}
  .btn-export svg{width:17px;height:17px}

  /* seções colapsáveis da exportação */
  details.ctl-sec{padding:0}
  details.ctl-sec>summary{
    list-style:none;cursor:pointer;user-select:none;
    display:flex;align-items:center;gap:8px;
    padding:15px 0 13px;font-size:11.5px;color:var(--muted);
    text-transform:uppercase;letter-spacing:.07em;font-weight:700;
  }
  details.ctl-sec>summary::-webkit-details-marker{display:none}
  details.ctl-sec>summary::after{
    content:"";margin-left:auto;width:8px;height:8px;flex:0 0 auto;
    border-right:2px solid var(--faint);border-bottom:2px solid var(--faint);
    transform:rotate(45deg);transition:transform .18s;
  }
  details.ctl-sec[open]>summary::after{transform:rotate(225deg)}
  details.ctl-sec>summary:hover{color:var(--brand)}
  .ctl-sec-body{padding-bottom:6px}
  .ctl-subhead{
    font-size:11px;margin:14px 0 9px;color:var(--faint);
    text-transform:uppercase;letter-spacing:.06em;font-weight:700;
  }
  .ctl-subhead:first-child{margin-top:0}
  .journal-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px}
  .journal-btn{
    min-height:42px;padding:6px 10px;border-radius:11px;
    border:1px solid var(--border);background:var(--card2);
    font-size:13.5px;font-weight:700;color:var(--muted);transition:.15s;
    display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;
  }
  .journal-btn small{font-size:10.5px;font-weight:500;color:var(--faint)}
  .journal-btn:hover{color:var(--brand);border-color:var(--brand2)}
  .journal-btn[aria-pressed="true"]{
    color:#fff;border-color:transparent;
    background:linear-gradient(145deg,#6366f1,#4f46e5);
    box-shadow:0 4px 12px rgba(79,70,229,.35);
  }
  .journal-btn[aria-pressed="true"] small{color:rgba(255,255,255,.8)}
  .journal-hint{font-size:12px;line-height:1.45;color:var(--faint);margin:-4px 0 12px}
  .ctl-row input[type="number"]{
    flex:1;min-width:0;min-height:38px;padding:6px 10px;border-radius:10px;
    border:1px solid var(--border);background:var(--card2);color:var(--text);font-size:13.5px;
    font-family:"JetBrains Mono",ui-monospace,Menlo,monospace;
  }
  .ctl-row input[type="number"]:focus{outline:none;border-color:var(--brand2)}
  .ctl-row .unit{flex:0 0 auto;font-size:12px;color:var(--faint)}
  .num-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 10px;margin-bottom:11px}
  .num-grid label{display:flex;flex-direction:column;gap:4px;font-size:11.5px;color:var(--muted);font-weight:600}
  .num-grid input{
    width:100%;min-width:0;min-height:38px;padding:6px 9px;border-radius:10px;
    border:1px solid var(--border);background:var(--card2);color:var(--text);font-size:13px;
    font-family:"JetBrains Mono",ui-monospace,Menlo,monospace;
  }
  .num-grid input:focus{outline:none;border-color:var(--brand2)}
  .ann-add{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
  .ann-item{
    border:1px solid var(--border);border-radius:14px;background:var(--card2);
    padding:10px 12px 2px;margin-bottom:10px;
  }
  .ann-head{display:flex;align-items:center;gap:8px;margin-bottom:9px}
  .ann-head .ann-kind{font-size:12.5px;font-weight:700;color:var(--text)}
  .ann-del{
    margin-left:auto;width:34px;height:34px;border-radius:9px;flex:0 0 auto;
    display:flex;align-items:center;justify-content:center;color:var(--faint);transition:.15s;
  }
  .ann-del:hover{color:var(--red);background:var(--red-soft)}
  .ann-del svg{width:16px;height:16px}
  .ann-item .ctl-row>label{flex-basis:86px}
  .curve-card .ctl-row input[type="text"]{font-size:13px}
  .is-off{opacity:.38;pointer-events:none}
  .size-info{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  @media (max-width:680px){
    .rail,.rail[data-collapsed="true"]{width:58px}
    .rail-btn{padding-right:6.5px}
    .rail .sidebar-label{opacity:0;max-width:0;margin-left:0}
    .rail-toggle-row,.rail .version{display:none}
  }
  @media (max-width:760px){
    .workspace{flex-direction:column}
    .plot-wrap{flex:1;order:1}
    .panel{
      order:3;flex:0 0 auto;width:auto;border-right:none;
      border-top:1px solid var(--border);
      max-height:46%;transition:max-height .35s cubic-bezier(.22,1,.36,1);
      padding-bottom:max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px));
    }
    .panel.is-collapsed{max-height:46px!important;overflow:hidden}
    /* no celular a pegada vira a borda superior da gaveta: arrastar muda a altura */
    .panel-resizer{
      order:2;flex:0 0 16px;margin:-8px 0;cursor:ns-resize;
    }
    .panel-resizer::after{
      top:50%;bottom:auto;left:50%;width:44px;height:4px;
      transform:translate(-50%,-50%);background:var(--border2);
    }
    .panel-resizer:hover::after,.panel-resizer:focus-visible::after,
    .panel-resizer.is-dragging::after{background:var(--brand2)}
    .drawer-handle{
      display:flex;align-items:center;gap:8px;width:100%;min-height:46px;
      padding:0 16px;font-size:13.5px;font-weight:700;color:var(--muted);
      position:sticky;top:0;background:var(--card);z-index:2;
    }
    .drawer-handle svg{width:16px;height:16px;margin-left:auto;transition:transform .3s}
    .panel.is-collapsed .drawer-handle svg{transform:rotate(180deg)}
    .panel-head{display:none}
    .graph-title{width:130px;font-size:15px}
    .topbar{gap:6px;padding:8px 10px}
    .segmented button{padding:4px 12px}
    .export-btn{padding:0 10px}
    .modal-backdrop{padding:0}
    .modal{width:100%;height:100dvh;border-radius:0;border:none}
    .modal-body{flex-direction:column}
    .preview-col{
      flex:0 0 auto;border-right:none;border-bottom:1px solid var(--border);
      padding:12px 14px 10px;
    }
    .preview-frame{flex:none;height:34dvh}
    .controls-col{flex:1;width:auto;padding:2px 16px 16px}
    .modal-foot{gap:8px;padding-left:12px;padding-right:12px}
    .modal-foot .size-info{display:none}
    .btn-presets{padding:0 10px;margin-right:auto;font-size:13px;gap:5px}
    .btn-cancel{padding:0 10px;font-size:13px}
    .btn-export{padding:0 12px;font-size:13px;gap:6px}
    .preset-menu{width:min(372px,calc(100vw - 24px));max-height:min(560px,calc(100dvh - 130px))}
    .preset-save-btn{padding:0 11px}
  }
  @media (min-width:761px){
    /* altura definida arrastando no celular não vale no layout lateral */
    .panel{height:auto!important;max-height:none!important}
  }
  @media (prefers-reduced-motion:reduce){
    *{animation-duration:.01ms!important;transition-duration:.01ms!important}
  }
</style>
</head>
<body>
<div class="shell">
  <aside class="rail" id="rail" data-collapsed="false"></aside>

  <main>
    <div class="topbar">
      <input class="graph-title" id="graphTitle" value="Meu gráfico" aria-label="Nome do gráfico" maxlength="60" />
      <div class="spacer"></div>
      <div class="segmented" role="group" aria-label="Dimensão">
        <button id="mode2d" aria-pressed="true" title="Gráfico 2D">2D</button>
        <button id="mode3d" aria-pressed="false" title="Superfície 3D">3D</button>
      </div>
      <button class="icon-btn" id="gridBtn" aria-pressed="true" title="Grade" aria-label="Mostrar ou ocultar a grade"></button>
      <button class="icon-btn" id="notableBtn" aria-pressed="true" title="Pontos notáveis (raízes e extremos)" aria-label="Mostrar ou ocultar pontos notáveis"></button>
      <button class="export-btn" id="exportBtn" title="Exportar gráfico (ajustar e pré-visualizar)" aria-label="Abrir janela de exportação"></button>
      <button class="icon-btn" id="fsBtn" title="Tela cheia" aria-label="Tela cheia"></button>
    </div>

    <div class="workspace" id="workspace">
      <section class="panel" id="panel" aria-label="Equações">
        <button class="drawer-handle" id="drawerHandle" aria-expanded="true">
          <span>Equações</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9.5l6 6 6-6"/></svg>
        </button>
        <div class="panel-head">
          <h2>Equações</h2>
          <span class="form mono" id="panelForm">y = f(x)</span>
        </div>
        <div id="eqList"></div>
        <div class="add-row">
          <button class="plus" id="addBtn" title="Adicionar equação" aria-label="Adicionar equação"></button>
          <input id="addInput" class="mono" autocomplete="off" spellcheck="false"
                 aria-label="Nova equação" />
        </div>
        <div id="paramSec"></div>
        <div id="meshSec"></div>
      </section>

      <div class="panel-resizer" id="panelResizer" role="separator" aria-orientation="vertical"
           aria-label="Redimensionar painel de equações" tabindex="0"></div>

      <div class="plot-wrap" id="plotWrap">
        <canvas id="plot" aria-label="Área de plotagem"></canvas>
        <div class="coords" id="coords"></div>
        <div class="zoom-ctl">
          <button id="zoomIn" title="Aproximar" aria-label="Aproximar">+</button>
          <button id="zoomOut" title="Afastar" aria-label="Afastar">−</button>
          <button id="recenter" title="Recentralizar" aria-label="Recentralizar"></button>
        </div>
      </div>
    </div>
  </main>
</div>

<div class="modal-backdrop" id="exportModal" hidden>
  <div class="modal" role="dialog" aria-modal="true" aria-labelledby="exportModalTitle">
    <div class="modal-head">
      <h2 id="exportModalTitle">Exportar gráfico</h2>
      <button class="modal-close" id="exportClose" title="Fechar" aria-label="Fechar janela de exportação"></button>
    </div>
    <div class="modal-body">
      <div class="preview-col">
        <div class="preview-frame" id="previewFrame">
          <div class="preview-checker" id="previewChecker">
            <canvas id="previewCanvas" aria-label="Preview da exportação. Arraste para posicionar, role para zoom."></canvas>
          </div>
        </div>
        <div class="preview-bar">
          <button class="small-btn" id="expUseView" title="Voltar ao enquadramento da tela principal">Vista atual</button>
          <button class="small-btn" id="expRecenter" title="Recentralizar o gráfico"></button>
        </div>
      </div>
      <div class="controls-col" id="exportControls">
        <details class="ctl-sec" open>
          <summary>Estilo</summary>
          <div class="ctl-sec-body">
            <div class="journal-grid" role="group" aria-label="Estilo de periódico">
              <button class="journal-btn" data-journal="ieee" aria-pressed="false">IEEE<small>coluna · 600 dpi</small></button>
              <button class="journal-btn" data-journal="nature" aria-pressed="false">Nature<small>coluna · 300 dpi</small></button>
              <button class="journal-btn" data-journal="abnt" aria-pressed="false">ABNT<small>largura do texto</small></button>
              <button class="journal-btn" data-journal="artigo" aria-pressed="false">Artigo<small>sem título e grade</small></button>
            </div>
            <p class="journal-hint">Cada estilo guarda os próprios ajustes: trocar de estilo não apaga o anterior. Clique no estilo ativo para voltar ao personalizado.</p>
            <div class="ctl-row"><label for="expTitle">Título</label>
              <input type="text" id="expTitle" aria-label="Título do gráfico" maxlength="80" placeholder="Sem título" /></div>
            <div class="ctl-row"><label for="expPalette">Paleta</label>
              <select id="expPalette" aria-label="Paleta de cores">
                <option value="current">Atual</option>
                <option value="okabe">Daltonismo (Okabe-Ito)</option>
                <option value="bw">Preto e branco</option>
              </select></div>
            <div class="ctl-subhead">Fonte</div>
            <div class="ctl-row"><label for="expFontFamily">Família</label>
              <select id="expFontFamily" aria-label="Família da fonte">
                <option value="sans">Sans (Inter)</option>
                <option value="serif">Serifada (Times)</option>
                <option value="mono">Monoespaçada</option>
              </select></div>
            <div class="ctl-row"><label for="expFontTitle">Título</label>
              <input type="range" id="expFontTitle" aria-label="Fonte do título em pontos" min="7" max="24" step="0.5" />
              <span class="val" id="expFontTitleVal"></span></div>
            <div class="ctl-row"><label for="expFontAxis">Eixos</label>
              <input type="range" id="expFontAxis" aria-label="Fonte dos nomes dos eixos em pontos" min="6" max="20" step="0.5" />
              <span class="val" id="expFontAxisVal"></span></div>
            <div class="ctl-row"><label for="expFontTick">Números</label>
              <input type="range" id="expFontTick" aria-label="Fonte dos números dos eixos em pontos" min="6" max="20" step="0.5" />
              <span class="val" id="expFontTickVal"></span></div>
            <div class="ctl-row"><label for="expFontLegend">Legenda</label>
              <input type="range" id="expFontLegend" aria-label="Fonte da legenda em pontos" min="6" max="20" step="0.5" />
              <span class="val" id="expFontLegendVal"></span></div>
            <div class="ctl-subhead">Legenda</div>
            <div class="ctl-toggles">
              <button class="chip-toggle" id="expLegendToggle" aria-pressed="true">Legenda</button>
              <button class="chip-toggle" id="expLegendBorderToggle" aria-pressed="true">Borda</button>
            </div>
            <div class="ctl-row" id="expLegendPosRow"><label for="expLegendPos">Posição</label>
              <select id="expLegendPos" aria-label="Posição da legenda">
                <option value="tr">Canto sup. direito</option>
                <option value="tl">Canto sup. esquerdo</option>
                <option value="br">Canto inf. direito</option>
                <option value="bl">Canto inf. esquerdo</option>
                <option value="outside">Fora (abaixo)</option>
              </select></div>
            <div class="ctl-row" id="expLegendBorderRow"><label for="expLegendBorderW">Espessura</label>
              <input type="range" id="expLegendBorderW" aria-label="Espessura da borda da legenda" min="0.4" max="3" step="0.2" />
              <span class="val" id="expLegendBorderWVal"></span></div>
            <div class="ctl-subhead">Fundo</div>
            <div class="ctl-row"><label>Fundo</label>
              <span class="seg-ctl" id="expBgSeg" role="group" aria-label="Cor de fundo">
                <button data-bg="white" aria-pressed="true">Branco</button>
                <button data-bg="dark" aria-pressed="false">Escuro</button>
                <button data-bg="transparent" aria-pressed="false">Transparente</button>
              </span></div>
            <div class="ctl-toggles only2d">
              <button class="chip-toggle" id="expNotableToggle" aria-pressed="true">Pontos notáveis</button>
            </div>
          </div>
        </details>

        <details class="ctl-sec" id="expAxesSec">
          <summary>Eixos</summary>
          <div class="ctl-sec-body">
            <div id="expQuadrantSec" class="only2d">
              <div class="ctl-subhead">Quadrante</div>
              <div class="quad-wrap">
                <div class="quad-diagram" role="group" aria-label="Quadrante para exportar">
                  <button class="quad-cell" data-quad="2" aria-pressed="false"
                    title="2º quadrante (x &lt; 0, y &gt; 0)"
                    aria-label="Exportar só o 2º quadrante, x negativo e y positivo"><span>2º<small>x&lt;0, y&gt;0</small></span></button>
                  <button class="quad-cell" data-quad="1" aria-pressed="false"
                    title="1º quadrante (x &gt; 0, y &gt; 0)"
                    aria-label="Exportar só o 1º quadrante, x positivo e y positivo"><span>1º<small>x&gt;0, y&gt;0</small></span></button>
                  <button class="quad-cell" data-quad="3" aria-pressed="false"
                    title="3º quadrante (x &lt; 0, y &lt; 0)"
                    aria-label="Exportar só o 3º quadrante, x negativo e y negativo"><span>3º<small>x&lt;0, y&lt;0</small></span></button>
                  <button class="quad-cell" data-quad="4" aria-pressed="false"
                    title="4º quadrante (x &gt; 0, y &lt; 0)"
                    aria-label="Exportar só o 4º quadrante, x positivo e y negativo"><span>4º<small>x&gt;0, y&lt;0</small></span></button>
                  <span class="quad-axis-label quad-axis-y" aria-hidden="true">y</span>
                  <span class="quad-axis-label quad-axis-x" aria-hidden="true">x</span>
                </div>
                <div class="quad-side">
                  <button class="quad-all" id="expQuadAll" aria-pressed="true">Todos os quadrantes</button>
                </div>
              </div>
            </div>
            <div class="ctl-subhead">Nomes e unidades</div>
            <div class="ctl-row"><label for="expAxisX">Eixo X</label>
              <input type="text" id="expAxisX" aria-label="Nome do eixo X" maxlength="30" /></div>
            <div class="ctl-row"><label for="expUnitX">Unidade X</label>
              <input type="text" id="expUnitX" aria-label="Unidade do eixo X" maxlength="16" placeholder="ex.: s" /></div>
            <div class="ctl-row"><label for="expAxisY">Eixo Y</label>
              <input type="text" id="expAxisY" aria-label="Nome do eixo Y" maxlength="30" /></div>
            <div class="ctl-row"><label for="expUnitY">Unidade Y</label>
              <input type="text" id="expUnitY" aria-label="Unidade do eixo Y" maxlength="16" placeholder="ex.: V" /></div>
            <div class="ctl-row" id="expAxisZRow"><label for="expAxisZ">Eixo Z</label>
              <input type="text" id="expAxisZ" aria-label="Nome do eixo Z" maxlength="30" /></div>
            <div class="ctl-row" id="expUnitZRow"><label for="expUnitZ">Unidade Z</label>
              <input type="text" id="expUnitZ" aria-label="Unidade do eixo Z" maxlength="16" /></div>
            <div class="ctl-toggles">
              <button class="chip-toggle" id="expAxisItalicToggle" aria-pressed="true">Variável em itálico</button>
              <button class="chip-toggle" id="expAxesToggle" aria-pressed="true">Eixos</button>
            </div>
            <div class="only2d">
              <div class="ctl-subhead">Estilo dos eixos</div>
              <div class="ctl-row"><label for="expAxisStyle">Caixa</label>
                <select id="expAxisStyle" aria-label="Estilo dos eixos">
                  <option value="cross">Pela origem</option>
                  <option value="article">Inferior + esquerdo</option>
                  <option value="box">Caixa fechada</option>
                </select></div>
              <div class="ctl-row"><label for="expTickDir">Ticks</label>
                <select id="expTickDir" aria-label="Direção dos ticks">
                  <option value="out">Para fora</option>
                  <option value="in">Para dentro</option>
                  <option value="both">Ambos</option>
                  <option value="none">Sem ticks</option>
                </select></div>
              <div class="ctl-row"><label for="expTickLen">Comprimento</label>
                <input type="range" id="expTickLen" aria-label="Comprimento dos ticks" min="2" max="14" step="0.5" />
                <span class="val" id="expTickLenVal"></span></div>
            </div>
            <div class="ctl-subhead">Grade</div>
            <div class="ctl-row"><label for="expGridMode">Grade</label>
              <select id="expGridMode" aria-label="Modo da grade">
                <option value="both">Completa</option>
                <option value="horizontal">Só horizontal</option>
                <option value="vertical">Só vertical</option>
                <option value="off">Desligada</option>
              </select></div>
            <div class="ctl-row only2d" id="expGridStyleRow"><label for="expGridStyle">Traço</label>
              <select id="expGridStyle" aria-label="Traço da grade">
                <option value="solid">Sólida</option>
                <option value="dashed">Tracejada</option>
                <option value="dotted">Pontilhada</option>
              </select></div>
            <div class="ctl-row" id="expGridRow"><label for="expGridAlpha">Intensidade</label>
              <input type="range" id="expGridAlpha" aria-label="Intensidade da grade" min="0" max="100" step="1" />
              <span class="val" id="expGridAlphaVal"></span></div>
            <div class="only2d">
              <div class="ctl-subhead">Escala</div>
              <div class="ctl-toggles">
                <button class="chip-toggle" id="expLogXToggle" aria-pressed="false">Log em x</button>
                <button class="chip-toggle" id="expLogYToggle" aria-pressed="false">Log em y</button>
              </div>
              <div class="ctl-subhead">Intervalos</div>
              <div class="num-grid">
                <label>x mínimo<input type="text" inputmode="decimal" id="expXmin" aria-label="x mínimo" placeholder="auto" /></label>
                <label>x máximo<input type="text" inputmode="decimal" id="expXmax" aria-label="x máximo" placeholder="auto" /></label>
                <label>y mínimo<input type="text" inputmode="decimal" id="expYmin" aria-label="y mínimo" placeholder="auto" /></label>
                <label>y máximo<input type="text" inputmode="decimal" id="expYmax" aria-label="y máximo" placeholder="auto" /></label>
                <label>Passo x<input type="text" inputmode="decimal" id="expStepX" aria-label="Passo dos ticks de x" placeholder="auto" /></label>
                <label>Passo y<input type="text" inputmode="decimal" id="expStepY" aria-label="Passo dos ticks de y" placeholder="auto" /></label>
              </div>
              <div class="ctl-subhead">Números</div>
              <div class="ctl-row"><label for="expNumFormat">Notação</label>
                <select id="expNumFormat" aria-label="Notação dos números dos eixos">
                  <option value="auto">Automática</option>
                  <option value="plain">Decimal</option>
                  <option value="scientific">Científica</option>
                </select></div>
              <div class="ctl-row"><label>Decimal</label>
                <span class="seg-ctl" id="expDecimalSeg" role="group" aria-label="Separador decimal">
                  <button data-sep="," aria-pressed="true">Vírgula</button>
                  <button data-sep="." aria-pressed="false">Ponto</button>
                </span></div>
              <div class="ctl-row"><label for="expDecimals">Casas</label>
                <select id="expDecimals" aria-label="Casas decimais">
                  <option value="auto">Automáticas</option>
                  <option value="0">0</option>
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="3">3</option>
                  <option value="4">4</option>
                </select></div>
            </div>
          </div>
        </details>

        <details class="ctl-sec" open>
          <summary id="curvesSecTitle">Curvas</summary>
          <div class="ctl-sec-body">
            <div id="curveControls"></div>
            <div id="fillBetweenBox" class="only2d"></div>
          </div>
        </details>

        <details class="ctl-sec only2d" id="expAnnSec">
          <summary>Anotações</summary>
          <div class="ctl-sec-body">
            <div class="ann-add">
              <button class="small-btn" id="annAddText">+ Texto</button>
              <button class="small-btn" id="annAddArrow">+ Seta</button>
              <button class="small-btn" id="annAddV">+ Linha vertical</button>
              <button class="small-btn" id="annAddH">+ Linha horizontal</button>
            </div>
            <div id="annList"></div>
          </div>
        </details>

        <details class="ctl-sec">
          <summary>Tamanho e formato</summary>
          <div class="ctl-sec-body">
            <div class="ctl-row"><label>Formato</label>
              <span class="seg-ctl" id="expFormatSeg" role="group" aria-label="Formato do arquivo">
                <button data-format="png" aria-pressed="true">PNG</button>
                <button data-format="svg" aria-pressed="false">SVG</button>
                <button data-format="pdf" aria-pressed="false">PDF</button>
              </span></div>
            <div class="ctl-row only2d"><label for="expSubfig">Subfiguras</label>
              <select id="expSubfig" aria-label="Subfiguras">
                <option value="1">Uma figura</option>
                <option value="2">2 painéis (a) (b)</option>
                <option value="4">4 painéis (a)–(d)</option>
              </select></div>
            <div class="ctl-subhead">Pixels</div>
            <div class="ctl-row"><label for="expPreset">Resolução</label>
              <select id="expPreset" aria-label="Tamanho da exportação">
                <option value="1200x900">1200 × 900</option>
                <option value="1600x1200">1600 × 1200</option>
                <option value="1200x1200">1200 × 1200 (quadrado)</option>
                <option value="1920x1080">1920 × 1080 (largo)</option>
                <option value="2400x1800">2400 × 1800 (alta resolução)</option>
              </select></div>
            <div class="ctl-subhead">Tamanho físico</div>
            <div class="ctl-toggles">
              <button class="chip-toggle" id="expColSingle">Coluna simples · 8,5 cm</button>
              <button class="chip-toggle" id="expColDouble">Coluna dupla · 17 cm</button>
            </div>
            <div class="num-grid">
              <label>Largura (cm)<input type="text" inputmode="decimal" id="expWidthCm" aria-label="Largura em centímetros" /></label>
              <label>Altura (cm)<input type="text" inputmode="decimal" id="expHeightCm" aria-label="Altura em centímetros" /></label>
            </div>
            <div class="ctl-row"><label>DPI</label>
              <span class="seg-ctl" id="expDpiSeg" role="group" aria-label="DPI">
                <button data-dpi="150" aria-pressed="true">150</button>
                <button data-dpi="300" aria-pressed="false">300</button>
                <button data-dpi="600" aria-pressed="false">600</button>
              </span></div>
            <div class="ctl-subhead">Margens</div>
            <div class="ctl-row"><label for="expMarginTop">Superior</label>
              <input type="range" id="expMarginTop" aria-label="Margem superior" min="0" max="160" step="2" />
              <span class="val" id="expMarginTopVal"></span></div>
            <div class="ctl-row"><label for="expMarginBottom">Inferior</label>
              <input type="range" id="expMarginBottom" aria-label="Margem inferior" min="0" max="160" step="2" />
              <span class="val" id="expMarginBottomVal"></span></div>
            <div class="ctl-row"><label for="expMarginLeft">Esquerda</label>
              <input type="range" id="expMarginLeft" aria-label="Margem esquerda" min="0" max="160" step="2" />
              <span class="val" id="expMarginLeftVal"></span></div>
            <div class="ctl-row"><label for="expMarginRight">Direita</label>
              <input type="range" id="expMarginRight" aria-label="Margem direita" min="0" max="160" step="2" />
              <span class="val" id="expMarginRightVal"></span></div>
          </div>
        </details>
      </div>
    </div>
    <div class="modal-foot">
      <div class="preset-menu-wrap" id="expPresetWrap">
        <button class="btn-presets" id="expPresetsBtn" aria-haspopup="dialog"
          aria-expanded="false" aria-controls="expPresetMenu"
          title="Presets de exportação"></button>
        <div class="preset-menu" id="expPresetMenu" role="dialog" aria-label="Presets"
             tabindex="-1" hidden>
          <div class="preset-menu-head">
            <h3>Presets</h3>
            <button class="preset-menu-close" id="expPresetMenuClose"
              title="Fechar" aria-label="Fechar menu de presets"></button>
          </div>
          <div class="preset-list" id="expPresetList"></div>
          <div class="preset-save-row">
            <input type="text" id="expPresetName" aria-label="Nome do preset" maxlength="60" autocomplete="off" />
            <button class="preset-save-btn" id="expSavePreset" title="Salvar a configuração atual como preset"></button>
          </div>
        </div>
      </div>
      <span class="size-info" id="expSizeInfo"></span>
      <button class="btn-cancel" id="exportCancel">Cancelar</button>
      <button class="btn-export" id="exportConfirm"></button>
    </div>
  </div>
</div>

<div class="toasts" id="toasts" aria-live="polite"></div>

<script>
"use strict";
/* =====================================================================
   Protótipo do módulo Gráficos do PaperDash (inspiração: GeoGebra).
   Ícones da sidebar copiados do PaperDash real (js/app.js, array
   MODULES); "graficos" é novo, no mesmo estilo. Plotagem em canvas 2D
   próprio, sem bibliotecas. Presets de exportação em localStorage.
   ===================================================================== */

function esc(s){
  return String(s).replace(/[&<>"']/g,function(c){
    return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];
  });
}

/* ---------- ícones ---------- */
var ICONS = {
  overview:'<path stroke="none" d="M5 10.5L12 4.5l7 6V19a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 015 19v-8.5z" fill="currentColor" fill-opacity="0.18"/><path stroke="none" d="M12 4.5l7 6V19a1.5 1.5 0 01-1.5 1.5H12V4.5z" fill="currentColor" fill-opacity="0.14"/><path stroke-linecap="round" stroke-linejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v9a1 1 0 001 1h3m10-10l2 2m-2-2v9a1 1 0 01-1 1h-3"/><path d="M9.5 20v-4.5a1.5 1.5 0 011.5-1.5h2a1.5 1.5 0 011.5 1.5V20" fill="currentColor" fill-opacity="0.28" stroke-linecap="round" stroke-linejoin="round"/>',
  sections:'<rect stroke="none" x="6" y="4.5" width="13" height="16" rx="2" fill="currentColor" fill-opacity="0.14"/><path stroke-linecap="round" stroke-linejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2"/><rect stroke="none" x="9" y="3" width="6" height="3.5" rx="1.2" fill="currentColor" fill-opacity="0.32"/><path stroke-linecap="round" stroke-linejoin="round" d="M8.5 14l2.2 2.2 4.8-4.8"/>',
  glossary:'<path stroke="none" d="M3 6.5C5.2 5.2 9 5 12 6.5v12.5c-3-1.4-6.8-1.2-9 0V6.5z" fill="currentColor" fill-opacity="0.18"/><path stroke="none" d="M21 6.5C18.8 5.2 15 5 12 6.5v12.5c3-1.4 6.8-1.2 9 0V6.5z" fill="currentColor" fill-opacity="0.32"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 6.3v12.7m0-12.7C10.8 5.5 9.2 5 7.5 5S4.2 5.5 3 6.3v12.7c1.2-.8 2.8-1.2 4.5-1.2s3.3.4 4.5 1.2m0-12.7c1.2-.8 2.8-1.2 4.5-1.2s3.3.5 4.5 1.3v12.7c-1.2-.8-2.8-1.3-4.5-1.3s-3.3.5-4.5 1.3"/>',
  vault:'<rect stroke="none" x="5" y="3" width="14" height="18" rx="2.5" fill="currentColor" fill-opacity="0.16"/><rect stroke="none" x="8" y="6" width="8" height="3.5" rx="1" fill="currentColor" fill-opacity="0.34"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2zM9 13h.01M12 13h.01M15 13h.01M9 16.5h.01M12 16.5h.01M15 16.5h.01"/>',
  results:'<rect stroke="none" x="3.5" y="13" width="4" height="7" rx="1" fill="currentColor" fill-opacity="0.22"/><rect stroke="none" x="10" y="9" width="4" height="11" rx="1" fill="currentColor" fill-opacity="0.32"/><rect stroke="none" x="16.5" y="5" width="4" height="15" rx="1" fill="currentColor" fill-opacity="0.45"/><path stroke-linecap="round" stroke-linejoin="round" d="M3.5 20V14a1 1 0 011-1h2a1 1 0 011 1v6m2.5 0V10a1 1 0 011-1h2a1 1 0 011 1v10m2.5 0V6a1 1 0 011-1h2a1 1 0 011 1v14"/>',
  study:'<circle stroke="none" cx="12" cy="11" r="4.5" fill="currentColor" fill-opacity="0.24"/><path stroke-linecap="round" stroke-linejoin="round" d="M9.7 17h4.6M12 3v1m6.4 1.6l-.7.7M21 12h-1M4 12H3m3.3-5.7l-.7-.7m2.8 9.9a5 5 0 117.1 0l-.5.5a3.4 3.4 0 00-1 2.4V19a2 2 0 11-4 0v-.5c0-.9-.4-1.8-1-2.4l-.5-.5z"/>',
  board:'<rect stroke="none" x="4" y="4" width="7" height="7" rx="1.5" fill="currentColor" fill-opacity="0.26"/><rect stroke="none" x="14" y="13" width="6" height="7" rx="1.5" fill="currentColor" fill-opacity="0.4"/><path stroke-linecap="round" stroke-linejoin="round" d="M4 5a1 1 0 011-1h5a1 1 0 011 1v5a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM14 13a1 1 0 011-1h4a1 1 0 011 1v6a1 1 0 01-1 1h-4a1 1 0 01-1-1v-6zM11 7h4a2 2 0 012 2v3"/>',
  kanban:'<rect stroke="none" x="3.5" y="4" width="4.5" height="14" rx="1.2" fill="currentColor" fill-opacity="0.24"/><rect stroke="none" x="9.75" y="4" width="4.5" height="9.5" rx="1.2" fill="currentColor" fill-opacity="0.34"/><rect stroke="none" x="16" y="4" width="4.5" height="12" rx="1.2" fill="currentColor" fill-opacity="0.44"/><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 4h2.5a1 1 0 011 1v12a1 1 0 01-1 1H4.5a1 1 0 01-1-1V5a1 1 0 011-1zm6.25 0h2.5a1 1 0 011 1v7.5a1 1 0 01-1 1h-2.5a1 1 0 01-1-1V5a1 1 0 011-1zm6.25 0h2.5a1 1 0 011 1v10a1 1 0 01-1 1H17a1 1 0 01-1-1V5a1 1 0 011-1z"/>',
  pdf:'<path stroke="none" d="M5 4.5A1.5 1.5 0 016.5 3H13l5 5v11.5a1.5 1.5 0 01-1.5 1.5h-10A1.5 1.5 0 015 19.5v-15z" fill="currentColor" fill-opacity="0.18"/><path stroke="none" d="M13 3v4a1 1 0 001 1h4l-5-5z" fill="currentColor" fill-opacity="0.38"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 21h10a2 2 0 002-2V9.4a1 1 0 00-.3-.7l-5.4-5.4a1 1 0 00-.7-.3H7a2 2 0 00-2 2v14a2 2 0 002 2zM9 13h6M9 17h4"/>',
  cpp:'<rect stroke="none" x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M8.5 9.5L5.5 12l3 2.5M15.5 9.5l3 2.5-3 2.5M13 8.5l-2 7"/><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/>',
  markdown:'<rect stroke="none" x="3.5" y="5" width="17" height="14" rx="2.5" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M6.5 15V9l3 3.5L12.5 9v6M17.5 9v6m0 0l-2-2m2 2l2-2"/><rect x="3.5" y="5" width="17" height="14" rx="2.5"/>',
  latex:'<rect stroke="none" x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M6.5 9.5h4M8.5 9.5v5.5M12.5 11.5l3 3.5m0-3.5l-3 3.5"/><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/>',
  spice:'<rect stroke="none" x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M6 13.5h2l1.5-4 3 7 1.5-3h4"/><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/>',
  model3d:'<path stroke="none" d="M12 12l8-4.5v9L12 21V12z" fill="currentColor" fill-opacity="0.3"/><path stroke="none" d="M12 3l8 4.5-8 4.5-8-4.5L12 3z" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zm0 9l8-4.5M12 12L4 7.5M12 12v9"/>',
  /* novo: eixos com curva, no mesmo estilo dos studios */
  graficos:'<rect stroke="none" x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 7v9.5h10.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 14.5c1.8 0 1.8-5 3.6-5s1.8 5 3.6 5 1.8-3.4 3.3-3.4"/><circle stroke="none" cx="14.2" cy="14.5" r="1.35" fill="currentColor" fill-opacity="0.45"/><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/>',
  grid:'<path d="M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16"/>',
  notable:'<path d="M4 19.5h16M4 19.5V4.5"/><path d="M4.5 15c2.6 0 2.6-7 5.2-7s2.6 7 5.2 7 2.4-4.6 4.6-4.6"/><circle cx="9.7" cy="8" r="1.7" fill="currentColor" stroke="none"/><circle cx="14.9" cy="15" r="1.7" fill="currentColor" stroke="none"/>',
  download:'<path d="M12 4v11M6.5 10.5L12 16l5.5-5.5M4 20h16"/>',
  expand:'<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>',
  compress:'<path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5"/>',
  eye:'<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff:'<path d="M4 4l16 16M9.9 6.2A9.6 9.6 0 0 1 12 6c6 0 9.5 6 9.5 6a17.6 17.6 0 0 1-3.3 3.9M6.1 7.6A16.9 16.9 0 0 0 2.5 12S6 18 12 18c1.5 0 2.9-.4 4.1-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  trash:'<path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M10 11v6M14 11v6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  play:'<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
  pause:'<path d="M7.5 5h3.4v14H7.5zM13.1 5h3.4v14h-3.4z" fill="currentColor" stroke="none"/>',
  crosshair:'<circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/>',
  close:'<path d="M6 6l12 12M18 6L6 18"/>',
  bookmark:'<path d="M6.5 4.5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1V20l-5.5-3.8L6.5 20z"/>',
  pencil:'<path d="M15.5 5.5l3 3L8 19l-3.8.8L5 16zM13.8 7.2l3 3"/>',
  check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  chevronUp:'<path d="M6 14.5l6-6 6 6"/>'
};
function icon(name){
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(ICONS[name]||"")+'</svg>';
}

/* ---------- sidebar ---------- */
var RAIL = [
  ["overview","Visão Geral"],["sections","Trilha de Seções"],["glossary","Glossário"],
  ["vault","Cofre Técnico"],["results","Críticas"],["study","Estudo Ativo"],
  ["board","Lousa"],["kanban","Quadro"],["pdf","Leitor de PDF"],
  ["cpp","C/C++ Studio"],["markdown","Markdown"],["latex","LaTeX"],
  ["spice","SPICE Studio"],["model3d","Modelagem 3D"],["graficos","Gráficos"]
];
var railCollapsed = window.innerWidth < 1024;
function renderRail(){
  var rail = document.getElementById("rail");
  rail.setAttribute("data-collapsed", railCollapsed ? "true" : "false");
  var html = '<div class="rail-sticky">'+
    '<div class="rail-toggle-row">'+
      '<button class="rail-toggle" id="railToggle" '+
        'title="'+(railCollapsed?"Expandir menu lateral":"Recolher menu lateral")+'" '+
        'aria-label="'+(railCollapsed?"Expandir menu lateral":"Recolher menu lateral")+'" '+
        'aria-expanded="'+(railCollapsed?"false":"true")+'">'+
        '<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">'+
        '<path stroke-linecap="round" stroke-linejoin="round" d="M11 19l-7-7 7-7M18 19l-7-7 7-7"/></svg>'+
      '</button></div>'+
    '<nav class="rail-nav" aria-label="Módulos do PaperDash">';
  RAIL.forEach(function(r){
    var active = r[0]==="graficos";
    html += '<button class="rail-btn'+(active?" active":"")+'" data-rail="'+r[0]+'" '+
            'title="'+esc(r[1])+'" aria-label="'+esc(r[1])+'"'+(active?' aria-current="page"':"")+'>'+
            '<span class="nav-icon-3d" data-active="'+(active?"true":"false")+'">'+icon(r[0])+'</span>'+
            '<span class="sidebar-label">'+esc(r[1])+'</span></button>';
  });
  html += '</nav><div class="version sidebar-label">versão: 1.10</div></div>';
  rail.innerHTML = html;
  document.getElementById("railToggle").onclick = function(){
    railCollapsed = !railCollapsed;
    renderRail();
    requestDraw();
  };
  Array.prototype.forEach.call(document.querySelectorAll("[data-rail]"),function(btn){
    btn.onclick = function(){
      var id = btn.getAttribute("data-rail");
      if (id==="graficos") return;
      var label = RAIL.filter(function(r){return r[0]===id;})[0][1];
      toast("No PaperDash, isto abriria o módulo "+label+".");
    };
  });
}
var toastTimer = null;
function toast(msg){
  var box = document.getElementById("toasts");
  box.innerHTML = '<div class="toast">'+esc(msg)+'</div>';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function(){ box.innerHTML=""; }, 3200);
}

/* =====================================================================
   Parser de expressões matemáticas
   Aceita: + - * / ^ ( ) , multiplicação implícita (2x, 2(x+1), xy),
   funções sin cos tan asin acos atan sinh cosh tanh exp ln log sqrt
   abs floor ceil round, constantes pi, tau, e. Prefixo opcional
   "f(x) =", "y =", "z =". Letras livres viram parâmetros (sliders).
   ===================================================================== */
var FUNCS = {
  sin:Math.sin, cos:Math.cos, tan:Math.tan,
  asin:Math.asin, acos:Math.acos, atan:Math.atan,
  sinh:Math.sinh, cosh:Math.cosh, tanh:Math.tanh,
  exp:Math.exp, ln:Math.log, log:Math.log10, sqrt:Math.sqrt,
  abs:Math.abs, floor:Math.floor, ceil:Math.ceil, round:Math.round
};
var FUNC_NAMES = Object.keys(FUNCS).sort(function(a,b){return b.length-a.length;});

function normalizeExpr(s){
  return String(s)
    .replace(/×/g,"*").replace(/·/g,"*").replace(/÷/g,"/")
    .replace(/−/g,"-").replace(/–/g,"-")
    .replace(/π/g,"pi").replace(/²/g,"^2").replace(/³/g,"^3")
    .replace(/√/g,"sqrt");
}
function stripPrefix(s){
  var m = s.match(/^\s*[a-zA-Z]\s*\(\s*[xy]\s*(?:,\s*[xy]\s*)?\)\s*=/);
  if (m) return s.slice(m[0].length);
  m = s.match(/^\s*[yz]\s*=/);
  if (m) return s.slice(m[0].length);
  return s;
}
function tokenize(s){
  var toks = [], i = 0;
  while (i < s.length){
    var c = s[i];
    if (c===" "||c==="\t"){ i++; continue; }
    if (/[0-9.]/.test(c)){
      var m = s.slice(i).match(/^(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?/);
      if (!m) throw new Error("número inválido");
      toks.push({t:"num", v:parseFloat(m[0].replace(",","."))});
      i += m[0].length; continue;
    }
    if (/[a-zA-Z]/.test(c)){
      var rest = s.slice(i), matched = null;
      for (var k=0;k<FUNC_NAMES.length;k++){
        var fn = FUNC_NAMES[k];
        if (rest.slice(0,fn.length).toLowerCase()===fn){
          var after = rest.slice(fn.length).replace(/^\s+/,"");
          if (after[0]==="("){ matched = fn; break; }
        }
      }
      if (matched){ toks.push({t:"fn", v:matched}); i += matched.length; continue; }
      if (/^pi(?![a-zA-Z])/.test(rest)){ toks.push({t:"num", v:Math.PI}); i += 2; continue; }
      if (/^tau(?![a-zA-Z])/.test(rest)){ toks.push({t:"num", v:Math.PI*2}); i += 3; continue; }
      if (c==="e"){ toks.push({t:"num", v:Math.E}); i++; continue; }
      toks.push({t:"var", v:c}); i++; continue;
    }
    if ("+-*/^(),".indexOf(c) >= 0){ toks.push({t:c}); i++; continue; }
    throw new Error("símbolo não reconhecido: “"+c+"”");
  }
  return toks;
}
function parseExprText(text){
  var s = stripPrefix(normalizeExpr(text)).trim();
  if (!s) return {empty:true};
  var toks = tokenize(s), pos = 0;
  function peek(){ return toks[pos]; }
  function next(){ return toks[pos++]; }
  function parseAdd(){
    var node = parseMul();
    while (peek() && (peek().t==="+"||peek().t==="-")){
      var op = next().t;
      node = {t:"op", op:op, l:node, r:parseMul()};
    }
    return node;
  }
  function startsAtom(tok){
    return tok && (tok.t==="num"||tok.t==="var"||tok.t==="fn"||tok.t==="(");
  }
  function parseMul(){
    var node = parseUnary();
    for (;;){
      var tok = peek();
      if (tok && (tok.t==="*"||tok.t==="/")){
        var op = next().t;
        node = {t:"op", op:op, l:node, r:parseUnary()};
      } else if (startsAtom(tok)){
        node = {t:"op", op:"*", l:node, r:parseUnary()};
      } else break;
    }
    return node;
  }
  function parseUnary(){
    var tok = peek();
    if (tok && tok.t==="-"){ next(); return {t:"neg", a:parseUnary()}; }
    if (tok && tok.t==="+"){ next(); return parseUnary(); }
    return parsePower();
  }
  function parsePower(){
    var base = parseAtom();
    if (peek() && peek().t==="^"){
      next();
      return {t:"op", op:"^", l:base, r:parseUnary()};
    }
    return base;
  }
  function parseAtom(){
    var tok = next();
    if (!tok) throw new Error("expressão incompleta");
    if (tok.t==="num") return {t:"num", v:tok.v};
    if (tok.t==="var") return {t:"var", v:tok.v};
    if (tok.t==="fn"){
      if (!peek() || peek().t!=="(") throw new Error("falta “(” depois de "+tok.v);
      next();
      var arg = parseAdd();
      if (!peek() || peek().t!==")") throw new Error("parêntese não fechado");
      next();
      return {t:"fn", v:tok.v, a:arg};
    }
    if (tok.t==="("){
      var inner = parseAdd();
      if (!peek() || peek().t!==")") throw new Error("parêntese não fechado");
      next();
      return inner;
    }
    throw new Error("símbolo inesperado");
  }
  var ast = parseAdd();
  if (pos < toks.length) throw new Error("símbolo inesperado no fim");
  var vars = {};
  (function walk(n){
    if (n.t==="var") vars[n.v]=1;
    if (n.l) walk(n.l);
    if (n.r) walk(n.r);
    if (n.a) walk(n.a);
  })(ast);
  return {ast:ast, vars:Object.keys(vars)};
}
function evalAst(node, env){
  switch (node.t){
    case "num": return node.v;
    case "var": return env[node.v];
    case "neg": return -evalAst(node.a, env);
    case "fn": return FUNCS[node.v](evalAst(node.a, env));
    case "op": {
      var l = evalAst(node.l, env), r = evalAst(node.r, env);
      if (node.op==="+") return l+r;
      if (node.op==="-") return l-r;
      if (node.op==="*") return l*r;
      if (node.op==="/") return l/r;
      return Math.pow(l,r);
    }
  }
  return NaN;
}

/* ---------- estado ---------- */
var PALETTE = ["#818cf8","#f472b6","#34d399","#fbbf24","#38bdf8","#fb7185","#a78bfa","#4ade80"];
var nextId = 1;
function makeExpr(text, color, visible){
  return {id:nextId++, text:text, color:color, visible:visible!==false,
          ast:null, vars:[], error:null,
          /* estilo (vale na vista principal e na exportação) */
          width:2.4, dash:"solid", marker:"none", markerSize:5, markerSpacing:64,
          legendLabel:"", fillUnder:false, fillAlpha:0.22,
          errMode:"none", errValue:0.2};
}
var state = {
  mode:"2d",
  showGrid:true,
  showNotable:true,
  density:36,
  fillSurface:true,
  exprs2d:[
    makeExpr("sin(x)", PALETTE[0], true),
    makeExpr("x^2/4 - 1", PALETTE[1], true),
    makeExpr("a*sin(b*x)", PALETTE[2], false)
  ],
  exprs3d:[
    makeExpr("sin(x)*cos(y)", PALETTE[0], true),
    makeExpr("(x^2+y^2)/4 - 2", PALETTE[1], false)
  ],
  params:{},            /* letra -> {value,min,max,playing,dir} */
  view2:{cx:0, cy:0, scale:56},
  view3:{az:-0.65, el:1.02, scale:null, range:5.5},
  hover:null,           /* {exprId,x,y,px,py} */
  pinned:null           /* ponto notável clicado */
};
function exprs(){ return state.mode==="2d" ? state.exprs2d : state.exprs3d; }
function compileAll(){
  ["exprs2d","exprs3d"].forEach(function(key){
    state[key].forEach(function(e){
      try {
        var r = parseExprText(e.text);
        e.ast = r.ast || null; e.vars = r.vars || []; e.error = null;
      } catch (err){
        e.ast = null; e.vars = []; e.error = err.message;
      }
    });
  });
}
function paramNames(){
  var reserved = state.mode==="2d" ? {x:1} : {x:1,y:1};
  var names = {};
  exprs().forEach(function(e){
    e.vars.forEach(function(v){ if (!reserved[v]) names[v]=1; });
  });
  return Object.keys(names).sort();
}
function ensureParams(){
  paramNames().forEach(function(name){
    if (!state.params[name])
      state.params[name] = {value:1, min:-5, max:5, playing:false, dir:1};
  });
}
function envFor(x, y){
  var env = {x:x, y:y};
  for (var k in state.params) env[k] = state.params[k].value;
  return env;
}
function fmt(n){
  if (!isFinite(n)) return "∞";
  if (Math.abs(n) < 1e-9) n = 0;
  var s = (Math.round(n*1000)/1000).toString();
  return s.replace(".",",");
}

/* ---------- painel de equações ---------- */
var lastParamKey = "";
function renderPanel(){
  compileAll(); ensureParams();
  document.getElementById("panelForm").textContent =
    state.mode==="2d" ? "y = f(x)" : "z = f(x, y)";
  document.getElementById("addInput").placeholder =
    state.mode==="2d" ? "Nova equação — ex.: a*sin(b*x)"
                      : "Nova superfície — ex.: exp(-(x^2+y^2))";
  var prefix = state.mode==="2d" ? "y =" : "z =";
  document.getElementById("eqList").innerHTML = exprs().map(function(e){
    return '<div class="eq-row'+(e.visible?"":" is-hidden")+(e.error?" has-error":"")+'" data-eq="'+e.id+'">'+
      '<button class="eq-dot" data-act="color" title="Trocar a cor" aria-label="Trocar a cor da equação">'+
        '<i style="background:'+e.color+'"></i></button>'+
      '<span class="eq-prefix">'+prefix+'</span>'+
      '<input class="eq-input" data-act="text" value="'+esc(e.text)+'" '+
        'autocomplete="off" spellcheck="false" aria-label="Equação" />'+
      '<span class="eq-actions">'+
        '<button data-act="eye" title="'+(e.visible?"Ocultar":"Mostrar")+'" aria-label="'+(e.visible?"Ocultar equação":"Mostrar equação")+'">'+
          icon(e.visible?"eye":"eyeOff")+'</button>'+
        '<button class="del" data-act="del" title="Excluir" aria-label="Excluir equação">'+icon("trash")+'</button>'+
      '</span>'+
      (e.error ? '<div class="eq-error">'+esc(e.error)+'</div>' : '')+
    '</div>';
  }).join("");
  wireEqRows();
  renderParams(true);
  renderMeshSec();
}
function findExpr(id){
  return exprs().filter(function(e){return e.id===id;})[0];
}
function wireEqRows(){
  Array.prototype.forEach.call(document.querySelectorAll(".eq-row"),function(row){
    var id = +row.getAttribute("data-eq");
    var input = row.querySelector('[data-act="text"]');
    input.addEventListener("input",function(){
      var e = findExpr(id); if (!e) return;
      e.text = input.value;
      compileAll(); ensureParams();
      /* atualiza só o erro da linha, sem remontar o painel (foco) */
      var err = row.querySelector(".eq-error");
      row.classList.toggle("has-error", !!e.error);
      if (e.error && !err){
        err = document.createElement("div");
        err.className = "eq-error"; row.appendChild(err);
      }
      if (err) err.textContent = e.error || "";
      if (err && !e.error) err.remove();
      renderParams(false);
      state.pinned = null;
      requestDraw();
    });
    input.addEventListener("keydown",function(ev){
      if (ev.key==="Enter"){ ev.preventDefault(); document.getElementById("addInput").focus(); }
    });
    row.querySelector('[data-act="eye"]').onclick = function(){
      var e = findExpr(id); e.visible = !e.visible;
      renderPanel(); requestDraw();
    };
    row.querySelector('[data-act="del"]').onclick = function(){
      var list = exprs();
      var idx = list.findIndex(function(e){return e.id===id;});
      if (idx>=0) list.splice(idx,1);
      renderPanel(); requestDraw();
    };
    row.querySelector('[data-act="color"]').onclick = function(){
      var e = findExpr(id);
      var i = PALETTE.indexOf(e.color);
      e.color = PALETTE[(i+1)%PALETTE.length];
      renderPanel(); requestDraw();
    };
  });
}
function addEquation(text){
  var list = exprs();
  var used = list.map(function(e){return e.color;});
  var color = PALETTE.filter(function(c){return used.indexOf(c)<0;})[0] ||
              PALETTE[list.length % PALETTE.length];
  list.push(makeExpr(text, color, true));
  renderPanel(); requestDraw();
  var rows = document.querySelectorAll(".eq-row .eq-input");
  if (rows.length && !text) rows[rows.length-1].focus();
}

/* ---------- parâmetros (sliders) ---------- */
function renderParams(force){
  var names = paramNames();
  var key = state.mode + ":" + names.join(",");
  if (!force && key === lastParamKey) return;
  lastParamKey = key;
  var sec = document.getElementById("paramSec");
  if (!names.length){ sec.innerHTML=""; return; }
  sec.innerHTML = '<div class="panel-sec"><h3>Parâmetros</h3>'+
    names.map(function(name){
      var p = state.params[name];
      return '<div class="param" data-param="'+name+'">'+
        '<div class="param-main">'+
          '<span class="param-letter">'+name+'</span>'+
          '<input type="range" data-role="slider" min="'+p.min+'" max="'+p.max+'" step="0.01" value="'+p.value+'" aria-label="Valor de '+name+'" />'+
          '<input class="param-val" data-role="value" value="'+fmt(p.value)+'" inputmode="decimal" aria-label="Valor exato de '+name+'" />'+
          '<button class="param-play" data-role="play" aria-pressed="'+(p.playing?"true":"false")+'" '+
            'title="'+(p.playing?"Pausar animação":"Animar "+name)+'" aria-label="Animar parâmetro '+name+'">'+
            icon(p.playing?"pause":"play")+'</button>'+
        '</div>'+
        '<div class="param-range"><span>de</span>'+
          '<input data-role="min" value="'+fmt(p.min)+'" inputmode="decimal" aria-label="Mínimo de '+name+'" />'+
          '<span>até</span>'+
          '<input data-role="max" value="'+fmt(p.max)+'" inputmode="decimal" aria-label="Máximo de '+name+'" />'+
        '</div>'+
      '</div>';
    }).join("")+'</div>';
  Array.prototype.forEach.call(sec.querySelectorAll(".param"),function(el){
    var name = el.getAttribute("data-param"), p = state.params[name];
    var slider = el.querySelector('[data-role="slider"]');
    var val = el.querySelector('[data-role="value"]');
    slider.addEventListener("input",function(){
      p.value = parseFloat(slider.value);
      val.value = fmt(p.value);
      requestDraw();
    });
    val.addEventListener("change",function(){
      var v = parseFloat(val.value.replace(",","."));
      if (isFinite(v)){
        p.value = Math.min(p.max, Math.max(p.min, v));
        slider.value = p.value; val.value = fmt(p.value);
        requestDraw();
      } else val.value = fmt(p.value);
    });
    ["min","max"].forEach(function(role){
      el.querySelector('[data-role="'+role+'"]').addEventListener("change",function(ev){
        var v = parseFloat(ev.target.value.replace(",","."));
        if (!isFinite(v)){ ev.target.value = fmt(p[role]); return; }
        p[role] = v;
        if (p.min > p.max){ var t=p.min; p.min=p.max; p.max=t; }
        p.value = Math.min(p.max, Math.max(p.min, p.value));
        renderParams(true); requestDraw();
      });
    });
    el.querySelector('[data-role="play"]').onclick = function(){
      p.playing = !p.playing;
      renderParams(true);
      if (p.playing) startAnim();
    };
  });
}
var animRunning = false, animLast = 0;
function startAnim(){
  if (animRunning) return;
  animRunning = true; animLast = performance.now();
  requestAnimationFrame(animStep);
}
function animStep(now){
  var dt = Math.min(0.05,(now-animLast)/1000); animLast = now;
  var any = false;
  paramNames().forEach(function(name){
    var p = state.params[name];
    if (!p.playing) return;
    any = true;
    var span = p.max - p.min;
    if (span <= 0) return;
    p.value += p.dir * span * dt / 4;   /* atravessa a faixa em ~4 s */
    if (p.value >= p.max){ p.value = p.max; p.dir = -1; }
    if (p.value <= p.min){ p.value = p.min; p.dir = 1; }
    var el = document.querySelector('.param[data-param="'+name+'"]');
    if (el){
      el.querySelector('[data-role="slider"]').value = p.value;
      el.querySelector('[data-role="value"]').value = fmt(p.value);
    }
  });
  draw();
  if (any) requestAnimationFrame(animStep);
  else animRunning = false;
}

/* ---------- seção da malha (3D) ---------- */
function renderMeshSec(){
  var sec = document.getElementById("meshSec");
  if (state.mode!=="3d"){ sec.innerHTML=""; return; }
  sec.innerHTML = '<div class="panel-sec"><h3>Malha</h3>'+
    '<div class="mesh-row"><span>Densidade</span>'+
      '<input type="range" id="density" min="12" max="64" step="2" value="'+state.density+'" aria-label="Densidade da malha" />'+
      '<span class="val" id="densityVal">'+state.density+'</span></div>'+
    '<button class="chip-toggle" id="fillToggle" aria-pressed="'+(state.fillSurface?"true":"false")+'">Preenchimento</button>'+
  '</div>';
  var slider = document.getElementById("density");
  slider.addEventListener("input",function(){
    state.density = +slider.value;
    document.getElementById("densityVal").textContent = state.density;
    requestDraw();
  });
  document.getElementById("fillToggle").onclick = function(){
    state.fillSurface = !state.fillSurface;
    this.setAttribute("aria-pressed", state.fillSurface?"true":"false");
    requestDraw();
  };
}

/* =====================================================================
   Plotagem (canvas 2D próprio)
   ===================================================================== */
var canvas = document.getElementById("plot");
var ctx = canvas.getContext("2d");
var plotW = 0, plotH = 0, drawQueued = false;
var theme = {};
function readTheme(){
  var cs = getComputedStyle(document.documentElement);
  ["plot-bg","grid","grid-major","axis","label","card","text","muted"].forEach(function(k){
    theme[k] = cs.getPropertyValue("--"+k).trim();
  });
}
function resizeCanvas(){
  var wrap = document.getElementById("plotWrap");
  var r = wrap.getBoundingClientRect();
  plotW = Math.max(50, r.width); plotH = Math.max(50, r.height);
  var dpr = Math.min(2, window.devicePixelRatio||1);
  canvas.width = Math.round(plotW*dpr);
  canvas.height = Math.round(plotH*dpr);
  requestDraw();
}
function requestDraw(){
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(function(){ drawQueued=false; draw(); });
}
function draw(){
  if (!plotW) return;
  var dpr = Math.min(2, window.devicePixelRatio||1);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  renderScene(ctx, plotW, plotH, true);
}
function renderScene(c, W, H, interactive){
  c.fillStyle = theme["plot-bg"];
  c.fillRect(0,0,W,H);
  var o = mainOpts(W,H);
  if (state.mode==="2d") render2d(c,W,H,interactive,o);
  else render3d(c,W,H,o);
}

/* ---------- 2D ---------- */
function niceStep(target){
  var pow = Math.pow(10, Math.floor(Math.log10(target)));
  var n = target/pow;
  var step = n<1.5 ? 1 : n<3.5 ? 2 : n<7.5 ? 5 : 10;
  return step*pow;
}
function fmtTick(v, step){
  if (Math.abs(v) < step*1e-6) v = 0;
  var dec = Math.max(0, -Math.floor(Math.log10(step)));
  var s = v.toFixed(Math.min(dec,6));
  if (s.indexOf(".")>=0) s = s.replace(/0+$/,"").replace(/\.$/,"");
  return s.replace(".",",");
}
function dashPattern(dash,u,widthPx){
  if (dash==="dashed") return [11*u,7*u];
  if (dash==="dotted") return [0.1,Math.max(5*u,widthPx*2.6)];
  return [];
}
function drawMarker(c,type,x,y,size,color,halo){
  if (!type || type==="none") return;
  var r=size;
  c.save();
  c.fillStyle=color; c.strokeStyle=color;
  c.lineWidth=Math.max(1.2,r*0.42); c.lineCap="round"; c.lineJoin="round";
  c.beginPath();
  if (type==="circle"){ c.arc(x,y,r,0,Math.PI*2); c.fill(); }
  else if (type==="square"){ c.rect(x-r*0.9,y-r*0.9,r*1.8,r*1.8); c.fill(); }
  else if (type==="triangle"){
    c.moveTo(x,y-r*1.15); c.lineTo(x+r*1.05,y+r*0.85); c.lineTo(x-r*1.05,y+r*0.85);
    c.closePath(); c.fill();
  }
  else if (type==="cross"){
    c.moveTo(x-r,y); c.lineTo(x+r,y); c.moveTo(x,y-r); c.lineTo(x,y+r); c.stroke();
  }
  else if (type==="x"){
    var d=r*0.82;
    c.moveTo(x-d,y-d); c.lineTo(x+d,y+d); c.moveTo(x+d,y-d); c.lineTo(x-d,y+d); c.stroke();
  }
  if ((type==="circle"||type==="square"||type==="triangle") && halo){
    c.strokeStyle=halo; c.lineWidth=Math.max(1,r*0.3); c.stroke();
  }
  c.restore();
}
function mainPalette(){
  var dark=document.documentElement.getAttribute("data-theme")==="dark";
  return {
    bg:theme["plot-bg"], gridRGB:"100,116,139", axis:theme.axis,
    label:theme.label, text:theme.text, card:theme.card,
    halo:theme["plot-bg"], legendBg:theme.card, legendBorder:theme.axis,
    axis3d:dark?["#f87171","#34d399","#60a5fa"]:["#dc2626","#059669","#2563eb"]
  };
}
var FONT_STACKS={
  sans:'Inter, system-ui, -apple-system, "Segoe UI", sans-serif',
  serif:'"Times New Roman", Times, "Liberation Serif", serif',
  mono:'"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace'
};
function fontStack(family){ return FONT_STACKS[family]||FONT_STACKS.sans; }
var OKABE_ITO=["#0072B2","#E69F00","#009E73","#D55E00","#56B4E9","#CC79A7","#F0E442","#000000"];
var BW_DASHES=["solid","dashed","dotted","dashed","solid","dotted","dashed","solid"];
var BW_MARKERS=["circle","square","triangle","cross","x","circle","square","triangle"];
/* estilo efetivo da curva na exportação (paleta pode trocar cor/traço/ponto) */
function effectiveStyle(e,idx,paletteMode){
  if (paletteMode==="okabe")
    return {color:OKABE_ITO[idx%OKABE_ITO.length],dash:e.dash,marker:e.marker};
  if (paletteMode==="bw")
    return {color:"#111111",dash:BW_DASHES[idx%BW_DASHES.length],
            marker:(e.marker&&e.marker!=="none")?e.marker:BW_MARKERS[idx%BW_MARKERS.length]};
  return {color:e.color,dash:e.dash,marker:e.marker};
}
var SUPERSCRIPT={"-":"⁻","0":"⁰","1":"¹","2":"²","3":"³","4":"⁴","5":"⁵","6":"⁶","7":"⁷","8":"⁸","9":"⁹"};
function toSuperscript(n){
  return String(n).split("").map(function(ch){return SUPERSCRIPT[ch]||ch;}).join("");
}
function fmtNumExp(v,step,cfg){
  cfg=cfg||{};
  var sep=cfg.decimalSep==="."?".":",";
  var dec=(typeof cfg.decimals==="number")?cfg.decimals:null;
  if (!isFinite(v)) return "∞";
  if (v===0) return dec?("0"+sep+new Array(dec+1).join("0")):"0";
  var av=Math.abs(v);
  var sci=cfg.numFormat==="scientific"||
    (cfg.numFormat!=="plain"&&(av>=10000||av<0.001));
  if (sci){
    var exp10=Math.floor(Math.log10(av));
    var mant=v/Math.pow(10,exp10);
    var ms=mant.toFixed(dec!==null?dec:1);
    if (dec===null) ms=ms.replace(/\.0$/,"");
    return ms.replace(".",sep)+"×10"+toSuperscript(exp10);
  }
  var d=dec;
  if (d===null){
    d=step?Math.max(0,-Math.floor(Math.log10(step))):2;
    d=Math.min(d,6);
  }
  var s=v.toFixed(d);
  if (dec===null&&s.indexOf(".")>=0) s=s.replace(/0+$/,"").replace(/\.$/,"");
  return s.replace(".",sep);
}
/* domínio do gráfico: vista + intervalos manuais + clamp do log */
function domainFor(view,pw,ph,cfg){
  cfg=cfg||{};
  var s=view.scale;
  var d={x0:view.cx-pw/2/s,x1:view.cx+pw/2/s,
         y0:view.cy-ph/2/s,y1:view.cy+ph/2/s};
  if (typeof cfg.xmin==="number") d.x0=cfg.xmin;
  if (typeof cfg.xmax==="number") d.x1=cfg.xmax;
  if (typeof cfg.ymin==="number") d.y0=cfg.ymin;
  if (typeof cfg.ymax==="number") d.y1=cfg.ymax;
  if (d.x1<=d.x0) d.x1=d.x0+1;
  if (d.y1<=d.y0) d.y1=d.y0+1;
  if (cfg.logX){
    if (d.x1<=0){ d.x0=0.01; d.x1=100; }
    else if (d.x0<=0) d.x0=d.x1/1000;
    if (d.x1<=d.x0) d.x1=d.x0*100;
  }
  if (cfg.logY){
    if (d.y1<=0){ d.y0=0.01; d.y1=100; }
    else if (d.y0<=0) d.y0=d.y1/1000;
    if (d.y1<=d.y0) d.y1=d.y0*100;
  }
  return d;
}
function ticksFor(min,max,isLog,stepManual,targetStep){
  var major=[],minor=[],step=null;
  if (isLog){
    var e0=Math.ceil(Math.log10(min)-1e-9), e1=Math.floor(Math.log10(max)+1e-9);
    var every=(stepManual&&stepManual>=1)?Math.round(stepManual):1;
    for (var e=e0;e<=e1;e++){
      if (every>1&&((e%every)+every)%every!==0) continue;
      major.push(Math.pow(10,e));
    }
    for (var k=Math.floor(Math.log10(min));k<=Math.floor(Math.log10(max));k++)
      for (var m=2;m<=9;m++){
        var v=m*Math.pow(10,k);
        if (v>min&&v<max) minor.push(v);
      }
    return {major:major,minor:minor,step:null};
  }
  step=(stepManual&&stepManual>0)?stepManual:niceStep(targetStep);
  var start=Math.ceil(min/step-1e-9)*step;
  for (var t=start;t<=max+step*1e-9;t+=step){
    major.push(Math.abs(t)<step*1e-9?0:t);
    if (major.length>400) break;
  }
  return {major:major,minor:minor,step:step};
}
/* nome do eixo + unidade: "Tempo (s)", variável em itálico se pedido */
function drawAxisName(c,name,unit,x,y,align,baseline,opts){
  if (!name&&!unit) return;
  var size=opts.fontAxis, stack=fontStack(opts.fontFamily);
  var nameFont=(opts.axisItalic?"italic ":"")+"600 "+size+"px "+stack;
  var unitFont="500 "+size+"px "+stack;
  var unitText=unit?(" ("+unit+")"):"";
  c.save();
  c.translate(x,y);
  if (opts.rotate) c.rotate(opts.rotate);
  c.font=nameFont;
  var wName=name?c.measureText(name).width:0;
  c.font=unitFont;
  var wUnit=unitText?c.measureText(unitText).width:0;
  var total=wName+wUnit;
  var startX=align==="center"?-total/2:align==="right"?-total:0;
  c.textAlign="left"; c.textBaseline=baseline;
  c.fillStyle=opts.color;
  c.lineWidth=Math.max(2,3.5*opts.u); c.strokeStyle=opts.halo; c.lineJoin="round";
  if (name){
    c.font=nameFont;
    c.strokeText(name,startX,0); c.fillText(name,startX,0);
  }
  if (unitText){
    c.font=unitFont;
    c.strokeText(unitText,startX+wName,0); c.fillText(unitText,startX+wName,0);
  }
  c.restore();
}
function mainOpts(W,H){
  return {ox:0,oy:0,pw:W,ph:H,view:state.view2,view3:state.view3,pal:mainPalette(),
    showGrid:state.showGrid,gridI:0.58,showAxes:true,showNotable:state.showNotable,
    u:1,fontTick:11,fontAxis:14,axisX:"",axisY:"",axisZ:"",
    fontFamily:"sans",axisStyle:"cross",tickDir:"none",tickLen:5,
    gridMode:state.showGrid?"both":"off",gridStyle:"solid",
    logX:false,logY:false,numCfg:{numFormat:"auto",decimalSep:",",decimals:null},
    axisItalic:true,unitX:"",unitY:"",unitZ:"",paletteMode:"current",
    annotations:[],isExport:false,padL:0,padR:0,padT:0,padB:0};
}
function render2d(c,W,H,interactive,o){
  o=o||mainOpts(W,H);
  var pw=o.pw, ph=o.ph, u=o.u, pal=o.pal;
  var axisStyle=o.axisStyle||"cross";
  if ((o.logX||o.logY)&&axisStyle==="cross") axisStyle="article";
  var tickDir=o.tickDir||"none";
  var tickLen=(typeof o.tickLen==="number"?o.tickLen:5)*u;
  var gridMode=o.showGrid===false?"off":(o.gridMode||"both");
  var d=domainFor(o.view,pw,ph,o);
  var lx0=o.logX?Math.log10(d.x0):0, lx1=o.logX?Math.log10(d.x1):0;
  var ly0=o.logY?Math.log10(d.y0):0, ly1=o.logY?Math.log10(d.y1):0;
  function px(x){
    if (o.logX){ if (x<=0) return NaN; return (Math.log10(x)-lx0)/(lx1-lx0)*pw; }
    return (x-d.x0)/(d.x1-d.x0)*pw;
  }
  function py(y){
    if (o.logY){ if (y<=0) return NaN; return ph-(Math.log10(y)-ly0)/(ly1-ly0)*ph; }
    return ph-(y-d.y0)/(d.y1-d.y0)*ph;
  }
  function invX(X){
    if (o.logX) return Math.pow(10,lx0+(X/pw)*(lx1-lx0));
    return d.x0+(X/pw)*(d.x1-d.x0);
  }
  var xTicks=ticksFor(d.x0,d.x1,o.logX,o.stepX,(d.x1-d.x0)*64*u/pw);
  var yTicks=ticksFor(d.y0,d.y1,o.logY,o.stepY,(d.y1-d.y0)*64*u/ph);
  var visible=exprs().filter(function(e){return e.visible&&e.ast;});
  var styleById={};
  visible.forEach(function(e,i){ styleById[e.id]=effectiveStyle(e,i,o.paletteMode); });

  c.save();
  c.translate(o.ox,o.oy);
  c.beginPath();
  c.rect(-(o.padL||0),-(o.padT||0),pw+(o.padL||0)+(o.padR||0),ph+(o.padT||0)+(o.padB||0));
  c.clip();

  /* grade */
  if (gridMode!=="off"&&o.gridI>0){
    c.save();
    c.beginPath(); c.rect(0,0,pw,ph); c.clip();
    var gDash=o.gridStyle==="dashed"?[7*u,6*u]:o.gridStyle==="dotted"?[0.1,5*u]:[];
    function gridLines(vals,isX,alpha){
      c.strokeStyle="rgba("+pal.gridRGB+","+alpha.toFixed(3)+")";
      c.lineWidth=Math.max(0.6,u);
      c.setLineDash(gDash);
      c.beginPath();
      vals.forEach(function(v){
        if (isX){ var X=Math.round(px(v))+.5; if (isFinite(X)){c.moveTo(X,0);c.lineTo(X,ph);} }
        else { var Y=Math.round(py(v))+.5; if (isFinite(Y)){c.moveTo(0,Y);c.lineTo(pw,Y);} }
      });
      c.stroke(); c.setLineDash([]);
    }
    /* linhas menores */
    if (o.logX&&gridMode!=="horizontal") gridLines(xTicks.minor,true,o.gridI*0.18);
    if (o.logY&&gridMode!=="vertical") gridLines(yTicks.minor,false,o.gridI*0.18);
    if (!o.logX&&xTicks.step&&gridMode!=="horizontal"){
      var minorX=[], ms=xTicks.step/5;
      if (ms/(d.x1-d.x0)*pw>=9*u)
        for (var gx=Math.ceil(d.x0/ms)*ms;gx<=d.x1;gx+=ms) minorX.push(gx);
      gridLines(minorX,true,o.gridI*0.26);
    }
    if (!o.logY&&yTicks.step&&gridMode!=="vertical"){
      var minorY=[], msy=yTicks.step/5;
      if (msy/(d.y1-d.y0)*ph>=9*u)
        for (var gy=Math.ceil(d.y0/msy)*msy;gy<=d.y1;gy+=msy) minorY.push(gy);
      gridLines(minorY,false,o.gridI*0.26);
    }
    if (gridMode!=="horizontal") gridLines(xTicks.major,true,o.gridI*0.44);
    if (gridMode!=="vertical") gridLines(yTicks.major,false,o.gridI*0.44);
    c.restore();
  }

  /* amostragem das curvas (segmentos + Y por coluna) */
  var sampleStep=Math.max(1,Math.round(pw/1100));
  var sampled={};
  visible.forEach(function(e){
    var segments=[], seg=[], colY={};
    var prevY=null;
    for (var Xp=0;Xp<=pw;Xp+=sampleStep){
      var x=invX(Xp);
      var y=evalAst(e.ast,envFor(x,0));
      var Yp=isFinite(y)?py(y):NaN;
      if (!isFinite(Yp)){
        if (seg.length>1) segments.push(seg);
        seg=[]; prevY=null; continue;
      }
      if (prevY!==null&&Math.abs(Yp-prevY)>ph*1.2){
        if (seg.length>1) segments.push(seg);
        seg=[];
      }
      if (Yp<-ph||Yp>2*ph){
        seg.push([Xp,Math.max(-ph,Math.min(2*ph,Yp))]);
        colY[Xp]=Math.max(-ph,Math.min(2*ph,Yp));
        if (seg.length>1) segments.push(seg);
        seg=[]; prevY=Yp; continue;
      }
      seg.push([Xp,Yp]); colY[Xp]=Yp; prevY=Yp;
    }
    if (seg.length>1) segments.push(seg);
    sampled[e.id]={segments:segments,colY:colY};
  });

  c.save();
  c.beginPath(); c.rect(0,0,pw,ph); c.clip();

  /* área entre duas curvas */
  if (o.isExport&&o.fillBetween&&o.fillBetween.aId&&o.fillBetween.bId&&
      sampled[o.fillBetween.aId]&&sampled[o.fillBetween.bId]&&!o.onlyId){
    var colA=sampled[o.fillBetween.aId].colY, colB=sampled[o.fillBetween.bId].colY;
    var aExpr=findExpr(o.fillBetween.aId);
    var aStyle=aExpr?styleById[aExpr.id]:null;
    c.save();
    c.globalAlpha=(typeof o.fillBetween.alpha==="number"?o.fillBetween.alpha:0.22);
    c.fillStyle=aStyle?aStyle.color:"#6366f1";
    var run=[];
    function flushRun(){
      if (run.length<2){ run=[]; return; }
      c.beginPath();
      run.forEach(function(p,i){ i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]); });
      for (var i=run.length-1;i>=0;i--) c.lineTo(run[i][0],run[i][2]);
      c.closePath(); c.fill();
      run=[];
    }
    for (var Xb=0;Xb<=pw;Xb+=sampleStep){
      if (typeof colA[Xb]==="number"&&typeof colB[Xb]==="number")
        run.push([Xb,colA[Xb],colB[Xb]]);
      else flushRun();
    }
    flushRun();
    c.restore();
  }

  var notables=[];
  visible.forEach(function(e){
    if (o.onlyId&&e.id!==o.onlyId) return;
    var st=styleById[e.id];
    var data=sampled[e.id];
    /* área sob a curva até y=0 */
    if (o.isExport&&e.fillUnder){
      var baseY=o.logY?ph:Math.max(0,Math.min(ph,py(0)));
      c.save();
      c.globalAlpha=(typeof e.fillAlpha==="number"?e.fillAlpha:0.22);
      c.fillStyle=st.color;
      data.segments.forEach(function(seg){
        c.beginPath();
        seg.forEach(function(p,i){ i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]); });
        c.lineTo(seg[seg.length-1][0],baseY);
        c.lineTo(seg[0][0],baseY);
        c.closePath(); c.fill();
      });
      c.restore();
    }
    var wPx=Math.max(0.7,(e.width||2.4)*u);
    c.strokeStyle=st.color; c.lineWidth=wPx;
    c.lineJoin="round"; c.lineCap="round";
    c.setLineDash(dashPattern(st.dash,u,wPx));
    c.beginPath();
    data.segments.forEach(function(seg){
      seg.forEach(function(p,i){ i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]); });
    });
    c.stroke();
    c.setLineDash([]);
    /* marcadores e barras de erro */
    var hasErr=o.isExport&&e.errMode&&e.errMode!=="none"&&
      typeof e.errValue==="number"&&e.errValue>0;
    if ((st.marker&&st.marker!=="none")||hasErr){
      var spacing=Math.max(10,(e.markerSpacing||64)*u);
      var mSize=Math.max(1.6,(e.markerSize||5)*u);
      var prevMy=null;
      for (var Mx=spacing*0.5;Mx<=pw;Mx+=spacing){
        var mx=invX(Mx);
        var my=evalAst(e.ast,envFor(mx,0));
        if (!isFinite(my)){ prevMy=null; continue; }
        var My=py(my);
        if (!isFinite(My)||My<-mSize*2||My>ph+mSize*2){ prevMy=My; continue; }
        if (prevMy!==null&&Math.abs(My-prevMy)>ph*1.2){ prevMy=My; continue; }
        if (hasErr){
          var err=e.errMode==="pct"?Math.abs(my)*e.errValue/100:e.errValue;
          var yTop=py(my+err), yBot=py(my-err);
          if (!isFinite(yTop)) yTop=0;
          if (!isFinite(yBot)) yBot=ph;
          yTop=Math.max(-4,Math.min(ph+4,yTop));
          yBot=Math.max(-4,Math.min(ph+4,yBot));
          var cap=Math.max(3*u,mSize*0.9);
          c.strokeStyle=st.color;
          c.lineWidth=Math.max(0.8,wPx*0.7); c.lineCap="round";
          c.beginPath();
          c.moveTo(Mx,yTop); c.lineTo(Mx,yBot);
          c.moveTo(Mx-cap,yTop); c.lineTo(Mx+cap,yTop);
          c.moveTo(Mx-cap,yBot); c.lineTo(Mx+cap,yBot);
          c.stroke();
        }
        if (st.marker&&st.marker!=="none")
          drawMarker(c,st.marker,Mx,My,mSize,st.color,pal.halo);
        prevMy=My;
      }
    }
    if (o.showNotable) notables=notables.concat(findNotables(e,d.x0,d.x1)
      .map(function(p){ p.color=st.color; return p; }));
  });
  if (interactive) state._notables=notables;
  if (o.showNotable) notables.forEach(function(p){
    var X=px(p.x), Y=py(p.y);
    if (!isFinite(X)||!isFinite(Y)||X<-10||X>pw+10||Y<-10||Y>ph+10) return;
    c.beginPath(); c.arc(X,Y,Math.max(2,4.2*u),0,Math.PI*2);
    c.fillStyle=p.color; c.fill();
    c.lineWidth=Math.max(1,1.8*u); c.strokeStyle=pal.halo; c.stroke();
  });
  c.restore(); /* fim do clip das curvas */

  /* eixos e ticks */
  var originPx=px(0), originPy=py(0);
  var tickOut=(tickDir==="out"||tickDir==="both")?tickLen:0;
  var tickIn=(tickDir==="in"||tickDir==="both")?tickLen:0;
  if (o.showAxes){
    c.strokeStyle=pal.axis; c.lineWidth=Math.max(1,1.2*u); c.lineCap="butt";
    c.beginPath();
    if (axisStyle==="box"){
      c.rect(0.5,0.5,Math.max(1,pw-1),Math.max(1,ph-1));
    } else if (axisStyle==="article"){
      c.moveTo(0,ph-0.5); c.lineTo(pw,ph-0.5);
      c.moveTo(0.5,0); c.lineTo(0.5,ph);
    } else {
      if (isFinite(originPy)&&originPy>=-1&&originPy<=ph+1){
        var ay=Math.min(Math.max(Math.round(originPy)+.5,.5),ph-.5);
        c.moveTo(0,ay); c.lineTo(pw,ay);
      }
      if (isFinite(originPx)&&originPx>=-1&&originPx<=pw+1){
        var ax=Math.min(Math.max(Math.round(originPx)+.5,.5),pw-.5);
        c.moveTo(ax,0); c.lineTo(ax,ph);
      }
    }
    c.stroke();
    if (tickDir!=="none"){
      c.beginPath();
      xTicks.major.forEach(function(v){
        var X=px(v); if (!isFinite(X)||X<0||X>pw) return;
        var baseY=axisStyle==="cross"?originPy:ph;
        if (!isFinite(baseY)) return;
        c.moveTo(X,baseY-tickIn); c.lineTo(X,baseY+tickOut);
        if (axisStyle==="box"){ c.moveTo(X,tickIn); c.lineTo(X,-tickOut); }
      });
      xTicks.minor.forEach(function(v){
        var X=px(v); if (!isFinite(X)||X<0||X>pw) return;
        var baseY=axisStyle==="cross"?originPy:ph;
        if (!isFinite(baseY)) return;
        c.moveTo(X,baseY-tickIn*0.55); c.lineTo(X,baseY+tickOut*0.55);
      });
      yTicks.major.forEach(function(v){
        var Y=py(v); if (!isFinite(Y)||Y<0||Y>ph) return;
        var baseX=axisStyle==="cross"?originPx:0;
        if (!isFinite(baseX)) return;
        c.moveTo(baseX-tickOut,Y); c.lineTo(baseX+tickIn,Y);
        if (axisStyle==="box"){ c.moveTo(pw-tickIn,Y); c.lineTo(pw+tickOut,Y); }
      });
      yTicks.minor.forEach(function(v){
        var Y=py(v); if (!isFinite(Y)||Y<0||Y>ph) return;
        var baseX=axisStyle==="cross"?originPx:0;
        if (!isFinite(baseX)) return;
        c.moveTo(baseX-tickOut*0.55,Y); c.lineTo(baseX+tickIn*0.55,Y);
      });
      c.stroke();
    }
  }

  /* números dos eixos */
  c.fillStyle=pal.label;
  c.font=o.fontTick+"px "+fontStack(o.fontFamily);
  c.lineWidth=Math.max(2,3*u); c.strokeStyle=pal.halo; c.lineJoin="round";
  if (axisStyle==="cross"){
    var xLabelsAbove=originPy>ph-26*u;
    var axisYPos=Math.min(Math.max(originPy,14*u),ph-6*u);
    c.textAlign="center"; c.textBaseline=xLabelsAbove?"bottom":"top";
    xTicks.major.forEach(function(v){
      if (v===0) return;
      var label=fmtNumExp(v,xTicks.step,o.numCfg);
      var ly=xLabelsAbove?axisYPos-5*u:axisYPos+5*u;
      c.strokeText(label,px(v),ly); c.fillText(label,px(v),ly);
    });
    var yLabelsRight=originPx<44*u;
    var axisXPos=Math.min(Math.max(originPx,0),pw);
    c.textAlign=yLabelsRight?"left":"right"; c.textBaseline="middle";
    yTicks.major.forEach(function(v){
      if (v===0) return;
      var label=fmtNumExp(v,yTicks.step,o.numCfg);
      var lx=yLabelsRight?axisXPos+7*u:axisXPos-7*u;
      c.strokeText(label,lx,py(v)); c.fillText(label,lx,py(v));
    });
    if (isFinite(originPx)&&isFinite(originPy)&&
        originPx>=0&&originPx<=pw&&originPy>=0&&originPy<=ph){
      c.textAlign=yLabelsRight?"left":"right";
      c.textBaseline=xLabelsAbove?"bottom":"top";
      var zx=originPx+(yLabelsRight?6*u:-6*u);
      var zy=originPy+(xLabelsAbove?-5*u:5*u);
      c.strokeText("0",zx,zy); c.fillText("0",zx,zy);
    }
  } else {
    c.textAlign="center"; c.textBaseline="top";
    xTicks.major.forEach(function(v){
      var label=fmtNumExp(v,xTicks.step,o.numCfg);
      var ly=ph+tickOut+4*u;
      c.strokeText(label,px(v),ly); c.fillText(label,px(v),ly);
    });
    c.textAlign="right"; c.textBaseline="middle";
    yTicks.major.forEach(function(v){
      var label=fmtNumExp(v,yTicks.step,o.numCfg);
      var lx=-tickOut-6*u;
      c.strokeText(label,lx,py(v)); c.fillText(label,lx,py(v));
    });
  }

  /* nomes dos eixos */
  var nameOpts={fontAxis:o.fontAxis,fontFamily:o.fontFamily,
    axisItalic:o.axisItalic!==false,color:pal.text,halo:pal.halo,u:u};
  if (axisStyle==="cross"){
    if (o.axisX||o.unitX){
      var lx,ly,align,base;
      if (o.showAxes&&isFinite(originPy)&&originPy>=0&&originPy<=ph){
        if (originPx>pw*0.72){ lx=10*u; align="left"; }
        else { lx=pw-10*u; align="right"; }
        var nameAbove=originPy>=30*u;
        var xAbove=originPy>ph-26*u;
        var nameOff=(nameAbove===xAbove)?28*u:10*u;
        if (nameAbove){ ly=originPy-nameOff; base="bottom"; }
        else { ly=originPy+nameOff; base="top"; }
      } else { lx=pw/2; ly=ph-8*u; align="center"; base="bottom"; }
      drawAxisName(c,o.axisX,o.unitX,lx,ly,align,base,nameOpts);
    }
    if (o.axisY||o.unitY){
      var lx2,ly2,align2,base2;
      if (o.showAxes&&isFinite(originPx)&&originPx>=0&&originPx<=pw){
        var nameRight=originPx<=pw-44*u;
        var yRight=originPx<44*u;
        var nameOff2=(nameRight===yRight)?38*u:10*u;
        if (nameRight){ lx2=originPx+nameOff2; align2="left"; }
        else { lx2=originPx-nameOff2; align2="right"; }
        if (originPy<ph*0.28){ ly2=ph-8*u; base2="bottom"; }
        else { ly2=8*u; base2="top"; }
      } else { lx2=10*u; ly2=8*u; align2="left"; base2="top"; }
      drawAxisName(c,o.axisY,o.unitY,lx2,ly2,align2,base2,nameOpts);
    }
  } else {
    if (o.axisX||o.unitX)
      drawAxisName(c,o.axisX,o.unitX,pw/2,
        ph+tickOut+4*u+o.fontTick*1.25,"center","top",nameOpts);
    if (o.axisY||o.unitY){
      var rotOpts={fontAxis:o.fontAxis,fontFamily:o.fontFamily,
        axisItalic:o.axisItalic!==false,color:pal.text,halo:pal.halo,u:u,
        rotate:-Math.PI/2};
      /* largura aproximada dos números para afastar o nome */
      var labelW=o.fontTick*3.4;
      drawAxisName(c,o.axisY,o.unitY,
        -(tickOut+6*u+labelW+o.fontAxis*0.75),ph/2,"center","middle",rotOpts);
    }
  }

  /* anotações (só exportação 2D) */
  if (o.isExport&&o.annotations&&o.annotations.length&&!o.onlyId){
    var annFont="500 "+o.fontTick+"px "+fontStack(o.fontFamily);
    o.annotations.forEach(function(an){
      if (an.type==="vline"||an.type==="hline"){
        var isV=an.type==="vline";
        var pos=isV?px(an.value):py(an.value);
        if (!isFinite(pos)) return;
        c.save();
        c.strokeStyle=pal.axis; c.lineWidth=Math.max(0.9,1.1*u);
        c.setLineDash([8*u,6*u]);
        c.beginPath();
        if (isV){ c.moveTo(pos,0); c.lineTo(pos,ph); }
        else { c.moveTo(0,pos); c.lineTo(pw,pos); }
        c.stroke(); c.setLineDash([]);
        if (an.text){
          c.font=annFont; c.fillStyle=pal.text;
          c.lineWidth=Math.max(2,3*u); c.strokeStyle=pal.halo; c.lineJoin="round";
          if (isV){
            c.textAlign=pos>pw-70*u?"right":"left"; c.textBaseline="top";
            var tx=pos+(pos>pw-70*u?-6*u:6*u);
            c.strokeText(an.text,tx,6*u); c.fillText(an.text,tx,6*u);
          } else {
            c.textAlign="right"; c.textBaseline=pos<30*u?"top":"bottom";
            var ty=pos+(pos<30*u?6*u:-6*u);
            c.strokeText(an.text,pw-6*u,ty); c.fillText(an.text,pw-6*u,ty);
          }
        }
        c.restore();
        return;
      }
      var txp=px(an.x), typ=py(an.y);
      if (!isFinite(txp)||!isFinite(typ)) return;
      c.save();
      c.font=annFont;
      var tw=c.measureText(an.text||"").width;
      if (an.type==="arrow"){
        var axp=px(an.tx), ayp=py(an.ty);
        if (isFinite(axp)&&isFinite(ayp)){
          c.strokeStyle=pal.text; c.lineWidth=Math.max(0.9,1.2*u);
          c.lineCap="round"; c.lineJoin="round";
          c.beginPath(); c.moveTo(txp,typ); c.lineTo(axp,ayp); c.stroke();
          var ang=Math.atan2(ayp-typ,axp-txp), ah=9*u;
          c.beginPath();
          c.moveTo(axp,ayp);
          c.lineTo(axp-ah*Math.cos(ang-0.42),ayp-ah*Math.sin(ang-0.42));
          c.moveTo(axp,ayp);
          c.lineTo(axp-ah*Math.cos(ang+0.42),ayp-ah*Math.sin(ang+0.42));
          c.stroke();
        }
      }
      c.fillStyle=pal.text; c.textAlign="center"; c.textBaseline="middle";
      c.lineWidth=Math.max(2,3.5*u); c.strokeStyle=pal.halo; c.lineJoin="round";
      if (an.text){ c.strokeText(an.text,txp,typ); c.fillText(an.text,txp,typ); }
      if (o.annBoxes)
        o.annBoxes.push({id:an.id,
          x:o.ox+txp-tw/2-8*u,y:o.oy+typ-o.fontTick*0.85,
          w:tw+16*u,h:o.fontTick*1.7});
      c.restore();
    });
  }

  if (o.panelLetter){
    c.font="700 "+o.fontAxis+"px "+fontStack(o.fontFamily);
    c.fillStyle=pal.text; c.textAlign="left"; c.textBaseline="top";
    c.lineWidth=Math.max(2,3.5*u); c.strokeStyle=pal.halo; c.lineJoin="round";
    c.strokeText(o.panelLetter,9*u,7*u);
    c.fillText(o.panelLetter,9*u,7*u);
  }

  var label=null;
  if (interactive&&state.pinned) label=state.pinned;
  else if (interactive&&state.hover) label=state.hover;
  if (label){
    var LX=px(label.x), LY=py(label.y);
    c.beginPath(); c.arc(LX,LY,5,0,Math.PI*2);
    c.fillStyle=label.color; c.fill();
    c.lineWidth=2; c.strokeStyle=pal.halo; c.stroke();
    var text=(label.kind?label.kind+" · ":"")+"("+fmt(label.x)+", "+fmt(label.y)+")";
    c.font='600 12px "JetBrains Mono", ui-monospace, monospace';
    var tw2=c.measureText(text).width;
    var bx=Math.min(Math.max(LX-tw2/2-9,6),pw-tw2-24);
    var by=LY-38; if (by<6) by=LY+16;
    c.beginPath();
    if (c.roundRect) c.roundRect(bx,by,tw2+18,24,8); else c.rect(bx,by,tw2+18,24);
    c.fillStyle=pal.card; c.fill();
    c.strokeStyle=label.color; c.lineWidth=1.2; c.stroke();
    c.fillStyle=pal.text; c.textAlign="center"; c.textBaseline="middle";
    c.fillText(text,bx+(tw2+18)/2,by+12.5);
  }
  c.restore();
}
/* raízes e extremos no intervalo visível */
function findNotables(e, x0, x1){
  var out = [], N = 720, dx = (x1-x0)/N;
  function f(x){ return evalAst(e.ast, envFor(x,0)); }
  var xs=[], ys=[];
  for (var i=0;i<=N;i++){ xs.push(x0+i*dx); ys.push(f(x0+i*dx)); }
  for (i=0;i<N;i++){
    var a=xs[i], b=xs[i+1], fa=ys[i], fb=ys[i+1];
    if (isFinite(fa) && isFinite(fb) && fa!==0 && fa*fb<0){
      var lo=a, hi=b, flo=fa;
      for (var k=0;k<60;k++){
        var mid=(lo+hi)/2, fm=f(mid);
        if (!isFinite(fm)) break;
        if (flo*fm<=0) hi=mid; else { lo=mid; flo=fm; }
      }
      var root=(lo+hi)/2;
      /* descarta assíntota disfarçada de raiz (ex.: tan, 1/x) */
      if (Math.abs(f(root))<1e-3 || Math.abs(f(root-dx*0.01))<1)
        out.push({x:root,y:0,kind:"raiz",color:e.color,exprId:e.id});
    }
    if (fa===0 && i>0 && isFinite(ys[i-1]) && ys[i-1]!==0)
      out.push({x:a,y:0,kind:"raiz",color:e.color,exprId:e.id});
  }
  /* extremos: mudança de sinal da derivada numérica */
  var h = dx*0.5, prevD = null, prevX = null;
  for (i=1;i<N;i++){
    var x=xs[i];
    var d=(f(x+h)-f(x-h))/(2*h);
    if (!isFinite(d) || !isFinite(ys[i])){ prevD=null; continue; }
    if (prevD!==null && prevD!==0 && prevD*d<0){
      var kind = prevD>0 ? "máximo" : "mínimo";
      var lo2=prevX, hi2=x, sign = kind==="máximo" ? 1 : -1;
      for (var g=0;g<50;g++){
        var m1=lo2+(hi2-lo2)*0.382, m2=lo2+(hi2-lo2)*0.618;
        if (sign*f(m1) < sign*f(m2)) lo2=m1; else hi2=m2;
      }
      var ex=(lo2+hi2)/2, ey=f(ex);
      if (isFinite(ey) && Math.abs(ey)<1e6)
        out.push({x:ex,y:ey,kind:kind,color:e.color,exprId:e.id});
    }
    prevD=d; prevX=x;
  }
  /* remove duplicados próximos */
  out.sort(function(p,q){return p.x-q.x;});
  return out.filter(function(p,i){
    return i===0 || Math.abs(p.x-out[i-1].x) > dx*1.5 || p.kind!==out[i-1].kind;
  }).slice(0,60);
}

/* ---------- 3D ---------- */
function hexRgb(hex){
  return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)];
}
function mixRgb(a,b,t){
  return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t];
}
function rgba(rgb,alpha){
  return "rgba("+Math.round(rgb[0])+","+Math.round(rgb[1])+","+Math.round(rgb[2])+","+alpha+")";
}
function fitScale3(W,H){ return Math.min(W,H)/(2*state.view3.range*1.5); }
function render3d(c,W,H,o){
  o=o||mainOpts(W,H);
  var pw=o.pw, ph=o.ph, u=o.u, pal=o.pal;
  c.save();
  c.translate(o.ox,o.oy);
  c.beginPath(); c.rect(0,0,pw,ph); c.clip();
  var v=o.view3;
  if (!v.scale) v.scale=fitScale3(pw,ph);
  var R=v.range, zScale=0.62;
  var cosAz=Math.cos(v.az), sinAz=Math.sin(v.az);
  var cosEl=Math.cos(v.el), sinEl=Math.sin(v.el);
  function proj(x,y,z){
    var x1=x*cosAz-y*sinAz;
    var y1=x*sinAz+y*cosAz;
    var y2=y1*cosEl-z*sinEl;
    var z2=y1*sinEl+z*cosEl;
    return {sx:pw/2+x1*v.scale, sy:ph/2-z2*v.scale, depth:y2};
  }
  if (o.showGrid&&o.gridMode!=="off"&&o.gridI>0){
    c.strokeStyle="rgba("+pal.gridRGB+","+(o.gridI*0.30).toFixed(3)+")";
    c.lineWidth=Math.max(0.6,u); c.beginPath();
    for (var g=-Math.floor(R); g<=Math.floor(R); g++){
      var a=proj(g,-R,0), b=proj(g,R,0);
      c.moveTo(a.sx,a.sy); c.lineTo(b.sx,b.sy);
      a=proj(-R,g,0); b=proj(R,g,0);
      c.moveTo(a.sx,a.sy); c.lineTo(b.sx,b.sy);
    }
    c.stroke();
  }
  var N=state.density, quads=[], vertexMarks=[];
  var visible3=exprs().filter(function(e){return e.visible&&e.ast;});
  visible3.forEach(function(e,idx){
    var st=effectiveStyle(e,idx,o.paletteMode);
    var pts=[], zmin=Infinity, zmax=-Infinity;
    for (var j=0;j<=N;j++){
      pts.push([]);
      for (var i=0;i<=N;i++){
        var x=-R+2*R*i/N, y=-R+2*R*j/N;
        var z=evalAst(e.ast,envFor(x,y));
        if (!isFinite(z)) z=NaN;
        else {
          z=Math.max(-9,Math.min(9,z));
          if (z<zmin)zmin=z; if (z>zmax)zmax=z;
        }
        pts[j].push({x:x,y:y,z:z});
      }
    }
    if (!isFinite(zmin)) return;
    var base=hexRgb(st.color);
    var dark=mixRgb(base,[10,15,35],0.62), light=mixRgb(base,[255,255,255],0.28);
    var wPx=Math.max(0.5,(e.width||2.4)*u*0.45);
    for (j=0;j<N;j++) for (i=0;i<N;i++){
      var p00=pts[j][i],p10=pts[j][i+1],p11=pts[j+1][i+1],p01=pts[j+1][i];
      if ([p00,p10,p11,p01].some(function(p){return !isFinite(p.z);})) continue;
      var corners=[p00,p10,p11,p01].map(function(p){return proj(p.x,p.y,p.z*zScale);});
      var depth=(corners[0].depth+corners[1].depth+corners[2].depth+corners[3].depth)/4;
      var zavg=(p00.z+p10.z+p11.z+p01.z)/4;
      var t=zmax>zmin?(zavg-zmin)/(zmax-zmin):0.5;
      quads.push({corners:corners,depth:depth,
                  fill:rgba(mixRgb(dark,light,t),0.9),
                  stroke:rgba(mixRgb(base,[10,15,35],0.35),0.4),
                  wire:rgba(base,0.75),wPx:wPx,dash:st.dash,u:u});
    }
    if (st.marker&&st.marker!=="none"){
      var stride=Math.max(1,Math.round((e.markerSpacing||64)/22));
      for (j=0;j<=N;j+=stride) for (i=0;i<=N;i+=stride){
        var p=pts[j][i];
        if (!isFinite(p.z)) continue;
        var pr=proj(p.x,p.y,p.z*zScale);
        vertexMarks.push({x:pr.sx,y:pr.sy,depth:pr.depth,type:st.marker,
          size:Math.max(1.6,(e.markerSize||5)*u),color:st.color});
      }
    }
  });
  quads.sort(function(a,b){return a.depth-b.depth;});
  quads.forEach(function(q){
    c.beginPath();
    q.corners.forEach(function(p,i){ i?c.lineTo(p.sx,p.sy):c.moveTo(p.sx,p.sy); });
    c.closePath();
    if (state.fillSurface){
      c.fillStyle=q.fill; c.fill();
      c.setLineDash(dashPattern(q.dash,q.u,q.wPx));
      c.strokeStyle=q.stroke; c.lineWidth=q.wPx; c.stroke();
      c.setLineDash([]);
    } else {
      c.setLineDash(dashPattern(q.dash,q.u,q.wPx));
      c.strokeStyle=q.wire; c.lineWidth=Math.max(0.7,q.wPx*1.6); c.stroke();
      c.setLineDash([]);
    }
  });
  vertexMarks.sort(function(a,b){return a.depth-b.depth;});
  vertexMarks.forEach(function(m){
    drawMarker(c,m.type,m.x,m.y,m.size,m.color,pal.halo);
  });
  if (o.showAxes){
    var axes=[
      {to:[R+0.7,0,0],label:o.axisX||"x",unit:o.unitX||"",color:pal.axis3d[0]},
      {to:[0,R+0.7,0],label:o.axisY||"y",unit:o.unitY||"",color:pal.axis3d[1]},
      {to:[0,0,4.6],label:o.axisZ||"z",unit:o.unitZ||"",color:pal.axis3d[2]}
    ];
    var origin=proj(0,0,0);
    axes.forEach(function(ax,ai){
      var end=proj(ax.to[0],ax.to[1],ax.to[2]*(ai===2?zScale:1));
      c.strokeStyle=ax.color; c.lineWidth=Math.max(1,1.6*u); c.beginPath();
      c.moveTo(origin.sx,origin.sy); c.lineTo(end.sx,end.sy); c.stroke();
      c.lineWidth=Math.max(0.8,1.2*u); c.beginPath();
      var len=ai===2?4:Math.floor(R);
      for (var un=1;un<=len;un++){
        var p=ai===0?proj(un,0,0):ai===1?proj(0,un,0):proj(0,0,un*zScale);
        c.moveTo(p.sx-3*u,p.sy); c.lineTo(p.sx+3*u,p.sy);
      }
      c.stroke();
      drawAxisName(c,ax.label,ax.unit,end.sx,end.sy-2*u,"center","middle",
        {fontAxis:Math.max(11,o.fontAxis),fontFamily:o.fontFamily,
         axisItalic:o.axisItalic!==false,color:ax.color,halo:pal.halo,u:u});
    });
  }
  c.restore();
}

/* ---------- interação ---------- */
var pointers = {}, dragMoved = 0, lastPinch = null;
function canvasPos(ev){
  var r = canvas.getBoundingClientRect();
  return {x:ev.clientX-r.left, y:ev.clientY-r.top};
}
function toWorld(px,py){
  var v=state.view2;
  return {x:v.cx+(px-plotW/2)/v.scale, y:v.cy-(py-plotH/2)/v.scale};
}
canvas.addEventListener("pointerdown",function(ev){
  canvas.setPointerCapture(ev.pointerId);
  pointers[ev.pointerId] = canvasPos(ev);
  dragMoved = 0; lastPinch = null;
  canvas.classList.add("dragging");
});
canvas.addEventListener("pointermove",function(ev){
  var pos = canvasPos(ev);
  if (pointers[ev.pointerId]){
    var prev = pointers[ev.pointerId];
    pointers[ev.pointerId] = pos;
    var ids = Object.keys(pointers);
    if (ids.length===2){
      var a=pointers[ids[0]], b=pointers[ids[1]];
      var dist=Math.hypot(a.x-b.x,a.y-b.y);
      var mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
      if (lastPinch) zoomAt(mid.x,mid.y,dist/lastPinch);
      lastPinch = dist; dragMoved += 10;
    } else if (ids.length===1){
      var dx=pos.x-prev.x, dy=pos.y-prev.y;
      dragMoved += Math.abs(dx)+Math.abs(dy);
      if (state.mode==="2d"){
        state.view2.cx -= dx/state.view2.scale;
        state.view2.cy += dy/state.view2.scale;
      } else {
        state.view3.az += dx*0.008;
        state.view3.el = Math.min(1.45,Math.max(0.12,state.view3.el+dy*0.006));
      }
      state.hover = null;
      requestDraw();
    }
    updateCoords(pos);
    return;
  }
  /* hover (sem arrastar) */
  if (state.mode==="2d" && ev.pointerType==="mouse"){
    updateHover(pos);
    updateCoords(pos);
  }
});
function endPointer(ev){
  var wasDrag = dragMoved > 6;
  delete pointers[ev.pointerId];
  if (!Object.keys(pointers).length){
    canvas.classList.remove("dragging");
    lastPinch = null;
    if (!wasDrag && state.mode==="2d") clickNotable(canvasPos(ev));
  }
}
canvas.addEventListener("pointerup",endPointer);
canvas.addEventListener("pointercancel",endPointer);
canvas.addEventListener("pointerleave",function(){
  state.hover = null;
  document.getElementById("coords").textContent = "";
  requestDraw();
});
canvas.addEventListener("wheel",function(ev){
  ev.preventDefault();
  var pos = canvasPos(ev);
  zoomAt(pos.x,pos.y,Math.exp(-ev.deltaY*0.0016));
},{passive:false});
function zoomAt(px,py,factor){
  if (state.mode==="2d"){
    var v=state.view2;
    var before=toWorld(px,py);
    v.scale=Math.min(4000,Math.max(4,v.scale*factor));
    var after=toWorld(px,py);
    v.cx += before.x-after.x; v.cy += before.y-after.y;
  } else {
    var v3=state.view3;
    if (!v3.scale) v3.scale=fitScale3(plotW,plotH);
    v3.scale=Math.min(400,Math.max(8,v3.scale*factor));
  }
  requestDraw();
}
function updateHover(pos){
  var w=toWorld(pos.x,pos.y), best=null;
  exprs().forEach(function(e){
    if (!e.visible || !e.ast) return;
    var y=evalAst(e.ast,envFor(w.x,0));
    if (!isFinite(y)) return;
    var py=plotH/2-(y-state.view2.cy)*state.view2.scale;
    var d=Math.abs(py-pos.y);
    if (d<26 && (!best || d<best.d))
      best={d:d,x:w.x,y:y,color:e.color,exprId:e.id};
  });
  state.hover = best;
  requestDraw();
}
function clickNotable(pos){
  var v=state.view2, found=null;
  (state._notables||[]).forEach(function(p){
    var px=(p.x-v.cx)*v.scale+plotW/2, py=plotH/2-(p.y-v.cy)*v.scale;
    if (Math.hypot(px-pos.x,py-pos.y)<16) found=p;
  });
  state.pinned = (found && state.pinned!==found) ? found : null;
  requestDraw();
}
function updateCoords(pos){
  var el=document.getElementById("coords");
  if (state.mode==="3d"){ el.textContent="arraste para girar · role para zoom"; return; }
  var w=toWorld(pos.x,pos.y);
  el.textContent="x = "+fmt(w.x)+"   y = "+fmt(w.y);
}

/* =====================================================================
   Janela de exportação: preview fiel ao arquivo final (mesmo renderizador,
   só muda a resolução), controles de estilo por curva, eixos, fundo,
   enquadramento e tamanho.
   ===================================================================== */
var exp = {
  open:false, title:"", axisX:"x", axisY:"y", axisZ:"z",
  unitX:"", unitY:"", unitZ:"", axisItalic:true,
  showLegend:true, legendPos:"tr", legendBorder:true, legendBorderW:1,
  fontFamily:"sans", fontTitlePt:16, fontAxisPt:12, fontTickPt:10, fontLegendPt:10,
  bg:"white", gridMode:"both", gridStyle:"solid", gridI:0.58,
  showAxes:true, showNotable:true,
  axisStyle:"cross", tickDir:"out", tickLen:5,
  logX:false, logY:false,
  xmin:null, xmax:null, ymin:null, ymax:null, stepX:null, stepY:null,
  numFormat:"auto", decimalSep:",", decimals:null,
  paletteMode:"current", journal:"",
  format:"png", sizeMode:"px", widthCm:27.1, heightCm:20.3, dpi:150,
  presetW:1600, presetH:1200, subfig:1,
  margins:{top:0,bottom:22,left:24,right:24},
  annotations:[], fillBetween:{aId:null,bId:null,alpha:0.22},
  quadrant:"all", quadMoved:false,
  view2:{cx:0,cy:0,scale:90},
  view3:{az:-0.65,el:1.02,scale:60,range:5.5},
  _annBoxes:[]
};
var EXPORT_PALETTES = {
  white:{bg:"#ffffff",gridRGB:"100,116,139",axis:"rgba(51,65,85,.85)",
    label:"#475569",text:"#0f172a",card:"#ffffff",halo:"#ffffff",
    legendBg:"rgba(255,255,255,.93)",legendBorder:"rgba(100,116,139,.4)",
    axis3d:["#dc2626","#059669","#2563eb"]},
  dark:{bg:"#0a1120",gridRGB:"100,116,139",axis:"rgba(148,163,184,.85)",
    label:"#94a3b8",text:"#f1f5f9",card:"#0f172a",halo:"#0a1120",
    legendBg:"rgba(15,23,42,.93)",legendBorder:"rgba(100,116,139,.45)",
    axis3d:["#f87171","#34d399","#60a5fa"]},
  transparent:{bg:null,gridRGB:"100,116,139",axis:"rgba(51,65,85,.85)",
    label:"#475569",text:"#0f172a",card:"#ffffff",halo:"rgba(255,255,255,.85)",
    legendBg:"rgba(255,255,255,.85)",legendBorder:"rgba(100,116,139,.4)",
    axis3d:["#dc2626","#059669","#2563eb"]}
};
/* estilos prontos de periódico / modo artigo */
var JOURNAL_STYLES={
  ieee:{label:"IEEE",fontFamily:"serif",fontTitlePt:10,fontAxisPt:9,fontTickPt:8,
    fontLegendPt:8,widthCm:8.9,heightCm:6.7,dpi:600,gridMode:"off",
    axisStyle:"article",tickDir:"in",tickLen:4,legendBorder:true,legendBorderW:0.8,
    decimalSep:".",paletteMode:"current",margins:{top:4,bottom:8,left:8,right:8}},
  nature:{label:"Nature",fontFamily:"sans",fontTitlePt:10,fontAxisPt:8,fontTickPt:7,
    fontLegendPt:7,widthCm:8.9,heightCm:7,dpi:300,gridMode:"off",
    axisStyle:"article",tickDir:"out",tickLen:3.5,legendBorder:false,legendBorderW:0.8,
    decimalSep:".",paletteMode:"okabe",margins:{top:4,bottom:8,left:8,right:8}},
  abnt:{label:"ABNT",fontFamily:"serif",fontTitlePt:12,fontAxisPt:11,fontTickPt:10,
    fontLegendPt:10,widthCm:16,heightCm:11,dpi:300,gridMode:"horizontal",
    gridStyle:"dashed",gridI:0.35,
    axisStyle:"box",tickDir:"out",tickLen:5,legendBorder:true,legendBorderW:0.8,
    decimalSep:",",paletteMode:"current",margins:{top:6,bottom:10,left:10,right:10}},
  artigo:{label:"Artigo",fontFamily:"serif",fontTitlePt:12,fontAxisPt:11,fontTickPt:10,
    fontLegendPt:10,widthCm:12,heightCm:9,dpi:300,gridMode:"off",
    axisStyle:"article",tickDir:"out",tickLen:5,legendBorder:false,legendBorderW:0.8,
    decimalSep:",",paletteMode:"current",margins:{top:6,bottom:10,left:10,right:10}}
};
function cmToPx(cm,dpi){ return Math.round(cm/2.54*dpi); }
function physWidthCm(){ return exp.widthCm; }
function physHeightCm(){ return exp.heightCm; }
function effectiveDpi(){
  return Math.round(exp.presetW/(exp.widthCm/2.54));
}
function fontPx(pt,W){
  var dpiEff=W/(physWidthCm()/2.54);
  return pt*dpiEff/72;
}
/* Cada estilo (IEEE, Nature, ABNT, Artigo e o personalizado, journal="")
   guarda a própria configuração: ao sair de um estilo, um snapshot da
   configuração inteira é guardado; ao voltar, ele é restaurado exatamente
   como estava. Só na primeira vez num estilo os padrões dele são aplicados.
   Os snapshots vivem em localStorage, numa chave própria ao lado da dos
   presets salvos pelo usuário — trocar de estilo nunca mexe nos presets. */
var EXPORT_STYLE_SNAPSHOTS_KEY="paperdash-graficos-export-style-snapshots-v1";
function loadStyleSnapshots(){
  try {
    var raw=window.localStorage.getItem(EXPORT_STYLE_SNAPSHOTS_KEY);
    var data=raw?JSON.parse(raw):null;
    if (!data||typeof data!=="object") return {active:"",snapshots:{}};
    var snapshots={};
    ["","ieee","nature","abnt","artigo"].forEach(function(k){
      var cfg=data.snapshots&&data.snapshots[k];
      if (cfg&&typeof cfg==="object"&&!Array.isArray(cfg)) snapshots[k]=cfg;
    });
    var active=(typeof data.active==="string"&&snapshots[data.active])?
      data.active:"";
    return {active:active,snapshots:snapshots};
  } catch (e){ return {active:"",snapshots:{}}; }
}
var styleState=loadStyleSnapshots();
var styleSnapshots=styleState.snapshots;
function persistStyleSnapshots(){
  try {
    window.localStorage.setItem(EXPORT_STYLE_SNAPSHOTS_KEY,
      JSON.stringify({active:exp.journal,snapshots:styleSnapshots}));
  } catch (e){ /* sem armazenamento: os snapshots valem só nesta sessão */ }
}
/* guarda a configuração atual como a do estilo ativo */
function snapshotCurrentStyle(){
  styleSnapshots[exp.journal]=captureExportConfig();
  persistStyleSnapshots();
}
var styleSnapshotTimer=null;
/* ajustes no estilo ativo também são guardados (com atraso curto), para
   sobreviverem a recarregar a página mesmo sem trocar de estilo ou fechar */
function scheduleStyleSnapshot(){
  if (!exp.open) return;
  clearTimeout(styleSnapshotTimer);
  styleSnapshotTimer=setTimeout(function(){
    if (exp.open) snapshotCurrentStyle();
  },500);
}
/* ao recarregar, volta ao estilo que estava ativo, com a configuração dele */
function restoreActiveStyleSnapshot(){
  var cfg=styleSnapshots[styleState.active];
  if (!cfg) return;
  var copy=JSON.parse(JSON.stringify(cfg));
  copy.mode=state.mode; /* restaurar estilo não muda 2D/3D */
  copy.journal=styleState.active;
  applyExportConfig(copy);
}
function applyJournal(name){
  /* clicar no estilo ativo volta ao personalizado (journal="") */
  var target=(name===exp.journal)?"":name;
  if (target&&!JOURNAL_STYLES[target]) return;
  if (target===exp.journal) return;
  /* antes de sair, guarda a configuração do estilo atual: ela não é
     apagada e reaparece ao voltar para ele */
  snapshotCurrentStyle();
  var saved=styleSnapshots[target];
  if (saved){
    var cfg=JSON.parse(JSON.stringify(saved));
    cfg.mode=state.mode; /* trocar de estilo não muda 2D/3D */
    cfg.journal=target;
    applyExportConfig(cfg);
    persistStyleSnapshots();
    toast(target?"Estilo "+JOURNAL_STYLES[target].label+" restaurado."
                :"Estilo personalizado restaurado.");
    return;
  }
  if (!target){
    /* sem snapshot personalizado: mantém a configuração atual, só sai
       do estilo, e ela passa a ser a do personalizado */
    exp.journal="";
    snapshotCurrentStyle();
    syncExportControls();
    requestPreview();
    toast("Estilo personalizado.");
    return;
  }
  var st=JOURNAL_STYLES[target];
  var oldL=exportLayout(exp.presetW,exp.presetH);
  exp.journal=target;
  exp.title="";
  document.getElementById("graphTitle").value="";
  exp.bg="white";
  exp.showLegend=true;
  exp.showNotable=false;
  exp.fontFamily=st.fontFamily;
  exp.fontTitlePt=st.fontTitlePt; exp.fontAxisPt=st.fontAxisPt;
  exp.fontTickPt=st.fontTickPt; exp.fontLegendPt=st.fontLegendPt;
  exp.gridMode=st.gridMode;
  exp.gridStyle=st.gridStyle||"solid";
  if (typeof st.gridI==="number") exp.gridI=st.gridI;
  exp.axisStyle=st.axisStyle; exp.tickDir=st.tickDir; exp.tickLen=st.tickLen;
  exp.legendBorder=st.legendBorder; exp.legendBorderW=st.legendBorderW;
  exp.decimalSep=st.decimalSep; exp.paletteMode=st.paletteMode;
  exp.margins={top:st.margins.top,bottom:st.margins.bottom,
               left:st.margins.left,right:st.margins.right};
  exp.sizeMode="cm";
  exp.widthCm=st.widthCm; exp.heightCm=st.heightCm; exp.dpi=st.dpi;
  exp.presetW=cmToPx(st.widthCm,st.dpi);
  exp.presetH=cmToPx(st.heightCm,st.dpi);
  var newL=exportLayout(exp.presetW,exp.presetH);
  exp.view2.scale*=newL.pw/Math.max(50,oldL.pw);
  exp.view3.scale*=Math.min(newL.pw,newL.ph)/Math.max(50,Math.min(oldL.pw,oldL.ph));
  reframeQuadrantIfActive();
  syncExportControls();
  sizePreview();
  requestPreview();
  /* os padrões recém-aplicados viram a configuração guardada deste estilo */
  snapshotCurrentStyle();
  toast("Estilo "+st.label+" aplicado.");
}
function legendEntries(){
  var prefix=state.mode==="2d"?"y = ":"z = ";
  return exprs().filter(function(e){return e.visible&&e.ast;})
    .map(function(e,i){
      return {expr:e,style:effectiveStyle(e,i,exp.paletteMode),
              label:(e.legendLabel&&e.legendLabel.trim())?e.legendLabel.trim():prefix+e.text};
    });
}
function exportLayout(W,H){
  var u=W/1000;
  var fontLegend=fontPx(exp.fontLegendPt,W);
  var fontTick=fontPx(exp.fontTickPt,W);
  var fontAxis=fontPx(exp.fontAxisPt,W);
  var fontTitle=fontPx(exp.fontTitlePt,W);
  var titleH=exp.title.trim()?fontTitle+20*u:10*u;
  var m=exp.margins;
  var axisStyle=exp.axisStyle;
  if ((exp.logX||exp.logY)&&axisStyle==="cross") axisStyle="article";
  var padL=0,padB=0;
  if (state.mode==="2d"&&axisStyle!=="cross"){
    var tickOut=(exp.tickDir==="out"||exp.tickDir==="both")?exp.tickLen*u:0;
    padL=tickOut+6*u+fontTick*3.4+((exp.axisY||exp.unitY)?fontAxis*1.5:fontAxis*0.4);
    padB=tickOut+4*u+fontTick*1.25+((exp.axisX||exp.unitX)?fontAxis*1.55:fontAxis*0.3);
  }
  var entries=legendEntries();
  var legendOutsideH=0;
  var ox=m.left*u+padL;
  var pw=W-ox-m.right*u;
  if (exp.showLegend&&exp.legendPos==="outside"&&entries.length){
    var rowW=0, rows=1;
    entries.forEach(function(en){
      var w=46*u+en.label.length*fontLegend*0.56+22*u;
      if (rowW>0&&rowW+w>pw){ rows++; rowW=w; } else rowW+=w;
    });
    legendOutsideH=rows*(fontLegend+16*u)+8*u;
  }
  var oy=titleH+m.top*u;
  var ph=H-oy-m.bottom*u-padB-legendOutsideH;
  return {u:u,titleH:titleH,ox:ox,oy:oy,pw:Math.max(60,pw),ph:Math.max(60,ph),
    padL:padL,padB:padB,legendOutsideH:legendOutsideH,
    fontTick:fontTick,fontAxis:fontAxis,fontTitle:fontTitle,fontLegend:fontLegend};
}
function truncateText(c,text,maxW){
  if (c.measureText(text).width<=maxW) return text;
  while (text.length>1&&c.measureText(text+"…").width>maxW)
    text=text.slice(0,-1);
  return text+"…";
}
function drawLegendSample(c,en,x,y,u){
  var e=en.expr, st=en.style;
  var wPx=Math.max(0.8,(e.width||2.4)*u);
  c.strokeStyle=st.color; c.lineWidth=wPx; c.lineCap="round";
  c.setLineDash(dashPattern(st.dash,u,wPx));
  c.beginPath(); c.moveTo(x,y); c.lineTo(x+30*u,y); c.stroke();
  c.setLineDash([]);
  if (st.marker&&st.marker!=="none")
    drawMarker(c,st.marker,x+15*u,y,Math.max(1.8,(e.markerSize||5)*u*0.85),st.color,null);
}
function drawExportLegend(c,W,H,L,pal){
  var entries=legendEntries(), u=L.u;
  if (!entries.length) return;
  c.font="500 "+L.fontLegend+"px "+fontStack(exp.fontFamily);
  c.textBaseline="middle"; c.textAlign="left";
  var rowH=L.fontLegend+13*u;
  if (exp.legendPos==="outside"){
    var widths=entries.map(function(en){
      return 40*u+c.measureText(en.label).width+24*u;
    });
    var rows=[[]], rowW=0, avail=L.pw;
    entries.forEach(function(en,i){
      if (rowW>0&&rowW+widths[i]>avail){ rows.push([]); rowW=0; }
      rows[rows.length-1].push(i); rowW+=widths[i];
    });
    rows.forEach(function(row,r){
      var total=row.reduce(function(a,i){return a+widths[i];},0)-24*u;
      var x=L.ox+(L.pw-total)/2;
      var y=L.oy+L.ph+L.padB+16*u+r*rowH+rowH/2-6*u;
      row.forEach(function(i){
        drawLegendSample(c,entries[i],x,y,u);
        c.fillStyle=pal.text;
        c.font="500 "+L.fontLegend+"px "+fontStack(exp.fontFamily);
        c.textAlign="left"; c.textBaseline="middle";
        c.fillText(entries[i].label,x+40*u,y+1);
        x+=widths[i];
      });
    });
    return;
  }
  var maxText=0;
  entries.forEach(function(en){
    maxText=Math.max(maxText,c.measureText(en.label).width);
  });
  var pad=13*u;
  var boxW=Math.min(L.pw-20*u,pad*2+44*u+maxText);
  var boxH=pad*2+entries.length*rowH-rowH+L.fontLegend+4*u;
  var inset=14*u, bx, by;
  if (exp.legendPos==="tl"){ bx=L.ox+inset; by=L.oy+inset; }
  else if (exp.legendPos==="bl"){ bx=L.ox+inset; by=L.oy+L.ph-inset-boxH; }
  else if (exp.legendPos==="br"){ bx=L.ox+L.pw-inset-boxW; by=L.oy+L.ph-inset-boxH; }
  else { bx=L.ox+L.pw-inset-boxW; by=L.oy+inset; }
  if (exp.legendBorder){
    c.beginPath();
    if (c.roundRect) c.roundRect(bx,by,boxW,boxH,10*u); else c.rect(bx,by,boxW,boxH);
    c.fillStyle=pal.legendBg; c.fill();
    c.strokeStyle=pal.legendBorder;
    c.lineWidth=Math.max(0.5,exp.legendBorderW*u); c.stroke();
  }
  entries.forEach(function(en,i){
    var y=by+pad+L.fontLegend/2+i*rowH;
    drawLegendSample(c,en,bx+pad,y,u);
    c.fillStyle=pal.text;
    c.font="500 "+L.fontLegend+"px "+fontStack(exp.fontFamily);
    c.textAlign="left"; c.textBaseline="middle";
    c.fillText(truncateText(c,en.label,boxW-pad*2-40*u),bx+pad+40*u,y+1);
  });
}
function exportOptsBase(L,pal,ratio){
  return {pal:pal,u:L.u,fontTick:L.fontTick,fontAxis:L.fontAxis,
    fontFamily:exp.fontFamily,axisItalic:exp.axisItalic,
    showGrid:exp.gridMode!=="off",gridMode:exp.gridMode,gridStyle:exp.gridStyle,
    gridI:exp.gridI,showAxes:exp.showAxes,
    showNotable:exp.showNotable&&state.mode==="2d",
    axisStyle:exp.axisStyle,tickDir:exp.tickDir,tickLen:exp.tickLen,
    logX:exp.logX,logY:exp.logY,
    xmin:exp.xmin,xmax:exp.xmax,ymin:exp.ymin,ymax:exp.ymax,
    stepX:exp.stepX,stepY:exp.stepY,
    numCfg:{numFormat:exp.numFormat,decimalSep:exp.decimalSep,decimals:exp.decimals},
    axisX:exp.axisX.trim(),axisY:exp.axisY.trim(),axisZ:exp.axisZ.trim(),
    unitX:exp.unitX.trim(),unitY:exp.unitY.trim(),unitZ:exp.unitZ.trim(),
    paletteMode:exp.paletteMode,isExport:true,
    annotations:exp.annotations,fillBetween:exp.fillBetween,
    view3:{az:exp.view3.az,el:exp.view3.el,range:exp.view3.range,
           scale:exp.view3.scale*ratio}};
}
function renderExport(c,W,H){
  var pal=EXPORT_PALETTES[exp.bg];
  c.clearRect(0,0,W,H);
  if (pal.bg){ c.fillStyle=pal.bg; c.fillRect(0,0,W,H); }
  var L=exportLayout(W,H), ratio=W/exp.presetW;
  exp._annBoxes=[];
  if (exp.title.trim()){
    c.font="700 "+L.fontTitle+"px "+fontStack(exp.fontFamily);
    c.fillStyle=pal.text; c.textAlign="center"; c.textBaseline="middle";
    c.fillText(truncateText(c,exp.title.trim(),W-48*L.u),W/2,L.titleH/2+2*L.u);
  }
  var base=exportOptsBase(L,pal,ratio);
  if (state.mode==="3d"){
    var o3=Object.assign({},base,{ox:L.ox,oy:L.oy,pw:L.pw,ph:L.ph,
      view:{cx:0,cy:0,scale:1}});
    render3d(c,W,H,o3);
  } else if (exp.subfig>1){
    var panels=exp.subfig, cols=2, rows=panels/2;
    var gapX=36*L.u, gapY=34*L.u;
    var cellW=(L.pw+L.padL-gapX*(cols-1))/cols;
    var cellH=(L.ph+L.padB-gapY*(rows-1))/rows;
    var visible=exprs().filter(function(e){return e.visible&&e.ast;});
    var letters=["(a)","(b)","(c)","(d)"];
    /* todos os painéis com o mesmo intervalo da figura única */
    var d0=domainFor({cx:exp.view2.cx,cy:exp.view2.cy,
      scale:exp.view2.scale*ratio},L.pw,L.ph,exp);
    for (var i=0;i<panels;i++){
      var col=i%cols, row=Math.floor(i/cols);
      var cellOx=L.ox-L.padL+col*(cellW+gapX);
      var cellOy=L.oy+row*(cellH+gapY);
      var plotPw=Math.max(50,cellW-L.padL);
      var plotPh=Math.max(50,cellH-L.padB);
      var op=Object.assign({},base,{
        ox:cellOx+L.padL,oy:cellOy,pw:plotPw,ph:plotPh,
        padL:L.padL,padB:L.padB,padR:0,padT:0,
        onlyId:visible[i]?visible[i].id:-1,
        panelLetter:letters[i],
        xmin:d0.x0,xmax:d0.x1,ymin:d0.y0,ymax:d0.y1,
        view:{cx:exp.view2.cx,cy:exp.view2.cy,
              scale:exp.view2.scale*ratio*(plotPw/L.pw)}});
      render2d(c,W,H,false,op);
    }
  } else {
    var o=Object.assign({},base,{ox:L.ox,oy:L.oy,pw:L.pw,ph:L.ph,
      padL:L.padL,padB:L.padB,padR:exp.margins.right*L.u,padT:L.oy,
      annBoxes:exp._annBoxes,
      view:{cx:exp.view2.cx,cy:exp.view2.cy,scale:exp.view2.scale*ratio}});
    render2d(c,W,H,false,o);
  }
  if (exp.showLegend) drawExportLegend(c,W,H,L,pal);
}
function getExpDomain(){
  var L=exportLayout(exp.presetW,exp.presetH);
  return {L:L,d:domainFor(exp.view2,L.pw,L.ph,exp)};
}

/* ---------- gravador vetorial: mesmo desenho vira SVG e PDF ---------- */
function parseColor(str){
  if (!str) return {r:0,g:0,b:0,a:1};
  str=String(str).trim();
  var m=str.match(/^#([0-9a-fA-F]{6})$/);
  if (m) return {r:parseInt(m[1].slice(0,2),16),g:parseInt(m[1].slice(2,4),16),
                 b:parseInt(m[1].slice(4,6),16),a:1};
  m=str.match(/^#([0-9a-fA-F]{3})$/);
  if (m) return {r:parseInt(m[1][0]+m[1][0],16),g:parseInt(m[1][1]+m[1][1],16),
                 b:parseInt(m[1][2]+m[1][2],16),a:1};
  m=str.match(/^rgba?\(([^)]+)\)$/);
  if (m){
    var p=m[1].split(",").map(function(s){return parseFloat(s);});
    return {r:p[0]||0,g:p[1]||0,b:p[2]||0,a:(p.length>3?p[3]:1)};
  }
  if (str==="white") return {r:255,g:255,b:255,a:1};
  if (str==="black") return {r:0,g:0,b:0,a:1};
  if (str==="transparent") return {r:0,g:0,b:0,a:0};
  return {r:0,g:0,b:0,a:1};
}
function colorHex(col){
  function h(v){ v=Math.max(0,Math.min(255,Math.round(v)));
    return (v<16?"0":"")+v.toString(16); }
  return "#"+h(col.r)+h(col.g)+h(col.b);
}
var _measureCtx=null;
function measureWithFont(font,text){
  if (!_measureCtx) _measureCtx=document.createElement("canvas").getContext("2d");
  _measureCtx.font=font;
  return _measureCtx.measureText(text).width;
}
function matMul(m,t){
  return [m[0]*t[0]+m[2]*t[1], m[1]*t[0]+m[3]*t[1],
          m[0]*t[2]+m[2]*t[3], m[1]*t[2]+m[3]*t[3],
          m[0]*t[4]+m[2]*t[5]+m[4], m[1]*t[4]+m[3]*t[5]+m[5]];
}
function createRecorder(W,H){
  var ops=[];
  var state={m:[1,0,0,1,0,0],clip:null};
  var stack=[];
  var rec={ops:ops,W:W,H:H,
    fillStyle:"#000",strokeStyle:"#000",lineWidth:1,lineCap:"butt",
    lineJoin:"miter",font:"10px sans-serif",textAlign:"left",
    textBaseline:"alphabetic",globalAlpha:1,_dash:[]};
  var path=[];
  function pt(x,y){
    var m=state.m;
    return [m[0]*x+m[2]*y+m[4], m[1]*x+m[3]*y+m[5]];
  }
  function snapshot(){
    return {m:state.m.slice(),clip:state.clip,
      fillStyle:rec.fillStyle,strokeStyle:rec.strokeStyle,
      lineWidth:rec.lineWidth,lineCap:rec.lineCap,lineJoin:rec.lineJoin,
      font:rec.font,textAlign:rec.textAlign,textBaseline:rec.textBaseline,
      globalAlpha:rec.globalAlpha,dash:rec._dash.slice()};
  }
  rec.save=function(){ stack.push(snapshot()); };
  rec.restore=function(){
    var s=stack.pop(); if (!s) return;
    state.m=s.m; state.clip=s.clip;
    rec.fillStyle=s.fillStyle; rec.strokeStyle=s.strokeStyle;
    rec.lineWidth=s.lineWidth; rec.lineCap=s.lineCap; rec.lineJoin=s.lineJoin;
    rec.font=s.font; rec.textAlign=s.textAlign; rec.textBaseline=s.textBaseline;
    rec.globalAlpha=s.globalAlpha; rec._dash=s.dash;
  };
  rec.translate=function(x,y){ state.m=matMul(state.m,[1,0,0,1,x,y]); };
  rec.rotate=function(a){
    var cos=Math.cos(a),sin=Math.sin(a);
    state.m=matMul(state.m,[cos,sin,-sin,cos,0,0]);
  };
  rec.scale=function(x,y){ state.m=matMul(state.m,[x,0,0,y,0,0]); };
  rec.setTransform=function(a,b,c2,d,e,f){ state.m=[a,b,c2,d,e,f]; };
  rec.beginPath=function(){ path=[]; };
  rec.moveTo=function(x,y){ var p=pt(x,y); path.push(["M",p[0],p[1]]); };
  rec.lineTo=function(x,y){ var p=pt(x,y); path.push(["L",p[0],p[1]]); };
  rec.closePath=function(){ path.push(["Z"]); };
  rec.rect=function(x,y,w,h){
    rec.moveTo(x,y); rec.lineTo(x+w,y); rec.lineTo(x+w,y+h);
    rec.lineTo(x,y+h); rec.closePath();
  };
  rec.roundRect=function(x,y,w,h,r){
    r=Math.min(r,w/2,h/2);
    rec.moveTo(x+r,y);
    rec.lineTo(x+w-r,y); rec.arc(x+w-r,y+r,r,-Math.PI/2,0);
    rec.lineTo(x+w,y+h-r); rec.arc(x+w-r,y+h-r,r,0,Math.PI/2);
    rec.lineTo(x+r,y+h); rec.arc(x+r,y+h-r,r,Math.PI/2,Math.PI);
    rec.lineTo(x,y+r); rec.arc(x+r,y+r,r,Math.PI,Math.PI*1.5);
    rec.closePath();
  };
  rec.arc=function(x,y,r,a0,a1){
    var steps=Math.max(10,Math.ceil(Math.abs(a1-a0)/0.22));
    for (var i=0;i<=steps;i++){
      var a=a0+(a1-a0)*i/steps;
      var px2=x+Math.cos(a)*r, py2=y+Math.sin(a)*r;
      if (i===0&&!path.length) rec.moveTo(px2,py2);
      else rec.lineTo(px2,py2);
    }
  };
  rec.clip=function(){ state.clip=path.slice(); };
  rec.setLineDash=function(d){ rec._dash=d?d.slice():[]; };
  rec.getLineDash=function(){ return rec._dash.slice(); };
  function pushPath(kind){
    if (!path.length) return;
    ops.push({type:"path",kind:kind,path:path.slice(),
      fill:rec.fillStyle,stroke:rec.strokeStyle,lineWidth:rec.lineWidth,
      lineCap:rec.lineCap,lineJoin:rec.lineJoin,dash:rec._dash.slice(),
      alpha:rec.globalAlpha,clip:state.clip});
  }
  rec.fill=function(){ pushPath("fill"); };
  rec.stroke=function(){ pushPath("stroke"); };
  rec.fillRect=function(x,y,w,h){
    var saved=path; path=[];
    rec.rect(x,y,w,h); pushPath("fill"); path=saved;
  };
  rec.clearRect=function(){};
  rec.measureText=function(text){
    return {width:measureWithFont(rec.font,String(text))};
  };
  function pushText(kind,text,x,y){
    ops.push({type:"text",kind:kind,text:String(text),x:x,y:y,
      m:state.m.slice(),font:rec.font,align:rec.textAlign,
      baseline:rec.textBaseline,fill:rec.fillStyle,stroke:rec.strokeStyle,
      lineWidth:rec.lineWidth,alpha:rec.globalAlpha,clip:state.clip});
  }
  rec.fillText=function(text,x,y){ pushText("fill",text,x,y); };
  rec.strokeText=function(text,x,y){ pushText("stroke",text,x,y); };
  return rec;
}
function parseFont(font){
  var m=String(font).match(/^(italic\s+|oblique\s+)?(?:(\d+|bold|normal)\s+)?([\d.]+)px\s+(.+)$/);
  if (!m) return {italic:false,weight:400,size:12,family:"sans-serif"};
  var w=m[2]==="bold"?700:(m[2]&&/^\d+$/.test(m[2])?+m[2]:400);
  return {italic:!!m[1],weight:w,size:parseFloat(m[3]),family:m[4]};
}
function pathToSvgD(path){
  return path.map(function(cmd){
    if (cmd[0]==="Z") return "Z";
    return cmd[0]+cmd[1].toFixed(2)+" "+cmd[2].toFixed(2);
  }).join("");
}
function renderToRecorder(){
  var rec=createRecorder(exp.presetW,exp.presetH);
  renderExport(rec,exp.presetW,exp.presetH);
  return rec;
}
function buildSVG(){
  var rec=renderToRecorder();
  var W=exp.presetW,H=exp.presetH;
  var clipIds={}, clips=[];
  function clipId(clip){
    if (!clip) return null;
    var key=pathToSvgD(clip);
    if (!(key in clipIds)){
      clipIds[key]="clip"+clips.length;
      clips.push({id:clipIds[key],d:key});
    }
    return clipIds[key];
  }
  var body=rec.ops.map(function(op){
    var cid=clipId(op.clip);
    var clipAttr=cid?' clip-path="url(#'+cid+')"':"";
    if (op.type==="path"){
      var attrs='d="'+pathToSvgD(op.path)+'"'+clipAttr;
      if (op.kind==="fill"){
        var col=parseColor(op.fill);
        attrs+=' fill="'+colorHex(col)+'"';
        var a=col.a*op.alpha;
        if (a<1) attrs+=' fill-opacity="'+a.toFixed(3)+'"';
        attrs+=' stroke="none"';
      } else {
        var scol=parseColor(op.stroke);
        attrs+=' fill="none" stroke="'+colorHex(scol)+'"'+
          ' stroke-width="'+op.lineWidth.toFixed(2)+'"'+
          ' stroke-linecap="'+op.lineCap+'" stroke-linejoin="'+op.lineJoin+'"';
        var sa=scol.a*op.alpha;
        if (sa<1) attrs+=' stroke-opacity="'+sa.toFixed(3)+'"';
        if (op.dash&&op.dash.length)
          attrs+=' stroke-dasharray="'+op.dash.map(function(v){
            return Math.max(0.1,v).toFixed(2);}).join(" ")+'"';
      }
      return "<path "+attrs+"/>";
    }
    var f=parseFont(op.font);
    var m=matMul(op.m,[1,0,0,1,op.x,op.y]);
    var anchor=op.align==="center"?"middle":op.align==="right"?"end":"start";
    var baseline=op.baseline==="middle"?"central":
      op.baseline==="top"?"hanging":"alphabetic";
    var dy=op.baseline==="bottom"?' dy="-0.18em"':"";
    var col2=parseColor(op.kind==="fill"?op.fill:op.stroke);
    var paint=op.kind==="fill"
      ?'fill="'+colorHex(col2)+'"'
      :'fill="none" stroke="'+colorHex(col2)+'" stroke-width="'+
        op.lineWidth.toFixed(2)+'" stroke-linejoin="round"';
    var alpha=col2.a*op.alpha;
    var opAttr=alpha<1?' opacity="'+alpha.toFixed(3)+'"':"";
    return '<text transform="matrix('+m.map(function(v){
        return v.toFixed(4);}).join(" ")+')"'+clipAttr+
      ' font-family="'+esc(f.family.replace(/"/g,"'"))+'"'+
      ' font-size="'+f.size.toFixed(2)+'"'+
      (f.weight>=600?' font-weight="'+f.weight+'"':"")+
      (f.italic?' font-style="italic"':"")+
      ' text-anchor="'+anchor+'" dominant-baseline="'+baseline+'"'+dy+
      " "+paint+opAttr+">"+esc(op.text)+"</text>";
  }).join("\n");
  var defs=clips.length?"<defs>"+clips.map(function(cl){
    return '<clipPath id="'+cl.id+'"><path d="'+cl.d+'"/></clipPath>';
  }).join("")+"</defs>":"";
  var sizeAttrs=exp.sizeMode==="cm"
    ?' width="'+exp.widthCm+'cm" height="'+exp.heightCm+'cm"'
    :' width="'+W+'" height="'+H+'"';
  return '<?xml version="1.0" encoding="UTF-8"?>\n'+
    '<svg xmlns="http://www.w3.org/2000/svg"'+sizeAttrs+
    ' viewBox="0 0 '+W+" "+H+'">\n'+defs+"\n"+body+"\n</svg>\n";
}
/* texto para PDF (WinAnsi): acentos latinos ficam, resto vira equivalente */
function pdfText(str){
  var supMap={"⁰":"0","¹":"1","²":"2","³":"3","⁴":"4","⁵":"5","⁶":"6",
              "⁷":"7","⁸":"8","⁹":"9","⁻":"-"};
  var out="", i=0;
  str=String(str);
  while (i<str.length){
    var ch=str[i];
    if (supMap[ch]!==undefined){
      var sup="";
      while (i<str.length&&supMap[str[i]]!==undefined){ sup+=supMap[str[i]]; i++; }
      out+="^"+sup; continue;
    }
    if (ch==="−"||ch==="–") out+="-";
    else if (ch==="—") out+="--";
    else if (ch==="∞") out+="inf";
    else if (ch==="π") out+="pi";
    else if (ch==="θ") out+="theta";
    else if (ch==="≤") out+="<=";
    else if (ch==="≥") out+=">=";
    else if (ch==="→") out+="->";
    else if (ch==="…") out+="...";
    else if (ch.charCodeAt(0)<=255) out+=ch;
    else out+="?";
    i++;
  }
  return out.replace(/\\/g,"\\\\").replace(/\(/g,"\\(").replace(/\)/g,"\\)");
}
function pdfFontName(family,italic,bold){
  var serif=/Times|Liberation Serif|serif/i.test(family)&&!/sans-serif/i.test(family);
  var mono=/Mono|Courier|monospace/i.test(family);
  if (mono) return "Courier"+(bold&&italic?"-BoldOblique":bold?"-Bold":italic?"-Oblique":"");
  if (serif) return "Times"+(bold&&italic?"-BoldItalic":bold?"-Bold":italic?"-Italic":"-Roman");
  return "Helvetica"+(bold&&italic?"-BoldOblique":bold?"-Bold":italic?"-Oblique":"");
}
function buildPDF(){
  var rec=renderToRecorder();
  var W=exp.presetW,H=exp.presetH;
  var pageW=physWidthCm()/2.54*72, pageH=physHeightCm()/2.54*72;
  var k=pageW/W;
  function X(x){ return (x*k).toFixed(2); }
  function Y(y){ return (pageH-y*k).toFixed(2); }
  var fonts={}, fontList=[];
  function fontRef(name){
    if (!(name in fonts)){ fonts[name]="F"+(fontList.length+1); fontList.push(name); }
    return fonts[name];
  }
  var alphas={}, alphaList=[];
  function alphaRef(a){
    a=Math.round(a*1000)/1000;
    if (a>=1) return null;
    if (!(a in alphas)){ alphas[a]="GS"+(alphaList.length+1); alphaList.push(a); }
    return alphas[a];
  }
  function pathCmds(path){
    return path.map(function(cmd){
      if (cmd[0]==="Z") return "h";
      return X(cmd[1])+" "+Y(cmd[2])+" "+(cmd[0]==="M"?"m":"l");
    }).join("\n");
  }
  var capCode={butt:0,round:1,square:2}, joinCode={miter:0,round:1,bevel:2};
  var content=rec.ops.map(function(op){
    var lines=[];
    if (op.clip) lines.push("q",pathCmds(op.clip),"W n");
    if (op.type==="path"){
      var col=parseColor(op.kind==="fill"?op.fill:op.stroke);
      var gs=alphaRef(col.a*op.alpha);
      if (gs) lines.push("/"+gs+" gs");
      if (op.kind==="fill"){
        lines.push((col.r/255).toFixed(4)+" "+(col.g/255).toFixed(4)+" "+
                   (col.b/255).toFixed(4)+" rg");
        lines.push(pathCmds(op.path),"f");
      } else {
        lines.push((col.r/255).toFixed(4)+" "+(col.g/255).toFixed(4)+" "+
                   (col.b/255).toFixed(4)+" RG");
        lines.push((op.lineWidth*k).toFixed(2)+" w");
        lines.push((capCode[op.lineCap]||0)+" J");
        lines.push((joinCode[op.lineJoin]||0)+" j");
        if (op.dash&&op.dash.length)
          lines.push("["+op.dash.map(function(v){
            return Math.max(0.1,v*k).toFixed(2);}).join(" ")+"] 0 d");
        else lines.push("[] 0 d");
        lines.push(pathCmds(op.path),"S");
      }
    } else {
      var f=parseFont(op.font);
      var col2=parseColor(op.kind==="fill"?op.fill:op.stroke);
      var gs2=alphaRef(col2.a*op.alpha);
      if (gs2) lines.push("/"+gs2+" gs");
      var sizePt=f.size*k;
      var textW=measureWithFont(op.font,op.text);
      var startX=op.x-(op.align==="center"?textW/2:op.align==="right"?textW:0);
      var baseY=op.y+(op.baseline==="top"?f.size*0.8:
        op.baseline==="middle"?f.size*0.35:
        op.baseline==="bottom"?-f.size*0.18:0);
      var m=op.m;
      var px2=m[0]*startX+m[2]*baseY+m[4];
      var py2=m[1]*startX+m[3]*baseY+m[5];
      var ref=fontRef(pdfFontName(f.family,f.italic,f.weight>=600));
      lines.push("BT");
      lines.push("/"+ref+" "+sizePt.toFixed(2)+" Tf");
      if (op.kind==="fill"){
        lines.push((col2.r/255).toFixed(4)+" "+(col2.g/255).toFixed(4)+" "+
                   (col2.b/255).toFixed(4)+" rg");
        lines.push("0 Tr");
      } else {
        lines.push((col2.r/255).toFixed(4)+" "+(col2.g/255).toFixed(4)+" "+
                   (col2.b/255).toFixed(4)+" RG");
        lines.push((op.lineWidth*k).toFixed(2)+" w");
        lines.push("1 Tr");
      }
      lines.push(m[0].toFixed(4)+" "+(-m[1]).toFixed(4)+" "+
                 (-m[2]).toFixed(4)+" "+m[3].toFixed(4)+" "+
                 X(px2)+" "+Y(py2)+" Tm");
      lines.push("("+pdfText(op.text)+") Tj");
      lines.push("ET");
    }
    if (op.clip) lines.push("Q");
    return lines.join("\n");
  }).join("\n");
  var objects=[];
  function addObject(body){ objects.push(body); return objects.length; }
  var contentId=addObject("<< /Length "+content.length+" >>\nstream\n"+content+"\nendstream");
  var fontIds=fontList.map(function(name){
    return addObject("<< /Type /Font /Subtype /Type1 /BaseFont /"+name+
                     " /Encoding /WinAnsiEncoding >>");
  });
  var gsIds=alphaList.map(function(a){
    return addObject("<< /Type /ExtGState /CA "+a+" /ca "+a+" >>");
  });
  var fontDict=fontList.map(function(name,i){
    return "/"+fonts[name]+" "+fontIds[i]+" 0 R";
  }).join(" ");
  var gsDict=alphaList.map(function(a,i){
    return "/"+alphas[a]+" "+gsIds[i]+" 0 R";
  }).join(" ");
  var resources="<< /Font << "+fontDict+" >>"+
    (gsDict?" /ExtGState << "+gsDict+" >>":"")+" >>";
  var pagesId=objects.length+2;
  var pageId=addObject("<< /Type /Page /Parent "+pagesId+" 0 R "+
    "/MediaBox [0 0 "+pageW.toFixed(2)+" "+pageH.toFixed(2)+"] "+
    "/Contents "+contentId+" 0 R /Resources "+resources+" >>");
  addObject("<< /Type /Pages /Kids ["+pageId+" 0 R] /Count 1 >>");
  var catalogId=addObject("<< /Type /Catalog /Pages "+pagesId+" 0 R >>");
  var pdf="%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  var offsets=[];
  objects.forEach(function(body,i){
    offsets.push(pdf.length);
    pdf+=(i+1)+" 0 obj\n"+body+"\nendobj\n";
  });
  var xrefPos=pdf.length;
  pdf+="xref\n0 "+(objects.length+1)+"\n0000000000 65535 f \n";
  offsets.forEach(function(off){
    var s=String(off);
    while (s.length<10) s="0"+s;
    pdf+=s+" 00000 n \n";
  });
  pdf+="trailer\n<< /Size "+(objects.length+1)+" /Root "+catalogId+" 0 R >>\n"+
       "startxref\n"+xrefPos+"\n%%EOF\n";
  var bytes=new Uint8Array(pdf.length);
  for (var i=0;i<pdf.length;i++) bytes[i]=pdf.charCodeAt(i)&0xff;
  return bytes;
}
/* ---------- preview ---------- */
var previewQueued=false;
function requestPreview(){
  if (!exp.open) return;
  scheduleStyleSnapshot();
  refreshPresetActive();
  if (previewQueued) return;
  previewQueued=true;
  requestAnimationFrame(function(){
    previewQueued=false;
    var cv=document.getElementById("previewCanvas");
    if (cv.width>10) renderExport(cv.getContext("2d"),cv.width,cv.height);
  });
}
function sizePreview(){
  if (!exp.open) return;
  var frame=document.getElementById("previewFrame");
  var checker=document.getElementById("previewChecker");
  var cv=document.getElementById("previewCanvas");
  var aspect=exp.presetW/exp.presetH;
  var fw=frame.clientWidth, fh=frame.clientHeight;
  if (fw<40||fh<40) return;
  var cssW=Math.min(fw,fh*aspect), cssH=cssW/aspect;
  checker.style.width=Math.round(cssW)+"px";
  checker.style.height=Math.round(cssH)+"px";
  var dpr=Math.min(2,window.devicePixelRatio||1);
  cv.width=Math.max(50,Math.round(cssW*dpr));
  cv.height=Math.max(50,Math.round(cssH*dpr));
  requestPreview();
}
function initExpViewFromMain(){
  var L=exportLayout(exp.presetW,exp.presetH);
  exp.view2={cx:state.view2.cx,cy:state.view2.cy,
    scale:state.view2.scale*Math.min(L.pw/Math.max(50,plotW),
                                     L.ph/Math.max(50,plotH))};
  var s3=state.view3.scale||fitScale3(plotW,plotH);
  exp.view3={az:state.view3.az,el:state.view3.el,range:state.view3.range,
    scale:s3*(Math.min(L.pw,L.ph)/Math.max(50,Math.min(plotW,plotH)))};
}
function recenterExp(){
  var L=exportLayout(exp.presetW,exp.presetH);
  exp.view2={cx:0,cy:0,scale:L.ph/11};
  exp.view3={az:-0.65,el:1.02,range:5.5,
    scale:Math.min(L.pw,L.ph)/(2*5.5*1.5)};
  exp.quadrant="all"; exp.quadMoved=false;
  syncQuadrantUI();
  requestPreview();
}
/* ---------- quadrante ---------- */
var QUAD_SIGNS={1:[1,1],2:[-1,1],3:[-1,-1],4:[1,-1]};
var QUAD_INFO={
  1:{name:"1º quadrante",signs:"x &gt; 0 e y &gt; 0"},
  2:{name:"2º quadrante",signs:"x &lt; 0 e y &gt; 0"},
  3:{name:"3º quadrante",signs:"x &lt; 0 e y &lt; 0"},
  4:{name:"4º quadrante",signs:"x &gt; 0 e y &lt; 0"}
};
/* origem no canto correspondente, eixos nas bordas, escala atual */
function frameQuadrant(){
  var L=exportLayout(exp.presetW,exp.presetH);
  var s=QUAD_SIGNS[exp.quadrant];
  if (!s) return;
  exp.view2.cx=s[0]*(L.pw/2)/exp.view2.scale;
  exp.view2.cy=s[1]*(L.ph/2)/exp.view2.scale;
}
/* título/legenda/fonte/preset mudam a área útil: mantém o canto exato,
   a menos que o usuário já tenha ajustado o enquadramento na mão */
function reframeQuadrantIfActive(){
  if (state.mode==="2d"&&exp.quadrant!=="all"&&!exp.quadMoved)
    frameQuadrant();
}
function syncQuadrantUI(){
  var sec=document.getElementById("expQuadrantSec");
  if (!sec) return;
  sec.style.display=state.mode==="2d"?"":"none";
  Array.prototype.forEach.call(sec.querySelectorAll(".quad-cell"),function(b){
    b.setAttribute("aria-pressed",
      +b.getAttribute("data-quad")===exp.quadrant?"true":"false");
  });
  document.getElementById("expQuadAll").setAttribute("aria-pressed",
    exp.quadrant==="all"?"true":"false");
}
function setQuadrant(q){
  if (state.mode!=="2d") return;
  var prev=exp.quadrant;
  if (q==="all"){
    /* desfaz o zoom do quadrante, voltando ao alcance anterior */
    if (prev!=="all") exp.view2.scale/=2;
    exp.view2.cx=0; exp.view2.cy=0;
    exp.quadrant="all";
  } else {
    /* o quadrante preenche o quadro: dobra a escala uma única vez,
       mantendo o alcance externo que já estava na tela */
    if (prev==="all") exp.view2.scale*=2;
    exp.quadrant=q;
    frameQuadrant();
  }
  exp.quadMoved=false;
  syncQuadrantUI();
  requestPreview();
}
function markQuadMoved(){
  if (exp.quadrant!=="all"&&!exp.quadMoved){
    exp.quadMoved=true;
    syncQuadrantUI();
  }
}
function zoomExpAt(cssX,cssY,factor){
  var cv=document.getElementById("previewCanvas");
  var rect=cv.getBoundingClientRect();
  var k=exp.presetW/Math.max(50,rect.width);
  var L=exportLayout(exp.presetW,exp.presetH);
  if (state.mode==="2d"){
    var info=getExpDomain(), d=info.d;
    var fracX=(cssX*k-L.ox)/L.pw, fracY=(cssY*k-L.oy)/L.ph;
    var manualX=exp.xmin!==null||exp.xmax!==null||exp.logX;
    var manualY=exp.ymin!==null||exp.ymax!==null||exp.logY;
    if (manualX){
      if (exp.logX){
        var lx0=Math.log10(d.x0), lx1=Math.log10(d.x1);
        var lxc=lx0+fracX*(lx1-lx0), lspan=(lx1-lx0)/factor;
        exp.xmin=Math.pow(10,lxc-fracX*lspan);
        exp.xmax=Math.pow(10,lxc+(1-fracX)*lspan);
      } else {
        var xc=d.x0+fracX*(d.x1-d.x0), xspan=(d.x1-d.x0)/factor;
        exp.xmin=xc-fracX*xspan;
        exp.xmax=xc+(1-fracX)*xspan;
      }
    }
    if (manualY){
      if (exp.logY){
        var ly0=Math.log10(d.y0), ly1=Math.log10(d.y1);
        var lyc=ly1-fracY*(ly1-ly0), lyspan=(ly1-ly0)/factor;
        exp.ymax=Math.pow(10,lyc+fracY*lyspan);
        exp.ymin=Math.pow(10,lyc-(1-fracY)*lyspan);
      } else {
        var yc=d.y1-fracY*(d.y1-d.y0), yspan=(d.y1-d.y0)/factor;
        exp.ymax=yc+fracY*yspan;
        exp.ymin=yc-(1-fracY)*yspan;
      }
    }
    if (!manualX||!manualY){
      var pxr=cssX*k-L.ox, pyr=cssY*k-L.oy;
      var wx=exp.view2.cx+(pxr-L.pw/2)/exp.view2.scale;
      var wy=exp.view2.cy-(pyr-L.ph/2)/exp.view2.scale;
      exp.view2.scale=Math.min(6000,Math.max(6,exp.view2.scale*factor));
      if (!manualX) exp.view2.cx=wx-(pxr-L.pw/2)/exp.view2.scale;
      if (!manualY) exp.view2.cy=wy+(pyr-L.ph/2)/exp.view2.scale;
    }
    markQuadMoved();
    if (manualX||manualY) syncExportControls();
  } else {
    exp.view3.scale=Math.min(900,Math.max(10,exp.view3.scale*factor));
  }
  requestPreview();
}

/* ---------- controles por curva ---------- */
function parseNumInput(str){
  if (typeof str!=="string") return null;
  str=str.trim().replace(",",".");
  if (!str) return null;
  var v=parseFloat(str);
  return isFinite(v)?v:null;
}
function fmtInputNum(v){
  if (typeof v!=="number"||!isFinite(v)) return "";
  return String(Math.round(v*10000)/10000).replace(".",",");
}
function buildCurveControls(){
  var box=document.getElementById("curveControls");
  document.getElementById("curvesSecTitle").textContent=
    state.mode==="2d"?"Curvas":"Superfícies";
  var list=exprs().filter(function(e){return e.visible;});
  if (!list.length){
    box.innerHTML='<p style="font-size:13px;color:var(--faint);margin:0 0 12px">Nenhuma curva visível.</p>';
    buildFillBetween();
    return;
  }
  var prefix=state.mode==="2d"?"y = ":"z = ";
  var is2d=state.mode==="2d";
  box.innerHTML=list.map(function(e){
    var markerOff=!e.marker||e.marker==="none";
    var fillAlpha=(typeof e.fillAlpha==="number"?e.fillAlpha:0.22);
    var errOff=!e.errMode||e.errMode==="none";
    return '<div class="curve-card" data-curve="'+e.id+'">'+
      '<div class="curve-head"><i data-role="dot" style="background:'+e.color+'"></i>'+
        '<span class="eq">'+esc(prefix+e.text)+'</span></div>'+
      '<div class="swatches" role="group" aria-label="Cor da curva">'+
        PALETTE.map(function(col){
          return '<button class="swatch" data-color="'+col+'" style="background:'+col+'" '+
            'aria-pressed="'+(e.color===col?"true":"false")+'" title="Cor '+col+'" aria-label="Usar a cor '+col+'"></button>';
        }).join("")+
        '<label class="color-pick" title="Cor personalizada">'+
          '<input type="color" data-role="color" value="'+e.color+'" aria-label="Cor personalizada" /></label>'+
      '</div>'+
      '<div class="ctl-row"><label>Legenda</label>'+
        '<input type="text" data-role="legendLabel" maxlength="60" '+
          'value="'+esc(e.legendLabel||"")+'" placeholder="'+esc(prefix+e.text)+'" '+
          'aria-label="Texto da legenda" /></div>'+
      '<div class="ctl-row"><label>Grossura</label>'+
        '<input type="range" data-role="width" min="0.8" max="8" step="0.2" value="'+e.width+'" aria-label="Grossura da linha" />'+
        '<span class="val" data-role="widthVal">'+fmt(e.width)+'</span></div>'+
      '<div class="ctl-row"><label for="dash-'+e.id+'">Traço</label>'+
        '<select id="dash-'+e.id+'" data-role="dash" aria-label="Tipo de traço">'+
          '<option value="solid"'+(e.dash==="solid"?" selected":"")+'>Contínua</option>'+
          '<option value="dashed"'+(e.dash==="dashed"?" selected":"")+'>Tracejada</option>'+
          '<option value="dotted"'+(e.dash==="dotted"?" selected":"")+'>Pontilhada</option>'+
        '</select></div>'+
      '<div class="ctl-row"><label for="marker-'+e.id+'">Ponto</label>'+
        '<select id="marker-'+e.id+'" data-role="marker" aria-label="Tipo de ponto">'+
          '<option value="none"'+(e.marker==="none"?" selected":"")+'>Nenhum</option>'+
          '<option value="circle"'+(e.marker==="circle"?" selected":"")+'>● Círculo</option>'+
          '<option value="square"'+(e.marker==="square"?" selected":"")+'>■ Quadrado</option>'+
          '<option value="triangle"'+(e.marker==="triangle"?" selected":"")+'>▲ Triângulo</option>'+
          '<option value="cross"'+(e.marker==="cross"?" selected":"")+'>+ Cruz</option>'+
          '<option value="x"'+(e.marker==="x"?" selected":"")+'>× X</option>'+
        '</select></div>'+
      '<div class="ctl-row'+(markerOff?" is-off":"")+'" data-role="markerSizeRow"><label>Tam. do ponto</label>'+
        '<input type="range" data-role="markerSize" min="2" max="12" step="0.5" value="'+e.markerSize+'" aria-label="Tamanho do ponto" />'+
        '<span class="val" data-role="markerSizeVal">'+fmt(e.markerSize)+'</span></div>'+
      '<div class="ctl-row'+(markerOff?" is-off":"")+'" data-role="markerSpacingRow"><label>Espaçamento</label>'+
        '<input type="range" data-role="markerSpacing" min="24" max="160" step="4" value="'+e.markerSpacing+'" aria-label="Espaçamento dos pontos" />'+
        '<span class="val" data-role="markerSpacingVal">'+fmt(e.markerSpacing)+'</span></div>'+
      (is2d?
      '<div class="ctl-toggles">'+
        '<button class="chip-toggle" data-role="fillUnder" aria-pressed="'+(e.fillUnder?"true":"false")+'">Área sob a curva</button>'+
      '</div>'+
      '<div class="ctl-row'+(e.fillUnder?"":" is-off")+'" data-role="fillAlphaRow"><label>Transparência</label>'+
        '<input type="range" data-role="fillAlpha" min="5" max="70" step="1" value="'+Math.round(fillAlpha*100)+'" aria-label="Opacidade da área sob a curva" />'+
        '<span class="val" data-role="fillAlphaVal">'+Math.round(fillAlpha*100)+'%</span></div>'+
      '<div class="ctl-row"><label for="err-'+e.id+'">Barra de erro</label>'+
        '<select id="err-'+e.id+'" data-role="errMode" aria-label="Barra de erro">'+
          '<option value="none"'+(errOff?" selected":"")+'>Nenhuma</option>'+
          '<option value="abs"'+(e.errMode==="abs"?" selected":"")+'>± valor</option>'+
          '<option value="pct"'+(e.errMode==="pct"?" selected":"")+'>± %</option>'+
        '</select></div>'+
      '<div class="ctl-row'+(errOff?" is-off":"")+'" data-role="errValueRow"><label>Erro ±</label>'+
        '<input type="text" inputmode="decimal" data-role="errValue" '+
          'value="'+fmtInputNum(typeof e.errValue==="number"?e.errValue:0.2)+'" aria-label="Tamanho do erro" /></div>'
      :"")+
    '</div>';
  }).join("");
  Array.prototype.forEach.call(box.querySelectorAll(".curve-card"),function(card){
    var e=findExpr(+card.getAttribute("data-curve"));
    if (!e) return;
    function setColor(col,fromPicker){
      e.color=col;
      card.querySelector('[data-role="dot"]').style.background=col;
      Array.prototype.forEach.call(card.querySelectorAll(".swatch"),function(sw){
        sw.setAttribute("aria-pressed",sw.getAttribute("data-color")===col?"true":"false");
      });
      if (!fromPicker) card.querySelector('[data-role="color"]').value=col;
      requestPreview(); requestDraw();
    }
    Array.prototype.forEach.call(card.querySelectorAll(".swatch"),function(sw){
      sw.onclick=function(){ setColor(sw.getAttribute("data-color")); renderPanel(); };
    });
    var picker=card.querySelector('[data-role="color"]');
    picker.addEventListener("input",function(){ setColor(picker.value,true); });
    picker.addEventListener("change",function(){ renderPanel(); });
    card.querySelector('[data-role="legendLabel"]').addEventListener("input",function(ev){
      e.legendLabel=ev.target.value;
      requestPreview();
    });
    [["width","widthVal"],["markerSize","markerSizeVal"],
     ["markerSpacing","markerSpacingVal"]].forEach(function(pair){
      var slider=card.querySelector('[data-role="'+pair[0]+'"]');
      slider.addEventListener("input",function(){
        e[pair[0]]=parseFloat(slider.value);
        card.querySelector('[data-role="'+pair[1]+'"]').textContent=fmt(e[pair[0]]);
        requestPreview(); requestDraw();
      });
    });
    card.querySelector('[data-role="dash"]').addEventListener("change",function(ev){
      e.dash=ev.target.value; requestPreview(); requestDraw();
    });
    card.querySelector('[data-role="marker"]').addEventListener("change",function(ev){
      e.marker=ev.target.value;
      var off=e.marker==="none";
      card.querySelector('[data-role="markerSizeRow"]').classList.toggle("is-off",off);
      card.querySelector('[data-role="markerSpacingRow"]').classList.toggle("is-off",off);
      requestPreview(); requestDraw();
    });
    if (state.mode!=="2d") return;
    var fillBtn=card.querySelector('[data-role="fillUnder"]');
    fillBtn.onclick=function(){
      e.fillUnder=!e.fillUnder;
      if (typeof e.fillAlpha!=="number") e.fillAlpha=0.22;
      fillBtn.setAttribute("aria-pressed",e.fillUnder?"true":"false");
      card.querySelector('[data-role="fillAlphaRow"]')
        .classList.toggle("is-off",!e.fillUnder);
      requestPreview();
    };
    var fillSlider=card.querySelector('[data-role="fillAlpha"]');
    fillSlider.addEventListener("input",function(){
      e.fillAlpha=parseInt(fillSlider.value,10)/100;
      card.querySelector('[data-role="fillAlphaVal"]').textContent=fillSlider.value+"%";
      requestPreview();
    });
    card.querySelector('[data-role="errMode"]').addEventListener("change",function(ev){
      e.errMode=ev.target.value;
      if (typeof e.errValue!=="number"||e.errValue<=0)
        e.errValue=e.errMode==="pct"?10:0.2;
      card.querySelector('[data-role="errValue"]').value=fmtInputNum(e.errValue);
      card.querySelector('[data-role="errValueRow"]')
        .classList.toggle("is-off",e.errMode==="none");
      requestPreview();
    });
    card.querySelector('[data-role="errValue"]').addEventListener("change",function(ev){
      var v=parseNumInput(ev.target.value);
      if (v!==null&&v>0) e.errValue=v;
      ev.target.value=fmtInputNum(e.errValue);
      requestPreview();
    });
  });
  buildFillBetween();
}
function buildFillBetween(){
  var box=document.getElementById("fillBetweenBox");
  if (!box) return;
  if (state.mode!=="2d"){ box.innerHTML=""; return; }
  var list=exprs().filter(function(e){return e.visible&&e.ast;});
  var prefix="y = ";
  function options(selected){
    return '<option value="">Nenhuma</option>'+list.map(function(e){
      return '<option value="'+e.id+'"'+(e.id===selected?" selected":"")+'>'+
        esc((e.legendLabel&&e.legendLabel.trim())||prefix+e.text)+'</option>';
    }).join("");
  }
  var fb=exp.fillBetween;
  var active=fb.aId&&fb.bId&&fb.aId!==fb.bId;
  box.innerHTML='<div class="ctl-subhead">Área entre curvas</div>'+
    '<div class="ctl-row"><label for="fillBetweenA">Curva A</label>'+
      '<select id="fillBetweenA" aria-label="Primeira curva da área entre curvas">'+
      options(fb.aId)+'</select></div>'+
    '<div class="ctl-row"><label for="fillBetweenB">Curva B</label>'+
      '<select id="fillBetweenB" aria-label="Segunda curva da área entre curvas">'+
      options(fb.bId)+'</select></div>'+
    '<div class="ctl-row'+(active?"":" is-off")+'" id="fillBetweenAlphaRow"><label>Transparência</label>'+
      '<input type="range" id="fillBetweenAlpha" min="5" max="70" step="1" '+
        'value="'+Math.round((fb.alpha||0.22)*100)+'" aria-label="Opacidade da área entre curvas" />'+
      '<span class="val" id="fillBetweenAlphaVal">'+Math.round((fb.alpha||0.22)*100)+'%</span></div>';
  document.getElementById("fillBetweenA").addEventListener("change",function(ev){
    exp.fillBetween.aId=ev.target.value?+ev.target.value:null;
    buildFillBetween(); requestPreview();
  });
  document.getElementById("fillBetweenB").addEventListener("change",function(ev){
    exp.fillBetween.bId=ev.target.value?+ev.target.value:null;
    buildFillBetween(); requestPreview();
  });
  document.getElementById("fillBetweenAlpha").addEventListener("input",function(ev){
    exp.fillBetween.alpha=parseInt(ev.target.value,10)/100;
    document.getElementById("fillBetweenAlphaVal").textContent=ev.target.value+"%";
    requestPreview();
  });
}

/* ---------- anotações ---------- */
var ANN_KIND_LABEL={text:"Texto",arrow:"Seta",vline:"Linha vertical",hline:"Linha horizontal"};
var nextAnnId=1;
function domainCenter(d,logX,logY){
  return {
    x:logX?Math.sqrt(d.x0*d.x1):(d.x0+d.x1)/2,
    y:logY?Math.sqrt(d.y0*d.y1):(d.y0+d.y1)/2
  };
}
function addAnnotation(type){
  var info=getExpDomain(), d=info.d;
  var center=domainCenter(d,exp.logX,exp.logY);
  var an={id:nextAnnId++,type:type,text:"",x:center.x,y:center.y,
          tx:center.x,ty:center.y,value:center.x};
  if (type==="text"){
    an.text="Texto";
  } else if (type==="arrow"){
    var first=exprs().filter(function(e){return e.visible&&e.ast;})[0];
    var tx=(d.x0<1&&1<d.x1)?1:center.x;
    var ty=center.y;
    if (first){
      var yv=evalAst(first.ast,envFor(tx,0));
      if (isFinite(yv)&&(!exp.logY||yv>0)) ty=yv;
    }
    an.tx=tx; an.ty=ty;
    an.x=exp.logX?tx/2.2:tx-(d.x1-d.x0)*0.2;
    an.y=exp.logY?ty*2.2:ty+(d.y1-d.y0)*0.2;
    an.text="ponto";
  } else if (type==="vline"){
    an.value=(d.x0<2.5&&2.5<d.x1)?2.5:center.x;
    an.text="x = "+fmtInputNum(an.value);
  } else if (type==="hline"){
    an.value=center.y;
    an.text="y = "+fmtInputNum(an.value);
  }
  exp.annotations.push(an);
  buildAnnotations();
  requestPreview();
}
function buildAnnotations(){
  var box=document.getElementById("annList");
  if (!box) return;
  if (!exp.annotations.length){ box.innerHTML=""; return; }
  box.innerHTML=exp.annotations.map(function(an){
    var fields="";
    if (an.type==="vline"||an.type==="hline"){
      fields=
        '<div class="ctl-row"><label>'+(an.type==="vline"?"x =":"y =")+'</label>'+
          '<input type="text" inputmode="decimal" data-role="value" value="'+fmtInputNum(an.value)+'" aria-label="Valor da linha de referência" /></div>'+
        '<div class="ctl-row"><label>Rótulo</label>'+
          '<input type="text" data-role="text" maxlength="60" value="'+esc(an.text||"")+'" aria-label="Rótulo da linha" /></div>';
    } else {
      fields=
        '<div class="ctl-row"><label>Texto</label>'+
          '<input type="text" data-role="text" maxlength="80" value="'+esc(an.text||"")+'" aria-label="Texto da anotação" /></div>'+
        '<div class="num-grid">'+
          '<label>x do texto<input type="text" inputmode="decimal" data-role="x" value="'+fmtInputNum(an.x)+'" aria-label="x do texto" /></label>'+
          '<label>y do texto<input type="text" inputmode="decimal" data-role="y" value="'+fmtInputNum(an.y)+'" aria-label="y do texto" /></label>'+
          (an.type==="arrow"
            ?'<label>x da ponta<input type="text" inputmode="decimal" data-role="tx" value="'+fmtInputNum(an.tx)+'" aria-label="x da ponta da seta" /></label>'+
             '<label>y da ponta<input type="text" inputmode="decimal" data-role="ty" value="'+fmtInputNum(an.ty)+'" aria-label="y da ponta da seta" /></label>'
            :"")+
        '</div>';
    }
    return '<div class="ann-item" data-ann="'+an.id+'">'+
      '<div class="ann-head"><span class="ann-kind">'+ANN_KIND_LABEL[an.type]+'</span>'+
        '<button class="ann-del" data-role="del" title="Excluir anotação" aria-label="Excluir anotação">'+icon("trash")+'</button></div>'+
      fields+'</div>';
  }).join("");
  Array.prototype.forEach.call(box.querySelectorAll(".ann-item"),function(item){
    var id=+item.getAttribute("data-ann");
    var an=exp.annotations.filter(function(a){return a.id===id;})[0];
    if (!an) return;
    item.querySelector('[data-role="del"]').onclick=function(){
      exp.annotations=exp.annotations.filter(function(a){return a.id!==id;});
      buildAnnotations(); requestPreview();
    };
    var textInput=item.querySelector('[data-role="text"]');
    if (textInput) textInput.addEventListener("input",function(){
      an.text=textInput.value; requestPreview();
    });
    ["x","y","tx","ty","value"].forEach(function(role){
      var input=item.querySelector('[data-role="'+role+'"]');
      if (!input) return;
      input.addEventListener("change",function(){
        var v=parseNumInput(input.value);
        if (v!==null) an[role]=v;
        input.value=fmtInputNum(an[role]);
        requestPreview();
      });
    });
  });
}
/* ---------- presets de exportação ----------
   Guardam a configuração inteira da janela (estilos por curva na ordem
   das visíveis, textos, legenda, fundo, grade, resolução, quadrante e
   enquadramento) em localStorage; no PaperDash real, IndexedDB. */
var EXPORT_PRESETS_KEY="paperdash-graficos-export-presets-v1";
var exportPresets=loadExportPresets();
var presetConfirmDeleteId=null, presetRenamingId=null, presetConfirmTimer=null;
var presetMenuOpen=false;
function setPresetMenu(open,focusButton){
  presetMenuOpen=!!open;
  var menu=document.getElementById("expPresetMenu");
  var btn=document.getElementById("expPresetsBtn");
  if (!menu||!btn) return;
  menu.hidden=!presetMenuOpen;
  btn.setAttribute("aria-expanded",presetMenuOpen?"true":"false");
  if (presetMenuOpen){
    renderPresetList();
    refreshPresetNameSuggestion();
    menu.focus({preventScroll:true});
  } else {
    if (presetRenamingId!==null||presetConfirmDeleteId!==null){
      presetRenamingId=null; presetConfirmDeleteId=null;
      clearTimeout(presetConfirmTimer);
      renderPresetList();
    }
    if (focusButton) btn.focus();
  }
}
function loadExportPresets(){
  try {
    var raw=window.localStorage.getItem(EXPORT_PRESETS_KEY);
    var list=raw?JSON.parse(raw):[];
    if (!Array.isArray(list)) return [];
    return list.filter(function(pr){
      return pr&&typeof pr.name==="string"&&pr.config&&typeof pr.config==="object";
    }).map(function(pr){
      return {id:typeof pr.id==="number"?pr.id:Date.now()+Math.random(),
              name:pr.name,config:pr.config};
    });
  } catch (e){ return []; }
}
function persistExportPresets(){
  try { window.localStorage.setItem(EXPORT_PRESETS_KEY,JSON.stringify(exportPresets)); }
  catch (e){ /* sem armazenamento: os presets valem só nesta sessão */ }
}
function captureExportConfig(){
  var visible=exprs().filter(function(e){return e.visible;});
  function curveIndex(id){
    for (var i=0;i<visible.length;i++) if (visible[i].id===id) return i;
    return null;
  }
  return {
    mode:state.mode,
    title:exp.title, axisX:exp.axisX, axisY:exp.axisY, axisZ:exp.axisZ,
    unitX:exp.unitX, unitY:exp.unitY, unitZ:exp.unitZ, axisItalic:exp.axisItalic,
    showLegend:exp.showLegend, legendPos:exp.legendPos,
    legendBorder:exp.legendBorder, legendBorderW:exp.legendBorderW,
    fontFamily:exp.fontFamily, fontTitlePt:exp.fontTitlePt,
    fontAxisPt:exp.fontAxisPt, fontTickPt:exp.fontTickPt,
    fontLegendPt:exp.fontLegendPt, journal:exp.journal,
    bg:exp.bg, gridMode:exp.gridMode, gridStyle:exp.gridStyle, gridI:exp.gridI,
    showAxes:exp.showAxes, showNotable:exp.showNotable,
    axisStyle:exp.axisStyle, tickDir:exp.tickDir, tickLen:exp.tickLen,
    logX:exp.logX, logY:exp.logY,
    xmin:exp.xmin, xmax:exp.xmax, ymin:exp.ymin, ymax:exp.ymax,
    stepX:exp.stepX, stepY:exp.stepY,
    numFormat:exp.numFormat, decimalSep:exp.decimalSep, decimals:exp.decimals,
    paletteMode:exp.paletteMode,
    format:exp.format, sizeMode:exp.sizeMode,
    widthCm:exp.widthCm, heightCm:exp.heightCm, dpi:exp.dpi,
    presetW:exp.presetW, presetH:exp.presetH, subfig:exp.subfig,
    margins:{top:exp.margins.top,bottom:exp.margins.bottom,
             left:exp.margins.left,right:exp.margins.right},
    annotations:exp.annotations.map(function(an){
      return {id:an.id,type:an.type,text:an.text,x:an.x,y:an.y,
              tx:an.tx,ty:an.ty,value:an.value};
    }),
    fillBetween:{a:curveIndex(exp.fillBetween.aId),
                 b:curveIndex(exp.fillBetween.bId),
                 alpha:exp.fillBetween.alpha},
    quadrant:exp.quadrant, quadMoved:exp.quadMoved,
    view2:{cx:exp.view2.cx,cy:exp.view2.cy,scale:exp.view2.scale},
    view3:{az:exp.view3.az,el:exp.view3.el,scale:exp.view3.scale,range:exp.view3.range},
    density:state.density, fillSurface:state.fillSurface,
    curves:visible.map(function(e){
      return {color:e.color,width:e.width,dash:e.dash,marker:e.marker,
              markerSize:e.markerSize,markerSpacing:e.markerSpacing,
              legendLabel:e.legendLabel||"",fillUnder:!!e.fillUnder,
              fillAlpha:(typeof e.fillAlpha==="number"?e.fillAlpha:0.22),
              errMode:e.errMode||"none",
              errValue:(typeof e.errValue==="number"?e.errValue:0.2)};
    })
  };
}
function numOr(v,fallback){ return (typeof v==="number"&&isFinite(v))?v:fallback; }
function nullableNum(v){ return (typeof v==="number"&&isFinite(v))?v:null; }
function enumOr(v,list,fallback){ return list.indexOf(v)>=0?v:fallback; }
function applyExportConfig(cfg){
  if (!cfg) return;
  if ((cfg.mode==="2d"||cfg.mode==="3d")&&cfg.mode!==state.mode) setMode(cfg.mode);
  exp.title=typeof cfg.title==="string"?cfg.title:"";
  document.getElementById("graphTitle").value=exp.title;
  exp.axisX=typeof cfg.axisX==="string"?cfg.axisX:"x";
  exp.axisY=typeof cfg.axisY==="string"?cfg.axisY:"y";
  exp.axisZ=typeof cfg.axisZ==="string"?cfg.axisZ:"z";
  exp.unitX=typeof cfg.unitX==="string"?cfg.unitX:"";
  exp.unitY=typeof cfg.unitY==="string"?cfg.unitY:"";
  exp.unitZ=typeof cfg.unitZ==="string"?cfg.unitZ:"";
  exp.axisItalic=cfg.axisItalic!==false;
  exp.showLegend=cfg.showLegend!==false;
  exp.legendPos=enumOr(cfg.legendPos,["tr","tl","br","bl","outside"],"tr");
  exp.legendBorder=cfg.legendBorder!==false;
  exp.legendBorderW=Math.min(3,Math.max(0.4,numOr(cfg.legendBorderW,1)));
  exp.fontFamily=enumOr(cfg.fontFamily,["sans","serif","mono"],"sans");
  exp.fontTitlePt=Math.min(24,Math.max(7,numOr(cfg.fontTitlePt,16)));
  exp.fontAxisPt=Math.min(20,Math.max(6,numOr(cfg.fontAxisPt,12)));
  exp.fontTickPt=Math.min(20,Math.max(6,numOr(cfg.fontTickPt,10)));
  exp.fontLegendPt=Math.min(20,Math.max(6,numOr(cfg.fontLegendPt,10)));
  exp.journal=JOURNAL_STYLES[cfg.journal]?cfg.journal:"";
  exp.bg=EXPORT_PALETTES[cfg.bg]?cfg.bg:"white";
  /* presets antigos guardavam showGrid booleano */
  exp.gridMode=enumOr(cfg.gridMode,["both","horizontal","vertical","off"],
    cfg.showGrid===false?"off":"both");
  exp.gridStyle=enumOr(cfg.gridStyle,["solid","dashed","dotted"],"solid");
  exp.gridI=Math.min(1,Math.max(0,numOr(cfg.gridI,0.58)));
  exp.showAxes=cfg.showAxes!==false;
  exp.showNotable=cfg.showNotable!==false;
  exp.axisStyle=enumOr(cfg.axisStyle,["cross","article","box"],"cross");
  exp.tickDir=enumOr(cfg.tickDir,["out","in","both","none"],"out");
  exp.tickLen=Math.min(14,Math.max(2,numOr(cfg.tickLen,5)));
  exp.logX=!!cfg.logX; exp.logY=!!cfg.logY;
  exp.xmin=nullableNum(cfg.xmin); exp.xmax=nullableNum(cfg.xmax);
  exp.ymin=nullableNum(cfg.ymin); exp.ymax=nullableNum(cfg.ymax);
  exp.stepX=nullableNum(cfg.stepX); exp.stepY=nullableNum(cfg.stepY);
  exp.numFormat=enumOr(cfg.numFormat,["auto","plain","scientific"],"auto");
  exp.decimalSep=cfg.decimalSep==="."?".":",";
  exp.decimals=(typeof cfg.decimals==="number")?
    Math.min(4,Math.max(0,Math.round(cfg.decimals))):null;
  exp.paletteMode=enumOr(cfg.paletteMode,["current","okabe","bw"],"current");
  exp.format=enumOr(cfg.format,["png","svg","pdf"],"png");
  exp.sizeMode=cfg.sizeMode==="cm"?"cm":"px";
  exp.dpi=enumOr(cfg.dpi,[150,300,600],150);
  exp.widthCm=Math.min(60,Math.max(2,numOr(cfg.widthCm,
    Math.round(numOr(cfg.presetW,1600))/exp.dpi*2.54)));
  exp.heightCm=Math.min(60,Math.max(2,numOr(cfg.heightCm,
    Math.round(numOr(cfg.presetH,1200))/exp.dpi*2.54)));
  exp.presetW=Math.round(numOr(cfg.presetW,1600));
  exp.presetH=Math.round(numOr(cfg.presetH,1200));
  exp.subfig=enumOr(cfg.subfig,[1,2,4],1);
  var m=cfg.margins||{};
  exp.margins={
    top:Math.min(160,Math.max(0,numOr(m.top,0))),
    bottom:Math.min(160,Math.max(0,numOr(m.bottom,22))),
    left:Math.min(160,Math.max(0,numOr(m.left,24))),
    right:Math.min(160,Math.max(0,numOr(m.right,24)))};
  exp.annotations=(Array.isArray(cfg.annotations)?cfg.annotations:[])
    .filter(function(an){return an&&ANN_KIND_LABEL[an.type];})
    .map(function(an){
      return {id:(typeof an.id==="number"?an.id:nextAnnId++),
        type:an.type,text:typeof an.text==="string"?an.text:"",
        x:numOr(an.x,0),y:numOr(an.y,0),tx:numOr(an.tx,0),ty:numOr(an.ty,0),
        value:numOr(an.value,0)};
    });
  exp.annotations.forEach(function(an){
    if (an.id>=nextAnnId) nextAnnId=an.id+1;
  });
  exp.quadrant=(state.mode==="2d"&&[1,2,3,4].indexOf(cfg.quadrant)>=0)?cfg.quadrant:"all";
  exp.quadMoved=!!cfg.quadMoved;
  if (cfg.view2) exp.view2={cx:numOr(cfg.view2.cx,0),cy:numOr(cfg.view2.cy,0),
    scale:Math.min(6000,Math.max(6,numOr(cfg.view2.scale,90)))};
  if (cfg.view3) exp.view3={az:numOr(cfg.view3.az,-0.65),
    el:Math.min(1.45,Math.max(0.12,numOr(cfg.view3.el,1.02))),
    scale:Math.min(900,Math.max(10,numOr(cfg.view3.scale,60))),
    range:numOr(cfg.view3.range,5.5)};
  if (typeof cfg.density==="number") state.density=cfg.density;
  if (typeof cfg.fillSurface==="boolean") state.fillSurface=cfg.fillSurface;
  var styles=Array.isArray(cfg.curves)?cfg.curves:[];
  var visible=exprs().filter(function(e){return e.visible;});
  visible.forEach(function(e,i){
    var st=styles[i];
    if (!st) return;
    if (typeof st.color==="string"&&/^#[0-9a-fA-F]{6}$/.test(st.color)) e.color=st.color;
    e.width=Math.min(8,Math.max(0.8,numOr(st.width,e.width)));
    if (["solid","dashed","dotted"].indexOf(st.dash)>=0) e.dash=st.dash;
    if (["none","circle","square","triangle","cross","x"].indexOf(st.marker)>=0)
      e.marker=st.marker;
    e.markerSize=Math.min(12,Math.max(2,numOr(st.markerSize,e.markerSize)));
    e.markerSpacing=Math.min(160,Math.max(24,numOr(st.markerSpacing,e.markerSpacing)));
    e.legendLabel=typeof st.legendLabel==="string"?st.legendLabel:"";
    e.fillUnder=!!st.fillUnder;
    e.fillAlpha=Math.min(0.7,Math.max(0.05,numOr(st.fillAlpha,0.22)));
    e.errMode=enumOr(st.errMode,["none","abs","pct"],"none");
    e.errValue=Math.max(0.0001,numOr(st.errValue,0.2));
  });
  var fb=cfg.fillBetween||{};
  exp.fillBetween={
    aId:(typeof fb.a==="number"&&visible[fb.a])?visible[fb.a].id:null,
    bId:(typeof fb.b==="number"&&visible[fb.b])?visible[fb.b].id:null,
    alpha:Math.min(0.7,Math.max(0.05,numOr(fb.alpha,0.22)))};
  buildCurveControls();
  buildAnnotations();
  syncExportControls();
  renderPanel();
  requestDraw();
  sizePreview();
  requestPreview();
}
function nextPresetName(){
  var used={};
  exportPresets.forEach(function(pr){ used[pr.name.trim().toLowerCase()]=true; });
  var n=1;
  while (used["preset "+n]) n++;
  return "Preset "+n;
}
function presetMeta(cfg){
  var parts=[(cfg.mode==="3d"?"3D":"2D"),
             numOr(cfg.presetW,1600)+"×"+numOr(cfg.presetH,1200),
             (cfg.format||"png").toUpperCase()];
  if (cfg.journal&&JOURNAL_STYLES[cfg.journal])
    parts.push(JOURNAL_STYLES[cfg.journal].label);
  if (cfg.mode!=="3d"&&cfg.subfig>1) parts.push(cfg.subfig+" painéis");
  else if (cfg.mode!=="3d"&&[1,2,3,4].indexOf(cfg.quadrant)>=0)
    parts.push(cfg.quadrant+"º quad.");
  if (cfg.logX&&cfg.logY) parts.push("log-log");
  else if (cfg.logX) parts.push("log x");
  else if (cfg.logY) parts.push("log y");
  parts.push(cfg.bg==="dark"?"escuro":
             cfg.bg==="transparent"?"transparente":"branco");
  return parts.join(" · ");
}
function renderPresetList(){
  var box=document.getElementById("expPresetList");
  if (!box) return;
  var count=document.getElementById("expPresetCount");
  if (count){
    count.textContent=exportPresets.length;
    count.hidden=exportPresets.length===0;
  }
  box.innerHTML=exportPresets.map(function(pr){
    if (pr.id===presetRenamingId){
      return '<div class="preset-item is-editing" data-preset="'+pr.id+'">'+
        '<input class="preset-rename-input" data-role="rename" maxlength="60" '+
          'value="'+esc(pr.name)+'" aria-label="Nome do preset" />'+
        '<button class="preset-icon-btn" data-role="renameOk" title="Salvar nome" aria-label="Salvar nome do preset">'+icon("check")+'</button>'+
        '<button class="preset-icon-btn" data-role="renameCancel" title="Cancelar" aria-label="Cancelar edição">'+icon("close")+'</button>'+
        '<button class="preset-update-btn" data-role="updateCurrent" '+
          'title="Sobrescrever o preset com a configuração atual da janela" '+
          'aria-label="Atualizar o preset '+esc(pr.name)+' com a configuração atual">'+
          icon("bookmark")+'<span>Atualizar com a configuração atual</span></button>'+
      '</div>';
    }
    var confirming=pr.id===presetConfirmDeleteId;
    return '<div class="preset-item" data-preset="'+pr.id+'">'+
      '<button class="preset-apply" data-role="apply" '+
        'title="Aplicar o preset '+esc(pr.name)+'" aria-label="Aplicar o preset '+esc(pr.name)+'">'+
        '<span class="preset-name">'+esc(pr.name)+'</span>'+
        '<span class="preset-meta">'+esc(presetMeta(pr.config))+'</span>'+
      '</button>'+
      (confirming
        ? '<button class="preset-confirm" data-role="deleteOk" aria-label="Confirmar exclusão do preset '+esc(pr.name)+'">Excluir</button>'+
          '<button class="preset-icon-btn" data-role="deleteCancel" title="Cancelar" aria-label="Cancelar exclusão">'+icon("close")+'</button>'
        : '<button class="preset-icon-btn" data-role="renameStart" title="Editar preset" aria-label="Editar o preset '+esc(pr.name)+'">'+icon("pencil")+'</button>'+
          '<button class="preset-icon-btn del" data-role="deleteStart" title="Excluir preset" aria-label="Excluir o preset '+esc(pr.name)+'">'+icon("trash")+'</button>')+
    '</div>';
  }).join("");
  Array.prototype.forEach.call(box.querySelectorAll(".preset-item"),function(item){
    var id=+item.getAttribute("data-preset");
    var pr=exportPresets.filter(function(x){return x.id===id;})[0];
    if (!pr) return;
    function on(role,fn){
      var el=item.querySelector('[data-role="'+role+'"]');
      if (el) el.onclick=fn;
    }
    on("apply",function(){
      presetConfirmDeleteId=null;
      /* aplicar um preset de outro estilo também guarda o estilo atual
         antes de sair dele; o preset em si nunca é alterado */
      if ((JOURNAL_STYLES[pr.config.journal]?pr.config.journal:"")!==exp.journal)
        snapshotCurrentStyle();
      applyExportConfig(pr.config);
      snapshotCurrentStyle();
      renderPresetList();
      toast("Preset “"+pr.name+"” aplicado.");
      setPresetMenu(false,true);
    });
    on("renameStart",function(){
      presetRenamingId=id; presetConfirmDeleteId=null;
      renderPresetList();
      var input=box.querySelector('[data-role="rename"]');
      if (input){ input.focus(); input.select(); }
    });
    on("deleteStart",function(){
      presetConfirmDeleteId=id;
      renderPresetList();
      clearTimeout(presetConfirmTimer);
      presetConfirmTimer=setTimeout(function(){
        if (presetConfirmDeleteId===id){ presetConfirmDeleteId=null; renderPresetList(); }
      },4000);
    });
    on("deleteCancel",function(){
      presetConfirmDeleteId=null; clearTimeout(presetConfirmTimer); renderPresetList();
    });
    on("deleteOk",function(){
      exportPresets=exportPresets.filter(function(x){return x.id!==id;});
      presetConfirmDeleteId=null; clearTimeout(presetConfirmTimer);
      persistExportPresets(); renderPresetList(); refreshPresetNameSuggestion();
      toast("Preset “"+pr.name+"” excluído.");
    });
    var renameInput=item.querySelector('[data-role="rename"]');
    if (renameInput){
      function commitRename(){
        var name=renameInput.value.trim();
        presetRenamingId=null;
        if (name&&name!==pr.name){
          pr.name=name; persistExportPresets();
          toast("Preset renomeado para “"+name+"”.");
        }
        renderPresetList(); refreshPresetNameSuggestion();
      }
      on("renameOk",commitRename);
      on("updateCurrent",function(){
        var name=renameInput.value.trim()||pr.name;
        pr.name=name;
        pr.config=captureExportConfig();
        presetRenamingId=null;
        persistExportPresets();
        renderPresetList(); refreshPresetNameSuggestion();
        toast("Preset “"+name+"” atualizado.");
      });
      on("renameCancel",function(){ presetRenamingId=null; renderPresetList(); });
      renameInput.addEventListener("keydown",function(ev){
        if (ev.key==="Enter"){ ev.preventDefault(); commitRename(); }
        if (ev.key==="Escape"){ ev.stopPropagation(); presetRenamingId=null; renderPresetList(); }
      });
    }
  });
  refreshPresetActive();
}
/* destaca o preset cuja configuração é exatamente a atual */
function refreshPresetActive(){
  var box=document.getElementById("expPresetList");
  if (!box||!exp.open) return;
  var current=JSON.stringify(captureExportConfig());
  Array.prototype.forEach.call(box.querySelectorAll(".preset-item"),function(item){
    var id=+item.getAttribute("data-preset");
    var pr=exportPresets.filter(function(x){return x.id===id;})[0];
    item.classList.toggle("is-active",
      !!pr&&JSON.stringify(pr.config)===current);
  });
}
function refreshPresetNameSuggestion(){
  var input=document.getElementById("expPresetName");
  if (input&&/^Preset \d+$/.test(input.value.trim()))
    input.value=nextPresetName();
}
function saveCurrentPreset(){
  var input=document.getElementById("expPresetName");
  var name=input.value.trim()||nextPresetName();
  var config=captureExportConfig();
  var existing=exportPresets.filter(function(pr){
    return pr.name.trim().toLowerCase()===name.toLowerCase();
  })[0];
  if (existing){
    existing.name=name; existing.config=config;
    toast("Preset “"+name+"” atualizado.");
  } else {
    exportPresets.push({id:Date.now(),name:name,config:config});
    toast("Preset “"+name+"” salvo.");
  }
  persistExportPresets();
  presetConfirmDeleteId=null; presetRenamingId=null;
  renderPresetList();
  input.value=nextPresetName();
  var list=document.getElementById("expPresetList");
  if (list) list.scrollTop=list.scrollHeight;
}

/* ---------- abrir / fechar / sincronizar ---------- */
function setSegPressed(segId,attr,value){
  Array.prototype.forEach.call(
    document.querySelectorAll("#"+segId+" button"),function(b){
      b.setAttribute("aria-pressed",
        String(b.getAttribute(attr))===String(value)?"true":"false");
    });
}
function syncExportControls(){
  var is2d=state.mode==="2d";
  Array.prototype.forEach.call(document.querySelectorAll(".only2d"),function(el){
    el.style.display=is2d?"":"none";
  });
  Array.prototype.forEach.call(document.querySelectorAll("[data-journal]"),function(b){
    b.setAttribute("aria-pressed",
      b.getAttribute("data-journal")===exp.journal?"true":"false");
  });
  document.getElementById("expTitle").value=exp.title;
  document.getElementById("expPalette").value=exp.paletteMode;
  document.getElementById("expFontFamily").value=exp.fontFamily;
  [["expFontTitle",exp.fontTitlePt],["expFontAxis",exp.fontAxisPt],
   ["expFontTick",exp.fontTickPt],["expFontLegend",exp.fontLegendPt]
  ].forEach(function(pair){
    document.getElementById(pair[0]).value=pair[1];
    document.getElementById(pair[0]+"Val").textContent=fmt(pair[1])+" pt";
  });
  document.getElementById("expLegendToggle")
    .setAttribute("aria-pressed",exp.showLegend?"true":"false");
  document.getElementById("expLegendBorderToggle")
    .setAttribute("aria-pressed",exp.legendBorder?"true":"false");
  document.getElementById("expLegendPos").value=exp.legendPos;
  document.getElementById("expLegendPosRow").style.opacity=exp.showLegend?"1":".38";
  document.getElementById("expLegendPos").disabled=!exp.showLegend;
  document.getElementById("expLegendBorderRow").style.opacity=
    exp.showLegend&&exp.legendBorder?"1":".38";
  document.getElementById("expLegendBorderW").value=exp.legendBorderW;
  document.getElementById("expLegendBorderWVal").textContent=fmt(exp.legendBorderW);
  setSegPressed("expBgSeg","data-bg",exp.bg);
  document.getElementById("expNotableToggle")
    .setAttribute("aria-pressed",exp.showNotable?"true":"false");
  document.getElementById("expAxisX").value=exp.axisX;
  document.getElementById("expAxisY").value=exp.axisY;
  document.getElementById("expAxisZ").value=exp.axisZ;
  document.getElementById("expUnitX").value=exp.unitX;
  document.getElementById("expUnitY").value=exp.unitY;
  document.getElementById("expUnitZ").value=exp.unitZ;
  document.getElementById("expAxisZRow").style.display=is2d?"none":"";
  document.getElementById("expUnitZRow").style.display=is2d?"none":"";
  document.getElementById("expAxisItalicToggle")
    .setAttribute("aria-pressed",exp.axisItalic?"true":"false");
  document.getElementById("expAxesToggle")
    .setAttribute("aria-pressed",exp.showAxes?"true":"false");
  document.getElementById("expAxisStyle").value=exp.axisStyle;
  document.getElementById("expTickDir").value=exp.tickDir;
  document.getElementById("expTickLen").value=exp.tickLen;
  document.getElementById("expTickLenVal").textContent=fmt(exp.tickLen);
  document.getElementById("expGridMode").value=exp.gridMode;
  document.getElementById("expGridStyle").value=exp.gridStyle;
  var gridOn=exp.gridMode!=="off";
  document.getElementById("expGridRow").style.opacity=gridOn?"1":".38";
  document.getElementById("expGridAlpha").disabled=!gridOn;
  document.getElementById("expGridAlpha").value=Math.round(exp.gridI*100);
  document.getElementById("expGridAlphaVal").textContent=Math.round(exp.gridI*100)+"%";
  document.getElementById("expLogXToggle")
    .setAttribute("aria-pressed",exp.logX?"true":"false");
  document.getElementById("expLogYToggle")
    .setAttribute("aria-pressed",exp.logY?"true":"false");
  document.getElementById("expXmin").value=fmtInputNum(exp.xmin);
  document.getElementById("expXmax").value=fmtInputNum(exp.xmax);
  document.getElementById("expYmin").value=fmtInputNum(exp.ymin);
  document.getElementById("expYmax").value=fmtInputNum(exp.ymax);
  document.getElementById("expStepX").value=fmtInputNum(exp.stepX);
  document.getElementById("expStepY").value=fmtInputNum(exp.stepY);
  document.getElementById("expNumFormat").value=exp.numFormat;
  setSegPressed("expDecimalSeg","data-sep",exp.decimalSep);
  document.getElementById("expDecimals").value=
    exp.decimals===null?"auto":String(exp.decimals);
  setSegPressed("expFormatSeg","data-format",exp.format);
  document.getElementById("expSubfig").value=String(exp.subfig);
  var presetSel=document.getElementById("expPreset");
  presetSel.value=exp.presetW+"x"+exp.presetH;
  document.getElementById("expWidthCm").value=fmtInputNum(physWidthCm());
  document.getElementById("expHeightCm").value=fmtInputNum(physHeightCm());
  setSegPressed("expDpiSeg","data-dpi",exp.dpi);
  document.getElementById("expColSingle").setAttribute("aria-pressed",
    exp.sizeMode==="cm"&&Math.abs(exp.widthCm-8.5)<0.01?"true":"false");
  document.getElementById("expColDouble").setAttribute("aria-pressed",
    exp.sizeMode==="cm"&&Math.abs(exp.widthCm-17)<0.01?"true":"false");
  [["expMarginTop",exp.margins.top],["expMarginBottom",exp.margins.bottom],
   ["expMarginLeft",exp.margins.left],["expMarginRight",exp.margins.right]
  ].forEach(function(pair){
    document.getElementById(pair[0]).value=pair[1];
    document.getElementById(pair[0]+"Val").textContent=pair[1];
  });
  document.getElementById("expSizeInfo").textContent=
    exp.presetW+" × "+exp.presetH+" px · "+
    fmtInputNum(Math.round(physWidthCm()*10)/10)+" × "+
    fmtInputNum(Math.round(physHeightCm()*10)/10)+" cm · "+
    effectiveDpi()+" dpi · "+exp.format.toUpperCase();
  document.getElementById("exportConfirm").innerHTML=
    icon("download")+"<span>Exportar "+exp.format.toUpperCase()+"</span>";
  syncQuadrantUI();
}
function setExportSize(w,h){
  var oldL=exportLayout(exp.presetW,exp.presetH);
  exp.presetW=Math.max(200,Math.round(w));
  exp.presetH=Math.max(200,Math.round(h));
  var newL=exportLayout(exp.presetW,exp.presetH);
  exp.view2.scale*=newL.pw/Math.max(50,oldL.pw);
  exp.view3.scale*=Math.min(newL.pw,newL.ph)/Math.max(50,Math.min(oldL.pw,oldL.ph));
  reframeQuadrantIfActive();
  syncExportControls();
  sizePreview();
}
function applyPhysicalSize(){
  exp.sizeMode="cm";
  setExportSize(cmToPx(exp.widthCm,exp.dpi),cmToPx(exp.heightCm,exp.dpi));
}
function openExport(){
  exp.title=document.getElementById("graphTitle").value;
  exp.quadrant="all"; exp.quadMoved=false;
  initExpViewFromMain();
  buildCurveControls();
  buildAnnotations();
  syncExportControls();
  presetConfirmDeleteId=null; presetRenamingId=null;
  renderPresetList();
  document.getElementById("expPresetName").value=nextPresetName();
  setPresetMenu(false);
  exp.open=true;
  document.getElementById("exportModal").hidden=false;
  document.getElementById("exportControls").scrollTop=0;
  requestAnimationFrame(function(){
    sizePreview();
    document.getElementById("exportClose").focus();
  });
}
function closeExport(){
  /* guarda os ajustes do estilo ativo para reaparecerem ao reabrir/recarregar */
  if (exp.open) snapshotCurrentStyle();
  setPresetMenu(false);
  exp.open=false;
  document.getElementById("exportModal").hidden=true;
  document.getElementById("exportBtn").focus();
}
function downloadBlob(blob,name){
  var url=URL.createObjectURL(blob);
  var a=document.createElement("a");
  a.download=name; a.href=url;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function(){ URL.revokeObjectURL(url); },4000);
}
function doExport(){
  var title=(exp.title||document.getElementById("graphTitle").value||"grafico")
    .normalize("NFD").replace(/[̀-ͯ]/g,"")
    .toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"grafico";
  var quadSuffix=(state.mode==="2d"&&exp.quadrant!=="all"&&exp.subfig===1)
    ?"-quadrante-"+exp.quadrant:"";
  var base=title+(state.mode==="3d"?"-3d":quadSuffix);
  if (exp.format==="svg"){
    downloadBlob(new Blob([buildSVG()],{type:"image/svg+xml;charset=utf-8"}),
      base+".svg");
  } else if (exp.format==="pdf"){
    downloadBlob(new Blob([buildPDF()],{type:"application/pdf"}),base+".pdf");
  } else {
    var off=document.createElement("canvas");
    off.width=exp.presetW; off.height=exp.presetH;
    renderExport(off.getContext("2d"),exp.presetW,exp.presetH);
    var a=document.createElement("a");
    a.download=base+".png";
    a.href=off.toDataURL("image/png");
    document.body.appendChild(a); a.click(); a.remove();
  }
  var quadName=quadSuffix?" · "+QUAD_INFO[exp.quadrant].name:"";
  var fmtLabel=exp.format.toUpperCase();
  closeExport();
  toast(fmtLabel+" exportado ("+exp.presetW+"×"+exp.presetH+")"+quadName+".");
}
function initExportControls(){
  document.getElementById("exportClose").innerHTML=icon("close");
  document.getElementById("expPresetsBtn").innerHTML=
    icon("bookmark")+"<span>Presets</span>"+
    '<span class="preset-count" id="expPresetCount" hidden></span>'+
    '<span class="preset-chevron" aria-hidden="true">'+icon("chevronUp")+"</span>";
  document.getElementById("expPresetsBtn").onclick=function(){
    setPresetMenu(!presetMenuOpen);
  };
  document.getElementById("expPresetMenuClose").innerHTML=icon("close");
  document.getElementById("expPresetMenuClose").onclick=function(){
    setPresetMenu(false,true);
  };
  document.addEventListener("pointerdown",function(ev){
    if (!presetMenuOpen) return;
    var wrap=document.getElementById("expPresetWrap");
    if (wrap&&!wrap.contains(ev.target)) setPresetMenu(false);
  });
  document.getElementById("expSavePreset").innerHTML=
    icon("bookmark")+"<span>Salvar preset</span>";
  document.getElementById("expSavePreset").onclick=saveCurrentPreset;
  document.getElementById("expPresetName").addEventListener("keydown",function(ev){
    if (ev.key==="Enter"){ ev.preventDefault(); saveCurrentPreset(); }
  });
  renderPresetList();
  document.getElementById("expRecenter").innerHTML=icon("crosshair")+"<span>Recentralizar</span>";
  document.getElementById("exportClose").onclick=closeExport;
  document.getElementById("exportCancel").onclick=closeExport;
  document.getElementById("exportConfirm").onclick=doExport;
  var backdrop=document.getElementById("exportModal");
  backdrop.addEventListener("pointerdown",function(ev){
    if (ev.target===backdrop) closeExport();
  });
  document.addEventListener("keydown",function(ev){
    if (!exp.open||ev.key!=="Escape") return;
    if (presetMenuOpen) setPresetMenu(false,true);
    else closeExport();
  });
  document.getElementById("expRecenter").onclick=function(){
    exp.xmin=exp.xmax=exp.ymin=exp.ymax=null;
    recenterExp();
    syncExportControls();
  };
  document.getElementById("expUseView").onclick=function(){
    exp.xmin=exp.xmax=exp.ymin=exp.ymax=null;
    initExpViewFromMain();
    exp.quadrant="all"; exp.quadMoved=false;
    syncExportControls();
    requestPreview();
  };
  Array.prototype.forEach.call(
    document.querySelectorAll("#expQuadrantSec .quad-cell"),function(b){
      b.onclick=function(){ setQuadrant(+b.getAttribute("data-quad")); };
    });
  document.getElementById("expQuadAll").onclick=function(){ setQuadrant("all"); };

  /* estilo */
  Array.prototype.forEach.call(document.querySelectorAll("[data-journal]"),function(b){
    b.onclick=function(){ applyJournal(b.getAttribute("data-journal")); };
  });
  var title=document.getElementById("expTitle");
  title.addEventListener("input",function(){
    exp.title=title.value;
    document.getElementById("graphTitle").value=title.value;
    reframeQuadrantIfActive();
    requestPreview();
  });
  document.getElementById("expPalette").addEventListener("change",function(ev){
    exp.paletteMode=ev.target.value; requestPreview();
  });
  document.getElementById("expFontFamily").addEventListener("change",function(ev){
    exp.fontFamily=ev.target.value; requestPreview();
  });
  [["expFontTitle","fontTitlePt"],["expFontAxis","fontAxisPt"],
   ["expFontTick","fontTickPt"],["expFontLegend","fontLegendPt"]
  ].forEach(function(pair){
    document.getElementById(pair[0]).addEventListener("input",function(ev){
      exp[pair[1]]=parseFloat(ev.target.value);
      document.getElementById(pair[0]+"Val").textContent=fmt(exp[pair[1]])+" pt";
      reframeQuadrantIfActive();
      requestPreview();
    });
  });
  document.getElementById("expLegendToggle").onclick=function(){
    exp.showLegend=!exp.showLegend;
    reframeQuadrantIfActive();
    syncExportControls(); requestPreview();
  };
  document.getElementById("expLegendBorderToggle").onclick=function(){
    exp.legendBorder=!exp.legendBorder;
    syncExportControls(); requestPreview();
  };
  document.getElementById("expLegendPos").addEventListener("change",function(ev){
    exp.legendPos=ev.target.value;
    reframeQuadrantIfActive();
    requestPreview();
  });
  document.getElementById("expLegendBorderW").addEventListener("input",function(ev){
    exp.legendBorderW=parseFloat(ev.target.value);
    document.getElementById("expLegendBorderWVal").textContent=fmt(exp.legendBorderW);
    requestPreview();
  });
  Array.prototype.forEach.call(document.querySelectorAll("#expBgSeg button"),function(b){
    b.onclick=function(){
      exp.bg=b.getAttribute("data-bg"); syncExportControls(); requestPreview();
    };
  });
  document.getElementById("expNotableToggle").onclick=function(){
    exp.showNotable=!exp.showNotable; syncExportControls(); requestPreview();
  };

  /* eixos */
  [["expAxisX","axisX"],["expAxisY","axisY"],["expAxisZ","axisZ"],
   ["expUnitX","unitX"],["expUnitY","unitY"],["expUnitZ","unitZ"]
  ].forEach(function(pair){
    document.getElementById(pair[0]).addEventListener("input",function(ev){
      exp[pair[1]]=ev.target.value; requestPreview();
    });
  });
  document.getElementById("expAxisItalicToggle").onclick=function(){
    exp.axisItalic=!exp.axisItalic; syncExportControls(); requestPreview();
  };
  document.getElementById("expAxesToggle").onclick=function(){
    exp.showAxes=!exp.showAxes; syncExportControls(); requestPreview();
  };
  document.getElementById("expAxisStyle").addEventListener("change",function(ev){
    exp.axisStyle=ev.target.value;
    reframeQuadrantIfActive(); requestPreview();
  });
  document.getElementById("expTickDir").addEventListener("change",function(ev){
    exp.tickDir=ev.target.value; requestPreview();
  });
  document.getElementById("expTickLen").addEventListener("input",function(ev){
    exp.tickLen=parseFloat(ev.target.value);
    document.getElementById("expTickLenVal").textContent=fmt(exp.tickLen);
    requestPreview();
  });
  document.getElementById("expGridMode").addEventListener("change",function(ev){
    exp.gridMode=ev.target.value; syncExportControls(); requestPreview();
  });
  document.getElementById("expGridStyle").addEventListener("change",function(ev){
    exp.gridStyle=ev.target.value; requestPreview();
  });
  document.getElementById("expGridAlpha").addEventListener("input",function(ev){
    exp.gridI=parseInt(ev.target.value,10)/100;
    document.getElementById("expGridAlphaVal").textContent=ev.target.value+"%";
    requestPreview();
  });
  function toggleLog(axis){
    if (axis==="x"){
      exp.logX=!exp.logX;
      if (exp.logX&&!(exp.xmin>0&&exp.xmax>exp.xmin)){
        exp.xmin=0.1; exp.xmax=10;
      }
    } else {
      exp.logY=!exp.logY;
      if (exp.logY&&!(exp.ymin>0&&exp.ymax>exp.ymin)){
        exp.ymin=0.1; exp.ymax=10;
      }
    }
    if ((exp.logX||exp.logY)&&exp.axisStyle==="cross") exp.axisStyle="article";
    exp.quadrant="all"; exp.quadMoved=false;
    syncExportControls(); requestPreview();
  }
  document.getElementById("expLogXToggle").onclick=function(){ toggleLog("x"); };
  document.getElementById("expLogYToggle").onclick=function(){ toggleLog("y"); };
  [["expXmin","xmin"],["expXmax","xmax"],["expYmin","ymin"],["expYmax","ymax"],
   ["expStepX","stepX"],["expStepY","stepY"]
  ].forEach(function(pair){
    document.getElementById(pair[0]).addEventListener("change",function(ev){
      var v=parseNumInput(ev.target.value);
      if (ev.target.value.trim()&&v===null){
        toast("Valor inválido.");
        syncExportControls(); return;
      }
      if ((pair[1]==="stepX"||pair[1]==="stepY")&&v!==null&&v<=0){
        toast("O passo precisa ser maior que zero.");
        syncExportControls(); return;
      }
      var old=exp[pair[1]];
      exp[pair[1]]=v;
      if ((exp.xmin!==null&&exp.xmax!==null&&exp.xmax<=exp.xmin)||
          (exp.ymin!==null&&exp.ymax!==null&&exp.ymax<=exp.ymin)){
        exp[pair[1]]=old;
        toast("O máximo precisa ser maior que o mínimo.");
        syncExportControls(); return;
      }
      exp.quadrant="all"; exp.quadMoved=false;
      syncExportControls(); requestPreview();
    });
  });
  document.getElementById("expNumFormat").addEventListener("change",function(ev){
    exp.numFormat=ev.target.value; requestPreview();
  });
  Array.prototype.forEach.call(document.querySelectorAll("#expDecimalSeg button"),function(b){
    b.onclick=function(){
      exp.decimalSep=b.getAttribute("data-sep");
      syncExportControls(); requestPreview();
    };
  });
  document.getElementById("expDecimals").addEventListener("change",function(ev){
    exp.decimals=ev.target.value==="auto"?null:+ev.target.value;
    requestPreview();
  });

  /* anotações */
  document.getElementById("annAddText").onclick=function(){ addAnnotation("text"); };
  document.getElementById("annAddArrow").onclick=function(){ addAnnotation("arrow"); };
  document.getElementById("annAddV").onclick=function(){ addAnnotation("vline"); };
  document.getElementById("annAddH").onclick=function(){ addAnnotation("hline"); };

  /* tamanho e formato */
  Array.prototype.forEach.call(document.querySelectorAll("#expFormatSeg button"),function(b){
    b.onclick=function(){
      exp.format=b.getAttribute("data-format");
      syncExportControls(); requestPreview();
    };
  });
  document.getElementById("expSubfig").addEventListener("change",function(ev){
    exp.subfig=+ev.target.value; requestPreview();
  });
  document.getElementById("expPreset").addEventListener("change",function(ev){
    var parts=ev.target.value.split("x");
    exp.sizeMode="px";
    exp.heightCm=exp.widthCm*(+parts[1])/(+parts[0]);
    setExportSize(+parts[0],+parts[1]);
    exp.dpi=Math.round(exp.presetW/(exp.widthCm/2.54));
    syncExportControls();
  });
  document.getElementById("expColSingle").onclick=function(){
    exp.widthCm=8.5; exp.heightCm=6.4; applyPhysicalSize();
  };
  document.getElementById("expColDouble").onclick=function(){
    exp.widthCm=17; exp.heightCm=11; applyPhysicalSize();
  };
  document.getElementById("expWidthCm").addEventListener("change",function(ev){
    var v=parseNumInput(ev.target.value);
    if (v===null||v<2||v>60){ toast("Largura inválida."); syncExportControls(); return; }
    exp.widthCm=v; applyPhysicalSize();
  });
  document.getElementById("expHeightCm").addEventListener("change",function(ev){
    var v=parseNumInput(ev.target.value);
    if (v===null||v<2||v>60){ toast("Altura inválida."); syncExportControls(); return; }
    exp.heightCm=v; applyPhysicalSize();
  });
  Array.prototype.forEach.call(document.querySelectorAll("#expDpiSeg button"),function(b){
    b.onclick=function(){
      exp.dpi=+b.getAttribute("data-dpi");
      applyPhysicalSize();
    };
  });
  [["expMarginTop","top"],["expMarginBottom","bottom"],
   ["expMarginLeft","left"],["expMarginRight","right"]
  ].forEach(function(pair){
    document.getElementById(pair[0]).addEventListener("input",function(ev){
      exp.margins[pair[1]]=parseInt(ev.target.value,10);
      document.getElementById(pair[0]+"Val").textContent=ev.target.value;
      reframeQuadrantIfActive();
      requestPreview();
    });
  });

  /* arrastar / zoom dentro do preview (anotações têm prioridade) */
  var cv=document.getElementById("previewCanvas");
  var pts={}, pinch=null, dragAnn=null;
  function pos(ev){
    var r=cv.getBoundingClientRect();
    return {x:ev.clientX-r.left,y:ev.clientY-r.top};
  }
  cv.addEventListener("pointerdown",function(ev){
    cv.setPointerCapture(ev.pointerId);
    var p=pos(ev);
    pts[ev.pointerId]=p; pinch=null;
    dragAnn=null;
    if (state.mode==="2d"&&exp.subfig===1){
      var k=exp.presetW/Math.max(50,cv.getBoundingClientRect().width);
      var hit=(exp._annBoxes||[]).filter(function(box){
        return p.x*k>=box.x&&p.x*k<=box.x+box.w&&
               p.y*k>=box.y&&p.y*k<=box.y+box.h;
      })[0];
      if (hit) dragAnn={id:hit.id};
    }
    cv.classList.add("dragging");
  });
  cv.addEventListener("pointermove",function(ev){
    if (!pts[ev.pointerId]) return;
    var p=pos(ev), prev=pts[ev.pointerId];
    pts[ev.pointerId]=p;
    var ids=Object.keys(pts);
    if (ids.length===2){
      var a=pts[ids[0]], b=pts[ids[1]];
      var dist=Math.hypot(a.x-b.x,a.y-b.y);
      if (pinch) zoomExpAt((a.x+b.x)/2,(a.y+b.y)/2,dist/pinch);
      pinch=dist;
      return;
    }
    if (ids.length!==1) return;
    var dx=p.x-prev.x, dy=p.y-prev.y;
    var k=exp.presetW/Math.max(50,cv.getBoundingClientRect().width);
    if (dragAnn){
      var an=exp.annotations.filter(function(a){return a.id===dragAnn.id;})[0];
      if (an){
        var info=getExpDomain(), d=info.d, L=info.L;
        if (exp.logX) an.x*=Math.pow(10,dx*k/L.pw*(Math.log10(d.x1)-Math.log10(d.x0)));
        else an.x+=dx*k/L.pw*(d.x1-d.x0);
        if (exp.logY) an.y*=Math.pow(10,-dy*k/L.ph*(Math.log10(d.y1)-Math.log10(d.y0)));
        else an.y-=dy*k/L.ph*(d.y1-d.y0);
        requestPreview();
      }
      return;
    }
    if (state.mode==="2d"){
      var info2=getExpDomain(), d2=info2.d, L2=info2.L;
      if (exp.xmin!==null||exp.xmax!==null){
        if (exp.logX){
          var fx=Math.pow(10,-dx*k/L2.pw*(Math.log10(d2.x1)-Math.log10(d2.x0)));
          if (exp.xmin!==null) exp.xmin*=fx;
          if (exp.xmax!==null) exp.xmax*=fx;
        } else {
          var shiftX=-dx*k/L2.pw*(d2.x1-d2.x0);
          if (exp.xmin!==null) exp.xmin+=shiftX;
          if (exp.xmax!==null) exp.xmax+=shiftX;
        }
      } else {
        exp.view2.cx-=dx*k/exp.view2.scale;
      }
      if (exp.ymin!==null||exp.ymax!==null){
        if (exp.logY){
          var fy=Math.pow(10,dy*k/L2.ph*(Math.log10(d2.y1)-Math.log10(d2.y0)));
          if (exp.ymin!==null) exp.ymin*=fy;
          if (exp.ymax!==null) exp.ymax*=fy;
        } else {
          var shiftY=dy*k/L2.ph*(d2.y1-d2.y0);
          if (exp.ymin!==null) exp.ymin+=shiftY;
          if (exp.ymax!==null) exp.ymax+=shiftY;
        }
      } else {
        exp.view2.cy+=dy*k/exp.view2.scale;
      }
      markQuadMoved();
    } else {
      exp.view3.az+=dx*0.008;
      exp.view3.el=Math.min(1.45,Math.max(0.12,exp.view3.el+dy*0.006));
    }
    requestPreview();
  });
  function endPt(ev){
    delete pts[ev.pointerId];
    if (!Object.keys(pts).length){
      cv.classList.remove("dragging"); pinch=null;
      if (dragAnn){ dragAnn=null; buildAnnotations(); }
      else if (state.mode==="2d"&&
               (exp.xmin!==null||exp.xmax!==null||exp.ymin!==null||exp.ymax!==null))
        syncExportControls();
    }
  }
  cv.addEventListener("pointerup",endPt);
  cv.addEventListener("pointercancel",endPt);
  cv.addEventListener("wheel",function(ev){
    ev.preventDefault();
    var p=pos(ev);
    zoomExpAt(p.x,p.y,Math.exp(-ev.deltaY*0.0016));
  },{passive:false});
  window.addEventListener("resize",function(){ if (exp.open) sizePreview(); });
}
/* ---------- barra superior e controles ---------- */
function setMode(mode){
  if (state.mode===mode) return;
  state.mode=mode;
  state.hover=null; state.pinned=null;
  document.getElementById("mode2d").setAttribute("aria-pressed",mode==="2d"?"true":"false");
  document.getElementById("mode3d").setAttribute("aria-pressed",mode==="3d"?"true":"false");
  document.getElementById("notableBtn").style.display = mode==="2d" ? "" : "none";
  document.getElementById("coords").textContent =
    mode==="3d" ? "arraste para girar · role para zoom" : "";
  renderPanel();
  requestDraw();
}
function recenter(){
  if (state.mode==="2d") state.view2={cx:0,cy:0,scale:56};
  else state.view3={az:-0.65,el:1.02,scale:fitScale3(plotW,plotH),range:5.5};
  state.pinned=null;
  requestDraw();
}
function initControls(){
  document.getElementById("gridBtn").innerHTML=icon("grid");
  document.getElementById("notableBtn").innerHTML=icon("notable");
  document.getElementById("exportBtn").innerHTML=icon("download")+"<span>Exportar</span>";
  document.getElementById("fsBtn").innerHTML=icon("expand");
  document.getElementById("addBtn").innerHTML=icon("plus");
  document.getElementById("recenter").innerHTML=icon("crosshair");
  document.getElementById("mode2d").onclick=function(){setMode("2d");};
  document.getElementById("mode3d").onclick=function(){setMode("3d");};
  var gridBtn=document.getElementById("gridBtn");
  gridBtn.onclick=function(){
    state.showGrid=!state.showGrid;
    gridBtn.setAttribute("aria-pressed",state.showGrid?"true":"false");
    requestDraw();
  };
  var notableBtn=document.getElementById("notableBtn");
  notableBtn.onclick=function(){
    state.showNotable=!state.showNotable;
    notableBtn.setAttribute("aria-pressed",state.showNotable?"true":"false");
    if (!state.showNotable) state.pinned=null;
    requestDraw();
  };
  document.getElementById("exportBtn").onclick=openExport;
  initExportControls();
  document.getElementById("fsBtn").onclick=function(){
    var ws=document.getElementById("workspace");
    if (document.fullscreenElement) document.exitFullscreen().catch(function(){});
    else if (ws.requestFullscreen) ws.requestFullscreen().catch(function(){});
  };
  document.addEventListener("fullscreenchange",function(){
    document.getElementById("fsBtn").innerHTML=
      icon(document.fullscreenElement?"compress":"expand");
    setTimeout(resizeCanvas,60);
  });
  document.getElementById("zoomIn").onclick=function(){zoomAt(plotW/2,plotH/2,1.35);};
  document.getElementById("zoomOut").onclick=function(){zoomAt(plotW/2,plotH/2,1/1.35);};
  document.getElementById("recenter").onclick=recenter;
  var addInput=document.getElementById("addInput");
  function submitAdd(){
    var text=addInput.value.trim();
    addInput.value="";
    addEquation(text);
    if (text) addInput.focus();
  }
  addInput.addEventListener("keydown",function(ev){
    if (ev.key==="Enter"){ ev.preventDefault(); submitAdd(); }
  });
  document.getElementById("addBtn").onclick=submitAdd;
  var panel=document.getElementById("panel");
  var handle=document.getElementById("drawerHandle");
  handle.onclick=function(){
    var collapsed=panel.classList.toggle("is-collapsed");
    handle.setAttribute("aria-expanded",collapsed?"false":"true");
    setTimeout(resizeCanvas,380);
  };
  initPanelResize(panel,handle);
}

/* painel de equações redimensionável: largura no layout lateral,
   altura na gaveta inferior do celular */
function initPanelResize(panel,handle){
  var resizer=document.getElementById("panelResizer");
  var workspace=document.getElementById("workspace");
  var mobileMq=window.matchMedia("(max-width:760px)");
  function clamp(v,lo,hi){ return Math.min(hi,Math.max(lo,v)); }
  function applyWidth(w){
    var max=Math.max(220,workspace.clientWidth-240);
    w=Math.round(clamp(w,220,Math.min(560,max)));
    panel.style.setProperty("--panel-w",w+"px");
    resizer.setAttribute("aria-valuenow",w);
    resizeCanvas();
    return w;
  }
  function applyHeight(h){
    var max=Math.max(140,workspace.clientHeight-160);
    h=Math.round(clamp(h,140,max));
    panel.classList.remove("is-collapsed");
    handle.setAttribute("aria-expanded","true");
    panel.style.height=h+"px";
    panel.style.maxHeight="none";
    resizer.setAttribute("aria-valuenow",h);
    resizeCanvas();
    return h;
  }
  function syncOrientation(){
    resizer.setAttribute("aria-orientation",mobileMq.matches?"horizontal":"vertical");
  }
  syncOrientation();
  if (mobileMq.addEventListener) mobileMq.addEventListener("change",syncOrientation);

  var drag=null;
  resizer.addEventListener("pointerdown",function(ev){
    if (ev.button!==undefined&&ev.button>0) return;
    ev.preventDefault();
    var mobile=mobileMq.matches;
    drag={id:ev.pointerId,mobile:mobile,
          startX:ev.clientX,startY:ev.clientY,
          startW:panel.getBoundingClientRect().width,
          startH:panel.getBoundingClientRect().height};
    try{ resizer.setPointerCapture(ev.pointerId); }catch(e){}
    resizer.classList.add("is-dragging");
    panel.classList.add("is-resizing");
    document.body.classList.add("is-resizing-panel",
      mobile?"is-resizing-panel-y":"is-resizing-panel-x");
  });
  resizer.addEventListener("pointermove",function(ev){
    if (!drag||ev.pointerId!==drag.id) return;
    if (drag.mobile) applyHeight(drag.startH-(ev.clientY-drag.startY));
    else applyWidth(drag.startW+(ev.clientX-drag.startX));
  });
  function endDrag(ev){
    if (!drag||ev.pointerId!==drag.id) return;
    drag=null;
    resizer.classList.remove("is-dragging");
    panel.classList.remove("is-resizing");
    document.body.classList.remove("is-resizing-panel",
      "is-resizing-panel-x","is-resizing-panel-y");
    resizeCanvas();
  }
  resizer.addEventListener("pointerup",endDrag);
  resizer.addEventListener("pointercancel",endDrag);
  resizer.addEventListener("dblclick",function(){
    if (mobileMq.matches){
      panel.style.height=""; panel.style.maxHeight="";
    } else {
      panel.style.removeProperty("--panel-w");
    }
    resizeCanvas();
  });
  resizer.addEventListener("keydown",function(ev){
    var step=ev.shiftKey?48:16, used=true;
    var r=panel.getBoundingClientRect();
    if (mobileMq.matches){
      if (ev.key==="ArrowUp") applyHeight(r.height+step);
      else if (ev.key==="ArrowDown") applyHeight(r.height-step);
      else used=false;
    } else {
      if (ev.key==="ArrowRight") applyWidth(r.width+step);
      else if (ev.key==="ArrowLeft") applyWidth(r.width-step);
      else used=false;
    }
    if (used) ev.preventDefault();
  });
}

/* ---------- início ---------- */
readTheme();
renderRail();
initControls();
renderPanel();
resizeCanvas();
restoreActiveStyleSnapshot();
if (window.ResizeObserver)
  new ResizeObserver(resizeCanvas).observe(document.getElementById("plotWrap"));
window.addEventListener("resize",resizeCanvas);
</script>
</body>
</html>
```
