# Separar o `styles.css` por módulo

> **Executado em 27/12/2026.** O `styles.css` virou 28 arquivos em `css/`; a ordem de carregamento é a dos `<link>` no `index.html`. O que ficou diferente do plano abaixo:
>
> - `acabamento/relevo.css` virou `componentes/relevo.css`, e `acabamento/vidro.css` virou `componentes/vidro.css`: precisam vir antes dos módulos.
> - `componentes/configuracoes.css` virou `acabamento/configuracoes.css`: `button.opt-toggle` tem de vencer o `.m3d-menu button`.
> - A Lousa carrega depois dos outros módulos (vence o esboço 3D e os efeitos de texto do C++ e do Markdown).
> - `componentes/seletor-de-cor.css` tem só o popover; os botões de capa ficaram no `quadro.css`.
> - **Cuidado ao mudar a ordem dos `<link>`** ou ao escrever regra que mira só a tag (`.x button`): ela tem a mesma força de `button.y` e quem carrega depois vence.

## Situação atual

- `styles.css` tem 11.702 linhas (549 KB), cerca de 4.100 blocos de topo, carregado por um único `<link>` no `index.html`.
- Um módulo aparece em vários pontos. O Quadro, por exemplo, está em 1894–3705 e de novo em 10183–10668; a Lousa está espalhada em mais de dez trechos.
- **A ordem importa.** Há 244 seletores declarados mais de uma vez, 62 deles a mais de 500 linhas de distância (ex.: `.kanban-card` em 2499 e 10404). Recortar sem cuidado muda o visual sem gerar erro nenhum.
- Favorece a separação: nenhum dos 83 `@media`/`@supports` mistura módulos, não há `@keyframes` duplicado e o único `url()` é um `data:`, então mudar de pasta não quebra caminhos.

## Objetivo

Saber em qual arquivo mexer sem procurar no arquivo inteiro, **sem mudar nada no visual**. Fora do escopo: renomear classes, remover regras, reduzir `!important`, adotar pré-processador ou build.

## Estrutura proposta

Quatro camadas, carregadas nesta ordem:

1. `base/`: o que vale para a página toda.
2. `componentes/`: peças usadas por mais de um módulo.
3. `modulos/`: o que é de um módulo só.
4. `acabamento/`: regras que repintam vários módulos de uma vez e precisam vir depois deles.

As linhas abaixo são as do `styles.css` de hoje (aproximadas nas fronteiras). Se ele mudar antes da execução, localizar pelos comentários de seção.

| Arquivo em `css/` | O que entra | Linhas atuais |
|---|---|---|
| `base/base.css` | barra de rolagem, glossário, fallback do LaTeX, toast | 1–122 |
| `base/shell.css` | menu lateral, cabeçalho, colapso de seções, transição de abas, ícones 3D, folha "Mais", menu do botão direito das abas, botões soltos do topo | 124–316, 1663–1853, 4016–4067, 6753–6776, 7628–7633, 7662–7687 |
| `componentes/efeitos-texto.css` | animação de digitação | 475–708, 4274–4322 |
| `componentes/pd-select.css` | dropdown `.pd-select` | 3706–3896, 7273, 8712–8714 |
| `componentes/seletor-de-cor.css` | `.kb-color-*` (Quadro, Lousa e SPICE) | 3151–3468 |
| `componentes/menu-circular.css` | roda (`.pdf-radial-*`, `.radial-*`), editor da roda, holofote, atalhos | 1017–1250, 4572–5133, 8715–8750, 8891–8901, 9284–9298 |
| `componentes/arquivos.css` | gerenciadores de arquivos, pasta do computador, Biblioteca, backup em pasta, Google Drive | 3966–4013, 5672–6184, 7526–7597, 8207–8226 |
| `componentes/configuracoes.css` | seções recolhíveis, `.pd-tog`, `.opt-toggle`, troca de tema | 7598–7627, 8489–8515 |
| `componentes/tela-cheia.css` | tela cheia de Lousa, PDF e Quadro | 3898–3964 |
| `modulos/visao-geral.css` | cartões da Visão Geral e círculo da Trilha | 9630–9765 |
| `modulos/pdf.css` | leitor, marcações, passagem de página | 318–473, 709–1015, 1251–1302, 8171–8173 |
| `modulos/lousa/lousa.css` | quadro infinito, seleção, giro, edição, arco de cores, botões, desenho técnico, regiões, colaboração, 3D na Lousa | 1244–1249, 1304–1312, 1371–1661, 1854–1892, 4069–4132, 7737–7753, 8174–8193, 8517–8583, 8689–8699, 9231–9268, 9860–9878, 9931–9961, 10702–10716, 10750–10799 |
| `modulos/lousa/fundos.css` | papéis, desenhos, quadro negro, janela de fundos | 1313–1369, 9880–9908 |
| `modulos/lousa/blocos-cpp.css` | painéis de C++ da Lousa | 4382–4570 |
| `modulos/lousa/animacoes.css` | inspetor, linha do tempo, trajetórias, exportação | 11134–11702 |
| `modulos/quadro.css` | Kanban, incluindo o visual 3D, o modo plano e a janela do cartão | 1894–3150, 3469–3705, 10183–10668 |
| `modulos/cpp-studio.css` | editor e depurador | 4134–4272, 4324–4380 |
| `modulos/markdown.css` | Markdown Studio e tipografia do preview | 5135–5670, 6186–6708 |
| `modulos/spice/spice.css` | netlist, formas de onda, exemplos, modelos, esquemático, controle de simulação | 6710–6752, 6778–7466, 10801–10955, 11098–11133 |
| `modulos/spice/arduino.css` | código, registradores, memória, OLED, servo, LCD | 10956–11097 |
| `modulos/latex.css` | LaTeX Studio | 7467–7525, 7755–8169 |
| `modulos/model3d.css` | Modelagem 3D inteira | 8195–8206, 8229–8488, 8586–8687, 8700–8711, 8903–8913, 9269–9283, 9299–9606 |
| `modulos/graficos.css` | Gráficos | 8936–9229 |
| `modulos/armazenamento.css` | Armazenamento e módulos | 8751–8889 |
| `modulos/musica.css` | player | 7629–7660, 7689–7736, 10149–10182, 10669–10700 |
| `modulos/desempenho.css` | janela de desempenho | 9962–10050 |
| `acabamento/relevo.css` | botão de tema, ajuda do cabeçalho, botões e menus afundados/3D, ajuda das janelas | 8915–8934, 9608–9628, 9767–9858, 9910–9929 |
| `acabamento/vidro.css` | vidro comum às janelas de arquivos e às Configurações gerais | 10051–10148, 10718–10748 |

`model3d.css` fica com uns 700 linhas e os demais abaixo de 2.000. Não vale subdividir mais agora.

### Regras para decidir onde algo vai

- Usado por **um** módulo → arquivo do módulo.
- Usado por **dois ou mais** → `componentes/`, mesmo que o nome da classe sugira outro dono (`.pdf-radial-*`, `.kb-color-*`, `.md-studio-ex-*`).
- Ajuste de um componente **dentro** de um módulo (ex.: `body:has(#spice-studio-shell) #pd-select-popover`) → arquivo do módulo.
- Ajuste tardio de um módulo só (ex.: Quadro 3D) → **fim** do arquivo daquele módulo, e não `acabamento/`.

## Carregamento

Vários `<link>` no `index.html`, no lugar do atual, na ordem das camadas. Não usar `@import` (baixa em série) nem injetar CSS pelo JS quando o módulo abre (pisca e muda a ordem).

Todos os arquivos ficam no **núcleo** do manifesto, mesmo os de módulos baixáveis: o peso é pequeno e a ordem fica fixa. Levar o CSS para dentro de cada módulo pode ser um passo posterior.

### Arquivos a ajustar junto

| Arquivo | Mudança |
|---|---|
| `index.html` | trocar o `<link>` de `styles.css` pelos novos |
| `tests/storage/build_manifest.py` | no `core`, trocar `./styles.css` por `files("css/**/*.css")`; rodar o script |
| `sw.js` | subir `CACHE_NAME` |
| `server/paperdash_room.py` | acrescentar `"/css/"` em `PUBLIC_DIRS` e tirar `/styles.css` de `PUBLIC_FILES`. **Sem isso, quem entra numa sala vê a página sem estilo** |
| `js/board-editor.js:203`, `js/model3d/files-window.js:2` | atualizar os comentários que citam `styles.css` |

## Execução

### Etapa 0: preparar
Fazer commit do que está pendente. O `styles.css` tem hoje cerca de 1.700 linhas novas ainda não commitadas, e a separação precisa ser um commit isolado, fácil de reverter.

### Etapa 1: separar com um script
Escrever `tests/css/separar.py`, que lê o `styles.css`, divide em blocos de topo (com o comentário que antecede cada um) e distribui pelo mapa acima, **mantendo a ordem original dentro de cada arquivo**. Não recortar à mão.

### Etapa 2: conferir antes de trocar o `<link>`
O script concatena os arquivos novos na ordem de carregamento e verifica:

1. **Nada perdido nem duplicado:** os mesmos blocos, na mesma quantidade.
2. **Inversões perigosas:** para cada par de regras que trocou de ordem relativa, avisar se têm propriedade em comum, a mesma especificidade e podem atingir o mesmo elemento (classe ou id em comum). Cada aviso se resolve movendo o bloco para uma camada posterior.

A checagem 2 não enxerga duas classes diferentes aplicadas ao mesmo elemento pelo JS. Por isso a Etapa 4.

### Etapa 3: ligar
Aplicar os ajustes da tabela acima, apagar o `styles.css` e rodar os testes existentes.

### Etapa 4: conferência visual
Comparar antes e depois, no tema claro e no escuro, em largura de desktop e de celular: Visão Geral, Lousa (menu circular, fundos, linha do tempo), Quadro (cartão aberto, modo plano), PDF, Markdown, LaTeX, C++, SPICE (incluindo Arduino), Modelagem 3D, Gráficos, Armazenamento, Configurações e uma sala de colaboração.

## Depois da separação

- CSS novo vai para o arquivo do módulo, não para o fim de um arquivo geral. Arquivo novo entra no `index.html` e no manifesto (rodar `build_manifest.py`).
- Melhorias possíveis, uma de cada vez: juntar os seletores repetidos dentro de cada arquivo (`quadro.css` é o maior ganho), remover classes sem uso (conferir uma a uma, pois várias são montadas em tempo de execução, como `kb-bg-${cor}`) e renomear os `.pdf-radial-*`, que hoje são de todos.
