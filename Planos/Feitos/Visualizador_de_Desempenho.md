# Plano: Visualizador de Desempenho

**Situação:** implementado em 26/12/2026, as 5 etapas, em `js/perf-monitor.js`.

**Diferenças entre o plano e o que foi feito**
- **Função culpada:** o navegador informa a função que ele chamou (por exemplo, a que atende o clique), com o tempo de tudo o que ela chamou por dentro. Funções internas não aparecem separadas.
- **Avisos por ausência:** escritos para navegadores sem as métricas do Chrome, mas ainda não testados em um deles.
- **Cena 3D:** os contadores foram ligados, mas ainda não conferidos com um modelo aberto.
- **Gravação de vários minutos:** testada só com gravações curtas.

**Pedido (26/12/2026):** um botão no menu superior que abre uma janela com métricas de desempenho, para saber se uma animação está pesando, se algo feito na interface está pesando no computador e se o FPS está caindo, com o máximo de métricas possível.

---

## 1. O que a janela precisa responder

| Sua pergunta | Onde a janela responde |
|---|---|
| O FPS está caindo? | FPS ao vivo, gráfico de quadros e a pior queda dos últimos segundos |
| Esta animação está pesando? | Lista das animações ativas agora e o botão **Gravar um teste** |
| Quanto pesa isto que eu vou fazer agora? | **Gravar um teste**, para qualquer ação, do início até você parar |
| O que eu acabei de fazer travou a tela? | Diário de travadas, com o arquivo e a função responsáveis |
| O clique está demorando para responder? | Tempo entre a ação e a tela mudar |
| O computador está sobrecarregado? | Pressão do processador |
| Está acumulando memória? | Memória JavaScript ao longo do tempo |

---

## 2. O que dá e o que não dá para medir

Conferi no navegador embutido do app (Chrome 156), em `localhost`.

### Dá para medir

| Métrica | De onde vem | Observação |
|---|---|---|
| FPS e tempo de cada quadro | `requestAnimationFrame` | Funciona em todos os navegadores |
| Taxa da tela (60, 120, 144 Hz) | Estimada pelos quadros | Um FPS de 60 é ótimo em 60 Hz e ruim em 144 Hz |
| Quadros lentos e perdidos | Calculado dos quadros | |
| Travadas com culpado | `long-animation-frame` | Diz arquivo, função e tempo gasto; só Chrome e Edge |
| Tarefas longas | `longtask` | Reserva, para quando o item acima faltar |
| Tempo de resposta a cliques e teclas | `event` | |
| Saltos de layout | `layout-shift` | Elementos que mudam de lugar sozinhos |
| Animações ativas | `document.getAnimations()` | Só CSS e Web Animations; animações em canvas não aparecem |
| Memória JavaScript | `performance.memory` | Valor aproximado; só Chrome e Edge |
| Pressão do processador | `PressureObserver` | Quatro níveis, do computador inteiro; só Chrome e Edge |
| Elementos na página | Contagem do DOM | |
| Arquivos baixados | `resource` | Quantidade, tamanho e tempo |
| Cena 3D | Contadores do Three.js | Triângulos e chamadas de desenho, com a Modelagem 3D aberta |

### Não dá para medir numa página web

- **Porcentagem de uso da CPU e da GPU.** O navegador só informa os quatro níveis de pressão.
- **Temperatura, ventoinha e consumo de energia.**
- **Memória total do PaperDash ou de cada módulo.** O valor disponível cobre só o JavaScript, sem imagens nem placa de vídeo.
- **FPS com a aba em segundo plano.** O navegador para de desenhar.

A janela não vai mostrar números inventados para esses itens. Quando o navegador não oferecer uma métrica, o cartão dirá "não disponível neste navegador".

---

## 3. O botão

- Fica no menu superior, afundado como os outros, com o símbolo de um velocímetro.
- Pode ser arrastado, solto fora do menu e ocultado nas Configurações, como os demais.
- O botão direito abre a explicação dele.
- Com a medição ligada, uma bolinha mostra o estado: verde (fluido), amarela (quedas) ou vermelha (travando).

---

## 4. A janela

Flutuante, sem escurecer nem bloquear o app: você precisa usar a interface enquanto olha os números. Pode ser arrastada e redimensionada, lembra a posição e segue o visual atual (3D, temas claro e escuro).

### 4.1 Modo compacto

Uma pílula pequena, para deixar num canto enquanto você trabalha:

```
┌──────────────────────────────┐
│ ● 58 FPS  17 ms  ▁▂▁▁▇▁▁  ⤢ │
└──────────────────────────────┘
```

### 4.2 Modo completo

```
┌ Desempenho ──────────────────────── ▁  × ┐
│  58 FPS     17 ms      3        nominal  │
│  de 60 Hz   por quadro travadas  CPU     │
│                                          │
│  Quadros (últimos 10 s)                  │
│  ▁▁▂▁▁▁▇▂▁▁▁▁▁▃▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁  │
│  ─────────────── limite 16,7 ms ──────── │
│                                          │
│ [Agora] [Travadas] [Animações] [Sistema] │
│                                          │
│  [● Gravar um teste]   [Copiar relatório]│
└──────────────────────────────────────────┘
```

**Agora**
- FPS atual, médio e mínimo; 1% piores quadros.
- Tempo de quadro mediano e dos 5% piores.
- Quadros perdidos nos últimos 10 segundos.
- Resposta ao último clique e a pior da sessão.

**Travadas**
- Lista das mais recentes, com hora, duração, módulo aberto e o que você fez logo antes.
- Para cada uma: arquivo, função e a divisão do tempo entre código, layout e desenho.
- Exemplo: `132 ms · Lousa · após soltar o mouse · board-chalk.js · chalkTile`.

**Animações**
- Cada animação ativa: elemento, nome, duração e quantas cópias.
- Um aviso nas que mexem em propriedades caras (`width`, `top`, `box-shadow`, `filter`), que costumam pesar mais que `transform` e `opacity`.
- Passar o mouse em uma linha destaca o elemento na tela.
- Botão para pausar uma animação e ver se o FPS melhora.

**Sistema**
- Pressão do processador, com histórico.
- Memória JavaScript, com histórico, e um aviso se ela só crescer.
- Elementos na página, por módulo aberto.
- Triângulos e chamadas de desenho da cena 3D.
- Arquivos baixados na sessão.
- Núcleos, memória do aparelho (valor arredondado pelo navegador), taxa da tela e navegador.

### 4.3 Gravar um teste

Mede **qualquer coisa** que você fizer no PaperDash, não só animações: desenhar na Lousa, trocar de módulo, girar uma peça 3D, rolar um PDF, digitar, abrir uma janela ou uma sequência de tudo isso.

1. Você clica em **Gravar um teste**.
2. Faz o que quiser, pelo tempo que quiser. O botão vira **Parar**, com o tempo correndo, e continua à mão no modo compacto.
3. A gravação **só termina quando você clica em Parar**. Não há limite de tempo.
4. A análise é feita nessa hora, e o resultado aparece na janela.

**O resultado traz**
- O veredito em português, com os números por trás:

> **Pesou um pouco.** 42 segundos gravados. FPS médio 51 de 60; pior quadro 84 ms. Duas travadas, a maior em `drawLivePen` (board-pens.js).

- **Linha do tempo:** o FPS do começo ao fim, com as travadas marcadas e o que você estava fazendo em cada momento (clique, tecla, arraste, rolagem, módulo aberto). Em uma gravação longa, é ela que mostra qual parte pesou.
- **Culpados:** as funções que mais gastaram tempo nas travadas, somadas.
- **Resposta:** o clique ou a tecla que mais demorou para aparecer na tela.
- **Memória e processador:** quanto a memória subiu e o nível mais alto de pressão.

**Regras da gravação**
- Funciona com a janela aberta, compacta ou fechada; fechada, a bolinha do botão no menu superior fica piscando e um clique nela para a gravação.
- Do que você digita, guarda só que houve uma tecla, nunca qual.
- Clicar em **Parar** não conta como parte do teste.
- Se você trocar de aba no navegador, esse intervalo fica de fora da conta e aparece marcado na linha do tempo.
- Recarregar ou fechar a página encerra a gravação sem resultado, porque ela vive na memória. O app avisa antes de sair.

Os testes ficam guardados, e dá para comparar dois lado a lado, antes e depois de uma mudança.

**Critério do veredito** (ajustável depois de usar):

| Veredito | Quadros no ritmo da tela | Pior quadro |
|---|---|---|
| Leve | 95% ou mais | até 50 ms |
| Pesou um pouco | de 80% a 95% | até 150 ms |
| Pesado | menos de 80% | acima de 150 ms |

Vale sempre o pior dos dois critérios.

---

## 5. A janela não pode pesar

Uma janela de desempenho pesada estragaria a própria medição.

- **Fechada:** nada é medido, custo zero, a não ser que haja uma gravação em andamento. O arquivo só é carregado no primeiro clique.
- **Quadros:** ao vivo, guardados em uma lista de tamanho fixo; o gráfico é um único canvas.
- **Gravação longa:** cada quadro ocupa poucos bytes; uma hora a 60 FPS dá cerca de 2 MB. A análise só roda ao parar, então não pesa durante o teste.
- **Textos:** atualizados 4 vezes por segundo, não a cada quadro.
- **Contagens caras** (elementos e animações): uma vez por segundo, e só com a aba delas aberta.
- **Aba do navegador em segundo plano:** pausa, para não registrar quedas falsas.
- **Meta:** menos de 0,5 ms por quadro. O custo da própria janela aparece no rodapé dela.

---

## 6. Arquivos

| Arquivo | O que muda |
|---|---|
| `js/perf-monitor.js` (novo) | Coleta e janela |
| `index.html` | O botão |
| `js/app.js` | Lista de botões que podem ser ocultados |
| `js/header-help.js` | Explicação do botão direito |
| `styles.css` | Visual da janela |
| `js/model3d/viewport.js` | Expor os contadores da cena 3D |
| `tests/storage/build_manifest.py`, `sw.js` | Manifesto e cache, para funcionar offline |

Fica salvo neste aparelho: posição da janela, modo e os últimos 10 testes. Nada é enviado para fora.

---

## 7. Etapas

1. **Base:** botão, janela, FPS, gráfico de quadros e modo compacto.
2. **Travadas:** diário com arquivo, função e a ação anterior; tempo de resposta.
3. **Animações:** lista, avisos, destaque e pausa.
4. **Sistema:** processador, memória, elementos, 3D e arquivos.
5. **Testes gravados:** gravação de qualquer ação até você parar, linha do tempo, veredito, comparação e relatório para copiar.

Cada etapa já funciona sozinha. Se quiser ver algo logo, as etapas 1 e 2 respondem à maior parte das suas perguntas.

## 8. Como vou conferir

- Provocar uma travada de duração conhecida e ver se ela aparece com o arquivo e a função certos.
- Comparar o FPS da janela com o medidor das ferramentas do navegador.
- Gravar uma sequência de vários minutos passando por módulos diferentes e conferir a linha do tempo e a duração.
- Medir o FPS com a janela aberta e fechada, para confirmar a meta da seção 5.
- Abrir em um navegador sem as métricas exclusivas do Chrome e conferir os avisos.

---

## 9. Decisões tomadas

1. **Medição com a janela fechada:** desligada, menos uma gravação em andamento. A alternativa é um registro leve sempre ligado, que pegaria travadas de quando você não estava olhando, com um custo pequeno e constante.
2. **Botão visível de início:** sim. Dá para ocultar depois nas Configurações.
3. **Ordem:** as 5 etapas de uma vez.
