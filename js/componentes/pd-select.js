/* Listas de opções no desenho do app, no lugar do <select> do navegador. */

const PDSelect = {
  activeSelect: null,
  activeTrigger: null,
  popoverEl: null,
  focusedIdx: -1,
  _bound: false,

  bindGlobal() {
    if (this._bound) return;
    this._bound = true;

    document.addEventListener("pointerdown", (e) => {
      if (!this.activeSelect) return;
      if (this.popoverEl && this.popoverEl.contains(e.target)) return;
      if (this.activeTrigger && this.activeTrigger.contains(e.target)) return;
      this.close();
    });

    document.addEventListener("keydown", (e) => {
      if (!this.activeSelect) return;
      if (e.key === "Escape") {
        e.preventDefault();
        const trig = this.activeTrigger;
        this.close();
        trig?.focus();
        return;
      }
      if (!this.popoverEl) return;
      const opts = Array.from(this.popoverEl.querySelectorAll(".pd-select-option:not(:disabled)"));
      if (!opts.length) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        this.focusedIdx = (this.focusedIdx + 1) % opts.length;
        this._syncFocused(opts);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        this.focusedIdx = (this.focusedIdx - 1 + opts.length) % opts.length;
        this._syncFocused(opts);
      } else if (e.key === "Enter" && this.focusedIdx >= 0 && opts[this.focusedIdx]) {
        e.preventDefault();
        opts[this.focusedIdx].click();
      }
    });

    window.addEventListener("resize", () => this.close());
    window.addEventListener("scroll", (e) => {
      if (!this.activeSelect) return;
      if (this.popoverEl && (e.target === this.popoverEl || this.popoverEl.contains(e.target))) return;
      this.close();
    }, true);
  },

  _syncFocused(opts) {
    opts.forEach((btn, idx) => btn.classList.toggle("is-focused", idx === this.focusedIdx));
    if (opts[this.focusedIdx]) opts[this.focusedIdx].scrollIntoView({ block: "nearest" });
  },

  init(root = document) {
    if (!root || typeof root.querySelectorAll !== "function") return;
    this.bindGlobal();
    root.querySelectorAll("select").forEach(sel => {
      if (sel.dataset.nativeSelect === "true") return;
      if (sel._pdTrigger) {
        this.refresh(sel);
        return;
      }

      const wrap = document.createElement("div");
      const isFull = sel.classList.contains("w-full") || sel.classList.contains("flex-1");
      wrap.className = `pd-select-wrap${isFull ? " is-full" : ""}`;
      if (sel.classList.contains("flex-1")) wrap.classList.add("flex-1", "min-w-0");

      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = `pd-select-trigger ${sel.className}`;
      trigger.setAttribute("aria-haspopup", "listbox");
      trigger.setAttribute("aria-expanded", "false");
      trigger.innerHTML = `
        <span class="pd-select-label"></span>
        <svg class="pd-select-chevron" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      `;

      sel.parentNode.insertBefore(wrap, sel);
      wrap.appendChild(sel);
      wrap.appendChild(trigger);

      sel.classList.add("pd-select-native-hidden");
      sel.tabIndex = -1;
      sel.setAttribute("aria-hidden", "true");

      sel._pdTrigger = trigger;
      sel._pdWrap = wrap;
      trigger._pdSelect = sel;

      trigger.addEventListener("click", (e) => {
        e.stopPropagation();
        if (sel.disabled) return;
        this.toggle(sel, trigger);
      });

      trigger.addEventListener("keydown", (e) => {
        if (sel.disabled) return;
        if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
          if (this.activeSelect !== sel) {
            e.preventDefault();
            this.open(sel, trigger);
          }
        }
      });

      sel.addEventListener("change", () => this.refresh(sel));
      this.refresh(sel);
    });
  },

  refresh(sel) {
    if (!sel || !sel._pdTrigger) return;
    const trigger = sel._pdTrigger;
    const labelEl = trigger.querySelector(".pd-select-label");
    const opt = sel.options[sel.selectedIndex] || sel.options[0];
    if (labelEl) {
      labelEl.textContent = opt ? opt.textContent : "";
    }
    trigger.disabled = !!sel.disabled;
    if (sel._pdWrap) {
      const isFull = sel.classList.contains("w-full") || sel.classList.contains("flex-1");
      sel._pdWrap.classList.toggle("is-full", isFull);
    }
    if (this.activeSelect === sel) {
      this._renderOptions(sel);
    }
  },

  toggle(sel, trigger) {
    if (this.activeSelect === sel) {
      this.close();
    } else {
      this.open(sel, trigger);
    }
  },

  open(sel, trigger) {
    this.close();
    this.activeSelect = sel;
    this.activeTrigger = trigger;
    trigger.setAttribute("aria-expanded", "true");

    if (!this.popoverEl) {
      this.popoverEl = document.createElement("div");
      this.popoverEl.id = "pd-select-popover";
      this.popoverEl.setAttribute("role", "listbox");
      document.body.appendChild(this.popoverEl);
    }

    this._renderOptions(sel);
    this.popoverEl.classList.remove("hidden");

    const rect = trigger.getBoundingClientRect();
    // listas de opções curtas podem pedir um menu mais estreito com data-menu-min
    const minW = Math.max(rect.width, Number(sel.dataset.menuMin ?? 180));
    const maxW = Math.min(380, window.innerWidth - 16);
    this.popoverEl.style.minWidth = `${Math.min(minW, maxW)}px`;
    this.popoverEl.style.maxWidth = `${maxW}px`;
    this.popoverEl.style.left = "0px";
    this.popoverEl.style.top = "0px";

    const popRect = this.popoverEl.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const openUp = spaceBelow < popRect.height && spaceAbove > spaceBelow;

    const top = openUp
      ? Math.max(8, rect.top - Math.min(popRect.height, spaceAbove) - 6)
      : Math.min(window.innerHeight - popRect.height - 8, rect.bottom + 6);

    let left = rect.left;
    if (left + popRect.width > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - popRect.width - 8);
    }

    this.popoverEl.style.left = `${Math.round(left)}px`;
    this.popoverEl.style.top = `${Math.round(top)}px`;

    const selectedBtn = this.popoverEl.querySelector(".pd-select-option.is-selected");
    if (selectedBtn) {
      selectedBtn.scrollIntoView({ block: "nearest" });
      const opts = Array.from(this.popoverEl.querySelectorAll(".pd-select-option:not(:disabled)"));
      this.focusedIdx = opts.indexOf(selectedBtn);
    } else {
      this.focusedIdx = -1;
    }
  },

  _renderOptions(sel) {
    if (!this.popoverEl) return;
    const curVal = sel.value;
    const buildOptionBtn = (opt) => {
      const selected = opt.value === curVal;
      return `
        <button type="button" role="option" aria-selected="${selected}"
          data-pd-value="${escapeHtml(opt.value)}"
          ${opt.disabled ? "disabled" : ""}
          class="pd-select-option${selected ? " is-selected" : ""}">
          <span class="truncate">${escapeHtml(opt.textContent)}</span>
          ${selected ? `
            <svg class="pd-select-check" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          ` : ""}
        </button>
      `;
    };

    const parts = [];
    Array.from(sel.children).forEach(child => {
      if (child.tagName === "OPTGROUP") {
        parts.push(`<div class="pd-select-group-label">${escapeHtml(child.label || "")}</div>`);
        Array.from(child.children).forEach(opt => {
          if (opt.tagName === "OPTION") parts.push(buildOptionBtn(opt));
        });
      } else if (child.tagName === "OPTION") {
        parts.push(buildOptionBtn(child));
      }
    });

    this.popoverEl.innerHTML = parts.join("") || `<div class="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">Sem opções</div>`;

    this.popoverEl.querySelectorAll(".pd-select-option").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (btn.disabled) return;
        const val = btn.getAttribute("data-pd-value");
        const trig = this.activeTrigger;
        if (sel.value !== val) {
          sel.value = val;
          this.refresh(sel);
          sel.dispatchEvent(new Event("change", { bubbles: true }));
        } else {
          this.refresh(sel);
        }
        this.close();
        trig?.focus();
      });
    });
  },

  close() {
    if (this.activeTrigger) {
      this.activeTrigger.setAttribute("aria-expanded", "false");
    }
    if (this.popoverEl) {
      this.popoverEl.classList.add("hidden");
    }
    this.activeSelect = null;
    this.activeTrigger = null;
    this.focusedIdx = -1;
  }
};

function initCustomSelects(root = document) {
  PDSelect.init(root);
}

function refreshCustomSelect(sel) {
  if (!sel) return;
  if (sel._pdTrigger) PDSelect.refresh(sel);
  else PDSelect.init(sel.parentNode || document);
}
