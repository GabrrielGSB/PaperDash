/* Cronômetro de estudo e alarme do cabeçalho. */

const STOPWATCH_STATE = {
  running: false,
  elapsedMs: 0,
  lastTickAt: 0,
  intervalId: null,
  lastPersistAt: 0
};

// Modo alarme: contagem regressiva separada, para não mexer no tempo de estudo do cronômetro.
const TIMER_STATE = {
  on: localStorage.getItem("paperdash-timer-mode") === "1",
  running: false,
  remainingMs: 0,
  durationMs: 0,
  endAt: 0,
  intervalId: null,
  audio: null,
  beepId: null
};

function timerRemainingMs() {
  return Math.max(0, TIMER_STATE.running ? TIMER_STATE.endAt - Date.now() : TIMER_STATE.remainingMs);
}

// Segundos mostrados no cabeçalho e nas Configurações, conforme o modo.
function clockSeconds() {
  return TIMER_STATE.on ? Math.ceil(timerRemainingMs() / 1000) : getStopwatchTotalSeconds();
}

function refreshTimerViews() {
  renderStopwatchDisplay();
  if (document.getElementById("app-stopwatch-current-time")) renderAppSettingsOptions();
}

function pauseTimer() {
  TIMER_STATE.remainingMs = timerRemainingMs();
  TIMER_STATE.running = false;
  clearInterval(TIMER_STATE.intervalId);
  refreshTimerViews();
}

function toggleTimer() {
  if (TIMER_STATE.running) return pauseTimer();
  if (TIMER_STATE.remainingMs <= 0) {
    showToast("Defina o tempo do alarme com o botão + nas Configurações.", "info");
    return;
  }
  // o navegador só libera som a partir de um clique, então o áudio é preparado aqui
  try {
    TIMER_STATE.audio = TIMER_STATE.audio || new (window.AudioContext || window.webkitAudioContext)();
    TIMER_STATE.audio.resume();
  } catch (e) { }
  TIMER_STATE.running = true;
  TIMER_STATE.endAt = Date.now() + TIMER_STATE.remainingMs;
  clearInterval(TIMER_STATE.intervalId);
  TIMER_STATE.intervalId = setInterval(() => {
    if (timerRemainingMs() <= 0) return finishTimer();
    renderStopwatchDisplay();
  }, 250);
  refreshTimerViews();
}

function resetTimer() {
  TIMER_STATE.running = false;
  TIMER_STATE.remainingMs = 0;
  TIMER_STATE.durationMs = 0;
  clearInterval(TIMER_STATE.intervalId);
  refreshTimerViews();
}

function adjustTimer(deltaMs) {
  TIMER_STATE.remainingMs = Math.max(0, timerRemainingMs() + deltaMs);
  TIMER_STATE.durationMs = TIMER_STATE.remainingMs;
  if (TIMER_STATE.running) TIMER_STATE.endAt = Date.now() + TIMER_STATE.remainingMs;
  refreshTimerViews();
}

function beepTimer() {
  const audio = TIMER_STATE.audio;
  if (!audio) return;
  [0, 0.25, 0.5].forEach(delay => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    const at = audio.currentTime + delay;
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.25, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.18);
    osc.connect(gain).connect(audio.destination);
    osc.start(at);
    osc.stop(at + 0.2);
  });
}

function finishTimer() {
  TIMER_STATE.running = false;
  clearInterval(TIMER_STATE.intervalId);
  TIMER_STATE.remainingMs = TIMER_STATE.durationMs; // pronto para repetir
  refreshTimerViews();
  dismissTimerAlert();
  const box = document.createElement("div");
  box.id = "timer-alert";
  box.setAttribute("role", "alertdialog");
  box.innerHTML = `<div><strong>O tempo acabou!</strong><button type="button" onclick="dismissTimerAlert()">OK</button></div>`;
  document.body.appendChild(box);
  box.querySelector("button").focus();
  beepTimer();
  let repeats = 0;
  TIMER_STATE.beepId = setInterval(() => {
    if (++repeats >= 20) return clearInterval(TIMER_STATE.beepId);
    beepTimer();
  }, 1500);
}

function dismissTimerAlert() {
  clearInterval(TIMER_STATE.beepId);
  document.getElementById("timer-alert")?.remove();
}

function toggleTimerMode() {
  if (TIMER_STATE.running) pauseTimer();
  if (STOPWATCH_STATE.running) pauseStopwatch(true);
  dismissTimerAlert();
  TIMER_STATE.on = !TIMER_STATE.on;
  try {
    localStorage.setItem("paperdash-timer-mode", TIMER_STATE.on ? "1" : "0");
  } catch (e) { }
  refreshTimerViews();
}

function isStopwatchEnabled() {
  const projectVal = typeof getProjectHeaderAction === "function" ? getProjectHeaderAction("stopwatch") : null;
  if (projectVal !== null) return projectVal;
  return isHeaderButtonShown("paperdash-show-stopwatch");
}

function applyStopwatchVisibility() {
  const shown = isStopwatchEnabled();
  if (!shown && STOPWATCH_STATE.running) {
    pauseStopwatch(true);
  }
  const wrap = document.getElementById("header-stopwatch-wrap");
  if (!wrap) return;
  wrap.classList.toggle("hidden", !shown);
}

function getStopwatchTotalSeconds() {
  let ms = STOPWATCH_STATE.elapsedMs;
  if (STOPWATCH_STATE.running && STOPWATCH_STATE.lastTickAt) {
    ms += Math.max(0, Date.now() - STOPWATCH_STATE.lastTickAt);
  }
  return Math.max(0, Math.floor(ms / 1000));
}

function formatStopwatchTime(totalSec) {
  const sec = Math.max(0, Math.floor(totalSec || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function renderStopwatchDisplay() {
  const btn = document.getElementById("header-stopwatch-btn");
  const disp = document.getElementById("header-stopwatch-display");
  const running = TIMER_STATE.on ? TIMER_STATE.running : STOPWATCH_STATE.running;
  if (btn) btn.setAttribute("data-active", running ? "true" : "false");
  const current = document.getElementById("app-stopwatch-current-time");
  if (current) current.textContent = formatStopwatchTime(clockSeconds());
  if (disp) {
    disp.textContent = formatStopwatchTime(clockSeconds());
    disp.classList.toggle("text-brand-600", running);
    disp.classList.toggle("dark:text-brand-400", running);
    disp.classList.toggle("text-slate-500", !running);
    disp.classList.toggle("dark:text-slate-400", !running);
  }
}

function syncStopwatchToUserState(persistNow = true) {
  const sec = getStopwatchTotalSeconds();
  if (APP.currentUserState) {
    APP.currentUserState.stopwatch_seconds = sec;
    if (persistNow) persistUserState(APP.currentUserState);
  }
  return sec;
}

function pauseStopwatch(persistNow = true) {
  if (STOPWATCH_STATE.running && STOPWATCH_STATE.lastTickAt) {
    STOPWATCH_STATE.elapsedMs += Math.max(0, Date.now() - STOPWATCH_STATE.lastTickAt);
  }
  STOPWATCH_STATE.running = false;
  STOPWATCH_STATE.lastTickAt = 0;
  if (STOPWATCH_STATE.intervalId) {
    clearInterval(STOPWATCH_STATE.intervalId);
    STOPWATCH_STATE.intervalId = null;
  }
  renderStopwatchDisplay();
  syncStopwatchToUserState(persistNow);
}

function toggleStopwatch() {
  if (TIMER_STATE.on) return toggleTimer();
  if (STOPWATCH_STATE.running) {
    pauseStopwatch(true);
    return;
  }
  STOPWATCH_STATE.running = true;
  STOPWATCH_STATE.lastTickAt = Date.now();
  STOPWATCH_STATE.lastPersistAt = Date.now();
  if (STOPWATCH_STATE.intervalId) clearInterval(STOPWATCH_STATE.intervalId);
  STOPWATCH_STATE.intervalId = setInterval(() => {
    renderStopwatchDisplay();
    const now = Date.now();
    if (now - STOPWATCH_STATE.lastPersistAt >= 5000) {
      STOPWATCH_STATE.lastPersistAt = now;
      syncStopwatchToUserState(true);
    }
  }, 500);
  renderStopwatchDisplay();
}

function resetStopwatch() {
  if (TIMER_STATE.on) return resetTimer();
  if (STOPWATCH_STATE.intervalId) {
    clearInterval(STOPWATCH_STATE.intervalId);
    STOPWATCH_STATE.intervalId = null;
  }
  STOPWATCH_STATE.running = false;
  STOPWATCH_STATE.elapsedMs = 0;
  STOPWATCH_STATE.lastTickAt = 0;
  renderStopwatchDisplay();
  syncStopwatchToUserState(true);
  if (document.getElementById("app-stopwatch-current-time")) renderAppSettingsOptions();
  showToast("Cronômetro zerado.", "info");
}

// Zerar pede dois cliques com o botão direito, para um clique sem querer não apagar o tempo.
let lastStopwatchRightClick = 0;
function rightClickStopwatch() {
  const now = Date.now();
  if (now - lastStopwatchRightClick > 600) {
    lastStopwatchRightClick = now;
    showToast("Clique de novo com o botão direito para zerar.", "info");
    return;
  }
  lastStopwatchRightClick = 0;
  resetStopwatch();
}

function adjustStopwatchTime(amount, unit = "min", sign = -1) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) {
    showToast("Informe um valor maior que zero.", "info");
    return;
  }
  const deltaMs = Math.round(n * ({ sec: 1, hour: 3600 }[unit] || 60) * 1000);
  if (TIMER_STATE.on) return adjustTimer(sign * deltaMs);
  if (STOPWATCH_STATE.running && STOPWATCH_STATE.lastTickAt) {
    STOPWATCH_STATE.elapsedMs += Math.max(0, Date.now() - STOPWATCH_STATE.lastTickAt);
    STOPWATCH_STATE.lastTickAt = Date.now();
  }
  STOPWATCH_STATE.elapsedMs = Math.max(0, STOPWATCH_STATE.elapsedMs + sign * deltaMs);
  renderStopwatchDisplay();
  syncStopwatchToUserState(true);
  if (document.getElementById("app-stopwatch-current-time")) renderAppSettingsOptions();
  showToast(`${sign < 0 ? "Retirado" : "Somado"} ${n} ${{ sec: "s", hour: "h" }[unit] || "min"} ${sign < 0 ? "do" : "ao"} cronômetro.`, "info");
}

function adjustStopwatchTimeFromSettings(sign) {
  const valEl = document.getElementById("app-stopwatch-subtract-val");
  const unitEl = document.getElementById("app-stopwatch-subtract-unit");
  adjustStopwatchTime(valEl?.value, unitEl?.value || "min", sign);
}

function loadStopwatchFromCurrentContext() {
  if (STOPWATCH_STATE.intervalId) {
    clearInterval(STOPWATCH_STATE.intervalId);
    STOPWATCH_STATE.intervalId = null;
  }
  STOPWATCH_STATE.running = false;
  STOPWATCH_STATE.lastTickAt = 0;
  const savedSec = Number(APP.currentUserState?.stopwatch_seconds || 0);
  STOPWATCH_STATE.elapsedMs = Math.max(0, Math.floor(savedSec)) * 1000;
  renderStopwatchDisplay();
}

function toggleStopwatchVisibility() {
  const next = !isStopwatchEnabled();
  const savedInProject = typeof setProjectHeaderAction === "function" && setProjectHeaderAction("stopwatch", next);
  if (!savedInProject) {
    try {
      localStorage.setItem("paperdash-show-stopwatch", next ? "1" : "0");
    } catch (e) { }
  }
  if (!next && STOPWATCH_STATE.running) {
    pauseStopwatch(true);
  }
  applyStopwatchVisibility();
  applyHeaderActionsVisibility();
  renderAppSettingsOptions();
}
