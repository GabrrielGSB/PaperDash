/* Encaixe na grade e linhas de alinhamento ao mover. */
Object.assign(BoardEditor, {
  setSnapStep(px) {
    const clamped = Math.max(1, Math.min(200, Math.round(Number(px) || 24)));
    this.SNAP_STEP = clamped;
    this.savePrefs();
    if (this.settingsOpen) this.renderSettingsPopover();
    return clamped;
  },

  snap(val) {
    return this.snapEnabled
      ? Math.round(val / this.SNAP_STEP) * this.SNAP_STEP
      : Math.round(val);
  },

  getElementBox(kind, item) {
    if (kind === "node") {
      if (item.angle) {
        const corners = this.getNodeCorners(item), xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
        return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
      }
      return { minX: item.x, minY: item.y, maxX: item.x + item.w, maxY: item.y + item.h };
    }
    if (kind === "arrow") {
      let box;
      if (item.style === "elbow") {
        const pts = this.getElbowPoints(item);
        const xs = pts.map(p => p[0]);
        const ys = pts.map(p => p[1]);
        box = { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
      } else if (item.style === "curved") {
        const pts = this.getCurveGeometry(item).samples;
        const xs = pts.map(p => p[0]);
        const ys = pts.map(p => p[1]);
        box = { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
      } else {
        box = {
          minX: Math.min(item.x1, item.x2),
          minY: Math.min(item.y1, item.y2),
          maxX: Math.max(item.x1, item.x2),
          maxY: Math.max(item.y1, item.y2)
        };
      }
      const tailG = this.getArrowTailLabelGeometry(item);
      if (tailG) {
        box.minX = Math.min(box.minX, tailG.minX);
        box.minY = Math.min(box.minY, tailG.minY);
        box.maxX = Math.max(box.maxX, tailG.maxX);
        box.maxY = Math.max(box.maxY, tailG.maxY);
      }
      return box;
    }
    if (kind === "stroke" && item.points?.length && !this.isSmudge(item)) {
      const xs = item.points.map(p => p[0]);
      const ys = item.points.map(p => p[1]);
      return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
    }
    if (kind === "cad") {
      return this.getCadShapeBox?.(item) || null;
    }
    return null;
  },

  toggleSnapMode() {
    this.snapEnabled = !this.snapEnabled;
    this.savePrefs();
    this.updateToolbarUI();
    showToast(this.snapEnabled ? `Modo snap (${this.SNAP_STEP}px) ativado.` : "Modo snap desativado.", "info");
  },

  toggleRotateAlign() {
    this.rotateAlignEnabled = !this.rotateAlignEnabled;
    this.savePrefs();
    this.renderSettingsPopover();
  },

  toggleAlignGuides() {
    this.alignGuidesEnabled = !this.alignGuidesEnabled;
    this.savePrefs();
    if (!this.alignGuidesEnabled) this.setAlignGuidesHtml("");
    this.updateToolbarUI();
    showToast(this.alignGuidesEnabled ? "Linhas de alinhamento ativadas." : "Linhas de alinhamento desativadas.", "info");
  },

  setAlignGuidesHtml(html) {
    this.alignGuidesHtml = html || "";
    const overlay = document.getElementById("board-guides-overlay");
    if (overlay) overlay.innerHTML = this.alignGuidesHtml;
  },

  collectBoardAlignBoxes(excludeKeys = null) {
    const boxes = [];
    const pushBox = (k, item) => {
      if (excludeKeys && excludeKeys.has(`${k}:${item.id}`)) return;
      const b = this.getElementBox(k, item);
      if (!b) return;
      boxes.push({
        isNode: k === "node",
        minX: b.minX,
        minY: b.minY,
        maxX: b.maxX,
        maxY: b.maxY,
        midX: (b.minX + b.maxX) / 2,
        midY: (b.minY + b.maxY) / 2
      });
    };
    (this.board?.nodes || []).forEach(n => pushBox("node", n));
    (this.board?.arrows || []).forEach(a => pushBox("arrow", a));
    (this.board?.strokes || []).forEach(s => pushBox("stroke", s));
    (this.board?.cadShapes || []).forEach(c => pushBox("cad", c));
    return boxes;
  },

  computeMoveAlignment(it, rawDx, rawDy, zoom, shiftKey) {
    let sdx = this.snap(it.anchor.x + rawDx) - it.anchor.x;
    let sdy = this.snap(it.anchor.y + rawDy) - it.anchor.y;

    if (!this.alignGuidesEnabled || !it.origBox || !it.otherBoxes?.length) {
      if (this.alignGuidesHtml) this.setAlignGuidesHtml("");
      return { sdx, sdy };
    }

    if (!shiftKey && !this.snapEnabled) {
      const tol = Math.max(3, Math.min(8, 6 / (zoom || 1)));
      const portTol = Math.max(5, Math.min(12, 9 / (zoom || 1)));
      let snappedPortY = false;
      let snappedPortX = false;

      // Prioridade 1: alinhamento reto entre portas conectadas por setas/linhas
      if (it.origNodes?.length && this.board?.arrows?.length) {
        const origNodeMap = new Map(it.origNodes.map(on => [on.id, on]));
        let bestPortDistY = portTol + 0.001;
        let bestPortDeltaY = 0;
        let bestPortDistX = portTol + 0.001;
        let bestPortDeltaX = 0;

        const getOrigBindPos = (bind) => {
          if (!bind?.nodeId) return null;
          const nd = this.board.nodes.find(n => n.id === bind.nodeId);
          if (!nd) return null;
          const on = origNodeMap.get(bind.nodeId);
          const nx = on ? on.x : nd.x;
          const ny = on ? on.y : nd.y;
          const [x, y] = this.fromNodeSpace(nx + (nd.w || 0) * (bind.rx ?? 0.5), ny + (nd.h || 0) * (bind.ry ?? 0.5),
            { x: nx, y: ny, w: nd.w || 0, h: nd.h || 0, angle: nd.angle });
          return { x, y, isMoving: !!on };
        };

        for (const arr of this.board.arrows) {
          const p1 = getOrigBindPos(arr.startBind);
          const p2 = getOrigBindPos(arr.endBind);
          if (!p1 || !p2 || p1.isMoving === p2.isMoving) continue;
          const mov = p1.isMoving ? p1 : p2;
          const fix = p1.isMoving ? p2 : p1;
          const dyPort = fix.y - (mov.y + sdy);
          if (Math.abs(dyPort) < bestPortDistY) {
            bestPortDistY = Math.abs(dyPort);
            bestPortDeltaY = dyPort;
          }
          const dxPort = fix.x - (mov.x + sdx);
          if (Math.abs(dxPort) < bestPortDistX) {
            bestPortDistX = Math.abs(dxPort);
            bestPortDeltaX = dxPort;
          }
        }

        if (bestPortDistY <= portTol) {
          sdy = Math.round(sdy + bestPortDeltaY);
          snappedPortY = true;
        }
        if (bestPortDistX <= portTol) {
          sdx = Math.round(sdx + bestPortDeltaX);
          snappedPortX = true;
        }
      }

      if (!snappedPortY) {
        const mMinY = it.origBox.minY + sdy;
        const mMaxY = it.origBox.maxY + sdy;
        const mMidY = (mMinY + mMaxY) / 2;
        const mYs = [mMinY, mMidY, mMaxY];

        let bestDistY = tol + 0.001;
        let bestDeltaY = 0;
        for (const ob of it.otherBoxes) {
          const oYs = [ob.minY, ob.midY, ob.maxY];
          for (const my of mYs) {
            for (const oy of oYs) {
              const d = Math.abs(oy - my);
              if (d < bestDistY) {
                bestDistY = d;
                bestDeltaY = oy - my;
              }
            }
          }
        }
        if (bestDistY <= tol) {
          sdy = Math.round(sdy + bestDeltaY);
        }
      }

      if (!snappedPortX) {
        const mMidX = (it.origBox.minX + it.origBox.maxX) / 2 + sdx;
        let bestDistX = tol + 0.001;
        let bestDeltaX = 0;
        for (const ob of it.otherBoxes) {
          const d = Math.abs(ob.midX - mMidX);
          if (d < bestDistX) {
            bestDistX = d;
            bestDeltaX = ob.midX - mMidX;
          }
        }
        if (bestDistX <= tol) {
          sdx = Math.round(sdx + bestDeltaX);
        }
      }

      // Snap de espaçamento igual entre 3+ blocos adjacentes (horizontal e vertical)
      const nodeBoxes = it.otherBoxes.filter(b => b.isNode);
      const findEqualSpacingDelta = (curMin, curMax, otherMin, otherMax, neighbors, isX) => {
        const curSize = curMax - curMin;
        const filt = neighbors
          .filter(b => isX ? !(b.maxY < otherMin || b.minY > otherMax) : !(b.maxX < otherMin || b.minX > otherMax))
          .map(b => ({ min: isX ? b.minX : b.minY, max: isX ? b.maxX : b.maxY }))
          .sort((a, b) => a.min - b.min);
        if (filt.length < 2) return null;
        let bestD = tol + 0.001;
        let bestDelta = null;
        const tryTarget = (tMin) => {
          const d = Math.abs(tMin - curMin);
          if (d < bestD) { bestD = d; bestDelta = tMin - curMin; }
        };
        for (let i = 0; i < filt.length; i++) {
          if (i + 1 < filt.length) {
            const a = filt[i], b = filt[i + 1];
            // fb entre a e b
            if (curMin > a.max - tol && curMax < b.min + tol) {
              const totalSpace = b.min - a.max - curSize;
              if (totalSpace > 4) tryTarget(a.max + totalSpace / 2);
            }
            // fb à direita/abaixo de b (a -> b -> fb)
            const gAB = b.min - a.max;
            if (gAB > 2 && curMin >= b.max - tol) tryTarget(b.max + gAB);
            // fb à esquerda/acima de a (fb -> a -> b)
            if (gAB > 2 && curMax <= a.min + tol) tryTarget(a.min - gAB - curSize);
          }
        }
        return bestD <= tol ? bestDelta : null;
      };

      if (!snappedPortX) {
        const curXMin = it.origBox.minX + sdx;
        const curXMax = it.origBox.maxX + sdx;
        const curYMin = it.origBox.minY + sdy;
        const curYMax = it.origBox.maxY + sdy;
        const dX = findEqualSpacingDelta(curXMin, curXMax, curYMin, curYMax, nodeBoxes, true);
        if (dX !== null) sdx = Math.round(sdx + dX);
      }
      if (!snappedPortY) {
        const curYMin = it.origBox.minY + sdy;
        const curYMax = it.origBox.maxY + sdy;
        const curXMin = it.origBox.minX + sdx;
        const curXMax = it.origBox.maxX + sdx;
        const dY = findEqualSpacingDelta(curYMin, curYMax, curXMin, curXMax, nodeBoxes, false);
        if (dY !== null) sdy = Math.round(sdy + dY);
      }
    }

    const rdx = Math.round(sdx);
    const rdy = Math.round(sdy);
    const fb = {
      minX: it.origBox.minX + rdx,
      minY: it.origBox.minY + rdy,
      maxX: it.origBox.maxX + rdx,
      maxY: it.origBox.maxY + rdy
    };
    const fMidY = (fb.minY + fb.maxY) / 2;
    const fMidX = (fb.minX + fb.maxX) / 2;
    const matchEps = 0.6;

    const hGuides = [];
    const addHGuide = (y, minX, maxX) => {
      const existing = hGuides.find(g => Math.abs(g.y - y) <= 0.6);
      if (existing) {
        existing.minX = Math.min(existing.minX, minX);
        existing.maxX = Math.max(existing.maxX, maxX);
      } else {
        hGuides.push({ y, minX, maxX });
      }
    };

    let vGuide = null;
    const fYs = [fb.minY, fMidY, fb.maxY];

    for (const ob of it.otherBoxes) {
      const oYs = [ob.minY, ob.midY, ob.maxY];
      for (const fy of fYs) {
        for (const oy of oYs) {
          if (Math.abs(fy - oy) <= matchEps) {
            addHGuide(oy, Math.min(fb.minX, ob.minX), Math.max(fb.maxX, ob.maxX));
          }
        }
      }
      if (Math.abs(fMidX - ob.midX) <= matchEps) {
        if (!vGuide) {
          vGuide = { x: ob.midX, minY: Math.min(fb.minY, ob.minY), maxY: Math.max(fb.maxY, ob.maxY) };
        } else if (Math.abs(vGuide.x - ob.midX) <= 0.6) {
          vGuide.minY = Math.min(vGuide.minY, ob.minY);
          vGuide.maxY = Math.max(vGuide.maxY, ob.maxY);
        }
      }
    }

    const sw = (1.3 / (zoom || 1)).toFixed(2);
    const dash = `${(4.5 / (zoom || 1)).toFixed(2)} ${(3 / (zoom || 1)).toFixed(2)}`;
    const pad = 14 / (zoom || 1);
    const tick = 3.5 / (zoom || 1);

    const guideColor = "#c084fc";
    let html = "";
    for (const g of hGuides) {
      const x1 = (g.minX - pad).toFixed(1);
      const x2 = (g.maxX + pad).toFixed(1);
      const y = g.y.toFixed(1);
      html += `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${guideColor}" stroke-width="${sw}" stroke-dasharray="${dash}" />`;
      html += `<line x1="${x1}" y1="${(g.y - tick).toFixed(1)}" x2="${x1}" y2="${(g.y + tick).toFixed(1)}" stroke="${guideColor}" stroke-width="${sw}" />`;
      html += `<line x1="${x2}" y1="${(g.y - tick).toFixed(1)}" x2="${x2}" y2="${(g.y + tick).toFixed(1)}" stroke="${guideColor}" stroke-width="${sw}" />`;
    }
    if (vGuide) {
      const y1 = (vGuide.minY - pad).toFixed(1);
      const y2 = (vGuide.maxY + pad).toFixed(1);
      const x = vGuide.x.toFixed(1);
      html += `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="${guideColor}" stroke-width="${sw}" stroke-dasharray="${dash}" />`;
      html += `<line x1="${(vGuide.x - tick).toFixed(1)}" y1="${y1}" x2="${(vGuide.x + tick).toFixed(1)}" y2="${y1}" stroke="${guideColor}" stroke-width="${sw}" />`;
      html += `<line x1="${(vGuide.x - tick).toFixed(1)}" y1="${y2}" x2="${(vGuide.x + tick).toFixed(1)}" y2="${y2}" stroke="${guideColor}" stroke-width="${sw}" />`;
    }

    // Indicadores visuais de espaçamento igual (3+ blocos adjacentes na horizontal ou vertical)
    const eqNodeBoxes = it.otherBoxes.filter(b => b.isNode);
    const buildEqualSpacingHtml = (isX) => {
      const items = [
        { min: isX ? fb.minX : fb.minY, max: isX ? fb.maxX : fb.maxY, oMin: isX ? fb.minY : fb.minX, oMax: isX ? fb.maxY : fb.maxX, isMoving: true },
        ...eqNodeBoxes
          .filter(b => isX ? !(b.maxY < fb.minY || b.minY > fb.maxY) : !(b.maxX < fb.minX || b.minX > fb.maxX))
          .map(b => ({ min: isX ? b.minX : b.minY, max: isX ? b.maxX : b.maxY, oMin: isX ? b.minY : b.minX, oMax: isX ? b.maxY : b.maxX, isMoving: false }))
      ].sort((a, b) => a.min - b.min);
      if (items.length < 3) return "";

      const gaps = [];
      for (let i = 0; i < items.length - 1; i++) {
        const g = items[i + 1].min - items[i].max;
        gaps.push({ a: items[i], b: items[i + 1], gap: g });
      }
      const eqColor = "#10b981";
      const eqSw = (1.6 / (zoom || 1)).toFixed(2);
      const eqTick = (5 / (zoom || 1)).toFixed(1);
      const fs = (10 / (zoom || 1)).toFixed(1);
      const rw = 36 / (zoom || 1);
      const rh = 16 / (zoom || 1);
      let outHtml = "";
      const drawn = new Set();
      for (let i = 0; i < gaps.length - 1; i++) {
        if (gaps[i].gap <= 2 || Math.abs(gaps[i].gap - gaps[i + 1].gap) > 1.5) continue;
        // Apenas mostra se o bloco em movimento participa da sequência
        let runEnd = i + 1;
        while (runEnd + 1 < gaps.length && gaps[runEnd + 1].gap > 2 && Math.abs(gaps[runEnd + 1].gap - gaps[i].gap) <= 1.5) {
          runEnd++;
        }
        const touchesMoving = items.slice(i, runEnd + 2).some(itBox => itBox.isMoving);
        if (!touchesMoving) { i = runEnd; continue; }

        for (let k = i; k <= runEnd; k++) {
          if (drawn.has(k)) continue;
          drawn.add(k);
          const { a, b, gap } = gaps[k];
          const midOther = (Math.max(a.oMin, b.oMin) + Math.min(a.oMax, b.oMax)) / 2;
          const p1 = a.max, p2 = b.min, midP = (p1 + p2) / 2;
          const lbl = `${Math.round(gap)}px`;
          if (isX) {
            outHtml += `<line x1="${p1.toFixed(1)}" y1="${midOther.toFixed(1)}" x2="${p2.toFixed(1)}" y2="${midOther.toFixed(1)}" stroke="${eqColor}" stroke-width="${eqSw}" />`;
            outHtml += `<line x1="${p1.toFixed(1)}" y1="${(midOther - Number(eqTick)).toFixed(1)}" x2="${p1.toFixed(1)}" y2="${(midOther + Number(eqTick)).toFixed(1)}" stroke="${eqColor}" stroke-width="${eqSw}" />`;
            outHtml += `<line x1="${p2.toFixed(1)}" y1="${(midOther - Number(eqTick)).toFixed(1)}" x2="${p2.toFixed(1)}" y2="${(midOther + Number(eqTick)).toFixed(1)}" stroke="${eqColor}" stroke-width="${eqSw}" />`;
            outHtml += `<rect x="${(midP - rw / 2).toFixed(1)}" y="${(midOther - rh / 2).toFixed(1)}" width="${rw.toFixed(1)}" height="${rh.toFixed(1)}" rx="${(4 / (zoom || 1)).toFixed(1)}" fill="#064e3b" stroke="${eqColor}" stroke-width="${(1 / (zoom || 1)).toFixed(2)}" />`;
            outHtml += `<text x="${midP.toFixed(1)}" y="${midOther.toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#ecfdf5" font-size="${fs}" font-weight="700" font-family="ui-monospace,monospace">${lbl}</text>`;
          } else {
            outHtml += `<line x1="${midOther.toFixed(1)}" y1="${p1.toFixed(1)}" x2="${midOther.toFixed(1)}" y2="${p2.toFixed(1)}" stroke="${eqColor}" stroke-width="${eqSw}" />`;
            outHtml += `<line x1="${(midOther - Number(eqTick)).toFixed(1)}" y1="${p1.toFixed(1)}" x2="${(midOther + Number(eqTick)).toFixed(1)}" y2="${p1.toFixed(1)}" stroke="${eqColor}" stroke-width="${eqSw}" />`;
            outHtml += `<line x1="${(midOther - Number(eqTick)).toFixed(1)}" y1="${p2.toFixed(1)}" x2="${(midOther + Number(eqTick)).toFixed(1)}" y2="${p2.toFixed(1)}" stroke="${eqColor}" stroke-width="${eqSw}" />`;
            outHtml += `<rect x="${(midOther - rw / 2).toFixed(1)}" y="${(midP - rh / 2).toFixed(1)}" width="${rw.toFixed(1)}" height="${rh.toFixed(1)}" rx="${(4 / (zoom || 1)).toFixed(1)}" fill="#064e3b" stroke="${eqColor}" stroke-width="${(1 / (zoom || 1)).toFixed(2)}" />`;
            outHtml += `<text x="${midOther.toFixed(1)}" y="${midP.toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#ecfdf5" font-size="${fs}" font-weight="700" font-family="ui-monospace,monospace">${lbl}</text>`;
          }
        }
        i = runEnd;
      }
      return outHtml;
    };
    html += buildEqualSpacingHtml(true) + buildEqualSpacingHtml(false);

    this.setAlignGuidesHtml(html);
    return { sdx, sdy };
  }
});
