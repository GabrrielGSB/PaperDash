# Plano de melhorias da Modelagem 3D

Referência: **Autodesk Fusion 360**, com alguns itens do FreeCAD. Situação em 23/12/2026.

## Onde você está: 29%

`██████░░░░░░░░░░░░░░` **29% feito** · 71% faltando

`███████░░░░░░░░░░░░░` **35%** contando só o CAD principal (esboço, sólidos, montagem, desenho e inspeção)

182 funções listadas: ✅ 53 feitas · 🟡 17 parciais · ⬜ 112 por fazer.

**Como a conta é feita:** ✅ vale 1, 🟡 vale meio e ⬜ vale zero; todos os itens têm o mesmo peso. A porcentagem mede **quantidade de funções, não esforço**: simulação, CAM ou eletrônica custam muito mais que um polígono no esboço.

A lista foi montada a partir do que conheço desses programas, agrupando variações; não é o inventário oficial de todos os comandos, e vale acrescentar itens quando aparecerem.

## Resumo por área

| Área | Feito | Parcial | Falta | Progresso |
|---|---:|---:|---:|---:|
| Esboço 2D | 16 | 0 | 8 | 67% |
| Restrições e cotas do esboço | 8 | 1 | 10 | 45% |
| Criação de sólidos | 1 | 4 | 9 | 21% |
| Modificação de sólidos | 8 | 2 | 7 | 53% |
| Geometria de construção e histórico | 0 | 3 | 5 | 19% |
| Superfícies | 0 | 0 | 6 | 0% |
| Formas livres (T-Spline) | 0 | 0 | 4 | 0% |
| Malha | 1 | 1 | 5 | 21% |
| Montagens | 3 | 1 | 10 | 25% |
| Desenho técnico | 5 | 2 | 8 | 40% |
| Inspeção e análise | 3 | 0 | 5 | 38% |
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

### Esboço 2D — 29%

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
| ⬜ | Filete e chanfro no esboço |  |
| ⬜ | Aparar (trim), estender e quebrar |  |
| ⬜ | Deslocar (offset) |  |
| ⬜ | Espelhar no esboço |  |
| ⬜ | Padrão retangular e circular no esboço |  |
| ⬜ | Projetar arestas e interseção de corpos no esboço |  |
| ⬜ | Geometria de construção e linha de centro |  |
| ⬜ | Importar SVG e DXF |  |

### Restrições e cotas do esboço — 45%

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
| 🟡 | Coincidente | Pontas se juntam ao desenhar; não há restrição para aplicar |
| ⬜ | Concêntrica |  |
| ⬜ | Ponto médio |  |
| ⬜ | Simetria |  |
| ⬜ | Colinear |  |
| ⬜ | Fixar ponto ou entidade |  |
| ⬜ | Suavidade (curvatura G2) |  |
| ⬜ | Cota de ângulo |  |
| ⬜ | Cota de distância entre dois elementos |  |
| ⬜ | Parâmetros nomeados e fórmulas |  |
| ⬜ | Indicação de esboço totalmente definido |  |

### Criação de sólidos — 21%

| | Função | Observação |
|:-:|---|---|
| ✅ | Caixa, cilindro, esfera, cone e toro |  |
| 🟡 | Extrusão | Sem direção simétrica, dois lados, inclinação ou "até a face" |
| 🟡 | Revolução | Só em torno dos eixos do esboço |
| 🟡 | Furo | Peça furo e furo com rosca; sem rebaixo nem escareado |
| 🟡 | Rosca | Só em furo; sem rosca externa nem tabela de normas |
| ⬜ | Varredura (sweep) |  |
| ⬜ | Loft |  |
| ⬜ | Nervura (rib) |  |
| ⬜ | Alma (web) |  |
| ⬜ | Relevo (emboss) |  |
| ⬜ | Mola e hélice (coil) |  |
| ⬜ | Tubo (pipe) |  |
| ⬜ | Engrossar superfície |  |
| ⬜ | Preenchimento de contorno (boundary fill) |  |

### Modificação de sólidos — 53%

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
| 🟡 | Escala | Só uniforme |
| 🟡 | Editar medidas depois de criar | Primitivas, esboços e acabamentos; não há referência entre passos |
| ⬜ | Filete de raio variável e filete completo |  |
| ⬜ | Empurrar e puxar face (press pull) |  |
| ⬜ | Inclinação (draft) |  |
| ⬜ | Deslocar, substituir e apagar face |  |
| ⬜ | Dividir corpo e dividir face |  |
| ⬜ | Padrão ao longo de caminho |  |
| ⬜ | Padrão de furos ou recursos (não só de peças) |  |

### Geometria de construção e histórico — 19%

| | Função | Observação |
|:-:|---|---|
| 🟡 | Árvore de peças com pastas e visibilidade |  |
| 🟡 | Linha do tempo paramétrica | Barra de passos na cena: volta a qualquer ponto sem apagar os seguintes e insere ali; falta reabrir e editar um passo antigo |
| ⬜ | Planos de construção (deslocado, em ângulo, por 3 pontos) |  |
| ⬜ | Eixos de construção |  |
| ⬜ | Pontos de construção |  |
| 🟡 | Reordenar, suprimir e reverter passos | Dá para reverter; falta reordenar e suprimir |
| ⬜ | Vários corpos por componente |  |
| ⬜ | Configurações (variações da mesma peça) |  |

### Superfícies — 0%

| | Função | Observação |
|:-:|---|---|
| ⬜ | Extrusão, revolução, varredura e loft de superfície |  |
| ⬜ | Remendo (patch) |  |
| ⬜ | Superfície regrada |  |
| ⬜ | Deslocar superfície |  |
| ⬜ | Aparar, estender e costurar (stitch) |  |
| ⬜ | Análise de continuidade |  |

### Formas livres (T-Spline) — 0%

| | Função | Observação |
|:-:|---|---|
| ⬜ | Primitivas de forma livre |  |
| ⬜ | Puxar vértices, arestas e faces |  |
| ⬜ | Subdividir, vincar e suavizar |  |
| ⬜ | Converter forma livre em sólido |  |

### Malha — 21%

| | Função | Observação |
|:-:|---|---|
| ✅ | Importar STL |  |
| 🟡 | Malha usada em operações booleanas | Vira sólido facetado; lento em malhas grandes |
| ⬜ | Reparar malha |  |
| ⬜ | Reduzir e refazer triângulos (remesh) |  |
| ⬜ | Cortar e separar malha em partes |  |
| ⬜ | Converter malha em sólido com faces reconhecidas |  |
| ⬜ | Importar OBJ e 3MF como peça |  |

### Montagens — 25%

| | Função | Observação |
|:-:|---|---|
| ✅ | Juntas fixa, revolução, deslizante e cilíndrica |  |
| ✅ | Limites de movimento |  |
| ✅ | Animação das juntas |  |
| 🟡 | Componentes | Inserção de outro modelo como cópia, sem vínculo |
| ⬜ | Juntas pino-ranhura, planar e esférica |  |
| ⬜ | Junta como construída (as-built) |  |
| ⬜ | Grupo rígido |  |
| ⬜ | Vínculo entre movimentos (engrenagens, fuso) |  |
| ⬜ | Detecção de interferência |  |
| ⬜ | Conjuntos de contato (colisão) |  |
| ⬜ | Componentes vinculados a outro arquivo |  |
| ⬜ | Lista de materiais (BOM) |  |
| ⬜ | Vista explodida |  |
| ⬜ | Biblioteca de peças padrão (parafusos, porcas, rolamentos) |  |

### Desenho técnico — 40%

| | Função | Observação |
|:-:|---|---|
| ✅ | Vistas ortogonais e perspectiva |  |
| ✅ | Linhas ocultas |  |
| ✅ | Diâmetros, raios e linhas de centro automáticos |  |
| ✅ | Cota linear manual |  |
| ✅ | Impressão/PDF e SVG |  |
| 🟡 | Legenda (carimbo) | Fixa, sem edição de campos |
| 🟡 | Escala e folha | Só A4 deitado |
| ⬜ | Vista de corte |  |
| ⬜ | Vista de detalhe e vista auxiliar |  |
| ⬜ | Cota de ângulo, em cadeia e por linha de base |  |
| ⬜ | Tolerâncias, GD&T e acabamento superficial |  |
| ⬜ | Anotações de texto e chamadas |  |
| ⬜ | Balões e lista de materiais |  |
| ⬜ | Exportar DXF/DWG |  |
| ⬜ | Cotas que acompanham o modelo |  |

### Inspeção e análise — 38%

| | Função | Observação |
|:-:|---|---|
| ✅ | Medir comprimento, área e ângulo |  |
| ✅ | Régua na grade |  |
| ✅ | Massa, volume, área e centro de massa |  |
| ⬜ | Distância entre duas peças |  |
| ⬜ | Análise de seção (corte na visualização) |  |
| ⬜ | Momentos de inércia |  |
| ⬜ | Análise de inclinação, zebra e curvatura |  |
| ⬜ | Espessura mínima e acessibilidade |  |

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
