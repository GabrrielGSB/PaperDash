/* As expressões digitadas: ler o texto e calcular o valor. */
(() => {
/* =====================================================================
   Parser de expressões matemáticas
   Aceita: + - * / ^ ( ) , multiplicação implícita (2x, 2(x+1), xy),
   funções sin cos tan asin acos atan sinh cosh tanh exp ln log sqrt
   abs floor ceil round, constantes pi, tau, e. Prefixo opcional
   "f(x) =", "y =", "z =". Letras livres viram parâmetros (sliders).
   ===================================================================== */
var FUNCS = {
  sin:Math.sin, cos:Math.cos, tan:Math.tan,
  asin:Math.asin, acos:Math.acos, atan:Math.atan,
  sinh:Math.sinh, cosh:Math.cosh, tanh:Math.tanh,
  exp:Math.exp, ln:Math.log, log:Math.log10, sqrt:Math.sqrt,
  abs:Math.abs, floor:Math.floor, ceil:Math.ceil, round:Math.round
};
var FUNC_NAMES = Object.keys(FUNCS).sort(function(a,b){return b.length-a.length;});

function normalizeExpr(s){
  return String(s)
    .replace(/×/g,"*").replace(/·/g,"*").replace(/÷/g,"/")
    .replace(/−/g,"-").replace(/–/g,"-")
    .replace(/π/g,"pi").replace(/²/g,"^2").replace(/³/g,"^3")
    .replace(/√/g,"sqrt");
}
function stripPrefix(s){
  var m = s.match(/^\s*[a-zA-Z]\s*\(\s*[xy]\s*(?:,\s*[xy]\s*)?\)\s*=/);
  if (m) return s.slice(m[0].length);
  m = s.match(/^\s*[yz]\s*=/);
  if (m) return s.slice(m[0].length);
  return s;
}
function tokenize(s){
  var toks = [], i = 0;
  while (i < s.length){
    var c = s[i];
    if (c===" "||c==="\t"){ i++; continue; }
    if (/[0-9.]/.test(c)){
      var m = s.slice(i).match(/^(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?/);
      if (!m) throw new Error("número inválido");
      toks.push({t:"num", v:parseFloat(m[0].replace(",","."))});
      i += m[0].length; continue;
    }
    if (/[a-zA-Z]/.test(c)){
      var rest = s.slice(i), matched = null;
      for (var k=0;k<FUNC_NAMES.length;k++){
        var fn = FUNC_NAMES[k];
        if (rest.slice(0,fn.length).toLowerCase()===fn){
          var after = rest.slice(fn.length).replace(/^\s+/,"");
          if (after[0]==="("){ matched = fn; break; }
        }
      }
      if (matched){ toks.push({t:"fn", v:matched}); i += matched.length; continue; }
      if (/^pi(?![a-zA-Z])/.test(rest)){ toks.push({t:"num", v:Math.PI}); i += 2; continue; }
      if (/^tau(?![a-zA-Z])/.test(rest)){ toks.push({t:"num", v:Math.PI*2}); i += 3; continue; }
      if (c==="e"){ toks.push({t:"num", v:Math.E}); i++; continue; }
      toks.push({t:"var", v:c}); i++; continue;
    }
    if ("+-*/^(),".indexOf(c) >= 0){ toks.push({t:c}); i++; continue; }
    throw new Error("símbolo não reconhecido: “"+c+"”");
  }
  return toks;
}
function parseExprText(text){
  var s = stripPrefix(normalizeExpr(text)).trim();
  if (!s) return {empty:true};
  var toks = tokenize(s), pos = 0;
  function peek(){ return toks[pos]; }
  function next(){ return toks[pos++]; }
  function parseAdd(){
    var node = parseMul();
    while (peek() && (peek().t==="+"||peek().t==="-")){
      var op = next().t;
      node = {t:"op", op:op, l:node, r:parseMul()};
    }
    return node;
  }
  function startsAtom(tok){
    return tok && (tok.t==="num"||tok.t==="var"||tok.t==="fn"||tok.t==="(");
  }
  function parseMul(){
    var node = parseUnary();
    for (;;){
      var tok = peek();
      if (tok && (tok.t==="*"||tok.t==="/")){
        var op = next().t;
        node = {t:"op", op:op, l:node, r:parseUnary()};
      } else if (startsAtom(tok)){
        node = {t:"op", op:"*", l:node, r:parseUnary()};
      } else break;
    }
    return node;
  }
  function parseUnary(){
    var tok = peek();
    if (tok && tok.t==="-"){ next(); return {t:"neg", a:parseUnary()}; }
    if (tok && tok.t==="+"){ next(); return parseUnary(); }
    return parsePower();
  }
  function parsePower(){
    var base = parseAtom();
    if (peek() && peek().t==="^"){
      next();
      return {t:"op", op:"^", l:base, r:parseUnary()};
    }
    return base;
  }
  function parseAtom(){
    var tok = next();
    if (!tok) throw new Error("expressão incompleta");
    if (tok.t==="num") return {t:"num", v:tok.v};
    if (tok.t==="var") return {t:"var", v:tok.v};
    if (tok.t==="fn"){
      if (!peek() || peek().t!=="(") throw new Error("falta “(” depois de "+tok.v);
      next();
      var arg = parseAdd();
      if (!peek() || peek().t!==")") throw new Error("parêntese não fechado");
      next();
      return {t:"fn", v:tok.v, a:arg};
    }
    if (tok.t==="("){
      var inner = parseAdd();
      if (!peek() || peek().t!==")") throw new Error("parêntese não fechado");
      next();
      return inner;
    }
    throw new Error("símbolo inesperado");
  }
  var ast = parseAdd();
  if (pos < toks.length) throw new Error("símbolo inesperado no fim");
  var vars = {};
  (function walk(n){
    if (n.t==="var") vars[n.v]=1;
    if (n.l) walk(n.l);
    if (n.r) walk(n.r);
    if (n.a) walk(n.a);
  })(ast);
  return {ast:ast, vars:Object.keys(vars)};
}
function evalAst(node, env){
  switch (node.t){
    case "num": return node.v;
    case "var": return env[node.v];
    case "neg": return -evalAst(node.a, env);
    case "fn": return FUNCS[node.v](evalAst(node.a, env));
    case "op": {
      var l = evalAst(node.l, env), r = evalAst(node.r, env);
      if (node.op==="+") return l+r;
      if (node.op==="-") return l-r;
      if (node.op==="*") return l*r;
      if (node.op==="/") return l/r;
      return Math.pow(l,r);
    }
  }
  return NaN;
}

Object.assign(window.GraficosBase ||= {}, {
  parseExprText, evalAst
});
})();
