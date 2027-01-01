/* Os documentos guardados: ler do navegador, o documento de boas-vindas e criar documento e pasta. Vem antes dos outros arquivos da pasta. */
(function () {
  const STORAGE_KEY = "paperdash-markdown-documentos";

  const DEFAULT_WELCOME_MD = `# Bem-vindo ao Markdown Studio

Um editor **Markdown completo** integrado ao **PaperDash**, com animação de digitação, destaque de sintaxe, matemática em **KaTeX**, diagramas **Mermaid** e exportação offline.

---

## Recursos principais

- [x] **Editor com animação de digitação** (\`typing-rise\`) e numeração de linhas
- [x] **Atalhos rápidos:** \`Ctrl/Cmd + B\` (negrito), \`Ctrl/Cmd + I\` (itálico), \`Ctrl/Cmd + K\` (link), \`Ctrl/Cmd + F\` (localizar), \`Ctrl/Cmd + S\` (salvar)
- [x] **Split View redimensionável** com rolagem sincronizada
- [x] **Sumário automático (TOC)** e gerenciador de múltiplos arquivos locais
- [ ] Experimente editar este documento ou criar um novo no painel à esquerda!

## Matemática com KaTeX

Fórmula inline: $E = mc^2$ e identidade de Euler $e^{i\\pi} + 1 = 0$.

Bloco em destaque:

$$
\\mathcal{L}(\\theta) = -\\frac{1}{N} \\sum_{i=1}^{N} \\left[ y_i \\log(\\hat{y}_i) + (1 - y_i) \\log(1 - \\hat{y}_i) \\right]
$$

## Diagramas com Mermaid

\`\`\`mermaid
flowchart LR
  A[Escrever Markdown] --> B{Preview ao vivo}
  B --> C[KaTeX & GFM]
  B --> D[Diagramas Mermaid]
  C --> E[Exportar .md / .html / PDF]
  D --> E
\`\`\`

## Tabela e Bloco de Código

| Atalho | Ação |
| :--- | :--- |
| \`Ctrl/Cmd + B\` | Negrito (\`**texto**\`) |
| \`Ctrl/Cmd + I\` | Itálico (\`*texto*\`) |
| \`Ctrl/Cmd + K\` | Inserir Link |
| \`Tab / Shift+Tab\` | Indentar / Desindentar |

\`\`\`javascript
function saudacao(nome) {
  return \`Olá, \${nome}! Bem-vindo ao PaperDash.\`;
}
console.log(saudacao("Pesquisador"));
\`\`\`

> Dica: você pode exportar este documento como **.md**, **.html** standalone ou imprimir diretamente em **PDF**.
`;

  const esc = (v) => escapeHtml(v);

  function createFolderObj(name, parentId = null) {
    return {
      id: `mdf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: String(name || "Nova pasta").trim() || "Nova pasta",
      parentId: parentId ?? null
    };
  }

  function createDoc(title, content, parentId = null) {
    const now = Date.now();
    return {
      id: `md-${now}-${Math.random().toString(36).slice(2, 6)}`,
      title: title || "Sem título.md",
      content: content ?? "",
      parentId: parentId ?? null,
      tags: [],
      createdAt: now,
      updatedAt: now,
      isPinned: false
    };
  }

  const storageKey = () => typeof projectKey === "function" ? projectKey(STORAGE_KEY) : STORAGE_KEY;

  // Texto guardado que não se consegue ler fica em outra chave, para nunca ser gravado por cima
  const damagedKey = (key) => `${key}:danificado`;

  // Devolve false se não houve espaço para a cópia: aí quem chamou não pode gravar em cima
  function keepDamaged(key, raw) {
    try {
      const base = damagedKey(key);
      let target = base, n = 1;
      while (localStorage.getItem(target) !== null && localStorage.getItem(target) !== raw) target = `${base}-${++n}`;
      localStorage.setItem(target, raw);
      return true;
    } catch (err) {
      console.warn("Aviso ao guardar a cópia dos documentos do Markdown:", err);
      return false;
    }
  }

  const isReadable = (raw) => {
    try {
      const value = JSON.parse(raw);
      return !!value && typeof value === "object";
    } catch (_) {
      return false;
    }
  };

  function loadState() {
    let locked = false;
    try {
      const raw = localStorage.getItem(storageKey());
      if (raw && !isReadable(raw)) {
        locked = !keepDamaged(storageKey(), raw);
        if (typeof showToast === "function") {
          showToast(locked
            ? "Os documentos do Markdown não puderam ser lidos. Nada será gravado, para não perder o que está guardado."
            : "Os documentos do Markdown não puderam ser lidos. Uma cópia do original foi guardada e vai no backup.", "error");
        }
      } else if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.docs) && parsed.docs.length > 0) {
          const migratedWrap = parsed.wrapV2Applied ? !!parsed.wordWrap : true;
          const migratedFormatBar = parsed.formatDefaultV2Applied ? !!parsed.formatBarOpen : false;

          let folders = [];
          let docs = parsed.docs.map(d => ({ ...d }));

          if (!Array.isArray(parsed.folders) || !parsed.foldersV2Applied) {
            folders = Array.isArray(parsed.folders) ? parsed.folders.map(f => ({ ...f })) : [];
            const rootByLower = new Map();
            folders.forEach(f => {
              if ((f.parentId ?? null) === null) {
                rootByLower.set(String(f.name || "").trim().toLowerCase(), f);
              }
            });
            const folderIds = new Set(folders.map(f => f.id));

            docs.forEach(d => {
              if (d.parentId !== undefined) {
                if (d.parentId !== null && !folderIds.has(d.parentId)) {
                  d.parentId = null;
                }
                return;
              }
              const fName = String(d.folder || "").trim();
              if (!fName) {
                d.parentId = null;
                return;
              }
              const key = fName.toLowerCase();
              let folder = rootByLower.get(key);
              if (!folder) {
                folder = createFolderObj(fName, null);
                folders.push(folder);
                folderIds.add(folder.id);
                rootByLower.set(key, folder);
              }
              d.parentId = folder.id;
            });
          } else {
            folders = parsed.folders.map(f => ({
              id: f.id,
              name: String(f.name || "Nova pasta").trim() || "Nova pasta",
              parentId: f.parentId ?? null
            }));
            const folderIds = new Set(folders.map(f => f.id));
            folders.forEach(f => {
              if (f.parentId !== null && !folderIds.has(f.parentId)) {
                f.parentId = null;
              }
            });
            docs.forEach(d => {
              if (d.parentId === undefined) {
                d.parentId = null;
              } else if (d.parentId !== null && !folderIds.has(d.parentId)) {
                d.parentId = null;
              }
            });
          }

          return {
            docs,
            folders,
            foldersV2Applied: true,
            activeDocId: parsed.activeDocId && docs.some(d => d.id === parsed.activeDocId)
              ? parsed.activeDocId
              : docs[0].id,
            viewMode: parsed.viewMode || "split",
            tocOpen: !!parsed.tocOpen,
            wordWrap: migratedWrap,
            wrapV2Applied: true,
            formatBarOpen: migratedFormatBar,
            formatDefaultV2Applied: true,
            syncScroll: parsed.syncScroll !== undefined ? !!parsed.syncScroll : true,
            splitRatio: typeof parsed.splitRatio === "number" ? Math.min(80, Math.max(20, parsed.splitRatio)) : 50
          };
        }
      }
    } catch (_) {
      // fallback para estado inicial
    }
    const geral = { id: "mdf-geral", name: "Geral", parentId: null };
    const welcome = createDoc("Bem-vindo.md", DEFAULT_WELCOME_MD, geral.id);
    welcome.isPinned = true;
    return {
      ...(locked ? { locked: true } : {}),
      docs: [welcome],
      folders: [geral],
      foldersV2Applied: true,
      activeDocId: welcome.id,
      viewMode: "split",
      tocOpen: false,
      wordWrap: true,
      wrapV2Applied: true,
      formatBarOpen: false,
      formatDefaultV2Applied: true,
      syncScroll: true,
      splitRatio: 50
    };
  }

  window.MarkdownStudioBase = { esc, createFolderObj, createDoc, storageKey, loadState, damagedKey, keepDamaged, isReadable };
})();
