# Animações completas no 3D Studio

> **Situação:** plano escrito em 27/12/2026. Etapas 1 a 7 feitas no mesmo dia e conferidas no app; falta abrir o `.glb` em outro programa.
> **Direção:** uma linha do tempo única, com quadros-chave, que comanda tudo o que hoje se anima em separado.
> **Próximo passo:** usar no dia a dia. A Etapa 8, personagens, só se houver uso.

---

## 1. Objetivo

Fazer no 3D Studio uma animação do começo ao fim: mover peças, juntas, medidas, câmera e aparência na mesma linha do tempo, ver o resultado tocando e exportar em vídeo ou em modelo animado.

O que a pessoa precisa conseguir:

1. Levar a linha do tempo a 2 s, mover uma peça e ter a posição gravada ali.
2. Arrastar, copiar e apagar quadros-chave, e escolher se o movimento é suave, constante ou em degrau.
3. Animar uma junta, um parâmetro e a câmera ao mesmo tempo, em sincronia.
4. Guardar várias animações no mesmo modelo, como "abrir a porta" e "montagem".
5. Exportar em MP4, WebM, GIF ou `.glb` animado.

**O modelo nunca muda por causa da animação.** Ela só altera o que aparece na tela, como já é hoje. Essa regra vale para todas as etapas.

---

## 2. Como está hoje

Lido no código, sem testar na tela.

| Recurso | Onde | O que falta |
|---|---|---|
| Animar juntas | `joints.js`, `joints-solve.js` (`animate`) | O movimento é um vaivém automático. Não dá para dizer "45° em 2 s". |
| Parâmetros no tempo | `motion.js` | Só fórmulas. Calcula todos os instantes antes de tocar, no máximo 300. |
| Movimento com forças | `simulate.js`, `dynamics.js` | Toca só na janela dele; não se combina com o resto. |
| Vista explodida | `assembly.js` | Um só controle, de 0 a 100%. |
| Câmera | `appearance.js` (vistas salvas) | Passeio com tempos iguais entre as vistas, só na gravação. |
| Gravação | `record.js`, `appearance.js` | Uma fonte por vez. A animação por parâmetros não está entre elas. |

Três pontos que o plano precisa resolver:

- **Cada recurso tem o próprio relógio.** Por isso não se combinam. É a causa principal, e o que a Etapa 1 ataca.
- **O vídeo é gravado em tempo real.** Uma cena pesada perde quadros.
- **`model.motion` não está na lista de dados sincronizados** (`META`, em `collab3d.js`). Pelo código, a animação por parâmetros não chega a quem colabora.

Já ajuda bastante:

- `view.place()` põe uma peça em qualquer posição sem tocar no modelo.
- `solve()` acha a posição das peças a partir dos valores das juntas.
- `atInstant()` calcula os parâmetros em um instante.
- `motionSources()` já descreve cada fonte com `start`, `at(t)` e `end`, a mesma forma de que o motor novo precisa.

---

## 3. A decisão central

**Um motor só, com faixas.** Uma animação é uma lista de faixas. Cada faixa controla uma coisa e responde a uma pergunta: *quanto vale no instante t?*

```mermaid
flowchart LR
  T["Linha do tempo<br/>instante t"] --> M["Motor<br/>valor de cada faixa"]
  M --> P["1. Parâmetros"]
  P --> F["2. Peças livres"]
  F --> J["3. Juntas"]
  J --> E["4. Vista explodida"]
  E --> A["5. Aparência"]
  A --> C["6. Câmera"]
  C --> V["Tela, gravação<br/>ou exportação"]
```

A ordem é fixa, para o resultado ser sempre o mesmo. Tocar, arrastar o cursor e gravar usam a mesma função, `poseAt(t)`. O que se vê é o que se grava.

**Por que não usar o `AnimationMixer` do three.js:** ele anima objetos já prontos, mas não resolve juntas, contatos nem medidas do esboço. Ele também acrescentaria um segundo formato de dados. O motor próprio é pequeno; o difícil, que é resolver juntas e formas, já existe.

### Dados

Guardados no modelo, em `model.animations`. Tempo em segundos, distâncias em mm, ângulos em graus.

```js
model.animations = [{
  id: "an1", name: "Abrir a porta", seconds: 6, fps: 30, loop: false,
  tracks: [
    { id: "t1", target: { kind: "part",   id: "f3", key: "position" },
      keys: [{ t: 0, v: [0, 0, 0], ease: "smooth" }, { t: 2, v: [0, 0, 40] }] },
    { id: "t2", target: { kind: "joint",  id: "j1", key: "angle" }, keys: [/* ... */] },
    { id: "t3", target: { kind: "param",  name: "largura" }, expr: "20 + 5*t" },
    { id: "t4", target: { kind: "camera" }, keys: [/* vistas */] }
  ],
  marks: [{ t: 2, name: "Porta aberta" }]
}]
```

- **Quadro-chave (`keys`) ou fórmula (`expr`):** uma faixa usa um ou outro. Assim as fórmulas de hoje continuam valendo.
- **`ease`:** como o valor vai deste quadro até o próximo: `linear`, `smooth`, `in`, `out`, `hold` ou uma curva própria `[x1, y1, x2, y2]`.
- **Rotação:** guardada em graus, interpolada pelo caminho mais curto (quatérnio). Para dar várias voltas, a pessoa usa a junta de revolução ou o modo "voltas".
- **Peça ou junta apagada:** a faixa fica, marcada como "sem alvo", e não quebra as outras.

### Regras que evitam conflito

| Situação | Regra |
|---|---|
| Peça presa por junta com faixa própria de posição | A junta manda. A interface não deixa criar a faixa e oferece animar a junta. |
| Junta comandada por vínculo, como engrenagem | Não recebe faixa; segue a junta que comanda. |
| Valor fora do limite da junta | Para no limite, com aviso na faixa. |
| Peça criada depois da animação | Fica onde está no modelo. |
| Editar o modelo com o cursor fora do zero | Volta ao modelo original antes de editar, para a pose nunca virar medida. |

A última regra é a mais importante: **separar "editar a peça" de "editar a animação"**. Enquanto o modo Animação está ligado, mover uma peça cria um quadro-chave. Fora dele, muda o modelo.

---

## 4. A tela

Uma faixa embaixo da cena, que toma o lugar da linha do tempo do histórico enquanto o modo **Animação** está ligado.

```
┌ Abrir a porta ▾ ┬ ⏮ ▶ ⏭ ┬ 2,00 s / 6,00 s ┬ ● Gravar poses ┬ ↻ ┬ Exportar ┐
│                 │ 0     1     2     3     4     5     6                   │
│ ▾ Porta         │ ◆───────────◆                 ◆                         │
│   Ângulo        │ ◆───────────◆                 ◆                         │
│ ▸ Câmera        │ ◆                 ◆                                     │
│   largura   ƒ   │ ═══════════ 20 + 5*t ══════════                         │
└─────────────────┴───────────┴─────────────────────────────────────────────┘
                              ▲ cursor
```

- **● Gravar poses:** ligado, cada movimento vira um quadro-chave no cursor. Desligado, a pessoa cria com **+ Quadro** ou `K`.
- **Teclas:** espaço toca e para; `,` e `.` andam um quadro; `Delete` apaga os quadros selecionados. Conferir antes se já têm uso no estúdio.
- **Seleção ligada nos dois lados:** clicar na peça destaca a faixa, e o contrário.
- **Rastro:** opção de ver na cena o caminho que a peça faz.
- **Celular:** a mesma faixa, com linhas mais altas e zoom por pinça.

Ficam de reserva para quem precisar: editor de curvas, fantasmas dos quadros vizinhos e marcadores.

---

## 5. Etapas

Cada uma termina utilizável e testada. A dificuldade considera o código atual.

### Etapa 1 — Motor · concluída
- [x] `animation-core.js`: valor de cada faixa no instante `t`, suavizações, rotação e laço. Sem tela, testável fora do navegador.
- [x] `poseAt(t)` junta as faixas na ordem fixa e devolve a posição de cada peça.
- [x] `model.animations` salvo com o arquivo e no desfazer, sem virar passo no histórico da peça.
- [x] Incluir `animations` e `motion` na colaboração.

**Pronto quando:** uma animação escrita à mão nos dados toca certa, e parar devolve o modelo idêntico.

Como ficou:
- `poseAt` já calcula as seis partes. Na tela aparecem peças e juntas; câmera, aparência, vista explodida e parâmetros entram nas etapas deles.
- O contato entre peças ainda não segura o movimento, porque depende do caminho. Fica para a Etapa 3.
- Uma mudança na animação é um passo próprio do desfazer e não aparece na linha do tempo da peça. As versões do arquivo guardam as animações.
- Na colaboração, cada faixa viaja em separado: duas pessoas podem mexer em faixas diferentes. Os parâmetros (`variables`) também não eram enviados e passaram a ser, porque sem eles as fórmulas não funcionam do outro lado. A sala aberta antes disso precisa ser reiniciada.
- Para tocar uma animação escrita à mão, no console: `Model3DStudio.addAnimation({...})` devolve o id, e `Model3DStudio.playTimeline(id)` toca.
- Conferido com 19 testes em `tests/model3d/animation.test.mjs`, com a cena de mentira. A tela foi conferida no app na Etapa 2.

### Etapa 2 — Linha do tempo e quadros-chave de peças · concluída
- [x] Modo Animação, faixa embaixo da cena, cursor, tocar, parar e repetir.
- [x] Criar, mover, copiar e apagar quadros; suavização por quadro.
- [x] Gravar poses com as setas de mover e girar que já existem.
- [x] Várias animações por modelo: criar, renomear, duplicar e apagar.

**Pronto quando:** dá para animar uma peça solta do zero, só com o mouse, e desfazer cada passo.

Como ficou:
- Abre pelo botão ao lado da régua ou na faixa Ferramentas, grupo Animação. A linha do tempo toma o lugar da do histórico.
- Com **Gravar poses** desligado, a peça movida fica na pose nova só na tela, até `K` gravar ou o cursor andar. Ligado, cada movimento vira um quadro.
- Uma faixa nova no meio da animação ganha também um quadro no começo, com a posição do modelo.
- Quadros: arrastar move, `Alt` copia, um retângulo escolhe vários, dois cliques na linha criam um, `Delete` apaga, `Ctrl+C` e `Ctrl+V` colam no cursor.
- `Espaço` toca e pausa, `,` e `.` andam um quadro. Nenhuma dessas teclas tinha outro uso no estúdio.
- As propriedades mostram e mudam a posição do cursor. Esticar a peça não se anima, e outra ferramenta que mude o lugar dela no modelo avisa.
- Abrir um esboço, uma ferramenta ou outro modelo fecha o modo.

### Etapa 3 — Juntas e vista explodida · concluída
- [x] Faixa para cada movimento da junta, respeitando limites, vínculos e contatos.
- [x] Arrastar uma peça presa por junta grava o valor da junta.
- [x] Vista explodida como faixa, com atraso por peça, para montar uma de cada vez.
- [x] O botão **▶ Animar** de hoje continua, como prévia rápida, e ganha "Transformar em animação".

**Pronto quando:** engrenagens vinculadas e uma porta com limite tocam sem sair do lugar.

Como ficou:
- Arrastar ou girar uma peça presa grava o valor da junta, dentro do limite. Arrastar a engrenagem comandada move a que comanda. O valor também pode ser escrito nas Propriedades.
- As faixas da junta aparecem na linha da peça que ela move.
- **Explodir** é uma linha própria, com um controle de 0 a 100%. O botão `1·2·3` faz as peças saírem uma de cada vez, da mais distante à mais perto.
- Contato: a cena inteira espera no último quadro livre até as peças desencostarem, e aparece "Parada no contato". Os quadros são conferidos em ordem, então tocar e pular para um instante dão o mesmo resultado. Peças que não têm nada a ver com o contato também esperam.
- A prévia **▶ Animar** ganhou "Transformar em animação". Numa animação vazia, há dois pontos de partida: "Movimento das juntas" e "Abrir e montar".
- Os 36 testes cobrem as etapas 1 a 3.

### Etapa 4 — Câmera, aparência e gravação · concluída
- [x] Câmera por vistas salvas ou pela vista atual, com caminho suave.
- [x] Mostrar e esconder, transparência e cor por faixa.
- [x] Gravar a animação inteira, com todas as faixas.
- [x] Vídeo quadro a quadro, sem perder nenhum, com `WebCodecs`. Onde não houver, o gravador atual.
- [x] Gravar com o render realista, como opção lenta.

**Pronto quando:** um vídeo de 10 s a 30 quadros/s tem exatamente 300 quadros, também em cena pesada.

Como ficou:
- **Câmera:** a linha dela grava a vista atual ou uma das salvas. Entre dois quadros, a câmera gira em volta do alvo pelo lado mais curto. A suavização "Contínua" passa pelos quadros do meio sem parar, e vale também para posições e juntas. "Ver pela câmera" desligado deixa editar de outro ângulo.
- **Aparência:** com uma peça selecionada, a barra mostra esconder, opacidade e cor.
- **Vídeo:** cada quadro é desenhado e comprimido com o instante exato, demore o que demorar. O montador de MP4 e WebM foi escrito aqui (`animation-video.js`), sem baixar nada. Onde não houver `WebCodecs`, vale o gravador antigo, com aviso.
- **Realista:** usa as escolhas da janela Render, com 24, 64 ou 200 amostras por quadro. Não leva o estilo nem o corte da tela.
- Conferido no navegador: 5 s a 30 quadros/s deram um MP4 de 5 s com 150 quadros, gravado em 2,5 s. Os 43 testes conferem também a estrutura dos arquivos, com 300 quadros em 10 s.

### Etapa 5 — Parâmetros · dificuldade alta
- [x] Parâmetro como faixa, por quadro-chave ou fórmula.
- [x] Converter `model.motion` para o formato novo ao abrir, sem perder nada.
- [x] Calcular as formas em segundo plano, guardar as já prontas e mostrar na faixa o que falta.
- [x] Trocar o limite de 300 instantes por um limite de memória, com aviso.

**Pronto quando:** as animações antigas tocam igual e se combinam com juntas e câmera.

**Risco principal:** refazer uma peça a cada quadro é lento. Tocar em tempo real só vale para o que já foi calculado.

**Como ficou:**
- Um número na linha do parâmetro grava no cursor; `=20 + 5*t` vale para a animação toda; vazio tira a faixa.
- As formas são calculadas do cursor em diante, em `js/modulos/model3d/animacao/animation-shapes.js`. A barra verde mostra as prontas. Sem a forma pronta, fica a última; gravar espera cada uma.
- As formas mudam no ritmo dos quadros por segundo da animação; ao gravar, no ritmo do vídeo.
- O limite é de 256 MB. Cheio, avisa uma vez e calcula só o quadro do cursor.
- `model.motion` vira a animação "Parâmetros" e continua guardado no modelo. A janela antiga e o `motion.js` saíram.

### Etapa 6 — Exportar o modelo animado · dificuldade média
- [x] `.glb` com peças, materiais e movimentos de peças e juntas. Abre no Blender e em páginas da web.
- [x] As juntas saem já calculadas, como posição e rotação em cada quadro.
- [x] Converter mm para metros e Z para cima em Y para cima, como o formato pede.
- [x] Avisar o que não vai junto: mudança de forma por parâmetros e estilos visuais, como o aramado.

**Pronto quando:** o arquivo abre em outro programa com o mesmo movimento e o mesmo tamanho.

**Como ficou:**
- `js/modulos/model3d/animacao/animation-glb.js`, em Exportar > GLB e no botão da linha do tempo. No modo Animação sai o modelo inteiro; fora dele, só a seleção, se houver.
- Vão todas as animações do modelo, cada uma com o nome dela, e a câmera animada. Peça escondida vira tamanho zero.
- As texturas do estúdio são aplicadas pelo eixo que cada face mais encara, com o relevo num mapa de normais. Adesivos e componentes eletrônicos vão junto.
- O aviso cita só o que o modelo perde: forma por parâmetros, transparência aos poucos, troca de cor, zoom da lente e estilo visual.
- Passa no validador oficial da Khronos (2.0.0-dev.3.10) sem erros nem avisos: 7 modelos, com todas as aparências e os 112 componentes eletrônicos.
- Conferido por um leitor escrito à parte e desenhado de volta no navegador. **Falta abrir no Blender** ou em outro programa: não há nenhum neste computador.

### Etapa 7 — Simulação e acabamento · dificuldade média
- [x] Trazer o resultado do movimento com forças como faixas, reduzindo os quadros sem mudar a forma do movimento.
- [x] Editor de curvas, rastro, fantasmas e marcadores.
- [x] Modelos prontos: giro, montagem, abrir e fechar.
- [x] Legendas e setas que aparecem em um intervalo.

**Como ficou:**
- **Simulação:** em Movimento com forças, "Levar para a linha do tempo" cria uma animação nova. 181 valores viraram 31 quadros, a menos de 0,1° do original. No batente da junta, a animação para no limite, e a simulação passa um pouco dele.
- **Curvas:** uma faixa por vez, com quadros e alças. A curva vale para os três eixos da peça. Dois cliques põem um quadro sem mudar o movimento, menos em posição com movimento "Contínua", em que pode mudar um pouco.
- **Rastro e fantasmas:** das peças selecionadas ou, sem nenhuma, das seis primeiras que se mexem. Só na tela, nunca no vídeo.
- **Marcadores:** tecla M. Os botões de quadro anterior e próximo param neles.
- **Prontos:** movimento das juntas, abrir e fechar, desmontar e montar, montar peça a peça e volta da câmera.
- **Legendas e setas:** a seta segue o ponto da peça. Vão para o vídeo comum e o realista, e não para o `.glb`.
- Arquivos: `animation-tools.js` (contas), `animation-extras.js` (cena) e `animation-curves.js` (editor).

**Revisão das sete etapas:** corrigidos a tolerância e as alças da redução de quadros, a posição gravada de peças que mudam de forma, o clique perdido depois de digitar, a câmera que não voltava ao fechar, o rastro lento ao tocar e o apagar de parâmetro animado.

**Colaboração, com duas pessoas:** mudanças em faixas diferentes se juntam, e desfazer tira só as próprias. Na mesma faixa e no mesmo instante, vale a última que chega à sala, para as duas; antes, cada uma ficava com a mudança da outra. O servidor numera as mudanças (`n`): a sala precisa ser reaberta para valer. `tests/model3d/collab3d.test.mjs` usa o servidor de verdade.

### Etapa 8 — Personagens · dificuldade muito alta, só se houver uso
- [ ] Ossos, pesos e malha que se deforma, com cinemática inversa.

É outro tipo de trabalho, mais próximo do Blender que do CAD. **Recomendação:** não começar antes de as Etapas 1 a 6 estarem em uso. Mecanismos e montagens, o forte do estúdio, não precisam disso.

---

## 6. Ordem e por quê

1. **1, 2 e 3** formam a primeira versão que vale a pena usar. Juntas vêm antes de parâmetros porque são rápidas de calcular e é o que mais aparece em montagem.
2. **4** faz a animação sair do programa.
3. **5** é a mais lenta de acertar. Até lá, a janela de hoje continua funcionando.
4. **6 e 7** ampliam. A **8** depende de interesse real.

Se for preciso cortar, a menor versão completa é **1 + 2 + 3 + gravação simples da 4**.

---

## 7. Arquivos

| Arquivo | Papel |
|---|---|
| `js/modulos/model3d/animacao/animation-core.js` *(novo)* | Faixas, suavização, `poseAt(t)`. Sem tela. |
| `js/modulos/model3d/animacao/animation.js` *(novo)* | Modo Animação, relógio, gravação de poses, desfazer. |
| `js/modulos/model3d/animacao/animation-timeline.js` *(novo)* | A faixa embaixo da cena. |
| `js/modulos/model3d/animacao/animation-video.js` *(novo, Etapa 4)* | Vídeo quadro a quadro. |
| `js/modulos/model3d/animacao/animation-glb.js` *(novo, Etapa 6)* | Exportação `.glb`. |
| `joints-solve.js`, `assembly.js`, `appearance.js` | Fornecem os valores; ganham entrada para faixas. |
| `motion.js` | Vira conversor e, depois da Etapa 5, sai. |
| `collab3d.js`, `history.js` | Sincronizar, e não criar passo de peça. |
| `js/modulos/model3d/modulo.json` | Registrar os arquivos novos. Depois, `py ferramentas/gerar_manifesto.py` e subir `CACHE_NAME` no `sw.js`. |

---

## 8. Desempenho

Metas para conferir em cada etapa, no computador do dia a dia:

| Situação | Meta |
|---|---|
| 50 peças e 20 faixas, sem parâmetros | 60 quadros/s |
| Arrastar o cursor | Resposta em até 50 ms |
| Com contato entre peças ligado | 30 quadros/s; abaixo disso, avisar |
| Animação parada | Nenhum desenho novo na tela |

**Medido em 27/12/2026** (50 peças, 20 faixas, 8 juntas em cadeia, cena de 1150 × 650, Intel UHD integrada; tempo de cálculo e desenho por quadro, não a cadência na tela):

| Situação | Tempo |
|---|---|
| Quadro tocado, com o desenho | 6 ms; 95% abaixo de 7,2 ms |
| Arrastar o cursor | 1 ms, sem o desenho da cena |
| Contato entre 8 peças | 41 ms de preparo e 0,2 ms por quadro, sem o desenho |
| Mudar um quadro-chave | 21 ms (antes, de 54 a 90 ms) |

Três cuidados: calcular só as faixas que mudam no instante, reposicionar só as peças que se moveram (como `animationFrame` já faz) e reaproveitar as formas iguais.

---

## 9. Testes

Não há uma pasta de testes do 3D Studio. A Etapa 1 cria `tests/model3d/`.

| O quê | Como |
|---|---|
| Valores das faixas | Comparar com contas feitas à mão, inclusive no começo, no fim e fora do intervalo |
| Rotação | Passar por 180° sem salto nem volta pelo lado errado |
| Modelo intacto | O modelo antes e depois de tocar precisa ser idêntico |
| Juntas | Limites, vínculos em cadeia e contato |
| Conversão de `model.motion` | O mesmo valor em cada instante, no formato antigo e no novo |
| Vídeo | Número de quadros e duração exatos |
| `.glb` | Conferir a estrutura do arquivo e abrir em outro programa |
| Colaboração | Dois aparelhos editando faixas diferentes ao mesmo tempo |

---

## 10. Riscos

| Risco | Saída |
|---|---|
| A pose da animação ser salva como se fosse o modelo | Modo separado, cópia de trabalho e teste de "modelo intacto" desde a Etapa 1 |
| Parâmetros lentos demais | Segundo plano, formas guardadas e aviso do que falta |
| Contato segura a peça de um jeito ao tocar e de outro ao pular no tempo | O contato depende do caminho; gravar os valores já resolvidos antes de exportar |
| A linha do tempo ficar confusa | Mostrar só o que tem quadro-chave; curvas e fantasmas ficam escondidos |
| Arquivos antigos | Quem não tem `animations` abre como hoje |

---

## 11. Decisões em aberto

| Decisão | Recomendação |
|---|---|
| Mover a peça no modo Animação grava sempre, ou só com "Gravar poses" ligado? | Só com o botão ligado, para não criar quadro sem querer |
| A linha do tempo fica no lugar da do histórico ou acima dela? | No lugar, durante o modo Animação, para não apertar a cena |
| Som na animação? | Deixar fora por enquanto |
| Personagens? | Decidir depois da Etapa 6 |
