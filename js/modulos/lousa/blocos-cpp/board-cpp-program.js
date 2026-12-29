/* Monta, a partir do fluxo, o programa em C++ que vai para o compilador e o que é exportado. */
Object.assign(BoardEditor, {
  buildCppFlowProgram(outputNodes) {
    if (!this._cppPass) return this.withCppPass(() => this.buildCppFlowProgram(outputNodes));
    this.normalizeAllCppArrows?.();
    const inputNodes = new Map();
    const matrixNodes = new Map();
    const csvNodes = new Map();
    const funcNodes = new Map();
    const visiting = new Set();
    const funcOrder = [];

    // Os laços montados com blocos cuja variável (a volta ou o acumulador) aparece no que `fn` monta
    let loopReads = new Set();
    const loopsReadBy = (fn) => {
      const outer = loopReads, loops = loopReads = new Set();
      const value = fn();
      loopReads = outer;
      loops.forEach(id => outer.add(id));
      return { value, loops };
    };

    // `plain`: fora de um laço. O que se calcula aí vale para o programa inteiro
    const rootCtx = {
      nodes: this.board?.nodes || [],
      arrows: this.board?.arrows || [],
      extInputs: null,
      scope: "",
      plain: true
    };
    const LONG_EXPR = 1500, known = new WeakMap(); // contexto → { "bloco:porta": expressão }
    let longCount = 0;

    const scopeKey = (ctx, id) => `${ctx?.scope || ""}${id}`;

    const ensureCsv = (node, ctx) => {
      const key = scopeKey(ctx, node.id);
      if (csvNodes.has(key)) return csvNodes.get(key);
      const cfg = this.getCppCsvConfig(node);
      const csvText = (cfg.enableExportInputs && node.cppCsvGeneratedText) ? node.cppCsvGeneratedText : String(node.text || "");
      const parsed = this.parseCppCsvData(csvText, cfg);
      const idx = csvNodes.size;
      const entry = { node, cfg, parsed, file: this.getSafeCppCsvFilename(node), varName: `__pd_csv_${idx}` };
      csvNodes.set(key, entry);
      return entry;
    };

    const ensureMatrix = (node, ctx) => {
      const key = scopeKey(ctx, node.id);
      if (matrixNodes.has(key)) return matrixNodes.get(key);
      const mat = this.getCppMatrixData(node);
      const idx = matrixNodes.size;
      const entry = { node, mat, varName: `__pd_mat_${idx}` };
      matrixNodes.set(key, entry);
      return entry;
    };

    const ensureInput = (node, ctx) => {
      const key = scopeKey(ctx, node.id);
      if (inputNodes.has(key)) return inputNodes.get(key);
      const vars = this.parseCppInputVariables(node.text || "");
      const idx = inputNodes.size;
      const entry = { node, vars, varName: `__pd_in_${idx}` };
      inputNodes.set(key, entry);
      return entry;
    };

    const resolveIncomingExpr = (ctx, targetNode, portId, fallbackIdx = 0) => {
      const incoming = this.findIncomingArrowInList(ctx.nodes, ctx.arrows, targetNode.id, portId, fallbackIdx);
      if (incoming?.startBind?.nodeId) {
        const upNode = (ctx.nodes || []).find(n => n.id === incoming.startBind.nodeId) || null;
        return {
          resolved: resolveSourceExpr(incoming.startBind.nodeId, incoming.startBind.portId, ctx),
          startNode: upNode
        };
      }
      if (ctx.extInputs?.size) {
        let ext = ctx.extInputs.get(`${targetNode.id}:${portId}`);
        if (!ext) {
          const inAnchors = this.getNodeAnchors(targetNode).filter(a => a.kind === "in");
          const target = inAnchors.find(a => a.portId === portId) || inAnchors[fallbackIdx];
          if (target) ext = ctx.extInputs.get(`${targetNode.id}:${target.portId}`);
        }
        if (ext) {
          // O valor que entra em um subfluxo é montado uma vez só: quem o usa depois também depende do laço
          const read = loopsReadBy(() => ext.resolve());
          ext.loops ||= read.loops;
          ext.loops.forEach(id => loopReads.add(id));
          return read.value;
        }
      }
      return null;
    };

    const ensureFunc = (node, ctx) => {
      const key = scopeKey(ctx, node.id);
      const had = funcNodes.get(key);
      if (had && !had.inLoop) return had;
      if (visiting.has(key)) {
        throw new Error(`Ciclo detectado na função "${node.id}".`);
      }
      visiting.add(key);
      const sig = this.parseCppFunctionSignature(node.text || "");
      if (!sig.valid) {
        throw new Error(`Assinatura inválida em um bloco Função C/C++:\n${(node.text || "").split("\n")[0] || "(vazio)"}`);
      }
      const { value: argExprs, loops } = loopsReadBy(() => sig.inputs.map((p, idx) => {
        const inc = resolveIncomingExpr(ctx, node, p.id, idx);
        if (!inc) {
          throw new Error(`Parâmetro "${p.name}" da função "${sig.name}" está desconectado.`);
        }
        return inc.resolved;
      }));
      visiting.delete(key);
      const idx = funcNodes.size;
      // Se o argumento muda a cada volta de um laço, a chamada fica dentro dele. As outras são feitas uma vez, antes de tudo
      const inLoop = loops.size > 0;
      const entry = { node, sig, argExprs, inLoop, varName: inLoop ? `${sig.name}(${argExprs.map(a => a.expr).join(", ")})` : `__pd_fn_${idx}` };
      funcNodes.set(key, entry);
      if (!had) funcOrder.push(entry);
      return entry;
    };

    // Um valor usado em vários lugares é montado uma vez só. Conta longa vira uma variável: repetida no texto, ela dobraria o
    // programa a cada bloco em corrente. O que sorteia, espera ou emite aos poucos continua no lugar em que é usado
    const resolveSourceExpr = (nodeId, portId, ctx = rootCtx) => {
      if (!ctx.plain || ctx.loopCompile) return buildSourceExpr(nodeId, portId, ctx);
      const key = `${nodeId}:${portId || ""}`;
      if (!known.has(ctx)) known.set(ctx, new Map());
      const had = known.get(ctx).get(key);
      if (had) return had;
      let res = buildSourceExpr(nodeId, portId, ctx);
      if (res.expr?.length > LONG_EXPR && !res.isStreamCb && !res.isCallbackIf && !res.maybeVoid && !/pd_rand|pd_delay|pd_sleep|__pd_ret/.test(res.expr)) {
        const varName = `__pd_val_${longCount++}`;
        funcOrder.push({ varName, expr: res.expr });
        res = { ...res, expr: varName };
      }
      known.get(ctx).set(key, res);
      return res;
    };

    const buildSourceExpr = (nodeId, portId, ctx) => {
      const srcNode = this.cppNodeIn(ctx.nodes, nodeId);
      if (!srcNode) throw new Error("Nó de origem não encontrado.");
      if (srcNode.type === "cpp-group" || (srcNode.type === "custom-shape" && Array.isArray(srcNode.innerNodes) && srcNode.innerNodes.length > 0)) {
        const { exposedInputs, exposedOutputs } = this.computeCppGroupPorts(srcNode);
        let expOut = null;
        const subExt = new Map();
        if (srcNode.type === "custom-shape") {
          const cPorts = Array.isArray(srcNode.customPorts) ? srcNode.customPorts : [];
          const outPort = (portId ? cPorts.find(p => p.portId === portId && (p.kind === "out" || p.kind === "inout")) : null)
            || cPorts.find(p => p.kind === "out" || p.kind === "inout");
          expOut = (outPort?.boundOutPortId ? exposedOutputs.find(o => o.portId === outPort.boundOutPortId) : null) || exposedOutputs[0];
          if (!expOut) {
            throw new Error(`Forma "${srcNode.customShapeName || "Forma"}" não possui saída de subfluxo disponível.`);
          }
          cPorts.forEach((p, idx) => {
            if (p.kind !== "in" && p.kind !== "inout" && p.kind !== "config") return;
            const ei = p.boundInPortId ? exposedInputs.find(item => item.portId === p.boundInPortId) : exposedInputs[idx];
            if (!ei) return;
            if (p.kind === "config") {
              const inf = this.inferCustomShapeConfigLiteral(p.value ?? p.defaultValue ?? "0");
              subExt.set(`${ei.innerNodeId}:${ei.innerPortId}`, {
                resolve: () => ({
                  resolved: {
                    expr: inf.cppExpr,
                    label: p.label || p.portId,
                    type: inf.cppType
                  },
                  startNode: null
                })
              });
              return;
            }
            let cached = null;
            let resolvedOnce = false;
            subExt.set(`${ei.innerNodeId}:${ei.innerPortId}`, {
              resolve: () => {
                if (!resolvedOnce) {
                  resolvedOnce = true;
                  cached = resolveIncomingExpr(ctx, srcNode, p.portId, idx);
                }
                return cached;
              }
            });
          });
        } else {
          expOut = (portId ? exposedOutputs.find(o => o.portId === portId) : null) || exposedOutputs[0];
          if (!expOut) {
            throw new Error(`Subfluxo "${srcNode.groupName || "Subfluxo"}" não possui porta de saída disponível.`);
          }
          exposedInputs.forEach((ei, idx) => {
            let cached = null;
            let resolvedOnce = false;
            subExt.set(`${ei.innerNodeId}:${ei.innerPortId}`, {
              resolve: () => {
                if (!resolvedOnce) {
                  resolvedOnce = true;
                  cached = resolveIncomingExpr(ctx, srcNode, ei.portId, idx);
                }
                return cached;
              }
            });
          });
        }
        const innerCtx = {
          nodes: Array.isArray(srcNode.innerNodes) ? srcNode.innerNodes : [],
          arrows: Array.isArray(srcNode.innerArrows) ? srcNode.innerArrows : [],
          extInputs: subExt,
          scope: `${ctx.scope || ""}${srcNode.id}_`,
          plain: !!ctx.plain && !ctx.loopCompile
        };
        const outRes = resolveSourceExpr(expOut.innerNodeId, expOut.innerPortId, innerCtx);
        return { ...outRes, label: expOut.label || outRes.label };
      }
      if (srcNode.type === "cpp-input") {
        const entry = ensureInput(srcNode, ctx);
        if (!entry.vars.length) {
          throw new Error("Bloco de Entrada C/C++ não possui variáveis válidas.");
        }
        let vIdx = portId ? entry.vars.findIndex(v => v.id === portId) : 0;
        if (vIdx < 0) vIdx = 0;
        const v = entry.vars[vIdx];
        return {
          expr: `std::get<${vIdx}>(${entry.varName})`,
          label: v.name,
          type: v.type
        };
      }
      if (srcNode.type === "cpp-matrix") {
        const entry = ensureMatrix(srcNode, ctx);
        return {
          expr: entry.varName,
          label: `M(${entry.mat.rows}×${entry.mat.cols})`,
          type: `vector<vector<${entry.mat.elemType}>>`
        };
      }
      if (srcNode.type === "cpp-func") {
        const entry = ensureFunc(srcNode, ctx);
        if (!entry.sig.outputs.length) {
          throw new Error(`A função "${entry.sig.name}" retorna void e não emite valor de saída.`);
        }
        let oIdx = portId ? entry.sig.outputs.findIndex(o => o.id === portId) : 0;
        if (oIdx < 0) oIdx = 0;
        const outInfo = entry.sig.outputs[oIdx];
        const expr = entry.sig.outputs.length > 1
          ? `std::get<${oIdx}>(${entry.varName})`
          : entry.varName;
        return {
          expr,
          label: `${entry.sig.name}()`,
          type: outInfo.type
        };
      }
      if (srcNode.type === "cpp-op") {
        const cfg = this.getCppOpConfig(srcNode);
        let oIdx = portId ? parseInt(String(portId).replace(/^out_/, ""), 10) : 0;
        if (Number.isNaN(oIdx) || oIdx < 0 || oIdx >= cfg.outputs) oIdx = 0;
        const opExpr = cfg.exprs[oIdx] || "+";
        const argExprs = [];
        for (let i = 0; i < cfg.inputs; i++) {
          const inc = resolveIncomingExpr(ctx, srcNode, `in_${i}`, i);
          if (!inc) {
            throw new Error(`Entrada ${i + 1} do bloco Operação está desconectada.`);
          }
          argExprs.push(inc.resolved.expr);
        }
        const lambdaParams = argExprs.map((_, i) => `auto _a${i}`).join(", ");
        const lambdaArgs = argExprs.map((_, i) => `_a${i}`);
        const fusedBody = this.buildCppOpExpression(opExpr, lambdaArgs, true);
        const divIndices = this.getCppOpDivisorIndices(opExpr, argExprs.length);
        const checkBody = divIndices.map(idx => `pd_check_nonzero(_a${idx}, _n);`).join(" ");
        const checkParams = divIndices.length
          ? `size_t _n, ${argExprs.map((_, i) => `const auto& _a${i}`).join(", ")}`
          : `size_t, const auto&...`;
        return {
          expr: `pd_eval_op([](${checkParams}) { ${checkBody} }, [](${lambdaParams}) { return ${fusedBody}; }, ${argExprs.join(", ")})`,
          label: `op(${opExpr})`,
          type: "auto"
        };
      }
      if (srcNode.type === "cpp-if") {
        const cfg = this.getCppIfConfig(srcNode);
        const argExprs = cfg.vars.map((vName, idx) => {
          const inc = resolveIncomingExpr(ctx, srcNode, `in_${idx}`, idx);
          if (!inc) {
            throw new Error(`Variável "${vName}" do bloco Condicional IF está desconectada.`);
          }
          return inc.resolved.expr;
        });
        const params = cfg.vars.map(v => `auto ${v}`).join(", ");
        const hasCustomBody = cfg.bodies.some(b => String(b || "").trim()) || (cfg.mode !== "if" && String(cfg.elseBody || "").trim());
        const lbl = cfg.mode === "if-else-if" ? "if/else if" : (cfg.mode === "if-else" ? "if/else" : "if");
        if (!hasCustomBody) {
          const branches = cfg.conditions.map((c, idx) => {
            const cond = String(c || "").trim() || "false";
            return `${idx === 0 ? "if" : "else if"} (${cond}) return true;`;
          }).join(" ");
          return {
            expr: `([](${params}) -> bool { ${branches} return false; })(${argExprs.join(", ")})`,
            label: lbl,
            type: "bool"
          };
        }
        const branches = cfg.conditions.map((c, idx) => {
          const cond = String(c || "").trim() || "false";
          const body = String(cfg.bodies[idx] || "").trim();
          return { cond, body, isElseIf: idx > 0 };
        });
        const elseCode = cfg.mode !== "if" ? String(cfg.elseBody || "").trim() : "";
        const allBodies = [...branches.map(b => b.body), ...(cfg.mode !== "if" ? [elseCode] : [])];
        const hasAnyReturn = allBodies.some(b => /\breturn\b/.test(b));
        const hasAnyNoReturn = allBodies.some(b => !/\breturn\b/.test(b)) || (cfg.mode === "if" && hasAnyReturn);
        const mixedReturn = hasAnyReturn && hasAnyNoReturn;
        if (mixedReturn) {
          const wrapCbBody = (b) => b.replace(/\breturn\s+([^;]+);/g, "{ __pd_ret($1); return; }");
          const branchesStr = branches.map(b => `${b.isElseIf ? "else if" : "if"} (${b.cond}) { ${wrapCbBody(b.body)} }`).join(" ");
          const elseBranch = cfg.mode !== "if" ? ` else { ${wrapCbBody(elseCode)} }` : "";
          const cbParams = ["auto&& __pd_ret", ...cfg.vars.map(v => `auto ${v}`)].join(", ");
          return {
            expr: `[&](auto&& __pd_ret) { ([](${cbParams}) { ${branchesStr}${elseBranch} })(__pd_ret${argExprs.length ? ", " + argExprs.join(", ") : ""}); }`,
            label: lbl,
            type: "auto",
            isCallbackIf: true
          };
        }
        const branchesStr = branches.map(b => `${b.isElseIf ? "else if" : "if"} (${b.cond}) { ${b.body} }`).join(" ");
        const elseBranch = cfg.mode !== "if" ? ` else { ${elseCode} }` : "";
        return {
          expr: `([](${params}) { ${branchesStr}${elseBranch} })(${argExprs.join(", ")})`,
          label: lbl,
          type: "auto",
          maybeVoid: true
        };
      }
      if (srcNode.type === "cpp-switch") {
        const cfg = this.getCppSwitchConfig(srcNode);
        const argExprs = cfg.vars.map((vName, idx) => {
          const inc = resolveIncomingExpr(ctx, srcNode, `in_${idx}`, idx);
          if (!inc) {
            throw new Error(`Variável "${vName}" do bloco Switch está desconectada.`);
          }
          return inc.resolved.expr;
        });
        const params = cfg.vars.map(v => `auto ${v}`).join(", ");
        const swExpr = String(cfg.expr || "").trim() || (cfg.vars[0] || "0");
        const hasCustomBody = cfg.cases.some(c => String(c.body || "").trim()) || (cfg.hasDefault && String(cfg.defaultBody || "").trim());
        if (!hasCustomBody) {
          const casesCode = cfg.cases.map(c => `case ${String(c.value || "0").trim()}: return true;`).join(" ");
          return {
            expr: `([](${params}) -> bool { switch (${swExpr}) { ${casesCode} } return false; })(${argExprs.join(", ")})`,
            label: "switch",
            type: "bool"
          };
        }
        const defCode = cfg.hasDefault ? String(cfg.defaultBody || "").trim() : "";
        const allBodies = [...cfg.cases.map(c => String(c.body || "").trim()), ...(cfg.hasDefault ? [defCode] : [])];
        const hasAnyReturn = allBodies.some(b => /\breturn\b/.test(b));
        const hasAnyNoReturn = allBodies.some(b => !/\breturn\b/.test(b)) || (!cfg.hasDefault && hasAnyReturn);
        const mixedReturn = hasAnyReturn && hasAnyNoReturn;
        const formatCaseBody = (b) => {
          const trimmed = String(b || "").trim();
          if (mixedReturn) {
            const replaced = trimmed.replace(/\breturn\s+([^;]+);/g, "{ __pd_ret($1); return; }");
            return /\b(return|break)\b/.test(replaced) ? replaced : `${replaced}${replaced ? " " : ""}break;`;
          }
          return /\b(return|break)\b/.test(trimmed) ? trimmed : `${trimmed}${trimmed ? " " : ""}break;`;
        };
        const casesStr = cfg.cases.map(c => `case ${String(c.value || "0").trim()}: { ${formatCaseBody(c.body)} }`).join(" ");
        const defStr = cfg.hasDefault ? ` default: { ${formatCaseBody(defCode)} }` : "";
        if (mixedReturn) {
          const cbParams = ["auto&& __pd_ret", ...cfg.vars.map(v => `auto ${v}`)].join(", ");
          return {
            expr: `[&](auto&& __pd_ret) { ([](${cbParams}) { switch (${swExpr}) { ${casesStr}${defStr} } })(__pd_ret${argExprs.length ? ", " + argExprs.join(", ") : ""}); }`,
            label: "switch",
            type: "auto",
            isCallbackIf: true
          };
        }
        return {
          expr: `([](${params}) { switch (${swExpr}) { ${casesStr}${defStr} } })(${argExprs.join(", ")})`,
          label: "switch",
          type: "auto",
          maybeVoid: true
        };
      }
      const buildLoopResolved = (loopNode, perIterDelayUs = 0, loopCtx = ctx, loopPortId = portId) => {
        if (loopNode.loopBodyMode === "blocks") {
          const res = this.buildCppLoopBlocksExpr(loopCtx, loopNode, loopPortId, perIterDelayUs, resolveSourceExpr, resolveIncomingExpr);
          // Lida no corpo, a variável do laço continua em aberto; com o laço inteiro montado, ela ficou dentro dele
          if (loopCtx.loopCompile?.[loopNode.id] && (loopPortId === "out_iter" || loopPortId === "out_body_acc")) loopReads.add(loopNode.id);
          else loopReads.delete(loopNode.id);
          return res;
        }
        const isFor = loopNode.type === "cpp-for";
        const isDoWhile = loopNode.type === "cpp-do-while";
        const cfg = isFor ? this.getCppForConfig(loopNode) : this.getCppWhileConfig(loopNode);
        const lbl = isFor ? "for" : (isDoWhile ? "do/while" : "while");
        const argExprs = cfg.vars.map((vName, idx) => {
          const inc = resolveIncomingExpr(loopCtx, loopNode, `in_${idx}`, idx);
          if (!inc) {
            throw new Error(`Variável "${vName}" do bloco ${lbl.toUpperCase()} está desconectada.`);
          }
          return inc.resolved.expr;
        });
        const params = cfg.vars.map(v => `auto ${v}`).join(", ");
        const body = String(cfg.body || "").trim();
        const sleepStmt = perIterDelayUs > 0 ? `pd_sleep_us(${perIterDelayUs}LL);` : "";
        if (!body) {
          if (isFor) {
            const condExpr = cfg.cond.trim() ? `(${cfg.cond}) && __pd_cnt < 1000000` : `__pd_cnt < 1000000`;
            return {
              expr: `([](${params}) -> int { int __pd_cnt = 0; for (${cfg.init}; ${condExpr}; ${cfg.step}) { ++__pd_cnt; ${sleepStmt} } return __pd_cnt; })(${argExprs.join(", ")})`,
              label: lbl,
              type: "int"
            };
          }
          if (perIterDelayUs > 0) {
            return {
              expr: `([](${params}) -> bool { bool __pd_ok = static_cast<bool>(${cfg.cond.trim() || "false"}); ${sleepStmt} return __pd_ok; })(${argExprs.join(", ")})`,
              label: lbl,
              type: "bool"
            };
          }
          return {
            expr: `([](${params}) -> bool { return static_cast<bool>(${cfg.cond.trim() || "false"}); })(${argExprs.join(", ")})`,
            label: lbl,
            type: "bool"
          };
        }
        const buildLoopStmt = (inner) => isFor
          ? `for (${cfg.init}; ${cfg.cond}; ${cfg.step}) {\n${inner}\n}`
          : (isDoWhile
            ? `do {\n${inner}\n} while (${cfg.cond.trim() || "false"});`
            : `while (${cfg.cond.trim() || "false"}) {\n${inner}\n}`);
        if (/\breturn\b/.test(body)) {
          const retRepl = perIterDelayUs > 0
            ? `{ ${sleepStmt} __pd_ret($1); return; }`
            : `{ __pd_ret($1); return; }`;
          const wrappedBody = body.replace(/\breturn\s+([^;]+);/g, retRepl);
          const iterBody = sleepStmt ? `${wrappedBody} ${sleepStmt}` : wrappedBody;
          const cbParams = ["auto&& __pd_ret", ...cfg.vars.map(v => `auto ${v}`)].join(", ");
          return {
            expr: `[&](auto&& __pd_ret) { ([](${cbParams}) { ${buildLoopStmt(iterBody)} })(__pd_ret${argExprs.length ? ", " + argExprs.join(", ") : ""}); }`,
            label: lbl,
            type: "auto",
            isCallbackIf: true
          };
        }
        const iterBody = sleepStmt ? `${body} ${sleepStmt}` : body;
        return {
          expr: `([](${params}) { ${buildLoopStmt(iterBody)} })(${argExprs.join(", ")})`,
          label: lbl,
          type: "auto",
          maybeVoid: true
        };
      };

      if (srcNode.type === "cpp-loop-iter") {
        const activeLc = ctx?.activeLoopId ? ctx.loopCompile?.[ctx.activeLoopId] : Object.values(ctx?.loopCompile || {})[0];
        if (activeLc) {
          loopReads.add(ctx.activeLoopId || Object.keys(ctx.loopCompile)[0]);
          if (portId === "out_1") return { expr: activeLc.accVarName, label: "acc", type: activeLc.accumType };
          return { expr: activeLc.iterVar, label: activeLc.iterVar, type: "int" };
        }
        return { expr: "0", label: "iter", type: "int" };
      }
      if (srcNode.type === "cpp-for" || srcNode.type === "cpp-while" || srcNode.type === "cpp-do-while") {
        return buildLoopResolved(srcNode, 0, ctx, portId);
      }
      if (srcNode.type === "cpp-delay") {
        const cfg = this.getCppDelayConfig(srcNode);
        const incoming = this.findIncomingArrowInList(ctx.nodes, ctx.arrows, srcNode.id, "in_0", 0);
        const upNode = incoming?.startBind?.nodeId ? (ctx.nodes || []).find(n => n.id === incoming.startBind.nodeId) : null;
        if (upNode && (upNode.type === "cpp-for" || upNode.type === "cpp-while" || upNode.type === "cpp-do-while")) {
          const loopRes = buildLoopResolved(upNode, cfg.us, ctx, incoming.startBind?.portId);
          return {
            ...loopRes,
            label: `${loopRes.label} ⏱${cfg.val}${cfg.unit === "us" ? "µs" : cfg.unit}`
          };
        }
        const inc = resolveIncomingExpr(ctx, srcNode, "in_0", 0);
        if (!inc) {
          throw new Error(`Entrada do bloco Atraso (Delay) está desconectada.`);
        }
        const inResolved = inc.resolved;
        const unitLbl = cfg.unit === "us" ? "µs" : cfg.unit;
        if (inResolved.isStreamCb) {
          return {
            expr: `[&](auto&& __pd_ret) { ${inResolved.expr}([&](const auto& __pd_v) { __pd_ret(__pd_v); pd_sleep_us(${cfg.us}LL); }); }`,
            label: `${inResolved.label} ⏱${cfg.val}${unitLbl}`,
            type: inResolved.type,
            isStreamCb: true
          };
        }
        if (inResolved.isCallbackIf) {
          return {
            expr: `[&](auto&& __pd_ret) { ${inResolved.expr}([&](const auto& __pd_v) { pd_sleep_us(${cfg.us}LL); __pd_ret(__pd_v); }); }`,
            label: `${inResolved.label} ⏱${cfg.val}${unitLbl}`,
            type: inResolved.type,
            isCallbackIf: true
          };
        }
        if (inResolved.maybeVoid) {
          return {
            expr: `pd_delay(${cfg.us}LL, [&]() { return (${inResolved.expr}); })`,
            label: `${inResolved.label} ⏱${cfg.val}${unitLbl}`,
            type: inResolved.type,
            maybeVoid: true
          };
        }
        return {
          expr: `pd_delay(${cfg.us}LL, [&]() { return (${inResolved.expr}); })`,
          label: `${inResolved.label} ⏱${cfg.val}${unitLbl}`,
          type: inResolved.type
        };
      }
      if (srcNode.type === "cpp-csv") {
        const csvEntry = ensureCsv(srcNode, ctx);
        if (portId === "out_matrix") {
          return { expr: `${csvEntry.varName}_mat`, label: `${csvEntry.cfg.fileName}.matriz`, type: "vector<vector<double>>" };
        }
        const mCol = String(portId || "").match(/^out_(\d+)$/);
        const colIdx = mCol ? parseInt(mCol[1], 10) : 0;
        const col = csvEntry.parsed.columns[colIdx];
        if (!col) {
          throw new Error(`Coluna #${colIdx + 1} do bloco CSV "${csvEntry.cfg.fileName}" não existe.`);
        }
        csvEntry.usedCols = csvEntry.usedCols || new Map();
        csvEntry.usedCols.set(colIdx, col);
        return {
          expr: `${csvEntry.varName}_c${colIdx}`,
          label: col.name,
          type: col.type
        };
      }

      if (srcNode.type === "cpp-string") {
        const cfg = this.getCppStringConfig(srcNode);
        const inc0 = resolveIncomingExpr(ctx, srcNode, "in_0", 0);
        if (!inc0) {
          throw new Error(`Entrada do bloco String / Texto está desconectada.`);
        }
        const s0Expr = `pd_cast<std::string>(${inc0.resolved.expr})`;
        const a1Lit = this.toCppStringLiteral(cfg.arg1);
        const a2Lit = this.toCppStringLiteral(cfg.arg2);
        if (cfg.op === "concat") {
          const inc1 = resolveIncomingExpr(ctx, srcNode, "in_1", 1);
          if (!inc1) throw new Error(`Segunda entrada (B) do bloco String / Texto está desconectada.`);
          const s1Expr = `pd_cast<std::string>(${inc1.resolved.expr})`;
          return { expr: `(${s0Expr} + ${s1Expr})`, label: "str.concat", type: "string" };
        }
        if (cfg.op === "length") return { expr: `static_cast<int>(${s0Expr}.size())`, label: "str.length", type: "int" };
        if (cfg.op === "upper") return { expr: `pd_str_upper(${s0Expr})`, label: "str.upper", type: "string" };
        if (cfg.op === "lower") return { expr: `pd_str_lower(${s0Expr})`, label: "str.lower", type: "string" };
        if (cfg.op === "trim") return { expr: `pd_str_trim(${s0Expr})`, label: "str.trim", type: "string" };
        if (cfg.op === "reverse") return { expr: `pd_str_reverse(${s0Expr})`, label: "str.reverse", type: "string" };
        if (cfg.op === "substr") {
          const posVal = parseInt(cfg.arg1 || "0", 10) || 0;
          const lenTrim = String(cfg.arg2 || "").trim();
          const lenVal = lenTrim === "" ? -1 : Math.max(0, parseInt(lenTrim, 10) || 0);
          return { expr: `pd_str_substr(${s0Expr}, ${posVal}LL, ${lenVal}LL)`, label: "str.substr", type: "string" };
        }
        if (cfg.op === "find") return { expr: `pd_str_find(${s0Expr}, ${a1Lit})`, label: "str.find", type: "int" };
        if (cfg.op === "contains") return { expr: `(${s0Expr}.find(${a1Lit}) != std::string::npos)`, label: "str.contains", type: "bool" };
        if (cfg.op === "replace") return { expr: `pd_str_replace(${s0Expr}, ${a1Lit}, ${a2Lit})`, label: "str.replace", type: "string" };
        if (cfg.op === "split") return { expr: `pd_str_split(${s0Expr}, ${a1Lit})`, label: "str.split", type: "vector<string>" };
        if (cfg.op === "at") {
          const idxVal = parseInt(cfg.arg1 || "0", 10) || 0;
          return { expr: `pd_str_at(${s0Expr}, ${idxVal}LL)`, label: "str.at", type: "string" };
        }
      }
      if (srcNode.type === "cpp-vector") {
        return this.buildCppVectorPortExpr(ctx, srcNode, portId, resolveIncomingExpr);
      }
      if (srcNode.type === "cpp-math") {
        return this.buildCppMathPortExpr(ctx, srcNode, resolveIncomingExpr);
      }
      if (srcNode.type === "cpp-ternary") {
        return this.buildCppTernaryPortExpr(ctx, srcNode, resolveIncomingExpr);
      }
      if (srcNode.type === "cpp-map") {
        return this.buildCppMapPortExpr(ctx, srcNode, portId, resolveIncomingExpr);
      }
      if (srcNode.type === "cpp-set") {
        return this.buildCppSetPortExpr(ctx, srcNode, portId, resolveIncomingExpr);
      }
      if (srcNode.type === "cpp-random") {
        const cfg = this.getCppRandomConfig(srcNode);
        const loExpr = `static_cast<${cfg.valType}>(${String(cfg.min || "0").trim() || "0"})`;
        const hiExpr = `static_cast<${cfg.valType}>(${String(cfg.max || "100").trim() || "100"})`;
        let expr;
        if (cfg.shapeMode === "vector") {
          expr = `pd_rand_vec<${cfg.valType}>(${cfg.size}, ${loExpr}, ${hiExpr})`;
        } else if (cfg.shapeMode === "matrix") {
          expr = `pd_rand_mat<${cfg.valType}>(${cfg.rows}, ${cfg.cols}, ${loExpr}, ${hiExpr})`;
        } else {
          expr = `pd_rand_val<${cfg.valType}>(${loExpr}, ${hiExpr})`;
        }
        return {
          expr,
          label: `rand(${cfg.min}..${cfg.max})`,
          type: cfg.cppType
        };
      }
      if (srcNode.type === "cpp-cast") {
        const cfg = this.getCppCastConfig(srcNode);
        const inc = resolveIncomingExpr(ctx, srcNode, "in_0", 0);
        if (!inc) {
          throw new Error(`Entrada do bloco Conversor (Cast) está desconectada.`);
        }
        const cppTarget = cfg.targetType === "string" ? "std::string" : cfg.targetType;
        return {
          expr: `pd_cast<${cppTarget}>(${inc.resolved.expr})`,
          label: `(${cfg.targetType})`,
          type: cfg.targetType
        };
      }
      throw new Error(`Tipo de bloco não suportado na conexão: ${srcNode.type}`);
    };

    const outputPlans = outputNodes.map(outNode => {
      if (outNode.type === "cpp-csv") {
        const cfg = this.getCppCsvConfig(outNode);
        const bindings = [];
        for (let i = 0; i < cfg.exportInputCount; i++) {
          const arr = this.findIncomingArrowToNodePort(outNode.id, `in_${i}`, i);
          if (arr && arr.startBind?.nodeId) {
            const resolved = resolveSourceExpr(arr.startBind.nodeId, arr.startBind.portId);
            bindings.push({ idx: i, ...resolved });
          }
        }
        if (!bindings.length) {
          throw new Error(`O bloco CSV "${cfg.fileName}" está com entradas habilitadas mas nenhuma entrada conectada.`);
        }
        return { node: outNode, bindings, isCsvExport: true, csvCfg: cfg };
      }
      if (outNode.type === "cpp-plot") {
        const cfg = this.getCppPlotConfig(outNode);
        if (cfg.useCustomX) {
          const bindings = [];
          const in0 = this.findIncomingArrowToNodePort(outNode.id, "in_0", 0);
          if (in0 && in0.startBind?.nodeId) {
            bindings.push({ idx: 0, ...resolveSourceExpr(in0.startBind.nodeId, in0.startBind.portId) });
          }
          const in1 = this.findIncomingArrowToNodePort(outNode.id, "in_1", 1);
          if (in1 && in1.startBind?.nodeId) {
            bindings.push({ idx: 1, ...resolveSourceExpr(in1.startBind.nodeId, in1.startBind.portId) });
          }
          return { node: outNode, bindings };
        }
      }
      const incomingArrows = this.board.arrows.filter(a => a.endBind?.nodeId === outNode.id && a.startBind?.nodeId);
      const bindings = incomingArrows.map((arr, idx) => {
        const resolved = resolveSourceExpr(arr.startBind.nodeId, arr.startBind.portId);
        return { idx, ...resolved };
      });
      return { node: outNode, bindings };
    });

    const classFiles = this.getBoardCppClassFiles();
    const includes = [
      ...classFiles.includeLines,
      "#include <iostream>",
      "#include <cstdio>",
      "#include <fstream>",
      "#include <sstream>",
      "#include <vector>",
      "#include <map>",
      "#include <unordered_map>",
      "#include <set>",
      "#include <unordered_set>",
      "#include <stack>",
      "#include <queue>",
      "#include <deque>",
      "#include <functional>",
      "#include <string>",
      "#include <algorithm>",
      "#include <numeric>",
      "#include <cmath>",
      "#include <tuple>",
      "#include <utility>",
      "#include <type_traits>",
      "#include <stdexcept>",
      "#include <limits>",
      "#include <chrono>",
      "#include <thread>",
      "#include <optional>",
      "#include <random>",
      "#include <cctype>",
      "using namespace std;",
      "",
      "template <typename T> struct pd_is_vec : std::false_type {};",
      "template <typename T, typename A> struct pd_is_vec<std::vector<T, A>> : std::true_type {};",
      "template <typename T> struct pd_is_mat : std::false_type {};",
      "template <typename T, typename A1, typename A2> struct pd_is_mat<std::vector<std::vector<T, A1>, A2>> : std::true_type {};",
      "template <typename T> inline constexpr bool pd_is_mat_v = pd_is_mat<std::decay_t<T>>::value;",
      "template <typename T> inline constexpr bool pd_is_vec_v = pd_is_vec<std::decay_t<T>>::value && !pd_is_mat_v<T>;",
      "",
      "template <typename T> inline decltype(auto) pd_at(const T& v, size_t i) {",
      "  if constexpr (pd_is_vec_v<T>) return v[i];",
      "  else return v;",
      "}",
      "",
      "template <typename A, typename B>",
      "inline auto pd_div_fast(const A& a, const B& b) {",
      "  if constexpr (pd_is_mat_v<A> || pd_is_mat_v<B> || pd_is_vec_v<A> || pd_is_vec_v<B>) {",
      "    return a / b;",
      "  } else {",
      "    using C = std::common_type_t<A, B>;",
      "    using R = std::conditional_t<std::is_floating_point_v<C>, C, double>;",
      "    return static_cast<R>(a) / static_cast<R>(b);",
      "  }",
      "}",
      "",
      "template <typename A, typename B>",
      "inline auto pd_div(const A& a, const B& b) {",
      "  if constexpr (!pd_is_mat_v<A> && !pd_is_mat_v<B> && !pd_is_vec_v<A> && !pd_is_vec_v<B>) {",
      "    if (b == 0) throw std::runtime_error(\"Divisao por zero.\");",
      "  }",
      "  return pd_div_fast(a, b);",
      "}",
      "",
      "template <typename T>",
      "inline void pd_check_nonzero(const T& v, size_t n) {",
      "  if constexpr (pd_is_mat_v<T>) {",
      "    for (const auto& row : v) for (const auto& x : row) if (x == 0) throw std::runtime_error(\"Divisao por zero.\");",
      "  } else if constexpr (pd_is_vec_v<T>) {",
      "    for (size_t i = 0; i < n; ++i) {",
      "      if (v[i] == 0) throw std::runtime_error(\"Divisao por zero.\");",
      "    }",
      "  } else {",
      "    if (v == 0) throw std::runtime_error(\"Divisao por zero.\");",
      "  }",
      "}",
      "",
      "template <typename CheckFn, typename Fn, typename... Args>",
      "auto pd_eval_op(CheckFn&& check_fn, Fn&& fn, const Args&... args) {",
      "  if constexpr ((pd_is_mat_v<Args> || ...) || !(pd_is_vec_v<Args> || ...)) {",
      "    check_fn(size_t{1}, args...);",
      "    return fn(args...);",
      "  } else {",
      "    size_t min_n = std::numeric_limits<size_t>::max();",
      "    size_t first_n = 0;",
      "    bool has_vec = false, mismatch = false;",
      "    auto check_sz = [&](const auto& v) {",
      "      if constexpr (pd_is_vec_v<decltype(v)>) {",
      "        size_t sz = v.size();",
      "        if (!has_vec) { first_n = sz; has_vec = true; }",
      "        else if (sz != first_n) mismatch = true;",
      "        if (sz < min_n) min_n = sz;",
      "      }",
      "    };",
      "    (check_sz(args), ...);",
      "    if (mismatch) {",
      "      std::cout << \"__PD_WARN__:Vetores com tamanhos diferentes (menor=\" << min_n << \"); calculado ate o menor.\\n\";",
      "    }",
      "    check_fn(min_n, args...);",
      "    using R = std::decay_t<decltype(fn(pd_at(args, size_t{0})...))>;",
      "    std::vector<R> res;",
      "    res.reserve(min_n);",
      "    for (size_t i = 0; i < min_n; ++i) res.emplace_back(fn(pd_at(args, i)...));",
      "    return res;",
      "  }",
      "}",
      "",
      "template <typename T> struct pd_is_opt : std::false_type {};",
      "template <typename T> struct pd_is_opt<std::optional<T>> : std::true_type {};",
      "",
      "inline std::mt19937& pd_rng() {",
      "  static thread_local std::mt19937 gen(std::random_device{}());",
      "  return gen;",
      "}",
      "template <typename T>",
      "inline T pd_rand_val(T lo, T hi) {",
      "  if (lo > hi) std::swap(lo, hi);",
      "  if constexpr (std::is_integral_v<T>) return std::uniform_int_distribution<T>(lo, hi)(pd_rng());",
      "  else return std::uniform_real_distribution<T>(lo, hi)(pd_rng());",
      "}",
      "template <typename T>",
      "inline std::vector<T> pd_rand_vec(size_t n, T lo, T hi) {",
      "  std::vector<T> res(n);",
      "  for (size_t i = 0; i < n; ++i) res[i] = pd_rand_val<T>(lo, hi);",
      "  return res;",
      "}",
      "template <typename T>",
      "inline std::vector<std::vector<T>> pd_rand_mat(size_t r, size_t c, T lo, T hi) {",
      "  std::vector<std::vector<T>> res(r, std::vector<T>(c));",
      "  for (size_t i = 0; i < r; ++i) for (size_t j = 0; j < c; ++j) res[i][j] = pd_rand_val<T>(lo, hi);",
      "  return res;",
      "}",
      "template <typename To, typename From>",
      "inline auto pd_cast(const From& val) {",
      "  using F = std::decay_t<From>;",
      "  if constexpr (pd_is_vec_v<F>) {",
      "    std::vector<To> res;",
      "    res.reserve(val.size());",
      "    for (const auto& item : val) res.push_back(pd_cast<To>(item));",
      "    return res;",
      "  } else if constexpr (pd_is_mat_v<F>) {",
      "    std::vector<std::vector<To>> res;",
      "    res.reserve(val.size());",
      "    for (const auto& row : val) res.push_back(pd_cast<To>(row));",
      "    return res;",
      "  } else if constexpr (std::is_same_v<To, F>) {",
      "    return val;",
      "  } else if constexpr (std::is_same_v<To, std::string>) {",
      "    if constexpr (std::is_same_v<F, bool>) return val ? std::string(\"true\") : std::string(\"false\");",
      "    else if constexpr (std::is_same_v<F, char>) return std::string(1, val);",
      "    else if constexpr (std::is_convertible_v<F, std::string>) return std::string(val);",
      "    else return std::to_string(val);",
      "  } else if constexpr (std::is_same_v<To, bool>) {",
      "    if constexpr (std::is_same_v<F, std::string> || std::is_convertible_v<F, std::string>) {",
      "      std::string s(val);",
      "      return !(s.empty() || s == \"0\" || s == \"false\");",
      "    } else {",
      "      return static_cast<bool>(val);",
      "    }",
      "  } else if constexpr (std::is_same_v<To, int>) {",
      "    if constexpr (std::is_same_v<F, std::string> || std::is_convertible_v<F, std::string>) return std::stoi(std::string(val));",
      "    else return static_cast<int>(val);",
      "  } else if constexpr (std::is_same_v<To, double>) {",
      "    if constexpr (std::is_same_v<F, std::string> || std::is_convertible_v<F, std::string>) return std::stod(std::string(val));",
      "    else return static_cast<double>(val);",
      "  } else {",
      "    return static_cast<To>(val);",
      "  }",
      "}",
      "inline void pd_sleep_us(long long us) {",
      "  if (us > 0) std::this_thread::sleep_for(std::chrono::microseconds(us));",
      "}",
      "template <typename Fn>",
      "inline auto pd_delay(long long us, Fn&& fn) {",
      "  if constexpr (std::is_void_v<decltype(fn())>) {",
      "    fn();",
      "    pd_sleep_us(us);",
      "  } else {",
      "    auto res = fn();",
      "    pd_sleep_us(us);",
      "    return res;",
      "  }",
      "}",
      "inline std::string pd_str_upper(std::string s) {",
      "  for (char& c : s) c = static_cast<char>(std::toupper(static_cast<unsigned char>(c)));",
      "  return s;",
      "}",
      "inline std::string pd_str_lower(std::string s) {",
      "  for (char& c : s) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));",
      "  return s;",
      "}",
      "inline std::string pd_str_trim(const std::string& s) {",
      "  size_t a = 0, b = s.size();",
      "  while (a < b && std::isspace(static_cast<unsigned char>(s[a]))) ++a;",
      "  while (b > a && std::isspace(static_cast<unsigned char>(s[b - 1]))) --b;",
      "  return s.substr(a, b - a);",
      "}",
      "inline std::string pd_str_reverse(std::string s) {",
      "  std::reverse(s.begin(), s.end());",
      "  return s;",
      "}",
      "inline std::string pd_str_substr(const std::string& s, long long pos, long long len = -1) {",
      "  size_t p = pos <= 0 ? 0 : std::min(static_cast<size_t>(pos), s.size());",
      "  return len < 0 ? s.substr(p) : s.substr(p, static_cast<size_t>(len));",
      "}",
      "inline int pd_str_find(const std::string& s, const std::string& sub) {",
      "  size_t p = s.find(sub);",
      "  return p == std::string::npos ? -1 : static_cast<int>(p);",
      "}",
      "inline std::string pd_str_replace(std::string s, const std::string& from, const std::string& to) {",
      "  if (from.empty()) return s;",
      "  size_t pos = 0;",
      "  while ((pos = s.find(from, pos)) != std::string::npos) { s.replace(pos, from.size(), to); pos += to.size(); }",
      "  return s;",
      "}",
      "inline std::vector<std::string> pd_str_split(const std::string& s, const std::string& sep) {",
      "  std::vector<std::string> out;",
      "  if (sep.empty()) { for (char c : s) out.emplace_back(1, c); return out; }",
      "  size_t pos = 0, prev = 0;",
      "  while ((pos = s.find(sep, prev)) != std::string::npos) { out.push_back(s.substr(prev, pos - prev)); prev = pos + sep.size(); }",
      "  out.push_back(s.substr(prev));",
      "  return out;",
      "}",
      "inline std::string pd_str_at(const std::string& s, long long idx) {",
      "  return (idx >= 0 && static_cast<size_t>(idx) < s.size()) ? std::string(1, s[static_cast<size_t>(idx)]) : std::string();",
      "}",
      "",
      "template <typename T>",
      "std::ostream& operator<<(std::ostream& os, const std::vector<T>& v) {",
      "  os << \"[\";",
      "  for (size_t i = 0; i < v.size(); ++i) {",
      "    if (i) os << \", \";",
      "    os << v[i];",
      "  }",
      "  return os << \"]\";",
      "}",
      "template <typename K, typename V>",
      "inline void pd_stream_map_val(std::ostream& os, const K& k, const V& v) {",
      "  os << k << \": \" << v;",
      "}",
      "template <typename K, typename V, typename C, typename A>",
      "std::ostream& operator<<(std::ostream& os, const std::map<K, V, C, A>& mp) {",
      "  os << \"{\";",
      "  bool first = true;",
      "  for (const auto& [k, v] : mp) { if (!first) os << \", \"; first = false; pd_stream_map_val(os, k, v); }",
      "  return os << \"}\";",
      "}",
      "template <typename K, typename V, typename H, typename Eq, typename A>",
      "std::ostream& operator<<(std::ostream& os, const std::unordered_map<K, V, H, Eq, A>& mp) {",
      "  os << \"{\";",
      "  bool first = true;",
      "  for (const auto& [k, v] : mp) { if (!first) os << \", \"; first = false; pd_stream_map_val(os, k, v); }",
      "  return os << \"}\";",
      "}",
      "template <typename Set, typename Src>",
      "inline Set pd_make_set(const Src& s) {",
      "  Set r;",
      "  for (const auto& x : s) r.insert(static_cast<typename Set::value_type>(x));",
      "  return r;",
      "}",
      "template <typename T, typename C, typename A>",
      "std::ostream& operator<<(std::ostream& os, const std::set<T, C, A>& st) {",
      "  os << \"{\";",
      "  bool first = true;",
      "  for (const auto& x : st) { if (!first) os << \", \"; first = false; os << x; }",
      "  return os << \"}\";",
      "}",
      "template <typename T, typename H, typename Eq, typename A>",
      "std::ostream& operator<<(std::ostream& os, const std::unordered_set<T, H, Eq, A>& st) {",
      "  std::vector<T> v(st.begin(), st.end());",
      "  std::sort(v.begin(), v.end());",
      "  os << \"{\";",
      "  for (size_t i = 0; i < v.size(); ++i) { if (i) os << \", \"; os << v[i]; }",
      "  return os << \"}\";",
      "}",
      "template <typename T, typename A>",
      "std::ostream& operator<<(std::ostream& os, const std::deque<T, A>& dq) {",
      "  os << \"[\";",
      "  for (size_t i = 0; i < dq.size(); ++i) { if (i) os << \", \"; os << dq[i]; }",
      "  return os << \"]\";",
      "}",
      "template <typename T, typename C>",
      "std::ostream& operator<<(std::ostream& os, std::stack<T, C> st) {",
      "  std::vector<T> v;",
      "  while (!st.empty()) { v.push_back(st.top()); st.pop(); }",
      "  std::reverse(v.begin(), v.end());",
      "  return os << v;",
      "}",
      "template <typename T, typename C>",
      "std::ostream& operator<<(std::ostream& os, std::queue<T, C> q) {",
      "  std::vector<T> v;",
      "  while (!q.empty()) { v.push_back(q.front()); q.pop(); }",
      "  return os << v;",
      "}",
      "template <typename T, typename C, typename Cmp>",
      "std::ostream& operator<<(std::ostream& os, std::priority_queue<T, C, Cmp> pq) {",
      "  std::vector<T> v;",
      "  while (!pq.empty()) { v.push_back(pq.top()); pq.pop(); }",
      "  return os << v;",
      "}",
      "template <typename Adapter, typename Src>",
      "inline Adapter pd_make_adapter(const Src& s) {",
      "  Adapter a;",
      "  for (const auto& x : s) a.push(static_cast<typename Adapter::value_type>(x));",
      "  return a;",
      "}",
      "template <typename T, typename Src>",
      "inline std::deque<T> pd_make_deque(const Src& s) {",
      "  std::deque<T> dq;",
      "  for (const auto& x : s) dq.push_back(static_cast<T>(x));",
      "  return dq;",
      "}",
      "",
      "template <typename Fn>",
      "inline void pd_emit_if_cb(const char* prefix, Fn&& fn) {",
      "  bool emitted = false;",
      "  auto cb = [&](const auto& val) {",
      "    if (!emitted) { emitted = true; std::cout << prefix << val << \"\\n\"; }",
      "  };",
      "  fn(cb);",
      "}",
      "",
      "template <typename Fn>",
      "inline void pd_emit_stream_cb(const char* prefix, Fn&& fn) {",
      "  auto cb = [&](const auto& val) {",
      "    std::cout << prefix << val << \"\\n\";",
      "  };",
      "  fn(cb);",
      "}",
      "",
      "template <typename Fn>",
      "inline void pd_emit_stream_cb_multi(std::initializer_list<const char*> prefixes, Fn&& fn) {",
      "  auto cb = [&](const auto& val) {",
      "    for (const char* p : prefixes) std::cout << p << val << \"\\n\";",
      "  };",
      "  fn(cb);",
      "}",
      "",
      "template <typename Fn>",
      "inline void pd_emit_out(const char* prefix, Fn&& fn) {",
      "  if constexpr (std::is_void_v<decltype(fn())>) {",
      "    fn();",
      "  } else if constexpr (pd_is_opt<std::decay_t<decltype(fn())>>::value) {",
      "    auto res = fn();",
      "    if (res.has_value()) std::cout << prefix << *res << \"\\n\";",
      "  } else {",
      "    std::cout << prefix << fn() << \"\\n\";",
      "  }",
      "}",
      "",
      "inline std::vector<std::string> pd_split_csv_line(const std::string& line, char sep) {",
      "  std::vector<std::string> out; std::string cur; bool q = false;",
      "  for (size_t i = 0; i < line.size(); ++i) {",
      "    char c = line[i];",
      "    if (c == '\"') { if (q && i + 1 < line.size() && line[i + 1] == '\"') { cur += '\"'; ++i; } else q = !q; }",
      "    else if (c == sep && !q) { while (!cur.empty() && (cur.back() == ' ' || cur.back() == '\\r' || cur.back() == '\\t')) cur.pop_back(); size_t p = 0; while (p < cur.size() && (cur[p] == ' ' || cur[p] == '\\t')) ++p; out.push_back(cur.substr(p)); cur.clear(); }",
      "    else cur += c;",
      "  }",
      "  while (!cur.empty() && (cur.back() == ' ' || cur.back() == '\\r' || cur.back() == '\\t')) cur.pop_back();",
      "  size_t p = 0; while (p < cur.size() && (cur[p] == ' ' || cur[p] == '\\t')) ++p; out.push_back(cur.substr(p));",
      "  return out;",
      "}",
      "inline bool pd_try_double(std::string s, double& out) {",
      "  if (s.empty()) return false;",
      "  for (char& c : s) if (c == ',') c = '.';",
      "  char* endp = nullptr; out = std::strtod(s.c_str(), &endp);",
      "  return endp != s.c_str() && *endp == '\\0' && std::isfinite(out);",
      "}",
      "inline std::vector<double> pd_read_csv_col_num(const std::string& fname, char sep, bool has_hdr, int col, bool skip_invalid) {",
      "  std::ifstream ifs(fname); std::vector<double> res; std::string ln; bool first = true;",
      "  while (std::getline(ifs, ln)) {",
      "    if (ln.find_first_not_of(\" \\t\\r\\n\") == std::string::npos) continue;",
      "    if (first && has_hdr) { first = false; continue; }",
      "    first = false; auto row = pd_split_csv_line(ln, sep);",
      "    std::string cell = (col >= 0 && static_cast<size_t>(col) < row.size()) ? row[col] : \"\";",
      "    double v = 0.0; bool ok = pd_try_double(cell, v);",
      "    if (!ok && skip_invalid) continue;",
      "    res.push_back(ok ? v : 0.0);",
      "  }",
      "  return res;",
      "}",
      "inline std::vector<std::string> pd_read_csv_col_str(const std::string& fname, char sep, bool has_hdr, int col) {",
      "  std::ifstream ifs(fname); std::vector<std::string> res; std::string ln; bool first = true;",
      "  while (std::getline(ifs, ln)) {",
      "    if (ln.find_first_not_of(\" \\t\\r\\n\") == std::string::npos) continue;",
      "    if (first && has_hdr) { first = false; continue; }",
      "    first = false; auto row = pd_split_csv_line(ln, sep);",
      "    res.push_back((col >= 0 && static_cast<size_t>(col) < row.size()) ? row[col] : \"\");",
      "  }",
      "  return res;",
      "}",
      "inline std::vector<std::vector<double>> pd_read_csv_mat(const std::string& fname, char sep, bool has_hdr, bool skip_invalid) {",
      "  std::ifstream ifs(fname); std::vector<std::vector<double>> res; std::string ln; bool first = true;",
      "  while (std::getline(ifs, ln)) {",
      "    if (ln.find_first_not_of(\" \\t\\r\\n\") == std::string::npos) continue;",
      "    if (first && has_hdr) { first = false; continue; }",
      "    first = false; auto row = pd_split_csv_line(ln, sep); std::vector<double> nums; bool bad = false;",
      "    for (const auto& cell : row) { double v = 0.0; if (pd_try_double(cell, v)) nums.push_back(v); else { bad = true; nums.push_back(0.0); } }",
      "    if (bad && skip_invalid) continue;",
      "    res.push_back(std::move(nums));",
      "  }",
      "  return res;",
      "}",
      "template <typename T>",
      "inline void pd_append_csv_cols(std::vector<std::vector<std::string>>& cols, const std::string& base_name, std::vector<std::string>& hdrs, const T& val) {",
      "  if constexpr (pd_is_mat_v<T>) {",
      "    size_t maxc = 0; for (const auto& r : val) maxc = std::max(maxc, r.size());",
      "    for (size_t c = 0; c < maxc; ++c) {",
      "      hdrs.push_back(base_name + \"_\" + std::to_string(c + 1));",
      "      std::vector<std::string> col; col.reserve(val.size());",
      "      for (const auto& r : val) { std::ostringstream os; if (c < r.size()) os << r[c]; col.push_back(os.str()); }",
      "      cols.push_back(std::move(col));",
      "    }",
      "  } else if constexpr (pd_is_vec_v<T>) {",
      "    hdrs.push_back(base_name);",
      "    std::vector<std::string> col; col.reserve(val.size());",
      "    for (const auto& x : val) { std::ostringstream os; os << x; col.push_back(os.str()); }",
      "    cols.push_back(std::move(col));",
      "  } else {",
      "    hdrs.push_back(base_name);",
      "    std::ostringstream os; os << val;",
      "    cols.push_back(std::vector<std::string>{ os.str() });",
      "  }",
      "}",
      "inline std::string pd_csv_escape_cell(const std::string& s, char sep) {",
      "  if (s.find(sep) == std::string::npos && s.find('\"') == std::string::npos && s.find('\\n') == std::string::npos) return s;",
      "  std::string out = \"\\\"\"; for (char c : s) { if (c == '\"') out += \"\\\"\\\"\"; else out += c; } return out + \"\\\"\";",
      "}",
      "inline std::string pd_format_csv_text(const std::vector<std::vector<std::string>>& cols, const std::vector<std::string>& hdrs, char sep, bool emit_hdr) {",
      "  std::ostringstream out;",
      "  if (emit_hdr && !hdrs.empty()) {",
      "    for (size_t c = 0; c < hdrs.size(); ++c) { if (c) out << sep; out << pd_csv_escape_cell(hdrs[c], sep); }",
      "    out << \"\\n\";",
      "  }",
      "  size_t maxr = 0; for (const auto& col : cols) maxr = std::max(maxr, col.size());",
      "  for (size_t r = 0; r < maxr; ++r) {",
      "    for (size_t c = 0; c < cols.size(); ++c) { if (c) out << sep; if (r < cols[c].size()) out << pd_csv_escape_cell(cols[c][r], sep); }",
      "    out << \"\\n\";",
      "  }",
      "  return out.str();",
      "}",
      "inline std::string pd_escape_nl(const std::string& s) {",
      "  std::string r; r.reserve(s.size());",
      "  for (char c : s) { if (c == '\\\\') r += \"\\\\\\\\\"; else if (c == '\\n') r += \"\\\\n\"; else if (c != '\\r') r += c; }",
      "  return r;",
      "}",
      "",
      "template <typename A, typename B, typename R = std::common_type_t<A, B>>",
      "std::vector<R> operator+(const std::vector<A>& a, const std::vector<B>& b) {",
      "  if (a.size() != b.size()) std::cout << \"__PD_WARN__:Vetores com tamanhos diferentes (\" << a.size() << \" vs \" << b.size() << \"); calculado ate o menor.\\n\";",
      "  size_t n = std::min(a.size(), b.size());",
      "  std::vector<R> r(n);",
      "  for (size_t i = 0; i < n; ++i) r[i] = a[i] + b[i];",
      "  return r;",
      "}",
      "template <typename A, typename B, typename R = std::common_type_t<A, B>>",
      "std::vector<R> operator-(const std::vector<A>& a, const std::vector<B>& b) {",
      "  if (a.size() != b.size()) std::cout << \"__PD_WARN__:Vetores com tamanhos diferentes (\" << a.size() << \" vs \" << b.size() << \"); calculado ate o menor.\\n\";",
      "  size_t n = std::min(a.size(), b.size());",
      "  std::vector<R> r(n);",
      "  for (size_t i = 0; i < n; ++i) r[i] = a[i] - b[i];",
      "  return r;",
      "}",
      "template <typename A, typename B, typename R = std::common_type_t<A, B>>",
      "std::vector<R> operator*(const std::vector<A>& a, const std::vector<B>& b) {",
      "  if (a.size() != b.size()) std::cout << \"__PD_WARN__:Vetores com tamanhos diferentes (\" << a.size() << \" vs \" << b.size() << \"); calculado ate o menor.\\n\";",
      "  size_t n = std::min(a.size(), b.size());",
      "  std::vector<R> r(n);",
      "  for (size_t i = 0; i < n; ++i) r[i] = a[i] * b[i];",
      "  return r;",
      "}",
      "template <typename A, typename B, typename C = std::common_type_t<A, B>, typename R = std::conditional_t<std::is_floating_point_v<C>, C, double>>",
      "std::vector<R> operator/(const std::vector<A>& a, const std::vector<B>& b) {",
      "  if (a.size() != b.size()) std::cout << \"__PD_WARN__:Vetores com tamanhos diferentes (\" << a.size() << \" vs \" << b.size() << \"); calculado ate o menor.\\n\";",
      "  size_t n = std::min(a.size(), b.size());",
      "  std::vector<R> r(n);",
      "  for (size_t i = 0; i < n; ++i) r[i] = pd_div(a[i], b[i]);",
      "  return r;",
      "}",
      "template <typename A, typename S, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<A, S>>",
      "std::vector<R> operator+(const std::vector<A>& a, S s) { std::vector<R> r(a.size()); for (size_t i = 0; i < a.size(); ++i) r[i] = a[i] + s; return r; }",
      "template <typename S, typename B, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<S, B>>",
      "std::vector<R> operator+(S s, const std::vector<B>& b) { std::vector<R> r(b.size()); for (size_t i = 0; i < b.size(); ++i) r[i] = s + b[i]; return r; }",
      "template <typename A, typename S, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<A, S>>",
      "std::vector<R> operator-(const std::vector<A>& a, S s) { std::vector<R> r(a.size()); for (size_t i = 0; i < a.size(); ++i) r[i] = a[i] - s; return r; }",
      "template <typename S, typename B, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<S, B>>",
      "std::vector<R> operator-(S s, const std::vector<B>& b) { std::vector<R> r(b.size()); for (size_t i = 0; i < b.size(); ++i) r[i] = s - b[i]; return r; }",
      "template <typename A, typename S, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<A, S>>",
      "std::vector<R> operator*(const std::vector<A>& a, S s) { std::vector<R> r(a.size()); for (size_t i = 0; i < a.size(); ++i) r[i] = a[i] * s; return r; }",
      "template <typename S, typename B, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<S, B>>",
      "std::vector<R> operator*(S s, const std::vector<B>& b) { std::vector<R> r(b.size()); for (size_t i = 0; i < b.size(); ++i) r[i] = s * b[i]; return r; }",
      "template <typename A, typename S, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename C = std::common_type_t<A, S>, typename R = std::conditional_t<std::is_floating_point_v<C>, C, double>>",
      "std::vector<R> operator/(const std::vector<A>& a, S s) { std::vector<R> r(a.size()); for (size_t i = 0; i < a.size(); ++i) r[i] = pd_div(a[i], s); return r; }",
      "template <typename S, typename B, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename C = std::common_type_t<S, B>, typename R = std::conditional_t<std::is_floating_point_v<C>, C, double>>",
      "std::vector<R> operator/(S s, const std::vector<B>& b) { std::vector<R> r(b.size()); for (size_t i = 0; i < b.size(); ++i) r[i] = pd_div(s, b[i]); return r; }",
      "",
      "template <typename A, typename B, typename R = std::common_type_t<A, B>>",
      "std::vector<std::vector<R>> operator+(const std::vector<std::vector<A>>& a, const std::vector<std::vector<B>>& b) {",
      "  size_t rA = a.size(), cA = rA ? a[0].size() : 0, rB = b.size(), cB = rB ? b[0].size() : 0;",
      "  if (rA != rB || cA != cB) std::cout << \"__PD_WARN__:Matrizes com dimensoes diferentes (\" << rA << \"x\" << cA << \" vs \" << rB << \"x\" << cB << \"); calculado ate a menor.\\n\";",
      "  size_t rows = std::min(rA, rB), cols = std::min(cA, cB);",
      "  std::vector<std::vector<R>> res(rows, std::vector<R>(cols));",
      "  for (size_t i = 0; i < rows; ++i) for (size_t j = 0; j < cols; ++j) res[i][j] = a[i][j] + b[i][j];",
      "  return res;",
      "}",
      "template <typename A, typename B, typename R = std::common_type_t<A, B>>",
      "std::vector<std::vector<R>> operator-(const std::vector<std::vector<A>>& a, const std::vector<std::vector<B>>& b) {",
      "  size_t rA = a.size(), cA = rA ? a[0].size() : 0, rB = b.size(), cB = rB ? b[0].size() : 0;",
      "  if (rA != rB || cA != cB) std::cout << \"__PD_WARN__:Matrizes com dimensoes diferentes (\" << rA << \"x\" << cA << \" vs \" << rB << \"x\" << cB << \"); calculado ate a menor.\\n\";",
      "  size_t rows = std::min(rA, rB), cols = std::min(cA, cB);",
      "  std::vector<std::vector<R>> res(rows, std::vector<R>(cols));",
      "  for (size_t i = 0; i < rows; ++i) for (size_t j = 0; j < cols; ++j) res[i][j] = a[i][j] - b[i][j];",
      "  return res;",
      "}",
      "template <typename A, typename B, typename R = std::common_type_t<A, B>>",
      "std::vector<std::vector<R>> operator*(const std::vector<std::vector<A>>& a, const std::vector<std::vector<B>>& b) {",
      "  size_t rA = a.size(), cA = rA ? a[0].size() : 0, rB = b.size(), cB = rB ? b[0].size() : 0;",
      "  if (cA != rB) throw std::runtime_error(\"Dimensoes incompativeis para multiplicacao de matrizes.\");",
      "  std::vector<std::vector<R>> res(rA, std::vector<R>(cB, R{0}));",
      "  for (size_t i = 0; i < rA; ++i) for (size_t k = 0; k < cA; ++k) for (size_t j = 0; j < cB; ++j) res[i][j] += a[i][k] * b[k][j];",
      "  return res;",
      "}",
      "template <typename A, typename B, typename C = std::common_type_t<A, B>, typename R = std::conditional_t<std::is_floating_point_v<C>, C, double>>",
      "std::vector<std::vector<R>> operator/(const std::vector<std::vector<A>>& a, const std::vector<std::vector<B>>& b) {",
      "  size_t rA = a.size(), cA = rA ? a[0].size() : 0, rB = b.size(), cB = rB ? b[0].size() : 0;",
      "  if (rA != rB || cA != cB) std::cout << \"__PD_WARN__:Matrizes com dimensoes diferentes (\" << rA << \"x\" << cA << \" vs \" << rB << \"x\" << cB << \"); calculado ate a menor.\\n\";",
      "  size_t rows = std::min(rA, rB), cols = std::min(cA, cB);",
      "  std::vector<std::vector<R>> res(rows, std::vector<R>(cols));",
      "  for (size_t i = 0; i < rows; ++i) for (size_t j = 0; j < cols; ++j) res[i][j] = pd_div(a[i][j], b[i][j]);",
      "  return res;",
      "}",
      "template <typename A, typename S, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<A, S>>",
      "std::vector<std::vector<R>> operator+(const std::vector<std::vector<A>>& a, S s) { size_t rows=a.size(), cols=rows?a[0].size():0; std::vector<std::vector<R>> r(rows, std::vector<R>(cols)); for (size_t i=0;i<rows;++i) for(size_t j=0;j<cols;++j) r[i][j]=a[i][j]+s; return r; }",
      "template <typename S, typename B, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<S, B>>",
      "std::vector<std::vector<R>> operator+(S s, const std::vector<std::vector<B>>& b) { return b + s; }",
      "template <typename A, typename S, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<A, S>>",
      "std::vector<std::vector<R>> operator-(const std::vector<std::vector<A>>& a, S s) { size_t rows=a.size(), cols=rows?a[0].size():0; std::vector<std::vector<R>> r(rows, std::vector<R>(cols)); for (size_t i=0;i<rows;++i) for(size_t j=0;j<cols;++j) r[i][j]=a[i][j]-s; return r; }",
      "template <typename S, typename B, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<S, B>>",
      "std::vector<std::vector<R>> operator-(S s, const std::vector<std::vector<B>>& b) { size_t rows=b.size(), cols=rows?b[0].size():0; std::vector<std::vector<R>> r(rows, std::vector<R>(cols)); for (size_t i=0;i<rows;++i) for(size_t j=0;j<cols;++j) r[i][j]=s-b[i][j]; return r; }",
      "template <typename A, typename S, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<A, S>>",
      "std::vector<std::vector<R>> operator*(const std::vector<std::vector<A>>& a, S s) { size_t rows=a.size(), cols=rows?a[0].size():0; std::vector<std::vector<R>> r(rows, std::vector<R>(cols)); for (size_t i=0;i<rows;++i) for(size_t j=0;j<cols;++j) r[i][j]=a[i][j]*s; return r; }",
      "template <typename S, typename B, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<S, B>>",
      "std::vector<std::vector<R>> operator*(S s, const std::vector<std::vector<B>>& b) { return b * s; }",
      "template <typename A, typename S, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename C = std::common_type_t<A, S>, typename R = std::conditional_t<std::is_floating_point_v<C>, C, double>>",
      "std::vector<std::vector<R>> operator/(const std::vector<std::vector<A>>& a, S s) { size_t rows=a.size(), cols=rows?a[0].size():0; std::vector<std::vector<R>> r(rows, std::vector<R>(cols)); for (size_t i=0;i<rows;++i) for(size_t j=0;j<cols;++j) r[i][j]=pd_div(a[i][j], s); return r; }",
      "template <typename S, typename B, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename C = std::common_type_t<S, B>, typename R = std::conditional_t<std::is_floating_point_v<C>, C, double>>",
      "std::vector<std::vector<R>> operator/(S s, const std::vector<std::vector<B>>& b) { size_t rows=b.size(), cols=rows?b[0].size():0; std::vector<std::vector<R>> r(rows, std::vector<R>(cols)); for (size_t i=0;i<rows;++i) for(size_t j=0;j<cols;++j) r[i][j]=pd_div(s, b[i][j]); return r; }"
    ].join("\n");

    const funcDefs = funcOrder.filter(f => f.node).map(f => (f.node.text || "").trim()).join("\n\n");

    const matrixBlocks = Array.from(matrixNodes.values()).map(m => {
      const lit = `{ ${m.mat.values.map(row => `{ ${row.map(v => (String(v).trim() || "0")).join(", ")} }`).join(", ")} }`;
      return `  std::vector<std::vector<${m.mat.elemType}>> ${m.varName} = ${lit};`;
    }).join("\n");

    const csvBlocks = Array.from(csvNodes.values()).map(c => {
      const sepChar = c.parsed.sep === "\t" ? "\\t" : c.parsed.sep;
      const sepLit = `'${sepChar}'`;
      const fnameLit = this.toCppStringLiteral(c.file);
      const hasHdr = c.cfg.hasHeader ? "true" : "false";
      const skipInv = c.cfg.invalidPolicy === "skip" ? "true" : "false";
      const lines = [
        `  auto ${c.varName}_mat = pd_read_csv_mat(${fnameLit}, ${sepLit}, ${hasHdr}, ${skipInv});`
      ];
      if (c.usedCols) {
        c.usedCols.forEach((col, ci) => {
          if (col.type === "vector<string>") {
            lines.push(`  auto ${c.varName}_c${ci} = pd_read_csv_col_str(${fnameLit}, ${sepLit}, ${hasHdr}, ${ci});`);
          } else {
            lines.push(`  auto ${c.varName}_c${ci} = pd_read_csv_col_num(${fnameLit}, ${sepLit}, ${hasHdr}, ${ci}, ${skipInv});`);
          }
        });
      }
      return lines.join("\n");
    }).join("\n");

    const inputBlocks = [
      Array.from(inputNodes.values()).map(inp => {
        const bodyLines = (inp.node.text || "").trim().split("\n").map(l => `    ${l}`).join("\n");
        const tupleArgs = inp.vars.map(v => v.name).join(", ");
        return `  auto ${inp.varName} = [&]() {\n${bodyLines}\n    return std::make_tuple(${tupleArgs});\n  }();`;
      }).join("\n\n"),
      matrixBlocks,
      csvBlocks
    ].filter(Boolean).join("\n\n");

    const funcCalls = funcOrder.filter(f => !f.inLoop).map(f => {
      if (!f.node) return `  auto ${f.varName} = ${f.expr};`;
      const args = f.argExprs.map(a => a.expr).join(", ");
      return `  auto ${f.varName} = ${f.sig.name}(${args});`;
    }).join("\n");

    const streamGroups = new Map();
    const printLines = [];
    for (const plan of outputPlans) {
      if (plan.isCsvExport) {
        const sepChar = plan.csvCfg.delimiter === "auto" ? "," : (plan.csvCfg.delimiter === "\t" ? "\\t" : plan.csvCfg.delimiter);
        const sepLit = `'${sepChar}'`;
        const emitHdr = plan.csvCfg.hasHeader ? "true" : "false";
        const appends = plan.bindings.map(b => {
          const lbl = this.toCppStringLiteral(b.label || `vec${b.idx + 1}`);
          return `    pd_append_csv_cols(__pd_cols, ${lbl}, __pd_hdrs, ${b.expr});`;
        }).join("\n");
        printLines.push(
          `  {\n    std::vector<std::vector<std::string>> __pd_cols; std::vector<std::string> __pd_hdrs;\n${appends}\n    std::cout << "__PD_OUT__:${plan.node.id}:csv=" << pd_escape_nl(pd_format_csv_text(__pd_cols, __pd_hdrs, ${sepLit}, ${emitHdr})) << "\\n";\n  }`
        );
        continue;
      }
      for (const b of plan.bindings) {
        const prefix = `__PD_OUT__:${plan.node.id}:${b.idx}=`;
        if (b.isStreamCb) {
          if (!streamGroups.has(b.expr)) {
            const grp = { expr: b.expr, prefixes: [] };
            streamGroups.set(b.expr, grp);
            printLines.push({ streamGroup: grp });
          }
          streamGroups.get(b.expr).prefixes.push(prefix);
        } else if (b.isCallbackIf) {
          printLines.push(`  pd_emit_if_cb("${prefix}", ${b.expr});`);
        } else if (b.maybeVoid) {
          printLines.push(`  pd_emit_out("${prefix}", [&]() { return (${b.expr}); });`);
        } else {
          printLines.push(`  std::cout << "${prefix}" << (${b.expr}) << "\\n";`);
        }
      }
    }
    const printLinesStr = printLines.map(entry => {
      if (typeof entry === "string") return entry;
      const { expr, prefixes } = entry.streamGroup;
      if (prefixes.length === 1) return `  pd_emit_stream_cb("${prefixes[0]}", ${expr});`;
      return `  pd_emit_stream_cb_multi({ ${prefixes.map(p => `"${p}"`).join(", ")} }, ${expr});`;
    }).join("\n");

    const exportPrintLines = outputPlans.flatMap(plan => {
      if (plan.isCsvExport) {
        const sepChar = plan.csvCfg.delimiter === "auto" ? "," : (plan.csvCfg.delimiter === "\t" ? "\\t" : plan.csvCfg.delimiter);
        const sepLit = `'${sepChar}'`;
        const emitHdr = plan.csvCfg.hasHeader ? "true" : "false";
        const fnameLit = this.toCppStringLiteral(plan.csvCfg.fileName);
        const appends = plan.bindings.map(b => {
          const lbl = this.toCppStringLiteral(b.label || `vec${b.idx + 1}`);
          return `    pd_append_csv_cols(__pd_cols, ${lbl}, __pd_hdrs, ${b.expr});`;
        }).join("\n");
        return [
          `  {\n    std::vector<std::vector<std::string>> __pd_cols; std::vector<std::string> __pd_hdrs;\n${appends}\n    std::string __pd_csv_txt = pd_format_csv_text(__pd_cols, __pd_hdrs, ${sepLit}, ${emitHdr});\n    std::ofstream __pd_ofs(${fnameLit}); __pd_ofs << __pd_csv_txt;\n    std::cout << __pd_csv_txt;\n  }`
        ];
      }
      return plan.bindings.map(b => {
        const safeLabel = String(b.label || "saida").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        return b.isStreamCb
          ? `  pd_emit_stream_cb("${safeLabel}: ", ${b.expr});`
          : (b.isCallbackIf
            ? `  pd_emit_if_cb("${safeLabel}: ", ${b.expr});`
            : (b.maybeVoid
              ? `  pd_emit_out("${safeLabel}: ", [&]() { return (${b.expr}); });`
              : `  std::cout << "${safeLabel}: " << (${b.expr}) << "\\n";`));
      });
    }).join("\n");

    const code = [
      includes,
      funcDefs,
      "int main() {",
      "  std::setvbuf(stdout, nullptr, _IONBF, 0);",
      "  std::cout.setf(std::ios::unitbuf);",
      "  std::cout << std::boolalpha;",
      "  try {",
      "  auto __pd_t0 = std::chrono::steady_clock::now();",
      inputBlocks,
      funcCalls,
      printLinesStr,
      "  auto __pd_t1 = std::chrono::steady_clock::now();",
      "  std::fflush(stdout);",
      "  double __pd_calc_ms = std::chrono::duration<double, std::milli>(__pd_t1 - __pd_t0).count();",
      "  std::cout << \"\\n__PD_TIME__:\" << __pd_calc_ms << \"\\n\";",
      "  } catch (const std::exception& e) {",
      "    std::cerr << e.what() << \"\\n\";",
      "    return 1;",
      "  }",
      "  return 0;",
      "}"
    ].filter(Boolean).join("\n\n") + "\n";

    const globalCode = this.getBoardCppGlobalCode();
    const exportIncludes = globalCode
      ? includes.replace('#include "PaperDashGlobals.hpp"\n', "").replace("using namespace std;\n", `using namespace std;\n\n${globalCode}\n`)
      : includes;

    const exportCode = [
      exportIncludes,
      funcDefs,
      "int main() {",
      "  std::cout << std::boolalpha;",
      "  try {",
      inputBlocks,
      funcCalls,
      exportPrintLines,
      "  } catch (const std::exception& e) {",
      "    std::cerr << e.what() << \"\\n\";",
      "    return 1;",
      "  }",
      "  return 0;",
      "}"
    ].filter(Boolean).join("\n\n") + "\n";

    return { code, exportCode, outputPlans };
  }
});
