# Estudo de Opções — Edição Colaborativa em Tempo Real (Host + Guests)

Este documento mapeia as possíveis arquiteturas e escolhas técnicas para permitir que **duas ou mais pessoas editem a mesma lousa simultaneamente**, mantendo um usuário como **Host** (responsável por compilar/executar o código C++ localmente) e os demais como **Guests**.

Nenhuma abordagem está fixada: o objetivo é comparar prós, contras e complexidade de cada eixo para facilitar a escolha futura.

---

## 1. Papéis na Sessão

- **Host**
  - Abre a lousa e inicia a sessão colaborativa.
  - Possui o compilador local (`g++`) e o runner do PaperDash.
  - Decide permissões (quem pode editar, quem pode solicitar execução de código).
  - Transmite os resultados de compilação, erros, `stdout`, blocos **Saída** e **Gráfico** para todos os Guests.
- **Guests**
  - Entram na sessão por link ou código da sala (sem precisar instalar `g++` localmente).
  - Editam blocos, conexões, textos e desenhos na lousa em tempo real.
  - Recebem atualizações dos demais participantes e visualizam os resultados executados pelo Host.

---

## 2. Eixo 1 — Arquitetura de Rede e Transporte

Como os navegadores dos participantes vão trocar mensagens em tempo real:

### Opção 1A — Servidor WebSocket Local no PC do Host (LAN / Wi-Fi)
- **Como funciona:** Um pequeno servidor em Python (`websockets` / `aiohttp`) ou Node roda junto com o PaperDash no computador do Host. Os Guests acessam via IP local (`http://192.168.x.x:porta`).
- **Prós:** Zero custo de nuvem, latência mínima, 100% offline/privado.
- **Contras:** Só funciona na mesma rede local (a menos que haja redirecionamento de portas no roteador).
- **Complexidade:** Baixa.

### Opção 1B — Servidor WebSocket no Host + Túnel Seguro (Internet)
- **Como funciona:** Igual à 1A, mas o Host abre um túnel (ex.: **Cloudflare Tunnel**, **ngrok** ou **Tailscale Funnel**) que gera uma URL pública temporária (`https://...`).
- **Prós:** Funciona pela internet sem precisar contratar servidor ou abrir portas no roteador; código continua rodando só no PC do Host.
- **Contras:** Depende de uma ferramenta externa de túnel instalada/rodando na máquina do Host.
- **Complexidade:** Baixa a Média.

### Opção 1C — Servidor Relay WebSocket na Nuvem
- **Como funciona:** Um servidor leve na nuvem (VPS, Fly.io, Render, Cloudflare Workers/Durable Objects) apenas encaminha mensagens entre os participantes da sala. O Host continua conectado como cliente especial que roda o `g++`.
- **Prós:** Experiência mais simples para o usuário final (basta gerar um link de sala); funciona através de qualquer firewall/NAT.
- **Contras:** Exige manter um backend online (mesmo que leve e barato).
- **Complexidade:** Média.

### Opção 1D — WebRTC (Peer-to-Peer entre Navegadores)
- **Como funciona:** Os navegadores se conectam diretamente via `RTCDataChannel` (usando apenas um servidor leve de sinalização para o aperto de mão inicial, ou bibliotecas como PeerJS / Trystero).
- **Prós:** Dados da lousa trafegam direto entre os participantes sem servidor central carregando tráfego; funciona bem para salas pequenas (2 a 6 pessoas).
- **Contras:** Redes corporativas/universitárias restritas podem bloquear P2P sem servidor TURN; exige lógica de reconexão mais cuidadosa.
- **Complexidade:** Média a Alta.

---

## 3. Eixo 2 — Sincronização de Estado da Lousa

Hoje o estado da lousa fica em `BoardEditor.board` (`nodes`, `arrows`, `strokes`, `cadShapes`). Como evitar que duas pessoas sobrescrevam o trabalho uma da outra:

### Opção 2A — Operações Granulares por Objeto (Event-Based + LWW)
- **Como funciona:** Em vez de enviar a lousa inteira, cada ação emite um evento pequeno com `opId`, `timestamp` e `senderId`:
  - `node:add`, `node:update`, `node:move`, `node:delete`
  - `arrow:add`, `arrow:update`, `arrow:delete`
  - `stroke:add`, `stroke:delete`
  - `cad:add`, `cad:update`, `cad:delete`
- **Prós:** Fácil de integrar na arquitetura atual do `BoardEditor` (basta interceptar os pontos que hoje chamam `scheduleSave()` / `pushHistory()`); tráfego de rede minúsculo.
- **Contras:** Se duas pessoas editarem *o mesmo campo de texto do mesmo bloco no mesmo milissegundo*, vence a última atualização (*Last-Write-Wins*).
- **Complexidade:** Média.

### Opção 2B — Operações Granulares + Trava (Lock) de Edição por Bloco
- **Como funciona:** Igual à 2A, mas quando o Usuário A começa a digitar em um bloco (`beginNodeEdit` ou foco em `<textarea>`/`<input>`), o bloco fica visualmente sinalizado ("Ana está editando...") e bloqueado temporariamente para outros usuários até perder o foco.
- **Prós:** Elimina conflitos dentro do mesmo texto sem precisar de CRDT complexo; UX muito intuitiva.
- **Contras:** Exige tratar timeout/liberação da trava caso alguém feche a aba inesperadamente.
- **Complexidade:** Média.

### Opção 2C — CRDT (ex.: Yjs ou Automerge)
- **Como funciona:** O estado da lousa passa a ser armazenado em estruturas CRDT (`Y.Map`, `Y.Array`, `Y.Text`). A biblioteca resolve automaticamente qualquer conflito, inclusive edição simultânea caractere-a-caractere no mesmo código C++.
- **Prós:** Resolução matemática garantida de conflitos; suporta reconexão após queda de internet com merge automático.
- **Contras:** Exige adaptar toda a camada de leitura/escrita de `BoardEditor.board` para sincronizar com o documento CRDT; curva de implementação maior.
- **Complexidade:** Alta.

### Opção 2D — Snapshot Periódico / Turno Único (Não recomendado para edição simultânea)
- **Como funciona:** Apenas um usuário tem o "bastão" de escrita por vez, ou snapshots inteiros são enviados periodicamente.
- **Prós:** Trivial de implementar.
- **Contras:** Não é edição simultânea real e gera perda de alterações se dois editarem juntos.

---

## 4. Eixo 3 — Execução de Código C++ (`g++`) no Host

### Opção 3A — Execução Exclusiva do Host
- Apenas o Host possui o botão de **Executar / Compilar** ativo.
- Ao rodar, o runner do Host captura:
  - Status (`compilando`, `executando`, `finalizado`, `erro`),
  - Saída de compilação (`stderr`),
  - Mensagens `__PD_OUT__` (incluindo streaming em tempo real de loops com `Atraso`),
  - Atualizações de **Gráfico / Plot** e **Saída**.
- Tudo é enviado por broadcast aos Guests.

### Opção 3B — Guests Podem Solicitar Execução (com Fila no Host)
- Guests têm um botão **"Solicitar Execução"** (ou **"Executar no Host"**).
- Possíveis sub-modos:
  1. **Aprovação automática:** O Host recebe o pedido, compila o estado atual da lousa e transmite o resultado para todos (com fila única: 1 execução por vez).
  2. **Aprovação manual:** Aparece um aviso no Host (*"João quer rodar o código — Permitir?"*).

> **Ponto de atenção importante (Segurança):** Como código C++ roda nativamente na máquina do Host via `g++`, permitir que Guests arbitrários executem qualquer código automaticamente traz risco de segurança (um Guest mal-intencionado poderia escrever código com acesso ao sistema de arquivos ou rede). Por isso, **aprovação manual**, **execução exclusiva do Host** ou **sandbox/container** no Host são escolhas críticas caso a sala seja aberta a desconhecidos.

---

## 5. Eixo 4 — Experiência Colaborativa (UX)

Recursos opcionais que podem ser adotados em camadas:

1. **Cursores ao Vivo (Awareness)**
   - Cada usuário recebe uma cor e nome/apelido; a posição do mouse na lousa (`wp.x`, `wp.y`) é enviada com throttle (ex.: a cada 50–80ms) e desenhada como um cursor colorido.
2. **Destaque de Seleção / Edição**
   - Borda colorida com o nome do participante ao redor do bloco que ele selecionou ou está editando.
3. **Painel de Participantes**
   - Barra discreta no topo mostrando quem está na sala (Host + Guests) e se está conectado.
4. **Controle de Histórico (`Ctrl+Z`)**
   - Em sessões colaborativas, o `Ctrl+Z` deve desfazer **apenas as ações locais** do próprio usuário (para não desfazer o trabalho de outro participante por acidente).
5. **Seguir Usuário ("Follow Mode")**
   - Clicar no avatar de um participante faz a câmera acompanhar o viewport dele (ótimo para aulas, monitorias e pair programming).

---

## 6. Eixo 5 — Segurança e Controle de Sala

- **Código/Senha da Sala:** Link com token aleatório + senha opcional definida pelo Host.
- **Permissões por Participante:**
  - *Editor*: pode modificar a lousa.
  - *Observador (Somente Leitura)*: ideal para apresentações ou turmas onde só o professor/host edita.
- **Lobby / Aprovação de Entrada:** O Host aceita ou recusa quem pede para entrar na sala.

---

## 7. Resumo Comparativo para Decisão Futura

| Perfil | Transporte | Sincronização | Execução C++ | Esforço Estimado |
| :--- | :--- | :--- | :--- | :--- |
| **MVP Rápido (LAN / Túnel)** | 1A ou 1B (WebSocket no Host) | 2A (Eventos por objeto) | 3A (Só Host) ou 3B com aprovação | Baixo-Médio |
| **Equilibrado (Uso real em dupla/grupo)** | 1B ou 1C (Relay na nuvem) | 2B (Eventos + Lock por bloco) | 3B com fila + cursor ao vivo | Médio |
| **Avançado (Estilo Figma/Excalidraw)** | 1C (Relay WebSocket) | 2C (CRDT / Yjs) | 3B + Follow Mode + permissões | Alto |
