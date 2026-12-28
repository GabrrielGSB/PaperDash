# Atualizações dos Blocos de Programação C/C++ — PaperDash

> Análise profunda dos blocos visuais `cpp-*` implementados na Lousa do PaperDash em comparação com a cobertura completa dos padrões **ISO C (C11/C17/C23)** e **ISO C++ (C++11/14/17/20/23)** (referência: *cppreference*).

---

## 1. Indicador de Progresso Geral

```text
Progresso Total: [██████░░░░░░░░░░░░░░] 32.4% (60 / 185 funcionalidades mapeadas)
```

- **Base atual:** **30 tipos de blocos `cpp-*`** distribuídos em **12 módulos** (`js/modulos/lousa/blocos-cpp/board-cpp-*.js`, ~14.222 linhas) e **27 headers `#include`** gerados automaticamente em `board-cpp-eval.js`.

| # | Domínio | Implementadas | Total | Progresso | % |
|:-:|:---|---:|---:|:---|---:|
| 1 | Fundamentos, Tipos, Expressões & Pré-processador | 7 | 16 | `[█████████░░░░░░░░░░░]` | 43.8% |
| 2 | Controle de Fluxo & Tratamento de Erros | 7 | 13 | `[███████████░░░░░░░░░]` | 53.8% |
| 3 | Funções, Programação Funcional & Metaprogramação | 3 | 11 | `[█████░░░░░░░░░░░░░░░]` | 27.3% |
| 4 | Tipos Compostos & Orientação a Objetos (OOP) | 3 | 11 | `[█████░░░░░░░░░░░░░░░]` | 27.3% |
| 5 | Ponteiros, Referências & Memória Dinâmica | 0 | 11 | `[░░░░░░░░░░░░░░░░░░░░]` | 0.0% |
| 6 | Contêineres STL & Estruturas de Dados | 6 | 13 | `[█████████░░░░░░░░░░░]` | 46.2% |
| 7 | Strings, Formatação & Regex | 6 | 14 | `[█████████░░░░░░░░░░░]` | 42.9% |
| 8 | Matemática, Numéricos & Aleatoriedade | 8 | 16 | `[██████████░░░░░░░░░░]` | 50.0% |
| 9 | Algoritmos da STL & Ranges | 7 | 15 | `[█████████░░░░░░░░░░░]` | 46.7% |
| 10 | I/O, Arquivos, Filesystem & Tempo | 7 | 13 | `[███████████░░░░░░░░░]` | 53.8% |
| 11 | Concorrência, Paralelismo Multi-Core, SIMD & Corrotinas | 1 | 18 | `[█░░░░░░░░░░░░░░░░░░░]` | 5.6% |
| 12 | Infraestrutura da Lousa, C/C++23 & Bridge | 5 | 10 | `[██████████░░░░░░░░░░]` | 50.0% |
| 13 | Programação em GPU (CUDA, OpenCL, SYCL & Compute Shaders) | 0 | 12 | `[░░░░░░░░░░░░░░░░░░░░]` | 0.0% |
| 14 | Interfaces Gráficas Otimizadas (ImGui, SDL2/GLFW, Raylib) | 0 | 12 | `[░░░░░░░░░░░░░░░░░░░░]` | 0.0% |
| **Total** | **Cobertura C/C++ + Multi-Core + GPU + GUI** | **60** | **185** | **`[██████░░░░░░░░░░░░░░]`** | **32.4%** |

---

## 2. Inventário Atual (O que já está implementado)

| Categoria | Blocos existentes (`30`) |
|---|---|
| **Código livre & Escopo** | `cpp` (Bloco C/C++ livre), `cpp-func` (Função), `cpp-global` (Variáveis globais) |
| **Tipos & Dados** | `cpp-input` (Entrada de variáveis), `cpp-stdin` (Entrada interativa `cin`/`scanf`), `cpp-cast` (`int`, `double`, `string`, `bool`), `cpp-matrix`, `cpp-random` |
| **OOP / Registros** | `cpp-class`, `cpp-struct` |
| **Operações & Expressões** | `cpp-op` (expressões até 12×12), `cpp-math` (12 funções de `<cmath>`), `cpp-string` (12 operações) |
| **Controle de Fluxo** | `cpp-if`, `cpp-switch`, `cpp-ternary` (`?:`), `cpp-for`, `cpp-while`, `cpp-do-while`, `cpp-loop-iter`, `cpp-loop-ret` |
| **Contêineres STL** | `cpp-vector` (28 modos), `cpp-map` (`map`/`unordered_map`, 12 modos), `cpp-set` (`set`/`unordered_set`, 12 modos), `cpp-adapter` (`stack`/`queue`/`deque`/`priority_queue`) |
| **Estrutura & Tempo** | `cpp-group` (Subfluxo), `cpp-delay` (`std::this_thread::sleep_for`) |
| **Saída & Visualização** | `cpp-output`, `cpp-plot`, `cpp-csv` |

**Headers já gerados em `board-cpp-eval.js` (27):** `<iostream>`, `<cstdio>`, `<fstream>`, `<sstream>`, `<vector>`, `<map>`, `<unordered_map>`, `<set>`, `<unordered_set>`, `<stack>`, `<queue>`, `<deque>`, `<functional>`, `<string>`, `<algorithm>`, `<numeric>`, `<cmath>`, `<tuple>`, `<utility>`, `<type_traits>`, `<stdexcept>`, `<limits>`, `<chrono>`, `<thread>`, `<optional>`, `<random>`, `<cctype>`.

---

## 3. Análise Profunda do que Está Faltando (por Domínio)

### Domínio 1 — Fundamentos, Tipos, Expressões & Pré-processador (`7 / 16`)
- [x] Tipos primitivos básicos (`int`, `double`, `bool`, `char`, `string`)
- [x] Operadores aritméticos, relacionais e lógicos (`cpp-op`, `cpp-ternary`)
- [x] Conversão básica (`cpp-cast`: `int`, `double`, `string`, `bool`)
- [x] Variáveis globais (`cpp-global`)
- [x] Cast explícito parcial e inferência básica (`auto`)
- [x] Literais numéricos e strings/chars
- [x] Escopo em funções e blocos livres
- [ ] **Inteiros de largura fixa e estendidos (`<cstdint>`):** `int8_t`, `int16_t`, `int32_t`, `int64_t`, `uint8_t`..`uint64_t`, `long long`, `unsigned long long`, `long double`, `size_t`, `_BitInt(N)` (C23)
- [ ] **Qualificadores e tempo de compilação:** `const`, `constexpr`, `consteval` (C++20), `constinit` (C++20), `volatile`, `static` local
- [ ] **Operações bit a bit (`bitwise`) e `<bit>` (C++20):** `&`, `|`, `^`, `~`, `<<`, `>>`, `std::popcount`, `std::countl_zero`, `std::rotl`/`rotr`, `std::bit_cast`, `<stdbit.h>` (C23)
- [ ] **Introspecção de tipos:** `sizeof`, `alignof`, `decltype`, `typeid` (`<typeinfo>`), `std::numeric_limits<T>`
- [ ] **Aliases e Namespaces:** `typedef`, `using Alias = ...`, `namespace Nome { ... }`
- [ ] **Pré-processador visual:** `#define` (macros/constantes), `#ifdef`/`#ifndef`/`#if`/`#elifdef` (C23)
- [ ] **Operador Spaceship (`<=>`) e `<compare>` (C++20):** comparação de três vias
- [ ] **Casts C++ específicos:** `static_cast`, `reinterpret_cast`, `const_cast`, `dynamic_cast`
- [ ] **Aritmética segura em C (`<stdckdint.h>`, C23):** `ckd_add`, `ckd_sub`, `ckd_mul`

### Domínio 2 — Controle de Fluxo & Tratamento de Erros (`7 / 13`)
- [x] `if` / `else if` / `else` (`cpp-if`)
- [x] `switch` / `case` / `default` (`cpp-switch`)
- [x] Operador ternário `?:` (`cpp-ternary`)
- [x] Loop `for` clássico (`cpp-for`)
- [x] Loop `while` (`cpp-while`)
- [x] Loop `do / while` (`cpp-do-while`)
- [x] Blocos internos de loop (`cpp-loop-iter`, `cpp-loop-ret`)
- [ ] **`break` e `continue` como blocos** (para interromper ou pular iterações dentro de loops em blocos)
- [ ] **`return` antecipado** (em funções `cpp-func` e subfluxos `cpp-group`)
- [ ] **Range-based `for` (`for (auto& x : container)` / C++20 com inicializador)** como bloco dedicado
- [ ] **Exceções (`try` / `catch` / `throw`):** atualmente os helpers lançam `std::runtime_error`, mas não há bloco visual que capture exceções
- [ ] **Asserções:** `assert()` (`<cassert>`) e `static_assert()` em tempo de compilação
- [ ] **`std::expected<T, E>` (`<expected>`, C++23):** tratamento de erros monádico sem exceções (`has_value`, `value`, `error`, `and_then`)

### Domínio 3 — Funções, Programação Funcional & Metaprogramação (`3 / 11`)
- [x] Declaração e chamada de funções (`cpp-func`)
- [x] Recursão básica via `cpp-func` / `cpp` livre
- [x] Subfluxos reutilizáveis (`cpp-group`)
- [ ] **Lambdas como bloco (`[captura](params) { ... }`)** com suporte a captura por valor/referência e lambdas genéricas/C++20
- [ ] **`std::function<R(Args...)>` e ponteiros para função** (passagem de callbacks entre blocos)
- [ ] **Sobrecarga de funções e parâmetros com valor padrão**
- [ ] **Passagem explícita por referência (`&`) e `const &`** nas portas de `cpp-func`
- [ ] **Templates (`template<typename T>`)** para funções e classes genéricas
- [ ] **Concepts e `requires` (`<concepts>`, C++20):** restrições visuais de tipo
- [ ] **Funções variádicas / Fold expressions** (`template<typename... Args>`)
- [ ] **Módulos C++20 (`export module` / `import`)**

### Domínio 4 — Tipos Compostos & Orientação a Objetos (`3 / 11`)
- [x] `struct` (`cpp-struct` em texto)
- [x] `class` (`cpp-class` em texto, gera `.hpp`)
- [x] Acesso básico a membros dentro de código livre
- [ ] **`enum` e `enum class` (`using enum` C++20)** como bloco visual
- [ ] **`union`** e structs/unions anônimos (C11)
- [ ] **`std::pair<A, B>` e `std::tuple<...>`** (criar, `std::get<i>`, `std::tie` e *structured bindings* `auto [a, b] = ...`)
- [ ] **`std::optional<T>` (`<optional>`, C++17)** como bloco (`has_value`, `value_or`, `nullopt`)
- [ ] **`std::variant<Ts...>` e `std::visit` (`<variant>`, C++17)**
- [ ] **`std::any` (`<any>`, C++17)**
- [ ] **OOP visual:** herança (`: public Base`), `virtual`, `override`, `final`, classes abstratas, construtores/destrutores (RAII)
- [ ] **Sobrecarga de operadores e `this` explícito (C++23)**

### Domínio 5 — Ponteiros, Referências & Memória Dinâmica (`0 / 11`)
- [ ] **Ponteiros crus (`T*`), endereço (`&x`), desreferência (`*p`) e `nullptr`**
- [ ] **Aritmética de ponteiros (`p + k`, `p[i]`, diferença de ponteiros)**
- [ ] **Referências (`T&`) e rvalue references (`T&&`, `std::move`, `std::forward`)**
- [ ] **Alocação dinâmica em C (`<cstdlib>`):** `malloc`, `calloc`, `realloc`, `free`
- [ ] **Manipulação de memória crua em C (`<cstring>`):** `memcpy`, `memmove`, `memset`, `memcmp`
- [ ] **Alocação dinâmica em C++:** `new`, `new[]`, `delete`, `delete[]`
- [ ] **Smart Pointer exclusivo (`std::unique_ptr<T>`, `std::make_unique` em `<memory>`)**
- [ ] **Smart Pointers compartilhados (`std::shared_ptr<T>`, `std::weak_ptr<T>`, `std::make_shared`)**
- [ ] **`std::span<T>` (`<span>`, C++20):** visão não-proprietária sobre arrays/vectors
- [ ] **Visualizador de ponteiros/endereços e memória** na Lousa (essencial para ensino de C/C++)
- [ ] **Allocators e `std::pmr` (`<memory_resource>`, C++17)**

### Domínio 6 — Contêineres STL & Estruturas de Dados (`6 / 13`)
- [x] `std::vector<T>` (`cpp-vector` — 28 modos)
- [x] `std::map<K, V>` e `std::unordered_map<K, V>` (`cpp-map` — 12 modos)
- [x] `std::set<T>` e `std::unordered_set<T>` (`cpp-set` — 12 modos)
- [x] `std::stack<T>` (`cpp-adapter`)
- [x] `std::queue<T>` e `std::priority_queue<T>` (`cpp-adapter`)
- [x] `std::deque<T>` (`cpp-adapter`)
- [ ] **`std::array<T, N>` (`<array>`)** — array de tamanho fixo em stack
- [ ] **`std::list<T>` e `std::forward_list<T>` (`<list>`, `<forward_list>`)** — listas duplamente/simplesmente encadeadas (`splice`, `merge`)
- [ ] **`std::multimap` / `std::multiset` e `unordered_multimap` / `unordered_multiset`** (`equal_range`, chaves duplicadas)
- [ ] **`std::bitset<N>` (`<bitset>`)** — manipulação visual de bits de largura fixa
- [ ] **`std::flat_map` e `std::flat_set` (`<flat_map>`, `<flat_set>`, C++23)**
- [ ] **`std::mdspan` (`<mdspan>`, C++23)** — visão multidimensional sobre dados contíguos
- [ ] **Arrays estilo C (`T arr[N]`)** com passagem segura e decaimento para ponteiro

### Domínio 7 — Strings, Formatação & Regex (`6 / 14`)
- [x] Concatenação, tamanho, `at`, `substr` (`cpp-string`)
- [x] Busca e substituição (`find`, `contains`, `replace`)
- [x] Transformação de caixa/espaços (`upper`, `lower`, `trim`, `reverse`)
- [x] Quebra de string (`split`)
- [x] Conversão string ↔ número via `cpp-cast` (`stoi`/`stod`/`to_string`)
- [x] `std::cout` / `std::cin` (`cpp`, `cpp-output`, `cpp-stdin`)
- [ ] **Operações faltantes em `cpp-string`:** `starts_with` / `ends_with` (C++20), `insert`, `erase`, `compare`, `join` (de `vector<string>`), `count` de caractere/substring
- [ ] **Classificação de caracteres (`<cctype>`):** `isalpha`, `isdigit`, `isalnum`, `isspace`, `ispunct`, `toupper`/`tolower` por caractere
- [ ] **`std::string_view` (`<string_view>`, C++17)** e strings UTF (`u8string`, `u16string`, `u32string`, `char8_t` C++20)
- [ ] **Formatação moderna (`<format>`, C++20 e `<print>`, C++23):** `std::format`, `std::print`, `std::println`
- [ ] **Streams e manipuladores (`<sstream>`, `<iomanip>`):** `stringstream`, `setw`, `setprecision`, `fixed`, `hex`/`oct`/`bin`
- [ ] **Expressões Regulares (`<regex>`):** `std::regex_match`, `std::regex_search`, `std::regex_replace`
- [ ] **Strings estilo C (`<cstring>` / `<cstdio>`):** `strlen`, `strcpy`/`strncpy`, `strcmp`, `strcat`, `strtok`, `snprintf`
- [ ] **Conversões rápidas sem alocação (`<charconv>`, C++17):** `std::to_chars`, `std::from_chars`

### Domínio 8 — Matemática, Numéricos & Aleatoriedade (`8 / 16`)
- [x] Trigonometria básica (`sin`, `cos`, `tan` em `rad`/`deg`)
- [x] Potência e raiz (`sqrt`, `pow`)
- [x] Logaritmos e exponencial (`log`, `log10`, `exp`)
- [x] Arredondamento e sinal (`abs`, `floor`, `ceil`, `round`)
- [x] Aleatórios uniformes escalar/vetor/matriz (`cpp-random`)
- [x] Matriz literal e exibição (`cpp-matrix`)
- [x] `min`/`max` e soma/média em `vector` (`cpp-vector`)
- [x] Operações escalar/vetor em `cpp-math`
- [ ] **Trigonometria inversa e hiperbólicas (`<cmath>`):** `asin`, `acos`, `atan`, `atan2`, `sinh`, `cosh`, `tanh`, `asinh`, `acosh`, `atanh`
- [ ] **Outras funções de `<cmath>`:** `cbrt`, `hypot`, `fmod`, `remainder`, `trunc`, `exp2`, `log2`, `fma`, `lerp` (C++20), `isnan`/`isinf`/`isfinite`
- [ ] **Constantes matemáticas (`<numbers>`, C++20):** `std::numbers::pi`, `e`, `sqrt2`, `phi`, `ln2`
- [ ] **Números complexos (`<complex>`):** `std::complex<double>` (módulo, fase, conjugado, operações)
- [ ] **Operações numéricas (`<numeric>`):** `std::gcd`, `std::lcm` (C++17), `std::midpoint` (C++20), `std::iota`, `std::partial_sum`, `std::adjacent_difference`, `std::inner_product`
- [ ] **Distribuições e semente em `cpp-random`:** semente fixa (`seed`), `normal_distribution`, `bernoulli_distribution`, `binomial_distribution`, `poisson_distribution`, `std::shuffle`
- [ ] **Álgebra Linear em `cpp-matrix`:** transposta, soma/produto de matrizes, produto escalar/vetorial, determinante, inversa, sistema linear
- [ ] **Aritmética racional em tempo de compilação (`<ratio>`)**

### Domínio 9 — Algoritmos da STL & Ranges (`7 / 15`)
- [x] Ordenação (`sort_asc`, `sort_desc` em `cpp-vector`)
- [x] Busca linear e contagem (`find`, `count` em `cpp-vector`)
- [x] Inversão e remoção de duplicatas (`reverse`, `unique`)
- [x] Extremos (`minmax_element` em `cpp-vector`)
- [x] Redução simples (`accumulate` soma/média)
- [x] Fatiamento e concatenação (`slice`, `concat`)
- [x] Transformação e filtro básico (`filter_map` em `cpp-vector`)
- [ ] **Busca binária e partição ordenada (`<algorithm>`):** `binary_search`, `lower_bound`, `upper_bound`, `equal_range`
- [ ] **Predicados em faixa:** `all_of`, `any_of`, `none_of`, `count_if`, `find_if`
- [ ] **Modificadores de sequência:** `transform` (unário/binário), `copy_if`, `remove_if`, `replace_if`, `rotate`, `partition`, `stable_sort`, `partial_sort`, `nth_element`
- [ ] **Operações de conjunto e permutação em faixas:** `merge`, `set_union`, `next_permutation`, `prev_permutation`, `std::clamp`
- [ ] **`std::ranges` e Views (`<ranges>`, C++20/23):** pipeline visual preguiçoso (`views::filter`, `views::transform`, `views::take`, `views::drop`, `views::zip`, `views::chunk`, `views::enumerate`)
- [ ] **Políticas de execução paralela (`<execution>`, C++17):** `std::execution::seq`, `par`, `par_unseq`
- [ ] **Algoritmos de Heap (`make_heap`, `push_heap`, `pop_heap`)**
- [ ] **Utilitários de valor (`std::swap`, `std::exchange`)** como blocos

### Domínio 10 — I/O, Arquivos, Filesystem & Tempo (`7 / 13`)
- [x] Saída padrão formatada por bloco (`cpp-output`)
- [x] Entrada interativa e em lote (`cpp-stdin`)
- [x] Leitura e escrita de CSV (`cpp-csv`)
- [x] Gráfico 2D básico (`cpp-plot`)
- [x] Cronômetro de execução (`__PD_TIME__`)
- [x] Atraso temporizado (`cpp-delay`)
- [x] Execução externa em janela (`detached` no `cpp_bridge.py`)
- [ ] **Arquivos de texto e binários em C++ (`<fstream>`):** `std::ifstream` / `std::ofstream` genéricos (ler linha a linha, ler tudo, gravar/anexar, modo binário `std::ios::binary`)
- [ ] **Arquivos em C (`<cstdio>`):** `fopen`, `fclose`, `fread`, `fwrite`, `fprintf`, `fscanf`, `fseek`
- [ ] **Sistema de arquivos (`<filesystem>`, C++17):** `path`, `exists`, `file_size`, `create_directories`, `directory_iterator`, `copy_file`, `remove`
- [ ] **Tempo e Calendário (`<chrono>`, C++11/20):** `system_clock`, `steady_clock`, `duration_cast`, `year_month_day`, medição de blocos específicos
- [ ] **Argumentos de linha de comando (`argc`, `argv`)** e variáveis de ambiente (`std::getenv`)
- [ ] **Localização e Streams amplos (`<locale>`, `wcout`/`wstring`)**

### Domínio 11 — Concorrência, Paralelismo Multi-Core, SIMD & Corrotinas (`1 / 18`)
- [x] `std::this_thread::sleep_for` (usado internamente por `cpp-delay`)
- [ ] **Threads (`<thread>`):** `std::thread`, `std::jthread` (C++20 com `stop_token`), `join`/`detach`, `hardware_concurrency`
- [ ] **Loop Paralelo Multi-Core (`cpp-parallel-for` via OpenMP):** `#pragma omp parallel for` com `schedule(static|dynamic|guided)`, `reduction(+|*|min|max)`, controle de `num_threads` e flag `-fopenmp`
- [ ] **Pool de Threads (`cpp-thread-pool`):** fila de tarefas concorrente reutilizável distribuindo carga entre os núcleos disponíveis (`std::thread::hardware_concurrency()`)
- [ ] **SIMD / Vetorização (`#pragma omp simd`, `std::experimental::simd`, AVX2/NEON):** processamento vetorial em registradores da CPU com flags de vetorização
- [ ] **Sincronização OpenMP:** `#pragma omp critical`, `#pragma omp atomic`, `#pragma omp barrier`, `#pragma omp task` / `taskwait`
- [ ] **Algoritmos Paralelos STL (`<execution>`, C++17):** `std::execution::par` / `par_unseq` integrados ao link com `-ltbb` no Linux/Windows
- [ ] **Benchmark de Speedup Multi-Core (`cpp-par-bench`):** comparação automática de 1 núcleo × N núcleos com exibição de *speedup* e eficiência paralela
- [ ] **Mutexes e Locks (`<mutex>`, `<shared_mutex>`):** `std::mutex`, `std::lock_guard`, `std::unique_lock`, `std::scoped_lock`, `std::shared_mutex`
- [ ] **Variáveis de condição (`<condition_variable>`):** `wait`, `notify_one`, `notify_all`
- [ ] **Primitivas C++20 (`<latch>`, `<barrier>`, `<semaphore>`):** `counting_semaphore`, `latch`, `barrier`
- [ ] **Operações atômicas (`<atomic>`):** `std::atomic<T>`, `atomic_ref` (C++20), `fetch_add`, `compare_exchange_strong`
- [ ] **Tarefas assíncronas (`<future>`):** `std::async`, `std::future`, `std::promise`, `std::packaged_task`
- [ ] **Concorrência em C11 (`<threads.h>`, `<stdatomic.h>`):** `thrd_create`, `mtx_lock`, `_Atomic`
- [ ] **Corrotinas C++20 (`<coroutine>`):** `co_await`, `co_yield`, `co_return`
- [ ] **Geradores C++23 (`<generator>`):** `std::generator<T>`
- [ ] **Thread-local storage (`thread_local` / `_Thread_local`)**
- [ ] **Chamada única segura (`std::call_once` / `std::once_flag`)**

### Domínio 12 — Infraestrutura da Lousa, C/C++23 & Bridge (`5 / 10`)
- [x] Compilação e execução C/C++ local via `server/cpp_bridge.py` (Windows + Linux sem dependências)
- [x] Streaming em tempo real + `stdin` interativo (`POST /run_stream` + `/run_stdin`)
- [x] Suporte a headers auxiliares gerados (`PaperDashGlobals.hpp` + classes `.hpp`)
- [x] Detecção automática de SO e flags (`-lm`, `-pthread`)
- [x] Debugger GDB/MI no módulo C/C++ Studio
- [ ] **Debugger passo a passo integrado nos blocos da Lousa** (destacar o bloco ativo, inspecionar portas em tempo real com GDB)
- [ ] **Sanitizers e análise em tempo de execução:** suporte a `-fsanitize=address,undefined` no `cpp_bridge.py` para detectar vazamentos/UB visualmente
- [ ] **Seleção do padrão C++23 / C23 na Lousa** (atualmente a Lousa fixa `-std=c++20` / `-std=c11`)
- [ ] **Múltiplos arquivos `.cpp` / `.c`** e bibliotecas externas configuráveis no `cpp_bridge.py`
- [ ] **Visualização de estruturas encadeadas e gráficos avançados:** inspetor visual de ponteiros/árvores/grafos + histograma/barras/heatmap em `cpp-plot`

### Domínio 13 — Programação em GPU (CUDA, OpenCL, SYCL & Compute Shaders) (`0 / 12`)
- [ ] **Detecção de GPU & SDK no `cpp_bridge.py` (`/health`):** detectar `nvcc` (CUDA), OpenCL (`libOpenCL`), SYCL (`icpx`/`clang++ -fsycl`), Vulkan/`glslc` e reportar modelo da GPU (`nvidia-smi` / `clinfo` / `vulkaninfo`)
- [ ] **Bloco Buffer GPU (`cpp-gpu-buffer`):** alocação na VRAM (`cudaMalloc`/`clCreateBuffer`), transferência Host ↔ Device (`cudaMemcpy` H2D/D2H) e Unified Memory (`cudaMallocManaged`)
- [ ] **Bloco Kernel GPU (`cpp-gpu-kernel`):** definição de kernel (`__global__` em CUDA, kernel OpenCL ou GLSL compute), configuração de `grid`/`block` (`dim3`) e índice global (`blockIdx * blockDim + threadIdx`)
- [ ] **Bloco Parallel Map / Transform em GPU (`cpp-gpu-map`):** aplica expressão matemática elemento-a-elemento sobre `vector`/matriz diretamente na GPU sem boilerplate
- [ ] **Bloco Redução Paralela em GPU (`cpp-gpu-reduce`):** soma, produto, `min`, `max` e produto escalar otimizados com memória compartilhada (`__shared__`)
- [ ] **Bloco Multiplicação de Matrizes em GPU (`cpp-gpu-matmul`):** multiplicação *tiled* em memória compartilhada (com opção cuBLAS/rocBLAS)
- [ ] **Streams & Eventos GPU (`cudaStream_t`, `cudaEventRecord`, `cudaDeviceSynchronize`):** sobreposição de transferência e computação + cronometragem precisa na GPU
- [ ] **OpenMP Target Offload / OpenACC (`#pragma omp target teams distribute parallel for`):** offload de loops C++ padrão para GPU sem reescrever kernel
- [ ] **Compute Shaders Portáteis (Vulkan Compute / OpenGL Compute):** execução em GPUs NVIDIA, AMD e Intel integradas (incluindo Linux Wayland/X11)
- [ ] **SYCL / oneAPI (`sycl::queue`, `sycl::buffer`, `parallel_for`):** programação heterogênea moderna em C++ puro
- [ ] **Fallback automático para CPU Multi-Core:** quando não houver GPU/SDK no host, compila automaticamente com OpenMP na CPU exibindo aviso discreto
- [ ] **Comparador Visual CPU vs GPU (`cpp-gpu-bench`):** mede separadamente tempo H2D, tempo de kernel, tempo D2H e *speedup* total

### Domínio 14 — Interfaces Gráficas Otimizadas (ImGui, SDL2/GLFW, Raylib & Renderização) (`0 / 12`)
- [ ] **Detecção automática de bibliotecas gráficas no `cpp_bridge.py` (`pkg-config`):** detectar `sdl2`/`sdl3`, `glfw3`, `raylib`, `sfml`, `gl`/`vulkan` e `imgui`, expondo disponibilidade no `/health`
- [ ] **Bloco Janela & Loop de Renderização (`cpp-gui-window`):** cria janela nativa acelerada por hardware, gerencia loop principal, `deltaTime`, limite de FPS, VSync e encerramento limpo
- [ ] **Bloco Canvas 2D Acelerado (`cpp-gui-canvas`):** primitivas 2D (linhas, círculos, retângulos, polígonos, curvas, texto) com *batch rendering* (SDL2/Raylib/OpenGL)
- [ ] **Bloco Widgets Imediatos — Dear ImGui (`cpp-gui-panel`, `cpp-gui-widgets`):** janelas dockáveis, botões, sliders, inputs, checkboxes, combos e tabelas com baixíssimo overhead de CPU
- [ ] **Bloco Gráfico Live 60+ FPS (`cpp-gui-liveplot` / ImPlot):** plotagem em tempo real conectada a simulações C++, loops paralelos ou buffers de GPU
- [ ] **Bloco Eventos & Input (`cpp-gui-input`):** teclado, mouse (posição, clique, arraste, scroll), redimensionamento de janela e atalhos
- [ ] **Otimizações de Renderização:** *double/triple buffering*, redesenho sob demanda (*on-demand redraw* quando o estado não muda), VSync e separação **thread de simulação (worker) × thread de renderização (UI)** via fila *lock-free* / *double-buffered state*
- [ ] **Estilização, Fontes & HiDPI (`cpp-gui-theme`):** temas claro/escuro, fontes TTF e escala HiDPI (essencial em Linux Wayland/X11 e Windows)
- [ ] **Texturas, Sprites & Shaders GLSL (`cpp-gui-shader`):** upload de texturas na GPU e *fragment/vertex shaders* customizados
- [ ] **Câmera 2D/3D & Viewport (`cpp-gui-camera`):** pan, zoom suave e projeção ortográfica/perspectiva
- [ ] **Integração Direta com Blocos da Lousa:** ligar saídas de `cpp-vector`, `cpp-matrix`, `cpp-parallel-for` e `cpp-gpu-*` diretamente aos widgets/canvas da janela nativa
- [ ] **Modo `detached` dedicado para GUI no `cpp_bridge.py`:** iniciar o binário gráfico diretamente (sem abrir terminal wrapper no Linux), preservando `DISPLAY`/`WAYLAND_DISPLAY` e encerrando recursos ao fechar a janela

---

## 4. Arquitetura Técnica de Implementação (Multi-Core, GPU & GUI)

### 4.1 Novos Módulos na Lousa (`js/modulos/lousa/blocos-cpp/`)
1. **`board-cpp-parallel.js`:** blocos `cpp-parallel-for`, `cpp-thread-pool`, `cpp-thread-sync` (`mutex`/`atomic`/`barrier`) e `cpp-par-bench`.
   - Gera `#include <omp.h>` / `#include <thread>` / `#include <atomic>` e solicita o perfil `openmp` ao `cpp_bridge.py`.
2. **`board-cpp-gpu.js`:** blocos `cpp-gpu-buffer`, `cpp-gpu-kernel`, `cpp-gpu-map`, `cpp-gpu-reduce`, `cpp-gpu-matmul` e `cpp-gpu-bench`.
   - Permite escolher o backend (`auto`, `cuda`, `opencl`, `vulkan-compute`, `cpu-fallback`).
   - No modo `cuda`, gera `main.cu` e invoca `nvcc`; no modo `opencl`/`vulkan`, gera C++20 linkado com `-lOpenCL` / `-lvulkan`.
3. **`board-cpp-gui.js`:** blocos `cpp-gui-window`, `cpp-gui-panel`, `cpp-gui-widgets`, `cpp-gui-canvas`, `cpp-gui-liveplot`, `cpp-gui-input` e `cpp-gui-camera`.
   - Backend padrão recomendado pela relação simplicidade × performance: **Dear ImGui + GLFW/SDL2 + OpenGL3** (para dashboards/ferramentas) e **Raylib** (para visualizações 2D/3D e jogos educacionais com 1 header).
   - Sempre envia `detached: true` e `gui_app: true` para abrir a janela nativa diretamente sem bloquear o servidor nem abrir terminal extra.

### 4.2 Evolução Necessária no `server/cpp_bridge.py`
- **Perfis de compilação seguros (`profiles`):** em vez de liberar flags arbitrárias, aceitar uma lista controlada de perfis (`openmp`, `tbb`, `cuda`, `opencl`, `sdl2`, `glfw`, `raylib`, `imgui`) resolvidos no servidor via `pkg-config` (Linux/macOS) ou caminhos detectados (Windows/MSYS2):
  - `openmp` → `-fopenmp`
  - `tbb` → `-ltbb`
  - `cuda` → compila `main.cu` com `nvcc -O3`
  - `sdl2` / `glfw` / `raylib` → `pkg-config --cflags --libs <lib>` (com cache no `/health`)
- **Expansão de `/health`:** incluir bloco `capabilities`:
  ```json
  {
    "cpu_cores": 8,
    "openmp": true,
    "gpu": { "cuda": false, "opencl": true, "vulkan": true, "device": "..." },
    "gui": { "sdl2": true, "glfw3": false, "raylib": false, "imgui": false }
  }
  ```
- **Interface adaptativa (`PaperDashPlatform`):** usar `capabilities` do `/health` para ativar automaticamente o melhor backend disponível na máquina (ex.: usar CUDA se houver `nvcc`, senão OpenCL/Vulkan, senão OpenMP CPU) e exibir o comando exato de instalação caso falte alguma biblioteca no Linux (`sudo apt install libsdl2-dev libglfw3-dev ...`).

---

## 5. Roadmap Priorizado para Atingir 100%

| Fase | Foco Principal | Itens-Chave | Progresso Estimado |
|:---:|---|---|---:|
| **Fase 1** | **Controle de Fluxo & Tipos Básicos** | `break`/`continue`/`return`, `range-for`, `try`/`catch`, `<cstdint>`, `enum`/`enum class`, `pair`/`tuple`, `optional`, restante de `<cmath>` e `<cctype>` | **32% → 48%** |
| **Fase 2** | **Memória, Ponteiros & Contêineres Restantes** | Ponteiros/referências, `new`/`delete`, `malloc`/`free`, `unique_ptr`/`shared_ptr`, `span`, `array`, `list`, `bitset`, `multimap`/`multiset` | **48% → 62%** |
| **Fase 3** | **Algoritmos, Ranges, Arquivos & Regex** | `binary_search`/`lower_bound`, `all_of`/`transform`/`remove_if`, `<ranges>` views, `ifstream`/`ofstream`, `<filesystem>`, `<regex>`, `<format>`/`<print>` | **62% → 74%** |
| **Fase 4** | **Multi-Core CPU, Threads & SIMD** | `cpp-parallel-for` (OpenMP `-fopenmp`), `cpp-thread-pool`, `std::thread`/`jthread`, `mutex`, `atomic`, `async`/`future`, SIMD, `std::execution::par`, benchmark de speedup | **74% → 84%** |
| **Fase 5** | **Programação em GPU & Interfaces Gráficas Otimizadas** | Perfis no `cpp_bridge.py`, `cpp-gpu-buffer`/`kernel`/`map`/`reduce` (CUDA/OpenCL/Vulkan + fallback CPU), `cpp-gui-window`/`widgets`/`canvas`/`liveplot` (ImGui/SDL2/Raylib, VSync, worker+UI) | **84% → 95%** |
| **Fase 6** | **C23/C++23 Completo, Templates & Depuração Visual** | Lambdas/Templates/Concepts, Corrotinas/Generators, `-std=c++23`/`-std=c23`, Sanitizers (`ASan`/`UBSan`), GDB passo a passo direto nos blocos da Lousa | **95% → 100%** |

---

### Como atualizar este documento
Sempre que um item for implementado:
1. Marque `[ ]` como `[x]` na lista acima.
2. Recalcule o contador do domínio e o total (`implementadas / 185`) na tabela da **Seção 1**.
