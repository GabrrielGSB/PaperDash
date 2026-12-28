/* Os tempos de um passo: arredondar, somar, a duração do balão e esticar ou encolher as partes. */
(function () {
  "use strict";
  const core = window.PaperDashTourCore;
  if (!core) return;
  const { plan } = core;

  const MIN = 100; // menor duração que se consegue arrastar (ms)
  const round = (ms) => Math.max(0, Math.round(ms / 50) * 50);
  const tempo = (step) => step.tempo || (step.tempo = {});
  const startOf = (index) => core.steps.slice(0, index).reduce((sum, s) => sum + plan(s).total, 0);

  // Duração do surgimento (igual à do sumiço) e instante, dentro do balão, em que o texto fica completo
  const riseSpan = (step, dur) => (step.balaoAnim === false ? 0 : Math.min(1000, dur * 0.4));
  const typingEnd = (step, dur) => Math.min(dur, step.tempo?.balaoEscrita ?? dur - riseSpan(step, dur));

  const balloonValue = (step) => {
    const { ini, dur } = plan(step).balao;
    return { kind: "balao", step, ms: dur, set: (ms) => { tempo(step).balaoIni = ini; tempo(step).balaoDur = Math.max(MIN, ms); } };
  };

  // Muda o tamanho do passo inteiro mantendo a proporção entre as partes dele
  function scaleStep(step) {
    const before = plan(step);
    const written = step.tempo?.balaoEscrita;
    const gatesBefore = (step.exigencias || []).map((g) => [g, g.at]);
    const marks = (step.marcas || []).map((m) => [m, m.ini, m.dur]);
    return (delta) => {
      const factor = Math.max(MIN * 2, before.total + delta) / before.total;
      const times = tempo(step);
      ["delay", "mover", "acao"].forEach((name) => { times[name] = Math.round(before[name] * factor); });
      delete times.antes;
      delete times.depois;
      if (before.balao) {
        times.balaoIni = Math.round(before.balao.ini * factor);
        times.balaoDur = Math.round(before.balao.dur * factor);
        if (written !== undefined) times.balaoEscrita = Math.round(written * factor);
      }
      gatesBefore.forEach(([g, at]) => { g.at = Math.round(at * factor); });
      marks.forEach(([m, ini, dur]) => { m.ini = Math.round(ini * factor); m.dur = Math.round(dur * factor); });
    };
  }

  // Borda esquerda: o fim fica parado e o vizinho de antes cede ou ganha o mesmo tempo.
  // No começo da linha não há vizinho: o trecho só muda de tamanho
  function rollSegment(step, name) {
    const i = core.steps.indexOf(step);
    const names = (s) => plan(s).order.filter((n) => n !== "mover" || s.tipo !== "tecla");
    const k = names(step).indexOf(name);
    const prev = k > 0 ? [step, names(step)[k - 1]] : i > 0 ? [core.steps[i - 1], names(core.steps[i - 1]).at(-1)] : null;
    const length = plan(step)[name];
    const given = prev ? plan(prev[0])[prev[1]] : Infinity;
    return (delta) => {
      const moved = Math.min(length, Math.max(-given, Math.round(delta / 50) * 50));
      tempo(step)[name] = length - moved;
      if (prev) tempo(prev[0])[prev[1]] = given + moved;
    };
  }

  function rollStep(step) {
    const prev = core.steps[core.steps.indexOf(step) - 1];
    const mine = scaleStep(step);
    if (!prev) return (delta) => mine(-delta);
    const theirs = scaleStep(prev);
    const total = plan(step).total, before = plan(prev).total;
    return (delta) => {
      const moved = Math.min(total - MIN * 2, Math.max(MIN * 2 - before, delta));
      mine(-moved);
      theirs(moved);
    };
  }

  window.PaperDashTimelineTimes = {
    MIN, round, tempo, startOf, riseSpan, typingEnd, balloonValue, scaleStep, rollSegment, rollStep
  };
})();
