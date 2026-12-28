/* Onde as setas encaixam em cada bloco de C/C++ e nas formas próprias. */
Object.assign(BoardEditor, {
  getCppFuncAnchors(node) {
    if (!node || node.type !== "cpp-func") return [];
    const sig = this.parseCppFunctionSignature(node.text || "");
    const headerRatio = Math.min(0.45, 44 / Math.max(80, node.h || 220));
    const usable = Math.max(0.2, 0.92 - headerRatio);
    const anchors = [];

    sig.inputs.forEach((p, idx) => {
      const ry = Number((headerRatio + ((idx + 1) / (sig.inputs.length + 1)) * usable).toFixed(4));
      anchors.push({
        nodeId: node.id,
        portId: p.id,
        kind: "in",
        label: p.name,
        type: p.type,
        rx: 0,
        ry,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * ry)
      });
    });

    sig.outputs.forEach((p, idx) => {
      const ry = Number((headerRatio + ((idx + 1) / (sig.outputs.length + 1)) * usable).toFixed(4));
      anchors.push({
        nodeId: node.id,
        portId: p.id,
        kind: "out",
        label: p.name,
        type: p.type,
        rx: 1,
        ry,
        x: Math.round(node.x + node.w),
        y: Math.round(node.y + node.h * ry)
      });
    });

    return anchors;
  },


  getCppInputAnchors(node) {
    if (!node || node.type !== "cpp-input") return [];
    const vars = this.parseCppInputVariables(node.text || "");
    const headerRatio = Math.min(0.45, 36 / Math.max(80, node.h || 150));
    const usable = Math.max(0.25, 0.92 - headerRatio);
    return vars.map((v, idx) => {
      const ry = Number((headerRatio + ((idx + 1) / (vars.length + 1)) * usable).toFixed(4));
      return {
        nodeId: node.id,
        portId: v.id,
        kind: "out",
        label: v.name,
        type: v.type,
        value: v.value,
        rx: 1,
        ry,
        x: Math.round(node.x + node.w),
        y: Math.round(node.y + node.h * ry)
      };
    });
  },


  getCppOutputAnchors(node) {
    if (!node || node.type !== "cpp-output") return [];
    const ry = 0.58;
    return [{
      nodeId: node.id,
      portId: "in_0",
      kind: "in",
      label: "valor",
      type: "any",
      rx: 0,
      ry,
      x: Math.round(node.x),
      y: Math.round(node.y + node.h * ry)
    }];
  },


  getCppOpAnchors(node) {
    if (!node || node.type !== "cpp-op") return [];
    const cfg = this.getCppOpConfig(node);
    const headerFrac = Math.min(0.45, 40 / Math.max(70, node.h || 130));
    const usable = Math.max(0.2, 0.92 - headerFrac);
    const anchors = [];
    for (let i = 0; i < cfg.inputs; i++) {
      const ry = Number((headerFrac + ((i + 1) / (cfg.inputs + 1)) * usable).toFixed(4));
      anchors.push({
        nodeId: node.id,
        portId: `in_${i}`,
        kind: "in",
        label: `e${i + 1}`,
        type: "num",
        rx: 0,
        ry,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * ry)
      });
    }
    for (let i = 0; i < cfg.outputs; i++) {
      const ry = Number((headerFrac + ((i + 1) / (cfg.outputs + 1)) * usable).toFixed(4));
      const expr = cfg.exprs[i] || "+";
      anchors.push({
        nodeId: node.id,
        portId: `out_${i}`,
        kind: "out",
        label: expr,
        type: "auto",
        rx: 1,
        ry,
        x: Math.round(node.x + node.w),
        y: Math.round(node.y + node.h * ry)
      });
    }
    return anchors;
  },


  getCppMatrixAnchors(node) {
    if (!node || node.type !== "cpp-matrix") return [];
    const ry = 0.56;
    return [{
      nodeId: node.id,
      portId: "out_0",
      kind: "out",
      label: "matriz",
      type: "matrix",
      rx: 1,
      ry,
      x: Math.round(node.x + node.w),
      y: Math.round(node.y + node.h * ry)
    }];
  },


  getCppIfAnchors(node) {
    if (!node || node.type !== "cpp-if") return [];
    const cfg = this.getCppIfConfig(node);
    const headerFrac = Math.min(0.45, 38 / Math.max(80, node.h || 155));
    const usable = Math.max(0.25, 0.92 - headerFrac);
    const anchors = [];
    cfg.vars.forEach((vName, idx) => {
      const ry = Number((headerFrac + ((idx + 1) / (cfg.vars.length + 1)) * usable).toFixed(4));
      anchors.push({
        nodeId: node.id,
        portId: `in_${idx}`,
        kind: "in",
        label: vName,
        type: "auto",
        rx: 0,
        ry,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * ry)
      });
    });
    const outRy = Number((headerFrac + usable * 0.5).toFixed(4));
    anchors.push({
      nodeId: node.id,
      portId: "out_0",
      kind: "out",
      label: "bool",
      type: "bool",
      rx: 1,
      ry: outRy,
      x: Math.round(node.x + node.w),
      y: Math.round(node.y + node.h * outRy)
    });
    return anchors;
  },


  getCppSwitchAnchors(node) {
    if (!node || node.type !== "cpp-switch") return [];
    const cfg = this.getCppSwitchConfig(node);
    const headerFrac = Math.min(0.45, 38 / Math.max(80, node.h || 240));
    const usable = Math.max(0.25, 0.92 - headerFrac);
    const anchors = [];
    cfg.vars.forEach((vName, idx) => {
      const ry = Number((headerFrac + ((idx + 1) / (cfg.vars.length + 1)) * usable).toFixed(4));
      anchors.push({
        nodeId: node.id,
        portId: `in_${idx}`,
        kind: "in",
        label: vName,
        type: "auto",
        rx: 0,
        ry,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * ry)
      });
    });
    const outRy = Number((headerFrac + usable * 0.5).toFixed(4));
    anchors.push({
      nodeId: node.id,
      portId: "out_0",
      kind: "out",
      label: "switch",
      type: "auto",
      rx: 1,
      ry: outRy,
      x: Math.round(node.x + node.w),
      y: Math.round(node.y + node.h * outRy)
    });
    return anchors;
  },


  getCppLoopAnchors(node) {
    if (!node || (node.type !== "cpp-for" && node.type !== "cpp-while" && node.type !== "cpp-do-while")) return [];
    const isFor = node.type === "cpp-for";
    const isDoWhile = node.type === "cpp-do-while";
    const cfg = isFor ? this.getCppForConfig(node) : this.getCppWhileConfig(node);
    const bcfg = this.getCppLoopBlockConfig?.(node);
    const isBlocks = bcfg?.bodyMode === "blocks";
    const headerFrac = Math.min(0.45, 38 / Math.max(80, node.h || 185));
    const usable = Math.max(0.25, 0.92 - headerFrac);
    const anchors = [];
    const inDefs = cfg.vars.map((vName, idx) => ({ portId: `in_${idx}`, label: vName, type: "auto" }));
    if (isBlocks && bcfg.accumType !== "none") {
      inDefs.push({ portId: "in_acc", label: "acc ini", type: bcfg.accumType });
      if (node.loopHideNewAcc !== true) {
        inDefs.push({ portId: "in_body_ret", label: "novo acc", type: bcfg.accumType });
      }
    }
    inDefs.forEach((p, idx) => {
      const ry = Number((headerFrac + ((idx + 1) / (inDefs.length + 1)) * usable).toFixed(4));
      anchors.push({
        nodeId: node.id,
        portId: p.portId,
        kind: "in",
        label: p.label,
        type: p.type,
        rx: 0,
        ry,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * ry)
      });
    });
    if (isBlocks) {
      const outDefs = [{ portId: "out_iter", label: bcfg.iterVar || "i", type: "int" }];
      if (bcfg.accumType !== "none") {
        outDefs.push({ portId: "out_body_acc", label: "acc atual", type: bcfg.accumType });
        outDefs.push({ portId: "out_acc", label: "acc fim", type: bcfg.accumType });
      }
      outDefs.forEach((p, idx) => {
        const ry = Number((headerFrac + ((idx + 1) / (outDefs.length + 1)) * usable).toFixed(4));
        anchors.push({
          nodeId: node.id,
          portId: p.portId,
          kind: "out",
          label: p.label,
          type: p.type,
          rx: 1,
          ry,
          x: Math.round(node.x + node.w),
          y: Math.round(node.y + node.h * ry)
        });
      });
      return anchors;
    }
    const outRy = Number((headerFrac + usable * 0.5).toFixed(4));
    anchors.push({
      nodeId: node.id,
      portId: "out_0",
      kind: "out",
      label: isFor ? "for" : (isDoWhile ? "do/while" : "while"),
      type: "auto",
      rx: 1,
      ry: outRy,
      x: Math.round(node.x + node.w),
      y: Math.round(node.y + node.h * outRy)
    });
    return anchors;
  },


  getCppRandomAnchors(node) {
    if (!node || node.type !== "cpp-random") return [];
    const cfg = this.getCppRandomConfig(node);
    const ry = 0.56;
    return [{
      nodeId: node.id,
      portId: "out_0",
      kind: "out",
      label: "rand",
      type: cfg.cppType,
      rx: 1,
      ry,
      x: Math.round(node.x + node.w),
      y: Math.round(node.y + node.h * ry)
    }];
  },


  getCppCastAnchors(node) {
    if (!node || node.type !== "cpp-cast") return [];
    const cfg = this.getCppCastConfig(node);
    const ry = 0.62;
    return [
      {
        nodeId: node.id,
        portId: "in_0",
        kind: "in",
        label: "valor",
        type: "auto",
        rx: 0,
        ry,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * ry)
      },
      {
        nodeId: node.id,
        portId: "out_0",
        kind: "out",
        label: cfg.targetType,
        type: cfg.targetType,
        rx: 1,
        ry,
        x: Math.round(node.x + node.w),
        y: Math.round(node.y + node.h * ry)
      }
    ];
  },


  getCppDelayAnchors(node) {
    if (!node || node.type !== "cpp-delay") return [];
    const ry = 0.62;
    return [
      {
        nodeId: node.id,
        portId: "in_0",
        kind: "in",
        label: "sinal",
        type: "auto",
        rx: 0,
        ry,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * ry)
      },
      {
        nodeId: node.id,
        portId: "out_0",
        kind: "out",
        label: "atraso",
        type: "auto",
        rx: 1,
        ry,
        x: Math.round(node.x + node.w),
        y: Math.round(node.y + node.h * ry)
      }
    ];
  },


  getCppGroupAnchors(node) {
    if (!node || node.type !== "cpp-group") return [];
    const ins = Array.isArray(node.exposedInputs) ? node.exposedInputs : [];
    const outs = Array.isArray(node.exposedOutputs) ? node.exposedOutputs : [];
    const anchors = [];
    const headerFrac = 0.22;
    const usable = 0.74;
    ins.forEach((p, idx) => {
      const ry = Number((headerFrac + ((idx + 1) / (ins.length + 1)) * usable).toFixed(4));
      anchors.push({
        nodeId: node.id,
        portId: p.portId,
        kind: "in",
        label: p.label || `in${idx + 1}`,
        type: p.type || "auto",
        rx: 0,
        ry,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * ry)
      });
    });
    outs.forEach((p, idx) => {
      const ry = Number((headerFrac + ((idx + 1) / (outs.length + 1)) * usable).toFixed(4));
      anchors.push({
        nodeId: node.id,
        portId: p.portId,
        kind: "out",
        label: p.label || `out${idx + 1}`,
        type: p.type || "auto",
        rx: 1,
        ry,
        x: Math.round(node.x + node.w),
        y: Math.round(node.y + node.h * ry)
      });
    });
    return anchors;
  },


  getCppCsvAnchors(node) {
    if (!node || node.type !== "cpp-csv") return [];
    const cfg = this.getCppCsvConfig(node);
    const csvSource = (cfg.enableExportInputs && node.cppCsvGeneratedText) ? node.cppCsvGeneratedText : node.text;
    const parsed = this.parseCppCsvData(csvSource || "", cfg);
    const anchors = [];
    const headerFrac = 0.24;
    const usable = 0.72;
    if (cfg.enableExportInputs) {
      for (let i = 0; i < cfg.exportInputCount; i++) {
        const ry = Number((headerFrac + ((i + 1) / (cfg.exportInputCount + 1)) * usable).toFixed(4));
        anchors.push({
          nodeId: node.id,
          portId: `in_${i}`,
          kind: "in",
          label: `vec${i + 1}`,
          type: "vector<double>",
          rx: 0,
          ry,
          x: Math.round(node.x),
          y: Math.round(node.y + node.h * ry)
        });
      }
    }
    const outPorts = [
      ...parsed.columns.map((c, idx) => ({
        portId: `out_${idx}`,
        label: c.name,
        type: c.type
      })),
      {
        portId: "out_matrix",
        label: "matriz",
        type: "vector<vector<double>>"
      }
    ];
    outPorts.forEach((p, idx) => {
      const ry = Number((headerFrac + ((idx + 1) / (outPorts.length + 1)) * usable).toFixed(4));
      anchors.push({
        nodeId: node.id,
        portId: p.portId,
        kind: "out",
        label: p.label,
        type: p.type,
        rx: 1,
        ry,
        x: Math.round(node.x + node.w),
        y: Math.round(node.y + node.h * ry)
      });
    });
    return anchors;
  },


  getCppPlotAnchors(node) {
    if (!node || node.type !== "cpp-plot") return [];
    const cfg = this.getCppPlotConfig(node);
    if (cfg.useCustomX) {
      return [
        {
          nodeId: node.id,
          portId: "in_0",
          kind: "in",
          label: "Y",
          type: "vector<double>",
          rx: 0,
          ry: 0.42,
          x: Math.round(node.x),
          y: Math.round(node.y + node.h * 0.42)
        },
        {
          nodeId: node.id,
          portId: "in_1",
          kind: "in",
          label: "X",
          type: "vector<double>",
          rx: 0,
          ry: 0.72,
          x: Math.round(node.x),
          y: Math.round(node.y + node.h * 0.72)
        }
      ];
    }
    const ry = 0.56;
    return [{
      nodeId: node.id,
      portId: "in_0",
      kind: "in",
      label: "dados",
      type: "vector<double>",
      rx: 0,
      ry,
      x: Math.round(node.x),
      y: Math.round(node.y + node.h * ry)
    }];
  },


  getCppStringAnchors(node) {
    if (!node || node.type !== "cpp-string") return [];
    const cfg = this.getCppStringConfig(node);
    const outType = (cfg.op === "length" || cfg.op === "find")
      ? "int"
      : (cfg.op === "contains" ? "bool" : (cfg.op === "split" ? "vector<string>" : "string"));
    const ins = cfg.isTwoIn
      ? [
          { nodeId: node.id, portId: "in_0", kind: "in", label: "A", type: "string", rx: 0, ry: 0.44, x: Math.round(node.x), y: Math.round(node.y + node.h * 0.44) },
          { nodeId: node.id, portId: "in_1", kind: "in", label: "B", type: "string", rx: 0, ry: 0.74, x: Math.round(node.x), y: Math.round(node.y + node.h * 0.74) }
        ]
      : [
          { nodeId: node.id, portId: "in_0", kind: "in", label: "texto", type: "string", rx: 0, ry: 0.58, x: Math.round(node.x), y: Math.round(node.y + node.h * 0.58) }
        ];
    return [
      ...ins,
      { nodeId: node.id, portId: "out_0", kind: "out", label: cfg.op, type: outType, rx: 1, ry: 0.58, x: Math.round(node.x + node.w), y: Math.round(node.y + node.h * 0.58) }
    ];
  },


  getCustomShapeAnchors(node) {
    if (!node || node.type !== "custom-shape") return [];
    const ports = (Array.isArray(node.customPorts) ? node.customPorts : []).filter(p => p.kind !== "config");
    return ports.map(p => {
      const rx = Number.isFinite(Number(p.rx)) ? Number(p.rx) : 0.5;
      const ry = Number.isFinite(Number(p.ry)) ? Number(p.ry) : 0.5;
      return {
        nodeId: node.id,
        portId: p.portId,
        kind: p.kind || "in",
        label: p.label || p.portId,
        rx,
        ry,
        x: Math.round(node.x + node.w * rx),
        y: Math.round(node.y + node.h * ry)
      };
    });
  }
});
