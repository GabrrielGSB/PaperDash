/* =========================================================================
   TYPING RISE & SYNTAX HIGHLIGHT MIRROR
========================================================================= */
function syncTypingRiseGeometry(el, force = false) {
  const st = el?._typingRiseState;
  if (!st || !el.isConnected) return;
  const { mirror, isSingle } = st;
  const w = el.clientWidth;
  const h = el.clientHeight;
  if (w === 0 || h === 0) return;
  const l = el.offsetLeft + el.clientLeft;
  const t = el.offsetTop + el.clientTop;
  const isDark = document.documentElement.classList.contains("dark") ? 1 : 0;
  const geomKey = `${w}:${h}:${l}:${t}:${isDark}:${mirror.style.fontSize ? 1 : 0}`;
  if (!force && st._lastGeomKey === geomKey) {
    if (mirror.scrollTop !== el.scrollTop) mirror.scrollTop = el.scrollTop;
    if (mirror.scrollLeft !== el.scrollLeft) mirror.scrollLeft = el.scrollLeft;
    return;
  }
  st._lastGeomKey = geomKey;
  const cs = window.getComputedStyle(el);
  mirror.style.left = `${l}px`;
  mirror.style.top = `${t}px`;
  mirror.style.width = `${w}px`;
  mirror.style.height = `${h}px`;
  mirror.style.paddingTop = cs.paddingTop;
  mirror.style.paddingRight = cs.paddingRight;
  mirror.style.paddingBottom = cs.paddingBottom;
  mirror.style.paddingLeft = cs.paddingLeft;
  mirror.style.fontFamily = cs.fontFamily;
  mirror.style.fontSize = cs.fontSize;
  mirror.style.fontWeight = cs.fontWeight;
  mirror.style.fontStyle = cs.fontStyle;
  mirror.style.letterSpacing = cs.letterSpacing;
  mirror.style.wordSpacing = cs.wordSpacing;
  mirror.style.textIndent = cs.textIndent;
  mirror.style.textTransform = cs.textTransform;
  mirror.style.fontVariantNumeric = cs.fontVariantNumeric;
  mirror.style.textAlign = cs.textAlign;
  mirror.style.tabSize = cs.tabSize;
  if (isSingle) {
    const padTop = parseFloat(cs.paddingTop) || 0;
    const padBot = parseFloat(cs.paddingBottom) || 0;
    const contentH = Math.max(1, h - padTop - padBot);
    mirror.style.display = "block";
    mirror.style.lineHeight = `${contentH}px`;
  } else {
    mirror.style.lineHeight = cs.lineHeight;
  }
  mirror.scrollTop = el.scrollTop;
  mirror.scrollLeft = el.scrollLeft;
}

const MD_MASK = {
  DOLLAR: 1 << 0,
  MATH: 1 << 1,
  H_HASH: 1 << 2,
  H_LINE: 1 << 3,
  Q_MARK: 1 << 4,
  Q_LINE: 1 << 5,
  LIST: 1 << 6,
  CODE: 1 << 7,
  DELIM: 1 << 8,
  BOLD: 1 << 9,
  ITALIC: 1 << 10,
  STRIKE: 1 << 11,
  LINK_TEXT: 1 << 12,
  LINK_URL: 1 << 13,
  CPP_KW: 1 << 14,
  CPP_TYPE: 1 << 15,
  CPP_STR: 1 << 16,
  CPP_NUM: 1 << 17,
  CPP_COM: 1 << 18,
  CPP_PREP: 1 << 19
};

const CPP_KEYWORDS = new Set([
  "alignas","alignof","and","and_eq","asm","auto","bitand","bitor","bool","break","case","catch","char",
  "char8_t","char16_t","char32_t","class","compl","concept","const","consteval","constexpr","constinit",
  "const_cast","continue","co_await","co_return","co_yield","decltype","default","delete","do","double",
  "dynamic_cast","else","enum","explicit","export","extern","false","float","for","friend","goto","if",
  "inline","int","long","mutable","namespace","new","noexcept","not","not_eq","nullptr","operator","or",
  "or_eq","private","protected","public","register","reinterpret_cast","requires","return","short","signed",
  "sizeof","static","static_assert","static_cast","struct","switch","template","this","thread_local",
  "throw","true","try","typedef","typeid","typename","union","unsigned","using","virtual","void","volatile",
  "wchar_t","while","xor","xor_eq","std"
]);

const CPP_TYPES = new Set([
  "vector","string","string_view","map","unordered_map","set","unordered_set","pair","tuple","array",
  "deque","list","queue","stack","priority_queue","cout","cin","cerr","endl","printf","scanf","fprintf",
  "size_t","ptrdiff_t","int8_t","int16_t","int32_t","int64_t","uint8_t","uint16_t","uint32_t","uint64_t",
  "shared_ptr","unique_ptr","weak_ptr","optional","variant","any","span","sort","accumulate","min","max"
]);

function computeCppSyntaxMask(val) {
  const n = val.length;
  const mask = new Uint32Array(n);
  let i = 0;
  while (i < n) {
    const c = val[i];
    if (c === "/" && val[i + 1] === "/") {
      const start = i;
      i += 2;
      while (i < n && val[i] !== "\n") i++;
      for (let k = start; k < i; k++) mask[k] = MD_MASK.CPP_COM;
      continue;
    }
    if (c === "/" && val[i + 1] === "*") {
      const start = i;
      i += 2;
      while (i < n && !(val[i] === "*" && val[i + 1] === "/")) i++;
      if (i < n) i += 2;
      for (let k = start; k < i; k++) mask[k] = MD_MASK.CPP_COM;
      continue;
    }
    if (c === '"' || c === "'") {
      const q = c;
      const start = i;
      i++;
      while (i < n && val[i] !== "\n") {
        if (val[i] === "\\") { i += 2; continue; }
        if (val[i] === q) { i++; break; }
        i++;
      }
      for (let k = start; k < i; k++) mask[k] = MD_MASK.CPP_STR;
      continue;
    }
    if (c === "#") {
      const prevNl = i === 0 || val[i - 1] === "\n" || /^[ \t]+$/.test(val.slice(val.lastIndexOf("\n", i - 1) + 1, i));
      if (prevNl) {
        const start = i;
        while (i < n && val[i] !== "\n") i++;
        for (let k = start; k < i; k++) mask[k] = MD_MASK.CPP_PREP;
        continue;
      }
    }
    if ((c >= "0" && c <= "9") || (c === "." && val[i + 1] >= "0" && val[i + 1] <= "9")) {
      const start = i;
      while (i < n && /[0-9a-fA-FxXuUlL.']/.test(val[i])) i++;
      for (let k = start; k < i; k++) mask[k] = MD_MASK.CPP_NUM;
      continue;
    }
    if ((c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_") {
      const start = i;
      while (i < n && ((val[i] >= "a" && val[i] <= "z") || (val[i] >= "A" && val[i] <= "Z") || (val[i] >= "0" && val[i] <= "9") || val[i] === "_")) i++;
      const word = val.slice(start, i);
      const flag = CPP_KEYWORDS.has(word) ? MD_MASK.CPP_KW : (CPP_TYPES.has(word) ? MD_MASK.CPP_TYPE : 0);
      if (flag) {
        for (let k = start; k < i; k++) mask[k] = flag;
      }
      continue;
    }
    i++;
  }
  return mask;
}

function markPairedInlineSyntax(val, start, end, mask, token, bitFlag) {
  const tLen = token.length;
  let i = start;
  while (i < end) {
    if (mask[i] & (MD_MASK.CODE | MD_MASK.DOLLAR | MD_MASK.MATH)) {
      i++;
      continue;
    }
    if (val.startsWith(token, i)) {
      if (tLen === 1 && val[i + 1] === token) {
        i += 2;
        continue;
      }
      if (val[i + tLen] === " " || val[i + tLen] === "\t" || i + tLen >= end) {
        i += tLen;
        continue;
      }
      let closeIdx = -1;
      for (let j = i + tLen; j <= end - tLen; j++) {
        if (mask[j] & (MD_MASK.CODE | MD_MASK.DOLLAR | MD_MASK.MATH)) continue;
        if (val.startsWith(token, j)) {
          if (tLen === 1 && (val[j + 1] === token || val[j - 1] === token)) continue;
          if (val[j - 1] !== " " && val[j - 1] !== "\t") {
            closeIdx = j;
            break;
          }
        }
      }
      if (closeIdx !== -1) {
        for (let k = i; k < i + tLen; k++) mask[k] |= MD_MASK.DELIM;
        for (let k = i + tLen; k < closeIdx; k++) mask[k] |= bitFlag;
        for (let k = closeIdx; k < closeIdx + tLen; k++) mask[k] |= MD_MASK.DELIM;
        i = closeIdx + tLen;
        continue;
      }
    }
    i++;
  }
}

function computeBoardSyntaxMask(val, enableMarkdown = false) {
  const len = val.length;
  const mask = new Uint16Array(len);
  if (!len) return mask;

  // 1. Blocos de código cercados (``` ou ~~~) quando Markdown estiver ativo
  if (enableMarkdown) {
    let lineStart = 0;
    let openFence = null;
    while (lineStart < len) {
      let lineEnd = val.indexOf("\n", lineStart);
      if (lineEnd === -1) lineEnd = len;
      const line = val.slice(lineStart, lineEnd);

      if (!openFence) {
        const fm = line.match(/^ {0,3}(`{3,}|~{3,})/);
        if (fm && !(fm[1][0] === "`" && line.slice(fm[0].length).includes("`"))) {
          openFence = { char: fm[1][0], len: fm[1].length };
          for (let k = lineStart; k < lineEnd; k++) mask[k] |= MD_MASK.CODE | MD_MASK.DELIM;
        }
      } else {
        const closeRe = new RegExp(`^ {0,3}${openFence.char}{${openFence.len},}\\s*$`);
        if (closeRe.test(line)) {
          for (let k = lineStart; k < lineEnd; k++) mask[k] |= MD_MASK.CODE | MD_MASK.DELIM;
          openFence = null;
        } else {
          for (let k = lineStart; k < lineEnd; k++) mask[k] |= MD_MASK.CODE;
        }
      }
      lineStart = lineEnd + 1;
    }

    // 2. Código inline (`...`) fora de blocos cercados
    let i = 0;
    while (i < len) {
      if (mask[i] & MD_MASK.CODE) { i++; continue; }
      if (val[i] === "`") {
        let tickLen = 1;
        while (val[i + tickLen] === "`") tickLen++;
        let closeIdx = -1;
        for (let j = i + tickLen; j <= len - tickLen; j++) {
          if (val[j] === "\n") break;
          if (mask[j] & MD_MASK.CODE) break;
          if (val[j] === "`") {
            let cLen = 1;
            while (val[j + cLen] === "`") cLen++;
            if (cLen === tickLen) { closeIdx = j; break; }
            j += cLen - 1;
          }
        }
        if (closeIdx !== -1) {
          for (let k = i; k < i + tickLen; k++) mask[k] |= MD_MASK.CODE | MD_MASK.DELIM;
          for (let k = i + tickLen; k < closeIdx; k++) mask[k] |= MD_MASK.CODE;
          for (let k = closeIdx; k < closeIdx + tickLen; k++) mask[k] |= MD_MASK.CODE | MD_MASK.DELIM;
          i = closeIdx + tickLen;
          continue;
        }
        i += tickLen;
        continue;
      }
      i++;
    }
  }

  // 3. LaTeX ($...$ e $$...$$) ignorando código
  for (let i = 0; i < len; i++) {
    if (mask[i] & MD_MASK.CODE) continue;
    if (val[i] === "\\" && val[i + 1] === "$") { i++; continue; }
    if (val[i] !== "$") continue;

    if (val[i + 1] === "$") {
      let closeIdx = -1;
      for (let j = i + 2; j < len - 1; j++) {
        if (mask[j] & MD_MASK.CODE) break;
        if (val[j] === "\\" && val[j + 1] === "$") { j++; continue; }
        if (val[j] === "$" && val[j + 1] === "$") { closeIdx = j; break; }
      }
      if (closeIdx !== -1 && closeIdx > i + 2) {
        mask[i] |= MD_MASK.DOLLAR;
        mask[i + 1] |= MD_MASK.DOLLAR;
        for (let k = i + 2; k < closeIdx; k++) mask[k] |= MD_MASK.MATH;
        mask[closeIdx] |= MD_MASK.DOLLAR;
        mask[closeIdx + 1] |= MD_MASK.DOLLAR;
        i = closeIdx + 1;
      } else {
        mask[i] |= MD_MASK.DOLLAR;
        mask[i + 1] |= MD_MASK.DOLLAR;
        i++;
      }
    } else {
      let closeIdx = -1;
      for (let j = i + 1; j < len; j++) {
        if (val[j] === "\n" || (mask[j] & MD_MASK.CODE)) break;
        if (val[j] === "\\" && val[j + 1] === "$") { j++; continue; }
        if (val[j] === "$") {
          if (val[j + 1] === "$") break;
          closeIdx = j;
          break;
        }
      }
      if (closeIdx !== -1 && closeIdx > i + 1) {
        mask[i] |= MD_MASK.DOLLAR;
        for (let k = i + 1; k < closeIdx; k++) mask[k] |= MD_MASK.MATH;
        mask[closeIdx] |= MD_MASK.DOLLAR;
        i = closeIdx;
      } else {
        mask[i] |= MD_MASK.DOLLAR;
      }
    }
  }

  if (!enableMarkdown) return mask;

  // 4. Blocos por linha (#, >, listas/checklists, ---) e inline (** * ~~ [texto](url))
  let lineStart = 0;
  let inBlockquote = false;
  while (lineStart < len) {
    let lineEnd = val.indexOf("\n", lineStart);
    if (lineEnd === -1) lineEnd = len;

    if (mask[lineStart] & MD_MASK.CODE) {
      inBlockquote = false;
    } else {
      const line = val.slice(lineStart, lineEnd);

      const hm = line.match(/^( {0,3})(#{1,6})([ \t]+)(\S.*)$/);
      if (hm) {
        inBlockquote = false;
        const hStart = lineStart + hm[1].length;
        const hEnd = hStart + hm[2].length;
        for (let k = hStart; k < hEnd; k++) mask[k] |= MD_MASK.H_HASH;
        for (let k = hEnd; k < lineEnd; k++) mask[k] |= MD_MASK.H_LINE;
      } else {
        const qm = line.match(/^( {0,3}(?:>[ \t]*)+)(.*)$/);
        if (qm) {
          inBlockquote = true;
          const qEnd = lineStart + qm[1].length;
          for (let k = lineStart + line.indexOf(">"); k < qEnd; k++) {
            if (val[k] === ">") mask[k] |= MD_MASK.Q_MARK;
            else mask[k] |= MD_MASK.Q_LINE;
          }
          for (let k = qEnd; k < lineEnd; k++) mask[k] |= MD_MASK.Q_LINE;
        } else if (/^ {0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
          inBlockquote = false;
          for (let k = lineStart; k < lineEnd; k++) mask[k] |= MD_MASK.DELIM;
        } else {
          const lm = line.match(/^( {0,3}(?:[-*+]|\d{1,9}[.)])(?: +\[[ xX]\])?)( +)/);
          if (lm) {
            inBlockquote = false;
            const mStart = lineStart + line.search(/\S/);
            const mEnd = lineStart + lm[1].length;
            for (let k = mStart; k < mEnd; k++) mask[k] |= MD_MASK.LIST;
          } else if (/^\s*$/.test(line)) {
            inBlockquote = false;
          } else if (inBlockquote) {
            for (let k = lineStart; k < lineEnd; k++) mask[k] |= MD_MASK.Q_LINE;
          }
        }
      }

      // Links e imagens [texto](url) / ![alt](url)
      let li = lineStart;
      while (li < lineEnd) {
        if (mask[li] & (MD_MASK.CODE | MD_MASK.DOLLAR | MD_MASK.MATH)) { li++; continue; }
        const isImg = val[li] === "!" && val[li + 1] === "[";
        if (val[li] === "[" || isImg) {
          const openBr = isImg ? li + 1 : li;
          const closeBr = val.indexOf("]", openBr + 1);
          if (closeBr !== -1 && closeBr < lineEnd && val[closeBr + 1] === "(") {
            const closePar = val.indexOf(")", closeBr + 2);
            if (closePar !== -1 && closePar < lineEnd) {
              if (isImg) mask[li] |= MD_MASK.DELIM;
              mask[openBr] |= MD_MASK.DELIM;
              for (let k = openBr + 1; k < closeBr; k++) mask[k] |= MD_MASK.LINK_TEXT;
              mask[closeBr] |= MD_MASK.DELIM;
              mask[closeBr + 1] |= MD_MASK.DELIM;
              for (let k = closeBr + 2; k < closePar; k++) mask[k] |= MD_MASK.LINK_URL;
              mask[closePar] |= MD_MASK.DELIM;
              li = closePar + 1;
              continue;
            }
          }
        }
        li++;
      }

      // Negrito, Itálico e Tachado na linha
      markPairedInlineSyntax(val, lineStart, lineEnd, mask, "**", MD_MASK.BOLD);
      markPairedInlineSyntax(val, lineStart, lineEnd, mask, "__", MD_MASK.BOLD);
      markPairedInlineSyntax(val, lineStart, lineEnd, mask, "~~", MD_MASK.STRIKE);
      markPairedInlineSyntax(val, lineStart, lineEnd, mask, "*", MD_MASK.ITALIC);
      markPairedInlineSyntax(val, lineStart, lineEnd, mask, "_", MD_MASK.ITALIC);
    }

    lineStart = lineEnd + 1;
  }

  return mask;
}

function spawnCharExitGhosts(shell, mirror, startIdx, removeCount, tailNode = null, chunks = null) {
  if (!shell || !mirror || removeCount <= 0) return;
  const shellRect = shell.getBoundingClientRect();
  if (!shellRect.width || !shellRect.height) return;

  const scaleX = shell.offsetWidth > 0 ? (shellRect.width / shell.offsetWidth) : 1;
  const scaleY = shell.offsetHeight > 0 ? (shellRect.height / shell.offsetHeight) : 1;
  const mirrorCs = window.getComputedStyle(mirror);
  const range = document.createRange();
  const maxGhosts = 120;
  const items = [];
  let lastColorEl = null;
  let lastColorVal = mirrorCs.color;

  const collectFromRoot = (rootEl, localStart, countWanted) => {
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    let acc = 0;
    let curTextNode = null;
    while (walker.nextNode()) {
      const tn = walker.currentNode;
      if (tailNode && (tn === tailNode || tailNode.contains(tn))) break;
      if (tn.parentElement?.dataset?.typingTail === "1") continue;
      const len = tn.data.length;
      if (acc + len > localStart) {
        curTextNode = tn;
        break;
      }
      acc += len;
    }

    let localPos = localStart - acc;
    let done = 0;
    while (done < countWanted && items.length < maxGhosts && curTextNode) {
      const str = curTextNode.data;
      if (localPos >= str.length) {
        curTextNode = null;
        while (walker.nextNode()) {
          const tn = walker.currentNode;
          if (tailNode && (tn === tailNode || tailNode.contains(tn))) break;
          if (tn.parentElement?.dataset?.typingTail === "1") continue;
          curTextNode = tn;
          break;
        }
        localPos = 0;
        continue;
      }

      const ch = str[localPos];
      if (ch && ch !== "\n") {
        try {
          range.setStart(curTextNode, localPos);
          range.setEnd(curTextNode, localPos + 1);
          const cRect = range.getBoundingClientRect();
          if (
            cRect.width > 0 && cRect.height > 0 &&
            cRect.right >= shellRect.left && cRect.left <= shellRect.right &&
            cRect.bottom >= shellRect.top && cRect.top <= shellRect.bottom
          ) {
            const parentEl = curTextNode.parentElement;
            if (parentEl && parentEl !== lastColorEl) {
              lastColorEl = parentEl;
              lastColorVal = (parentEl === mirror || parentEl === rootEl)
                ? mirrorCs.color
                : (window.getComputedStyle(parentEl).color || mirrorCs.color);
            }
            items.push({
              ch,
              left: (cRect.left - shellRect.left) / scaleX,
              top: (cRect.top - shellRect.top) / scaleY,
              color: lastColorVal
            });
          }
        } catch (_) { }
      }

      localPos++;
      done++;
    }
  };

  if (Array.isArray(chunks) && chunks.length > 0) {
    let cIdx = 0;
    while (cIdx < chunks.length - 1 && chunks[cIdx].end <= startIdx) cIdx++;
    let remaining = removeCount;
    let curGlobal = startIdx;
    while (remaining > 0 && items.length < maxGhosts && cIdx < chunks.length) {
      const c = chunks[cIdx];
      const cLocalStart = Math.max(0, curGlobal - c.start);
      const cLen = Math.max(0, c.end - c.start);
      const takeCount = Math.min(remaining, Math.max(0, cLen - cLocalStart));
      if (takeCount > 0 && c.el) {
        collectFromRoot(c.el, cLocalStart, takeCount);
      }
      remaining -= takeCount;
      curGlobal += takeCount;
      cIdx++;
    }
  } else {
    collectFromRoot(mirror, startIdx, removeCount);
  }

  const frag = document.createDocumentFragment();
  const useStagger = items.length > 1;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const ghost = document.createElement("span");
    ghost.className = "typing-char-exit";
    ghost.textContent = it.ch;
    ghost.style.left = `${it.left}px`;
    ghost.style.top = `${it.top}px`;
    ghost.style.fontFamily = mirrorCs.fontFamily;
    ghost.style.fontSize = mirrorCs.fontSize;
    ghost.style.fontWeight = mirrorCs.fontWeight;
    ghost.style.lineHeight = mirrorCs.lineHeight;
    ghost.style.color = it.color;
    const delayMs = useStagger ? Math.min(i * 3, 45) : 0;
    if (delayMs > 0) ghost.style.animationDelay = `${delayMs}ms`;
    ghost.addEventListener("animationend", () => ghost.remove(), { once: true });
    setTimeout(() => ghost.remove(), 240 + delayMs);
    frag.appendChild(ghost);
  }
  shell.appendChild(frag);
}

const TYPING_MIRROR_GROUP_THRESHOLD = 0;
const TYPING_MIRROR_CHUNK_TARGET = 900;
const TYPING_MIRROR_CHUNK_MAX = 1800;
const MD_MASK_CLASSES = [
  [MD_MASK.DOLLAR, "typing-sym-purple"],
  [MD_MASK.MATH, "typing-sym-math"],
  [MD_MASK.H_HASH, "typing-md-heading-hash"],
  [MD_MASK.H_LINE, "typing-md-heading-line"],
  [MD_MASK.Q_MARK, "typing-md-quote-mark"],
  [MD_MASK.Q_LINE, "typing-md-quote-line"],
  [MD_MASK.LIST, "typing-md-list-mark"],
  [MD_MASK.CODE, "typing-md-code"],
  [MD_MASK.DELIM, "typing-md-delim"],
  [MD_MASK.BOLD, "typing-md-bold"],
  [MD_MASK.ITALIC, "typing-md-italic"],
  [MD_MASK.STRIKE, "typing-md-strike"],
  [MD_MASK.LINK_TEXT, "typing-md-link-text"],
  [MD_MASK.LINK_URL, "typing-md-link-url"],
  [MD_MASK.CPP_KW, "typing-cpp-kw"],
  [MD_MASK.CPP_TYPE, "typing-cpp-type"],
  [MD_MASK.CPP_STR, "typing-cpp-string"],
  [MD_MASK.CPP_NUM, "typing-cpp-number"],
  [MD_MASK.CPP_COM, "typing-cpp-comment"],
  [MD_MASK.CPP_PREP, "typing-cpp-preproc"]
];

function computeSyntaxChunkRanges(text, baseOffset = 0) {
  const ranges = [];
  const len = text.length;
  let pos = 0;
  while (pos < len) {
    if (len - pos <= TYPING_MIRROR_CHUNK_MAX) {
      ranges.push({ start: baseOffset + pos, end: baseOffset + len });
      break;
    }
    const minCut = pos + TYPING_MIRROR_CHUNK_TARGET;
    const maxCut = Math.min(len, pos + TYPING_MIRROR_CHUNK_MAX);
    let cut = text.indexOf("\n\n", minCut);
    if (cut !== -1 && cut + 2 <= maxCut) {
      cut += 2;
    } else {
      const nl = text.indexOf("\n", minCut);
      if (nl !== -1 && nl + 1 <= maxCut) {
        cut = nl + 1;
      } else {
        cut = maxCut;
      }
    }
    ranges.push({ start: baseOffset + pos, end: baseOffset + cut });
    pos = cut;
  }
  return ranges;
}

function populateChunkSpan(chunkSpan, val, start, end, mask, maskOffset, enterMap, now, highlight = true) {
  if (end <= start) {
    chunkSpan.replaceChildren();
    return;
  }
  if (!highlight || !mask) {
    // Bloco fora da janela visível: 1 único TextNode (0 spans filhos, alinhamento idêntico)
    if (!enterMap) {
      chunkSpan.textContent = val.slice(start, end);
      return;
    }
  }

  const frag = document.createDocumentFragment();
  const makeSpanClass = (m, baseCls) => {
    if (!m) return baseCls;
    let cls = baseCls;
    for (let k = 0; k < MD_MASK_CLASSES.length; k++) {
      if (m & MD_MASK_CLASSES[k][0]) cls += " " + MD_MASK_CLASSES[k][1];
    }
    return cls;
  };
  const emitPlainSlice = (sIdx, eIdx, m) => {
    if (eIdx <= sIdx) return;
    const slice = val.slice(sIdx, eIdx);
    if (!m) {
      frag.appendChild(document.createTextNode(slice));
      return;
    }
    const sp = document.createElement("span");
    sp.className = makeSpanClass(m, "typing-rise-char");
    sp.textContent = slice;
    frag.appendChild(sp);
  };
  const emitRun = (sIdx, eIdx, m) => {
    if (eIdx <= sIdx) return;
    if (!enterMap) {
      emitPlainSlice(sIdx, eIdx, m);
      return;
    }
    let segStart = sIdx;
    for (let idx = sIdx; idx < eIdx; idx++) {
      const startAt = enterMap.get(idx);
      if (startAt !== undefined && val[idx] !== "\n") {
        if (idx > segStart) emitPlainSlice(segStart, idx, m);
        const sp = document.createElement("span");
        sp.className = makeSpanClass(m, "typing-rise-char-enter");
        const elapsed = Math.max(0, Math.round(now - startAt));
        if (elapsed > 0) sp.style.animationDelay = `-${elapsed}ms`;
        sp.textContent = val[idx];
        frag.appendChild(sp);
        segStart = idx + 1;
      }
    }
    if (eIdx > segStart) emitPlainSlice(segStart, eIdx, m);
  };

  if (!highlight || !mask) {
    emitRun(start, end, 0);
  } else {
    let runStart = start;
    let curMask = mask[start - maskOffset];
    for (let i = start + 1; i < end; i++) {
      const m = mask[i - maskOffset];
      if (m !== curMask) {
        emitRun(runStart, i, curMask);
        runStart = i;
        curMask = m;
      }
    }
    emitRun(runStart, end, curMask);
  }
  chunkSpan.replaceChildren(frag);
}

function buildMirrorChunkSpan(val, start, end, mask, maskOffset, enterMap, now, highlight = true) {
  const chunkSpan = document.createElement("span");
  chunkSpan.className = "typing-mirror-chunk";
  populateChunkSpan(chunkSpan, val, start, end, mask, maskOffset, enterMap, now, highlight);
  return chunkSpan;
}

function getVisibleCharWindow(el, totalLen) {
  if (!totalLen) return { minChar: 0, maxChar: 0 };
  const sh = el.scrollHeight || 1;
  const ch = el.clientHeight || 400;
  const st = el.scrollTop || 0;
  const startRatio = Math.max(0, (st - ch * 1.5) / sh);
  const endRatio = Math.min(1, (st + ch * 2.5) / sh);
  return {
    minChar: Math.floor(startRatio * totalLen),
    maxChar: Math.ceil(endRatio * totalLen)
  };
}

function syncVisibleMirrorChunks(el) {
  const st = el?._typingRiseState;
  if (!st || !st._groupedMode || !st.syntaxHighlight || !Array.isArray(st.chunks) || !st.chunks.length) return;
  const val = st.prevVal || "";
  if (!val) return;
  const { minChar, maxChar } = getVisibleCharWindow(el, val.length);
  const chunks = st.chunks;
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    if (c.highlighted || c.end < minChar || c.start > maxChar) continue;
    const seg = val.slice(c.start, c.end);
    const segMask = computeBoardSyntaxMask(seg, st.markdownHighlight);
    populateChunkSpan(c.el, val, c.start, c.end, segMask, c.start, null, 0, true);
    c.highlighted = true;
  }
}

function updateGroupedSyntaxMirror(el, mirror, tailNode, val, prev, st, skipAnim) {
  const now = performance.now();
  let p = 0;
  const minLen = Math.min(prev.length, val.length);
  while (p < minLen && prev[p] === val[p]) p++;

  let s = 0;
  while (s < (minLen - p) && prev[prev.length - 1 - s] === val[val.length - 1 - s]) s++;

  const removeCount = prev.length - p - s;
  const insertCount = val.length - p - s;

  if (!skipAnim && !st.composing && removeCount > 0) {
    spawnCharExitGhosts(st.shell, mirror, p, removeCount, tailNode, st._groupedMode ? st.chunks : null);
  }

  // Atualiza índices de caracteres ainda em animação de entrada (~190ms)
  const nextEnters = [];
  const prevEnters = Array.isArray(st.activeEnters) ? st.activeEnters : [];
  for (let i = 0; i < prevEnters.length; i++) {
    const ent = prevEnters[i];
    if (now - ent.startAt >= 190) continue;
    if (ent.index < p) {
      nextEnters.push(ent);
    } else if (ent.index >= p + removeCount) {
      nextEnters.push({ index: ent.index + (insertCount - removeCount), startAt: ent.startAt });
    }
  }
  if (!skipAnim && !st.composing && insertCount > 0 && insertCount <= 8) {
    for (let i = 0; i < insertCount; i++) {
      if (val[p + i] !== "\n") {
        nextEnters.push({ index: p + i, startAt: now });
      }
    }
  }
  st.activeEnters = nextEnters;
  st._hasEnterNodes = nextEnters.length > 0;
  clearTimeout(st._settleTimer);
  if (st._hasEnterNodes) {
    st._settleTimer = setTimeout(() => {
      st._settleTimer = 0;
      if (el.isConnected) syncTypingRiseMirror(el, true);
    }, 220);
  }
  const enterMap = nextEnters.length > 0 ? new Map(nextEnters.map(e => [e.index, e.startAt])) : null;

  // Atualização incremental apenas no(s) chunk(s) inline atingido(s) (~900 chars, preservando fluxo contínuo com textarea)
  if (st._groupedMode && Array.isArray(st.chunks) && st.chunks.length > 0) {
    const chunks = st.chunks;
    let dirtyStart = p;
    let dirtyEnd = p + removeCount;
    for (let i = 0; i < prevEnters.length; i++) {
      const idx = prevEnters[i].index;
      if (idx < dirtyStart) dirtyStart = idx;
      if (idx + 1 > dirtyEnd) dirtyEnd = idx + 1;
    }
    let firstIdx = 0;
    while (firstIdx < chunks.length - 1 && chunks[firstIdx].end <= dirtyStart) firstIdx++;
    if (firstIdx > 0 && dirtyStart <= chunks[firstIdx].start + 1) firstIdx--;

    let lastIdx = firstIdx;
    while (lastIdx < chunks.length - 1 && chunks[lastIdx].end < dirtyEnd) lastIdx++;
    if (lastIdx < chunks.length - 1 && dirtyEnd >= chunks[lastIdx].end - 1) lastIdx++;

    let crossBoundary = false;
    for (let c = firstIdx; c <= lastIdx; c++) {
      if (chunks[c].crossBoundary) { crossBoundary = true; break; }
    }

    const oldStart = chunks[firstIdx].start;
    const oldEnd = chunks[lastIdx].end;
    const delta = insertCount - removeCount;
    const newEnd = oldEnd + delta;
    const oldSeg = prev.slice(oldStart, oldEnd);
    const newSeg = val.slice(oldStart, newEnd);
    const touchesCrossSyntax = st.syntaxHighlight && (
      oldSeg.includes("```") || oldSeg.includes("~~~") || oldSeg.includes("$$") ||
      newSeg.includes("```") || newSeg.includes("~~~") || newSeg.includes("$$")
    );

    if (!crossBoundary && !touchesCrossSyntax) {
      const segMask = st.syntaxHighlight
        ? (st.cppHighlight ? computeCppSyntaxMask(newSeg) : computeBoardSyntaxMask(newSeg, st.markdownHighlight))
        : null;
      const subRanges = computeSyntaxChunkRanges(newSeg, oldStart);
      const nextChunkObjs = [];
      const frag = document.createDocumentFragment();
      for (let r = 0; r < subRanges.length; r++) {
        const rg = subRanges[r];
        const spanEl = buildMirrorChunkSpan(val, rg.start, rg.end, segMask, oldStart, enterMap, now, true);
        nextChunkObjs.push({
          start: rg.start,
          end: rg.end,
          el: spanEl,
          highlighted: true,
          crossBoundary: segMask ? !!((rg.start > oldStart && (segMask[rg.start - 1 - oldStart] & (MD_MASK.CODE | MD_MASK.MATH))) || (rg.end < newEnd && (segMask[rg.end - 1 - oldStart] & (MD_MASK.CODE | MD_MASK.MATH)))) : false
        });
        frag.appendChild(spanEl);
      }

      const refNode = (lastIdx + 1 < chunks.length) ? chunks[lastIdx + 1].el : tailNode;
      for (let c = firstIdx; c <= lastIdx; c++) {
        if (chunks[c].el && chunks[c].el.parentNode === mirror) {
          mirror.removeChild(chunks[c].el);
        }
      }
      mirror.insertBefore(frag, refNode);

      if (delta !== 0) {
        for (let c = lastIdx + 1; c < chunks.length; c++) {
          chunks[c].start += delta;
          chunks[c].end += delta;
        }
      }
      chunks.splice(firstIdx, lastIdx - firstIdx + 1, ...nextChunkObjs);
      st.prevVal = val;
      mirror.scrollTop = el.scrollTop;
      mirror.scrollLeft = el.scrollLeft;
      return;
    }
  }

  // Reconstrução por chunks inline: apenas janela visível recebe <span>s de cor; blocos distantes ficam em TextNode único
  const fullMask = st.syntaxHighlight && val.length > 0
    ? (st.cppHighlight ? computeCppSyntaxMask(val) : computeBoardSyntaxMask(val, st.markdownHighlight))
    : null;
  const ranges = computeSyntaxChunkRanges(val, 0);
  const { minChar, maxChar } = getVisibleCharWindow(el, val.length);
  const newChunks = [];
  const frag = document.createDocumentFragment();
  for (let r = 0; r < ranges.length; r++) {
    const rg = ranges[r];
    const prevCross = !!(fullMask && rg.start > 0 && (fullMask[rg.start - 1] & (MD_MASK.CODE | MD_MASK.MATH)));
    const nextCross = !!(fullMask && rg.end < val.length && (fullMask[rg.end - 1] & (MD_MASK.CODE | MD_MASK.MATH)));
    const cross = prevCross || nextCross;
    const isNearView = (rg.end >= minChar && rg.start <= maxChar) ||
      (enterMap && ranges[r].start <= p + insertCount && ranges[r].end >= p);
    const shouldHighlight = !!(isNearView || cross);
    const spanEl = buildMirrorChunkSpan(val, rg.start, rg.end, fullMask, 0, enterMap, now, shouldHighlight);
    newChunks.push({
      start: rg.start,
      end: rg.end,
      el: spanEl,
      highlighted: shouldHighlight,
      crossBoundary: cross
    });
    frag.appendChild(spanEl);
  }
  frag.appendChild(tailNode);
  mirror.replaceChildren(frag);
  st.chunks = newChunks;
  st._groupedMode = true;
  st.prevVal = val;
  mirror.scrollTop = el.scrollTop;
  mirror.scrollLeft = el.scrollLeft;
}

function syncTypingRiseMirror(el, skipAnim = false) {
  const st = el?._typingRiseState;
  if (!st) return;
  syncTypingRiseGeometry(el);

  const { mirror, tailNode } = st;
  const val = el.value || "";
  const prev = st.prevVal || "";
  if (val === prev && !st._hasEnterNodes && (st._groupedMode || (mirror.childNodes.length - 1) === val.length)) {
    mirror.scrollTop = el.scrollTop;
    mirror.scrollLeft = el.scrollLeft;
    return;
  }

  if (!st.isSingle) {
    updateGroupedSyntaxMirror(el, mirror, tailNode, val, prev, st, skipAnim);
    return;
  }

  let p = 0;
  const minLen = Math.min(prev.length, val.length);
  while (p < minLen && prev[p] === val[p]) p++;

  let s = 0;
  while (s < (minLen - p) && prev[prev.length - 1 - s] === val[val.length - 1 - s]) s++;

  const removeCount = prev.length - p - s;
  if (!skipAnim && !st.composing && removeCount > 0) {
    spawnCharExitGhosts(st.shell, mirror, p, removeCount, tailNode, st._groupedMode ? st.chunks : null);
  }

  const insertCount = val.length - p - s;
  const animateChars = !skipAnim && !st.composing && insertCount > 0 && insertCount <= 8;

  if (st._groupedMode) {
    mirror.replaceChildren(tailNode);
    st._groupedMode = false;
    st.chunks = null;
    st.activeEnters = [];
    const fragAll = document.createDocumentFragment();
    for (let i = 0; i < val.length; i++) {
      const ch = val[i];
      const sp = document.createElement("span");
      const isNew = animateChars && i >= p && i < p + insertCount && ch !== "\n";
      sp.className = isNew ? "typing-rise-char-enter" : "typing-rise-char";
      sp.textContent = ch;
      fragAll.appendChild(sp);
    }
    mirror.insertBefore(fragAll, tailNode);
  } else {
    for (let i = 0; i < removeCount; i++) {
      const node = mirror.childNodes[p];
      if (node && node !== tailNode) mirror.removeChild(node);
    }

    const refNode = mirror.childNodes[p] || tailNode;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < insertCount; i++) {
      const ch = val[p + i];
      const sp = document.createElement("span");
      sp.className = (animateChars && ch !== "\n") ? "typing-rise-char-enter" : "typing-rise-char";
      sp.textContent = ch;
      frag.appendChild(sp);
    }
    mirror.insertBefore(frag, refNode);
  }

  if (st.syntaxHighlight) {
    const mask = computeBoardSyntaxMask(val, st.markdownHighlight);
    for (let i = 0; i < val.length; i++) {
      const node = mirror.childNodes[i];
      if (!node || node === tailNode) break;
      const m = mask[i];
      node.classList.toggle("typing-sym-purple", !!(m & MD_MASK.DOLLAR));
      node.classList.toggle("typing-sym-math", !!(m & MD_MASK.MATH));
      node.classList.toggle("typing-md-heading-hash", !!(m & MD_MASK.H_HASH));
      node.classList.toggle("typing-md-heading-line", !!(m & MD_MASK.H_LINE));
      node.classList.toggle("typing-md-quote-mark", !!(m & MD_MASK.Q_MARK));
      node.classList.toggle("typing-md-quote-line", !!(m & MD_MASK.Q_LINE));
      node.classList.toggle("typing-md-list-mark", !!(m & MD_MASK.LIST));
      node.classList.toggle("typing-md-code", !!(m & MD_MASK.CODE));
      node.classList.toggle("typing-md-delim", !!(m & MD_MASK.DELIM));
      node.classList.toggle("typing-md-bold", !!(m & MD_MASK.BOLD));
      node.classList.toggle("typing-md-italic", !!(m & MD_MASK.ITALIC));
      node.classList.toggle("typing-md-strike", !!(m & MD_MASK.STRIKE));
      node.classList.toggle("typing-md-link-text", !!(m & MD_MASK.LINK_TEXT));
      node.classList.toggle("typing-md-link-url", !!(m & MD_MASK.LINK_URL));
    }
  }

  st.prevVal = val;
  mirror.scrollTop = el.scrollTop;
  mirror.scrollLeft = el.scrollLeft;
}

const TYPING_WRAP_PAIRS = {
  "*": "*",
  "_": "_",
  "`": "`",
  "~": "~",
  "$": "$",
  "(": ")",
  "[": "]",
  "{": "}",
  '"': '"',
  "'": "'"
};

function wrapTextareaSelection(el, key) {
  const closeCh = TYPING_WRAP_PAIRS[key];
  if (!closeCh || !el) return false;
  const start = el.selectionStart;
  const end = el.selectionEnd;
  if (typeof start !== "number" || typeof end !== "number" || start >= end) return false;

  const val = el.value;
  const selected = val.slice(start, end);
  el.value = val.slice(0, start) + key + selected + closeCh + val.slice(end);
  el.setSelectionRange(start + 1, end + 1);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}

function attachTypingRiseMirror(el) {
  if (!el || el._typingRiseState) return;
  const isSingle = el.tagName === "INPUT";
  const isFlexFill = el.classList.contains("flex-1");
  const isBoardStyle = el.classList.contains("rounded-lg");
  const isBoardDarkDeep = isBoardStyle && el.classList.contains("dark:bg-slate-950");
  const shell = document.createElement("div");
  shell.className = `typing-rise-shell ${isBoardStyle ? (isBoardDarkDeep ? "rounded-lg bg-white/85 dark:bg-slate-950 board-split-deep" : "rounded-lg bg-white/85 dark:bg-slate-900/85") : "rounded-xl bg-slate-50 dark:bg-slate-950"} ${isFlexFill ? "flex-1 min-h-0 flex flex-col" : ""}`;
  el.parentNode.insertBefore(shell, el);

  const mirror = document.createElement("div");
  mirror.setAttribute("aria-hidden", "true");
  mirror.className = `typing-rise-mirror ${isSingle ? "is-single-line text-slate-900 dark:text-white font-semibold" : "text-slate-800 dark:text-slate-200"}`;

  const tailNode = document.createElement("span");
  tailNode.setAttribute("data-typing-tail", "1");
  tailNode.textContent = "\u200b";
  mirror.appendChild(tailNode);

  shell.appendChild(mirror);
  shell.appendChild(el);
  el.classList.add("typing-rise-input");
  if (isFlexFill) el.classList.add("h-full");

  el._typingRiseState = {
    shell,
    mirror,
    tailNode,
    isSingle,
    syntaxHighlight: el.dataset.typingSyntax === "1" || el.dataset.typingCpp === "1",
    markdownHighlight: el.dataset.typingMd === "1",
    cppHighlight: el.dataset.typingCpp === "1",
    prevVal: "",
    composing: false,
    chunks: null,
    activeEnters: [],
    _lastGeomKey: ""
  };

  el.addEventListener("compositionstart", () => {
    if (el._typingRiseState) el._typingRiseState.composing = true;
  });
  el.addEventListener("compositionend", () => {
    if (el._typingRiseState) {
      el._typingRiseState.composing = false;
      syncTypingRiseMirror(el, false);
    }
  });
  if (el.dataset.typingSyntax === "1") {
    el.addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (TYPING_WRAP_PAIRS[e.key] && el.selectionStart < el.selectionEnd) {
        e.preventDefault();
        wrapTextareaSelection(el, e.key);
      }
    });
    el.addEventListener("beforeinput", (e) => {
      if (e.data && TYPING_WRAP_PAIRS[e.data] && el.selectionStart < el.selectionEnd) {
        e.preventDefault();
        if (el._typingRiseState) el._typingRiseState.composing = false;
        wrapTextareaSelection(el, e.data);
      }
    });
  }
  const syncScrollDeferred = () => {
    if (!el._typingRiseState || el._typingRiseState._scrollSyncRaf) return;
    el._typingRiseState._scrollSyncRaf = requestAnimationFrame(() => {
      if (!el._typingRiseState) return;
      el._typingRiseState._scrollSyncRaf = 0;
      if (mirror.scrollTop !== el.scrollTop) mirror.scrollTop = el.scrollTop;
      if (mirror.scrollLeft !== el.scrollLeft) mirror.scrollLeft = el.scrollLeft;
    });
  };
  el.addEventListener("input", () => {
    syncTypingRiseMirror(el, false);
    if (isSingle) syncScrollDeferred();
  });
  if (isSingle) {
    ["keyup", "click", "select", "focus"].forEach(evt => {
      el.addEventListener(evt, syncScrollDeferred);
    });
  }
  el.addEventListener("scroll", () => {
    mirror.scrollTop = el.scrollTop;
    mirror.scrollLeft = el.scrollLeft;
    if (el._typingRiseState?._groupedMode && !el._typingRiseState._scrollHighlightRaf) {
      el._typingRiseState._scrollHighlightRaf = requestAnimationFrame(() => {
        if (el._typingRiseState) el._typingRiseState._scrollHighlightRaf = 0;
        syncVisibleMirrorChunks(el);
      });
    }
  });

  if (typeof ResizeObserver === "function") {
    const ro = new ResizeObserver(() => syncTypingRiseGeometry(el, true));
    ro.observe(el);
  }

  syncTypingRiseMirror(el, true);
}

function initTypingRiseMirrors(root = document) {
  if (!root) return;
  root.querySelectorAll("[data-typing-rise='1']").forEach(el => {
    if (!el._typingRiseState) attachTypingRiseMirror(el);
    else syncTypingRiseMirror(el, true);
  });
}

function syncAllTypingRiseMirrors(root = document) {
  if (!root) return;
  root.querySelectorAll("[data-typing-rise='1']").forEach(el => {
    if (el._typingRiseState) syncTypingRiseGeometry(el, true);
  });
}

if (typeof document !== "undefined" && document.fonts) {
  document.fonts.ready?.then?.(() => syncAllTypingRiseMirrors(document));
  document.fonts.addEventListener?.("loadingdone", () => syncAllTypingRiseMirrors(document));
}

