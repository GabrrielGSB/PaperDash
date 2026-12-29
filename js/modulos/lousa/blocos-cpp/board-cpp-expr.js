/* Faz as contas escritas nos blocos de C/C++ para mostrar o valor na tela, sem transformar o texto em código.
   A lousa pode ter vindo de outra pessoa. Por isso, aqui só existem números, textos, as variáveis do bloco, os operadores
   do C++ e as funções da lista abaixo. Qualquer outra coisa é um erro, e quem chamou mostra "?". Nunca use eval nem
   new Function para isto.
   Cada parte da conta tem um tipo, como no programa: "int", "double", "bool", "char", "string" ou null (não dá para saber).
   É ele que diz se 5 / 2 é 2 ou 2,5. */
(() => {
  const fail = (what) => { throw new Error(`Conta não reconhecida: ${what}`); };

  /* ---------- tipos ---------- */

  // Todo tipo inteiro é "int" aqui: o tamanho não entra na conta
  function kindOf(type) {
    const t = String(type || "").replace(/\b(?:const|constexpr|static|inline)\b|&|\bstd\s*::/g, " ").trim().replace(/\s+/g, " ");
    if (/^(?:(?:long )?double|float)$/.test(t)) return "double";
    if (/^(?:(?:unsigned|signed|long|short|int) ?)+$|^(?:size_t|ptrdiff_t|u?int(?:8|16|32|64)_t)$/.test(t)) return "int";
    return t === "bool" || t === "char" || t === "string" ? t : null;
  }

  const num = (v) => (typeof v === "number" || typeof v === "boolean" ? v : fail(v));

  // O valor guardado em uma variável deste tipo
  function cast(v, kind) {
    if (kind === "int") return Math.abs(num(v)) < 2 ** 63 ? Math.trunc(v) : fail(v); // infinito não cabe em um inteiro
    if (kind === "double") return Number(num(v));
    if (kind === "bool") return Number(num(v)) !== 0; // em C++, NaN é verdadeiro
    if (kind === "char" || kind === "string") return typeof v === "string" && (kind === "string" || v.length === 1) ? v : fail(v);
    return v;
  }

  // O tipo da conta entre dois números
  const joined = (a, b) => (a === "string" || b === "string" ? "string" : a === "double" || b === "double" ? "double" : a && b ? "int" : null);
  const whole = (kind) => kind === "int" || kind === "bool";

  /* ---------- operadores e funções ---------- */

  const math = (fn) => (a, b) => fn(num(a), num(b));
  // Texto só se compara e se junta com texto
  const alike = (fn) => (a, b) => ((typeof a === "string") === (typeof b === "string") ? fn(a, b) : fail(`${a} e ${b}`));
  const BINARY = {
    "|": math((a, b) => a | b), "^": math((a, b) => a ^ b), "&": math((a, b) => a & b), "<<": math((a, b) => a << b), ">>": math((a, b) => a >> b),
    "==": alike((a, b) => a == b), "!=": alike((a, b) => a != b), "<": alike((a, b) => a < b), "<=": alike((a, b) => a <= b), ">": alike((a, b) => a > b), ">=": alike((a, b) => a >= b),
    "+": alike((a, b) => (typeof a === "string" && a.length + b.length > 10000 ? fail("texto longo demais") : a + b)),
    "-": math((a, b) => a - b), "*": math((a, b) => a * b)
  };
  const COMPARE = ["==", "!=", "<", "<=", ">", ">="], ARITHMETIC = ["+", "-", "*", "/", "%"];

  // A divisão e o resto dependem dos tipos
  function operation(op, a, b) {
    if (op !== "/" && op !== "%") return BINARY[op];
    const kind = joined(a, b), ints = whole(a) && whole(b);
    return (x, y) => {
      num(x);
      if (ints && !num(y)) fail("divisão por zero");
      if (op === "%") return x % num(y);
      if (ints) return Math.trunc(x / y);
      // Sem saber o tipo, só vale a conta que dá no mesmo com inteiros e com reais
      if (!kind && Number.isInteger(+x) && Number.isInteger(+num(y)) && x % y !== 0) fail("divisão de tipo desconhecido");
      return x / num(y);
    };
  }

  // Funções do C++ com o mesmo resultado aqui: [quantos valores recebe, conta, tipo do resultado]. Sem tipo, é real
  const same = (...kinds) => kinds.reduce(joined, "int");
  const FUNCS = new Map(Object.entries({
    abs: [1, Math.abs, same], fabs: [1, Math.abs], sqrt: [1, Math.sqrt], cbrt: [1, Math.cbrt], pow: [2, Math.pow], hypot: [2, Math.hypot],
    exp: [1, Math.exp], log: [1, Math.log], log2: [1, Math.log2], log10: [1, Math.log10],
    sin: [1, Math.sin], cos: [1, Math.cos], tan: [1, Math.tan], asin: [1, Math.asin], acos: [1, Math.acos], atan: [1, Math.atan], atan2: [2, Math.atan2],
    sinh: [1, Math.sinh], cosh: [1, Math.cosh], tanh: [1, Math.tanh],
    floor: [1, Math.floor], ceil: [1, Math.ceil], trunc: [1, Math.trunc], round: [1, (x) => Math.sign(x) * Math.round(Math.abs(x))], // o meio se afasta do zero
    fmod: [2, (a, b) => a % b], min: [2, Math.min, same], max: [2, Math.max, same]
  }));
  const STRING_METHODS = new Map(Object.entries({ size: [(s) => s.length, "int"], length: [(s) => s.length, "int"], empty: [(s) => !s.length, "bool"] }));

  /* ---------- do texto às peças ---------- */

  // Do que se faz por último ao que se faz primeiro
  const LEVELS = [["||"], ["&&"], ["|"], ["^"], ["&"], ["==", "!="], ["<", "<=", ">", ">="], ["<<", ">>"], ["+", "-"], ["*", "/", "%"]];
  const ASSIGN = ["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>="];
  const WORDS = new Map([["and", "&&"], ["or", "||"], ["not", "!"]]);
  const ESCAPES = { n: "\n", t: "\t", r: "\r", 0: "\0", "\\": "\\", '"': '"', "'": "'" };
  const TYPE_WORDS = /^(?:unsigned|signed|long|short|int|size_t|ptrdiff_t|auto|double|float|char|bool|string|u?int(?:8|16|32|64)_t)$/;
  const TOKEN = /\s*(?:(0[xX][0-9a-fA-F]+)[lLuU]*(?![\w.])|((?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)([fFlLuU]*)(?![\w.])|([A-Za-z_]\w*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|(<<=|>>=|\+\+|--|&&|\|\||<<|>>|::|[-+*/%&|^=!<>]=|[-+*/%&|^=!<>~?:(),.;{}[\]]))/y;
  const unquote = (text) => text.replace(/\\(.)/g, (_, c) => ESCAPES[c] ?? fail(`\\${c}`));

  // Cada peça tem uma chave só: value (número ou texto, com o tipo em kind), name ou op
  function tokenize(text) {
    const tokens = [], src = String(text ?? "").trimEnd();
    for (TOKEN.lastIndex = 0; TOKEN.lastIndex < src.length;) {
      const at = TOKEN.lastIndex, m = TOKEN.exec(src);
      if (!m) fail(src.slice(at, at + 20));
      const [, hex, decimal, suffix, name, quoted, op] = m;
      if (hex) tokens.push({ value: Number(hex), kind: "int" });
      else if (decimal) tokens.push(/^0\d/.test(decimal) ? fail(decimal) : { value: Number(decimal), kind: /[.eE]/.test(decimal) || /f/i.test(suffix) ? "double" : "int" }); // 010 é oito em C++
      else if (name) tokens.push(WORDS.has(name) ? { op: WORDS.get(name) } : { name });
      else if (quoted) tokens.push({ value: cast(unquote(quoted.slice(1, -1)), quoted[0] === '"' ? "string" : "char"), kind: quoted[0] === '"' ? "string" : "char" });
      else tokens.push({ op });
    }
    return tokens;
  }

  /* ---------- das peças à conta ---------- */

  // Cada parte vira { kind, run }: o tipo e uma função que recebe as variáveis (Map de nome para valor).
  // `types` (Map de nome para tipo) diz o tipo das variáveis e recebe o das que forem declaradas
  function reader(text, types) {
    const tokens = tokenize(text);
    let at = 0, strangers = 0; // funções que não se conhece
    const is = (op) => tokens[at]?.op === op;
    const take = (...ops) => (tokens[at]?.op && ops.includes(tokens[at].op) ? tokens[at++].op : null);
    const need = (op) => take(op) || fail(`falta ${op}`);
    const takeWord = (word) => tokens[at]?.name === word && Boolean(++at);
    const needName = () => tokens[at]?.name && tokens[at++].name || fail("falta um nome");
    const kindOfVar = (name) => types.get(name) || null;
    const read = (name) => ({ kind: kindOfVar(name), run: (vars) => (vars.has(name) ? vars.get(name) : fail(name)) });
    const list = () => { const parts = [assign()]; while (take(",")) parts.push(assign()); return parts; };
    // Verdadeiro ou falso, como em um if. Um texto não serve
    const truth = ({ kind, run }) => (kind === "string" ? fail("texto como condição") : (vars) => { const v = run(vars); return typeof v === "string" ? v !== "\0" : cast(v, "bool"); });

    // Um tipo escrito aqui, como "const unsigned int". Sem um, não sai do lugar
    function takeType() {
      const start = at, words = [];
      takeWord("const");
      if (tokens[at]?.name === "std" && tokens[at + 1]?.op === "::" && tokens[at + 2]?.name === "string") at += 2;
      while (TYPE_WORDS.test(tokens[at]?.name || "")) words.push(tokens[at++].name);
      if (!words.length) at = start;
      return words.join(" ");
    }

    // Soma `by` à variável; devolve o valor novo ou, em i++, o de antes
    function step(name, by, before) {
      const { kind, run } = read(name);
      return { kind, run: (vars) => { const old = Number(num(run(vars))); vars.set(name, old + by); return before ? old : old + by; } };
    }

    const converted = (type, { run }) => { const kind = kindOf(type) || fail(type); return { kind, run: (vars) => cast(run(vars), kind) }; };

    function primary() {
      const type = takeType();
      if (type) { need("("); const inside = assign(); need(")"); return converted(type, inside); } // int(x)
      const token = tokens[at++];
      if (!token) fail("conta incompleta");
      if ("value" in token) return { kind: token.kind, run: () => token.value };
      if (token.op === "(") {
        const parts = list();
        need(")");
        return parts.length === 1 ? parts[0] : { kind: parts.at(-1).kind, run: (vars) => parts.map((part) => part.run(vars)).at(-1) };
      }
      let { name } = token;
      if (!name) fail(token.op);
      if (name === "true" || name === "false") return { kind: "bool", run: () => name === "true" };
      if (name === "static_cast") {
        need("<");
        const target = takeType();
        need(">");
        need("(");
        const inside = assign();
        need(")");
        return converted(target, inside);
      }
      const std = name === "std" && take("::");
      if (std) name = needName();
      if (!take("(")) return std ? fail(name) : read(name);
      const args = take(")") ? [] : list();
      if (args.length) need(")");
      const [count, fn, kind] = FUNCS.get(name) || [];
      // Uma função que não se conhece só atrapalha se a conta passar por ela
      if (!fn || args.length !== count) { strangers++; return { kind: null, run: () => fail(name) }; }
      return { kind: kind ? kind(...args.map((arg) => arg.kind)) : "double", run: (vars) => fn(...args.map((arg) => Number(num(arg.run(vars))))) };
    }

    function postfix() {
      const name = tokens[at]?.name;
      let value = primary();
      if (name && tokens[at - 1].name === name) {
        const op = take("++", "--");
        if (op) return step(name, op === "++" ? 1 : -1, true);
      }
      while (take(".")) {
        const [method, kind] = STRING_METHODS.get(needName()) || fail("."), { run } = value;
        need("(");
        need(")");
        value = { kind, run: (vars) => { const s = run(vars); return typeof s === "string" ? method(s) : fail(s); } };
      }
      return value;
    }

    function unary() {
      if (is("(")) { // (double)x
        const start = at++, type = takeType();
        if (type && take(")")) return converted(type, unary());
        at = start;
      }
      const op = take("+", "-", "!", "~", "++", "--");
      if (!op) return postfix();
      if (op === "++" || op === "--") return step(needName(), op === "++" ? 1 : -1, false);
      const value = unary(), { run } = value, kind = whole(value.kind) ? "int" : value.kind;
      if (op === "!") { const test = truth(value); return { kind: "bool", run: (vars) => !test(vars) }; }
      if (op === "~") return { kind: "int", run: (vars) => ~num(run(vars)) };
      return { kind, run: op === "-" ? (vars) => -num(run(vars)) : (vars) => +num(run(vars)) };
    }

    function binary(level) {
      if (level === LEVELS.length) return unary();
      let left = binary(level + 1);
      for (let op; (op = take(...LEVELS[level]));) {
        const a = left, b = binary(level + 1);
        if (op === "||" || op === "&&") {
          const x = truth(a), y = truth(b);
          left = { kind: "bool", run: op === "||" ? (vars) => x(vars) || y(vars) : (vars) => x(vars) && y(vars) };
        } else {
          const fn = operation(op, a.kind, b.kind);
          left = { kind: COMPARE.includes(op) ? "bool" : ARITHMETIC.includes(op) ? joined(a.kind, b.kind) : "int", run: (vars) => fn(a.run(vars), b.run(vars)) };
        }
      }
      return left;
    }

    function assign() {
      const start = at, name = tokens[at]?.name, left = binary(0);
      if (take("?")) {
        const test = truth(left), yes = assign();
        need(":");
        const no = assign(), kind = yes.kind === no.kind ? yes.kind : joined(yes.kind, no.kind);
        return { kind, run: (vars) => cast((test(vars) ? yes : no).run(vars), kind) };
      }
      const op = take(...ASSIGN);
      if (!op) return left;
      if (!name || at - start !== 2) fail(op); // só uma variável recebe valor
      const value = assign(), { kind, run } = left;
      const fn = op !== "=" && operation(op.slice(0, -1), kind, value.kind);
      return { kind, run: (vars) => {
        if (!types.has(name)) fail(name);
        const next = cast(fn ? fn(run(vars), value.run(vars)) : value.run(vars), kind);
        vars.set(name, next);
        return next;
      } };
    }

    // Depois do tipo: "i = 0, j = 10". Uma variável sem valor existe, mas ainda não pode ser lida
    function declaration(type, declare = (name, kind) => types.set(name, kind)) {
      const parts = [];
      do {
        const name = needName(), value = take("=") ? assign() : null, kind = type.includes("auto") ? value?.kind : kindOf(type);
        declare(name, kind || null);
        parts.push((vars) => { if (value) vars.set(name, cast(value.run(vars), kind)); else vars.delete(name); });
      } while (take(","));
      return (vars) => { for (const part of parts) part(vars); };
    }

    return {
      list, truth, declaration, takeType, take, need, takeWord, is,
      get at() { return at; }, set at(value) { at = value; }, get strangers() { return strangers; },
      tokens, end: () => at === tokens.length || fail(tokens[at].op ?? tokens[at].name ?? tokens[at].value)
    };
  }

  function expression(text, types) {
    const r = reader(text, types), parts = r.list();
    r.end();
    return { kind: parts.at(-1).kind, parts, truth: r.truth, run: (vars) => { let last; for (const part of parts) last = part.run(vars); return last; } };
  }

  /* ---------- o corpo de uma função ---------- */

  const LEAVES = /^(?:return|for|while|do|switch|case|default|try|catch|goto|break|continue|else)$/, STOPS = /^(?:throw|exit|abort)$/;
  const PRINTS = /^(?:cout|cerr|clog|printf|puts)$/, WRITES = [...ASSIGN, "++", "--"];

  // Segue o corpo como o programa: variáveis locais, contas, if e else, até o return. Cada comando vira uma função que
  // devolve { value } se chegou a um return
  function functionBody(text, types) {
    const r = reader(text, types), { take, need, takeWord } = r;
    const scopes = [new Set(types.keys())];
    // Uma variável com o nome de outra de fora do bloco esconderia a de fora
    const declare = (name, kind) => {
      if (scopes.some((scope) => scope.has(name))) fail(name);
      scopes.at(-1).add(name);
      types.set(name, kind);
    };

    function block(open) {
      const steps = [];
      while (open ? !take("}") : r.at < r.tokens.length) steps.push(statement());
      return (vars) => { for (const run of steps) { const done = run(vars); if (done) return done; } };
    }

    function inner() {
      scopes.push(new Set());
      const run = statement();
      scopes.pop();
      return run;
    }

    function statement() {
      if (take(";")) return () => {};
      if (take("{")) {
        scopes.push(new Set());
        const run = block(true);
        scopes.pop();
        return run;
      }
      if (takeWord("return")) {
        const parts = r.list();
        need(";");
        return (vars) => { let value; for (const part of parts) value = part.run(vars); return { value, kind: parts.at(-1).kind }; };
      }
      if (takeWord("if")) {
        need("(");
        const test = r.truth(r.list().at(-1));
        need(")");
        const yes = inner(), no = takeWord("else") ? inner() : null;
        return (vars) => (test(vars) ? yes(vars) : no?.(vars));
      }
      const start = r.at, before = r.strangers, first = r.tokens[start + (r.tokens[start]?.name === "std" ? 2 : 0)]?.name || "";
      if (PRINTS.test(first)) return skip(true);
      // O programa para aqui, e não há valor. Só importa se a conta passar por este comando
      if (STOPS.test(first)) { skip(true); return () => fail(first); }
      try {
        const type = r.takeType(), run = type ? r.declaration(type, declare) : r.list();
        need(";");
        if (r.strangers > before) fail("função desconhecida");
        return type ? run : (vars) => { for (const part of run) part.run(vars); };
      } catch (_) {
        r.at = start;
        return skip(false);
      }
    }

    // Um comando que não se sabe fazer. Se ele não sai da função, a conta segue sem as variáveis que ele usa: podem ter
    // mudado. Escrever na tela não muda nenhuma
    function skip(prints) {
      const words = [];
      let writes = false, depth = 0;
      for (; !(depth === 0 && r.is(";")); r.at++) {
        const token = r.tokens[r.at] || fail("falta ;");
        if (token.op === "{" || token.op === "}" || LEAVES.test(token.name || "")) fail(token.op || token.name);
        if (token.op === "(") depth++;
        else if (token.op === ")") depth--;
        if (WRITES.includes(token.op)) writes = true;
        if (token.name) words.push(token.name);
      }
      need(";");
      return prints && !writes ? () => {} : (vars) => { words.forEach((name) => vars.delete(name)); };
    }

    const run = block(false);
    return (vars) => run(vars) || fail("sem return");
  }

  Object.assign(BoardEditor, {
    // "const unsigned int&" → "int"; null se não for um número, um texto ou um verdadeiro/falso
    cppScalarKind: kindOf,

    // Lê uma conta uma vez e devolve a função que a faz: (Map de nome para valor) → valor. As atribuições mudam o Map.
    // `types` é um Map de nome para tipo. Dá erro se o texto não for uma conta ou usar um nome que não está no Map
    compileCppExpr(text, types = new Map()) {
      return expression(text, types).run;
    },

    // O mesmo, para uma condição: verdadeiro ou falso
    compileCppCond(text, types = new Map()) {
      const { parts, run, kind, truth } = expression(text, types);
      return truth(parts.length === 1 ? parts[0] : { kind, run });
    },

    // O começo de um for: uma conta ou uma declaração, como "int i = 0, j = 10". Põe em `types` o tipo das variáveis
    // declaradas: leia o começo antes da condição e do passo
    compileCppForInit(text, types = new Map()) {
      const r = reader(text, types), type = r.takeType();
      if (!type) return expression(text, types).run;
      const run = r.declaration(type);
      r.end();
      return run;
    },

    // O tipo da conta entre valores destes tipos; null se não dá para saber
    joinCppKinds(kinds) {
      return kinds.length === 1 ? kinds[0] : kinds.reduce(joined);
    },

    // O corpo de uma função → { value, kind }, já no tipo que ela devolve. Dá erro se a conta passar por algo que só o
    // programa sabe fazer
    runCppFunctionBody(text, vars, types, returnType) {
      const { value, kind } = functionBody(text, types)(vars), declared = kindOf(returnType);
      return declared ? { value: cast(value, declared), kind: declared } : { value, kind };
    },

    // As variáveis de uma conta, a partir do que chega nas portas ({ value, type }). O valor já vem convertido para o tipo
    // que a variável tem no programa. null se alguma está solta ou não é um valor simples
    readCppVars(names, entries) {
      const vars = new Map(), types = new Map();
      try {
        names.forEach((name, i) => {
          const { kind, js } = this.parseCppLiteralValue(entries[i]?.value);
          if (!["number", "bool", "string", "char"].includes(kind)) fail(name);
          const type = kindOf(entries[i].cppType || entries[i].type);
          types.set(name, type);
          vars.set(name, cast(typeof js === "string" ? unquote(js) : js, type));
        });
      } catch (_) {
        return null;
      }
      return { vars, types };
    }
  });
})();
