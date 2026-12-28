/* O estilo da linha do tempo dos tutoriais, do balão e das marcações. */
(function () {
  "use strict";
  const core = window.PaperDashTourCore;
  if (!core) return;
  const { node } = core;

  function mountStyle() {
    if (document.getElementById("pdt-timeline-style")) return;
    const style = node("style");
    style.id = "pdt-timeline-style";
    style.textContent = `
      /* Mesmo desenho do editor do menu circular (.radial-ed-*): vidro, espessura 3D, botões afundados */
      .pdt-dock{--ink:#0f172a;--soft:#475569;--line:rgba(100,116,139,.35);--sunk:#e2e8f0;--field:#f8fafc;--edge:#cbd5e1;--halo:0 0 4px rgba(255,255,255,.95);
        --inset:inset 0 3px 6px rgba(15,23,42,.3),inset 0 -1px 0 rgba(255,255,255,.8),0 1px 0 rgba(255,255,255,.7);
        position:fixed;z-index:2147483000;display:flex;flex-direction:column;box-sizing:border-box;overflow:hidden;border-radius:26px;color:var(--ink);border:2.5px solid rgba(100,116,139,.45);
        -webkit-backdrop-filter:blur(2px) saturate(1.3);backdrop-filter:blur(2px) saturate(1.3);
        background:linear-gradient(155deg,rgba(255,255,255,.06),rgba(226,232,240,.02));
        /* O contorno claro mantém o texto legível sobre o vidro */
        text-shadow:var(--halo);
        box-shadow:1px 1px 0 rgba(100,116,139,.3),2px 2px 0 rgba(100,116,139,.3),3px 3px 0 rgba(100,116,139,.3),4px 4px 0 rgba(100,116,139,.3),12px 20px 40px rgba(15,23,42,.3);
        font:12px Inter,system-ui,sans-serif;user-select:none}
      .dark .pdt-dock{--ink:#f8fafc;--soft:#94a3b8;--line:rgba(148,163,184,.2);--sunk:#050914;--field:#020617;--edge:#334155;--halo:0 0 4px rgba(2,6,23,.95);
        --inset:inset 0 4px 8px rgba(0,0,0,.85),inset 0 -1px 1px rgba(148,163,184,.2),0 1px 0 rgba(148,163,184,.22);
        border-color:rgba(203,213,225,.16);background:linear-gradient(155deg,rgba(30,42,74,.06),rgba(15,23,42,.02) 55%,rgba(10,15,31,.04));
        box-shadow:1px 1px 0 rgba(148,163,184,.2),2px 2px 0 rgba(148,163,184,.2),3px 3px 0 rgba(148,163,184,.2),4px 4px 0 rgba(148,163,184,.2),12px 22px 42px rgba(0,0,0,.5)}
      .pdt-dock::after{content:"";position:absolute;inset:0;z-index:8;pointer-events:none;border-radius:23px;box-shadow:inset 1px 1px 1px rgba(255,255,255,.12),inset -2px -3px 7px rgba(0,0,0,.22)}
      .pdt-dock button,.pdt-dock select{text-shadow:none;border:2px solid transparent;border-radius:9999px;background:var(--sunk);box-shadow:var(--inset);color:inherit;padding:4px 12px;font:600 12px Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap;outline:none;transition:transform .16s ease,filter .16s ease,background-color .16s ease}
      .dark .pdt-dock select option{background:#0f172a}
      .pdt-dock button:hover,.pdt-dock select:hover{transform:translateY(1px);filter:brightness(1.08)}
      .dark .pdt-dock button:hover,.dark .pdt-dock select:hover{background:#1a2440;filter:brightness(1.2)}
      .pdt-dock button.pdt-symbol{width:32px;height:28px;padding:0;display:inline-flex;align-items:center;justify-content:center;font-size:13px}
      .pdt-dock button.record{color:#e11d48}
      .pdt-dock button[hidden]{display:none}
      .pdt-dock button.pdt-done{background:#059669;color:#fff;box-shadow:0 0 8px rgba(5,150,105,.5)}
      .pdt-dock button.pdt-fold{width:40px}
      .pdt-symbol svg{display:block;flex:none}
      .pdt-dock button:disabled{opacity:.4;cursor:default;transform:none;filter:none}
      .pdt-dock button.rec,.dark .pdt-dock button.rec{background:#e11d48;color:#fff;box-shadow:0 0 10px rgba(225,29,72,.7)}
      .pdt-dock .pdt-close{position:absolute;top:0;right:0;z-index:9;width:52px;height:52px;display:flex;align-items:flex-start;justify-content:flex-end;padding:8px 8px 0 0;border:0;border-radius:0 0 0 100%;box-shadow:none;color:#64748b;opacity:.75;
        background:radial-gradient(circle 43px at 100% 0,rgba(100,116,139,.35),rgba(100,116,139,.15) 55%,rgba(100,116,139,0) 100%);transition:opacity .2s ease,color .2s ease}
      .pdt-dock .pdt-close:hover,.dark .pdt-dock .pdt-close:hover{opacity:1;color:#fff;transform:none;background:radial-gradient(circle 43px at 100% 0,rgb(225,29,72),rgba(225,29,72,.75) 55%,rgba(225,29,72,0) 100%);filter:drop-shadow(0 0 6px rgba(225,29,72,.6))}
      .pdt-bar{display:flex;align-items:center;gap:8px;min-height:50px;box-sizing:border-box;padding:9px 56px 9px 16px;flex-wrap:wrap;cursor:move;touch-action:none}
      .pdt-move{color:var(--soft);font-size:15px}
      .pdt-sep{width:1px;height:20px;background:var(--line)}
      .pdt-speed{min-width:44px;text-align:center;padding:5px 10px;border-radius:9999px;background:var(--sunk);box-shadow:var(--inset);font-weight:600;cursor:ns-resize;text-shadow:none}
      .pdt-bar label{display:flex;align-items:center;gap:4px;font-weight:600}
      .pdt-bar input[type=checkbox]{accent-color:#4f46e5}
      .pdt-status{flex:1 1 0;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:600}
      .pdt-note{font:700 11px ui-monospace,monospace;padding:3px 8px;border-radius:9999px;background:rgba(79,70,229,.12);color:#4338ca}
      .dark .pdt-note{background:rgba(99,102,241,.22);color:#c7d2fe}
      .pdt-body{display:flex;flex:1;min-height:0;border-top:2px solid var(--line)}
      .pdt-size{position:absolute;z-index:15;touch-action:none}
      .pdt-n,.pdt-s{left:20px;right:20px;height:7px;cursor:ns-resize}
      .pdt-e,.pdt-w{top:52px;bottom:20px;width:7px;cursor:ew-resize}
      .pdt-n{top:0}.pdt-s{bottom:0}.pdt-e{right:0}.pdt-w{left:0}
      .pdt-ne,.pdt-nw,.pdt-se,.pdt-sw{width:18px;height:18px}
      .pdt-ne{top:0;right:0;width:10px;height:10px;cursor:nesw-resize}.pdt-sw{bottom:0;left:0;cursor:nesw-resize}
      .pdt-nw{top:0;left:0;cursor:nwse-resize}.pdt-se{bottom:0;right:0;cursor:nwse-resize}
      .pdt-dock.small .pdt-n,.pdt-dock.small .pdt-s,.pdt-dock.small .pdt-ne,.pdt-dock.small .pdt-nw,.pdt-dock.small .pdt-se,.pdt-dock.small .pdt-sw{display:none}
      .pdt-tracks{flex:1;min-width:0;display:flex;overflow-y:auto;align-items:flex-start;margin:8px 10px 14px;border-radius:14px;background:color-mix(in srgb,var(--sunk) 55%,transparent);box-shadow:var(--inset);text-shadow:none}
      /* Barras de rolagem no desenho da janela: um filete arredondado e translúcido, sem trilho nem setas */
      .pdt-dock ::-webkit-scrollbar{width:9px;height:9px;background:transparent}
      .pdt-dock ::-webkit-scrollbar-track,.pdt-dock ::-webkit-scrollbar-corner{background:transparent}
      .pdt-dock ::-webkit-scrollbar-button{display:none}
      .pdt-dock ::-webkit-scrollbar-thumb{border:2px solid transparent;border-radius:9999px;background:rgba(100,116,139,.45) padding-box}
      .pdt-dock ::-webkit-scrollbar-thumb:hover{background:rgba(99,102,241,.8) padding-box}
      .dark .pdt-dock ::-webkit-scrollbar-thumb{background:rgba(148,163,184,.35) padding-box}
      .dark .pdt-dock ::-webkit-scrollbar-thumb:hover{background:rgba(167,139,250,.8) padding-box}
      @supports not selector(::-webkit-scrollbar){.pdt-dock *{scrollbar-width:thin;scrollbar-color:rgba(100,116,139,.45) transparent}}
      .pdt-names{width:62px;flex:none;color:var(--soft);font-weight:700;font-size:11px;border-right:1px solid var(--line)}
      .pdt-names .pdt-row-track{padding-left:10px;line-height:22px}
      .pdt-scroll{flex:1;min-width:0;overflow-x:auto;overflow-y:hidden;align-self:stretch;height:max-content;min-height:100%}
      .pdt-sheet{position:relative;min-height:100%;margin-left:8px}
      .pdt-row-track{position:relative;height:26px;border-bottom:1px solid var(--line);box-sizing:border-box}
      .pdt-row-track.ruler{height:20px;cursor:ew-resize}
      .pdt-row-track.steps{height:30px}
      .pdt-tick{position:absolute;top:3px;padding-left:3px;border-left:1px solid var(--line);height:14px;color:var(--soft);font-size:10px;pointer-events:none}
      .pdt-clip{position:absolute;top:3px;bottom:3px;border-radius:9999px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding:0 8px;box-sizing:border-box;font-size:11px;font-weight:600;line-height:17px;color:#fff;cursor:pointer;border:2px solid transparent}
      .pdt-clip.step{background:color-mix(in srgb,#fff 55%,transparent);color:#1e293b;border-color:#cbd5e1;line-height:20px}
      .dark .pdt-clip.step{background:color-mix(in srgb,#1e293b 55%,transparent);color:#e2e8f0;border-color:#475569}
      .pdt-clip.seg{display:flex;align-items:center;justify-content:center;padding:0}
      .pdt-clip.seg svg{flex:none;pointer-events:none}
      .pdt-clip.move,.pdt-clip.act,.pdt-clip.say,.pdt-clip.mark,.pdt-clip.gate{text-shadow:0 0 3px rgba(15,23,42,.85)}
      .pdt-clip.move svg,.pdt-clip.act svg,.pdt-clip.mark svg,.pdt-clip.gate svg{filter:drop-shadow(0 0 2px rgba(15,23,42,.85))}
      .pdt-clip.wait{background:rgba(100,116,139,.22);color:var(--ink)}
      .pdt-clip.move{background:color-mix(in srgb,#6366f1 55%,transparent)}
      .pdt-clip.act{background:color-mix(in srgb,#059669 55%,transparent)}
      .pdt-clip.say{background:color-mix(in srgb,#4f46e5 55%,transparent);cursor:grab}
      .pdt-clip.gate{background:color-mix(in srgb,#ca8a04 55%,transparent);cursor:grab}
      .pdt-typed{position:absolute;left:0;top:0;bottom:0;background:rgba(255,255,255,.22);pointer-events:none}
      .pdt-typing{position:absolute;top:0;bottom:0;width:9px;margin-left:-4px;cursor:ew-resize;z-index:1;touch-action:none}
      .pdt-typing::after{content:"";position:absolute;top:1px;bottom:1px;left:3px;width:3px;border-radius:2px;background:#facc15;box-shadow:0 0 4px rgba(0,0,0,.5)}
      .pdt-clip.mark{background:color-mix(in srgb,#e11d48 55%,transparent);cursor:grab;bottom:auto;height:16px;line-height:12px}
      .pdt-clip.step.on,.dark .pdt-clip.step.on{background:color-mix(in srgb,#4f46e5 70%,transparent);border-color:#3730a3;color:#fff}
      .pdt-clip.step.here{border-color:#6366f1}
      .pdt-clip.on{border-color:#facc15;box-shadow:0 0 0 1px #a16207,0 0 8px rgba(250,204,21,.8);z-index:2}
      .pdt-hint{position:fixed;transform:translateX(-50%);z-index:2147483002;display:flex;align-items:center;gap:4px;padding:3px 7px;border-radius:8px;background:#0f172a;color:#f8fafc;border:1px solid #a78bfa;box-shadow:0 6px 16px rgba(0,0,0,.35);font:600 11px Inter,system-ui,sans-serif;pointer-events:none}
      .pdt-edge{position:absolute;top:0;bottom:0;right:0;width:min(7px,45%);cursor:ew-resize;background:rgba(255,255,255,.35)}
      .pdt-edge.left{right:auto;left:0}
      .pdt-clip.moving{opacity:.3}
      .pdt-time{pointer-events:auto;transform:none;flex-direction:column;align-items:stretch;gap:6px;padding:7px;max-width:min(340px,90vw)}
      .pdt-time-row{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:4px}
      .pdt-time button{border:1px solid #334155;background:#1e293b;color:inherit;border-radius:9999px;padding:2px 8px;font:inherit;cursor:pointer}
      .pdt-time button:hover{border-color:#a78bfa}
      .pdt-time input[type=color]{width:34px;height:22px;padding:0;border:0;background:none;cursor:pointer}
      .pdt-time input[type=text]{width:52px;background:#020617;color:inherit;border:1px solid #334155;border-radius:5px;padding:2px 5px;font:inherit;text-align:right;outline:none}
      .pdt-time input:focus{border-color:#a78bfa}
      .pdt-bubble{overflow:visible;overflow-wrap:anywhere}
      .pdt-bubble.writing{cursor:text;user-select:text;white-space:pre-wrap;outline:none;border-style:solid;min-width:60px}
      .pdt-ghost{position:fixed!important;bottom:auto!important;z-index:2147483002;pointer-events:none;opacity:.95;box-shadow:0 8px 20px rgba(0,0,0,.45);transform:scale(1.06)}
      .pdt-insert{position:absolute;top:20px;bottom:0;width:3px;margin-left:-1px;z-index:4;border-radius:2px;background:#facc15;pointer-events:none}
      .pdt-clip.step .pdt-edge{background:rgba(250,204,21,.8)}
      .pdt-boundary{position:absolute;top:0;bottom:0;width:1px;background:var(--soft);pointer-events:none}
      .pdt-head{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;z-index:3;background:#e11d48;box-shadow:0 0 6px rgba(225,29,72,.8);cursor:ew-resize;touch-action:none}
      /* Área de pegar mais larga que o traço, com um puxador na régua */
      .pdt-head::before{content:"";position:absolute;top:0;bottom:0;left:-5px;right:-5px}
      .pdt-head::after{content:"";position:absolute;top:0;left:-5px;width:12px;height:12px;border-radius:50% 50% 50% 0;background:#e11d48;transform:rotate(-45deg)}
      .pdt-mini .pdt-head{pointer-events:none}
      .pdt-mini .pdt-head::after{display:none}
      .pdt-tracks.locked .pdt-clip{pointer-events:none}
      .pdt-mini{position:relative;display:flex;gap:2px;height:6px;margin:0 18px 12px}
      .pdt-part{background:rgba(100,116,139,.5);border-radius:3px;min-width:0}
      .pdt-dock.small .pdt-body,.pdt-dock:not(.small) .pdt-mini{display:none}
      .pdt-dock>*{transition:opacity .16s ease}
      .pdt-dock.morph>:not(.pdt-orb){opacity:0;pointer-events:none}
      .pdt-orb{display:flex;position:absolute;inset:0;z-index:20;align-items:center;justify-content:center;color:#fff;cursor:pointer;touch-action:none;text-shadow:none;opacity:0;pointer-events:none;transition:opacity .28s ease}
      .pdt-dock.becoming .pdt-orb{opacity:1}
      .pdt-dock.tucked{visibility:hidden}
      .pdt-dock.ball{border-radius:50%;background:linear-gradient(155deg,#6366f1,#4338ca)}
      .pdt-dock.ball>:not(.pdt-orb){display:none}
      .pdt-dock.ball .pdt-orb{opacity:1;pointer-events:auto}
      .pdt-dock.ball::after{border-radius:50%}
      .pdt-orb{box-sizing:border-box;border-radius:inherit}
      .pdt-dock.ball.home{border-radius:.75rem;background:none;border-color:transparent}
      .pdt-dock.ball.home::after{display:none}
      .pdt-dock.ball.live{background:linear-gradient(155deg,#fb7185,#be123c);animation:pdt-pulse 1.2s ease-in-out infinite}
      @keyframes pdt-pulse{50%{filter:brightness(1.35)}}
      /* Os avisos do app ficam por cima da janela do tutorial */
      #toast-container{z-index:2147483001}
      .pdt-glow{animation:pdt-glow 1.8s ease-in-out infinite alternate}
      @keyframes pdt-glow{from{filter:drop-shadow(0 0 1px color-mix(in srgb,var(--glow) 35%,transparent))}to{filter:drop-shadow(0 0 5px color-mix(in srgb,var(--glow) 70%,transparent))}}
      .pdt-marks{position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:2147482999;pointer-events:none;overflow:visible}`;
    document.head.appendChild(style);
  }

  window.PaperDashTimelineStyle = {
    mountStyle
  };
})();
