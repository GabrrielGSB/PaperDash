/* Sistema operacional e perfil de programação: comandos e opções de compilação de cada um. */

window.PaperDashPlatform = {
  STORAGE_KEY: "paperdash-programming-os",
  serverHealth: null,

  OS_CONFIGS: {
    linux: {
      id: "linux",
      label: "Linux",
      pythonBin: "python3",
      startCommand: "python3 server/cpp_bridge.py",
      scriptCommand: "./server/start_cpp_bridge.sh",
      exeExt: "",
      exeLabel: "binário",
      linkMath: true,
      linkPthread: true,
      marchNative: true,
      installHint: "sudo apt install g++ gcc gdb"
    },
    windows: {
      id: "windows",
      label: "Windows",
      pythonBin: "python",
      startCommand: "python server/cpp_bridge.py",
      scriptCommand: "server\\start_cpp_bridge.bat",
      exeExt: ".exe",
      exeLabel: ".exe",
      linkMath: false,
      linkPthread: false,
      marchNative: true,
      installHint: "Instale MSYS2 / MinGW-w64 (g++ e gdb) no PATH"
    },
    macos: {
      id: "macos",
      label: "macOS",
      pythonBin: "python3",
      startCommand: "python3 server/cpp_bridge.py",
      scriptCommand: "./server/start_cpp_bridge.sh",
      exeExt: "",
      exeLabel: "binário",
      linkMath: true,
      linkPthread: true,
      marchNative: false,
      installHint: "xcode-select --install (ou brew install gcc gdb)"
    },
    android: {
      id: "android",
      label: "Android (Termux)",
      pythonBin: "python3",
      startCommand: "python3 server/cpp_bridge.py",
      scriptCommand: "./server/start_cpp_bridge.sh",
      exeExt: "",
      exeLabel: "binário",
      linkMath: true,
      linkPthread: true,
      marchNative: false,
      installHint: "pkg install python clang gdb"
    }
  },

  detectClientOS() {
    try {
      const uadPlat = String(navigator.userAgentData?.platform || "").toLowerCase();
      const plat = String(navigator.platform || "").toLowerCase();
      const ua = String(navigator.userAgent || "").toLowerCase();
      const combined = `${uadPlat} ${plat} ${ua}`;
      if (combined.includes("android")) return "android";
      if (combined.includes("iphone") || combined.includes("ipad") || combined.includes("ipod")) return "macos";
      if (combined.includes("win")) return "windows";
      if (combined.includes("mac") || combined.includes("darwin")) return "macos";
      if (combined.includes("linux") || combined.includes("x11")) return "linux";
    } catch (_) { }
    return "linux";
  },

  getMode() {
    try {
      const saved = localStorage.getItem(this.STORAGE_KEY);
      if (saved && (saved === "auto" || this.OS_CONFIGS[saved])) return saved;
    } catch (_) { }
    return "auto";
  },

  setMode(mode) {
    const valid = mode === "auto" || !!this.OS_CONFIGS[mode];
    const next = valid ? mode : "auto";
    try { localStorage.setItem(this.STORAGE_KEY, next); } catch (_) { }
    this.tellModules(true);
    if (typeof renderAppSettingsOptions === "function" && document.getElementById("app-programming-options")) {
      renderAppSettingsOptions();
    }
    return next;
  },

  setServerHealth(healthData) {
    if (!healthData || typeof healthData !== "object") return;
    this.serverHealth = healthData;
    if (this.getMode() === "auto") this.tellModules(false);
  },

  // Quem compila acompanha a mudança. chosen: a pessoa escolheu, e não o que foi detectado
  tellModules(chosen) {
    for (const module of allModules()) studioOf(module)?.applyPlatformConfig?.(chosen);
  },

  getServerOSFamily() {
    const fam = String(this.serverHealth?.os_family || "").toLowerCase();
    if (this.OS_CONFIGS[fam]) return fam;
    const plat = String(this.serverHealth?.platform || "").toLowerCase();
    if (plat.startsWith("win")) return "windows";
    if (plat === "darwin") return "macos";
    if (plat.startsWith("linux")) return "linux";
    return null;
  },

  getEffectiveOS() {
    const mode = this.getMode();
    if (mode !== "auto" && this.OS_CONFIGS[mode]) return mode;
    const serverOs = this.getServerOSFamily();
    if (serverOs && this.OS_CONFIGS[serverOs]) return serverOs;
    return this.detectClientOS();
  },

  getConfig() {
    const osId = this.getEffectiveOS();
    const base = this.OS_CONFIGS[osId] || this.OS_CONFIGS.linux;
    const mode = this.getMode();
    const rec = mode === "auto" ? this.serverHealth?.recommended : null;
    return {
      ...base,
      mode,
      detectedOS: this.detectClientOS(),
      serverOS: this.getServerOSFamily(),
      startCommand: rec?.start_command || base.startCommand,
      scriptCommand: rec?.script_command || base.scriptCommand,
      cppCompiler: rec?.cpp_compiler || (this.serverHealth?.tools?.["g++"] ? "g++" : (this.serverHealth?.tools?.["clang++"] ? "clang++" : "g++")),
      cCompiler: rec?.c_compiler || (this.serverHealth?.tools?.gcc ? "gcc" : (this.serverHealth?.tools?.clang ? "clang" : "gcc")),
      terminal: rec?.terminal || null
    };
  },

  getStartCommand() {
    return this.getConfig().startCommand;
  },

  getScriptCommand() {
    return this.getConfig().scriptCommand;
  },

  getExeLabel() {
    return this.getConfig().exeLabel;
  },

  getBoardRunnerFlags(lang = "cpp") {
    const cfg = this.getConfig();
    const flags = [lang === "c" ? "-std=c11" : "-std=c++20", "-O3"];
    if (cfg.marchNative) flags.push("-march=native");
    if (lang === "c" && cfg.linkMath) flags.push("-lm");
    if (cfg.linkPthread) flags.push("-pthread");
    return flags;
  }
};
