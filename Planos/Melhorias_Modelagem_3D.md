# Plano de melhorias da Modelagem 3D

Referência: **Autodesk Fusion 360**, com alguns itens do FreeCAD. Situação em 25/12/2026.

## Onde você está: 80%

`████████████████░░░░` **80% feito** · 20% faltando

`████████████████████` **99%** contando só o CAD principal (esboço, sólidos, montagem, desenho e inspeção)

183 funções listadas: ✅ 144 feitas · 🟡 4 parciais · ⬜ 35 por fazer.

**Como a conta é feita:** ✅ vale 1, 🟡 vale meio e ⬜ vale zero; todos os itens têm o mesmo peso. A porcentagem mede **quantidade de funções, não esforço**: simulação, CAM ou eletrônica custam muito mais que um polígono no esboço.

A lista foi montada a partir do que conheço desses programas, agrupando variações; não é o inventário oficial de todos os comandos, e vale acrescentar itens quando aparecerem.

## Resumo por área

| Área | Feito | Parcial | Falta | Progresso |
|---|---:|---:|---:|---:|
| Esboço 2D | 24 | 0 | 0 | 100% |
| Restrições e cotas do esboço | 19 | 0 | 0 | 100% |
| Criação de sólidos | 15 | 0 | 0 | 100% |
| Modificação de sólidos | 17 | 0 | 0 | 100% |
| Geometria de construção e histórico | 8 | 0 | 0 | 100% |
| Superfícies | 6 | 0 | 0 | 100% |
| Formas livres (T-Spline) | 4 | 0 | 0 | 100% |
| Malha | 7 | 0 | 0 | 100% |
| Montagens | 14 | 0 | 0 | 100% |
| Desenho técnico | 14 | 1 | 0 | 97% |
| Inspeção e análise | 8 | 0 | 0 | 100% |
| Aparência, render e animação | 0 | 1 | 6 | 7% |
| Simulação | 0 | 0 | 7 | 0% |
| Manufatura (CAM) e impressão 3D | 1 | 0 | 8 | 11% |
| Chapa metálica | 0 | 0 | 4 | 0% |
| Eletrônica (PCB) | 0 | 0 | 3 | 0% |
| Projeto generativo e automação | 0 | 0 | 3 | 0% |
| Dados, colaboração e interface | 7 | 2 | 4 | 62% |

## Ordem sugerida

Do que mais muda o uso no dia a dia para o que é mais especializado. Faça um item por vez e marque na lista.

1. **Esboço que rende:** polígono, rasgo, aparar, deslocar, espelhar, cota de ângulo e de distância, coincidente, concêntrica, ponto médio e simetria.
2. **Extrusão e furo completos:** simétrica, dois lados, até a face, inclinação, rebaixo e escareado.
3. **Varredura, loft e hélice:** destravam formas que hoje não dá para fazer.
4. **Planos e eixos de construção**, e depois a **linha do tempo paramétrica** (a mudança mais trabalhosa desta lista; quanto antes for decidida, menos retrabalho).
5. **Inspeção e desenho:** análise de seção, interferência, vista de corte, texto, DXF.
6. **Montagem:** lista de materiais, vista explodida, peças padrão, mais tipos de junta.
7. **Impressão 3D:** reparar e separar malha, balanços e paredes finas.
8. **Depois:** chapa metálica, superfícies, formas livres, scripts.
9. **Projetos à parte:** simulação, CAM, eletrônica e projeto generativo. São programas inteiros dentro do Fusion; só vale começar se você for usar.

## Lista completa

Legenda: ✅ feito · 🟡 parcial · ⬜ falta

### Esboço 2D — 100%

| | Função | Observação |
|:-:|---|---|
| ✅ | Linha |  |
| ✅ | Arco por 3 pontos |  |
| ✅ | Retângulo por 2 cantos |  |
| ✅ | Círculo por centro e raio |  |
| ✅ | Esboço sobre face de uma peça |  |
| ✅ | Selecionar, mover e apagar trechos, com seleção por janela |  |
| ✅ | Retângulo por centro e por 3 pontos |  |
| ✅ | Círculo por 2 ou 3 pontos e tangente | Variantes do botão Círculo: Shift, Ctrl e Alt (tangente a linhas retas) |
| ✅ | Arco por centro e arco tangente | Variantes do botão Arco: Shift (pelo centro) e Ctrl (tangente à ponta de uma linha ou arco) |
| ✅ | Polígono regular | Pelo centro; Shift circunscrito; Ctrl por um lado; 3 a 64 lados |
| ✅ | Elipse | Centro, ponta de um eixo e largura; vira sólido |
| ✅ | Rasgo (slot) | Pelos centros das pontas; Shift pelo meio; Ctrl pelo comprimento total |
| ✅ | Spline por pontos de ajuste e por pontos de controle | Shift: pontos de controle; fecha no primeiro ponto ou junta com linhas |
| ✅ | Curva cônica | Início, fim e vértice; rho pela roda ou pelo campo |
| ✅ | Ponto | Gruda sobre linhas e curvas do esboço |
| ✅ | Texto no esboço | Vira contornos que podem ser extrudados |
| ✅ | Filete e chanfro no esboço | Botão Filete (Shift: chanfro): clique no canto entre duas retas e afaste o mouse ou digite a medida |
| ✅ | Aparar (trim), estender e quebrar | Botão Aparar (Shift: estender; Ctrl: quebrar); retas, arcos e círculos |
| ✅ | Deslocar (offset) | Cópia paralela com o mouse ou distância digitada; sem elipses e splines |
| ✅ | Espelhar no esboço | Numa linha do desenho ou num eixo; as metades que se tocam viram um contorno |
| ✅ | Padrão retangular e circular no esboço | Colunas e linhas, ou quantidade e ângulo em volta de um centro; cópias sem vínculo com o original |
| ✅ | Projetar arestas e interseção de corpos no esboço | P projeta vértices, arestas e faces; I traz o corte das peças pelo plano do esboço (sem vínculo com a peça) |
| ✅ | Geometria de construção e linha de centro | Variantes do botão Linha: Shift (construção) e Ctrl (centro); não vira sólido; a linha de centro reta, em pé ou deitada, vira o eixo da revolução |
| ✅ | Importar SVG e DXF | Botão flutuante no esboço; centra o desenho na origem; textos e imagens ficam de fora; DXF só ASCII |

### Restrições e cotas do esboço — 100%

| | Função | Observação |
|:-:|---|---|
| ✅ | Horizontal e vertical |  |
| ✅ | Paralela |  |
| ✅ | Perpendicular |  |
| ✅ | Tangente |  |
| ✅ | Igual |  |
| ✅ | Cota de comprimento |  |
| ✅ | Cota de raio |  |
| ✅ | Símbolos das restrições na tela |  |
| ✅ | Coincidente | Ponto com ponto, reta, arco ou círculo: Shift + clique no segundo e botão direito |
| ✅ | Concêntrica | Entre círculos e arcos: Shift + clique no segundo e botão direito |
| ✅ | Ponto médio | Ponto e reta: Shift + clique no segundo e botão direito |
| ✅ | Simetria | Dois pontos, retas ou círculos e um eixo: três com Shift + clique e botão direito |
| ✅ | Colinear | Entre duas retas: Shift + clique no segundo e botão direito |
| ✅ | Fixar ponto ou entidade | Botão direito: Fixar no lugar (ponto, reta, arco, círculo, elipse ou spline) |
| ✅ | Suavidade (curvatura G2) | Spline com reta, arco ou spline que dividem uma ponta: Shift + clique no segundo e botão direito |
| ✅ | Cota de ângulo | Numa reta: Shift (eixos), Ctrl (retas ligadas) ou Alt (outra reta) sobre Cotar; só mede, digitar gira a reta uma vez |
| ✅ | Cota de distância entre dois elementos | Cotar distância até… ou a Régua; só mede, digitar move o segundo uma vez |
| ✅ | Parâmetros nomeados e fórmulas | Botão flutuante fx no esboço ou nome=valor na caixa da cota; valem para o modelo todo e as peças são refeitas quando mudam |
| ✅ | Indicação de esboço totalmente definido | O que não se mexe fica verde e o topo mostra os graus de liberdade; a posição é presa com Fixar no lugar |

### Criação de sólidos — 100%

| | Função | Observação |
|:-:|---|---|
| ✅ | Caixa, cilindro, esfera, cone e toro |  |
| ✅ | Extrusão | Um lado, simétrica (Shift sobre Extrudar), dois lados (Ctrl), inclinação e até o plano de uma face, sem vínculo com a peça (simétrica e dois lados ainda não testados no navegador) |
| ✅ | Revolução | Eixos do espaço de trabalho, linha reta do desenho (inclusive inclinada) ou aresta reta de peça no plano dele |
| ✅ | Furo | Peça furo, furo liso e com rosca; boca reta, com rebaixo ou escareada; diâmetro para rosquear ou passante |
| ✅ | Rosca | Em furo e externa na ponta de um pino (Ctrl sobre Furo com rosca); tabela métrica, métrica fina, UNC e UNF |
| ✅ | Vários furos de uma vez | Ctrl marca os pontos, em uma ou mais peças; peças diferentes calculam em paralelo (ainda não testado no navegador) |
| ✅ | Varredura (sweep) | Esboço salvo → Outros sólidos; perfil num desenho e caminho em outro (aberto ou fechado); orientação perpendicular ou paralela |
| ✅ | Loft | Entre dois ou mais desenhos, na ordem dos cliques; suave ou regrado; sem curvas-guia |
| ✅ | Nervura (rib) | De uma linha aberta até a peça, no plano do desenho; espessura para os dois lados |
| ✅ | Alma (web) | Uma ou várias linhas viram paredes que descem do plano até a peça |
| ✅ | Relevo (emboss) | Saliência ou baixo-relevo, em face plana ou acompanhando a curva; o desenho é projetado, sem enrolar pelo comprimento do arco |
| ✅ | Mola e hélice (coil) | Forma do menu principal: raio, passo, voltas, seção redonda, quadrada ou triangular, inclinação e sentido; sem espiral plana |
| ✅ | Tubo (pipe) | Sobre as linhas de um desenho; diâmetro, parede (tubo oco) e seção |
| ✅ | Engrossar superfície | Botão direito numa face: engrossa faces de uma peça como corpo novo ou aplicado nela |
| ✅ | Preenchimento de contorno (boundary fill) | Várias peças selecionadas: escolhe os volumes fechados por elas e pelos planos XY, XZ e YZ |

### Modificação de sólidos — 100%

| | Função | Observação |
|:-:|---|---|
| ✅ | Unir, subtrair e interseção |  |
| ✅ | Filete em arestas e vértices escolhidos |  |
| ✅ | Chanfro |  |
| ✅ | Casca (shell) |  |
| ✅ | Mover e girar |  |
| ✅ | Espelhar peça |  |
| ✅ | Padrão linear e circular de peças |  |
| ✅ | Alinhar peças e encostar em face |  |
| ✅ | Escala | Por igual ou diferente em cada eixo: gizmo ou Propriedades. Em formas com face curva recortada, o resultado sai facetado, com o mesmo volume |
| ✅ | Editar medidas depois de criar | Os campos aceitam contas com parâmetros e medidas de outras peças, como [Caixa 1].x / 2; o que depende se refaz junto, também nas cotas de esboço e nos parâmetros |
| ✅ | Filete de raio variável e filete completo | Variável: campo "até" no filete (raio diferente em cada ponta). Completo: Shift sobre Filete numa face entre duas laterais paralelas |
| ✅ | Empurrar e puxar face (press pull) | Botão direito na face → Editar face; reto, com seta; em face redonda muda o raio |
| ✅ | Inclinação (draft) | Laterais inclinadas em volta de um plano fixo: a base ou uma face escolhida |
| ✅ | Deslocar, substituir e apagar face | As vizinhas planas, cilíndricas e esféricas se prolongam; substituir só por um plano (de uma face) |
| ✅ | Dividir corpo e dividir face | Corte por plano XY, XZ ou YZ (com deslocamento), face plana ou linhas de um desenho salvo |
| ✅ | Padrão ao longo de caminho | Propriedades → Repetir → No caminho; cópias sem vínculo, com ou sem acompanhar a curva |
| ✅ | Padrão de furos ou recursos (não só de peças) | Repete em linha, grade ou círculo o que o último passo fez na peça (furo, ressalto, relevo…) |

### Geometria de construção e histórico — 100%

| | Função | Observação |
|:-:|---|---|
| ✅ | Árvore de peças com pastas e visibilidade | Pastas e subpastas, origem (grade, eixos e planos), olho por peça, corpo e pasta, isolar e mostrar tudo |
| ✅ | Linha do tempo paramétrica | Botão direito num passo → Editar: os passos seguintes são refeitos sobre o resultado, e sólidos feitos de um esboço o acompanham |
| ✅ | Planos de construção (deslocado, em ângulo, por 3 pontos) | Menu do espaço vazio ou de uma face/aresta → Construção; não acompanham a peça de que partiram |
| ✅ | Eixos de construção | Ao longo de aresta, pelo eixo de face redonda, pela normal, por 2 vértices ou X, Y, Z |
| ✅ | Pontos de construção | Em vértice, meio de aresta, centro de círculo ou face, ou por coordenadas |
| ✅ | Reordenar, suprimir e reverter passos | Arrastar na barra ou pelo menu do passo; não deixa mover um passo para antes daquele de que depende |
| ✅ | Vários corpos por componente | Criar componente: os corpos andam juntos sem se unir, cada um com o próprio olho |
| ✅ | Configurações (variações da mesma peça) | Ferramentas → Configurações: tabela com medidas, parâmetros, visibilidade e passos suprimidos |

### Superfícies — 100%

| | Função | Observação |
|:-:|---|---|
| ✅ | Extrusão, revolução, varredura e loft de superfície | Esboço salvo → Outros sólidos → Superfícies; aceita desenho aberto |
| ✅ | Remendo (patch) | Dentro de um desenho fechado ou sobre bordas que fecham um contorno |
| ✅ | Superfície regrada | Sai de uma borda com distância e ângulo; bordas retas ou circulares |
| ✅ | Deslocar superfície | Cópia paralela de faces de uma peça ou superfície |
| ✅ | Aparar, estender e costurar (stitch) | Aparar por plano ou desenho; estender bordas retas ou circulares; costura que fecha um volume vira sólido |
| ✅ | Análise de continuidade | Arestas coloridas (G0, G1, G2 e borda aberta) e listras de zebra |

### Formas livres (T-Spline) — 100%

| | Função | Observação |
|:-:|---|---|
| ✅ | Primitivas de forma livre | Botão direito no vazio → Forma livre: caixa, plano, cilindro, esfera e toro, com medidas e número de faces (ainda não testado no navegador) |
| ✅ | Puxar vértices, arestas e faces | Editar forma: escolha pontos, arestas e faces na gaiola e arraste as setas (mover, girar, escalar); Extrudar cria paredes novas; sem simetria (ainda não testado no navegador) |
| ✅ | Subdividir, vincar e suavizar | Subdividir faces, inserir laço, vincar arestas e suavizar pontos; a superfície é de subdivisão (Catmull-Clark), sem as junções em T do T-Spline (ainda não testado no navegador) |
| ✅ | Converter forma livre em sólido | Cada face da gaiola vira uma face B-spline; gaiola fechada dá sólido e aberta dá superfície; nos cantos onde não se encontram quatro faces a curva é aproximada (ainda não testado no navegador) |

### Malha — 100%

| | Função | Observação |
|:-:|---|---|
| ✅ | Importar STL |  |
| ✅ | Malha usada em operações booleanas | Malhas grandes são cortadas triângulo a triângulo; as pequenas viram sólido facetado |
| ✅ | Reparar malha |  |
| ✅ | Reduzir e refazer triângulos (remesh) |  |
| ✅ | Cortar e separar malha em partes |  |
| ✅ | Converter malha em sólido com faces reconhecidas |  |
| ✅ | Importar OBJ e 3MF como peça |  |

### Montagens — 100%

| | Função | Observação |
|:-:|---|---|
| ✅ | Juntas fixa, revolução, deslizante e cilíndrica |  |
| ✅ | Limites de movimento |  |
| ✅ | Animação das juntas |  |
| ✅ | Componentes | Cópia ou inserção vinculada a outro modelo |
| ✅ | Juntas pino-ranhura, planar e esférica |  |
| ✅ | Junta como construída (as-built) |  |
| ✅ | Grupo rígido |  |
| ✅ | Vínculo entre movimentos (engrenagens, fuso) |  |
| ✅ | Detecção de interferência |  |
| ✅ | Conjuntos de contato (colisão) |  |
| ✅ | Componentes vinculados a outro arquivo |  |
| ✅ | Lista de materiais (BOM) | Com CSV |
| ✅ | Vista explodida |  |
| ✅ | Biblioteca de peças padrão (parafusos, porcas, rolamentos) |  |

### Desenho técnico — 97%

| | Função | Observação |
|:-:|---|---|
| ✅ | Vistas ortogonais e perspectiva |  |
| ✅ | Linhas ocultas |  |
| ✅ | Diâmetros, raios e linhas de centro automáticos |  |
| ✅ | Cota linear manual |  |
| ✅ | Impressão/PDF e SVG |  |
| ✅ | Legenda (carimbo) | Campos editáveis |
| ✅ | Escala e folha | A4 a A0, deitada ou em pé, escala automática ou escolhida |
| ✅ | Vista de corte |  |
| ✅ | Vista de detalhe e vista auxiliar |  |
| ✅ | Cota de ângulo, em cadeia e por linha de base |  |
| ✅ | Tolerâncias, GD&T e acabamento superficial |  |
| ✅ | Anotações de texto e chamadas |  |
| ✅ | Balões e lista de materiais |  |
| 🟡 | Exportar DXF/DWG | DXF pronto; DWG não (formato fechado, mas os programas de DWG abrem DXF) |
| ✅ | Cotas que acompanham o modelo |  |

### Inspeção e análise — 100%

| | Função | Observação |
|:-:|---|---|
| ✅ | Medir comprimento, área e ângulo |  |
| ✅ | Régua na grade |  |
| ✅ | Massa, volume, área e centro de massa |  |
| ✅ | Distância entre duas peças |  |
| ✅ | Análise de seção (corte na visualização) | Com área e momentos da seção |
| ✅ | Momentos de inércia |  |
| ✅ | Análise de inclinação, zebra e curvatura |  |
| ✅ | Espessura mínima e acessibilidade |  |

### Aparência, render e animação — 7%

| | Função | Observação |
|:-:|---|---|
| 🟡 | Materiais e aparências | Cor por material; sem texturas |
| ⬜ | Biblioteca de aparências e texturas |  |
| ⬜ | Decalques |  |
| ⬜ | Render fotorrealista com luzes e ambiente |  |
| ⬜ | Câmeras e vistas salvas |  |
| ⬜ | Exportar animação em vídeo ou GIF |  |
| ⬜ | Vista em corte, aramado e outros estilos visuais |  |

### Simulação — 0%

| | Função | Observação |
|:-:|---|---|
| ⬜ | Tensão estática |  |
| ⬜ | Frequências naturais (modal) |  |
| ⬜ | Térmica e tensão térmica |  |
| ⬜ | Flambagem |  |
| ⬜ | Impacto e simulação de eventos |  |
| ⬜ | Otimização de forma |  |
| ⬜ | Simulação de movimento com forças |  |

### Manufatura (CAM) e impressão 3D — 11%

| | Função | Observação |
|:-:|---|---|
| ✅ | Exportar STL, 3MF, OBJ e STEP |  |
| ⬜ | Orientar, apoiar e gerar suportes para impressão |  |
| ⬜ | Fatiamento (G-code de impressora 3D) |  |
| ⬜ | Análise de imprimibilidade (balanços, paredes finas) |  |
| ⬜ | Fresamento 2,5D |  |
| ⬜ | Fresamento 3D, 4 e 5 eixos |  |
| ⬜ | Torneamento |  |
| ⬜ | Corte a laser, plasma e jato d'água |  |
| ⬜ | Simulação de usinagem e pós-processadores |  |

### Chapa metálica — 0%

| | Função | Observação |
|:-:|---|---|
| ⬜ | Flange e dobra |  |
| ⬜ | Regras de chapa (espessura, raio, fator K) |  |
| ⬜ | Planificação |  |
| ⬜ | Exportar o plano de corte em DXF |  |

### Eletrônica (PCB) — 0%

| | Função | Observação |
|:-:|---|---|
| ⬜ | Esquema elétrico |  |
| ⬜ | Layout de placa |  |
| ⬜ | Placa em 3D integrada à peça mecânica |  |

### Projeto generativo e automação — 0%

| | Função | Observação |
|:-:|---|---|
| ⬜ | Projeto generativo |  |
| ⬜ | Scripts e complementos (API) |  |
| ⬜ | Planilha de parâmetros (como a Spreadsheet do FreeCAD) |  |

### Dados, colaboração e interface — 62%

| | Função | Observação |
|:-:|---|---|
| ✅ | Gerenciador de modelos com pastas |  |
| ✅ | Imagens de referência |  |
| ✅ | Importar STEP |  |
| ✅ | Desfazer e refazer, copiar e colar |  |
| ✅ | Menu circular personalizável |  |
| ✅ | Cubo de vistas e janelas móveis |  |
| 🟡 | Colaboração em tempo real | Só na rede local |
| 🟡 | Atalhos de teclado | Poucos, sem personalização |
| ⬜ | Importar IGES, DXF, DWG, SAT e Parasolid |  |
| ✅ | Versões e histórico do arquivo | Versões numeradas com descrição, miniatura, marco, restaurar e abrir cópia; Ctrl+S salva uma |
| ⬜ | Comentários e marcações no modelo |  |
| ⬜ | Unidades configuráveis (mm, cm, polegadas) |  |
| ⬜ | Busca de comandos |  |

## Como atualizar a porcentagem

Ao terminar um item, troque ⬜ por ✅ (ou 🟡) e recalcule: `(✅ + 🟡 ÷ 2) ÷ total de itens`. Ou peça para eu atualizar.
