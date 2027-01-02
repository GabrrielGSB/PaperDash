/* Tutorial pelo botão direito: explica cada botão da Lousa e cada ícone do menu circular, na mesma janelinha dos botões do
   menu superior (js/componentes/header-help.js). Ligado, o nome dos botões não aparece ao passar o mouse. Liga e desliga nas Configurações da Lousa. */
(() => {
  // id ou função do botão, ou id do ícone → [o que é, dicas]. O título é o nome do próprio botão, se não vier um terceiro valor
  const K = (key) => `<kbd>${key}</kbd>`;
  const DRAG = "Clique para colocar no meio da tela, ou arraste o ícone até o lugar";
  const WHEEL = "Role o mouse sobre o ícone para mudar o valor";
  const HELP = {
    /* botões dos cantos */
    "board-zoom-label": ["Mostra o zoom da Lousa.", ["Clique centraliza os elementos na tela, em 100% ou menos, até todos caberem", "A roda do mouse aproxima e afasta"], "Zoom"],
    "board-help-fab": ["Lista os atalhos de teclado e do mouse.", ["Os atalhos que você criou no menu circular vêm primeiro"], "Atalhos da Lousa"],
    "board-collab-fab": ["Edita esta Lousa junto com outras pessoas, ao vivo.", ["Crie uma sala e passe o endereço dela", "O bloco que alguém está editando fica travado para os outros"], "Colaborar"],
    "board-layers-fab": ["Mostra as camadas da Lousa e o que há em cada uma.", ["O número é quantas camadas existem", "Oculte ou trave uma camada inteira ou um elemento", "Arraste um elemento da lista para mudar a ordem ou a camada"], "Camadas"],
    "board-files-fab": ["Guarda as suas lousas em pastas.", ["Duplo clique abre uma lousa", "Dá para importar e baixar em JSON"], "Gerenciador de arquivos"],
    "board-fullscreen-btn": ["A Lousa ocupa a janela inteira e os outros botões somem.", ["Clique de novo ou aperte " + K("Esc") + " para voltar"], "Tela cheia"],
    "board-settings-fab": ["Abre as opções da Lousa: fundo, desempenho, alinhamento, menu circular e ajuda.", ["Lousa pesada no tablet ou no celular? Em Desempenho, escolha Mais fluido", "Um contorno amarelo avisa que a trava de zoom ou o modo snap está ligado"], "Configurações da Lousa"],
    "board-rotate-handle": ["Gira o que está selecionado.", ["Trava nos ângulos retos e quando um lado fica paralelo ao de um elemento bem próximo, na mesma linha", "Com " + K("Shift") + " gira devagar, sem travar"], "Girar"],
    /* barra que aparece com a seleção */
    startPresentation: ["Mostra as regiões escolhidas em tela cheia, uma por vez.", ["As setas do teclado passam de uma para outra", K("Esc") + " encerra", "A ordem é a de leitura: de cima para baixo, da esquerda para a direita"], "Apresentar"],
    groupSelected: ["Junta os elementos: passam a ser escolhidos e movidos juntos.", ["Atalho: " + K("Ctrl+G")], "Agrupar"],
    ungroupSelected: ["Separa os elementos do grupo.", ["Atalho: " + K("Ctrl+Shift+G")], "Desagrupar"],
    exportSelectionAsPng: ["Salva uma imagem só do que está selecionado.", [], "Exportar seleção"],
    deleteSelected: ["Apaga o que está selecionado.", ["Atalho: " + K("Delete"), K("Ctrl+Z") + " traz de volta"], "Apagar"],
    duplicateSelected: ["Cria uma cópia do que está selecionado, um pouco ao lado.", ["As setas entre os blocos escolhidos vão junto", "O que você copiou com " + K("Ctrl+C") + " continua guardado"], "Duplicar"],
    toggleLockSelected: ["Trava o que está selecionado: não se move, não muda de tamanho nem de cor, e a borracha não apaga.", ["Clique de novo para destravar", "A janela de camadas mostra tudo o que está travado"], "Travar"],
    openAnimInspector: ["Abre as animações do que está selecionado.", ["Fica roxo quando já há animação"], "Animar"],
    toggleSelectedCadDashed: ["Alterna o traço do desenho entre cheio e tracejado.", [], "Tracejado"],
    resetImageAspect: ["Devolve à imagem a proporção original.", [], "Proporção da imagem"],
    openImageCut: ["Tira o fundo da imagem.", ["O modo Rápido serve para fundo liso: print, equação, esquema", "O modo IA serve para fotos; instale um modelo uma vez e ele funciona sem internet", "Na prévia, clique na cor do fundo; " + K("Shift") + " + clique, ou segurar o dedo, soma outra cor", "Para voltar à imagem de antes, clique nela com o botão direito, ou toque duas vezes nela já selecionada"], "Tirar fundo"],
    "image-cut": ["Tira o fundo da imagem.", ["Abre a mesma janela do botão que aparece com a seleção"], "Tirar fundo"],
    "image-restore": ["Volta à imagem de antes de tirar o fundo.", ["Só aparece se ela ainda está neste aparelho", "Dá para apagá-la em Armazenamento, para liberar espaço"], "Restaurar original"],
    "board-cut-save": ["Troca a imagem da Lousa pelo recorte.", [K("Ctrl+Z") + " desfaz", "Clicar fora da janela fecha sem mudar nada"], "Aplicar"],
    "board-cut-close": ["Fecha sem mudar a imagem.", ["Clicar fora ou apertar " + K("Esc") + " faz o mesmo"], "Fechar"],
    "board-cut-info": ["Mostra o tamanho e a licença de cada modelo.", ["Se um modelo errar, outro pode acertar"], "Sobre os modelos"],
    "board-cut-run": ["Calcula o recorte com o modelo escolhido, neste aparelho.", ["Se a placa de vídeo falhar, o processador assume"], "Gerar prévia com IA"],
    runSelectedCppFlow: ["Compila e executa os blocos C/C++ ligados.", ["Atalho: " + K("Ctrl+Enter")], "Executar"],
    openCppFlowCodeModal: ["Mostra o programa C/C++ montado a partir dos blocos.", [], "Código"],
    groupSelectionIntoCppGroup: ["Guarda os blocos C/C++ escolhidos dentro de um bloco só.", ["Abra-o de novo pela lupa"], "Subfluxo"],
    enterCppGroup: ["Entra no subfluxo para ver e editar os blocos de dentro.", [], "Abrir subfluxo"],
    openCppGroupRenameModal: ["Muda o nome do subfluxo.", [], "Renomear subfluxo"],
    ungroupCppGroupNode: ["Desfaz o subfluxo e devolve os blocos de dentro para a Lousa.", [], "Desagrupar subfluxo"],
    exportAsPng: ["Salva a Lousa inteira como uma imagem PNG.", [], "Exportar PNG"],
    /* ferramentas do menu circular */
    "tool:select": ["Escolhe, move e redimensiona os elementos.", ["Arraste no vazio para escolher vários", "No toque, arraste o ícone para fora do círculo para usar Mover tela; no teclado, " + K("Shift") + " sobre ele", "Segure 2 segundos no vazio para colocar a imagem copiada", K("Shift+clique") + " soma à seleção", "Atalho: " + K("V")]],
    "tool:pan": ["Arrasta a Lousa em vez dos elementos.", ["No tablet, com o desenho livre ou a borracha, o dedo já move a Lousa", "Divide o espaço com Selecionar: arraste o ícone para fora do círculo, ou " + K("Shift") + " sobre ele, para trocar", "Também funciona com " + K("Espaço") + " apertado ou com o botão do meio"]],
    "tool:draw": ["Desenha à mão livre.", ["Role o mouse sobre o ícone para mudar a grossura", "Dois cliques abrem os estilos e a cor", K("Shift") + " sobre o ícone troca pela borracha; no toque, arraste o ícone para fora do círculo", "No tablet, a caneta desenha e o dedo move a Lousa; para desenhar com o dedo, ligue a opção nas configurações", "Atalho: " + K("P")], "Desenho livre"],
    "tool:erase": ["Apaga o elemento ou o traço por onde passar.", ["Com o giz, apaga só o pedaço", "Divide o espaço com o desenho livre: " + K("Shift") + " sobre o ícone, ou arrastá-lo para fora do círculo no toque, volta para ele"], "Borracha"],
    "page:arrow": ["Desenha setas e retas.", ["Dois cliques abrem os tipos", "A ponta gruda nos blocos, no corpo de outra seta e nos ângulos retos; " + K("Shift") + " solta", "Atalho: " + K("A")], "Setas"],
    "page:shapes": ["Formas planas, tridimensionais e fluxogramas.", ["Abre um submenu; arraste de lá para a Lousa"], "Formas"],
    "page:flowchart": ["Mais formas, para fluxogramas.", ["Arraste de lá para a Lousa"], "Fluxograma"],
    "page:solids": ["Cubo, pirâmides, prismas, cilindro, cone, esfera e outras.", ["Clique numa delas ou arraste-a para a Lousa", "Com ela selecionada, clique numa aresta e digite a medida, em mm", K("Tab") + " passa para a próxima medida; também aceita conta, como 120/2 + 5"], "Formas tridimensionais"],
    "page:custom-shapes": ["As formas que você mesmo criou.", ["Botão direito numa delas: excluir"], "Minhas formas"],
    "page:cad": ["Desenho técnico, com medidas exatas, cotas e restrições.", ["As ferramentas são as do esboço da Modelagem 3D", "Depois de pronto, o desenho se move e se modifica como qualquer elemento"], "Desenho CAD"],
    "page:cad-edit": ["Ferramentas que modificam um desenho já feito.", [], "Modificar o desenho"],
    "page:frames": ["Regiões com tamanhos prontos: slide, folha A4, post.", ["Arraste uma para a Lousa", "Escolha duas ou mais do mesmo tamanho para apresentar"], "Regiões e apresentação"],
    "page:code-blocks": ["Blocos que viram um programa C/C++ quando ligados.", ["Arraste de lá para a Lousa e ligue as portas"], "C/C++"],
    "page:code-io": ["Blocos de entrada e saída de dados.", [], "Entrada e saída"],
    "page:code-cond": ["Blocos que escolhem um caminho: IF, SWITCH e ternário.", [], "Condicionais"],
    "page:code-loops": ["Blocos que repetem: FOR, WHILE e DO/WHILE.", [], "Loops"],
    "page:code-subflows": ["Os subfluxos que você guardou no menu.", ["Botão direito num deles: excluir"], "Subfluxos"],
    "page:draw": ["Escolhe a cor do traço.", ["Segure uma cor para excluí-la; o + cria outra"], "Cor do traço"],
    "page:text-align": ["Posição do texto dentro do elemento.", [], "Alinhamento do texto"],
    undo: ["Volta o último passo.", ["Atalho: " + K("Ctrl+Z"), K("Ctrl+Y") + " refaz"]],
    "clear-board": ["Apaga tudo o que está na Lousa.", ["Pede confirmação antes"]],
    hub: ["Fecha o menu ou volta ao anterior.", ["Clicar fora também fecha"], "Miolo do menu"],
    "shape-action:image": ["Coloca uma imagem do computador.", ["Também dá para soltar o arquivo na Lousa ou colar com " + K("Ctrl+V")], "Imagem"],
    "shape-action:new-custom-shape": ["Cria uma forma sua a partir do que você desenhar.", ["Ela fica guardada em Minhas Formas"], "Nova forma"],
    /* estilos do desenho livre e das setas */
    "pen:pen": ["Traço liso, da mesma grossura.", []],
    "pen:pencil": ["Traço fino e granulado, como grafite.", []],
    "pen:marker": ["Faixa larga e transparente, para destacar.", []],
    "pen:brush": ["Traço que engrossa e afina, como tinta.", []],
    "pen:nib": ["A grossura muda com a direção, como numa caneta de caligrafia.", []],
    "pen:chalk": ["Traço de giz; a borracha apaga só por onde passa.", ["Combina com o fundo de quadro negro"]],
    "pen:neon": ["Traço com brilho em volta.", []],
    "pen:dashed": ["Traço em pedaços.", []],
    "pen:dotted": ["Traço em pontos.", []],
    "arrow-style:solid": ["Uma linha reta com ponta.", []],
    "arrow-style:line": ["Uma linha reta, sem ponta.", []],
    "arrow-style:dashed": ["Linha pontilhada com ponta.", []],
    "arrow-style:elbow": ["Dobra em ângulo reto, boa para fluxogramas.", ["Arraste o quadradinho para mudar a dobra"]],
    "arrow-style:curved": ["Faz uma curva entre as pontas.", ["Arraste o ponto do meio para mudar a curva"]],
    "arrow-style:labeled": ["Uma seta com um texto na ponta.", ["Clique duplo no texto para escrever"]],
    /* seta selecionada */
    "arrow-width": ["Muda a grossura da seta inteira, linha e ponta.", [WHEEL], "Grossura"],
    "arrow-add-point": ["Cria uma dobra em ângulo reto onde você clicou.", []],
    "arrow-add-curve-point": ["Cria um ponto por onde a curva passa.", []],
    "arrow-toggle-dashed": ["Alterna entre linha cheia e pontilhada.", [], "Pontilhado"],
    "arrow-toggle-rounded": ["Arredonda ou deixa retas as dobras e a ponta.", [], "Bordas"],
    "arrow-toggle-curved": ["Alterna entre seta reta e curva.", [], "Curva"],
    "arrow-toggle-head": ["Põe ou tira a ponta da seta.", [], "Cabeça da seta"],
    "arrow-edit-tail-text": ["Escreve um texto preso ao começo da seta.", [], "Texto da seta"],
    "arrow-insert-delay": ["Põe uma espera no meio da ligação entre dois blocos C/C++.", []],
    /* elemento selecionado */
    "node-size": ["Muda o tamanho das letras do elemento.", [WHEEL], "Tamanho do texto"],
    "node-fit-text": ["Ajusta a largura e a altura do elemento ao texto interno, sem barra de rolagem e sem cortar nada.", ["Funciona também com vários elementos de texto selecionados"]],
    "node-one-line": ["Alarga o elemento até o texto caber numa linha só.", ["As quebras feitas com " + K("Enter") + " continuam"]],
    "shape-fill-opacity": ["Deixa o fundo mais ou menos transparente.", [WHEEL], "Transparência do fundo"],
    "shape-toggle-no-fill": ["Tira ou devolve o fundo da forma.", [], "Fundo"],
    "shape-toggle-dashed": ["Alterna o contorno entre cheio e pontilhado.", [], "Contorno pontilhado"],
    "shape-toggle-no-border": ["Mostra ou esconde o contorno.", [], "Contorno"],
    "shape-toggle-3d": ["Dá volume à forma, com espessura e sombra.", [], "Efeito 3D"],
    "match-size": ["Deixa todos os elementos selecionados com a mesma largura e altura do primeiro que você selecionou.", ["Não altera o conteúdo nem o estilo de dentro"], "Igualar dimensões"],
    "page:order": ["Muda quem fica por cima de quem, dentro da camada.", []],
    "link:new": ["Liga este elemento a outra lousa.", ["Depois, dois cliques nele levam até ela"]],
    "link:badge": ["Esconde ou mostra o ícone de link no canto do elemento.", ["Se a lousa de destino for renomeada ou apagada, o aviso em vermelho continua aparecendo"]],
    "page:link": ["O link deste elemento para outra lousa.", []],
    "arc-color:edit": ["Troca esta cor na paleta do arco.", ["Se o elemento selecionado estiver usando ela, também muda na hora"]],
    "arc-color:delete": ["Remove esta cor da paleta do arco.", ["Os elementos que já usam a cor continuam com ela"]],
    "order:front": ["Põe na frente de tudo o que há na camada.", []],
    "order:forward": ["Passa por cima do próximo que o cobre.", []],
    "order:backward": ["Passa para baixo do próximo que ele cobre.", []],
    "order:back": ["Põe atrás de tudo o que há na camada.", []],
    "frame-lock": ["Libera ou bloqueia os pontos de redimensionar a região.", ["Ela já vem bloqueada, para não perder a medida"], "Redimensionamento"],
    "frame-rename": ["Muda o nome que aparece em cima da região.", ["Clique duplo no nome faz o mesmo"]],
    "frame-reset": ["Volta à medida do modelo.", [], "Tamanho original"],
    "frame-present": ["Apresenta em tela cheia todas as regiões deste tamanho, começando por esta.", ["As setas do teclado passam", K("Esc") + " encerra"]],
    /* formas */
    "shape:text": ["Texto solto, que aceita Markdown e fórmulas.", [DRAG, "Clique duplo para escrever"]],
    /* desenho técnico */
    "cad:select": ["Escolhe, move e modifica os traços do desenho técnico.", ["Botão direito num traço: cotas e restrições", K("Shift+clique") + " junta outro traço"]],
    "cad:ruler": ["Mede a distância entre dois pontos.", ["Entre dois elementos do desenho, vira cota"], "Régua"],
    "cad:line": ["Dois cliques fazem uma reta.", ["Digite um número para dar a medida exata", K("Shift") + " solta o encaixe"]],
    "cad:lineguide": ["Reta tracejada que serve de guia.", []],
    "cad:linecenter": ["Marca um eixo do desenho.", []],
    "cad:arc": ["Clique no começo, no fim e num ponto do meio.", []],
    "cad:arccenter": ["Clique no centro, no começo e no fim.", []],
    "cad:arctan": ["Sai da ponta de um traço sem fazer quina.", []],
    "cad:rect": ["Dois cliques, em cantos opostos.", ["Digite a largura e a altura; " + K("Tab") + " troca de campo"]],
    "cad:rectcenter": ["Clique no centro e depois num canto.", []],
    "cad:rect3": ["Os dois primeiros cliques fazem um lado, em qualquer ângulo; o terceiro dá a altura.", []],
    "cad:circle": ["Clique no centro e depois onde o raio chega.", ["Digite um número para dar a medida"]],
    "cad:circle2": ["Os dois cliques são as pontas do diâmetro.", []],
    "cad:circle3": ["Passa pelos três pontos clicados.", []],
    "cad:circletan": ["Encosta em duas ou três retas.", []],
    "cad:polygon": ["Clique no centro e depois num vértice.", ["A roda do mouse muda o número de lados"], "Polígono"],
    "cad:polycircum": ["Clique no centro e depois no meio de um lado.", []],
    "cad:polyedge": ["Os dois cliques são um dos lados.", []],
    "cad:ellipse": ["Clique no centro, na ponta de um eixo e na largura.", []],
    "cad:slot": ["Duas pontas redondas ligadas por retas.", ["Clique nos dois centros e depois na largura"]],
    "cad:slotcenter": ["O rasgo a partir do meio dele.", []],
    "cad:slotends": ["O rasgo de uma ponta à outra.", []],
    "cad:spline": ["Uma curva que passa pelos pontos clicados.", [K("Enter") + " ou o botão direito termina"]],
    "cad:splinectl": ["Uma curva puxada pelos pontos clicados.", [K("Enter") + " ou o botão direito termina"]],
    "cad:conic": ["Clique nas duas pontas e no vértice.", ["A roda do mouse muda a forma"]],
    "cad:point": ["Marca um ponto solto.", []],
    "cad:text": ["Escreve letras como contornos do desenho.", []],
    "cad:fillet": ["Arredonda o canto entre duas retas.", ["Clique no canto, afaste o mouse e clique de novo"]],
    "cad:chamfer": ["Corta o canto entre duas retas.", []],
    "cad:trim": ["Apaga o pedaço do traço até o próximo cruzamento.", ["Arraste para passar por vários"]],
    "cad:extend": ["Leva a ponta até o próximo traço.", []],
    "cad:break": ["Divide o traço no ponto clicado.", []],
    "cad:offset": ["Faz uma cópia paralela do contorno.", []],
    "cad:mirror": ["Copia o que está escolhido para o outro lado de uma reta.", ["Escolha os traços antes de clicar na reta"]],
    "cad:pattern": ["Repete o que está escolhido em linhas e colunas.", []],
    "cad:patterncircle": ["Repete o que está escolhido em volta de um ponto.", []],
    /* blocos C/C++ */
    "shape:cpp": ["Um trecho livre de código.", [DRAG]],
    "shape:cpp-global": ["Variáveis e inclusões que valem para o programa todo.", [DRAG]],
    "shape:cpp-func": ["Uma função com entradas e um resultado.", [DRAG]],
    "shape:cpp-op": ["Uma conta entre dois valores.", [DRAG]],
    "shape:cpp-delay": ["Espera um tempo antes de seguir.", [DRAG]],
    "shape:cpp-random": ["Sorteia um número.", [DRAG]],
    "shape:cpp-cast": ["Converte um valor de um tipo para outro.", [DRAG]],
    "shape:cpp-class": ["Uma classe com dados e métodos.", [DRAG]],
    "shape:cpp-struct": ["Um conjunto de campos com nome.", [DRAG]],
    "shape:cpp-string": ["Operações com texto.", [DRAG]],
    "shape:cpp-vector": ["Uma lista que cresce.", [DRAG]],
    "shape:cpp-math": ["Funções matemáticas: raiz, seno, potência…", [DRAG]],
    "shape:cpp-matrix": ["Uma tabela de números e as contas com ela.", [DRAG]],
    "shape:cpp-plot": ["Desenha um gráfico com os valores que recebe.", [DRAG]],
    "shape:cpp-csv": ["Lê ou grava uma tabela CSV.", [DRAG]],
    "shape:cpp-map": ["Guarda valores por chave.", [DRAG]],
    "shape:cpp-set": ["Guarda valores sem repetir.", [DRAG]],
    "shape:cpp-adapter": ["Pilha, fila ou fila de duas pontas.", [DRAG]],
    "shape:cpp-input": ["Um valor que entra no programa.", [DRAG]],
    "shape:cpp-stdin": ["Um valor digitado durante a execução.", [DRAG]],
    "shape:cpp-output": ["Mostra o resultado.", [DRAG, "Selecione os blocos e aperte " + K("Ctrl+Enter")]],
    "shape:cpp-if": ["Segue um caminho ou outro conforme uma condição.", [DRAG]],
    "shape:cpp-switch": ["Escolhe entre vários casos.", [DRAG]],
    "shape:cpp-ternary": ["Escolhe entre dois valores numa linha só.", [DRAG]],
    "shape:cpp-for": ["Repete um número certo de vezes.", [DRAG]],
    "shape:cpp-while": ["Repete enquanto a condição valer.", [DRAG]],
    "shape:cpp-do-while": ["Executa uma vez e repete enquanto a condição valer.", [DRAG]],
  };
  // Famílias inteiras com a mesma explicação
  const FAMILIES = [
    [/^frame:/, ["Uma região deste tamanho, em pixels.", ["Clique para colocar no meio da tela, ou arraste até o lugar", "Vem com o tamanho bloqueado; libere pelo botão direito", "Ao mover, leva o que está dentro (com " + K("Alt") + " vai só ela)"]]],
    [/^shape:solid-/, ["Uma forma tridimensional, com medidas em mm.", [DRAG, "Com ela selecionada, clique numa aresta para mudar o valor", "Os pontos em volta redimensionam; as linhas tracejadas de dentro também têm medida"]]],
    [/^(shape|custom-shape):/, ["Um elemento que aceita texto, cor e setas.", [DRAG, "Clique duplo para escrever dentro"]]],
    [/^subflow:/, ["Um subfluxo que você guardou.", [DRAG]]],
    [/^node-v?align:/, ["Muda a posição do texto dentro do elemento.", []]],
    [/^(color|stroke-delete|tstyle:color|tstyle:delete|captured|captured-delete):/, ["Usa esta cor.", ["Segure por um instante para excluí-la"], "Cor"]],
    [/^(stroke-dropper|tstyle:dropper)$/, ["Pega uma cor de qualquer lugar da tela.", ["Segure por um instante para ver as recentes"], "Conta-gotas"]],
    [/^(stroke-add|tstyle:add)$/, ["Cria uma cor nova.", [], "Nova cor"]],
    [/^tstyle:size$/, ["Muda o tamanho das letras escolhidas.", [WHEEL], "Tamanho das letras"]],
    [/^page:/, ["Abre outra página do menu.", ["O miolo volta para a anterior"]]],
  ];

  const plain = (s) => String(s || "").split(/ [•(·]/)[0].trim();
  const MENUS = "#board-context-menu, #m3d-context-menu";
  const active = () => APP.activeTab === "lousa" && BoardEditor.rightHelp;

  // O botão da Lousa sob o mouse; no menu circular, o setor inteiro vale como o ícone
  function target(e) {
    const menu = e.target.closest?.(MENUS);
    if (menu) {
      const own = e.target.closest("button");
      return own || (e.target.closest(".pdf-radial-ring") && menu.querySelector('.pdf-radial-item[data-hovered="true"]')) || null;
    }
    // Dentro dos elementos e do gerenciador de arquivos, o botão direito já tem o próprio menu
    const button = e.target.closest?.("#board-shell button");
    return button && !button.closest("#board-nodes, #board-files-win, #board-layers-win, #board-color-arc") ? button : null;
  }

  function entryOf(button) {
    const menu = button.closest(MENUS), hub = button.classList.contains("pdf-radial-hub-btn");
    const label = button.getAttribute("aria-label") || button.dataset.helpTitle || button.title || button.querySelector("b")?.textContent || button.textContent.trim();
    let found;
    if (menu) {
      const id = hub ? button.dataset.hubAction || (button.dataset.itemId === "next" ? "page:" : "hub") : button.dataset.itemId || "";
      // No desenho técnico, os menus do 3D trazem as mesmas ferramentas sem o prefixo
      found = HELP[id] || (menu.id === "m3d-context-menu" && HELP[`cad:${id}`]) || FAMILIES.find(([rule]) => rule.test(id))?.[1];
      if (!found && menu.id === "m3d-context-menu") found = ["Vale para o traço em que você clicou.", ["Restrições mantêm a condição quando o desenho muda", K("Ctrl+Z") + " desfaz"]];
    } else {
      const call = /BoardEditor\.(\w+)\(/.exec(button.getAttribute("onclick") || "")?.[1];
      found = HELP[button.id] || HELP[call];
      const note = button.querySelector("b + span")?.textContent; // opções das configurações já trazem a explicação
      if (!found && note) return [button.querySelector("b").textContent, note, []];
    }
    const [text, tips, title] = found || ["Clique para usar.", []];
    return [title || plain(label) || "Botão", text, tips];
  }

  document.addEventListener("contextmenu", (e) => {
    if (!active()) return;
    const button = target(e);
    // Formas e subfluxos guardados: ali o botão direito já exclui
    if (!button || /^(custom-shape|subflow):(?!empty)/.test(button.dataset.itemId || "")) return;
    e.preventDefault();
    e.stopPropagation();
    window.HeaderHelp?.show(entryOf(button), e.clientX, e.clientY);
  }, true);

  // Com o tutorial ligado, o nome flutuante do navegador não aparece; desligado, ele volta
  document.addEventListener("pointerover", (e) => {
    if (APP.activeTab !== "lousa") return;
    const button = e.target.closest?.(`#board-shell button, #board-shell [title], :is(${MENUS}) button`);
    if (!button || button.closest("#board-nodes, #board-files-win, #board-layers-win")) return;
    if (BoardEditor.rightHelp && button.title) {
      button.dataset.helpTitle = button.title;
      if (!button.getAttribute("aria-label")) button.setAttribute("aria-label", button.title);
      button.removeAttribute("title");
    } else if (!BoardEditor.rightHelp && button.dataset.helpTitle) {
      button.title = button.dataset.helpTitle;
      delete button.dataset.helpTitle;
    }
  }, true);

  BoardEditor.toggleRightHelp = function () {
    this.rightHelp = !this.rightHelp;
    if (!this.rightHelp) window.HeaderHelp?.close();
    this.savePrefs();
    this.renderSettingsPopover();
  };
  BoardEditor.RIGHT_HELP = { HELP, FAMILIES, entryOf };
})();
