# Plano — Modelagem 3D no PaperDash (estilo Tinkercad / FreeCAD / Fusion 360)

Este documento é para estudar e decidir antes de programar. Ele mostra os caminhos possíveis, o que precisa ser construído, em que ordem, e quais decisões dependem de você.

> Tamanhos de bibliotecas, licenças e capacidades citados aqui vêm de conhecimento geral e **não foram verificados agora**. A Fase 0 existe para confirmar isso antes de investir.

---

## 1. O que são essas três ferramentas (e por que isso importa)

| Referência | Como se modela | O que tem por baixo | Dificuldade |
|---|---|---|---|
| **Tinkercad** | Arrasta formas prontas, move, redimensiona, soma e subtrai | Malha de triângulos + operações booleanas | Média |
| **FreeCAD** | Desenha um esboço 2D com restrições, extruda, edita o histórico | Núcleo B-rep (faces e arestas exatas) + solucionador de restrições | Muito alta |
| **Fusion 360** | Como o FreeCAD, mais montagens, desenhos técnicos, simulação, CAM | Tudo acima e muito mais | Anos de equipe |

**Conclusão prática:** não dá para começar pelo Fusion 360. Dá para chegar a um "Tinkercad muito bom" e crescer até um "FreeCAD enxuto". Simulação, CAM e desenho técnico completo ficam fora do escopo inicial.

---

## 2. Caminhos possíveis

### Caminho A — Malha (nível Tinkercad)
- **Peças:** [three.js](https://threejs.org) para desenhar a cena + [Manifold](https://github.com/elalish/manifold) (WASM) para união, subtração e interseção.
- **Prós:** leve, rápido, roda 100% offline, resultado visível cedo, ótimo para impressão 3D (STL/3MF).
- **Contras:** sem filetes e chanfros de verdade, sem exportar STEP, medidas em faces curvas são aproximadas.

### Caminho B — B-rep paramétrico (nível FreeCAD)
- **Peças:** three.js + **OpenCascade** compilado para WASM (via [replicad](https://replicad.xyz) ou opencascade.js).
- **Prós:** extrusão, revolução, filete, chanfro, casca, STEP de verdade. É o mesmo núcleo do FreeCAD.
- **Contras:** download de vários MB (talvez dezenas), API complexa, mais lento, consumo alto de memória em tablet.

### Caminho C — CAD por código (nível OpenSCAD)
- **Peças:** [JSCAD](https://github.com/jscad/OpenJSCAD.org), ou replicad com um editor de código.
- **Prós:** o PaperDash já tem editores de código; é o caminho mais barato e reaproveita muito.
- **Contras:** não é modelar com o mouse; público menor.

### Caminho D — Ponte para o FreeCAD instalado
- **Peças:** o servidor Python local controla o FreeCAD, como a ponte do LaTeX.
- **Prós:** todo o poder do FreeCAD.
- **Contras:** exige instalação, não funciona em tablet nem offline no navegador, e a interface continua sendo sua para construir. **Não recomendado como base.**

### Recomendação
**Começar pelo Caminho A, com o formato do documento já pensado como "histórico de operações"**, para que o núcleo geométrico possa ser trocado pelo B (OpenCascade) depois sem refazer a interface.

Se STEP, filetes e peças mecânicas precisas forem essenciais **desde o início**, vá direto para o B. Trocar de núcleo depois custa caro, mesmo com essa preparação: essa é a decisão mais importante do projeto.

---

## 3. Arquitetura proposta

```
Interface (painéis, menu circular, árvore de peças)
        │
Documento 3D  ── lista de operações (JSON): a "fonte da verdade"
        │
Kernel (Web Worker)  ── interface única: avaliar(documento) → malhas
        │        ├─ backend Manifold   (Fase 1)
        │        └─ backend OpenCascade (Fase 4)
        │
Visualização (three.js)  ── câmera, seleção, gizmos, snap
```

Regras que evitam retrabalho:
- A interface **nunca** chama o kernel direto, só a interface única.
- O documento guarda **operações e parâmetros**, nunca só a malha final.
- Cálculo pesado sempre em **Web Worker**, para a tela não travar.
- Unidade interna fixa: **milímetro**.

Exemplo de documento:

```json
{
  "model_id": "m_01",
  "units": "mm",
  "features": [
    { "id": "f1", "op": "box",      "params": { "x": 40, "y": 20, "z": 10 } },
    { "id": "f2", "op": "cylinder", "params": { "r": 4, "h": 20 }, "transform": { "pos": [10, 10, 0] } },
    { "id": "f3", "op": "subtract", "inputs": ["f1", "f2"] }
  ]
}
```

---

## 4. Como encaixa no PaperDash

| Item | O que fazer | Onde |
|---|---|---|
| Novo módulo "Modelagem 3D" | Adicionar em `MODULES` e nas listas de abas liberadas sem artigo | `js/app.js` |
| Carregamento sob demanda | Como o SPICE e o leitor de PDF, só carregar ao abrir a aba | `js/app.js` |
| Código novo | `js/model3d-studio.js` e pasta `js/model3d/` | novo |
| Bibliotecas | Copiar para `vendor/three/` e `vendor/manifold/` (sem etapa de build) | `vendor/` |
| Salvar modelos | Nova coleção `models3d` (subir a versão do banco de 8 para 9) | `js/app.js` |
| Offline | Registrar arquivos no `sw.js`; o WASM grande, só em cache após o primeiro uso | `sw.js` |
| Backup e sincronização | Incluir os modelos no backup, pasta local e Google Drive | `js/app.js`, `js/folder-sync.js`, `js/gdrive-sync.js` |
| Links | Modelo 3D como destino do "Criar link" do PDF, com miniatura | `js/pdf-viewer.js` |

**Reaproveitamento:** o menu circular, o padrão de desfazer/refazer e as ideias de snap do CAD 2D da Lousa (`js/board-editor/board-cad.js`: extremidade, ponto médio, centro, interseção, perpendicular). O código 2D está preso ao editor da Lousa, então conte com adaptar, não copiar.

---

## 5. Fases

Tamanho relativo: **P** pequeno, **M** médio, **G** grande, **GG** muito grande.

### Fase 0 — Prova de conceito (P)
- [x] Página de teste com three.js + Manifold carregados localmente, sem build
- [x] Subtrair um cilindro de um cubo e exportar STL
- [x] Medir tamanho, tempo de carga e desempenho no computador
- [ ] Medir no tablet
- [x] Testar OpenCascade (replicad) do mesmo jeito, para comparar
- **Saída:** decidido pelo **Caminho B (OpenCascade)**

#### Resultados (computador, navegador embutido, servidor local)

Página: `prototipos/modelagem3d/index.html`. Bibliotecas: `py prototipos/modelagem3d/baixar_bibliotecas.py` (a pasta `vendor/` fica fora do git).

| Medida | A · Manifold | B · OpenCascade |
|---|---|---|
| Download do motor (sem o three.js) | 0,7 MB | 23,7 MB |
| Carga e inicialização | ~0,1 s | ~0,3 a 0,5 s |
| Cubo menos cilindro (1ª vez / repetindo) | 31 ms / 8 a 29 ms | 211 ms / 40 a 141 ms |
| Triângulos | 400 | 520 |
| Erro de volume | 0,005 % | 0,003 % |
| Filete de 1 mm em todas as arestas | não tem | ~0,3 s |
| Exportar STEP | não tem | funciona (20 KB) |

Ressalvas: os tempos de carga são de servidor local (pela internet o download de 23 MB pesa muito mais); é uma peça só, muito simples; a memória do WASM não foi medida; o tablet não foi testado.

**Leitura:** os dois funcionam sem build. No computador, o OpenCascade é usável; o custo dele é o tamanho. Se STEP e filetes forem essenciais, o Caminho B é viável; se não, o A é cerca de 30 vezes menor e mais rápido. Teste no tablet antes de fechar.

Versões testadas: three 0.188.0 (MIT), manifold-3d 4.0.0 (Apache-2.0), replicad 1.2.2 (MIT), replicad-opencascadejs 1.2.1 (LGPL-2.1).

### Fase 1 — Visualizador e formas (M)
- [x] Aba nova, cena com grade, câmera (orbitar, mover, zoom), vistas frontal/topo/lateral
- [x] Caixa, cilindro, esfera, cone, toro
- [x] Selecionar; digitar medidas, posição e rotação
- [x] Mover, girar e escalar com gizmos
- [x] Árvore de peças; salvar e abrir; desfazer e refazer
- [x] Antecipado: exportar STL e STEP

Arquivos: `js/model3d-studio.js` (documento e interface), `js/model3d/kernel-worker.js` (OpenCascade em Web Worker), `js/model3d/viewport.js` (cena). Ainda não entram no backup nem na sincronização.

### Fase 2 — Nível Tinkercad (M)
- [x] Unir, subtrair, intersectar; marcar peça como "furo"; agrupar
- [x] Alinhar, espelhar, repetir em linha e em círculo
- [x] Snap em grade e em faces; régua
- [x] Exportar STL, 3MF e OBJ; importar STL

Arquivos: `js/model3d/tools.js` (operações) e `js/model3d/exporters.js` (OBJ e 3MF). "Unir" é o mesmo que agrupar, como no Tinkercad: o grupo funde os sólidos e corta os furos, e pode ser desagrupado. O snap em faces é o comando "Encostar numa face". Não testados: toque e os arquivos baixados abertos em outro programa.

### Fase 3 — Esboço 2D e extrusão (G)
- [x] Desenhar sobre um plano ou face
- [x] Extrudar e revolucionar
- [x] Editar um passo antigo do histórico e recalcular
- [x] Restrições (paralelo, perpendicular, tangente, cota) com um solucionador pronto, por exemplo o `planegcs` (o do FreeCAD, em WASM)

Arquivo: `js/model3d/sketch.js`. O esboço fica guardado na própria peça (extrusão ou revolução); os passos dentro de um grupo aparecem recuados na lista de peças e podem ser editados. Restrições com o PlaneGCS 1.3.0 (LGPL, `vendor/planegcs/`): horizontal, vertical, paralela, perpendicular, igual, tangente e cotas de comprimento e raio.

### Fase 4 — Nível FreeCAD (GG)
- [x] Backend OpenCascade
- [x] Filete, chanfro, casca, furo com rosca simplificada
- [x] Seleção de faces e arestas que **sobrevive** a mudanças no histórico (aproximada, ver abaixo)
- [x] Importar e exportar STEP

Arquivo: `js/model3d/refine.js`. Cada acabamento é um passo que guarda a peça original, então ela continua editável e o acabamento pode ser removido. Faces e arestas são guardadas pela posição relativa na caixa da peça e pela direção; mudanças grandes na forma podem fazer a escolha se perder (o app avisa) ou cair numa vizinha. A rosca é feita de anéis, não de hélice. Não testados: toque e STEP vindo de outro programa.

### Fase 5 — Avançado (opcional, cada item é um projeto)
- [x] Montagens e juntas (juntas fixa, revolução, deslizante e cilíndrica; ver abaixo)
- [x] Desenho técnico 2D cotado (ver abaixo)
- [x] Materiais, massa e volume (ver abaixo)
- [x] Colaboração em tempo real (rede local; ver abaixo)

Colaboração: `js/model3d/collab3d.js`, na mesma sala da Lousa (`server/paperdash_room.py`, `server/start_room.bat`), com código próprio (`?room3d=`). Sincroniza peças, juntas, materiais e cotas; arquivos STL/STEP vão junto. A peça selecionada fica travada para os outros. Sem acesso pela internet sem túnel.

Materiais: `js/model3d/materials.js`. Material por peça (`feature.material`) com padrão no modelo (`model.material`); densidades típicas ou informada; a cor da peça acompanha o material. Massa, volume, área e centro de massa aparecem nas Propriedades, calculados pelo motor. No total de várias peças, sobreposições contam duas vezes.

Desenho técnico: `js/model3d/drawing.js` (botão "Desenho 2D"). Folha A4 deitada com vistas frontal, superior e lateral esquerda (1º diedro) e perspectiva; linhas ocultas; cotas gerais, diâmetros e raios automáticos; cotas à mão; impressão/PDF e SVG. As cotas à mão ficam em `model.drawing.dims`, nas coordenadas da vista, e não acompanham mudanças nas peças. Não há cortes, vistas de detalhe, tolerâncias nem cota de ângulo.

Montagens e juntas: `js/model3d/joints.js`. Cada peça é um componente; "Inserir outro modelo" traz um modelo salvo como um grupo (cópia, sem vínculo). A junta fica em `model.joints` e define a posição da peça móvel a partir da peça de referência; os pontos são guardados em mm nos eixos de cada peça, então mudar as medidas de uma peça presa pede refazer a junta. Não há junta esférica nem planar, detecção de colisão ou animação.

---

## 6. Riscos principais

1. **Escopo.** Sem cortar, o projeto não termina. Cada fase precisa ser usável sozinha.
2. **Nomear faces e arestas** depois de editar o histórico (Fase 4). É um problema famoso e difícil, o FreeCAD lutou com ele por anos.
3. **Solucionador de restrições.** Não escreva o seu.
4. **Tamanho e memória do WASM** em tablets.
5. **Licenças.** Aparentemente three.js e replicad são MIT, Manifold é Apache-2.0, OpenCascade e planegcs são LGPL. OpenSCAD e SolveSpace são GPL e afetariam a licença do projeto. Confirme cada uma na Fase 0.
6. **Toque.** Gizmos e seleção precisam ser pensados para dedo desde o começo, se o tablet importa.

---

## 7. Decisões para você

- [ ] **Para que você quer usar?** Impressão 3D, peças mecânicas, figuras para artigos ou ensino?
- [ ] **STEP e filetes são indispensáveis no começo?** Se sim, Caminho B.
- [ ] **Precisa funcionar bem em tablet?**
- [ ] **Precisa funcionar totalmente offline?** (O plano assume que sim.)
- [ ] **Até qual fase** é a primeira versão que você considera pronta? (Sugestão: Fase 2.)

---

## 8. Próximo passo sugerido

Fazer a **Fase 0** em uma página de teste isolada, sem mexer no app. Com os números em mãos, a escolha entre os Caminhos A e B fica objetiva.
