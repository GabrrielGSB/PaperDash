# Plano de Implementação — Bloco de Contêineres Sequenciais / Adaptadores STL (`std::stack`, `std::queue`, `std::deque`, `std::priority_queue`)

## 1. Objetivo
Criar um bloco visual unificado (ex.: `cpp-seq` / `cpp-adapter`) na Lousa do **PaperDash** para representar e operar os adaptadores e filas da STL em C++:
- `std::stack<T>` (`<stack>`)
- `std::queue<T>` (`<queue>`)
- `std::deque<T>` (`<deque>`)
- `std::priority_queue<T>` (`<queue>`)

---

## 2. Escopo e Decisões de Design

### 2.1 Bloco único vs. 4 blocos separados
Seguir o padrão já adotado em `cpp-map` (`std::map` / `std::unordered_map`) e `cpp-set` (`std::set` / `std::unordered_set`):
- **Um único tipo de nó** (`cpp-adapter` ou `cpp-seq`) com seletor de **estrutura (`kind`)**:
  - `stack` (`std::stack<T>`)
  - `queue` (`std::queue<T>`)
  - `deque` (`std::deque<T>`)
  - `priority_queue` (`std::priority_queue<T>` — com opção de ordem `max-heap` padrão `std::less<T>` ou `min-heap` `std::greater<T>`)
- **Tipo dos elementos (`elemType`)**: `int`, `double`, `string`, `char`, `bool`.

### 2.2 Modos de operação (`mode`)
1. **Criação / Fonte (`literal` / `from_input`)**:
   - `literal`: inicializa a partir de valores digitados inline (ex.: `10, 20, 30`) ou de um `std::vector<T>` conectado na entrada.
2. **Inserção**:
   - `push` (todos) — `push_back` / `push_front` (exclusivos de `deque`).
3. **Remoção**:
   - `pop` (todos) — `pop_front` / `pop_back` (exclusivos de `deque`).
   - *Nota importante em C++*: `std::stack::pop()`, `std::queue::pop()` e `std::priority_queue::pop()` retornam `void`. Para uso em fluxo visual, o bloco pode oferecer:
     - `pop` (retorna o contêiner atualizado), ou
     - `pop_get` (helper `pd_pop_get(...)` que lê `top()`/`front()`, faz `pop()` e expõe o valor removido + contêiner).
4. **Leitura / Inspeção**:
   - `top` (`stack`, `priority_queue`)
   - `front` / `back` (`queue`, `deque`)
   - `at` (`deque`)
   - `size`, `empty` (todos)
   - `to_vector` (converte o estado atual para `std::vector<T>` para exibição em `cpp-output` ou gráfico `cpp-plot`)

---

## 3. Alterações Necessárias por Arquivo

### 3.1 Novo módulo: `js/board-editor/board-cpp-adapter.js`
- Registrar `SHAPE_DEFS["cpp-adapter"]` (`defaultW: 270`, `defaultH: 205`).
- Definir `getCppAdapterConfig(node)` (`kind`, `elemType`, `mode`, `pqOrder`, `inlineVal`).
- Definir `getCppAdapterAnchors(node)` e `buildCppAdapterPortsHTML(node)`:
  - Entradas dinâmicas conforme o `mode` (ex.: contêiner `in_0`, valor/índice `in_1`).
  - Saída `out_0` com tipo inferido (`T`, `int`, `bool`, `vector<T>` ou o próprio contêiner).
- Implementar avaliação JS em tempo real (`evaluateCppAdapterPort`) para pré-visualização imediata na lousa.
- Implementar geração de código C++ (`buildCppAdapterPortExpr`) com helpers seguros (ex.: lançar `std::runtime_error` se tentar `top()`/`front()`/`pop()` em contêiner vazio).
- Implementar renderização HTML (`renderCppAdapterNodeHTML`) com seletor de estrutura (`stack`, `queue`, `deque`, `priority_queue`), tipo e operação.

### 3.2 Headers e Helpers C++: `js/board-editor/board-cpp-eval.js` e `js/board-editor/board-cpp-defs.js`
- Adicionar `#include <stack>`, `#include <queue>` e `#include <deque>` na lista de includes gerados em:
  - `board-cpp-eval.js` (bloco de `#include`s do programa gerado)
  - `board-cpp-defs.js` (includes padrão de fluxo C++)
- Adicionar helpers `pd_adapter_to_vec(...)`, `pd_pop_get(...)` e suporte de impressão em `pd_to_str` / `pd_print` para `std::stack`, `std::queue`, `std::deque` e `std::priority_queue`.
- Conectar `cpp-adapter` em `resolveCppPortSourceValue`, `refreshCppFlowOutputs` e `resolveSourceExpr` em `board-cpp-eval.js`.

### 3.3 Integração no Editor da Lousa
- `js/board-editor/board-cpp-defs.js`: incluir `"cpp-adapter"` em `isCppFlowBlockType`.
- `js/board-editor/board-arrows.js`: adicionar `getCppAdapterAnchors(node)` em `getNodeAnchors` e `"cpp-adapter"` na lista de nós conectáveis.
- `js/board-editor/board-cpp-render.js`: delegar `n.type === "cpp-adapter"` para `renderCppAdapterNodeHTML`.
- `js/board-editor/board-radial-menu.js`: adicionar o item na página de estruturas/contêineres (`code-extra` ou submenu dedicado) e na lista de tipos válidos.
- `js/board-editor.js`: incluir `"cpp-adapter"` nos seletores de fluxo executável e definir tamanho mínimo (`minW`/`minH`).
- `index.html` e `sw.js`: adicionar `<script defer src="./js/board-editor/board-cpp-adapter.js"></script>` e atualizar `CACHE_NAME`.

---

## 4. Etapas de Execução Recomendadas
1. **Fase 1 (Base C++):** Adicionar `<stack>`, `<queue>`, `<deque>` e helpers de conversão/impressão em `board-cpp-eval.js` e `board-cpp-defs.js`.
2. **Fase 2 (Módulo do bloco):** Criar `board-cpp-adapter.js` com `stack` e `queue` primeiro (`literal`, `push`, `pop`, `top`/`front`, `size`, `empty`, `to_vector`).
3. **Fase 3 (Expansão):** Adicionar `deque` (`push_front`, `pop_front`, `back`, `at`) e `priority_queue` (`max-heap` / `min-heap`).
4. **Fase 4 (Integração e Testes):** Registrar no menu radial, `index.html`, `sw.js` e testar compilação via `server/cpp_bridge.py` com `g++ -std=c++20`.
