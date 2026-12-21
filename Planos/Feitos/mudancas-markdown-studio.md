# PaperDash — Mudanças de interface do Markdown Studio

> **Para a IA que vai implementar:** este documento descreve um conjunto de
> mudanças de interface já prototipadas e aprovadas pelo dono do projeto
> (Gabriel) para o **Markdown Studio** do PaperDash. Aplique as mudanças no
> código original, principalmente em `js/markdown-studio.js` (e CSS em
> `styles.css` quando necessário), reaproveitando as funções e o estado que já
> existem. Não mude o comportamento de edição, preview, exportação nem o
> formato dos dados salvos, exceto onde este documento diz explicitamente.
> Ao final, confira o checklist da seção 9.

## 0. Contexto rápido

- O Markdown Studio hoje tem, no topo: botão **Arquivos**, botão **Sumário**,
  campo com o nome do arquivo (`#md-studio-title-input` + sufixo `.md`),
  campo de pasta (`#md-studio-folder-input`, ex.: "Geral") e botão
  **Exportar**. Numa segunda linha: **Quebra**, **Sync**, **Localizar**,
  alternância **Editor / Dividido / Preview** e botão **Formatação**, que
  mostra/esconde a barra de formatação (`#md-studio-format-bar`).
- Estado relevante já existente em `MarkdownStudio.state`:
  `viewMode` (`"editor" | "split" | "preview"`), `wordWrap`,
  `formatBarOpen`, `syncScroll`, `folderFilter`.
- Funções existentes a reaproveitar: `toggleWordWrap()`, `toggleSyncScroll()`,
  `toggleFormatBar()` (ou equivalente), `toggleFindBar()`, `toggleToc()`,
  `renderToc()`, `setViewMode()` (ou equivalente), `updateActiveFolder()`.

As mudanças são 8, todas de interface:

1. Menu de configurações (engrenagem) reunindo Formatação, Quebra, Sync e Localizar.
2. Novos padrões: formatação **desativada** e quebra **ativada** ao abrir.
3. Botões Arquivos e Sumário só com símbolo (sem texto).
4. Selos H1–H6 no sumário.
5. Gerenciador de arquivos flutuante estilo Windows/Linux (igual ao do SPICE Studio).
6. Botões Editor/Dividido/Preview viram ícones.
7. Esses três botões viram abinhas semicirculares meio escondidas sob o nome do arquivo.
8. Remover o campo de nome da pasta ao lado do Exportar.

---

## 1. Menu de configurações (engrenagem)

**O que muda**

- Os botões **Formatação**, **Quebra**, **Sync** e **Localizar** saem da
  barra e vão para dentro de um **menu de configurações**.
- O menu é aberto por um botão de **engrenagem, apenas o símbolo** (sem
  texto e sem setinha), colocado **exatamente onde hoje fica o botão
  Formatação** (à direita da alternância Editor/Dividido/Preview).
- Dentro do menu:
  - **Formatação**, **Quebra** e **Sync** são **interruptores liga/desliga**
    (toggle switch) com o estado atual visível.
    - O interruptor **Formatação** mostra/esconde de vez a barrinha de
      formatação (H1, negrito, itálico etc.) — é o mesmo comportamento do
      botão atual, só que como toggle dentro do menu.
    - **Quebra** liga/desliga a quebra de linha do editor (comportamento
      atual de `toggleWordWrap()`).
    - **Sync** liga/desliga a rolagem sincronizada editor↔preview
      (comportamento atual de `toggleSyncScroll()`).
  - **Localizar e substituir** é um item de menu que fecha o menu e abre a
    barra de localizar/substituir existente (`toggleFindBar()`).
- O menu fecha ao clicar fora, ao apertar Esc e ao escolher "Localizar".
  Os toggles **não** fecham o menu ao serem alternados (dá para mexer em
  vários seguidos).
- O botão de engrenagem mantém `title` e `aria-label`
  "Configurações do editor" e `aria-haspopup="menu"` / `aria-expanded`.

**Implementação sugerida**

- Remover da segunda linha os botões `#md-studio-wrap-btn`,
  `#md-studio-sync-btn`, `#md-studio-find-btn` e
  `#md-studio-format-toggle-btn`.
- Criar `#md-studio-config-btn` (só o SVG da engrenagem) e
  `#md-studio-config-menu` (popover absoluto, tema slate/índigo igual aos
  outros menus do módulo, ex.: menu de Exportar).
- Cada toggle chama a função existente correspondente e reflete o estado
  (`state.formatBarOpen`, `state.wordWrap`, `state.syncScroll`) com
  `aria-checked`. Ao abrir o menu, sincronizar os toggles com o estado.
- Com isso, a segunda linha da barra deixa de existir como linha própria
  (ver seção 7): a engrenagem sobe para a linha principal, ao lado do
  Exportar.

## 2. Novos padrões ao abrir

- **Formatação desativada por padrão**: a barra de formatação abre oculta.
  Ou seja, o padrão de `formatBarOpen` passa a ser `false`
  (hoje: `formatBarOpen: parsed.formatBarOpen !== undefined ? !!parsed.formatBarOpen : true`
  e `formatBarOpen: true` no estado inicial — trocar o padrão para `false`).
- **Quebra ativada por padrão**: `wordWrap` já é `true` por padrão; manter
  e garantir que o toggle no menu já venha ligado.
- Se o usuário já tiver preferência salva, respeitar a preferência salva;
  o novo padrão vale para quem ainda não tem nada salvo. (Se preferir forçar
  a migração uma única vez, seguir o padrão já usado no código para
  `wrapV2Applied`.)
- A tela deve abrir já no estado certo, sem "piscar" a barra de formatação.

## 3. Botões Arquivos e Sumário só com símbolo

- **Arquivos**: remover o texto, deixar só o ícone de **pasta**.
- **Sumário**: remover o texto, deixar só um ícone de **índice/lista
  hierárquica** (linhas com recuo, representando níveis de título).
- Manter `title` e `aria-label` ("Arquivos", "Sumário") e o comportamento
  atual dos dois botões (o de Arquivos muda de comportamento na seção 5).
- Tamanho e estilo consistentes com os outros botões só de ícone da barra
  (engrenagem etc.).

## 4. Selos de nível no sumário

- Cada item do sumário (`#md-studio-toc-list`, gerado em `renderToc()`)
  ganha um **selo com o nível do título: H1, H2, H3, H4, H5 ou H6** — o
  mesmo símbolo usado na barra de formatação — ao lado do texto do título.
- Peso visual decrescente conforme o nível aprofunda:
  - **H1**: selo sólido em índigo, texto do item em negrito.
  - **H2**: selo com fundo índigo suave e borda.
  - **H3**: selo discreto em cinza.
  - **H4, H5, H6**: selos cada vez mais discretos (ex.: transparente,
    borda tracejada, sem borda), mantendo o recuo crescente por nível.
- O sumário deve reconhecer títulos de **H1 até H6** (se hoje ele só pega
  até H3, ampliar a regex de `#{1,3}` para `#{1,6}`).
- Passar o mouse sobre um item mostra tooltip
  `Título nível N: <texto completo>` (útil quando o título é cortado).
- Clicar no item continua navegando até o título, como hoje.

## 5. Gerenciador de arquivos flutuante (igual ao do SPICE Studio)

Esta é a mudança maior. Hoje o botão Arquivos abre um popover simples com
filtro de pasta e lista de documentos. Ele deve passar a abrir uma
**janela flutuante estilo gerenciador de arquivos de Windows/Linux**,
replicando a que já existe no SPICE Studio do próprio PaperDash:

- Referência no código: `js/spice/spice-examples-explorer.js`
  ("Gerenciador de arquivos flutuante: pastas horizontais, subpastas
  aninhadas, drag-and-drop, renomeação inline e menu de contexto") e a
  janela `.spice-float-win` em `js/spice-studio.js`
  (`#spice-examples-win`, cabeçalho com título "Arquivos" e botão ✕,
  aberta pelo botão "📁 Arquivos").

**Comportamento esperado no Markdown Studio**

- Clicar no botão de pasta (Arquivos) abre a janela flutuante **"Arquivos"**,
  arrastável pelo cabeçalho e redimensionável, com botão ✕ para fechar.
  Clicar de novo no botão de pasta fecha (toggle), como no SPICE.
- Dentro da janela:
  - **Trilha de navegação (breadcrumbs)**: ex. `Documentos › Estudos ›
    Eletrônica`, com botão de voltar; clicar num trecho da trilha navega
    para aquela pasta.
  - **Grade de itens**: pastas (ícone de pasta) e documentos `.md`
    (ícone de documento com selo "MD"), com o nome embaixo de cada um,
    como num explorador de arquivos.
  - **Subpastas aninhadas**: pastas podem conter pastas e documentos em
    vários níveis. **Duplo clique** numa pasta entra nela; **duplo clique**
    num documento abre o documento no editor (e marca o documento aberto,
    ex.: um pontinho índigo).
  - **Seleção** com clique simples (destaque visual do item selecionado).
  - **Renomeação inline**: pelo menu de contexto, por F2, ou ao criar item
    novo (já nasce em modo de renomear, Enter confirma, Esc cancela).
  - **Menu de contexto com botão direito** (e toque longo no tablet):
    sobre um item → **Abrir**, **Renomear**, **Excluir**;
    sobre o espaço vazio → **Novo documento**, **Nova pasta**,
    **Importar .md** (reaproveitar o `#md-studio-import-input` existente).
  - **Arrastar e soltar**: arrastar documentos/pastas para dentro de outra
    pasta ou para um trecho da trilha de navegação move o item.
  - **Teclas**: F2 renomeia, Delete exclui o selecionado, Enter abre,
    Backspace volta um nível.
  - Rodapé da janela com contagem, ex.: "3 pastas · 1 documento".
- **Modelo de dados**: hoje cada documento tem um campo `folder` (string,
  padrão `"Geral"`). Para suportar subpastas aninhadas, migrar para uma
  árvore de pastas (como o SPICE faz: lista de pastas com `id`, `name`,
  `parentId` e arquivos com `parentId`), migrando os documentos existentes:
  cada valor distinto de `folder` vira uma pasta na raiz e os documentos
  entram nela. Não perder nenhum documento na migração.
- A janela substitui o popover atual de arquivos
  (`#md-studio-files-popover`, `#md-studio-folder-filter`,
  `#md-studio-doc-list`) — esse popover deixa de existir.
- Tema visual slate/índigo, igual ao resto do Markdown Studio (claro e
  escuro).

## 6. Botões Editor / Dividido / Preview viram ícones

- Trocar o **texto** dos três botões de modo de visualização por **ícones
  SVG** em forma de mini-janelas:
  - **Editor**: código `</>` (ou folha com linhas de código).
  - **Dividido**: janela partida ao meio (código à esquerda, texto
    renderizado à direita).
  - **Preview**: um olho (ou folha renderizada).
- Sem texto visível; o nome de cada modo fica no `title`/`aria-label`
  ("Editor", "Dividido", "Preview") e o modo ativo é destacado em
  **índigo sólido** (com `aria-pressed` sincronizado).

## 7. Abinhas semicirculares meio escondidas sob o nome do arquivo

Os três botões de modo de visualização mudam de lugar e de forma:

- Eles **saem da linha própria** da barra. Essa linha deixa de ocupar
  espaço vertical: **o editor sobe e ocupa o espaço que ela ocupava**.
- Os três botões ficam **logo abaixo do campo do nome do arquivo**
  (`#md-studio-title-input`), **meio escondidos atrás dele**:
  - Forma de cada botão: uma **aba com as laterais retas subindo** (parte
    escondida atrás do campo do nome) e a **borda de baixo em semicírculo
    bem arredondado** (meia-elipse).
  - **Encolhido**, só aparece a **pontinha curva** do semicírculo abaixo do
    campo do nome (cerca de 11px), translúcida/discreta; a aba ativa pode
    ter a pontinha em índigo.
  - **Nada da parte de cima pode vazar por cima do campo do nome do
    arquivo** nem pelas laterais: usar um recorte duro na linha de baixo
    do campo (ex.: um contêiner com `overflow: hidden` posicionado logo
    abaixo do campo), de modo que tudo acima dessa linha seja apagado.
- **Hover por botão individual**: ao passar o mouse sobre a pontinha de um
  botão, **só aquele botão desce** e se revela por completo, **flutuando
  por cima do editor** (overlay absoluto, sem empurrar o layout e sem
  ocupar espaço vertical); os outros dois continuam encolhidos. Ao tirar o
  mouse, ele recolhe de volta. O ícone fica centralizado na parte visível
  quando revelado, e clicar troca o modo de visualização normalmente.
- **Toque (tablet)**: o primeiro toque na pontinha revela só aquele botão
  (sem trocar o modo); o segundo toque escolhe o modo e recolhe o botão.
  Foco por teclado também revela o botão.
- A engrenagem de configurações (seção 1) fica na linha principal, ao lado
  do Exportar. Em telas estreitas, garantir que as pontinhas não cubram o
  botão Exportar (no protótipo, o nome do arquivo desce para a última
  linha da barra no celular).

## 8. Remover o campo de nome da pasta

- **Apagar completamente** o campo de escrever o nome da pasta
  (`#md-studio-folder-input`, o "Geral" ao lado do Exportar), incluindo o
  `<datalist id="md-studio-folders-list">`, os estilos e o código que
  atualizava o valor dele e movia o documento ao digitar
  (`updateActiveFolder()` pode ser removida se ficar sem uso).
- As pastas continuam existindo e sendo gerenciadas pela janela de
  Arquivos (seção 5) — só some esse campo da barra.

---

## 9. Checklist de conferência

- [ ] Engrenagem (só símbolo) onde ficava o botão Formatação; menu com
      toggles Formatação/Quebra/Sync e item Localizar e substituir.
- [ ] Ao abrir: barra de formatação oculta, quebra de linha ligada.
- [ ] Arquivos e Sumário só com símbolo, com tooltip.
- [ ] Sumário com selos H1–H6 e peso visual decrescente.
- [ ] Botão Arquivos abre janela flutuante estilo explorador (breadcrumbs,
      grade, subpastas, duplo clique, renomear inline, menu de contexto,
      arrastar e soltar, F2/Delete/Enter/Backspace), sem perder documentos
      existentes na migração de pastas.
- [ ] Editor/Dividido/Preview como ícones, ativo em índigo sólido.
- [ ] Os três botões como abinhas semicirculares meio escondidas sob o nome
      do arquivo, sem vazar por cima dele, revelando um por vez no
      hover/toque, flutuando sobre o editor sem ocupar espaço vertical.
- [ ] Campo "Geral" ao lado do Exportar removido.
- [ ] Editor, preview, exportação (.md/.html/PDF), localizar/substituir e
      salvamento continuam funcionando como antes; temas claro e escuro OK;
      layout utilizável no tablet/celular.

## 10. Fora do escopo (não mexer agora)

Estas ideias foram aprovadas para rodadas futuras e **não** fazem parte
desta mudança: modo foco, tipografia de escrita com importação de fontes,
cor do texto no preview, PDF com texto selecionável via impressão, comando
de barra "/", histórico de versões, Ctrl+M para inserir imagem, toggle do
contador de palavras, sessão de escrita com cronômetro e meta, comentários
na margem, links estilo wiki `[[nome]]`, integração com a Lousa e modelos
prontos de documento.

---

## 11. Apêndice — código completo do protótipo aprovado

> **Para a IA que vai implementar:** abaixo está o **código HTML/CSS/JS
> completo do protótipo** que o Gabriel testou e aprovou, já com todas as
> mudanças das seções 1–8 aplicadas. Use-o como referência visual e de
> comportamento: copie os trechos relevantes (CSS das abinhas
> semicirculares `.view-dock`/`.seg`, menu de configurações
> `.config-menu`/`.switch`, janela de arquivos `.files-win`, selos do
> sumário `.toc-badge`/`.lvl1`–`.lvl6`, ícones SVG e a lógica JS
> correspondente) e **adapte** ids/classes ao padrão do código original
> (`md-studio-*`, Tailwind + `styles.css`, estado em
> `MarkdownStudio.state`). **Não** substitua o `markdown-studio.js` por
> este arquivo: o protótipo é uma página isolada, sem IndexedDB, sem
> KaTeX/Mermaid reais e com documentos de exemplo — ele serve para mostrar
> exatamente como a interface deve ficar e se comportar.

````html
<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="color-scheme" content="dark" />
<link rel="icon" href="data:," />
<title>Markdown Studio — Protótipo</title>
<!--
  ============================================================================
  MARKDOWN STUDIO — PROTÓTIPO (PaperDash)
  ============================================================================
  Réplica interativa da tela atual do Markdown Studio do PaperDash.
  Este arquivo é o ESQUELETO BASE: as próximas ideias aprovadas (modo foco,
  tipografia de escrita, etc.) serão adicionadas aqui, de forma incremental,
  editando por cima desta estrutura — sem refazer do zero.

  Organização do código:
    1. CSS ............ tema escuro slate + índigo (padrão ao abrir), layout e painéis
    2. HTML ........... barra lateral, barras do módulo, editor e preview
    3. JS — Estado .... documento atual e preferências da tela
    4. JS — Render .... renderizador Markdown próprio (GFM básico, sem libs)
    5. JS — Editor .... destaque de sintaxe, estatísticas, atalhos
    6. JS — Ações ..... formatação, menus, exportação, modos de visualização
    7. JS — Arquivos .. janela flutuante estilo gerenciador (como no SPICE)
  ============================================================================
-->
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet" />
<style>
  /* ============================ 1. CSS — TEMA ============================ */
  :root{
    color-scheme: dark;
    --bg:#0b1220;            /* slate profundo */
    --panel:#131e33;         /* painéis e barras */
    --panel-soft:#0f172a;    /* slate-900: campos, gutter, cabeçalhos */
    --border:#26354d;
    --border-soft:#1c2942;
    --text:#f1f5f9;          /* slate-100 */
    --text-2:#cbd5e1;        /* slate-300 */
    --text-3:#94a3b8;        /* slate-400 */
    --text-4:#64748b;        /* slate-500 */
    --brand:#6366f1;         /* indigo-500 */
    --brand-hover:#4f46e5;   /* indigo-600 */
    --brand-soft:#20224a;    /* índigo translúcido sobre o painel */
    --brand-border:#4338ca;  /* indigo-700 */
    --brand-text:#a5b4fc;    /* indigo-300 */
    --ok:#34d399;            /* emerald-400 */
    --code-bg:#0a0f1c;
    --code-text:#e2e8f0;
    --shadow:0 1px 2px rgba(0,0,0,.35);
    --shadow-lg:0 12px 32px rgba(0,0,0,.55);
    /* Destaque de sintaxe do editor */
    --syn-head:#818cf8; --syn-bold:#f8fafc; --syn-code:#f472b6;
    --syn-link:#38bdf8; --syn-mark:#64748b; --syn-math:#c084fc;
    --syn-quote:#94a3b8; --syn-fence:#fbbf24;
  }
  *{box-sizing:border-box}
  html,body{height:100%}
  body{
    margin:0; background:var(--bg); color:var(--text);
    font-family:"Inter",system-ui,-apple-system,"Segoe UI",sans-serif;
    font-size:14px; -webkit-font-smoothing:antialiased;
    padding-bottom:max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px));
  }
  button{font:inherit; cursor:pointer; background:none; border:none; color:inherit; min-height:2rem}
  input{font:inherit}
  ::selection{background:rgba(99,102,241,.28)}

  /* ========================== 1. CSS — LAYOUT ========================== */
  .app{display:flex; height:100dvh; overflow:hidden}

  /* Barra lateral estreita, só ícones (menus colapsados do PaperDash) */
  .sidebar{
    width:60px; flex-shrink:0; display:flex; flex-direction:column; align-items:center;
    gap:6px; padding:14px 8px; border-right:1px solid var(--border);
    background:color-mix(in srgb, var(--panel) 55%, transparent);
  }
  .side-btn{
    width:42px; height:42px; border-radius:13px; display:flex; align-items:center; justify-content:center;
    color:var(--text-3); transition:background .15s,color .15s; position:relative;
  }
  .side-btn svg{width:20px;height:20px}
  .side-btn:hover{background:var(--panel-soft); color:var(--text)}
  .side-btn.active{background:var(--brand); color:#fff; box-shadow:0 4px 14px rgba(79,70,229,.35)}
  .side-spacer{flex:1}
  .side-version{font-family:"JetBrains Mono",monospace; font-size:9px; color:var(--text-4); writing-mode:vertical-rl}

  /* Área principal do módulo */
  .main{flex:1; min-width:0; display:flex; flex-direction:column; gap:10px; padding:16px 20px 14px}
  .toolbar{
    background:var(--panel); border:1px solid var(--border); border-radius:18px;
    box-shadow:var(--shadow); padding:10px 12px; display:flex; flex-direction:column; gap:0;
  }
  .tb-row{display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap}
  .tb-row + .tb-row{margin-top:8px; padding-top:8px; border-top:1px solid var(--border-soft)}
  .tb-group{display:flex; align-items:center; gap:6px; flex-wrap:wrap}
  .tb-group.grow{flex:1}
  .tb-group.end{justify-content:flex-end}

  .btn{
    display:inline-flex; align-items:center; gap:6px; padding:6px 11px; border-radius:11px;
    font-size:12px; font-weight:500; color:var(--text-2);
    background:var(--panel-soft); border:1px solid var(--border); transition:background .15s,color .15s,border-color .15s;
  }
  .btn:hover{background:var(--border-soft); color:var(--text)}
  .btn svg{width:14px;height:14px}
  .btn.on{background:var(--brand-soft); border-color:var(--brand-border); color:var(--brand-text); font-weight:600}
  .btn.primary{background:var(--brand); border-color:var(--brand); color:#fff; font-weight:600; padding:6px 14px}
  .btn.primary:hover{background:var(--brand-hover)}

  .title-zone{position:relative; display:flex; justify-content:center; min-width:0}
  .title-wrap{position:relative; z-index:2; display:flex; align-items:center; justify-content:center; gap:6px; min-width:0}
  .title-input{
    width:210px; max-width:44vw; text-align:center; padding:6px 10px; border-radius:11px;
    font-size:12px; font-weight:600; color:var(--text);
    background:var(--panel-soft); border:1px solid var(--border); outline:none;
  }
  .title-input:focus{border-color:var(--brand)}
  .ext-badge{
    padding:5px 8px; border-radius:8px; font-family:"JetBrains Mono",monospace; font-size:11px; font-weight:600;
    background:var(--border-soft); border:1px solid var(--border); color:var(--text-3); user-select:none;
  }

  /* Alternância Editor / Dividido / Preview — só ícones (mini-janelas):
     código = editor, janela partida = dividido, olho = preview.
     Cada botão é uma aba: laterais retas subindo para trás do campo do
     nome do arquivo e a borda de baixo em semicírculo bem arredondado
     (meia-elipse). Encolhido, só a pontinha curva do semicírculo aparece,
     translúcida, logo abaixo do campo — o ícone fica escondido atrás
     dele. O hover é por botão individual: ao passar o mouse sobre a
     pontinha de um deles, só aquele desce e se revela por completo
     (flutuando sobre o editor, mantendo o formato de aba, com o ícone
     centralizado na parte visível); os outros dois continuam encolhidos.
     No toque, tocar na pontinha de um botão revela só ele; tocar de novo
     escolhe o modo. Pelo teclado, o foco revela o botão focado. Nada
     disso ocupa espaço vertical nem empurra o layout — a antiga linha
     deles saiu da barra. */
  .view-dock{
    position:absolute; top:100%; left:calc(50% - 22px); transform:translateX(-50%); z-index:1;
    /* Recorte duro na linha de baixo do campo do nome: o dock começa
       exatamente nela e o overflow:hidden apaga tudo o que estiver
       acima — a parte reta das abas fica atrás do campo e nunca vaza
       por cima dele nem pelas laterais, mesmo quando o campo é mais
       estreito que o conjunto das três abas. A altura e o padding
       lateral só dão respiro para a aba revelada e sua sombra. */
    height:64px; padding:0 24px; overflow:hidden; pointer-events:none;
    display:flex; flex-direction:column; align-items:center;
    -webkit-tap-highlight-color:transparent;
    --seg-hide:33px;   /* quanto a aba sobe para trás do campo */
    --seg-reveal:29px; /* quanto ela desce no hover (restam 4px atrás) */
  }
  .seg{
    display:inline-flex; gap:6px; flex-shrink:0; pointer-events:none;
    /* Recolhido: só a pontinha curva do semicírculo aparece abaixo do
       campo (44px de aba − 33px escondidos = 11px visíveis) */
    transform:translateY(calc(-1 * var(--seg-hide)));
  }
  .seg button{
    position:relative; width:52px; height:44px; min-height:44px;
    /* padding-top compensa os 4px que continuam atrás do campo quando
       revelado, para o ícone ficar no centro da parte visível */
    padding:4px 0 0;
    /* Laterais retas e borda de baixo em semicírculo (raio = metade da
       largura): a forma de aba/meia-elipse pedida */
    border-radius:5px 5px 26px 26px;
    display:inline-flex; align-items:center; justify-content:center;
    color:var(--text-3); background:var(--panel-soft); border:1px solid var(--border);
    opacity:.88; cursor:pointer; pointer-events:auto;
    transition:transform .22s ease,opacity .22s ease,background .15s,color .15s,
               border-color .22s ease,box-shadow .22s ease;
  }
  /* Ponte invisível acima do botão: quando ele desce no hover, a área sob
     o mouse continua sendo dele, sem piscar de volta para cima */
  .seg button::after{content:""; position:absolute; left:0; right:0; top:-4px; height:0}
  .seg button:hover::after,
  .seg button:focus-visible::after,
  .seg button.revealed::after{height:4px}
  .seg button.closed:hover::after,
  .seg button.closed:focus-visible::after{height:0}
  /* Encolhido, só a pontinha curva aparece: o ícone surge conforme a
     aba desce, já centralizado na parte visível */
  .seg button svg{width:28px; height:20px; display:block; opacity:0; transition:opacity .18s ease}
  .seg button:hover svg,
  .seg button:focus-visible svg,
  .seg button.revealed svg{opacity:1}
  .seg button.closed:hover svg,
  .seg button.closed:focus-visible svg{opacity:0}
  .seg button:hover{background:var(--border-soft); color:var(--text)}
  .seg button:focus-visible{outline:2px solid var(--brand); outline-offset:1px}
  .seg button.active{background:var(--brand); border-color:var(--brand); color:#fff}
  .seg button.active:hover{background:var(--brand-hover); color:#fff}
  /* Revelado por completo: só o botão sob o mouse / foco / toque */
  .seg button:hover,
  .seg button:focus-visible,
  .seg button.revealed{
    /* Desce até restarem só 4px atrás do campo (recortados pelo dock):
       a aba, com as laterais retas e o semicírculo, flutua sobre o
       editor sem a parte de cima passar por cima do nome */
    transform:translateY(var(--seg-reveal)); opacity:1; z-index:3;
    border-color:var(--brand-border); box-shadow:var(--shadow-lg);
  }
  .seg button.active:hover,
  .seg button.active:focus-visible,
  .seg button.active.revealed{border-color:var(--brand)}
  /* Recolhe de novo logo após escolher o modo pelo toque, mesmo com o
     hover "grudado" do toque; sai ao tirar o mouse/toque de cima */
  .seg button.closed:hover,
  .seg button.closed:focus-visible{
    transform:none; opacity:.88; box-shadow:none; border-color:var(--border);
  }
  .seg button.active.closed:hover,
  .seg button.active.closed:focus-visible{border-color:var(--brand)}
  @media (prefers-reduced-motion:reduce){
    .seg button,.seg button svg{transition:none}
  }

  /* Barra de formatação */
  .format-bar{display:flex; flex-wrap:wrap; align-items:center; gap:4px}
  .format-bar.hidden{display:none}
  .fmt-btn{
    padding:5px 9px; border-radius:9px; font-size:12px; font-weight:500; color:var(--text-2);
    border:1px solid transparent; min-height:30px; transition:background .12s,color .12s;
  }
  .fmt-btn:hover{background:var(--brand-soft); color:var(--brand-text)}
  .fmt-sep{width:1px; height:18px; background:var(--border); margin:0 3px}
  .chev{transition:transform .15s}
  .chev.open{transform:rotate(180deg)}

  /* Menus suspensos (Arquivos / Exportar) */
  .menu-wrap{position:relative}
  .menu{
    position:absolute; top:calc(100% + 6px); z-index:40; min-width:176px;
    background:var(--panel); border:1px solid var(--border); border-radius:14px;
    box-shadow:var(--shadow-lg); padding:6px; display:none; flex-direction:column; gap:2px;
  }
  .menu.open{display:flex}
  .menu.left{left:0} .menu.right{right:0}
  .menu-item{
    text-align:left; padding:7px 10px; border-radius:9px; font-size:12px; font-weight:500; color:var(--text-2);
    display:flex; align-items:center; justify-content:space-between; gap:10px; min-height:32px;
  }
  .menu-item:hover{background:var(--border-soft); color:var(--text)}
  .menu-item.active{background:var(--brand-soft); color:var(--brand-text); font-weight:600}
  .menu-item .meta{font-size:10px; color:var(--text-4); font-family:"JetBrains Mono",monospace}
  .menu-sep{height:1px; background:var(--border-soft); margin:4px 2px}

  /* Botões só de ícone: Arquivos (pasta), Sumário (índice) e Configurações (engrenagem) */
  #btn-files,#btn-toc,#btn-config{padding:6px 8px; justify-content:center}
  #btn-files svg,#btn-toc svg,#btn-config svg{width:16px; height:16px}
  .config-menu{min-width:292px; max-width:min(324px,calc(100vw - 84px)); padding:8px}
  .config-head{
    padding:4px 10px 8px; font-size:11px; font-weight:700; text-transform:uppercase;
    letter-spacing:.08em; color:var(--text-3);
  }
  .config-item{
    width:100%; display:flex; align-items:center; gap:12px; text-align:left;
    padding:9px 10px; border-radius:11px; min-height:44px; transition:background .12s;
  }
  .config-item:hover{background:var(--border-soft)}
  .config-item:focus-visible{outline:2px solid var(--brand); outline-offset:1px}
  .config-text{flex:1; min-width:0}
  .config-name{display:block; font-size:12.5px; font-weight:600; color:var(--text)}
  .config-desc{display:block; margin-top:2px; font-size:11px; line-height:1.35; color:var(--text-3)}
  .config-shortcut{
    flex-shrink:0; font-family:"JetBrains Mono",monospace; font-size:10px; color:var(--text-3);
    padding:3px 7px; border-radius:7px; background:var(--panel-soft); border:1px solid var(--border);
  }
  /* Interruptor liga/desliga dos itens do menu */
  .switch{
    position:relative; flex-shrink:0; width:38px; height:22px; border-radius:999px;
    background:var(--border); border:1px solid var(--border); transition:background .15s,border-color .15s;
  }
  .switch::after{
    content:""; position:absolute; top:2px; left:2px; width:16px; height:16px; border-radius:50%;
    background:#fff; box-shadow:0 1px 3px rgba(15,23,42,.28); transition:transform .15s;
  }
  .config-item.on .switch{background:var(--brand); border-color:var(--brand)}
  .config-item.on .switch::after{transform:translateX(16px)}
  @media (prefers-reduced-motion:reduce){
    .switch,.switch::after,.config-item{transition:none}
  }

  /* Janela flutuante de arquivos — mesma ideia do gerenciador de exemplos
     do SPICE Studio (.spice-float-win + .spice-ex-*): janela arrastável e
     redimensionável, trilha de navegação, grade de pastas/documentos,
     seleção, renomeação inline, menu de contexto e arrastar-e-soltar.
     Aqui os arquivos são documentos .md, no tema slate/índigo do módulo. */
  .files-win{
    position:fixed; top:88px; left:84px; z-index:70;
    width:580px; height:440px; min-width:320px; min-height:260px;
    max-width:calc(100vw - 16px); max-height:calc(100dvh - 24px);
    resize:both; overflow:hidden; display:none; flex-direction:column;
    border-radius:14px; border:1px solid var(--border); background:var(--panel);
    box-shadow:var(--shadow-lg);
  }
  .files-win.open{display:flex}
  .files-head{
    display:flex; align-items:center; justify-content:space-between; gap:8px;
    padding:6px 8px 6px 14px; background:var(--panel-soft);
    border-bottom:1px solid var(--border); cursor:move; user-select:none;
    -webkit-user-select:none; touch-action:none;
    font-size:12.5px; font-weight:600; flex-shrink:0;
  }
  .files-title{display:flex; align-items:center; gap:8px}
  .files-title svg{width:15px; height:15px; color:var(--brand-text)}
  .files-close{
    width:28px; height:28px; min-height:28px; border-radius:8px;
    display:inline-flex; align-items:center; justify-content:center;
    color:var(--text-3); font-size:12px; transition:background .12s,color .12s;
  }
  .files-close:hover{background:var(--border-soft); color:var(--text)}
  .ex-shell{
    flex:1; min-height:0; display:flex; flex-direction:column; outline:none;
    background:color-mix(in srgb, var(--panel) 45%, var(--bg));
  }
  .ex-nav{
    display:flex; align-items:center; gap:6px; padding:6px 10px;
    border-bottom:1px solid var(--border-soft); background:var(--panel); flex-shrink:0;
  }
  .ex-back-btn{
    width:28px; height:28px; min-height:28px; border-radius:8px; flex-shrink:0;
    border:1px solid var(--border); background:transparent; color:var(--text-2);
    font-size:14px; display:inline-flex; align-items:center; justify-content:center;
  }
  .ex-back-btn:hover:not(:disabled){background:var(--border-soft); color:var(--text)}
  .ex-back-btn:disabled{opacity:.35; cursor:default}
  .ex-crumbs{display:flex; align-items:center; flex-wrap:wrap; gap:2px; min-width:0}
  .ex-crumb-sep{opacity:.45; font-size:12px; padding:0 2px; user-select:none}
  .ex-crumb{
    border:1px solid transparent; background:transparent; color:var(--text-2);
    border-radius:7px; padding:3px 8px; min-height:26px; font-size:12px; white-space:nowrap;
  }
  .ex-crumb:hover:not(.is-current){background:var(--border-soft); color:var(--text)}
  .ex-crumb.is-current{font-weight:700; color:var(--text); cursor:default}
  .ex-crumb.is-drop-target{border-color:var(--brand); background:var(--brand-soft)}
  .ex-actions{margin-left:auto; display:flex; gap:4px; flex-shrink:0}
  .ex-action-btn{
    width:28px; height:28px; min-height:28px; border-radius:8px;
    border:1px solid var(--border); background:var(--panel-soft); color:var(--text-3);
    display:inline-flex; align-items:center; justify-content:center;
    transition:background .12s,color .12s;
  }
  .ex-action-btn svg{width:15px; height:15px}
  .ex-action-btn:hover{background:var(--brand-soft); color:var(--brand-text)}
  .ex-grid{
    flex:1; min-height:0; overflow:auto;
    display:grid; grid-template-columns:repeat(auto-fill,minmax(96px,1fr));
    align-content:start; gap:10px 8px; padding:14px;
  }
  .ex-tile{
    position:relative; display:flex; flex-direction:column; align-items:center; gap:6px;
    padding:10px 6px 8px; border-radius:12px; border:1.5px solid transparent;
    cursor:pointer; user-select:none; -webkit-user-select:none;
    transition:background-color .12s,border-color .12s,opacity .12s;
  }
  .ex-tile:hover{background:rgba(148,163,184,.12)}
  .ex-tile.is-selected{background:var(--brand-soft); border-color:var(--brand-border)}
  .ex-tile.is-drop-target{border-color:var(--brand); background:rgba(99,102,241,.18)}
  .ex-tile.is-dragging{opacity:.45}
  /* Ponto índigo no documento que está aberto no editor */
  .ex-tile.is-open::after{
    content:""; position:absolute; top:7px; right:7px; width:8px; height:8px;
    border-radius:50%; background:var(--brand); box-shadow:0 0 0 2px var(--panel);
  }
  .ex-icon{width:56px; height:48px; display:flex; align-items:center; justify-content:center; pointer-events:none}
  .ex-icon-svg{width:100%; height:100%; display:block; filter:drop-shadow(0 2px 4px rgba(0,0,0,.35))}
  .ex-label{
    width:100%; text-align:center; font-size:11.5px; line-height:1.25; color:var(--text-2);
    word-break:break-word; display:-webkit-box; -webkit-line-clamp:2;
    -webkit-box-orient:vertical; overflow:hidden; pointer-events:none;
  }
  .ex-tile.is-selected .ex-label{color:var(--text)}
  .ex-rename-inp{
    width:100%; text-align:center; font-size:11.5px; padding:3px 4px;
    border-radius:6px; border:1.5px solid var(--brand); outline:none;
    background:var(--panel-soft); color:var(--text);
  }
  .ex-empty{
    grid-column:1 / -1; padding:36px 16px; text-align:center;
    font-size:12px; color:var(--text-4); user-select:none;
  }
  .ex-foot{
    display:flex; align-items:center; justify-content:space-between; gap:10px;
    padding:6px 12px; border-top:1px solid var(--border-soft); background:var(--panel);
    font-size:11px; color:var(--text-4); flex-shrink:0;
  }
  .ex-hint{white-space:nowrap; overflow:hidden; text-overflow:ellipsis}
  /* Menu de contexto (botão direito / toque longo) */
  .ex-ctx{
    position:fixed; z-index:90; min-width:176px; padding:5px; display:none;
    flex-direction:column; gap:2px; border-radius:11px;
    border:1px solid var(--border); background:var(--panel); color:var(--text-2);
    box-shadow:var(--shadow-lg);
  }
  .ex-ctx.open{display:flex}
  .ex-ctx-btn{
    width:100%; text-align:left; border-radius:7px; padding:6px 10px;
    font-size:12px; min-height:30px; color:inherit;
  }
  .ex-ctx-btn:hover{background:var(--border-soft); color:var(--text)}
  .ex-ctx-btn.is-danger{color:#f87171}
  .ex-ctx-btn.is-danger:hover{background:rgba(248,113,113,.12); color:#fca5a5}
  .ex-ctx-sep{height:1px; background:var(--border-soft); margin:3px 4px}
  @media (max-width:640px){
    .files-win{top:64px; left:8px; width:calc(100vw - 16px); height:min(72dvh,520px); resize:none}
    .ex-hint{display:none}
  }
  @media (prefers-reduced-motion:reduce){ .ex-tile,.files-close,.ex-action-btn{transition:none} }

  /* Corpo: editor + preview (+ sumário) */
  .body{flex:1; min-height:0; display:flex; gap:10px}
  .split{flex:1; min-width:0; display:flex; min-height:0}
  .pane{
    flex:1; min-width:0; display:flex; flex-direction:column; overflow:hidden;
    background:var(--panel); border:1px solid var(--border); border-radius:18px; box-shadow:var(--shadow);
  }
  .pane.hidden{display:none}
  .resizer{width:10px; flex-shrink:0; cursor:col-resize; display:flex; align-items:center; justify-content:center}
  .resizer::after{content:""; width:3px; height:44px; border-radius:3px; background:var(--border)}
  .resizer:hover::after{background:var(--brand)}
  .resizer.hidden{display:none}

  /* Barra Localizar */
  .find-bar{
    display:none; flex-wrap:wrap; align-items:center; gap:6px; padding:8px 12px;
    border-bottom:1px solid var(--border); background:var(--panel-soft);
  }
  .find-bar.open{display:flex}
  .find-bar input{
    width:150px; padding:5px 9px; border-radius:9px; font-size:12px; color:var(--text);
    background:var(--panel); border:1px solid var(--border); outline:none;
  }
  .find-bar input:focus{border-color:var(--brand)}
  .find-count{font-family:"JetBrains Mono",monospace; font-size:11px; color:var(--text-3); min-width:38px; text-align:center}
  .find-bar .btn{padding:5px 9px}

  /* Editor: gutter + camada de destaque sob o textarea */
  .editor-wrap{flex:1; min-height:0; display:flex; overflow:hidden}
  .gutter{
    flex-shrink:0; padding:16px 10px 16px 14px; text-align:right; overflow:hidden;
    font-family:"JetBrains Mono",ui-monospace,monospace; font-size:13px; line-height:1.65;
    color:var(--text-4); user-select:none; white-space:pre; border-right:1px solid var(--border-soft);
    background:var(--panel-soft); min-width:46px;
  }
  .code-stage{position:relative; flex:1; min-width:0}
  .code-stage pre, .code-stage textarea{
    position:absolute; inset:0; width:100%; height:100%; margin:0; padding:16px 18px;
    font-family:"JetBrains Mono",ui-monospace,SFMono-Regular,monospace;
    font-size:13px; line-height:1.65; tab-size:2;
    white-space:pre; overflow:auto; overflow-wrap:normal; word-break:normal;
  }
  .editor-wrap.wrapped .code-stage pre, .editor-wrap.wrapped .code-stage textarea{
    white-space:pre-wrap; overflow-wrap:break-word;
  }
  .code-stage pre{pointer-events:none; color:var(--text-2)}
  .code-stage textarea{
    background:transparent; border:none; outline:none; resize:none;
    color:transparent; caret-color:var(--brand); z-index:2;
  }
  .code-stage textarea::selection{background:rgba(99,102,241,.30); color:transparent}
  /* Cores da sintaxe */
  .syn-head{color:var(--syn-head); font-weight:700}
  .syn-bold{color:var(--syn-bold); font-weight:700}
  .syn-italic{font-style:italic}
  .syn-strike{text-decoration:line-through; color:var(--text-3)}
  .syn-code{color:var(--syn-code)}
  .syn-link{color:var(--syn-link); text-decoration:underline; text-underline-offset:2px}
  .syn-mark{color:var(--syn-mark)}
  .syn-math{color:var(--syn-math)}
  .syn-quote{color:var(--syn-quote); font-style:italic}
  .syn-fence{color:var(--syn-fence)}
  .syn-task{color:var(--brand-text); font-weight:700}

  /* Barra de status do editor */
  .status-bar{
    display:flex; align-items:center; justify-content:space-between; gap:10px;
    padding:6px 14px; border-top:1px solid var(--border); background:var(--panel-soft);
    font-family:"JetBrains Mono",monospace; font-size:11px; color:var(--text-3);
  }
  .status-bar .stats{white-space:nowrap; overflow:hidden; text-overflow:ellipsis}
  .save-status{color:var(--ok); flex-shrink:0}
  .save-status.dirty{color:var(--text-4)}

  /* Preview */
  .preview-head{
    display:flex; align-items:center; justify-content:space-between; gap:10px;
    padding:8px 14px; border-bottom:1px solid var(--border); background:var(--panel-soft);
    font-size:11px; color:var(--text-3);
  }
  .preview-head .label{font-weight:700; text-transform:uppercase; letter-spacing:.08em}
  .preview{flex:1; overflow-y:auto; padding:26px 30px 40px; line-height:1.7; color:var(--text-2)}
  .preview h1{font-size:27px; line-height:1.25; color:var(--text); margin:0 0 14px; padding-bottom:12px; border-bottom:1px solid var(--border)}
  .preview h2{font-size:20px; color:var(--text); margin:28px 0 10px}
  .preview h3{font-size:16px; color:var(--text); margin:22px 0 8px}
  .preview h4,.preview h5,.preview h6{color:var(--text); margin:18px 0 6px}
  .preview p{margin:0 0 13px}
  .preview a{color:var(--brand-text); text-decoration:underline; text-underline-offset:2px}
  .preview hr{border:none; border-top:1px solid var(--border); margin:22px 0}
  .preview ul,.preview ol{margin:0 0 13px; padding-left:24px}
  .preview li{margin:4px 0}
  .preview li.task{list-style:none; margin-left:-24px; display:flex; gap:8px; align-items:flex-start}
  .preview li.task input{margin-top:5px; accent-color:var(--brand); width:15px; height:15px; flex-shrink:0}
  .preview blockquote{
    margin:0 0 13px; padding:4px 16px; border-left:3px solid var(--brand-border);
    color:var(--text-3); background:var(--brand-soft); border-radius:0 10px 10px 0;
  }
  .preview blockquote p{margin:6px 0}
  .preview code{
    font-family:"JetBrains Mono",monospace; font-size:.86em; padding:2px 6px; border-radius:6px;
    background:var(--border-soft); color:var(--syn-code);
  }
  .code-block{position:relative; margin:0 0 16px; border-radius:13px; overflow:hidden; background:var(--code-bg)}
  .code-block .code-head{
    display:flex; align-items:center; justify-content:space-between; padding:7px 12px;
    font-family:"JetBrains Mono",monospace; font-size:11px; color:#94a3b8;
    border-bottom:1px solid rgba(148,163,184,.18);
  }
  .code-block .copy-btn{
    font-size:11px; font-weight:600; color:#c7d2fe; padding:3px 10px; border-radius:7px;
    background:rgba(99,102,241,.18); min-height:24px;
  }
  .code-block .copy-btn:hover{background:rgba(99,102,241,.32)}
  .code-block pre{
    margin:0; padding:14px 16px; overflow-x:auto; color:var(--code-text);
    font-family:"JetBrains Mono",monospace; font-size:12.5px; line-height:1.65;
  }
  .preview table{border-collapse:collapse; margin:0 0 16px; width:100%; font-size:13px}
  .preview th,.preview td{border:1px solid var(--border); padding:7px 12px; text-align:left}
  .preview th{background:var(--panel-soft); color:var(--text); font-weight:600}
  .preview img{max-width:100%; border-radius:12px}
  .math-inline{font-family:Georgia,"Times New Roman",serif; font-style:italic; color:var(--text)}
  .math-block{
    text-align:center; padding:16px 12px; margin:0 0 16px; overflow-x:auto;
    font-family:Georgia,"Times New Roman",serif; font-style:italic; font-size:16px; color:var(--text);
    background:var(--panel-soft); border:1px solid var(--border-soft); border-radius:13px;
  }
  /* Diagrama Mermaid (aproximação visual do protótipo) */
  .mermaid-box{
    margin:0 0 16px; padding:20px 14px; border:1px solid var(--border-soft); border-radius:13px;
    background:var(--panel-soft); display:flex; flex-wrap:wrap; align-items:center; justify-content:center; gap:8px;
  }
  .mm-node{
    padding:8px 14px; border-radius:10px; font-size:12px; font-weight:600; text-align:center;
    background:var(--brand-soft); border:1.5px solid var(--brand-border); color:var(--brand-text);
  }
  .mm-node.decision{border-radius:4px; transform:rotate(0deg); background:var(--panel); border-style:dashed}
  .mm-arrow{color:var(--text-4); font-size:15px}

  /* Sumário (TOC) */
  .toc{
    width:216px; flex-shrink:0; display:none; flex-direction:column; gap:4px; padding:12px;
    background:var(--panel); border:1px solid var(--border); border-radius:18px; box-shadow:var(--shadow);
    min-height:0;
  }
  .toc.open{display:flex}
  .toc-head{display:flex; align-items:center; justify-content:space-between; padding:0 4px 6px}
  .toc-head span{font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.08em; color:var(--text-3)}
  .toc-close{color:var(--text-4); padding:2px 7px; border-radius:7px; min-height:26px}
  .toc-close:hover{background:var(--border-soft); color:var(--text)}
  .toc-list{overflow-y:auto; display:flex; flex-direction:column; gap:1px}
  .toc-item{
    display:flex; align-items:center; gap:7px; text-align:left;
    padding:5px 9px; border-radius:8px; font-size:12px; color:var(--text-2); min-height:28px;
  }
  .toc-item:hover{background:var(--brand-soft); color:var(--brand-text)}
  .toc-label{white-space:nowrap; overflow:hidden; text-overflow:ellipsis}
  /* Selo do nível do título (H1–H6), mesmo símbolo da barra de formatação;
     quanto mais fundo o nível, mais recuado e discreto o item */
  .toc-badge{
    flex-shrink:0; min-width:24px; padding:1px 4px; border-radius:5px; text-align:center;
    font-family:"JetBrains Mono",monospace; font-size:9.5px; font-weight:600; line-height:1.5;
    border:1px solid transparent; user-select:none;
  }
  .toc-item.lvl1{font-weight:600; color:var(--text)}
  .toc-item.lvl1 .toc-badge{background:var(--brand); color:#fff}
  .toc-item.lvl2{padding-left:20px}
  .toc-item.lvl2 .toc-badge{background:var(--brand-soft); border-color:var(--brand-border); color:var(--brand-text)}
  .toc-item.lvl3{padding-left:32px; font-size:11.5px; color:var(--text-3)}
  .toc-item.lvl3 .toc-badge{background:var(--panel-soft); border-color:var(--border); color:var(--text-4)}
  .toc-item.lvl4{padding-left:42px; font-size:11.5px; color:var(--text-3)}
  .toc-item.lvl4 .toc-badge{background:transparent; border-color:var(--border-soft); color:var(--text-4)}
  .toc-item.lvl5{padding-left:50px; font-size:11px; color:var(--text-4)}
  .toc-item.lvl5 .toc-badge{background:transparent; border-color:var(--border-soft); border-style:dashed; color:var(--text-4); font-size:9px}
  .toc-item.lvl6{padding-left:58px; font-size:10.5px; color:var(--text-4); opacity:.78}
  .toc-item.lvl6:hover{opacity:1}
  .toc-item.lvl6 .toc-badge{background:transparent; border-color:transparent; color:var(--text-4); font-size:8.5px; letter-spacing:.04em}
  .toc-empty{font-size:12px; color:var(--text-4); padding:4px 9px}

  .toast{
    position:fixed; left:50%; bottom:calc(22px + max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px)));
    transform:translate(-50%,16px); z-index:80; opacity:0; pointer-events:none;
    background:var(--text); color:var(--bg); font-size:12.5px; font-weight:600;
    padding:9px 16px; border-radius:999px; box-shadow:var(--shadow-lg); transition:opacity .2s,transform .2s;
  }
  .toast.show{opacity:1; transform:translate(-50%,0)}

  /* ========================= 1. CSS — RESPONSIVO ========================= */
  @media (max-width:900px){
    .main{padding:10px 10px 8px}
    .split{flex-direction:column; gap:10px}
    .resizer{display:none}
    .preview{padding:20px 18px 32px}
    .toc{position:absolute; right:10px; top:10px; bottom:10px; z-index:50; box-shadow:var(--shadow-lg)}
    .body{position:relative}
  }
  /* Estreito: o nome do arquivo vai para a última linha da barra, para a
     parte visível dos botões de visualização flutuar sobre o editor —
     e não sobre o Exportar/configurações quebrados para a linha de baixo */
  @media (max-width:700px){
    .title-zone{order:3; flex:1 1 100%; margin-top:2px}
  }
  @media (max-width:560px){
    .sidebar{width:50px; padding:10px 5px}
    .side-btn{width:38px;height:38px}
    .title-input{width:130px}
    .status-bar{font-size:10px}
    .seg button{width:48px; height:42px; min-height:42px; border-radius:5px 5px 24px 24px}
    /* Aba menor: esconde proporcionalmente, mantendo os 11px de pontinha */
    .view-dock{--seg-hide:31px; --seg-reveal:27px}
  }
</style>
</head>
<body>
<div class="app">

  <!-- ==================== 2. HTML — BARRA LATERAL ==================== -->
  <!-- Ícones dos módulos do PaperDash, colapsados; Markdown em destaque. -->
  <nav class="sidebar" aria-label="Módulos do PaperDash">
    <button class="side-btn" title="Recolher menu lateral" aria-label="Recolher menu lateral">
      <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 19l-7-7 7-7M18 19l-7-7 7-7"/></svg>
    </button>
    <button class="side-btn" title="Início" aria-label="Início">
      <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 10.5L12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-7h-6v7H4a1 1 0 0 1-1-1z"/></svg>
    </button>
    <button class="side-btn" title="Leitor PDF" aria-label="Leitor PDF">
      <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path stroke-linecap="round" d="M14 3v5h5M9 13h6M9 17h6"/></svg>
    </button>
    <button class="side-btn" title="Lousa" aria-label="Lousa">
      <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="13" rx="2"/><path stroke-linecap="round" d="M12 17v3M8 21h8M7 9l3 3 4-4 3 3"/></svg>
    </button>
    <button class="side-btn active" title="Markdown Studio" aria-label="Markdown Studio" aria-current="page">
      <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M6 15V9l3 3.5L12 9v6M16.5 9v4.5M14.8 11.8l1.7 1.7 1.7-1.7"/></svg>
    </button>
    <button class="side-btn" title="Simulador SPICE" aria-label="Simulador SPICE">
      <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13 2L4.5 13.5H11L9.5 22 19 10h-6.5z"/></svg>
    </button>
    <button class="side-btn" title="Estudos" aria-label="Estudos">
      <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a1 1 0 0 0-1-1H6.5A2.5 2.5 0 0 0 4 5.5z"/><path stroke-linecap="round" d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>
    </button>
    <div class="side-spacer"></div>
    <button class="side-btn" title="Configurações" aria-label="Configurações">
      <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path stroke-linecap="round" stroke-linejoin="round" d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.51 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.24.6.86 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/></svg>
    </button>
    <span class="side-version">versão: 1.6.3</span>
  </nav>

  <!-- ==================== 2. HTML — MÓDULO MARKDOWN ==================== -->
  <main class="main">
    <div class="toolbar">
      <!-- Linha 1: Arquivos · Sumário | nome do arquivo | Exportar · Configurações.
           Formatação, Quebra, Sync e Localizar vivem no menu da engrenagem. -->
      <div class="tb-row">
        <div class="tb-group grow">
          <button class="btn" id="btn-files" aria-pressed="false"
                  title="Arquivos" aria-label="Arquivos">
            <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
          </button>
          <button class="btn" id="btn-toc" title="Sumário" aria-label="Sumário">
            <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" d="M4 5.5h16M7.5 12H20M11 18.5h9"/><circle cx="4" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="7.5" cy="18.5" r="1" fill="currentColor" stroke="none"/></svg>
          </button>
        </div>

        <!-- Nome do arquivo; sob ele, meio escondidos, os botões do modo de
             visualização (Editor/Dividido/Preview), revelados no hover/toque -->
        <div class="title-zone" id="title-zone">
          <div class="title-wrap">
            <input class="title-input" id="title-input" type="text" value="Bem-vindo" placeholder="Nome do arquivo..." aria-label="Nome do arquivo" />
            <span class="ext-badge" title="Arquivo Markdown">.md</span>
          </div>
          <div class="view-dock" id="view-dock">
            <div class="seg" id="view-seg" role="group" aria-label="Modo de visualização" title="Modo de visualização: Dividido">
              <button data-view="editor" title="Editor" aria-label="Editor" aria-pressed="false">
                <svg viewBox="0 0 28 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2.5" width="20" height="15" rx="3"/><path d="M10.8 7 8 10l2.8 3M17.2 7 20 10l-2.8 3M15.3 6.2l-2.6 7.6"/></svg>
              </button>
              <button data-view="split" class="active" title="Dividido" aria-label="Dividido" aria-pressed="true">
                <svg viewBox="0 0 28 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="2.5" width="23" height="15" rx="3"/><path d="M14 2.5v15"/><path d="M5.5 6.8h5M5.5 10h5M5.5 13.2h3.2"/><path stroke-width="2.6" d="M17.2 6.8h5.3"/><path d="M17.2 10.4h5.3M17.2 13.4h5.3"/></svg>
              </button>
              <button data-view="preview" title="Preview" aria-label="Preview" aria-pressed="false">
                <svg viewBox="0 0 28 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2.5" width="20" height="15" rx="3"/><path d="M7 10c1.9-2.9 4.3-4.3 7-4.3S19.1 7.1 21 10c-1.9 2.9-4.3 4.3-7 4.3S8.9 12.9 7 10Z"/><circle cx="14" cy="10" r="2.1"/></svg>
              </button>
            </div>
          </div>
        </div>

        <div class="tb-group grow end">
          <div class="menu-wrap">
            <button class="btn primary" id="btn-export" aria-haspopup="menu" aria-expanded="false">
              Exportar
              <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
            </button>
            <div class="menu right" id="menu-export" role="menu">
              <button class="menu-item" data-export="md">.md</button>
              <button class="menu-item" data-export="html">.html</button>
              <button class="menu-item" data-export="copy-md">Copiar MD</button>
              <button class="menu-item" data-export="copy-html">Copiar HTML</button>
              <div class="menu-sep"></div>
              <button class="menu-item" data-export="pdf" style="color:var(--brand-text);font-weight:600">PDF</button>
            </div>
          </div>
          <div class="menu-wrap">
            <button class="btn" id="btn-config" aria-haspopup="menu" aria-expanded="false"
                    title="Configurações do editor" aria-label="Configurações do editor">
              <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path stroke-linecap="round" stroke-linejoin="round" d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.51 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.24.6.86 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/></svg>
            </button>
            <div class="menu right config-menu" id="menu-config" role="menu" aria-label="Configurações do editor">
              <div class="config-head">Configurações do editor</div>
              <button class="config-item" id="btn-format" role="menuitemcheckbox" aria-checked="false"
                      title="Mostrar ou ocultar a barra de formatação">
                <span class="config-text">
                  <span class="config-name">Formatação</span>
                  <span class="config-desc">Barrinha com H1, negrito, listas e demais atalhos</span>
                </span>
                <span class="switch" aria-hidden="true"></span>
              </button>
              <button class="config-item on" id="btn-wrap" role="menuitemcheckbox" aria-checked="true"
                      title="Quebra de linha automática">
                <span class="config-text">
                  <span class="config-name">Quebra</span>
                  <span class="config-desc">Quebra de linha automática no editor</span>
                </span>
                <span class="switch" aria-hidden="true"></span>
              </button>
              <button class="config-item on" id="btn-sync" role="menuitemcheckbox" aria-checked="true"
                      title="Sincronizar rolagem entre Editor e Preview">
                <span class="config-text">
                  <span class="config-name">Sync</span>
                  <span class="config-desc">Rolagem sincronizada entre editor e preview</span>
                </span>
                <span class="switch" aria-hidden="true"></span>
              </button>
              <div class="menu-sep"></div>
              <button class="config-item" id="btn-find" role="menuitem"
                      title="Localizar e substituir (Ctrl+F)">
                <span class="config-text">
                  <span class="config-name">Localizar e substituir</span>
                  <span class="config-desc">Buscar texto no documento</span>
                </span>
                <span class="config-shortcut">Ctrl+F</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Linha 2: barra de formatação (colapsável) -->
      <div class="tb-row format-bar hidden" id="format-bar">
        <button class="fmt-btn" data-fmt="h1" title="Título 1">H1</button>
        <button class="fmt-btn" data-fmt="h2" title="Título 2">H2</button>
        <button class="fmt-btn" data-fmt="h3" title="Título 3">H3</button>
        <span class="fmt-sep"></span>
        <button class="fmt-btn" data-fmt="bold" title="Negrito (Ctrl+B)" style="font-weight:700">B</button>
        <button class="fmt-btn" data-fmt="italic" title="Itálico (Ctrl+I)" style="font-style:italic">I</button>
        <button class="fmt-btn" data-fmt="strike" title="Tachado" style="text-decoration:line-through">S</button>
        <button class="fmt-btn" data-fmt="code" title="Código inline" style="font-family:'JetBrains Mono',monospace">&lt;/&gt;</button>
        <span class="fmt-sep"></span>
        <button class="fmt-btn" data-fmt="quote" title="Citação">“”</button>
        <button class="fmt-btn" data-fmt="ul" title="Lista">• Lista</button>
        <button class="fmt-btn" data-fmt="ol" title="Lista numerada">1. Lista</button>
        <button class="fmt-btn" data-fmt="task" title="Checklist">☑ Tarefa</button>
        <span class="fmt-sep"></span>
        <button class="fmt-btn" data-fmt="link" title="Link (Ctrl+K)">Link</button>
        <button class="fmt-btn" data-fmt="image" title="Inserir imagem">Imagem</button>
        <button class="fmt-btn" data-fmt="table" title="Inserir tabela">Tabela</button>
        <button class="fmt-btn" data-fmt="hr" title="Linha horizontal">HR</button>
        <button class="fmt-btn" data-fmt="codeblock" title="Bloco de código">Bloco Código</button>
        <button class="fmt-btn" data-fmt="math" title="Fórmula KaTeX">∑ KaTeX</button>
        <button class="fmt-btn" data-fmt="mermaid" title="Diagrama Mermaid">Mermaid</button>
      </div>
    </div>

    <!-- Corpo principal: editor + preview + sumário -->
    <div class="body">
      <div class="split" id="split">
        <section class="pane" id="editor-pane" aria-label="Editor Markdown">
          <div class="find-bar" id="find-bar">
            <input id="find-input" type="text" placeholder="Localizar..." aria-label="Localizar" />
            <span class="find-count" id="find-count">0/0</span>
            <button class="btn" id="find-prev" title="Anterior">▲</button>
            <button class="btn" id="find-next" title="Próximo">▼</button>
            <input id="replace-input" type="text" placeholder="Substituir por..." aria-label="Substituir por" />
            <button class="btn" id="btn-replace">Substituir</button>
            <button class="btn" id="btn-replace-all">Tudo</button>
            <button class="btn" id="find-close" title="Fechar" style="margin-left:auto">✕</button>
          </div>
          <div class="editor-wrap wrapped" id="editor-wrap">
            <div class="gutter" id="gutter" aria-hidden="true"></div>
            <div class="code-stage">
              <pre id="highlight" aria-hidden="true"></pre>
              <textarea id="editor" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off"
                aria-label="Texto Markdown"></textarea>
            </div>
          </div>
          <div class="status-bar">
            <span class="stats" id="stats"></span>
            <span class="save-status" id="save-status">Salvo</span>
          </div>
        </section>

        <div class="resizer" id="resizer" title="Arraste para redimensionar (duplo clique para 50/50)"></div>

        <section class="pane" id="preview-pane" aria-label="Preview">
          <div class="preview-head">
            <span class="label">Preview ao vivo</span>
            <span>GFM · KaTeX · Mermaid</span>
          </div>
          <div class="preview" id="preview"></div>
        </section>
      </div>

      <aside class="toc" id="toc" aria-label="Sumário">
        <div class="toc-head">
          <span>Sumário</span>
          <button class="toc-close" id="toc-close" title="Fechar sumário">✕</button>
        </div>
        <div class="toc-list" id="toc-list"></div>
      </aside>
    </div>
  </main>
</div>

<!-- Janela flutuante de arquivos: gerenciador estilo Windows/Linux,
     replicando a janela de exemplos do SPICE Studio. Arrastável pelo
     cabeçalho, redimensionável pelo canto, fecha no ✕ ou no botão pasta. -->
<section class="files-win" id="files-win" role="dialog" aria-label="Arquivos">
  <div class="files-head" id="files-head">
    <span class="files-title">
      <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
      Arquivos
    </span>
    <button class="files-close" id="files-close" title="Fechar janela" aria-label="Fechar janela">✕</button>
  </div>
  <div class="ex-shell" id="ex-shell" tabindex="0">
    <div class="ex-nav">
      <button class="ex-back-btn" id="ex-back" title="Voltar" aria-label="Voltar" disabled>←</button>
      <div class="ex-crumbs" id="ex-crumbs"></div>
      <div class="ex-actions">
        <button class="ex-action-btn" id="ex-new-doc" title="Novo documento" aria-label="Novo documento">
          <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path stroke-linecap="round" d="M14 3v5h5M12 12v6M9 15h6"/></svg>
        </button>
        <button class="ex-action-btn" id="ex-new-folder" title="Nova pasta" aria-label="Nova pasta">
          <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path stroke-linecap="round" d="M12 11v6M9 14h6"/></svg>
        </button>
        <button class="ex-action-btn" id="ex-import" title="Importar .md" aria-label="Importar .md">
          <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 15V4M7.5 8L12 3.5 16.5 8M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>
        </button>
      </div>
    </div>
    <div class="ex-grid" id="ex-grid"></div>
    <div class="ex-foot">
      <span id="ex-count"></span>
      <span class="ex-hint">Duplo clique abre · botão direito: opções · arraste para mover</span>
    </div>
  </div>
</section>
<div class="ex-ctx" id="ex-ctx" role="menu"></div>

<div class="toast" id="toast" role="status"></div>
<input type="file" id="import-input" accept=".md,.markdown,.txt" multiple hidden />
<input type="file" id="image-input" accept="image/*" hidden />

<!-- Documento de boas-vindas, idêntico ao DEFAULT_WELCOME_MD do PaperDash -->
<script type="text/plain" id="welcome-md"># Bem-vindo ao Markdown Studio

Um editor **Markdown completo** integrado ao **PaperDash**, com animação de digitação, destaque de sintaxe, matemática em **KaTeX**, diagramas **Mermaid** e exportação offline.

---

## Recursos principais

- [x] **Editor com animação de digitação** (`typing-rise`) e numeração de linhas
- [x] **Atalhos rápidos:** `Ctrl/Cmd + B` (negrito), `Ctrl/Cmd + I` (itálico), `Ctrl/Cmd + K` (link), `Ctrl/Cmd + F` (localizar), `Ctrl/Cmd + S` (salvar)
- [x] **Split View redimensionável** com rolagem sincronizada
- [x] **Sumário automático (TOC)** e gerenciador de múltiplos arquivos locais
- [ ] Experimente editar este documento ou criar um novo no painel à esquerda!

## Matemática com KaTeX

Fórmula inline: $E = mc^2$ e identidade de Euler $e^{i\pi} + 1 = 0$.

Bloco em destaque:

$$
\mathcal{L}(\theta) = -\frac{1}{N} \sum_{i=1}^{N} \left[ y_i \log(\hat{y}_i) + (1 - y_i) \log(1 - \hat{y}_i) \right]
$$

## Diagramas com Mermaid

```mermaid
flowchart LR
  A[Escrever Markdown] --> B{Preview ao vivo}
  B --> C[KaTeX & GFM]
  B --> D[Diagramas Mermaid]
  C --> E[Exportar .md / .html / PDF]
  D --> E
```

## Tabela e Bloco de Código

| Atalho | Ação |
| :--- | :--- |
| `Ctrl/Cmd + B` | Negrito (`**texto**`) |
| `Ctrl/Cmd + I` | Itálico (`*texto*`) |
| `Ctrl/Cmd + K` | Inserir Link |
| `Tab / Shift+Tab` | Indentar / Desindentar |

```javascript
function saudacao(nome) {
  return `Olá, ${nome}! Bem-vindo ao PaperDash.`;
}
console.log(saudacao("Pesquisador"));
```

> Dica: você pode exportar este documento como **.md**, **.html** standalone ou imprimir diretamente em **PDF**.
</script>

<script>
"use strict";
/* ==========================================================================
   3. JS — ESTADO
   Documentos em memória (protótipo: nada é persistido entre sessões).
   As próximas ideias entram aqui como novas chaves de `estado`.
   ========================================================================== */
const estado = {
  documentos: [],        // [{ id, titulo, pastaId, conteudo }] — pastaId null = raiz
  pastas: [],            // [{ id, nome, parentId }] — parentId null = raiz
  ativoId: null,
  viewMode: "split",     // "editor" | "split" | "preview"
  wordWrap: true,        // quebra de linha automática (ativada por padrão)
  syncScroll: true,      // rolagem sincronizada editor <-> preview
  formatBarOpen: false,  // barra de formatação oculta por padrão
  tocOpen: false,        // sumário aberto
  splitPct: 50,          // largura do editor no modo dividido (%)
};
let seqId = 0, seqPasta = 0;
function novaPasta(nome, parentId) {
  const pasta = { id: ++seqPasta, nome: nome, parentId: parentId === undefined ? null : parentId };
  estado.pastas.push(pasta);
  return pasta;
}
function novoDoc(titulo, conteudo, pastaId) {
  const doc = { id: ++seqId, titulo: titulo, pastaId: pastaId === undefined ? null : pastaId, conteudo: conteudo || "" };
  estado.documentos.push(doc);
  return doc;
}
function docAtivo() {
  return estado.documentos.find(function (d) { return d.id === estado.ativoId; }) || estado.documentos[0];
}

/* Referências de DOM usadas em todo o módulo */
const $ = function (id) { return document.getElementById(id); };
const editorEl = $("editor"), highlightEl = $("highlight"), gutterEl = $("gutter");
const previewEl = $("preview"), statsEl = $("stats"), saveEl = $("save-status");

/* ==========================================================================
   4. JS — RENDERIZADOR MARKDOWN (próprio, sem dependências externas)
   Cobre o GFM usado no PaperDash: títulos, listas, tarefas, tabelas,
   citações, blocos de código, matemática ($...$ / $$...$$) e Mermaid.
   ========================================================================== */
function escHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/* Aproximação visual de KaTeX: converte comandos TeX comuns em símbolos.
   (No PaperDash real quem renderiza é o KaTeX; aqui é só o visual.) */
function texParaTexto(tex) {
  let t = tex.trim();
  t = t.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1)/($2)");
  t = t.replace(/\\mathcal\{([A-Za-z])\}/g, "$1");
  t = t.replace(/\\hat\{([^{}]*)\}/g, "$1̂");
  t = t.replace(/\\left|\\right/g, "");
  const simbolos = {
    "\\pi": "π", "\\theta": "θ", "\\sum": "∑", "\\log": "log", "\\infty": "∞",
    "\\alpha": "α", "\\beta": "β", "\\gamma": "γ", "\\Delta": "Δ", "\\lambda": "λ",
    "\\mu": "μ", "\\sigma": "σ", "\\Omega": "Ω", "\\tau": "τ", "\\times": "×", "\\cdot": "·",
    "\\leq": "≤", "\\geq": "≥", "\\neq": "≠", "\\approx": "≈", "\\rightarrow": "→",
  };
  Object.keys(simbolos).forEach(function (k) { t = t.split(k).join(simbolos[k]); });
  t = t.replace(/\^\{([^{}]*)\}/g, function (_, e) { return "<sup>" + e + "</sup>"; });
  t = t.replace(/_\{([^{}]*)\}/g, function (_, e) { return "<sub>" + e + "</sub>"; });
  t = t.replace(/\^([A-Za-z0-9])/g, "<sup>$1</sup>");
  t = t.replace(/_([A-Za-z0-9])/g, "<sub>$1</sub>");
  return t;
}

/* Formatação inline: código, imagem, link, negrito, itálico, tachado, math */
function renderInline(texto) {
  const guardados = [];
  function guardar(html) { guardados.push(html); return "\u0001" + (guardados.length - 1) + "\u0002"; }
  let t = texto;
  t = t.replace(/`([^`]+)`/g, function (_, c) { return guardar("<code>" + escHtml(c) + "</code>"); });
  t = t.replace(/\$\$([^$]+)\$\$/g, function (_, m) { return guardar('<span class="math-inline">' + texParaTexto(escHtml(m)) + "</span>"); });
  t = t.replace(/\$([^$\n]+)\$/g, function (_, m) { return guardar('<span class="math-inline">' + texParaTexto(escHtml(m)) + "</span>"); });
  t = escHtml(t);
  t = t.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, '<img src="$2" alt="$1" />');
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  t = t.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  t = t.replace(/__([^_]+)__/g, "<strong>$1</strong>");
  t = t.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
  t = t.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  t = t.replace(/\u0001(\d+)\u0002/g, function (_, i) { return guardados[Number(i)]; });
  return t;
}

/* Diagrama Mermaid: aproxima o flowchart com caixas e setas */
function renderMermaid(codigo) {
  const nos = {}; const ordem = [];
  codigo.split("\n").forEach(function (linha) {
    const re = /([A-Za-z0-9_]+)\s*(\[([^\]]*)\]|\{([^}]*)\}|\(([^)]*)\))/g;
    let m;
    while ((m = re.exec(linha)) !== null) {
      const rotulo = m[3] || m[4] || m[5] || m[1];
      if (!nos[m[1]]) { nos[m[1]] = { rotulo: rotulo, decisao: !!m[4] }; ordem.push(m[1]); }
    }
  });
  if (!ordem.length) return '<div class="mermaid-box"><span class="mm-node">Mermaid</span></div>';
  const partes = ordem.map(function (id, i) {
    const no = nos[id];
    const seta = i < ordem.length - 1 ? '<span class="mm-arrow">→</span>' : "";
    return '<span class="mm-node' + (no.decisao ? " decision" : "") + '">' + escHtml(no.rotulo) + "</span>" + seta;
  });
  return '<div class="mermaid-box">' + partes.join("") + "</div>";
}

function blocoCodigo(lang, codigo) {
  if (lang === "mermaid") return renderMermaid(codigo);
  return '<div class="code-block"><div class="code-head"><span>' + escHtml(lang || "texto") +
    '</span><button type="button" class="copy-btn" data-copy>Copiar</button></div>' +
    "<pre>" + escHtml(codigo) + "</pre></div>";
}

/* Renderiza o documento inteiro, bloco a bloco */
function renderMarkdown(md) {
  const linhas = md.replace(/\r\n/g, "\n").split("\n");
  const html = [];
  let i = 0;
  const ehTabelaSep = function (l) { return /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(l) && l.indexOf("-") >= 0; };
  const celulas = function (l) {
    return l.trim().replace(/^\||\|$/g, "").split("|").map(function (c) { return c.trim(); });
  };

  while (i < linhas.length) {
    const linha = linhas[i];

    /* Bloco de código cercado ``` */
    const cerca = linha.match(/^```(\S*)\s*$/);
    if (cerca) {
      const buf = []; i++;
      while (i < linhas.length && !/^```\s*$/.test(linhas[i])) { buf.push(linhas[i]); i++; }
      i++; /* pula a cerca de fechamento */
      html.push(blocoCodigo(cerca[1], buf.join("\n")));
      continue;
    }
    /* Bloco de matemática $$ ... $$ */
    if (/^\$\$\s*$/.test(linha) || /^\$\$.+\$\$$/.test(linha.trim())) {
      let tex = linha.trim().replace(/^\$\$|\$\$$/g, "");
      if (!tex) {
        const buf = []; i++;
        while (i < linhas.length && !/^\$\$\s*$/.test(linhas[i])) { buf.push(linhas[i]); i++; }
        tex = buf.join(" ");
      }
      i++;
      html.push('<div class="math-block">' + texParaTexto(escHtml(tex)) + "</div>");
      continue;
    }
    if (!linha.trim()) { i++; continue; }

    /* Título */
    const titulo = linha.match(/^(#{1,6})\s+(.*)$/);
    if (titulo) {
      const nivel = titulo[1].length;
      html.push("<h" + nivel + ">" + renderInline(titulo[2].trim()) + "</h" + nivel + ">");
      i++; continue;
    }
    /* Linha horizontal */
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(linha)) { html.push("<hr />"); i++; continue; }

    /* Tabela GFM */
    if (linha.indexOf("|") >= 0 && i + 1 < linhas.length && ehTabelaSep(linhas[i + 1])) {
      const cab = celulas(linha); i += 2;
      const corpo = [];
      while (i < linhas.length && linhas[i].indexOf("|") >= 0 && linhas[i].trim()) {
        corpo.push(celulas(linhas[i])); i++;
      }
      let t = "<table><thead><tr>" + cab.map(function (c) { return "<th>" + renderInline(c) + "</th>"; }).join("") + "</tr></thead><tbody>";
      corpo.forEach(function (row) {
        t += "<tr>" + cab.map(function (_, j) { return "<td>" + renderInline(row[j] || "") + "</td>"; }).join("") + "</tr>";
      });
      html.push(t + "</tbody></table>");
      continue;
    }
    /* Citação */
    if (/^\s*>/.test(linha)) {
      const buf = [];
      while (i < linhas.length && /^\s*>/.test(linhas[i])) { buf.push(linhas[i].replace(/^\s*>\s?/, "")); i++; }
      html.push("<blockquote>" + renderMarkdown(buf.join("\n")) + "</blockquote>");
      continue;
    }
    /* Lista (com tarefas) */
    if (/^\s*([-*+]|\d+[.)])\s+/.test(linha)) {
      const ordenada = /^\s*\d+[.)]\s+/.test(linha);
      const itens = [];
      while (i < linhas.length && /^\s*([-*+]|\d+[.)])\s+/.test(linhas[i])) {
        const item = linhas[i].replace(/^\s*([-*+]|\d+[.)])\s+/, "");
        const tarefa = item.match(/^\[([ xX])\]\s+(.*)$/);
        if (tarefa) {
          const feito = tarefa[1].toLowerCase() === "x";
          itens.push('<li class="task"><input type="checkbox" disabled' + (feito ? " checked" : "") +
            " /><span>" + renderInline(tarefa[2]) + "</span></li>");
        } else {
          itens.push("<li>" + renderInline(item) + "</li>");
        }
        i++;
      }
      html.push((ordenada ? "<ol>" : "<ul>") + itens.join("") + (ordenada ? "</ol>" : "</ul>"));
      continue;
    }
    /* Parágrafo (junta linhas até a próxima linha em branco/bloco) */
    const buf = [linha]; i++;
    while (i < linhas.length && linhas[i].trim() &&
           !/^(#{1,6}\s|```|\$\$|\s*>|\s*([-*+]|\d+[.)])\s)/.test(linhas[i]) &&
           !/^\s*(-{3,}|\*{3,})\s*$/.test(linhas[i])) {
      buf.push(linhas[i]); i++;
    }
    html.push("<p>" + renderInline(buf.join(" ")) + "</p>");
  }
  return html.join("\n");
}

/* Botão "Copiar" dos blocos de código do preview */
previewEl.addEventListener("click", function (ev) {
  const btn = ev.target.closest("[data-copy]");
  if (!btn) return;
  const pre = btn.closest(".code-block").querySelector("pre");
  copiarTexto(pre.textContent, "Código copiado");
  btn.textContent = "Copiado!";
  setTimeout(function () { btn.textContent = "Copiar"; }, 1400);
});
</script>

<script>
"use strict";
/* ==========================================================================
   5. JS — EDITOR: destaque de sintaxe, estatísticas e rolagem
   ========================================================================== */

/* Destaque de sintaxe linha a linha, desenhado na camada sob o textarea */
function destacarSintaxe(md) {
  let dentroCodigo = false, dentroMath = false;
  return md.split("\n").map(function (linha) {
    if (/^```/.test(linha)) { dentroCodigo = !dentroCodigo; return '<span class="syn-fence">' + escHtml(linha) + "</span>"; }
    if (dentroCodigo) return escHtml(linha);
    if (/^\$\$\s*$/.test(linha)) { dentroMath = !dentroMath; return '<span class="syn-math">' + escHtml(linha) + "</span>"; }
    if (dentroMath) return '<span class="syn-math">' + escHtml(linha) + "</span>";

    let t = escHtml(linha);
    if (/^#{1,6}\s/.test(linha)) return '<span class="syn-head">' + t + "</span>";
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(linha)) return '<span class="syn-mark">' + t + "</span>";
    if (/^\s*&gt;/.test(t)) return '<span class="syn-quote">' + t + "</span>";

    const guardados = [];
    const guardar = function (html) { guardados.push(html); return "\u0001" + (guardados.length - 1) + "\u0002"; };
    t = t.replace(/`[^`]+`/g, function (m) { return guardar('<span class="syn-code">' + m + "</span>"); });
    t = t.replace(/\$[^$\n]+\$/g, function (m) { return guardar('<span class="syn-math">' + m + "</span>"); });
    t = t.replace(/(!?\[[^\]]*\]\([^)]*\))/g, function (m) { return guardar('<span class="syn-link">' + m + "</span>"); });
    t = t.replace(/\*\*[^*]+\*\*/g, function (m) { return guardar('<span class="syn-bold">' + m + "</span>"); });
    t = t.replace(/~~[^~]+~~/g, function (m) { return guardar('<span class="syn-strike">' + m + "</span>"); });
    t = t.replace(/\*[^*\n]+\*/g, function (m) { return guardar('<span class="syn-italic">' + m + "</span>"); });
    t = t.replace(/^(\s*(?:[-*+]|\d+[.)])\s+)(\[[ xX]\])/, '$1<span class="syn-task">$2</span>');
    t = t.replace(/^(\s*)([-*+]|\d+[.)])(\s)/, '$1<span class="syn-mark">$2</span>$3');
    t = t.replace(/\|/g, '<span class="syn-mark">|</span>');
    t = t.replace(/\u0001(\d+)\u0002/g, function (_, idx) { return guardados[Number(idx)]; });
    return t;
  }).join("\n") + "\n"; /* \n final: mantém a altura igual à do textarea */
}

function atualizarEditor() {
  const md = editorEl.value;
  highlightEl.innerHTML = destacarSintaxe(md);
  const totalLinhas = md.split("\n").length;
  let numeros = "";
  for (let n = 1; n <= totalLinhas; n++) numeros += n + "\n";
  gutterEl.textContent = numeros;
  sincronizarCamadas();
  previewEl.innerHTML = renderMarkdown(md);
  atualizarStats();
  if (estado.tocOpen) renderToc();
}

function sincronizarCamadas() {
  highlightEl.scrollTop = editorEl.scrollTop;
  highlightEl.scrollLeft = editorEl.scrollLeft;
  gutterEl.scrollTop = editorEl.scrollTop;
}

/* Barra de status: Ln/Col, linhas, palavras, caracteres, leitura, salvo */
let timerSalvar = null;
function atualizarStats() {
  const md = editorEl.value;
  const ateCursor = md.slice(0, editorEl.selectionStart || 0);
  const ln = ateCursor.split("\n").length;
  const col = ateCursor.length - ateCursor.lastIndexOf("\n");
  const totalLinhas = md.split("\n").length;
  const palavras = (md.trim().match(/\S+/g) || []).length;
  const leitura = Math.max(1, Math.ceil(palavras / 200));
  statsEl.textContent = "Ln " + ln + ", Col " + col + " · " + totalLinhas + " linhas · " +
    palavras + " palavras · " + md.length + " caracteres · ~" + leitura + " min leitura";
}
function marcarEditando() {
  saveEl.textContent = "Editando…";
  saveEl.classList.add("dirty");
  clearTimeout(timerSalvar);
  timerSalvar = setTimeout(function () {
    saveEl.textContent = "Salvo";
    saveEl.classList.remove("dirty");
  }, 700);
}

editorEl.addEventListener("input", function () {
  docAtivo().conteudo = editorEl.value;
  atualizarEditor();
  marcarEditando();
});
["keyup", "click", "select"].forEach(function (ev) {
  editorEl.addEventListener(ev, atualizarStats);
});

/* Rolagem sincronizada editor <-> preview (proporcional) */
let rolando = false;
function sincronizarRolagem(origem, destino) {
  if (!estado.syncScroll || rolando) return;
  const maxO = origem.scrollHeight - origem.clientHeight;
  const maxD = destino.scrollHeight - destino.clientHeight;
  if (maxO <= 0 || maxD <= 0) return;
  rolando = true;
  destino.scrollTop = (origem.scrollTop / maxO) * maxD;
  requestAnimationFrame(function () { rolando = false; });
}
editorEl.addEventListener("scroll", function () {
  sincronizarCamadas();
  sincronizarRolagem(editorEl, previewEl);
});
previewEl.addEventListener("scroll", function () { sincronizarRolagem(previewEl, editorEl); });

/* Atalhos do editor: Ctrl+B/I/K/F/S e Tab para indentar */
editorEl.addEventListener("keydown", function (ev) {
  const mod = ev.ctrlKey || ev.metaKey;
  if (mod && ev.key.toLowerCase() === "b") { ev.preventDefault(); envolverSelecao("**", "**", "negrito"); }
  else if (mod && ev.key.toLowerCase() === "i") { ev.preventDefault(); envolverSelecao("*", "*", "itálico"); }
  else if (mod && ev.key.toLowerCase() === "k") { ev.preventDefault(); inserirLink(); }
  else if (mod && ev.key.toLowerCase() === "f") { ev.preventDefault(); alternarFind(true); }
  else if (mod && ev.key.toLowerCase() === "s") {
    ev.preventDefault();
    saveEl.textContent = "Salvo"; saveEl.classList.remove("dirty");
    mostrarToast("Documento salvo");
  }
  else if (ev.key === "Tab") {
    ev.preventDefault();
    if (ev.shiftKey) desindentarLinhas(); else indentarLinhas();
  }
});

/* ==========================================================================
   6. JS — AÇÕES: formatação, menus, modos, exportação
   ========================================================================== */

/* Insere texto no cursor, mantendo o foco e atualizando tudo */
function inserirNoCursor(texto, selecionar) {
  const ini = editorEl.selectionStart, fim = editorEl.selectionEnd;
  editorEl.setRangeText(texto, ini, fim, "end");
  if (selecionar) editorEl.setSelectionRange(ini + selecionar[0], ini + selecionar[1]);
  editorEl.focus();
  docAtivo().conteudo = editorEl.value;
  atualizarEditor(); marcarEditando();
}
/* Envolve a seleção (negrito, itálico, tachado, código inline) */
function envolverSelecao(antes, depois, exemplo) {
  const ini = editorEl.selectionStart, fim = editorEl.selectionEnd;
  const sel = editorEl.value.slice(ini, fim) || exemplo;
  inserirNoCursor(antes + sel + depois, [antes.length, antes.length + sel.length]);
}
/* Prefixa as linhas selecionadas (títulos, listas, citação, tarefa) */
function prefixarLinhas(prefixo) {
  const valor = editorEl.value;
  const ini = valor.lastIndexOf("\n", editorEl.selectionStart - 1) + 1;
  let fim = valor.indexOf("\n", editorEl.selectionEnd);
  if (fim === -1) fim = valor.length;
  const trecho = valor.slice(ini, fim);
  const novo = trecho.split("\n").map(function (l, idx) {
    if (prefixo === "1. ") return (idx + 1) + ". " + l.replace(/^\d+[.)]\s+/, "");
    return prefixo + l.replace(/^(#{1,6}\s+|>\s+|[-*+]\s+(\[[ xX]\]\s+)?)/, "");
  }).join("\n");
  editorEl.setRangeText(novo, ini, fim, "end");
  editorEl.focus();
  docAtivo().conteudo = editorEl.value;
  atualizarEditor(); marcarEditando();
}
function indentarLinhas() {
  const valor = editorEl.value;
  const ini = valor.lastIndexOf("\n", editorEl.selectionStart - 1) + 1;
  let fim = valor.indexOf("\n", editorEl.selectionEnd);
  if (fim === -1) fim = valor.length;
  const novo = valor.slice(ini, fim).split("\n").map(function (l) { return "  " + l; }).join("\n");
  editorEl.setRangeText(novo, ini, fim, "end"); editorEl.focus();
  docAtivo().conteudo = editorEl.value; atualizarEditor(); marcarEditando();
}
function desindentarLinhas() {
  const valor = editorEl.value;
  const ini = valor.lastIndexOf("\n", editorEl.selectionStart - 1) + 1;
  let fim = valor.indexOf("\n", editorEl.selectionEnd);
  if (fim === -1) fim = valor.length;
  const novo = valor.slice(ini, fim).split("\n").map(function (l) { return l.replace(/^ {1,2}/, ""); }).join("\n");
  editorEl.setRangeText(novo, ini, fim, "end"); editorEl.focus();
  docAtivo().conteudo = editorEl.value; atualizarEditor(); marcarEditando();
}
function inserirLink() {
  const ini = editorEl.selectionStart, fim = editorEl.selectionEnd;
  const sel = editorEl.value.slice(ini, fim) || "texto do link";
  inserirNoCursor("[" + sel + "](https://)", [sel.length + 3, sel.length + 11]);
}

/* Botões da barra de formatação */
const acoesFormato = {
  h1: function () { prefixarLinhas("# "); },
  h2: function () { prefixarLinhas("## "); },
  h3: function () { prefixarLinhas("### "); },
  bold: function () { envolverSelecao("**", "**", "negrito"); },
  italic: function () { envolverSelecao("*", "*", "itálico"); },
  strike: function () { envolverSelecao("~~", "~~", "tachado"); },
  code: function () { envolverSelecao("`", "`", "código"); },
  quote: function () { prefixarLinhas("> "); },
  ul: function () { prefixarLinhas("- "); },
  ol: function () { prefixarLinhas("1. "); },
  task: function () { prefixarLinhas("- [ ] "); },
  link: inserirLink,
  image: function () { $("image-input").click(); },
  table: function () {
    inserirNoCursor("\n| Coluna 1 | Coluna 2 |\n| :--- | :--- |\n| valor | valor |\n");
  },
  hr: function () { inserirNoCursor("\n---\n"); },
  codeblock: function () { inserirNoCursor("\n```javascript\n// seu código aqui\n```\n", [4, 14]); },
  math: function () { inserirNoCursor("\n$$\nE = mc^2\n$$\n", [4, 12]); },
  mermaid: function () {
    inserirNoCursor("\n```mermaid\nflowchart LR\n  A[Início] --> B[Fim]\n```\n");
  },
};
$("format-bar").addEventListener("mousedown", function (ev) { ev.preventDefault(); });
$("format-bar").addEventListener("click", function (ev) {
  const btn = ev.target.closest("[data-fmt]");
  if (btn && acoesFormato[btn.dataset.fmt]) acoesFormato[btn.dataset.fmt]();
});
$("image-input").addEventListener("change", function () {
  const arq = this.files[0];
  if (!arq) return;
  const leitor = new FileReader();
  leitor.onload = function () { inserirNoCursor("![" + arq.name + "](" + leitor.result + ")"); };
  leitor.readAsDataURL(arq);
  this.value = "";
});

/* Modos de visualização: Editor / Dividido / Preview */
function aplicarViewMode() {
  const modo = estado.viewMode;
  $("editor-pane").classList.toggle("hidden", modo === "preview");
  $("preview-pane").classList.toggle("hidden", modo === "editor");
  $("resizer").classList.toggle("hidden", modo !== "split");
  document.querySelectorAll("[data-view]").forEach(function (b) {
    const ativo = b.dataset.view === modo;
    b.classList.toggle("active", ativo);
    b.setAttribute("aria-pressed", String(ativo));
  });
  const nomesModo = { editor: "Editor", split: "Dividido", preview: "Preview" };
  $("view-seg").title = "Modo de visualização: " + nomesModo[modo];
  aplicarSplit();
}
function aplicarSplit() {
  if (estado.viewMode === "split" && window.innerWidth > 900) {
    $("editor-pane").style.flex = "0 0 " + estado.splitPct + "%";
    $("preview-pane").style.flex = "1 1 0";
  } else {
    $("editor-pane").style.flex = "";
    $("preview-pane").style.flex = "";
  }
}
/* Botões de visualização meio escondidos sob o nome do arquivo.
   Mouse: o hover revela só o botão sob o cursor (CSS) e o clique escolhe.
   Toque: o primeiro toque na parte visível revela só aquele botão
   (classe .revealed); o segundo toque escolhe o modo e ele recolhe.
   Tocar fora ou Esc recolhe sem escolher. */
let ultimoPonteiro = "mouse";
$("view-dock").addEventListener("pointerdown", function (ev) {
  ultimoPonteiro = ev.pointerType || "mouse";
});
document.querySelectorAll("[data-view]").forEach(function (b) {
  b.addEventListener("click", function (ev) {
    const toque = ev.detail !== 0 &&
      (ultimoPonteiro === "touch" || ultimoPonteiro === "pen");
    if (toque && !b.classList.contains("revealed")) {
      document.querySelectorAll("[data-view]").forEach(function (o) {
        o.classList.remove("revealed", "closed");
      });
      b.classList.add("revealed");
      return;
    }
    estado.viewMode = b.dataset.view; aplicarViewMode();
    if (toque) {
      b.classList.remove("revealed");
      b.classList.add("closed");
    }
  });
});
window.addEventListener("resize", aplicarSplit);

(function () {
  const dock = $("view-dock");
  function recolher() {
    dock.querySelectorAll("[data-view]").forEach(function (b) {
      b.classList.remove("revealed", "closed");
    });
  }
  dock.addEventListener("mouseleave", recolher);
  document.addEventListener("pointerdown", function (ev) {
    if (!dock.contains(ev.target)) recolher();
  });
  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "Escape") return;
    recolher();
    if (dock.contains(document.activeElement)) document.activeElement.blur();
  });
})();

/* Divisor arrastável entre editor e preview */
(function () {
  const resizer = $("resizer");
  let arrastando = false;
  resizer.addEventListener("pointerdown", function (ev) {
    arrastando = true; resizer.setPointerCapture(ev.pointerId); ev.preventDefault();
  });
  resizer.addEventListener("pointermove", function (ev) {
    if (!arrastando) return;
    const caixa = $("split").getBoundingClientRect();
    const pct = ((ev.clientX - caixa.left) / caixa.width) * 100;
    estado.splitPct = Math.min(80, Math.max(20, pct));
    aplicarSplit();
  });
  resizer.addEventListener("pointerup", function () { arrastando = false; });
  resizer.addEventListener("dblclick", function () { estado.splitPct = 50; aplicarSplit(); });
})();

/* Interruptores do menu de configurações: Formatação, Quebra e Sync.
   O item Formatação é um liga/desliga da barrinha de formatação. */
function sincronizarConfig() {
  const itens = [
    ["btn-format", estado.formatBarOpen],
    ["btn-wrap", estado.wordWrap],
    ["btn-sync", estado.syncScroll],
  ];
  itens.forEach(function (par) {
    const item = $(par[0]);
    item.classList.toggle("on", par[1]);
    item.setAttribute("aria-checked", String(par[1]));
  });
  $("format-bar").classList.toggle("hidden", !estado.formatBarOpen);
  $("editor-wrap").classList.toggle("wrapped", estado.wordWrap);
}
$("btn-format").addEventListener("click", function () {
  estado.formatBarOpen = !estado.formatBarOpen;
  sincronizarConfig();
});
$("btn-wrap").addEventListener("click", function () {
  estado.wordWrap = !estado.wordWrap;
  sincronizarConfig();
  sincronizarCamadas();
});
$("btn-sync").addEventListener("click", function () {
  estado.syncScroll = !estado.syncScroll;
  sincronizarConfig();
});

/* Localizar e substituir */
let ocorrencias = [], ocorrenciaAtual = -1;
function alternarFind(abrir) {
  const barra = $("find-bar");
  const abrirAgora = abrir !== undefined ? abrir : !barra.classList.contains("open");
  barra.classList.toggle("open", abrirAgora);
  $("btn-find").classList.toggle("on", abrirAgora);
  if (abrirAgora) { $("find-input").focus(); $("find-input").select(); atualizarOcorrencias(); }
}
$("btn-find").addEventListener("click", function () {
  /* Localizar mora no menu de configurações: fecha o menu e abre a barra */
  $("menu-config").classList.remove("open");
  $("btn-config").setAttribute("aria-expanded", "false");
  alternarFind();
});
$("find-close").addEventListener("click", function () { alternarFind(false); editorEl.focus(); });
function atualizarOcorrencias() {
  const q = $("find-input").value;
  ocorrencias = [];
  if (q) {
    const texto = editorEl.value.toLowerCase(), busca = q.toLowerCase();
    let pos = texto.indexOf(busca);
    while (pos !== -1) { ocorrencias.push(pos); pos = texto.indexOf(busca, pos + Math.max(1, busca.length)); }
  }
  ocorrenciaAtual = ocorrencias.length ? 0 : -1;
  mostrarOcorrencia();
}
function mostrarOcorrencia() {
  $("find-count").textContent = (ocorrenciaAtual + 1) + "/" + ocorrencias.length;
  if (ocorrenciaAtual >= 0) {
    const q = $("find-input").value;
    editorEl.setSelectionRange(ocorrencias[ocorrenciaAtual], ocorrencias[ocorrenciaAtual] + q.length);
    atualizarStats();
  }
}
function passoFind(dir) {
  if (!ocorrencias.length) return;
  ocorrenciaAtual = (ocorrenciaAtual + dir + ocorrencias.length) % ocorrencias.length;
  mostrarOcorrencia();
}
$("find-input").addEventListener("input", atualizarOcorrencias);
$("find-input").addEventListener("keydown", function (ev) {
  if (ev.key === "Enter") { ev.preventDefault(); passoFind(ev.shiftKey ? -1 : 1); }
  if (ev.key === "Escape") alternarFind(false);
});
$("find-prev").addEventListener("click", function () { passoFind(-1); });
$("find-next").addEventListener("click", function () { passoFind(1); });
$("btn-replace").addEventListener("click", function () {
  if (ocorrenciaAtual < 0) return;
  const q = $("find-input").value, r = $("replace-input").value;
  editorEl.setRangeText(r, ocorrencias[ocorrenciaAtual], ocorrencias[ocorrenciaAtual] + q.length, "end");
  docAtivo().conteudo = editorEl.value; atualizarEditor(); marcarEditando(); atualizarOcorrencias();
});
$("btn-replace-all").addEventListener("click", function () {
  const q = $("find-input").value;
  if (!q) return;
  editorEl.value = editorEl.value.split(q).join($("replace-input").value);
  docAtivo().conteudo = editorEl.value; atualizarEditor(); marcarEditando(); atualizarOcorrencias();
});

/* Sumário (TOC) a partir dos títulos do documento */
function renderToc() {
  const lista = $("toc-list");
  const titulos = [];
  editorEl.value.split("\n").forEach(function (linha, idx) {
    const m = linha.match(/^(#{1,6})\s+(.*)$/);
    if (m) titulos.push({ nivel: m[1].length, texto: m[2].replace(/[*_`]/g, ""), linha: idx });
  });
  if (!titulos.length) { lista.innerHTML = '<p class="toc-empty">Nenhum título ainda.</p>'; return; }
  lista.innerHTML = titulos.map(function (t, i) {
    return '<button type="button" class="toc-item lvl' + t.nivel + '" data-toc="' + i +
      '" title="Título nível ' + t.nivel + ": " + escHtml(t.texto) +
      '" aria-label="Título nível ' + t.nivel + ": " + escHtml(t.texto) + '">' +
      '<span class="toc-badge" aria-hidden="true">H' + t.nivel + "</span>" +
      '<span class="toc-label">' + escHtml(t.texto) + "</span></button>";
  }).join("");
  lista.querySelectorAll("[data-toc]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const alvo = titulos[Number(btn.dataset.toc)];
      const linhas = editorEl.value.split("\n");
      let pos = 0;
      for (let n = 0; n < alvo.linha; n++) pos += linhas[n].length + 1;
      editorEl.focus();
      editorEl.setSelectionRange(pos, pos + linhas[alvo.linha].length);
      const alturaLinha = 13 * 1.65;
      editorEl.scrollTop = Math.max(0, alvo.linha * alturaLinha - 40);
      atualizarStats();
    });
  });
}
function alternarToc(abrir) {
  estado.tocOpen = abrir !== undefined ? abrir : !estado.tocOpen;
  $("toc").classList.toggle("open", estado.tocOpen);
  $("btn-toc").classList.toggle("on", estado.tocOpen);
  if (estado.tocOpen) renderToc();
}
$("btn-toc").addEventListener("click", function () { alternarToc(); });
$("toc-close").addEventListener("click", function () { alternarToc(false); });

/* Menus suspensos: abrir/fechar e fechar ao clicar fora */
function ligarMenu(btnId, menuId) {
  const btn = $(btnId), menu = $(menuId);
  btn.addEventListener("click", function (ev) {
    ev.stopPropagation();
    const abrir = !menu.classList.contains("open");
    document.querySelectorAll(".menu.open").forEach(function (m) { m.classList.remove("open"); });
    document.querySelectorAll("[aria-haspopup='menu']").forEach(function (b) {
      b.setAttribute("aria-expanded", "false");
    });
    menu.classList.toggle("open", abrir);
    btn.setAttribute("aria-expanded", String(abrir));
  });
  menu.addEventListener("click", function (ev) { ev.stopPropagation(); });
}
ligarMenu("btn-export", "menu-export");
ligarMenu("btn-config", "menu-config");
document.addEventListener("click", function () {
  document.querySelectorAll(".menu.open").forEach(function (m) { m.classList.remove("open"); });
  document.querySelectorAll("[aria-haspopup='menu']").forEach(function (b) {
    b.setAttribute("aria-expanded", "false");
  });
});
document.addEventListener("keydown", function (ev) {
  if (ev.key !== "Escape") return;
  document.querySelectorAll(".menu.open").forEach(function (m) { m.classList.remove("open"); });
  document.querySelectorAll("[aria-haspopup='menu']").forEach(function (b) {
    b.setAttribute("aria-expanded", "false");
  });
});

/* ==========================================================================
   7. JS — JANELA DE ARQUIVOS (gerenciador flutuante, como no SPICE Studio)
   Réplica da ideia do spice-examples-explorer.js: pastas aninhadas e
   arquivos em grade, trilha de navegação, seleção com clique, duplo
   clique abre (pasta entra / documento abre no editor), renomeação
   inline, menu de contexto (botão direito ou toque longo) e
   arrastar-e-soltar itens entre pastas e pela trilha.
   ========================================================================== */
const explorador = {
  aberto: false,
  pastaAtualId: null,   // null = raiz ("Documentos")
  selecionado: null,    // { tipo: "pasta" | "doc", id }
  renomeando: null,     // { tipo, id }
  arrastando: null,     // { tipo, id }
  ctxAbertoEm: 0,       // evita reabrir o menu logo após o toque longo
  suprimirCliqueAte: 0,
};

function pastaPorId(id) { return estado.pastas.find(function (p) { return p.id === id; }) || null; }
function docPorId(id) { return estado.documentos.find(function (d) { return d.id === id; }) || null; }
function nomeItem(tipo, item) { return tipo === "pasta" ? item.nome : item.titulo; }
function ordenarPorNome(a, b) {
  return String(a).localeCompare(String(b), "pt-BR", { sensitivity: "base" });
}
function subpastasDe(parentId) {
  return estado.pastas.filter(function (p) { return p.parentId === parentId; })
    .sort(function (a, b) { return ordenarPorNome(a.nome, b.nome); });
}
function docsDe(parentId) {
  return estado.documentos.filter(function (d) { return d.pastaId === parentId; })
    .sort(function (a, b) { return ordenarPorNome(a.titulo, b.titulo); });
}
/* Trilha da raiz até a pasta atual: Documentos › Estudos › Eletrônica */
function trilhaPastas(pastaId) {
  const trilha = [{ id: null, nome: "Documentos" }];
  const cadeia = [];
  let atual = pastaId ? pastaPorId(pastaId) : null;
  const vistos = {};
  while (atual && !vistos[atual.id]) {
    vistos[atual.id] = true;
    cadeia.unshift({ id: atual.id, nome: atual.nome });
    atual = atual.parentId ? pastaPorId(atual.parentId) : null;
  }
  return trilha.concat(cadeia);
}
/* Verdadeiro se destinoId é a própria pasta ou uma descendente dela */
function ehDescendente(destinoId, pastaId) {
  let atual = destinoId;
  const vistos = {};
  while (atual !== null && atual !== undefined && !vistos[atual]) {
    if (atual === pastaId) return true;
    vistos[atual] = true;
    const p = pastaPorId(atual);
    atual = p ? p.parentId : null;
  }
  return false;
}
function nomeUnico(tipo, parentId, base) {
  const irmaos = (tipo === "pasta" ? subpastasDe(parentId) : docsDe(parentId))
    .map(function (i) { return nomeItem(tipo, i).toLowerCase(); });
  if (irmaos.indexOf(base.toLowerCase()) < 0) return base;
  let n = 2;
  while (irmaos.indexOf((base + " (" + n + ")").toLowerCase()) >= 0) n++;
  return base + " (" + n + ")";
}

/* Ícones em grade: pasta verde e folha com selo, como no SPICE Studio
   (lá o selo diz SIMU; aqui, MD) */
function iconePasta() {
  return '<svg class="ex-icon-svg" viewBox="0 0 64 52" aria-hidden="true">' +
    '<path d="M4 10a5 5 0 0 1 5-5h14l6 6h26a5 5 0 0 1 5 5v26a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#65a30d"/>' +
    '<path d="M4 17a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v25a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#84cc16"/>' +
    '<rect x="4" y="17" width="56" height="4" rx="2" fill="#a3e635" fill-opacity="0.55"/>' +
    '<path d="M23 27h18M23 32h14M23 37h10" stroke="#365314" stroke-opacity="0.45" stroke-width="2.4" stroke-linecap="round"/>' +
    "</svg>";
}
function iconeDoc() {
  return '<svg class="ex-icon-svg" viewBox="0 0 56 64" aria-hidden="true">' +
    '<path d="M10 4h24l14 14v38a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z" fill="#f8fafc" stroke="#94a3b8" stroke-width="2.2" stroke-linejoin="round"/>' +
    '<path d="M34 4v10a4 4 0 0 0 4 4h10" fill="#cbd5e1" stroke="#94a3b8" stroke-width="2" stroke-linejoin="round"/>' +
    '<path d="M14 24h20M14 51h28" stroke="#cbd5e1" stroke-width="2.4" stroke-linecap="round"/>' +
    '<rect x="10" y="29" width="36" height="17" rx="4" fill="#4f46e5"/>' +
    '<text x="28" y="41.5" text-anchor="middle" fill="#ffffff" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="12" font-weight="800" letter-spacing="0.6">MD</text>' +
    "</svg>";
}

/* --- Menu de contexto (botão direito / toque longo) --- */
function fecharMenuContexto() {
  const ctx = $("ex-ctx");
  ctx.classList.remove("open");
  ctx.innerHTML = "";
}
function abrirMenuContexto(x, y, itens) {
  const ctx = $("ex-ctx");
  ctx.innerHTML = itens.map(function (it, idx) {
    return it.sep
      ? '<div class="ex-ctx-sep"></div>'
      : '<button type="button" class="ex-ctx-btn' + (it.danger ? " is-danger" : "") +
        '" data-idx="' + idx + '" role="menuitem">' + escHtml(it.label) + "</button>";
  }).join("");
  ctx.querySelectorAll(".ex-ctx-btn").forEach(function (btn) {
    btn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      const it = itens[Number(btn.dataset.idx)];
      fecharMenuContexto();
      if (it && it.onClick) it.onClick();
    });
  });
  ctx.classList.add("open");
  explorador.ctxAbertoEm = Date.now();
  const largura = ctx.offsetWidth || 180, altura = ctx.offsetHeight || 120;
  ctx.style.left = Math.max(8, Math.min(window.innerWidth - largura - 8, Math.round(x))) + "px";
  ctx.style.top = Math.max(8, Math.min(window.innerHeight - altura - 8, Math.round(y))) + "px";
}
document.addEventListener("pointerdown", function (ev) {
  const ctx = $("ex-ctx");
  if (ctx.classList.contains("open") && !ctx.contains(ev.target)) fecharMenuContexto();
}, true);

/* --- Abrir / fechar a janela --- */
function alternarExplorador(abrir) {
  explorador.aberto = abrir !== undefined ? abrir : !explorador.aberto;
  $("files-win").classList.toggle("open", explorador.aberto);
  $("btn-files").classList.toggle("on", explorador.aberto);
  $("btn-files").setAttribute("aria-pressed", String(explorador.aberto));
  if (explorador.aberto) {
    renderExplorador();
    $("ex-shell").focus({ preventScroll: true });
  } else {
    fecharMenuContexto();
  }
}
$("btn-files").addEventListener("click", function () { alternarExplorador(); });
$("files-close").addEventListener("click", function () { alternarExplorador(false); });

/* Arrastar a janela pelo cabeçalho (mouse e toque) */
(function () {
  const win = $("files-win"), head = $("files-head");
  let arrastando = null;
  head.addEventListener("pointerdown", function (ev) {
    if (ev.target.closest("button")) return;
    const caixa = win.getBoundingClientRect();
    arrastando = { dx: ev.clientX - caixa.left, dy: ev.clientY - caixa.top };
    head.setPointerCapture(ev.pointerId);
    ev.preventDefault();
  });
  head.addEventListener("pointermove", function (ev) {
    if (!arrastando) return;
    const maxX = window.innerWidth - 80, maxY = window.innerHeight - 40;
    win.style.left = Math.max(0, Math.min(maxX, ev.clientX - arrastando.dx)) + "px";
    win.style.top = Math.max(0, Math.min(maxY, ev.clientY - arrastando.dy)) + "px";
  });
  ["pointerup", "pointercancel"].forEach(function (evNome) {
    head.addEventListener(evNome, function () { arrastando = null; });
  });
})();

/* --- Navegação e ações sobre itens --- */
function navegarPara(pastaId) {
  explorador.pastaAtualId = pastaId;
  explorador.selecionado = null;
  explorador.renomeando = null;
  fecharMenuContexto();
  renderExplorador();
}
function abrirItem(tipo, id) {
  if (tipo === "pasta") { navegarPara(id); return; }
  abrirDocumento(id);
  /* No celular a janela cobre o editor: fecha ao abrir o documento */
  if (window.innerWidth <= 640) alternarExplorador(false);
}
function selecionar(tipo, id) {
  explorador.selecionado = { tipo: tipo, id: id };
  renderExplorador();
}
function iniciarRenomeio(tipo, id) {
  explorador.selecionado = { tipo: tipo, id: id };
  explorador.renomeando = { tipo: tipo, id: id };
  renderExplorador();
}
function confirmarRenomeio(tipo, id, valor, confirmar) {
  explorador.renomeando = null;
  const item = tipo === "pasta" ? pastaPorId(id) : docPorId(id);
  if (!item || !confirmar) { renderExplorador(); return; }
  let nome = String(valor || "").trim();
  if (tipo === "doc") nome = nome.replace(/\.(md|markdown|txt)$/i, "").trim();
  if (!nome || nome === nomeItem(tipo, item)) { renderExplorador(); return; }
  const parentId = tipo === "pasta" ? item.parentId : item.pastaId;
  const irmaos = (tipo === "pasta" ? subpastasDe(parentId) : docsDe(parentId))
    .filter(function (i) { return i.id !== id; })
    .map(function (i) { return nomeItem(tipo, i).toLowerCase(); });
  if (irmaos.indexOf(nome.toLowerCase()) >= 0) {
    mostrarToast('Já existe "' + nome + '" nesta pasta');
    renderExplorador();
    return;
  }
  if (tipo === "pasta") {
    item.nome = nome;
  } else {
    item.titulo = nome;
    if (id === estado.ativoId) $("title-input").value = nome;
  }
  renderExplorador();
}
function criarDocumento() {
  const nome = nomeUnico("doc", explorador.pastaAtualId, "Sem título");
  const doc = novoDoc(nome, "# " + nome + "\n\nComece a escrever…\n", explorador.pastaAtualId);
  iniciarRenomeio("doc", doc.id);
}
function criarPasta() {
  const nome = nomeUnico("pasta", explorador.pastaAtualId, "Nova pasta");
  const pasta = novaPasta(nome, explorador.pastaAtualId);
  iniciarRenomeio("pasta", pasta.id);
}
function excluirItem(tipo, id) {
  const item = tipo === "pasta" ? pastaPorId(id) : docPorId(id);
  if (!item) return;
  const nome = nomeItem(tipo, item);
  let ativoExcluido = false;
  if (tipo === "doc") {
    ativoExcluido = id === estado.ativoId;
    estado.documentos = estado.documentos.filter(function (d) { return d.id !== id; });
  } else {
    /* Excluir a pasta leva subpastas e documentos dela junto */
    const remover = {};
    remover[id] = true;
    let mudou = true;
    while (mudou) {
      mudou = false;
      estado.pastas.forEach(function (p) {
        if (!remover[p.id] && remover[p.parentId]) { remover[p.id] = true; mudou = true; }
      });
    }
    ativoExcluido = !!(docAtivo() && remover[docAtivo().pastaId]);
    estado.pastas = estado.pastas.filter(function (p) { return !remover[p.id]; });
    estado.documentos = estado.documentos.filter(function (d) { return !remover[d.pastaId]; });
    if (remover[explorador.pastaAtualId]) explorador.pastaAtualId = null;
  }
  explorador.selecionado = null;
  explorador.renomeando = null;
  if (ativoExcluido) {
    const proximo = estado.documentos[0] || novoDoc("Sem título", "# Sem título\n\nComece a escrever…\n", null);
    abrirDocumento(proximo.id);
  }
  renderExplorador();
  mostrarToast(tipo === "pasta" ? 'Pasta "' + nome + '" excluída.' : 'Documento "' + nome + '.md" excluído.');
}
function moverItem(tipo, id, destinoId) {
  const item = tipo === "pasta" ? pastaPorId(id) : docPorId(id);
  if (!item) return;
  if (tipo === "pasta") {
    if (destinoId === id || ehDescendente(destinoId, id) || item.parentId === destinoId) return;
    item.parentId = destinoId;
  } else {
    if (item.pastaId === destinoId) return;
    item.pastaId = destinoId;
  }
  explorador.selecionado = null;
  renderExplorador();
}

/* --- Renderização da grade --- */
function tileHtml(tipo, item) {
  const sel = explorador.selecionado;
  const ren = explorador.renomeando;
  const isSel = sel && sel.tipo === tipo && sel.id === item.id;
  const isRen = ren && ren.tipo === tipo && ren.id === item.id;
  const isAberto = tipo === "doc" && item.id === estado.ativoId;
  const rotulo = tipo === "pasta" ? item.nome : item.titulo + ".md";
  const dica = tipo === "pasta" ? item.nome + " (duplo clique para abrir)"
    : item.titulo + ".md (duplo clique para abrir)" + (isAberto ? " — aberto no editor" : "");
  return '<div class="ex-tile' + (isSel ? " is-selected" : "") + (isAberto ? " is-open" : "") +
    '" data-tipo="' + tipo + '" data-id="' + item.id + '" role="button" tabindex="-1"' +
    ' aria-label="' + escHtml((tipo === "pasta" ? "Pasta " : "Documento ") + rotulo) + '"' +
    (isRen ? "" : ' draggable="true"') + ' title="' + escHtml(dica) + '">' +
    '<div class="ex-icon">' + (tipo === "pasta" ? iconePasta() : iconeDoc()) + "</div>" +
    (isRen
      ? '<input type="text" class="ex-rename-inp" value="' + escHtml(nomeItem(tipo, item)) +
        '" aria-label="Renomear ' + escHtml(rotulo) + '" />'
      : '<div class="ex-label">' + escHtml(rotulo) + "</div>") +
    "</div>";
}

function ligarDestinoDrop(el, destinoId) {
  el.addEventListener("dragover", function (ev) {
    const arr = explorador.arrastando;
    if (!arr) return;
    if (arr.tipo === "pasta" && (arr.id === destinoId || ehDescendente(destinoId, arr.id))) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = "move";
    el.classList.add("is-drop-target");
  });
  el.addEventListener("dragleave", function (ev) {
    if (el.contains(ev.relatedTarget)) return;
    el.classList.remove("is-drop-target");
  });
  el.addEventListener("drop", function (ev) {
    ev.preventDefault();
    ev.stopPropagation();
    el.classList.remove("is-drop-target");
    const arr = explorador.arrastando;
    explorador.arrastando = null;
    if (arr) moverItem(arr.tipo, arr.id, destinoId);
  });
}

function menuDoItem(tipo, id, x, y) {
  explorador.selecionado = { tipo: tipo, id: id };
  renderExplorador();
  abrirMenuContexto(x, y, [
    {
      label: tipo === "pasta" ? "Abrir pasta" : "Abrir documento",
      onClick: function () { abrirItem(tipo, id); },
    },
    { label: "Renomear", onClick: function () { iniciarRenomeio(tipo, id); } },
    { sep: true },
    { label: "Excluir", danger: true, onClick: function () { excluirItem(tipo, id); } },
  ]);
}

function ligarTile(tile) {
  const tipo = tile.dataset.tipo, id = Number(tile.dataset.id);
  const ren = explorador.renomeando;
  if (ren && ren.tipo === tipo && ren.id === id) {
    const inp = tile.querySelector(".ex-rename-inp");
    let terminou = false;
    const finalizar = function (confirmar) {
      if (terminou) return;
      terminou = true;
      confirmarRenomeio(tipo, id, inp.value, confirmar);
    };
    ["pointerdown", "click", "dblclick", "contextmenu"].forEach(function (evNome) {
      inp.addEventListener(evNome, function (ev) { ev.stopPropagation(); });
    });
    inp.addEventListener("keydown", function (ev) {
      ev.stopPropagation();
      if (ev.key === "Enter") { ev.preventDefault(); finalizar(true); }
      else if (ev.key === "Escape") { ev.preventDefault(); finalizar(false); }
    });
    inp.addEventListener("blur", function () { finalizar(true); });
    setTimeout(function () { inp.focus(); inp.select(); }, 0);
    return;
  }

  tile.addEventListener("click", function (ev) {
    ev.stopPropagation();
    if (Date.now() < explorador.suprimirCliqueAte) return;
    fecharMenuContexto();
    selecionar(tipo, id);
    $("ex-shell").focus({ preventScroll: true });
  });
  tile.addEventListener("dblclick", function (ev) {
    ev.stopPropagation();
    fecharMenuContexto();
    abrirItem(tipo, id);
  });
  tile.addEventListener("contextmenu", function (ev) {
    ev.preventDefault();
    ev.stopPropagation();
    /* O toque longo já abriu o menu: ignora o contextmenu que vem junto */
    if (Date.now() - explorador.ctxAbertoEm < 600) return;
    menuDoItem(tipo, id, ev.clientX, ev.clientY);
  });
  /* Toque longo no tablet/celular abre o mesmo menu do botão direito */
  let timerToque = null, toqueX = 0, toqueY = 0;
  tile.addEventListener("pointerdown", function (ev) {
    if (ev.pointerType === "mouse") return;
    toqueX = ev.clientX; toqueY = ev.clientY;
    clearTimeout(timerToque);
    timerToque = setTimeout(function () {
      explorador.suprimirCliqueAte = Date.now() + 600;
      menuDoItem(tipo, id, toqueX, toqueY);
    }, 550);
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach(function (evNome) {
    tile.addEventListener(evNome, function () { clearTimeout(timerToque); });
  });
  tile.addEventListener("pointermove", function (ev) {
    if (Math.abs(ev.clientX - toqueX) > 10 || Math.abs(ev.clientY - toqueY) > 10) {
      clearTimeout(timerToque);
    }
  });

  tile.addEventListener("dragstart", function (ev) {
    explorador.arrastando = { tipo: tipo, id: id };
    tile.classList.add("is-dragging");
    ev.dataTransfer.effectAllowed = "move";
    try { ev.dataTransfer.setData("text/plain", tipo + ":" + id); } catch (e) { /* sem dados */ }
  });
  tile.addEventListener("dragend", function () {
    explorador.arrastando = null;
    tile.classList.remove("is-dragging");
    document.querySelectorAll(".is-drop-target").forEach(function (el) {
      el.classList.remove("is-drop-target");
    });
  });
  if (tipo === "pasta") ligarDestinoDrop(tile, id);
}

function renderExplorador() {
  if (explorador.pastaAtualId !== null && !pastaPorId(explorador.pastaAtualId)) {
    explorador.pastaAtualId = null;
  }
  const trilha = trilhaPastas(explorador.pastaAtualId);
  $("ex-back").disabled = trilha.length <= 1;
  $("ex-crumbs").innerHTML = trilha.map(function (c, idx) {
    return (idx > 0 ? '<span class="ex-crumb-sep">›</span>' : "") +
      '<button type="button" class="ex-crumb' + (idx === trilha.length - 1 ? " is-current" : "") +
      '" data-crumb="' + idx + '">' + escHtml(c.nome) + "</button>";
  }).join("");
  $("ex-crumbs").querySelectorAll(".ex-crumb").forEach(function (btn) {
    const idx = Number(btn.dataset.crumb);
    if (idx === trilha.length - 1) return;
    btn.addEventListener("click", function () { navegarPara(trilha[idx].id); });
    ligarDestinoDrop(btn, trilha[idx].id);
  });

  const pastas = subpastasDe(explorador.pastaAtualId);
  const docs = docsDe(explorador.pastaAtualId);
  const grade = $("ex-grid");
  if (!pastas.length && !docs.length) {
    grade.innerHTML = '<div class="ex-empty">Pasta vazia. Clique com o botão direito para criar um novo documento ou pasta.</div>';
  } else {
    grade.innerHTML =
      pastas.map(function (p) { return tileHtml("pasta", p); }).join("") +
      docs.map(function (d) { return tileHtml("doc", d); }).join("");
    grade.querySelectorAll(".ex-tile").forEach(ligarTile);
  }

  const partes = [];
  if (pastas.length) partes.push(pastas.length + (pastas.length === 1 ? " pasta" : " pastas"));
  if (docs.length) partes.push(docs.length + (docs.length === 1 ? " documento" : " documentos"));
  $("ex-count").textContent = partes.length ? partes.join(" · ") : "0 itens";
}

/* Barra de navegação da janela: voltar, novo documento/pasta, importar */
$("ex-back").addEventListener("click", function () {
  const trilha = trilhaPastas(explorador.pastaAtualId);
  if (trilha.length > 1) navegarPara(trilha[trilha.length - 2].id);
});
$("ex-new-doc").addEventListener("click", criarDocumento);
$("ex-new-folder").addEventListener("click", criarPasta);
$("ex-import").addEventListener("click", function () { $("import-input").click(); });

/* Clique no vazio limpa a seleção; botão direito no vazio cria itens */
$("ex-grid").addEventListener("click", function () {
  fecharMenuContexto();
  if (explorador.selecionado) { explorador.selecionado = null; renderExplorador(); }
});
$("ex-grid").addEventListener("contextmenu", function (ev) {
  if (ev.target.closest(".ex-tile")) return;
  ev.preventDefault();
  ev.stopPropagation();
  abrirMenuContexto(ev.clientX, ev.clientY, [
    { label: "Novo documento", onClick: criarDocumento },
    { label: "Nova pasta", onClick: criarPasta },
    { sep: true },
    { label: "Importar .md…", onClick: function () { $("import-input").click(); } },
  ]);
});

/* Teclas do gerenciador: F2 renomeia, Delete exclui, Enter abre,
   Backspace volta uma pasta, Esc fecha o menu de contexto */
$("ex-shell").addEventListener("keydown", function (ev) {
  if (explorador.renomeando) return;
  if (ev.target.closest("button, input")) return;
  const sel = explorador.selecionado;
  if (ev.key === "F2" && sel) { ev.preventDefault(); iniciarRenomeio(sel.tipo, sel.id); }
  else if (ev.key === "Delete" && sel) { ev.preventDefault(); excluirItem(sel.tipo, sel.id); }
  else if (ev.key === "Enter" && sel) { ev.preventDefault(); abrirItem(sel.tipo, sel.id); }
  else if (ev.key === "Backspace" && explorador.pastaAtualId !== null) {
    ev.preventDefault();
    const trilha = trilhaPastas(explorador.pastaAtualId);
    if (trilha.length > 1) navegarPara(trilha[trilha.length - 2].id);
  } else if (ev.key === "Escape") {
    fecharMenuContexto();
  }
});

/* Trocar de documento (pela janela ou por importação) */
function abrirDocumento(id) {
  estado.ativoId = id;
  const doc = docAtivo();
  $("title-input").value = doc.titulo;
  editorEl.value = doc.conteudo;
  editorEl.scrollTop = 0; previewEl.scrollTop = 0;
  atualizarEditor();
  if (explorador.aberto) renderExplorador();
}
$("import-input").addEventListener("change", function () {
  const arquivos = Array.prototype.slice.call(this.files);
  const destino = explorador.pastaAtualId;
  arquivos.forEach(function (arq) {
    const leitor = new FileReader();
    leitor.onload = function () {
      const titulo = arq.name.replace(/\.(md|markdown|txt)$/i, "");
      const doc = novoDoc(nomeUnico("doc", destino, titulo), String(leitor.result), destino);
      abrirDocumento(doc.id);
      mostrarToast("Importado: " + arq.name);
    };
    leitor.readAsText(arq);
  });
  this.value = "";
});
$("title-input").addEventListener("input", function () { docAtivo().titulo = this.value || "Sem título"; });
$("title-input").addEventListener("change", function () { if (explorador.aberto) renderExplorador(); });

/* Exportação: .md / .html (download), copiar, PDF (impressão) */
function baixar(nome, conteudo, tipo) {
  const blob = new Blob([conteudo], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nome; a.click();
  setTimeout(function () { URL.revokeObjectURL(url); }, 800);
}
function copiarTexto(texto, msg) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(texto).then(function () { mostrarToast(msg); }, function () { mostrarToast("Não foi possível copiar"); });
  } else {
    const ta = document.createElement("textarea");
    ta.value = texto; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); mostrarToast(msg); } catch (e) { mostrarToast("Não foi possível copiar"); }
    ta.remove();
  }
}
function htmlStandalone() {
  return "<!doctype html>\n<html lang=\"pt-BR\"><head><meta charset=\"utf-8\" />" +
    "<title>" + escHtml(docAtivo().titulo) + "</title>" +
    "<style>body{font-family:system-ui,sans-serif;max-width:760px;margin:40px auto;padding:0 20px;line-height:1.7;color:#1e293b}" +
    "code{background:#f1f5f9;padding:2px 6px;border-radius:6px}pre{background:#0f172a;color:#e2e8f0;padding:14px;border-radius:12px;overflow:auto}" +
    "pre code{background:none;color:inherit}table{border-collapse:collapse}th,td{border:1px solid #e2e8f0;padding:7px 12px}" +
    "blockquote{border-left:3px solid #c7d2fe;margin-left:0;padding-left:16px;color:#64748b}</style></head><body>" +
    renderMarkdown(editorEl.value) + "</body></html>";
}
$("menu-export").addEventListener("click", function (ev) {
  const btn = ev.target.closest("[data-export]");
  if (!btn) return;
  $("menu-export").classList.remove("open");
  const nome = (docAtivo().titulo || "documento").replace(/[\\/:*?"<>|]/g, "-");
  const acao = btn.dataset.export;
  if (acao === "md") { baixar(nome + ".md", editorEl.value, "text/markdown"); mostrarToast("Exportado " + nome + ".md"); }
  else if (acao === "html") { baixar(nome + ".html", htmlStandalone(), "text/html"); mostrarToast("Exportado " + nome + ".html"); }
  else if (acao === "copy-md") copiarTexto(editorEl.value, "Markdown copiado");
  else if (acao === "copy-html") copiarTexto(renderMarkdown(editorEl.value), "HTML copiado");
  else if (acao === "pdf") {
    estado.viewMode = "preview"; aplicarViewMode();
    mostrarToast("Use a impressão do navegador para salvar em PDF");
  }
});

/* Aviso rápido (toast) */
let timerToast = null;
function mostrarToast(msg) {
  const toast = $("toast");
  toast.textContent = msg;
  toast.classList.add("show");
  clearTimeout(timerToast);
  timerToast = setTimeout(function () { toast.classList.remove("show"); }, 2200);
}

/* ==========================================================================
   INICIALIZAÇÃO — documento de boas-vindas, como no PaperDash
   ========================================================================== */
(function init() {
  const boasVindas = $("welcome-md").textContent.replace(/^\n/, "");

  /* Pastas e documentos de exemplo para a janela de arquivos;
     o Bem-vindo.md (real) abre no editor, dentro da pasta Geral */
  const geral = novaPasta("Geral", null);
  const estudos = novaPasta("Estudos", null);
  const eletronica = novaPasta("Eletrônica", estudos.id);
  const digitais = novaPasta("Digitais", estudos.id);
  const projetos = novaPasta("Projetos", null);

  const bemVindo = novoDoc("Bem-vindo", boasVindas, geral.id);
  novoDoc("Ideias soltas",
    "# Ideias soltas\n\n" +
    "- Testar o editor com documentos longos\n" +
    "- Organizar as notas por disciplina\n" +
    "- Exportar o resumo em PDF antes da prova\n", geral.id);
  novoDoc("Resumo — Circuitos RC",
    "# Circuitos RC\n\n" +
    "A constante de tempo do circuito é $\\tau = RC$.\n\n" +
    "- Em $t = \\tau$, o capacitor atinge ~63% da tensão final\n" +
    "- Em $t = 5\\tau$, considera-se o regime permanente\n", estudos.id);
  novoDoc("Amplificadores operacionais",
    "# Amplificadores operacionais\n\n" +
    "Configuração inversora: $A_v = -R_f / R_i$.\n\n" +
    "| Configuração | Ganho |\n| :--- | :--- |\n" +
    "| Inversora | $-R_f/R_i$ |\n| Não inversora | $1 + R_f/R_i$ |\n", eletronica.id);
  novoDoc("Filtros passa-baixas",
    "# Filtros passa-baixas\n\n" +
    "Frequência de corte do filtro RC de primeira ordem:\n\n" +
    "$$\nf_c = \\frac{1}{2\\pi RC}\n$$\n\n" +
    "Acima de $f_c$, a atenuação cresce 20 dB/década.\n", eletronica.id);
  novoDoc("Álgebra booleana",
    "# Álgebra booleana\n\n" +
    "| A | B | A·B | A+B |\n| :--- | :--- | :--- | :--- |\n" +
    "| 0 | 0 | 0 | 0 |\n| 0 | 1 | 0 | 1 |\n| 1 | 0 | 0 | 1 |\n| 1 | 1 | 1 | 1 |\n", digitais.id);
  novoDoc("Roteiro do projeto",
    "# Roteiro do projeto\n\n" +
    "- [x] Definir o escopo\n- [x] Levantar requisitos\n" +
    "- [ ] Protótipo da interface\n- [ ] Testes com usuários\n", projetos.id);
  novoDoc("Lista de tarefas",
    "# Lista de tarefas\n\n" +
    "- [ ] Revisar o relatório\n- [ ] Atualizar a documentação\n" +
    "- [x] Backup dos arquivos\n", projetos.id);
  novoDoc("Anotações rápidas",
    "# Anotações rápidas\n\nDocumento solto na raiz, fora de qualquer pasta.\n", null);

  sincronizarConfig();
  aplicarViewMode();
  abrirDocumento(bemVindo.id);
  editorEl.setSelectionRange(0, 0);
  atualizarStats();
})();
</script>
</body>
</html>
````
