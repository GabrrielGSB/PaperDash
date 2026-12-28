// Módulo Gráficos: plotagem 2D/3D a partir de equações, com exportação PNG/SVG/PDF.
// O miolo (boot) é o protótipo aprovado (Planos, Apêndice B); em volta ficam a persistência
// no PaperDashDB, o salvamento automático e a lista de gráficos salvos.
(() => {
  const HTML = "  <div class=\"graf-main\">\n    <div class=\"topbar\">\n      <input class=\"graph-title\" id=\"graphTitle\" value=\"Meu gráfico\" aria-label=\"Nome do gráfico\" maxlength=\"60\" />\n      <div class=\"graf-files\">\n        <button class=\"icon-btn\" id=\"grafFilesBtn\" aria-haspopup=\"menu\" aria-expanded=\"false\" title=\"Gráficos salvos\" aria-label=\"Gráficos salvos\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\"/></svg></button>\n        <div class=\"graf-files-menu\" id=\"grafFilesMenu\" role=\"menu\" hidden></div>\n      </div>\n      <div class=\"spacer\"></div>\n      <div class=\"segmented\" role=\"group\" aria-label=\"Dimensão\">\n        <button id=\"mode2d\" aria-pressed=\"true\" title=\"Gráfico 2D\">2D</button>\n        <button id=\"mode3d\" aria-pressed=\"false\" title=\"Superfície 3D\">3D</button>\n      </div>\n      <button class=\"icon-btn\" id=\"gridBtn\" aria-pressed=\"true\" title=\"Grade\" aria-label=\"Mostrar ou ocultar a grade\"></button>\n      <button class=\"icon-btn\" id=\"notableBtn\" aria-pressed=\"true\" title=\"Pontos notáveis (raízes e extremos)\" aria-label=\"Mostrar ou ocultar pontos notáveis\"></button>\n      <button class=\"export-btn\" id=\"exportBtn\" title=\"Exportar gráfico (ajustar e pré-visualizar)\" aria-label=\"Abrir janela de exportação\"></button>\n      <button class=\"icon-btn\" id=\"fsBtn\" title=\"Tela cheia\" aria-label=\"Tela cheia\"></button>\n    </div>\n    <div class=\"workspace\" id=\"workspace\">\n      <section class=\"panel\" id=\"panel\" aria-label=\"Equações\">\n        <button class=\"drawer-handle\" id=\"drawerHandle\" aria-expanded=\"true\">\n          <span>Equações</span>\n          <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M6 9.5l6 6 6-6\"/></svg>\n        </button>\n        <div class=\"panel-head\">\n          <h2>Equações</h2>\n          <span class=\"form mono\" id=\"panelForm\">y = f(x)</span>\n        </div>\n        <div id=\"eqList\"></div>\n        <div class=\"add-row\">\n          <button class=\"plus\" id=\"addBtn\" title=\"Adicionar equação\" aria-label=\"Adicionar equação\"></button>\n          <input id=\"addInput\" class=\"mono\" autocomplete=\"off\" spellcheck=\"false\"\n                 aria-label=\"Nova equação\" />\n        </div>\n        <div id=\"paramSec\"></div>\n        <div id=\"meshSec\"></div>\n      </section>\n      <div class=\"panel-resizer\" id=\"panelResizer\" role=\"separator\" aria-orientation=\"vertical\"\n           aria-label=\"Redimensionar painel de equações\" tabindex=\"0\"></div>\n      <div class=\"plot-wrap\" id=\"plotWrap\">\n        <canvas id=\"plot\" aria-label=\"Área de plotagem\"></canvas>\n        <div class=\"coords\" id=\"coords\"></div>\n        <div class=\"zoom-ctl\">\n          <button id=\"zoomIn\" title=\"Aproximar\" aria-label=\"Aproximar\">+</button>\n          <button id=\"zoomOut\" title=\"Afastar\" aria-label=\"Afastar\">−</button>\n          <button id=\"recenter\" title=\"Recentralizar\" aria-label=\"Recentralizar\"></button>\n        </div>\n      </div>\n    </div>\n  </div>\n<div class=\"modal-backdrop\" id=\"exportModal\" hidden>\n  <div class=\"modal\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"exportModalTitle\">\n    <div class=\"modal-head\">\n      <h2 id=\"exportModalTitle\">Exportar gráfico</h2>\n      <button class=\"modal-close\" id=\"exportClose\" title=\"Fechar\" aria-label=\"Fechar janela de exportação\"></button>\n    </div>\n    <div class=\"modal-body\">\n      <div class=\"preview-col\">\n        <div class=\"preview-frame\" id=\"previewFrame\">\n          <div class=\"preview-checker\" id=\"previewChecker\">\n            <canvas id=\"previewCanvas\" aria-label=\"Preview da exportação. Arraste para posicionar, role para zoom.\"></canvas>\n          </div>\n        </div>\n        <div class=\"preview-bar\">\n          <button class=\"small-btn\" id=\"expUseView\" title=\"Voltar ao enquadramento da tela principal\">Vista atual</button>\n          <button class=\"small-btn\" id=\"expRecenter\" title=\"Recentralizar o gráfico\"></button>\n        </div>\n      </div>\n      <div class=\"controls-col\" id=\"exportControls\">\n        <details class=\"ctl-sec\" open>\n          <summary>Estilo</summary>\n          <div class=\"ctl-sec-body\">\n            <div class=\"journal-grid\" role=\"group\" aria-label=\"Estilo de periódico\">\n              <button class=\"journal-btn\" data-journal=\"ieee\" aria-pressed=\"false\">IEEE<small>coluna · 600 dpi</small></button>\n              <button class=\"journal-btn\" data-journal=\"nature\" aria-pressed=\"false\">Nature<small>coluna · 300 dpi</small></button>\n              <button class=\"journal-btn\" data-journal=\"abnt\" aria-pressed=\"false\">ABNT<small>largura do texto</small></button>\n              <button class=\"journal-btn\" data-journal=\"artigo\" aria-pressed=\"false\">Artigo<small>sem título e grade</small></button>\n            </div>\n            <div class=\"ctl-row\"><label for=\"expTitle\">Título</label>\n              <input type=\"text\" id=\"expTitle\" aria-label=\"Título do gráfico\" maxlength=\"80\" placeholder=\"Sem título\" /></div>\n            <div class=\"ctl-row\"><label for=\"expPalette\">Paleta</label>\n              <select id=\"expPalette\" aria-label=\"Paleta de cores\">\n                <option value=\"current\">Atual</option>\n                <option value=\"okabe\">Daltonismo (Okabe-Ito)</option>\n                <option value=\"bw\">Preto e branco</option>\n              </select></div>\n            <div class=\"ctl-subhead\">Fonte</div>\n            <div class=\"ctl-row\"><label for=\"expFontFamily\">Família</label>\n              <select id=\"expFontFamily\" aria-label=\"Família da fonte\">\n                <option value=\"sans\">Sans (Inter)</option>\n                <option value=\"serif\">Serifada (Times)</option>\n                <option value=\"mono\">Monoespaçada</option>\n              </select></div>\n            <div class=\"ctl-row\"><label for=\"expFontTitle\">Título</label>\n              <input type=\"range\" id=\"expFontTitle\" aria-label=\"Fonte do título em pontos\" min=\"7\" max=\"24\" step=\"0.5\" />\n              <span class=\"val\" id=\"expFontTitleVal\"></span></div>\n            <div class=\"ctl-row\"><label for=\"expFontAxis\">Eixos</label>\n              <input type=\"range\" id=\"expFontAxis\" aria-label=\"Fonte dos nomes dos eixos em pontos\" min=\"6\" max=\"20\" step=\"0.5\" />\n              <span class=\"val\" id=\"expFontAxisVal\"></span></div>\n            <div class=\"ctl-row\"><label for=\"expFontTick\">Números</label>\n              <input type=\"range\" id=\"expFontTick\" aria-label=\"Fonte dos números dos eixos em pontos\" min=\"6\" max=\"20\" step=\"0.5\" />\n              <span class=\"val\" id=\"expFontTickVal\"></span></div>\n            <div class=\"ctl-row\"><label for=\"expFontLegend\">Legenda</label>\n              <input type=\"range\" id=\"expFontLegend\" aria-label=\"Fonte da legenda em pontos\" min=\"6\" max=\"20\" step=\"0.5\" />\n              <span class=\"val\" id=\"expFontLegendVal\"></span></div>\n            <div class=\"ctl-subhead\">Legenda</div>\n            <div class=\"ctl-toggles\">\n              <button class=\"chip-toggle\" id=\"expLegendToggle\" aria-pressed=\"true\">Legenda</button>\n              <button class=\"chip-toggle\" id=\"expLegendBorderToggle\" aria-pressed=\"true\">Borda</button>\n            </div>\n            <div class=\"ctl-row\" id=\"expLegendPosRow\"><label for=\"expLegendPos\">Posição</label>\n              <select id=\"expLegendPos\" aria-label=\"Posição da legenda\">\n                <option value=\"tr\">Canto sup. direito</option>\n                <option value=\"tl\">Canto sup. esquerdo</option>\n                <option value=\"br\">Canto inf. direito</option>\n                <option value=\"bl\">Canto inf. esquerdo</option>\n                <option value=\"outside\">Fora (abaixo)</option>\n              </select></div>\n            <div class=\"ctl-row\" id=\"expLegendBorderRow\"><label for=\"expLegendBorderW\">Espessura</label>\n              <input type=\"range\" id=\"expLegendBorderW\" aria-label=\"Espessura da borda da legenda\" min=\"0.4\" max=\"3\" step=\"0.2\" />\n              <span class=\"val\" id=\"expLegendBorderWVal\"></span></div>\n            <div class=\"ctl-subhead\">Fundo</div>\n            <div class=\"ctl-row\"><label>Fundo</label>\n              <span class=\"seg-ctl\" id=\"expBgSeg\" role=\"group\" aria-label=\"Cor de fundo\">\n                <button data-bg=\"white\" aria-pressed=\"true\">Branco</button>\n                <button data-bg=\"dark\" aria-pressed=\"false\">Escuro</button>\n                <button data-bg=\"transparent\" aria-pressed=\"false\">Transparente</button>\n              </span></div>\n            <div class=\"ctl-toggles only2d\">\n              <button class=\"chip-toggle\" id=\"expNotableToggle\" aria-pressed=\"true\">Pontos notáveis</button>\n            </div>\n          </div>\n        </details>\n        <details class=\"ctl-sec\" id=\"expAxesSec\">\n          <summary>Eixos</summary>\n          <div class=\"ctl-sec-body\">\n            <div id=\"expQuadrantSec\" class=\"only2d\">\n              <div class=\"ctl-subhead\">Quadrante</div>\n              <div class=\"quad-wrap\">\n                <div class=\"quad-diagram\" role=\"group\" aria-label=\"Quadrante para exportar\">\n                  <button class=\"quad-cell\" data-quad=\"2\" aria-pressed=\"false\"\n                    title=\"2º quadrante (x &lt; 0, y &gt; 0)\"\n                    aria-label=\"Exportar só o 2º quadrante, x negativo e y positivo\"><span>2º<small>x&lt;0, y&gt;0</small></span></button>\n                  <button class=\"quad-cell\" data-quad=\"1\" aria-pressed=\"false\"\n                    title=\"1º quadrante (x &gt; 0, y &gt; 0)\"\n                    aria-label=\"Exportar só o 1º quadrante, x positivo e y positivo\"><span>1º<small>x&gt;0, y&gt;0</small></span></button>\n                  <button class=\"quad-cell\" data-quad=\"3\" aria-pressed=\"false\"\n                    title=\"3º quadrante (x &lt; 0, y &lt; 0)\"\n                    aria-label=\"Exportar só o 3º quadrante, x negativo e y negativo\"><span>3º<small>x&lt;0, y&lt;0</small></span></button>\n                  <button class=\"quad-cell\" data-quad=\"4\" aria-pressed=\"false\"\n                    title=\"4º quadrante (x &gt; 0, y &lt; 0)\"\n                    aria-label=\"Exportar só o 4º quadrante, x positivo e y negativo\"><span>4º<small>x&gt;0, y&lt;0</small></span></button>\n                  <span class=\"quad-axis-label quad-axis-y\" aria-hidden=\"true\">y</span>\n                  <span class=\"quad-axis-label quad-axis-x\" aria-hidden=\"true\">x</span>\n                </div>\n                <div class=\"quad-side\">\n                  <button class=\"quad-all\" id=\"expQuadAll\" aria-pressed=\"true\">Todos os quadrantes</button>\n                </div>\n              </div>\n            </div>\n            <div class=\"ctl-subhead\">Nomes e unidades</div>\n            <div class=\"ctl-row\"><label for=\"expAxisX\">Eixo X</label>\n              <input type=\"text\" id=\"expAxisX\" aria-label=\"Nome do eixo X\" maxlength=\"30\" /></div>\n            <div class=\"ctl-row\"><label for=\"expUnitX\">Unidade X</label>\n              <input type=\"text\" id=\"expUnitX\" aria-label=\"Unidade do eixo X\" maxlength=\"16\" placeholder=\"ex.: s\" /></div>\n            <div class=\"ctl-row\"><label for=\"expAxisY\">Eixo Y</label>\n              <input type=\"text\" id=\"expAxisY\" aria-label=\"Nome do eixo Y\" maxlength=\"30\" /></div>\n            <div class=\"ctl-row\"><label for=\"expUnitY\">Unidade Y</label>\n              <input type=\"text\" id=\"expUnitY\" aria-label=\"Unidade do eixo Y\" maxlength=\"16\" placeholder=\"ex.: V\" /></div>\n            <div class=\"ctl-row\" id=\"expAxisZRow\"><label for=\"expAxisZ\">Eixo Z</label>\n              <input type=\"text\" id=\"expAxisZ\" aria-label=\"Nome do eixo Z\" maxlength=\"30\" /></div>\n            <div class=\"ctl-row\" id=\"expUnitZRow\"><label for=\"expUnitZ\">Unidade Z</label>\n              <input type=\"text\" id=\"expUnitZ\" aria-label=\"Unidade do eixo Z\" maxlength=\"16\" /></div>\n            <div class=\"ctl-toggles\">\n              <button class=\"chip-toggle\" id=\"expAxisItalicToggle\" aria-pressed=\"true\">Variável em itálico</button>\n              <button class=\"chip-toggle\" id=\"expAxesToggle\" aria-pressed=\"true\">Eixos</button>\n            </div>\n            <div class=\"only2d\">\n              <div class=\"ctl-subhead\">Estilo dos eixos</div>\n              <div class=\"ctl-row\"><label for=\"expAxisStyle\">Caixa</label>\n                <select id=\"expAxisStyle\" aria-label=\"Estilo dos eixos\">\n                  <option value=\"cross\">Pela origem</option>\n                  <option value=\"article\">Inferior + esquerdo</option>\n                  <option value=\"box\">Caixa fechada</option>\n                </select></div>\n              <div class=\"ctl-row\"><label for=\"expTickDir\">Ticks</label>\n                <select id=\"expTickDir\" aria-label=\"Direção dos ticks\">\n                  <option value=\"out\">Para fora</option>\n                  <option value=\"in\">Para dentro</option>\n                  <option value=\"both\">Ambos</option>\n                  <option value=\"none\">Sem ticks</option>\n                </select></div>\n              <div class=\"ctl-row\"><label for=\"expTickLen\">Comprimento</label>\n                <input type=\"range\" id=\"expTickLen\" aria-label=\"Comprimento dos ticks\" min=\"2\" max=\"14\" step=\"0.5\" />\n                <span class=\"val\" id=\"expTickLenVal\"></span></div>\n            </div>\n            <div class=\"ctl-subhead\">Grade</div>\n            <div class=\"ctl-row\"><label for=\"expGridMode\">Grade</label>\n              <select id=\"expGridMode\" aria-label=\"Modo da grade\">\n                <option value=\"both\">Completa</option>\n                <option value=\"horizontal\">Só horizontal</option>\n                <option value=\"vertical\">Só vertical</option>\n                <option value=\"off\">Desligada</option>\n              </select></div>\n            <div class=\"ctl-row only2d\" id=\"expGridStyleRow\"><label for=\"expGridStyle\">Traço</label>\n              <select id=\"expGridStyle\" aria-label=\"Traço da grade\">\n                <option value=\"solid\">Sólida</option>\n                <option value=\"dashed\">Tracejada</option>\n                <option value=\"dotted\">Pontilhada</option>\n              </select></div>\n            <div class=\"ctl-row\" id=\"expGridRow\"><label for=\"expGridAlpha\">Intensidade</label>\n              <input type=\"range\" id=\"expGridAlpha\" aria-label=\"Intensidade da grade\" min=\"0\" max=\"100\" step=\"1\" />\n              <span class=\"val\" id=\"expGridAlphaVal\"></span></div>\n            <div class=\"only2d\">\n              <div class=\"ctl-subhead\">Escala</div>\n              <div class=\"ctl-toggles\">\n                <button class=\"chip-toggle\" id=\"expLogXToggle\" aria-pressed=\"false\">Log em x</button>\n                <button class=\"chip-toggle\" id=\"expLogYToggle\" aria-pressed=\"false\">Log em y</button>\n              </div>\n              <div class=\"ctl-subhead\">Intervalos</div>\n              <div class=\"num-grid\">\n                <label>x mínimo<input type=\"text\" inputmode=\"decimal\" id=\"expXmin\" aria-label=\"x mínimo\" placeholder=\"auto\" /></label>\n                <label>x máximo<input type=\"text\" inputmode=\"decimal\" id=\"expXmax\" aria-label=\"x máximo\" placeholder=\"auto\" /></label>\n                <label>y mínimo<input type=\"text\" inputmode=\"decimal\" id=\"expYmin\" aria-label=\"y mínimo\" placeholder=\"auto\" /></label>\n                <label>y máximo<input type=\"text\" inputmode=\"decimal\" id=\"expYmax\" aria-label=\"y máximo\" placeholder=\"auto\" /></label>\n                <label>Passo x<input type=\"text\" inputmode=\"decimal\" id=\"expStepX\" aria-label=\"Passo dos ticks de x\" placeholder=\"auto\" /></label>\n                <label>Passo y<input type=\"text\" inputmode=\"decimal\" id=\"expStepY\" aria-label=\"Passo dos ticks de y\" placeholder=\"auto\" /></label>\n              </div>\n              <div class=\"ctl-subhead\">Números</div>\n              <div class=\"ctl-row\"><label for=\"expNumFormat\">Notação</label>\n                <select id=\"expNumFormat\" aria-label=\"Notação dos números dos eixos\">\n                  <option value=\"auto\">Automática</option>\n                  <option value=\"plain\">Decimal</option>\n                  <option value=\"scientific\">Científica</option>\n                </select></div>\n              <div class=\"ctl-row\"><label>Decimal</label>\n                <span class=\"seg-ctl\" id=\"expDecimalSeg\" role=\"group\" aria-label=\"Separador decimal\">\n                  <button data-sep=\",\" aria-pressed=\"true\">Vírgula</button>\n                  <button data-sep=\".\" aria-pressed=\"false\">Ponto</button>\n                </span></div>\n              <div class=\"ctl-row\"><label for=\"expDecimals\">Casas</label>\n                <select id=\"expDecimals\" aria-label=\"Casas decimais\">\n                  <option value=\"auto\">Automáticas</option>\n                  <option value=\"0\">0</option>\n                  <option value=\"1\">1</option>\n                  <option value=\"2\">2</option>\n                  <option value=\"3\">3</option>\n                  <option value=\"4\">4</option>\n                </select></div>\n            </div>\n          </div>\n        </details>\n        <details class=\"ctl-sec\" open>\n          <summary id=\"curvesSecTitle\">Curvas</summary>\n          <div class=\"ctl-sec-body\">\n            <div id=\"curveControls\"></div>\n            <div id=\"fillBetweenBox\" class=\"only2d\"></div>\n          </div>\n        </details>\n        <details class=\"ctl-sec only2d\" id=\"expAnnSec\">\n          <summary>Anotações</summary>\n          <div class=\"ctl-sec-body\">\n            <div class=\"ann-add\">\n              <button class=\"small-btn\" id=\"annAddText\">+ Texto</button>\n              <button class=\"small-btn\" id=\"annAddArrow\">+ Seta</button>\n              <button class=\"small-btn\" id=\"annAddV\">+ Linha vertical</button>\n              <button class=\"small-btn\" id=\"annAddH\">+ Linha horizontal</button>\n            </div>\n            <div id=\"annList\"></div>\n          </div>\n        </details>\n        <details class=\"ctl-sec\">\n          <summary>Tamanho e formato</summary>\n          <div class=\"ctl-sec-body\">\n            <div class=\"ctl-row\"><label>Formato</label>\n              <span class=\"seg-ctl\" id=\"expFormatSeg\" role=\"group\" aria-label=\"Formato do arquivo\">\n                <button data-format=\"png\" aria-pressed=\"true\">PNG</button>\n                <button data-format=\"svg\" aria-pressed=\"false\">SVG</button>\n                <button data-format=\"pdf\" aria-pressed=\"false\">PDF</button>\n              </span></div>\n            <div class=\"ctl-row only2d\"><label for=\"expSubfig\">Subfiguras</label>\n              <select id=\"expSubfig\" aria-label=\"Subfiguras\">\n                <option value=\"1\">Uma figura</option>\n                <option value=\"2\">2 painéis (a) (b)</option>\n                <option value=\"4\">4 painéis (a)–(d)</option>\n              </select></div>\n            <div class=\"ctl-subhead\">Pixels</div>\n            <div class=\"ctl-row\"><label for=\"expPreset\">Resolução</label>\n              <select id=\"expPreset\" aria-label=\"Tamanho da exportação\">\n                <option value=\"1200x900\">1200 × 900</option>\n                <option value=\"1600x1200\">1600 × 1200</option>\n                <option value=\"1200x1200\">1200 × 1200 (quadrado)</option>\n                <option value=\"1920x1080\">1920 × 1080 (largo)</option>\n                <option value=\"2400x1800\">2400 × 1800 (alta resolução)</option>\n              </select></div>\n            <div class=\"ctl-subhead\">Tamanho físico</div>\n            <div class=\"ctl-toggles\">\n              <button class=\"chip-toggle\" id=\"expColSingle\">Coluna simples · 8,5 cm</button>\n              <button class=\"chip-toggle\" id=\"expColDouble\">Coluna dupla · 17 cm</button>\n            </div>\n            <div class=\"num-grid\">\n              <label>Largura (cm)<input type=\"text\" inputmode=\"decimal\" id=\"expWidthCm\" aria-label=\"Largura em centímetros\" /></label>\n              <label>Altura (cm)<input type=\"text\" inputmode=\"decimal\" id=\"expHeightCm\" aria-label=\"Altura em centímetros\" /></label>\n            </div>\n            <div class=\"ctl-row\"><label>DPI</label>\n              <span class=\"seg-ctl\" id=\"expDpiSeg\" role=\"group\" aria-label=\"DPI\">\n                <button data-dpi=\"150\" aria-pressed=\"true\">150</button>\n                <button data-dpi=\"300\" aria-pressed=\"false\">300</button>\n                <button data-dpi=\"600\" aria-pressed=\"false\">600</button>\n              </span></div>\n            <div class=\"ctl-subhead\">Margens</div>\n            <div class=\"ctl-row\"><label for=\"expMarginTop\">Superior</label>\n              <input type=\"range\" id=\"expMarginTop\" aria-label=\"Margem superior\" min=\"0\" max=\"160\" step=\"2\" />\n              <span class=\"val\" id=\"expMarginTopVal\"></span></div>\n            <div class=\"ctl-row\"><label for=\"expMarginBottom\">Inferior</label>\n              <input type=\"range\" id=\"expMarginBottom\" aria-label=\"Margem inferior\" min=\"0\" max=\"160\" step=\"2\" />\n              <span class=\"val\" id=\"expMarginBottomVal\"></span></div>\n            <div class=\"ctl-row\"><label for=\"expMarginLeft\">Esquerda</label>\n              <input type=\"range\" id=\"expMarginLeft\" aria-label=\"Margem esquerda\" min=\"0\" max=\"160\" step=\"2\" />\n              <span class=\"val\" id=\"expMarginLeftVal\"></span></div>\n            <div class=\"ctl-row\"><label for=\"expMarginRight\">Direita</label>\n              <input type=\"range\" id=\"expMarginRight\" aria-label=\"Margem direita\" min=\"0\" max=\"160\" step=\"2\" />\n              <span class=\"val\" id=\"expMarginRightVal\"></span></div>\n          </div>\n        </details>\n      </div>\n    </div>\n    <div class=\"modal-foot\">\n      <div class=\"preset-menu-wrap\" id=\"expPresetWrap\">\n        <button class=\"btn-presets\" id=\"expPresetsBtn\" aria-haspopup=\"dialog\"\n          aria-expanded=\"false\" aria-controls=\"expPresetMenu\"\n          title=\"Presets de exportação\"></button>\n        <div class=\"preset-menu\" id=\"expPresetMenu\" role=\"dialog\" aria-label=\"Presets\"\n             tabindex=\"-1\" hidden>\n          <div class=\"preset-menu-head\">\n            <h3>Presets</h3>\n            <button class=\"preset-menu-close\" id=\"expPresetMenuClose\"\n              title=\"Fechar\" aria-label=\"Fechar menu de presets\"></button>\n          </div>\n          <div class=\"preset-list\" id=\"expPresetList\"></div>\n          <div class=\"preset-save-row\">\n            <input type=\"text\" id=\"expPresetName\" aria-label=\"Nome do preset\" maxlength=\"60\" autocomplete=\"off\" />\n            <button class=\"preset-save-btn\" id=\"expSavePreset\" title=\"Salvar a configuração atual como preset\"></button>\n          </div>\n        </div>\n      </div>\n      <span class=\"size-info\" id=\"expSizeInfo\"></span>\n      <button class=\"btn-cancel\" id=\"exportCancel\">Cancelar</button>\n      <button class=\"btn-export\" id=\"exportConfirm\"></button>\n    </div>\n  </div>\n</div>";
  const LAST = "paperdash-graficos-last", ACTIVE_STYLE = "paperdash-graficos-style";
  const PRESETS_KEY = "paperdash-graficos-export-presets-v1";
  const STYLES_KEY = "paperdash-graficos-export-style-snapshots-v1";
  const uid = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const db = () => DB;

  let node = null, app = null, controller = null, record = null, lastJSON = "", saveTimer = null, opening = null, filesSure = null;

  /* Presets e snapshots: o protótipo fala "getItem/setItem"; aqui isso vira registros no banco */
  async function loadStore() {
    const [presets, styles] = await Promise.all([db().getAllGraphPresets(), db().getAllGraphStyleSnapshots()]);
    const memory = {
      [PRESETS_KEY]: JSON.stringify(presets.sort((a, b) => a.createdAt - b.createdAt).map((p) => ({ id: p.presetNumber, name: p.name, config: p.config }))),
      [STYLES_KEY]: JSON.stringify({ active: localStorage.getItem(ACTIVE_STYLE) || "", snapshots: Object.fromEntries(styles.map((s) => [s.style_id === "custom" ? "" : s.style_id, s.config])) })
    };
    const known = new Map(presets.map((p) => [p.presetNumber, p]));
    return {
      getItem: (key) => memory[key] || null,
      setItem(key, value) {
        memory[key] = value;
        const data = JSON.parse(value);
        if (key === STYLES_KEY) {
          localStorage.setItem(ACTIVE_STYLE, data.active || "");
          for (const [id, config] of Object.entries(data.snapshots)) db().saveGraphStyleSnapshot({ style_id: id || "custom", config, updatedAt: Date.now() }).catch(console.error);
          return;
        }
        const kept = new Set(data.map((p) => p.id));
        for (const [number, rec] of known) {
          if (kept.has(number)) continue;
          known.delete(number);
          db().deleteGraphPreset(rec.preset_id).catch(console.error);
        }
        for (const p of data) {
          const old = known.get(p.id);
          if (old && old.name === p.name && JSON.stringify(old.config) === JSON.stringify(p.config)) continue;
          const rec = { preset_id: old?.preset_id || uid("preset"), presetNumber: p.id, name: p.name, config: p.config, createdAt: old?.createdAt || Date.now(), updatedAt: Date.now() };
          known.set(p.id, rec);
          db().saveGraphPreset(rec).catch(console.error);
        }
      }
    };
  }

  const graphs = async () => projectRecords(await db().getAllGraphs(), (g) => db().saveGraph(g));

  /* ---------- salvamento automático ---------- */
  function changed() {
    if (!app) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 700);
  }

  async function save() {
    clearTimeout(saveTimer);
    if (!app || !record || !node.isConnected) return;
    const data = app.serialize();
    const json = JSON.stringify(data);
    if (json === lastJSON) return;
    lastJSON = json;
    record = { ...record, ...data, updatedAt: Date.now() };
    await db().saveGraph(record);
  }

  /* ---------- montar e trocar de gráfico ---------- */
  async function open(graph) {
    app?.leave();
    app?.dispose();
    controller?.abort();
    controller = new AbortController();
    const signal = controller.signal;
    const store = await loadStore();
    const main = document.getElementById("main-content");
    if (APP.activeTab !== "graficos" || !main) { app = null; return; }
    node = document.createElement("div");
    node.className = "graf-root";
    node.innerHTML = HTML;
    main.innerHTML = "";
    main.appendChild(node);
    record = graph || { graph_id: uid("graf"), name: "Meu gráfico", createdAt: Date.now() };
    app = boot(node, store, graph, (target, type, fn) => target.addEventListener(type, fn, { signal }));
    record.paper_ref ||= projectRef();
    localStorage.setItem(projectKey(LAST), record.graph_id);
    // Gráfico novo entra no banco já; o aberto só regrava quando mudar
    lastJSON = graph ? JSON.stringify(app.serialize()) : "";
    if (!graph) await save();
    wireFiles(signal);
  }

  async function renderWorkspace() {
    const main = document.getElementById("main-content");
    if (!main) return;
    if (app && node) {
      if (node.parentElement === main) return;
      main.innerHTML = "";
      main.appendChild(node);
      app.attach();
      return;
    }
    opening ||= (async () => {
      const id = localStorage.getItem(projectKey(LAST));
      const all = await graphs();
      await open(all.find((g) => g.graph_id === id) || all.sort((a, b) => b.updatedAt - a.updatedAt)[0] || null);
    })().finally(() => { opening = null; });
    return opening;
  }

  /* ---------- gráficos salvos ---------- */
  async function renderFiles() {
    const menu = node.querySelector("#grafFilesMenu");
    const all = (await graphs()).sort((a, b) => b.updatedAt - a.updatedAt);
    const esc = (v) => escapeHtml(v);
    menu.innerHTML = `<div class="graf-file"><button type="button" class="graf-open" data-new>+ Novo gráfico</button></div>` + all.map((g) => `
      <div class="graf-file ${g.graph_id === record.graph_id ? "is-current" : ""}">
        <button type="button" class="graf-open" data-open="${g.graph_id}">${esc(g.name)}</button>
        <button type="button" class="graf-del ${filesSure === g.graph_id ? "is-sure" : ""}" data-del="${g.graph_id}" title="Excluir" aria-label="Excluir ${esc(g.name)}">${filesSure === g.graph_id ? "Excluir?" : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/></svg>'}</button>
      </div>`).join("");
    // A pasta escolhida em "Backup em pasta"
    await window.FolderSync?.loadHandle();
    if (window.FolderSync?.handle) menu.insertAdjacentHTML("beforeend", `<div class="graf-file"><button type="button" class="graf-open" data-disk title="Pasta do computador">📁 ${esc(FolderSync.handle.name)}</button></div>`);
  }

  /* ---------- gráfico como arquivo (js/componentes/arquivos/disk-folders.js) ---------- */
  const asFile = ({ graph_id, paper_ref, ...data }) => ({ schema_version: "paperdash_graph_v1", ...data });
  async function currentGraphFile() {
    await save();
    return asFile({ ...record, ...app.serialize() });
  }
  async function allGraphFiles() {
    await save();
    return (await graphs()).map(asFile);
  }
  async function importGraphFile({ schema_version, ...data }) {
    if (!Array.isArray(data.exprs2d) && !Array.isArray(data.exprs3d)) throw new Error("JSON sem gráfico");
    await save();
    const names = new Set((await graphs()).map((g) => g.name)), wanted = String(data.name || "Gráfico");
    let name = wanted;
    for (let n = 2; names.has(name); n++) name = `${wanted} ${n}`;
    const graph = { ...data, graph_id: uid("graf"), name, paper_ref: projectRef(), createdAt: Date.now(), updatedAt: Date.now() };
    await db().saveGraph(graph);
    await open(graph);
    showToast(`Gráfico "${name}" aberto.`, "success");
  }

  function wireFiles(signal) {
    const button = node.querySelector("#grafFilesBtn"), menu = node.querySelector("#grafFilesMenu");
    const close = () => { menu.hidden = true; filesSure = null; button.setAttribute("aria-expanded", "false"); };
    button.addEventListener("click", async () => {
      if (!menu.hidden) return close();
      await save();
      await renderFiles();
      menu.hidden = false;
      button.setAttribute("aria-expanded", "true");
    });
    menu.addEventListener("click", async (e) => {
      e.stopPropagation();
      const t = e.target.closest("button");
      if (!t) return;
      if (t.dataset.disk !== undefined) {
        close();
        return DiskFolders.openWindow("graficos", document.getElementById("main-content"));
      }
      if (t.dataset.del) {
        if (filesSure !== t.dataset.del) { filesSure = t.dataset.del; return renderFiles(); }
        const id = filesSure;
        filesSure = null;
        await db().deleteGraph(id);
        if (id !== record.graph_id) return renderFiles();
        const rest = (await graphs()).sort((a, b) => b.updatedAt - a.updatedAt);
        record = null;
        return open(rest[0] || null);
      }
      await save();
      if (t.dataset.open === record.graph_id) return close();
      const next = t.dataset.open ? (await graphs()).find((g) => g.graph_id === t.dataset.open) : null;
      return open(next || null);
    });
    document.addEventListener("pointerdown", (e) => { if (!menu.hidden && !e.target.closest(".graf-files")) close(); }, { signal });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) close(); }, { signal });
  }

  // Trocar o tema redesenha o gráfico; sair da aba pausa as animações e grava
  new MutationObserver(() => app?.retheme()).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  new MutationObserver(() => {
    if (!app || !node || node.isConnected) return;
    app.leave();
    const data = app.serialize();
    if (JSON.stringify(data) !== lastJSON && record) {
      lastJSON = JSON.stringify(data);
      record = { ...record, ...data, updatedAt: Date.now() };
      db().saveGraph(record).catch(console.error);
    }
  }).observe(document.getElementById("main-content"), { childList: true });
  window.addEventListener("pagehide", () => { save(); });

  /* ---------- protótipo ---------- */
  function boot(root, store, saved, on) {
  // Procura dentro do módulo: vale também enquanto ele está fora da tela
  const byId = (id) => root.querySelector("#" + id);

"use strict";
/* =====================================================================
   Protótipo do módulo Gráficos do PaperDash (inspiração: GeoGebra).
   Ícones da sidebar os da ficha dele (modulo.json, antes no array
   MODULES); "graficos" é novo, no mesmo estilo. Plotagem em canvas 2D
   próprio, sem bibliotecas. Presets de exportação em localStorage.
   ===================================================================== */

const esc = (v) => escapeHtml(v);

/* ---------- ícones ---------- */
var ICONS = {
  grid:'<path d="M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16"/>',
  notable:'<path d="M4 19.5h16M4 19.5V4.5"/><path d="M4.5 15c2.6 0 2.6-7 5.2-7s2.6 7 5.2 7 2.4-4.6 4.6-4.6"/><circle cx="9.7" cy="8" r="1.7" fill="currentColor" stroke="none"/><circle cx="14.9" cy="15" r="1.7" fill="currentColor" stroke="none"/>',
  download:'<path d="M12 4v11M6.5 10.5L12 16l5.5-5.5M4 20h16"/>',
  expand:'<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>',
  compress:'<path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5"/>',
  eye:'<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff:'<path d="M4 4l16 16M9.9 6.2A9.6 9.6 0 0 1 12 6c6 0 9.5 6 9.5 6a17.6 17.6 0 0 1-3.3 3.9M6.1 7.6A16.9 16.9 0 0 0 2.5 12S6 18 12 18c1.5 0 2.9-.4 4.1-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  trash:'<path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M10 11v6M14 11v6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  play:'<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
  pause:'<path d="M7.5 5h3.4v14H7.5zM13.1 5h3.4v14h-3.4z" fill="currentColor" stroke="none"/>',
  crosshair:'<circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/>',
  close:'<path d="M6 6l12 12M18 6L6 18"/>',
  bookmark:'<path d="M6.5 4.5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1V20l-5.5-3.8L6.5 20z"/>',
  pencil:'<path d="M15.5 5.5l3 3L8 19l-3.8.8L5 16zM13.8 7.2l3 3"/>',
  check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  chevronUp:'<path d="M6 14.5l6-6 6 6"/>'
};
function icon(name){
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(ICONS[name]||"")+'</svg>';
}

function toast(msg){ if (typeof window.showToast==="function") window.showToast(msg,"info"); }

/* =====================================================================
   Parser de expressões matemáticas
   Aceita: + - * / ^ ( ) , multiplicação implícita (2x, 2(x+1), xy),
   funções sin cos tan asin acos atan sinh cosh tanh exp ln log sqrt
   abs floor ceil round, constantes pi, tau, e. Prefixo opcional
   "f(x) =", "y =", "z =". Letras livres viram parâmetros (sliders).
   ===================================================================== */
var FUNCS = {
  sin:Math.sin, cos:Math.cos, tan:Math.tan,
  asin:Math.asin, acos:Math.acos, atan:Math.atan,
  sinh:Math.sinh, cosh:Math.cosh, tanh:Math.tanh,
  exp:Math.exp, ln:Math.log, log:Math.log10, sqrt:Math.sqrt,
  abs:Math.abs, floor:Math.floor, ceil:Math.ceil, round:Math.round
};
var FUNC_NAMES = Object.keys(FUNCS).sort(function(a,b){return b.length-a.length;});

function normalizeExpr(s){
  return String(s)
    .replace(/×/g,"*").replace(/·/g,"*").replace(/÷/g,"/")
    .replace(/−/g,"-").replace(/–/g,"-")
    .replace(/π/g,"pi").replace(/²/g,"^2").replace(/³/g,"^3")
    .replace(/√/g,"sqrt");
}
function stripPrefix(s){
  var m = s.match(/^\s*[a-zA-Z]\s*\(\s*[xy]\s*(?:,\s*[xy]\s*)?\)\s*=/);
  if (m) return s.slice(m[0].length);
  m = s.match(/^\s*[yz]\s*=/);
  if (m) return s.slice(m[0].length);
  return s;
}
function tokenize(s){
  var toks = [], i = 0;
  while (i < s.length){
    var c = s[i];
    if (c===" "||c==="\t"){ i++; continue; }
    if (/[0-9.]/.test(c)){
      var m = s.slice(i).match(/^(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?/);
      if (!m) throw new Error("número inválido");
      toks.push({t:"num", v:parseFloat(m[0].replace(",","."))});
      i += m[0].length; continue;
    }
    if (/[a-zA-Z]/.test(c)){
      var rest = s.slice(i), matched = null;
      for (var k=0;k<FUNC_NAMES.length;k++){
        var fn = FUNC_NAMES[k];
        if (rest.slice(0,fn.length).toLowerCase()===fn){
          var after = rest.slice(fn.length).replace(/^\s+/,"");
          if (after[0]==="("){ matched = fn; break; }
        }
      }
      if (matched){ toks.push({t:"fn", v:matched}); i += matched.length; continue; }
      if (/^pi(?![a-zA-Z])/.test(rest)){ toks.push({t:"num", v:Math.PI}); i += 2; continue; }
      if (/^tau(?![a-zA-Z])/.test(rest)){ toks.push({t:"num", v:Math.PI*2}); i += 3; continue; }
      if (c==="e"){ toks.push({t:"num", v:Math.E}); i++; continue; }
      toks.push({t:"var", v:c}); i++; continue;
    }
    if ("+-*/^(),".indexOf(c) >= 0){ toks.push({t:c}); i++; continue; }
    throw new Error("símbolo não reconhecido: “"+c+"”");
  }
  return toks;
}
function parseExprText(text){
  var s = stripPrefix(normalizeExpr(text)).trim();
  if (!s) return {empty:true};
  var toks = tokenize(s), pos = 0;
  function peek(){ return toks[pos]; }
  function next(){ return toks[pos++]; }
  function parseAdd(){
    var node = parseMul();
    while (peek() && (peek().t==="+"||peek().t==="-")){
      var op = next().t;
      node = {t:"op", op:op, l:node, r:parseMul()};
    }
    return node;
  }
  function startsAtom(tok){
    return tok && (tok.t==="num"||tok.t==="var"||tok.t==="fn"||tok.t==="(");
  }
  function parseMul(){
    var node = parseUnary();
    for (;;){
      var tok = peek();
      if (tok && (tok.t==="*"||tok.t==="/")){
        var op = next().t;
        node = {t:"op", op:op, l:node, r:parseUnary()};
      } else if (startsAtom(tok)){
        node = {t:"op", op:"*", l:node, r:parseUnary()};
      } else break;
    }
    return node;
  }
  function parseUnary(){
    var tok = peek();
    if (tok && tok.t==="-"){ next(); return {t:"neg", a:parseUnary()}; }
    if (tok && tok.t==="+"){ next(); return parseUnary(); }
    return parsePower();
  }
  function parsePower(){
    var base = parseAtom();
    if (peek() && peek().t==="^"){
      next();
      return {t:"op", op:"^", l:base, r:parseUnary()};
    }
    return base;
  }
  function parseAtom(){
    var tok = next();
    if (!tok) throw new Error("expressão incompleta");
    if (tok.t==="num") return {t:"num", v:tok.v};
    if (tok.t==="var") return {t:"var", v:tok.v};
    if (tok.t==="fn"){
      if (!peek() || peek().t!=="(") throw new Error("falta “(” depois de "+tok.v);
      next();
      var arg = parseAdd();
      if (!peek() || peek().t!==")") throw new Error("parêntese não fechado");
      next();
      return {t:"fn", v:tok.v, a:arg};
    }
    if (tok.t==="("){
      var inner = parseAdd();
      if (!peek() || peek().t!==")") throw new Error("parêntese não fechado");
      next();
      return inner;
    }
    throw new Error("símbolo inesperado");
  }
  var ast = parseAdd();
  if (pos < toks.length) throw new Error("símbolo inesperado no fim");
  var vars = {};
  (function walk(n){
    if (n.t==="var") vars[n.v]=1;
    if (n.l) walk(n.l);
    if (n.r) walk(n.r);
    if (n.a) walk(n.a);
  })(ast);
  return {ast:ast, vars:Object.keys(vars)};
}
function evalAst(node, env){
  switch (node.t){
    case "num": return node.v;
    case "var": return env[node.v];
    case "neg": return -evalAst(node.a, env);
    case "fn": return FUNCS[node.v](evalAst(node.a, env));
    case "op": {
      var l = evalAst(node.l, env), r = evalAst(node.r, env);
      if (node.op==="+") return l+r;
      if (node.op==="-") return l-r;
      if (node.op==="*") return l*r;
      if (node.op==="/") return l/r;
      return Math.pow(l,r);
    }
  }
  return NaN;
}

/* ---------- estado ---------- */
var PALETTE = ["#818cf8","#f472b6","#34d399","#fbbf24","#38bdf8","#fb7185","#a78bfa","#4ade80"];
var nextId = 1;
function makeExpr(text, color, visible){
  return {id:nextId++, text:text, color:color, visible:visible!==false,
          ast:null, vars:[], error:null,
          /* estilo (vale na vista principal e na exportação) */
          width:2.4, dash:"solid", marker:"none", markerSize:5, markerSpacing:64,
          legendLabel:"", fillUnder:false, fillAlpha:0.22,
          errMode:"none", errValue:0.2};
}
var state = {
  mode:"2d",
  showGrid:true,
  showNotable:true,
  density:36,
  fillSurface:true,
  exprs2d:[
    makeExpr("sin(x)", PALETTE[0], true),
    makeExpr("x^2/4 - 1", PALETTE[1], true),
    makeExpr("a*sin(b*x)", PALETTE[2], false)
  ],
  exprs3d:[
    makeExpr("sin(x)*cos(y)", PALETTE[0], true),
    makeExpr("(x^2+y^2)/4 - 2", PALETTE[1], false)
  ],
  params:{},            /* letra -> {value,min,max,playing,dir} */
  view2:{cx:0, cy:0, scale:56},
  view3:{az:-0.65, el:1.02, scale:null, range:5.5},
  hover:null,           /* {exprId,x,y,px,py} */
  pinned:null           /* ponto notável clicado */
};
function exprs(){ return state.mode==="2d" ? state.exprs2d : state.exprs3d; }
function compileAll(){
  ["exprs2d","exprs3d"].forEach(function(key){
    state[key].forEach(function(e){
      try {
        var r = parseExprText(e.text);
        e.ast = r.ast || null; e.vars = r.vars || []; e.error = null;
      } catch (err){
        e.ast = null; e.vars = []; e.error = err.message;
      }
    });
  });
}
function paramNames(){
  var reserved = state.mode==="2d" ? {x:1} : {x:1,y:1};
  var names = {};
  exprs().forEach(function(e){
    e.vars.forEach(function(v){ if (!reserved[v]) names[v]=1; });
  });
  return Object.keys(names).sort();
}
function ensureParams(){
  paramNames().forEach(function(name){
    if (!state.params[name])
      state.params[name] = {value:1, min:-5, max:5, playing:false, dir:1};
  });
}
function envFor(x, y){
  var env = {x:x, y:y};
  for (var k in state.params) env[k] = state.params[k].value;
  return env;
}
function fmt(n){
  if (!isFinite(n)) return "∞";
  if (Math.abs(n) < 1e-9) n = 0;
  var s = (Math.round(n*1000)/1000).toString();
  return s.replace(".",",");
}

/* ---------- painel de equações ---------- */
var lastParamKey = "";
function renderPanel(){
  compileAll(); ensureParams();
  byId("panelForm").textContent =
    state.mode==="2d" ? "y = f(x)" : "z = f(x, y)";
  byId("addInput").placeholder =
    state.mode==="2d" ? "Nova equação — ex.: a*sin(b*x)"
                      : "Nova superfície — ex.: exp(-(x^2+y^2))";
  var prefix = state.mode==="2d" ? "y =" : "z =";
  byId("eqList").innerHTML = exprs().map(function(e){
    return '<div class="eq-row'+(e.visible?"":" is-hidden")+(e.error?" has-error":"")+'" data-eq="'+e.id+'">'+
      '<button class="eq-dot" data-act="color" title="Trocar a cor" aria-label="Trocar a cor da equação">'+
        '<i style="background:'+e.color+'"></i></button>'+
      '<span class="eq-prefix">'+prefix+'</span>'+
      '<input class="eq-input" data-act="text" value="'+esc(e.text)+'" '+
        'autocomplete="off" spellcheck="false" aria-label="Equação" />'+
      '<span class="eq-actions">'+
        '<button data-act="eye" title="'+(e.visible?"Ocultar":"Mostrar")+'" aria-label="'+(e.visible?"Ocultar equação":"Mostrar equação")+'">'+
          icon(e.visible?"eye":"eyeOff")+'</button>'+
        '<button class="del" data-act="del" title="Excluir" aria-label="Excluir equação">'+icon("trash")+'</button>'+
      '</span>'+
      (e.error ? '<div class="eq-error">'+esc(e.error)+'</div>' : '')+
    '</div>';
  }).join("");
  wireEqRows();
  renderParams(true);
  renderMeshSec();
}
function findExpr(id){
  return exprs().filter(function(e){return e.id===id;})[0];
}
function wireEqRows(){
  Array.prototype.forEach.call(root.querySelectorAll(".eq-row"),function(row){
    var id = +row.getAttribute("data-eq");
    var input = row.querySelector('[data-act="text"]');
    input.addEventListener("input",function(){
      var e = findExpr(id); if (!e) return;
      e.text = input.value;
      compileAll(); ensureParams();
      /* atualiza só o erro da linha, sem remontar o painel (foco) */
      var err = row.querySelector(".eq-error");
      row.classList.toggle("has-error", !!e.error);
      if (e.error && !err){
        err = document.createElement("div");
        err.className = "eq-error"; row.appendChild(err);
      }
      if (err) err.textContent = e.error || "";
      if (err && !e.error) err.remove();
      renderParams(false);
      state.pinned = null;
      requestDraw();
    });
    input.addEventListener("keydown",function(ev){
      if (ev.key==="Enter"){ ev.preventDefault(); byId("addInput").focus(); }
    });
    row.querySelector('[data-act="eye"]').onclick = function(){
      var e = findExpr(id); e.visible = !e.visible;
      renderPanel(); requestDraw();
    };
    row.querySelector('[data-act="del"]').onclick = function(){
      var list = exprs();
      var idx = list.findIndex(function(e){return e.id===id;});
      if (idx>=0) list.splice(idx,1);
      renderPanel(); requestDraw();
    };
    row.querySelector('[data-act="color"]').onclick = function(){
      var e = findExpr(id);
      var i = PALETTE.indexOf(e.color);
      e.color = PALETTE[(i+1)%PALETTE.length];
      renderPanel(); requestDraw();
    };
  });
}
function addEquation(text){
  var list = exprs();
  var used = list.map(function(e){return e.color;});
  var color = PALETTE.filter(function(c){return used.indexOf(c)<0;})[0] ||
              PALETTE[list.length % PALETTE.length];
  list.push(makeExpr(text, color, true));
  renderPanel(); requestDraw();
  var rows = root.querySelectorAll(".eq-row .eq-input");
  if (rows.length && !text) rows[rows.length-1].focus();
}

/* ---------- parâmetros (sliders) ---------- */
function renderParams(force){
  var names = paramNames();
  var key = state.mode + ":" + names.join(",");
  if (!force && key === lastParamKey) return;
  lastParamKey = key;
  var sec = byId("paramSec");
  if (!names.length){ sec.innerHTML=""; return; }
  sec.innerHTML = '<div class="panel-sec"><h3>Parâmetros</h3>'+
    names.map(function(name){
      var p = state.params[name];
      return '<div class="param" data-param="'+name+'">'+
        '<div class="param-main">'+
          '<span class="param-letter">'+name+'</span>'+
          '<input type="range" data-role="slider" min="'+p.min+'" max="'+p.max+'" step="0.01" value="'+p.value+'" aria-label="Valor de '+name+'" />'+
          '<input class="param-val" data-role="value" value="'+fmt(p.value)+'" inputmode="decimal" aria-label="Valor exato de '+name+'" />'+
          '<button class="param-play" data-role="play" aria-pressed="'+(p.playing?"true":"false")+'" '+
            'title="'+(p.playing?"Pausar animação":"Animar "+name)+'" aria-label="Animar parâmetro '+name+'">'+
            icon(p.playing?"pause":"play")+'</button>'+
        '</div>'+
        '<div class="param-range"><span>de</span>'+
          '<input data-role="min" value="'+fmt(p.min)+'" inputmode="decimal" aria-label="Mínimo de '+name+'" />'+
          '<span>até</span>'+
          '<input data-role="max" value="'+fmt(p.max)+'" inputmode="decimal" aria-label="Máximo de '+name+'" />'+
        '</div>'+
      '</div>';
    }).join("")+'</div>';
  Array.prototype.forEach.call(sec.querySelectorAll(".param"),function(el){
    var name = el.getAttribute("data-param"), p = state.params[name];
    var slider = el.querySelector('[data-role="slider"]');
    var val = el.querySelector('[data-role="value"]');
    slider.addEventListener("input",function(){
      p.value = parseFloat(slider.value);
      val.value = fmt(p.value);
      requestDraw();
    });
    val.addEventListener("change",function(){
      var v = parseFloat(val.value.replace(",","."));
      if (isFinite(v)){
        p.value = Math.min(p.max, Math.max(p.min, v));
        slider.value = p.value; val.value = fmt(p.value);
        requestDraw();
      } else val.value = fmt(p.value);
    });
    ["min","max"].forEach(function(role){
      el.querySelector('[data-role="'+role+'"]').addEventListener("change",function(ev){
        var v = parseFloat(ev.target.value.replace(",","."));
        if (!isFinite(v)){ ev.target.value = fmt(p[role]); return; }
        p[role] = v;
        if (p.min > p.max){ var t=p.min; p.min=p.max; p.max=t; }
        p.value = Math.min(p.max, Math.max(p.min, p.value));
        renderParams(true); requestDraw();
      });
    });
    el.querySelector('[data-role="play"]').onclick = function(){
      p.playing = !p.playing;
      renderParams(true);
      if (p.playing) startAnim();
    };
  });
}
var animRunning = false, animLast = 0;
function startAnim(){
  if (animRunning) return;
  animRunning = true; animLast = performance.now();
  requestAnimationFrame(animStep);
}
function animStep(now){
  if (!root.isConnected){ animRunning=false; return; }
  var dt = Math.min(0.05,(now-animLast)/1000); animLast = now;
  var any = false;
  paramNames().forEach(function(name){
    var p = state.params[name];
    if (!p.playing) return;
    any = true;
    var span = p.max - p.min;
    if (span <= 0) return;
    p.value += p.dir * span * dt / 4;   /* atravessa a faixa em ~4 s */
    if (p.value >= p.max){ p.value = p.max; p.dir = -1; }
    if (p.value <= p.min){ p.value = p.min; p.dir = 1; }
    var el = root.querySelector('.param[data-param="'+name+'"]');
    if (el){
      el.querySelector('[data-role="slider"]').value = p.value;
      el.querySelector('[data-role="value"]').value = fmt(p.value);
    }
  });
  draw();
  if (any) requestAnimationFrame(animStep);
  else animRunning = false;
}

/* ---------- seção da malha (3D) ---------- */
function renderMeshSec(){
  var sec = byId("meshSec");
  if (state.mode!=="3d"){ sec.innerHTML=""; return; }
  sec.innerHTML = '<div class="panel-sec"><h3>Malha</h3>'+
    '<div class="mesh-row"><span>Densidade</span>'+
      '<input type="range" id="density" min="12" max="64" step="2" value="'+state.density+'" aria-label="Densidade da malha" />'+
      '<span class="val" id="densityVal">'+state.density+'</span></div>'+
    '<button class="chip-toggle" id="fillToggle" aria-pressed="'+(state.fillSurface?"true":"false")+'">Preenchimento</button>'+
  '</div>';
  var slider = byId("density");
  slider.addEventListener("input",function(){
    state.density = +slider.value;
    byId("densityVal").textContent = state.density;
    requestDraw();
  });
  byId("fillToggle").onclick = function(){
    state.fillSurface = !state.fillSurface;
    this.setAttribute("aria-pressed", state.fillSurface?"true":"false");
    requestDraw();
  };
}

/* =====================================================================
   Plotagem (canvas 2D próprio)
   ===================================================================== */
var canvas = byId("plot");
var ctx = canvas.getContext("2d");
var plotW = 0, plotH = 0, drawQueued = false;
var theme = {};
function readTheme(){
  var cs = getComputedStyle(root);
  ["plot-bg","grid","grid-major","axis","label","card","text","muted"].forEach(function(k){
    theme[k] = cs.getPropertyValue("--"+k).trim();
  });
}
function resizeCanvas(){
  if (!root.isConnected) return;
  var wrap = byId("plotWrap");
  var r = wrap.getBoundingClientRect();
  plotW = Math.max(50, r.width); plotH = Math.max(50, r.height);
  var dpr = Math.min(2, window.devicePixelRatio||1);
  canvas.width = Math.round(plotW*dpr);
  canvas.height = Math.round(plotH*dpr);
  requestDraw();
}
function requestDraw(){
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(function(){ drawQueued=false; draw(); });
}
function draw(){
  if (!plotW || !root.isConnected) return;
  changed();
  var dpr = Math.min(2, window.devicePixelRatio||1);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  renderScene(ctx, plotW, plotH, true);
}
function renderScene(c, W, H, interactive){
  c.fillStyle = theme["plot-bg"];
  c.fillRect(0,0,W,H);
  var o = mainOpts(W,H);
  if (state.mode==="2d") render2d(c,W,H,interactive,o);
  else render3d(c,W,H,o);
}

/* ---------- 2D ---------- */
function niceStep(target){
  var pow = Math.pow(10, Math.floor(Math.log10(target)));
  var n = target/pow;
  var step = n<1.5 ? 1 : n<3.5 ? 2 : n<7.5 ? 5 : 10;
  return step*pow;
}
function fmtTick(v, step){
  if (Math.abs(v) < step*1e-6) v = 0;
  var dec = Math.max(0, -Math.floor(Math.log10(step)));
  var s = v.toFixed(Math.min(dec,6));
  if (s.indexOf(".")>=0) s = s.replace(/0+$/,"").replace(/\.$/,"");
  return s.replace(".",",");
}
function dashPattern(dash,u,widthPx){
  if (dash==="dashed") return [11*u,7*u];
  if (dash==="dotted") return [0.1,Math.max(5*u,widthPx*2.6)];
  return [];
}
function drawMarker(c,type,x,y,size,color,halo){
  if (!type || type==="none") return;
  var r=size;
  c.save();
  c.fillStyle=color; c.strokeStyle=color;
  c.lineWidth=Math.max(1.2,r*0.42); c.lineCap="round"; c.lineJoin="round";
  c.beginPath();
  if (type==="circle"){ c.arc(x,y,r,0,Math.PI*2); c.fill(); }
  else if (type==="square"){ c.rect(x-r*0.9,y-r*0.9,r*1.8,r*1.8); c.fill(); }
  else if (type==="triangle"){
    c.moveTo(x,y-r*1.15); c.lineTo(x+r*1.05,y+r*0.85); c.lineTo(x-r*1.05,y+r*0.85);
    c.closePath(); c.fill();
  }
  else if (type==="cross"){
    c.moveTo(x-r,y); c.lineTo(x+r,y); c.moveTo(x,y-r); c.lineTo(x,y+r); c.stroke();
  }
  else if (type==="x"){
    var d=r*0.82;
    c.moveTo(x-d,y-d); c.lineTo(x+d,y+d); c.moveTo(x+d,y-d); c.lineTo(x-d,y+d); c.stroke();
  }
  if ((type==="circle"||type==="square"||type==="triangle") && halo){
    c.strokeStyle=halo; c.lineWidth=Math.max(1,r*0.3); c.stroke();
  }
  c.restore();
}
function mainPalette(){
  var dark=document.documentElement.classList.contains("dark");
  return {
    bg:theme["plot-bg"], gridRGB:"100,116,139", axis:theme.axis,
    label:theme.label, text:theme.text, card:theme.card,
    halo:theme["plot-bg"], legendBg:theme.card, legendBorder:theme.axis,
    axis3d:dark?["#f87171","#34d399","#60a5fa"]:["#dc2626","#059669","#2563eb"]
  };
}
var FONT_STACKS={
  sans:'Inter, system-ui, -apple-system, "Segoe UI", sans-serif',
  serif:'"Times New Roman", Times, "Liberation Serif", serif',
  mono:'"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace'
};
function fontStack(family){ return FONT_STACKS[family]||FONT_STACKS.sans; }
var OKABE_ITO=["#0072B2","#E69F00","#009E73","#D55E00","#56B4E9","#CC79A7","#F0E442","#000000"];
var BW_DASHES=["solid","dashed","dotted","dashed","solid","dotted","dashed","solid"];
var BW_MARKERS=["circle","square","triangle","cross","x","circle","square","triangle"];
/* estilo efetivo da curva na exportação (paleta pode trocar cor/traço/ponto) */
function effectiveStyle(e,idx,paletteMode){
  if (paletteMode==="okabe")
    return {color:OKABE_ITO[idx%OKABE_ITO.length],dash:e.dash,marker:e.marker};
  if (paletteMode==="bw")
    return {color:"#111111",dash:BW_DASHES[idx%BW_DASHES.length],
            marker:(e.marker&&e.marker!=="none")?e.marker:BW_MARKERS[idx%BW_MARKERS.length]};
  return {color:e.color,dash:e.dash,marker:e.marker};
}
var SUPERSCRIPT={"-":"⁻","0":"⁰","1":"¹","2":"²","3":"³","4":"⁴","5":"⁵","6":"⁶","7":"⁷","8":"⁸","9":"⁹"};
function toSuperscript(n){
  return String(n).split("").map(function(ch){return SUPERSCRIPT[ch]||ch;}).join("");
}
function fmtNumExp(v,step,cfg){
  cfg=cfg||{};
  var sep=cfg.decimalSep==="."?".":",";
  var dec=(typeof cfg.decimals==="number")?cfg.decimals:null;
  if (!isFinite(v)) return "∞";
  if (v===0) return dec?("0"+sep+new Array(dec+1).join("0")):"0";
  var av=Math.abs(v);
  var sci=cfg.numFormat==="scientific"||
    (cfg.numFormat!=="plain"&&(av>=10000||av<0.001));
  if (sci){
    var exp10=Math.floor(Math.log10(av));
    var mant=v/Math.pow(10,exp10);
    var ms=mant.toFixed(dec!==null?dec:1);
    if (dec===null) ms=ms.replace(/\.0$/,"");
    return ms.replace(".",sep)+"×10"+toSuperscript(exp10);
  }
  var d=dec;
  if (d===null){
    d=step?Math.max(0,-Math.floor(Math.log10(step))):2;
    d=Math.min(d,6);
  }
  var s=v.toFixed(d);
  if (dec===null&&s.indexOf(".")>=0) s=s.replace(/0+$/,"").replace(/\.$/,"");
  return s.replace(".",sep);
}
/* domínio do gráfico: vista + intervalos manuais + clamp do log */
function domainFor(view,pw,ph,cfg){
  cfg=cfg||{};
  var s=view.scale;
  var d={x0:view.cx-pw/2/s,x1:view.cx+pw/2/s,
         y0:view.cy-ph/2/s,y1:view.cy+ph/2/s};
  if (typeof cfg.xmin==="number") d.x0=cfg.xmin;
  if (typeof cfg.xmax==="number") d.x1=cfg.xmax;
  if (typeof cfg.ymin==="number") d.y0=cfg.ymin;
  if (typeof cfg.ymax==="number") d.y1=cfg.ymax;
  if (d.x1<=d.x0) d.x1=d.x0+1;
  if (d.y1<=d.y0) d.y1=d.y0+1;
  if (cfg.logX){
    if (d.x1<=0){ d.x0=0.01; d.x1=100; }
    else if (d.x0<=0) d.x0=d.x1/1000;
    if (d.x1<=d.x0) d.x1=d.x0*100;
  }
  if (cfg.logY){
    if (d.y1<=0){ d.y0=0.01; d.y1=100; }
    else if (d.y0<=0) d.y0=d.y1/1000;
    if (d.y1<=d.y0) d.y1=d.y0*100;
  }
  return d;
}
function ticksFor(min,max,isLog,stepManual,targetStep){
  var major=[],minor=[],step=null;
  if (isLog){
    var e0=Math.ceil(Math.log10(min)-1e-9), e1=Math.floor(Math.log10(max)+1e-9);
    var every=(stepManual&&stepManual>=1)?Math.round(stepManual):1;
    for (var e=e0;e<=e1;e++){
      if (every>1&&((e%every)+every)%every!==0) continue;
      major.push(Math.pow(10,e));
    }
    for (var k=Math.floor(Math.log10(min));k<=Math.floor(Math.log10(max));k++)
      for (var m=2;m<=9;m++){
        var v=m*Math.pow(10,k);
        if (v>min&&v<max) minor.push(v);
      }
    return {major:major,minor:minor,step:null};
  }
  step=(stepManual&&stepManual>0)?stepManual:niceStep(targetStep);
  var start=Math.ceil(min/step-1e-9)*step;
  for (var t=start;t<=max+step*1e-9;t+=step){
    major.push(Math.abs(t)<step*1e-9?0:t);
    if (major.length>400) break;
  }
  return {major:major,minor:minor,step:step};
}
/* nome do eixo + unidade: "Tempo (s)", variável em itálico se pedido */
function drawAxisName(c,name,unit,x,y,align,baseline,opts){
  if (!name&&!unit) return;
  var size=opts.fontAxis, stack=fontStack(opts.fontFamily);
  var nameFont=(opts.axisItalic?"italic ":"")+"600 "+size+"px "+stack;
  var unitFont="500 "+size+"px "+stack;
  var unitText=unit?(" ("+unit+")"):"";
  c.save();
  c.translate(x,y);
  if (opts.rotate) c.rotate(opts.rotate);
  c.font=nameFont;
  var wName=name?c.measureText(name).width:0;
  c.font=unitFont;
  var wUnit=unitText?c.measureText(unitText).width:0;
  var total=wName+wUnit;
  var startX=align==="center"?-total/2:align==="right"?-total:0;
  c.textAlign="left"; c.textBaseline=baseline;
  c.fillStyle=opts.color;
  c.lineWidth=Math.max(2,3.5*opts.u); c.strokeStyle=opts.halo; c.lineJoin="round";
  if (name){
    c.font=nameFont;
    c.strokeText(name,startX,0); c.fillText(name,startX,0);
  }
  if (unitText){
    c.font=unitFont;
    c.strokeText(unitText,startX+wName,0); c.fillText(unitText,startX+wName,0);
  }
  c.restore();
}
function mainOpts(W,H){
  return {ox:0,oy:0,pw:W,ph:H,view:state.view2,view3:state.view3,pal:mainPalette(),
    showGrid:state.showGrid,gridI:0.58,showAxes:true,showNotable:state.showNotable,
    u:1,fontTick:11,fontAxis:14,axisX:"",axisY:"",axisZ:"",
    fontFamily:"sans",axisStyle:"cross",tickDir:"none",tickLen:5,
    gridMode:state.showGrid?"both":"off",gridStyle:"solid",
    logX:false,logY:false,numCfg:{numFormat:"auto",decimalSep:",",decimals:null},
    axisItalic:true,unitX:"",unitY:"",unitZ:"",paletteMode:"current",
    annotations:[],isExport:false,padL:0,padR:0,padT:0,padB:0};
}
function render2d(c,W,H,interactive,o){
  o=o||mainOpts(W,H);
  var pw=o.pw, ph=o.ph, u=o.u, pal=o.pal;
  var axisStyle=o.axisStyle||"cross";
  if ((o.logX||o.logY)&&axisStyle==="cross") axisStyle="article";
  var tickDir=o.tickDir||"none";
  var tickLen=(typeof o.tickLen==="number"?o.tickLen:5)*u;
  var gridMode=o.showGrid===false?"off":(o.gridMode||"both");
  var d=domainFor(o.view,pw,ph,o);
  var lx0=o.logX?Math.log10(d.x0):0, lx1=o.logX?Math.log10(d.x1):0;
  var ly0=o.logY?Math.log10(d.y0):0, ly1=o.logY?Math.log10(d.y1):0;
  function px(x){
    if (o.logX){ if (x<=0) return NaN; return (Math.log10(x)-lx0)/(lx1-lx0)*pw; }
    return (x-d.x0)/(d.x1-d.x0)*pw;
  }
  function py(y){
    if (o.logY){ if (y<=0) return NaN; return ph-(Math.log10(y)-ly0)/(ly1-ly0)*ph; }
    return ph-(y-d.y0)/(d.y1-d.y0)*ph;
  }
  function invX(X){
    if (o.logX) return Math.pow(10,lx0+(X/pw)*(lx1-lx0));
    return d.x0+(X/pw)*(d.x1-d.x0);
  }
  var xTicks=ticksFor(d.x0,d.x1,o.logX,o.stepX,(d.x1-d.x0)*64*u/pw);
  var yTicks=ticksFor(d.y0,d.y1,o.logY,o.stepY,(d.y1-d.y0)*64*u/ph);
  var visible=exprs().filter(function(e){return e.visible&&e.ast;});
  var styleById={};
  visible.forEach(function(e,i){ styleById[e.id]=effectiveStyle(e,i,o.paletteMode); });

  c.save();
  c.translate(o.ox,o.oy);
  c.beginPath();
  c.rect(-(o.padL||0),-(o.padT||0),pw+(o.padL||0)+(o.padR||0),ph+(o.padT||0)+(o.padB||0));
  c.clip();

  /* grade */
  if (gridMode!=="off"&&o.gridI>0){
    c.save();
    c.beginPath(); c.rect(0,0,pw,ph); c.clip();
    var gDash=o.gridStyle==="dashed"?[7*u,6*u]:o.gridStyle==="dotted"?[0.1,5*u]:[];
    function gridLines(vals,isX,alpha){
      c.strokeStyle="rgba("+pal.gridRGB+","+alpha.toFixed(3)+")";
      c.lineWidth=Math.max(0.6,u);
      c.setLineDash(gDash);
      c.beginPath();
      vals.forEach(function(v){
        if (isX){ var X=Math.round(px(v))+.5; if (isFinite(X)){c.moveTo(X,0);c.lineTo(X,ph);} }
        else { var Y=Math.round(py(v))+.5; if (isFinite(Y)){c.moveTo(0,Y);c.lineTo(pw,Y);} }
      });
      c.stroke(); c.setLineDash([]);
    }
    /* linhas menores */
    if (o.logX&&gridMode!=="horizontal") gridLines(xTicks.minor,true,o.gridI*0.18);
    if (o.logY&&gridMode!=="vertical") gridLines(yTicks.minor,false,o.gridI*0.18);
    if (!o.logX&&xTicks.step&&gridMode!=="horizontal"){
      var minorX=[], ms=xTicks.step/5;
      if (ms/(d.x1-d.x0)*pw>=9*u)
        for (var gx=Math.ceil(d.x0/ms)*ms;gx<=d.x1;gx+=ms) minorX.push(gx);
      gridLines(minorX,true,o.gridI*0.26);
    }
    if (!o.logY&&yTicks.step&&gridMode!=="vertical"){
      var minorY=[], msy=yTicks.step/5;
      if (msy/(d.y1-d.y0)*ph>=9*u)
        for (var gy=Math.ceil(d.y0/msy)*msy;gy<=d.y1;gy+=msy) minorY.push(gy);
      gridLines(minorY,false,o.gridI*0.26);
    }
    if (gridMode!=="horizontal") gridLines(xTicks.major,true,o.gridI*0.44);
    if (gridMode!=="vertical") gridLines(yTicks.major,false,o.gridI*0.44);
    c.restore();
  }

  /* amostragem das curvas (segmentos + Y por coluna) */
  var sampleStep=Math.max(1,Math.round(pw/1100));
  var sampled={};
  visible.forEach(function(e){
    var segments=[], seg=[], colY={};
    var prevY=null;
    for (var Xp=0;Xp<=pw;Xp+=sampleStep){
      var x=invX(Xp);
      var y=evalAst(e.ast,envFor(x,0));
      var Yp=isFinite(y)?py(y):NaN;
      if (!isFinite(Yp)){
        if (seg.length>1) segments.push(seg);
        seg=[]; prevY=null; continue;
      }
      if (prevY!==null&&Math.abs(Yp-prevY)>ph*1.2){
        if (seg.length>1) segments.push(seg);
        seg=[];
      }
      if (Yp<-ph||Yp>2*ph){
        seg.push([Xp,Math.max(-ph,Math.min(2*ph,Yp))]);
        colY[Xp]=Math.max(-ph,Math.min(2*ph,Yp));
        if (seg.length>1) segments.push(seg);
        seg=[]; prevY=Yp; continue;
      }
      seg.push([Xp,Yp]); colY[Xp]=Yp; prevY=Yp;
    }
    if (seg.length>1) segments.push(seg);
    sampled[e.id]={segments:segments,colY:colY};
  });

  c.save();
  c.beginPath(); c.rect(0,0,pw,ph); c.clip();

  /* área entre duas curvas */
  if (o.isExport&&o.fillBetween&&o.fillBetween.aId&&o.fillBetween.bId&&
      sampled[o.fillBetween.aId]&&sampled[o.fillBetween.bId]&&!o.onlyId){
    var colA=sampled[o.fillBetween.aId].colY, colB=sampled[o.fillBetween.bId].colY;
    var aExpr=findExpr(o.fillBetween.aId);
    var aStyle=aExpr?styleById[aExpr.id]:null;
    c.save();
    c.globalAlpha=(typeof o.fillBetween.alpha==="number"?o.fillBetween.alpha:0.22);
    c.fillStyle=aStyle?aStyle.color:"#6366f1";
    var run=[];
    function flushRun(){
      if (run.length<2){ run=[]; return; }
      c.beginPath();
      run.forEach(function(p,i){ i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]); });
      for (var i=run.length-1;i>=0;i--) c.lineTo(run[i][0],run[i][2]);
      c.closePath(); c.fill();
      run=[];
    }
    for (var Xb=0;Xb<=pw;Xb+=sampleStep){
      if (typeof colA[Xb]==="number"&&typeof colB[Xb]==="number")
        run.push([Xb,colA[Xb],colB[Xb]]);
      else flushRun();
    }
    flushRun();
    c.restore();
  }

  var notables=[];
  visible.forEach(function(e){
    if (o.onlyId&&e.id!==o.onlyId) return;
    var st=styleById[e.id];
    var data=sampled[e.id];
    /* área sob a curva até y=0 */
    if (o.isExport&&e.fillUnder){
      var baseY=o.logY?ph:Math.max(0,Math.min(ph,py(0)));
      c.save();
      c.globalAlpha=(typeof e.fillAlpha==="number"?e.fillAlpha:0.22);
      c.fillStyle=st.color;
      data.segments.forEach(function(seg){
        c.beginPath();
        seg.forEach(function(p,i){ i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]); });
        c.lineTo(seg[seg.length-1][0],baseY);
        c.lineTo(seg[0][0],baseY);
        c.closePath(); c.fill();
      });
      c.restore();
    }
    var wPx=Math.max(0.7,(e.width||2.4)*u);
    c.strokeStyle=st.color; c.lineWidth=wPx;
    c.lineJoin="round"; c.lineCap="round";
    c.setLineDash(dashPattern(st.dash,u,wPx));
    c.beginPath();
    data.segments.forEach(function(seg){
      seg.forEach(function(p,i){ i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]); });
    });
    c.stroke();
    c.setLineDash([]);
    /* marcadores e barras de erro */
    var hasErr=o.isExport&&e.errMode&&e.errMode!=="none"&&
      typeof e.errValue==="number"&&e.errValue>0;
    if ((st.marker&&st.marker!=="none")||hasErr){
      var spacing=Math.max(10,(e.markerSpacing||64)*u);
      var mSize=Math.max(1.6,(e.markerSize||5)*u);
      var prevMy=null;
      for (var Mx=spacing*0.5;Mx<=pw;Mx+=spacing){
        var mx=invX(Mx);
        var my=evalAst(e.ast,envFor(mx,0));
        if (!isFinite(my)){ prevMy=null; continue; }
        var My=py(my);
        if (!isFinite(My)||My<-mSize*2||My>ph+mSize*2){ prevMy=My; continue; }
        if (prevMy!==null&&Math.abs(My-prevMy)>ph*1.2){ prevMy=My; continue; }
        if (hasErr){
          var err=e.errMode==="pct"?Math.abs(my)*e.errValue/100:e.errValue;
          var yTop=py(my+err), yBot=py(my-err);
          if (!isFinite(yTop)) yTop=0;
          if (!isFinite(yBot)) yBot=ph;
          yTop=Math.max(-4,Math.min(ph+4,yTop));
          yBot=Math.max(-4,Math.min(ph+4,yBot));
          var cap=Math.max(3*u,mSize*0.9);
          c.strokeStyle=st.color;
          c.lineWidth=Math.max(0.8,wPx*0.7); c.lineCap="round";
          c.beginPath();
          c.moveTo(Mx,yTop); c.lineTo(Mx,yBot);
          c.moveTo(Mx-cap,yTop); c.lineTo(Mx+cap,yTop);
          c.moveTo(Mx-cap,yBot); c.lineTo(Mx+cap,yBot);
          c.stroke();
        }
        if (st.marker&&st.marker!=="none")
          drawMarker(c,st.marker,Mx,My,mSize,st.color,pal.halo);
        prevMy=My;
      }
    }
    if (o.showNotable) notables=notables.concat(findNotables(e,d.x0,d.x1)
      .map(function(p){ p.color=st.color; return p; }));
  });
  if (interactive) state._notables=notables;
  if (o.showNotable) notables.forEach(function(p){
    var X=px(p.x), Y=py(p.y);
    if (!isFinite(X)||!isFinite(Y)||X<-10||X>pw+10||Y<-10||Y>ph+10) return;
    c.beginPath(); c.arc(X,Y,Math.max(2,4.2*u),0,Math.PI*2);
    c.fillStyle=p.color; c.fill();
    c.lineWidth=Math.max(1,1.8*u); c.strokeStyle=pal.halo; c.stroke();
  });
  c.restore(); /* fim do clip das curvas */

  /* eixos e ticks */
  var originPx=px(0), originPy=py(0);
  var tickOut=(tickDir==="out"||tickDir==="both")?tickLen:0;
  var tickIn=(tickDir==="in"||tickDir==="both")?tickLen:0;
  if (o.showAxes){
    c.strokeStyle=pal.axis; c.lineWidth=Math.max(1,1.2*u); c.lineCap="butt";
    c.beginPath();
    if (axisStyle==="box"){
      c.rect(0.5,0.5,Math.max(1,pw-1),Math.max(1,ph-1));
    } else if (axisStyle==="article"){
      c.moveTo(0,ph-0.5); c.lineTo(pw,ph-0.5);
      c.moveTo(0.5,0); c.lineTo(0.5,ph);
    } else {
      if (isFinite(originPy)&&originPy>=-1&&originPy<=ph+1){
        var ay=Math.min(Math.max(Math.round(originPy)+.5,.5),ph-.5);
        c.moveTo(0,ay); c.lineTo(pw,ay);
      }
      if (isFinite(originPx)&&originPx>=-1&&originPx<=pw+1){
        var ax=Math.min(Math.max(Math.round(originPx)+.5,.5),pw-.5);
        c.moveTo(ax,0); c.lineTo(ax,ph);
      }
    }
    c.stroke();
    if (tickDir!=="none"){
      c.beginPath();
      xTicks.major.forEach(function(v){
        var X=px(v); if (!isFinite(X)||X<0||X>pw) return;
        var baseY=axisStyle==="cross"?originPy:ph;
        if (!isFinite(baseY)) return;
        c.moveTo(X,baseY-tickIn); c.lineTo(X,baseY+tickOut);
        if (axisStyle==="box"){ c.moveTo(X,tickIn); c.lineTo(X,-tickOut); }
      });
      xTicks.minor.forEach(function(v){
        var X=px(v); if (!isFinite(X)||X<0||X>pw) return;
        var baseY=axisStyle==="cross"?originPy:ph;
        if (!isFinite(baseY)) return;
        c.moveTo(X,baseY-tickIn*0.55); c.lineTo(X,baseY+tickOut*0.55);
      });
      yTicks.major.forEach(function(v){
        var Y=py(v); if (!isFinite(Y)||Y<0||Y>ph) return;
        var baseX=axisStyle==="cross"?originPx:0;
        if (!isFinite(baseX)) return;
        c.moveTo(baseX-tickOut,Y); c.lineTo(baseX+tickIn,Y);
        if (axisStyle==="box"){ c.moveTo(pw-tickIn,Y); c.lineTo(pw+tickOut,Y); }
      });
      yTicks.minor.forEach(function(v){
        var Y=py(v); if (!isFinite(Y)||Y<0||Y>ph) return;
        var baseX=axisStyle==="cross"?originPx:0;
        if (!isFinite(baseX)) return;
        c.moveTo(baseX-tickOut*0.55,Y); c.lineTo(baseX+tickIn*0.55,Y);
      });
      c.stroke();
    }
  }

  /* números dos eixos */
  c.fillStyle=pal.label;
  c.font=o.fontTick+"px "+fontStack(o.fontFamily);
  c.lineWidth=Math.max(2,3*u); c.strokeStyle=pal.halo; c.lineJoin="round";
  if (axisStyle==="cross"){
    var xLabelsAbove=originPy>ph-26*u;
    var axisYPos=Math.min(Math.max(originPy,14*u),ph-6*u);
    c.textAlign="center"; c.textBaseline=xLabelsAbove?"bottom":"top";
    xTicks.major.forEach(function(v){
      if (v===0) return;
      var label=fmtNumExp(v,xTicks.step,o.numCfg);
      var ly=xLabelsAbove?axisYPos-5*u:axisYPos+5*u;
      c.strokeText(label,px(v),ly); c.fillText(label,px(v),ly);
    });
    var yLabelsRight=originPx<44*u;
    var axisXPos=Math.min(Math.max(originPx,0),pw);
    c.textAlign=yLabelsRight?"left":"right"; c.textBaseline="middle";
    yTicks.major.forEach(function(v){
      if (v===0) return;
      var label=fmtNumExp(v,yTicks.step,o.numCfg);
      var lx=yLabelsRight?axisXPos+7*u:axisXPos-7*u;
      c.strokeText(label,lx,py(v)); c.fillText(label,lx,py(v));
    });
    if (isFinite(originPx)&&isFinite(originPy)&&
        originPx>=0&&originPx<=pw&&originPy>=0&&originPy<=ph){
      c.textAlign=yLabelsRight?"left":"right";
      c.textBaseline=xLabelsAbove?"bottom":"top";
      var zx=originPx+(yLabelsRight?6*u:-6*u);
      var zy=originPy+(xLabelsAbove?-5*u:5*u);
      c.strokeText("0",zx,zy); c.fillText("0",zx,zy);
    }
  } else {
    c.textAlign="center"; c.textBaseline="top";
    xTicks.major.forEach(function(v){
      var label=fmtNumExp(v,xTicks.step,o.numCfg);
      var ly=ph+tickOut+4*u;
      c.strokeText(label,px(v),ly); c.fillText(label,px(v),ly);
    });
    c.textAlign="right"; c.textBaseline="middle";
    yTicks.major.forEach(function(v){
      var label=fmtNumExp(v,yTicks.step,o.numCfg);
      var lx=-tickOut-6*u;
      c.strokeText(label,lx,py(v)); c.fillText(label,lx,py(v));
    });
  }

  /* nomes dos eixos */
  var nameOpts={fontAxis:o.fontAxis,fontFamily:o.fontFamily,
    axisItalic:o.axisItalic!==false,color:pal.text,halo:pal.halo,u:u};
  if (axisStyle==="cross"){
    if (o.axisX||o.unitX){
      var lx,ly,align,base;
      if (o.showAxes&&isFinite(originPy)&&originPy>=0&&originPy<=ph){
        if (originPx>pw*0.72){ lx=10*u; align="left"; }
        else { lx=pw-10*u; align="right"; }
        var nameAbove=originPy>=30*u;
        var xAbove=originPy>ph-26*u;
        var nameOff=(nameAbove===xAbove)?28*u:10*u;
        if (nameAbove){ ly=originPy-nameOff; base="bottom"; }
        else { ly=originPy+nameOff; base="top"; }
      } else { lx=pw/2; ly=ph-8*u; align="center"; base="bottom"; }
      drawAxisName(c,o.axisX,o.unitX,lx,ly,align,base,nameOpts);
    }
    if (o.axisY||o.unitY){
      var lx2,ly2,align2,base2;
      if (o.showAxes&&isFinite(originPx)&&originPx>=0&&originPx<=pw){
        var nameRight=originPx<=pw-44*u;
        var yRight=originPx<44*u;
        var nameOff2=(nameRight===yRight)?38*u:10*u;
        if (nameRight){ lx2=originPx+nameOff2; align2="left"; }
        else { lx2=originPx-nameOff2; align2="right"; }
        if (originPy<ph*0.28){ ly2=ph-8*u; base2="bottom"; }
        else { ly2=8*u; base2="top"; }
      } else { lx2=10*u; ly2=8*u; align2="left"; base2="top"; }
      drawAxisName(c,o.axisY,o.unitY,lx2,ly2,align2,base2,nameOpts);
    }
  } else {
    if (o.axisX||o.unitX)
      drawAxisName(c,o.axisX,o.unitX,pw/2,
        ph+tickOut+4*u+o.fontTick*1.25,"center","top",nameOpts);
    if (o.axisY||o.unitY){
      var rotOpts={fontAxis:o.fontAxis,fontFamily:o.fontFamily,
        axisItalic:o.axisItalic!==false,color:pal.text,halo:pal.halo,u:u,
        rotate:-Math.PI/2};
      /* largura aproximada dos números para afastar o nome */
      var labelW=o.fontTick*3.4;
      drawAxisName(c,o.axisY,o.unitY,
        -(tickOut+6*u+labelW+o.fontAxis*0.75),ph/2,"center","middle",rotOpts);
    }
  }

  /* anotações (só exportação 2D) */
  if (o.isExport&&o.annotations&&o.annotations.length&&!o.onlyId){
    var annFont="500 "+o.fontTick+"px "+fontStack(o.fontFamily);
    o.annotations.forEach(function(an){
      if (an.type==="vline"||an.type==="hline"){
        var isV=an.type==="vline";
        var pos=isV?px(an.value):py(an.value);
        if (!isFinite(pos)) return;
        c.save();
        c.strokeStyle=pal.axis; c.lineWidth=Math.max(0.9,1.1*u);
        c.setLineDash([8*u,6*u]);
        c.beginPath();
        if (isV){ c.moveTo(pos,0); c.lineTo(pos,ph); }
        else { c.moveTo(0,pos); c.lineTo(pw,pos); }
        c.stroke(); c.setLineDash([]);
        if (an.text){
          c.font=annFont; c.fillStyle=pal.text;
          c.lineWidth=Math.max(2,3*u); c.strokeStyle=pal.halo; c.lineJoin="round";
          if (isV){
            c.textAlign=pos>pw-70*u?"right":"left"; c.textBaseline="top";
            var tx=pos+(pos>pw-70*u?-6*u:6*u);
            c.strokeText(an.text,tx,6*u); c.fillText(an.text,tx,6*u);
          } else {
            c.textAlign="right"; c.textBaseline=pos<30*u?"top":"bottom";
            var ty=pos+(pos<30*u?6*u:-6*u);
            c.strokeText(an.text,pw-6*u,ty); c.fillText(an.text,pw-6*u,ty);
          }
        }
        c.restore();
        return;
      }
      var txp=px(an.x), typ=py(an.y);
      if (!isFinite(txp)||!isFinite(typ)) return;
      c.save();
      c.font=annFont;
      var tw=c.measureText(an.text||"").width;
      if (an.type==="arrow"){
        var axp=px(an.tx), ayp=py(an.ty);
        if (isFinite(axp)&&isFinite(ayp)){
          c.strokeStyle=pal.text; c.lineWidth=Math.max(0.9,1.2*u);
          c.lineCap="round"; c.lineJoin="round";
          c.beginPath(); c.moveTo(txp,typ); c.lineTo(axp,ayp); c.stroke();
          var ang=Math.atan2(ayp-typ,axp-txp), ah=9*u;
          c.beginPath();
          c.moveTo(axp,ayp);
          c.lineTo(axp-ah*Math.cos(ang-0.42),ayp-ah*Math.sin(ang-0.42));
          c.moveTo(axp,ayp);
          c.lineTo(axp-ah*Math.cos(ang+0.42),ayp-ah*Math.sin(ang+0.42));
          c.stroke();
        }
      }
      c.fillStyle=pal.text; c.textAlign="center"; c.textBaseline="middle";
      c.lineWidth=Math.max(2,3.5*u); c.strokeStyle=pal.halo; c.lineJoin="round";
      if (an.text){ c.strokeText(an.text,txp,typ); c.fillText(an.text,txp,typ); }
      if (o.annBoxes)
        o.annBoxes.push({id:an.id,
          x:o.ox+txp-tw/2-8*u,y:o.oy+typ-o.fontTick*0.85,
          w:tw+16*u,h:o.fontTick*1.7});
      c.restore();
    });
  }

  if (o.panelLetter){
    c.font="700 "+o.fontAxis+"px "+fontStack(o.fontFamily);
    c.fillStyle=pal.text; c.textAlign="left"; c.textBaseline="top";
    c.lineWidth=Math.max(2,3.5*u); c.strokeStyle=pal.halo; c.lineJoin="round";
    c.strokeText(o.panelLetter,9*u,7*u);
    c.fillText(o.panelLetter,9*u,7*u);
  }

  var label=null;
  if (interactive&&state.pinned) label=state.pinned;
  else if (interactive&&state.hover) label=state.hover;
  if (label){
    var LX=px(label.x), LY=py(label.y);
    c.beginPath(); c.arc(LX,LY,5,0,Math.PI*2);
    c.fillStyle=label.color; c.fill();
    c.lineWidth=2; c.strokeStyle=pal.halo; c.stroke();
    var text=(label.kind?label.kind+" · ":"")+"("+fmt(label.x)+", "+fmt(label.y)+")";
    c.font='600 12px "JetBrains Mono", ui-monospace, monospace';
    var tw2=c.measureText(text).width;
    var bx=Math.min(Math.max(LX-tw2/2-9,6),pw-tw2-24);
    var by=LY-38; if (by<6) by=LY+16;
    c.beginPath();
    if (c.roundRect) c.roundRect(bx,by,tw2+18,24,8); else c.rect(bx,by,tw2+18,24);
    c.fillStyle=pal.card; c.fill();
    c.strokeStyle=label.color; c.lineWidth=1.2; c.stroke();
    c.fillStyle=pal.text; c.textAlign="center"; c.textBaseline="middle";
    c.fillText(text,bx+(tw2+18)/2,by+12.5);
  }
  c.restore();
}
/* raízes e extremos no intervalo visível */
function findNotables(e, x0, x1){
  var out = [], N = 720, dx = (x1-x0)/N;
  function f(x){ return evalAst(e.ast, envFor(x,0)); }
  var xs=[], ys=[];
  for (var i=0;i<=N;i++){ xs.push(x0+i*dx); ys.push(f(x0+i*dx)); }
  for (i=0;i<N;i++){
    var a=xs[i], b=xs[i+1], fa=ys[i], fb=ys[i+1];
    if (isFinite(fa) && isFinite(fb) && fa!==0 && fa*fb<0){
      var lo=a, hi=b, flo=fa;
      for (var k=0;k<60;k++){
        var mid=(lo+hi)/2, fm=f(mid);
        if (!isFinite(fm)) break;
        if (flo*fm<=0) hi=mid; else { lo=mid; flo=fm; }
      }
      var root=(lo+hi)/2;
      /* descarta assíntota disfarçada de raiz (ex.: tan, 1/x) */
      if (Math.abs(f(root))<1e-3 || Math.abs(f(root-dx*0.01))<1)
        out.push({x:root,y:0,kind:"raiz",color:e.color,exprId:e.id});
    }
    if (fa===0 && i>0 && isFinite(ys[i-1]) && ys[i-1]!==0)
      out.push({x:a,y:0,kind:"raiz",color:e.color,exprId:e.id});
  }
  /* extremos: mudança de sinal da derivada numérica */
  var h = dx*0.5, prevD = null, prevX = null;
  for (i=1;i<N;i++){
    var x=xs[i];
    var d=(f(x+h)-f(x-h))/(2*h);
    if (!isFinite(d) || !isFinite(ys[i])){ prevD=null; continue; }
    if (prevD!==null && prevD!==0 && prevD*d<0){
      var kind = prevD>0 ? "máximo" : "mínimo";
      var lo2=prevX, hi2=x, sign = kind==="máximo" ? 1 : -1;
      for (var g=0;g<50;g++){
        var m1=lo2+(hi2-lo2)*0.382, m2=lo2+(hi2-lo2)*0.618;
        if (sign*f(m1) < sign*f(m2)) lo2=m1; else hi2=m2;
      }
      var ex=(lo2+hi2)/2, ey=f(ex);
      if (isFinite(ey) && Math.abs(ey)<1e6)
        out.push({x:ex,y:ey,kind:kind,color:e.color,exprId:e.id});
    }
    prevD=d; prevX=x;
  }
  /* remove duplicados próximos */
  out.sort(function(p,q){return p.x-q.x;});
  return out.filter(function(p,i){
    return i===0 || Math.abs(p.x-out[i-1].x) > dx*1.5 || p.kind!==out[i-1].kind;
  }).slice(0,60);
}

/* ---------- 3D ---------- */
function hexRgb(hex){
  return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)];
}
function mixRgb(a,b,t){
  return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t];
}
function rgba(rgb,alpha){
  return "rgba("+Math.round(rgb[0])+","+Math.round(rgb[1])+","+Math.round(rgb[2])+","+alpha+")";
}
function fitScale3(W,H){ return Math.min(W,H)/(2*state.view3.range*1.5); }
function render3d(c,W,H,o){
  o=o||mainOpts(W,H);
  var pw=o.pw, ph=o.ph, u=o.u, pal=o.pal;
  c.save();
  c.translate(o.ox,o.oy);
  c.beginPath(); c.rect(0,0,pw,ph); c.clip();
  var v=o.view3;
  if (!v.scale) v.scale=fitScale3(pw,ph);
  var R=v.range, zScale=0.62;
  var cosAz=Math.cos(v.az), sinAz=Math.sin(v.az);
  var cosEl=Math.cos(v.el), sinEl=Math.sin(v.el);
  function proj(x,y,z){
    var x1=x*cosAz-y*sinAz;
    var y1=x*sinAz+y*cosAz;
    var y2=y1*cosEl-z*sinEl;
    var z2=y1*sinEl+z*cosEl;
    return {sx:pw/2+x1*v.scale, sy:ph/2-z2*v.scale, depth:y2};
  }
  if (o.showGrid&&o.gridMode!=="off"&&o.gridI>0){
    c.strokeStyle="rgba("+pal.gridRGB+","+(o.gridI*0.30).toFixed(3)+")";
    c.lineWidth=Math.max(0.6,u); c.beginPath();
    for (var g=-Math.floor(R); g<=Math.floor(R); g++){
      var a=proj(g,-R,0), b=proj(g,R,0);
      c.moveTo(a.sx,a.sy); c.lineTo(b.sx,b.sy);
      a=proj(-R,g,0); b=proj(R,g,0);
      c.moveTo(a.sx,a.sy); c.lineTo(b.sx,b.sy);
    }
    c.stroke();
  }
  var N=state.density, quads=[], vertexMarks=[];
  var visible3=exprs().filter(function(e){return e.visible&&e.ast;});
  visible3.forEach(function(e,idx){
    var st=effectiveStyle(e,idx,o.paletteMode);
    var pts=[], zmin=Infinity, zmax=-Infinity;
    for (var j=0;j<=N;j++){
      pts.push([]);
      for (var i=0;i<=N;i++){
        var x=-R+2*R*i/N, y=-R+2*R*j/N;
        var z=evalAst(e.ast,envFor(x,y));
        if (!isFinite(z)) z=NaN;
        else {
          z=Math.max(-9,Math.min(9,z));
          if (z<zmin)zmin=z; if (z>zmax)zmax=z;
        }
        pts[j].push({x:x,y:y,z:z});
      }
    }
    if (!isFinite(zmin)) return;
    var base=hexRgb(st.color);
    var dark=mixRgb(base,[10,15,35],0.62), light=mixRgb(base,[255,255,255],0.28);
    var wPx=Math.max(0.5,(e.width||2.4)*u*0.45);
    for (j=0;j<N;j++) for (i=0;i<N;i++){
      var p00=pts[j][i],p10=pts[j][i+1],p11=pts[j+1][i+1],p01=pts[j+1][i];
      if ([p00,p10,p11,p01].some(function(p){return !isFinite(p.z);})) continue;
      var corners=[p00,p10,p11,p01].map(function(p){return proj(p.x,p.y,p.z*zScale);});
      var depth=(corners[0].depth+corners[1].depth+corners[2].depth+corners[3].depth)/4;
      var zavg=(p00.z+p10.z+p11.z+p01.z)/4;
      var t=zmax>zmin?(zavg-zmin)/(zmax-zmin):0.5;
      quads.push({corners:corners,depth:depth,
                  fill:rgba(mixRgb(dark,light,t),0.9),
                  stroke:rgba(mixRgb(base,[10,15,35],0.35),0.4),
                  wire:rgba(base,0.75),wPx:wPx,dash:st.dash,u:u});
    }
    if (st.marker&&st.marker!=="none"){
      var stride=Math.max(1,Math.round((e.markerSpacing||64)/22));
      for (j=0;j<=N;j+=stride) for (i=0;i<=N;i+=stride){
        var p=pts[j][i];
        if (!isFinite(p.z)) continue;
        var pr=proj(p.x,p.y,p.z*zScale);
        vertexMarks.push({x:pr.sx,y:pr.sy,depth:pr.depth,type:st.marker,
          size:Math.max(1.6,(e.markerSize||5)*u),color:st.color});
      }
    }
  });
  quads.sort(function(a,b){return a.depth-b.depth;});
  quads.forEach(function(q){
    c.beginPath();
    q.corners.forEach(function(p,i){ i?c.lineTo(p.sx,p.sy):c.moveTo(p.sx,p.sy); });
    c.closePath();
    if (state.fillSurface){
      c.fillStyle=q.fill; c.fill();
      c.setLineDash(dashPattern(q.dash,q.u,q.wPx));
      c.strokeStyle=q.stroke; c.lineWidth=q.wPx; c.stroke();
      c.setLineDash([]);
    } else {
      c.setLineDash(dashPattern(q.dash,q.u,q.wPx));
      c.strokeStyle=q.wire; c.lineWidth=Math.max(0.7,q.wPx*1.6); c.stroke();
      c.setLineDash([]);
    }
  });
  vertexMarks.sort(function(a,b){return a.depth-b.depth;});
  vertexMarks.forEach(function(m){
    drawMarker(c,m.type,m.x,m.y,m.size,m.color,pal.halo);
  });
  if (o.showAxes){
    var axes=[
      {to:[R+0.7,0,0],label:o.axisX||"x",unit:o.unitX||"",color:pal.axis3d[0]},
      {to:[0,R+0.7,0],label:o.axisY||"y",unit:o.unitY||"",color:pal.axis3d[1]},
      {to:[0,0,4.6],label:o.axisZ||"z",unit:o.unitZ||"",color:pal.axis3d[2]}
    ];
    var origin=proj(0,0,0);
    axes.forEach(function(ax,ai){
      var end=proj(ax.to[0],ax.to[1],ax.to[2]*(ai===2?zScale:1));
      c.strokeStyle=ax.color; c.lineWidth=Math.max(1,1.6*u); c.beginPath();
      c.moveTo(origin.sx,origin.sy); c.lineTo(end.sx,end.sy); c.stroke();
      c.lineWidth=Math.max(0.8,1.2*u); c.beginPath();
      var len=ai===2?4:Math.floor(R);
      for (var un=1;un<=len;un++){
        var p=ai===0?proj(un,0,0):ai===1?proj(0,un,0):proj(0,0,un*zScale);
        c.moveTo(p.sx-3*u,p.sy); c.lineTo(p.sx+3*u,p.sy);
      }
      c.stroke();
      drawAxisName(c,ax.label,ax.unit,end.sx,end.sy-2*u,"center","middle",
        {fontAxis:Math.max(11,o.fontAxis),fontFamily:o.fontFamily,
         axisItalic:o.axisItalic!==false,color:ax.color,halo:pal.halo,u:u});
    });
  }
  c.restore();
}

/* ---------- interação ---------- */
var pointers = {}, dragMoved = 0, lastPinch = null;
function canvasPos(ev){
  var r = canvas.getBoundingClientRect();
  return {x:ev.clientX-r.left, y:ev.clientY-r.top};
}
function toWorld(px,py){
  var v=state.view2;
  return {x:v.cx+(px-plotW/2)/v.scale, y:v.cy-(py-plotH/2)/v.scale};
}
canvas.addEventListener("pointerdown",function(ev){
  canvas.setPointerCapture(ev.pointerId);
  pointers[ev.pointerId] = canvasPos(ev);
  dragMoved = 0; lastPinch = null;
  canvas.classList.add("dragging");
});
canvas.addEventListener("pointermove",function(ev){
  var pos = canvasPos(ev);
  if (pointers[ev.pointerId]){
    var prev = pointers[ev.pointerId];
    pointers[ev.pointerId] = pos;
    var ids = Object.keys(pointers);
    if (ids.length===2){
      var a=pointers[ids[0]], b=pointers[ids[1]];
      var dist=Math.hypot(a.x-b.x,a.y-b.y);
      var mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
      if (lastPinch) zoomAt(mid.x,mid.y,dist/lastPinch);
      lastPinch = dist; dragMoved += 10;
    } else if (ids.length===1){
      var dx=pos.x-prev.x, dy=pos.y-prev.y;
      dragMoved += Math.abs(dx)+Math.abs(dy);
      if (state.mode==="2d"){
        state.view2.cx -= dx/state.view2.scale;
        state.view2.cy += dy/state.view2.scale;
      } else {
        state.view3.az += dx*0.008;
        state.view3.el = Math.min(1.45,Math.max(0.12,state.view3.el+dy*0.006));
      }
      state.hover = null;
      requestDraw();
    }
    updateCoords(pos);
    return;
  }
  /* hover (sem arrastar) */
  if (state.mode==="2d" && ev.pointerType==="mouse"){
    updateHover(pos);
    updateCoords(pos);
  }
});
function endPointer(ev){
  var wasDrag = dragMoved > 6;
  delete pointers[ev.pointerId];
  if (!Object.keys(pointers).length){
    canvas.classList.remove("dragging");
    lastPinch = null;
    if (!wasDrag && state.mode==="2d") clickNotable(canvasPos(ev));
  }
}
canvas.addEventListener("pointerup",endPointer);
canvas.addEventListener("pointercancel",endPointer);
canvas.addEventListener("pointerleave",function(){
  state.hover = null;
  byId("coords").textContent = "";
  requestDraw();
});
canvas.addEventListener("wheel",function(ev){
  ev.preventDefault();
  var pos = canvasPos(ev);
  zoomAt(pos.x,pos.y,Math.exp(-ev.deltaY*0.0016));
},{passive:false});
function zoomAt(px,py,factor){
  if (state.mode==="2d"){
    var v=state.view2;
    var before=toWorld(px,py);
    v.scale=Math.min(4000,Math.max(4,v.scale*factor));
    var after=toWorld(px,py);
    v.cx += before.x-after.x; v.cy += before.y-after.y;
  } else {
    var v3=state.view3;
    if (!v3.scale) v3.scale=fitScale3(plotW,plotH);
    v3.scale=Math.min(400,Math.max(8,v3.scale*factor));
  }
  requestDraw();
}
function updateHover(pos){
  var w=toWorld(pos.x,pos.y), best=null;
  exprs().forEach(function(e){
    if (!e.visible || !e.ast) return;
    var y=evalAst(e.ast,envFor(w.x,0));
    if (!isFinite(y)) return;
    var py=plotH/2-(y-state.view2.cy)*state.view2.scale;
    var d=Math.abs(py-pos.y);
    if (d<26 && (!best || d<best.d))
      best={d:d,x:w.x,y:y,color:e.color,exprId:e.id};
  });
  state.hover = best;
  requestDraw();
}
function clickNotable(pos){
  var v=state.view2, found=null;
  (state._notables||[]).forEach(function(p){
    var px=(p.x-v.cx)*v.scale+plotW/2, py=plotH/2-(p.y-v.cy)*v.scale;
    if (Math.hypot(px-pos.x,py-pos.y)<16) found=p;
  });
  state.pinned = (found && state.pinned!==found) ? found : null;
  requestDraw();
}
function updateCoords(pos){
  var el=byId("coords");
  if (state.mode==="3d"){ el.textContent=""; return; }
  var w=toWorld(pos.x,pos.y);
  el.textContent="x = "+fmt(w.x)+"   y = "+fmt(w.y);
}

/* =====================================================================
   Janela de exportação: preview fiel ao arquivo final (mesmo renderizador,
   só muda a resolução), controles de estilo por curva, eixos, fundo,
   enquadramento e tamanho.
   ===================================================================== */
var exp = {
  open:false, title:"", axisX:"x", axisY:"y", axisZ:"z",
  unitX:"", unitY:"", unitZ:"", axisItalic:true,
  showLegend:true, legendPos:"tr", legendBorder:true, legendBorderW:1,
  fontFamily:"sans", fontTitlePt:16, fontAxisPt:12, fontTickPt:10, fontLegendPt:10,
  bg:"white", gridMode:"both", gridStyle:"solid", gridI:0.58,
  showAxes:true, showNotable:true,
  axisStyle:"cross", tickDir:"out", tickLen:5,
  logX:false, logY:false,
  xmin:null, xmax:null, ymin:null, ymax:null, stepX:null, stepY:null,
  numFormat:"auto", decimalSep:",", decimals:null,
  paletteMode:"current", journal:"",
  format:"png", sizeMode:"px", widthCm:27.1, heightCm:20.3, dpi:150,
  presetW:1600, presetH:1200, subfig:1,
  margins:{top:0,bottom:22,left:24,right:24},
  annotations:[], fillBetween:{aId:null,bId:null,alpha:0.22},
  quadrant:"all", quadMoved:false,
  view2:{cx:0,cy:0,scale:90},
  view3:{az:-0.65,el:1.02,scale:60,range:5.5},
  _annBoxes:[]
};
var EXPORT_PALETTES = {
  white:{bg:"#ffffff",gridRGB:"100,116,139",axis:"rgba(51,65,85,.85)",
    label:"#475569",text:"#0f172a",card:"#ffffff",halo:"#ffffff",
    legendBg:"rgba(255,255,255,.93)",legendBorder:"rgba(100,116,139,.4)",
    axis3d:["#dc2626","#059669","#2563eb"]},
  dark:{bg:"#0a1120",gridRGB:"100,116,139",axis:"rgba(148,163,184,.85)",
    label:"#94a3b8",text:"#f1f5f9",card:"#0f172a",halo:"#0a1120",
    legendBg:"rgba(15,23,42,.93)",legendBorder:"rgba(100,116,139,.45)",
    axis3d:["#f87171","#34d399","#60a5fa"]},
  transparent:{bg:null,gridRGB:"100,116,139",axis:"rgba(51,65,85,.85)",
    label:"#475569",text:"#0f172a",card:"#ffffff",halo:"rgba(255,255,255,.85)",
    legendBg:"rgba(255,255,255,.85)",legendBorder:"rgba(100,116,139,.4)",
    axis3d:["#dc2626","#059669","#2563eb"]}
};
/* estilos prontos de periódico / modo artigo */
var JOURNAL_STYLES={
  ieee:{label:"IEEE",fontFamily:"serif",fontTitlePt:10,fontAxisPt:9,fontTickPt:8,
    fontLegendPt:8,widthCm:8.9,heightCm:6.7,dpi:600,gridMode:"off",
    axisStyle:"article",tickDir:"in",tickLen:4,legendBorder:true,legendBorderW:0.8,
    decimalSep:".",paletteMode:"current",margins:{top:4,bottom:8,left:8,right:8}},
  nature:{label:"Nature",fontFamily:"sans",fontTitlePt:10,fontAxisPt:8,fontTickPt:7,
    fontLegendPt:7,widthCm:8.9,heightCm:7,dpi:300,gridMode:"off",
    axisStyle:"article",tickDir:"out",tickLen:3.5,legendBorder:false,legendBorderW:0.8,
    decimalSep:".",paletteMode:"okabe",margins:{top:4,bottom:8,left:8,right:8}},
  abnt:{label:"ABNT",fontFamily:"serif",fontTitlePt:12,fontAxisPt:11,fontTickPt:10,
    fontLegendPt:10,widthCm:16,heightCm:11,dpi:300,gridMode:"horizontal",
    gridStyle:"dashed",gridI:0.35,
    axisStyle:"box",tickDir:"out",tickLen:5,legendBorder:true,legendBorderW:0.8,
    decimalSep:",",paletteMode:"current",margins:{top:6,bottom:10,left:10,right:10}},
  artigo:{label:"Artigo",fontFamily:"serif",fontTitlePt:12,fontAxisPt:11,fontTickPt:10,
    fontLegendPt:10,widthCm:12,heightCm:9,dpi:300,gridMode:"off",
    axisStyle:"article",tickDir:"out",tickLen:5,legendBorder:false,legendBorderW:0.8,
    decimalSep:",",paletteMode:"current",margins:{top:6,bottom:10,left:10,right:10}}
};
function cmToPx(cm,dpi){ return Math.round(cm/2.54*dpi); }
function physWidthCm(){ return exp.widthCm; }
function physHeightCm(){ return exp.heightCm; }
function effectiveDpi(){
  return Math.round(exp.presetW/(exp.widthCm/2.54));
}
function fontPx(pt,W){
  var dpiEff=W/(physWidthCm()/2.54);
  return pt*dpiEff/72;
}
/* Cada estilo (IEEE, Nature, ABNT, Artigo e o personalizado, journal="")
   guarda a própria configuração: ao sair de um estilo, um snapshot da
   configuração inteira é guardado; ao voltar, ele é restaurado exatamente
   como estava. Só na primeira vez num estilo os padrões dele são aplicados.
   Os snapshots vivem em localStorage, numa chave própria ao lado da dos
   presets salvos pelo usuário — trocar de estilo nunca mexe nos presets. */
var EXPORT_STYLE_SNAPSHOTS_KEY="paperdash-graficos-export-style-snapshots-v1";
function loadStyleSnapshots(){
  try {
    var raw=store.getItem(EXPORT_STYLE_SNAPSHOTS_KEY);
    var data=raw?JSON.parse(raw):null;
    if (!data||typeof data!=="object") return {active:"",snapshots:{}};
    var snapshots={};
    ["","ieee","nature","abnt","artigo"].forEach(function(k){
      var cfg=data.snapshots&&data.snapshots[k];
      if (cfg&&typeof cfg==="object"&&!Array.isArray(cfg)) snapshots[k]=cfg;
    });
    var active=(typeof data.active==="string"&&snapshots[data.active])?
      data.active:"";
    return {active:active,snapshots:snapshots};
  } catch (e){ return {active:"",snapshots:{}}; }
}
var styleState=loadStyleSnapshots();
var styleSnapshots=styleState.snapshots;
function persistStyleSnapshots(){
  try {
    store.setItem(EXPORT_STYLE_SNAPSHOTS_KEY,
      JSON.stringify({active:exp.journal,snapshots:styleSnapshots}));
  } catch (e){ /* sem armazenamento: os snapshots valem só nesta sessão */ }
}
/* guarda a configuração atual como a do estilo ativo */
function snapshotCurrentStyle(){
  styleSnapshots[exp.journal]=captureExportConfig();
  persistStyleSnapshots();
}
var styleSnapshotTimer=null;
/* ajustes no estilo ativo também são guardados (com atraso curto), para
   sobreviverem a recarregar a página mesmo sem trocar de estilo ou fechar */
function scheduleStyleSnapshot(){
  if (!exp.open) return;
  clearTimeout(styleSnapshotTimer);
  styleSnapshotTimer=setTimeout(function(){
    if (exp.open) snapshotCurrentStyle();
  },500);
}
/* ao recarregar, volta ao estilo que estava ativo, com a configuração dele */
function restoreActiveStyleSnapshot(){
  var cfg=styleSnapshots[styleState.active];
  if (!cfg) return;
  var copy=JSON.parse(JSON.stringify(cfg));
  copy.mode=state.mode; /* restaurar estilo não muda 2D/3D */
  copy.journal=styleState.active;
  applyExportConfig(copy);
}
function applyJournal(name){
  /* clicar no estilo ativo volta ao personalizado (journal="") */
  var target=(name===exp.journal)?"":name;
  if (target&&!JOURNAL_STYLES[target]) return;
  if (target===exp.journal) return;
  /* antes de sair, guarda a configuração do estilo atual: ela não é
     apagada e reaparece ao voltar para ele */
  snapshotCurrentStyle();
  var saved=styleSnapshots[target];
  if (saved){
    var cfg=JSON.parse(JSON.stringify(saved));
    cfg.mode=state.mode; /* trocar de estilo não muda 2D/3D */
    cfg.journal=target;
    applyExportConfig(cfg);
    persistStyleSnapshots();
    toast(target?"Estilo "+JOURNAL_STYLES[target].label+" restaurado."
                :"Estilo personalizado restaurado.");
    return;
  }
  if (!target){
    /* sem snapshot personalizado: mantém a configuração atual, só sai
       do estilo, e ela passa a ser a do personalizado */
    exp.journal="";
    snapshotCurrentStyle();
    syncExportControls();
    requestPreview();
    toast("Estilo personalizado.");
    return;
  }
  var st=JOURNAL_STYLES[target];
  var oldL=exportLayout(exp.presetW,exp.presetH);
  exp.journal=target;
  exp.title="";
  exp.bg="white";
  exp.showLegend=true;
  exp.showNotable=false;
  exp.fontFamily=st.fontFamily;
  exp.fontTitlePt=st.fontTitlePt; exp.fontAxisPt=st.fontAxisPt;
  exp.fontTickPt=st.fontTickPt; exp.fontLegendPt=st.fontLegendPt;
  exp.gridMode=st.gridMode;
  exp.gridStyle=st.gridStyle||"solid";
  if (typeof st.gridI==="number") exp.gridI=st.gridI;
  exp.axisStyle=st.axisStyle; exp.tickDir=st.tickDir; exp.tickLen=st.tickLen;
  exp.legendBorder=st.legendBorder; exp.legendBorderW=st.legendBorderW;
  exp.decimalSep=st.decimalSep; exp.paletteMode=st.paletteMode;
  exp.margins={top:st.margins.top,bottom:st.margins.bottom,
               left:st.margins.left,right:st.margins.right};
  exp.sizeMode="cm";
  exp.widthCm=st.widthCm; exp.heightCm=st.heightCm; exp.dpi=st.dpi;
  exp.presetW=cmToPx(st.widthCm,st.dpi);
  exp.presetH=cmToPx(st.heightCm,st.dpi);
  var newL=exportLayout(exp.presetW,exp.presetH);
  exp.view2.scale*=newL.pw/Math.max(50,oldL.pw);
  exp.view3.scale*=Math.min(newL.pw,newL.ph)/Math.max(50,Math.min(oldL.pw,oldL.ph));
  reframeQuadrantIfActive();
  syncExportControls();
  sizePreview();
  requestPreview();
  /* os padrões recém-aplicados viram a configuração guardada deste estilo */
  snapshotCurrentStyle();
  toast("Estilo "+st.label+" aplicado.");
}
function legendEntries(){
  var prefix=state.mode==="2d"?"y = ":"z = ";
  return exprs().filter(function(e){return e.visible&&e.ast;})
    .map(function(e,i){
      return {expr:e,style:effectiveStyle(e,i,exp.paletteMode),
              label:(e.legendLabel&&e.legendLabel.trim())?e.legendLabel.trim():prefix+e.text};
    });
}
function exportLayout(W,H){
  var u=W/1000;
  var fontLegend=fontPx(exp.fontLegendPt,W);
  var fontTick=fontPx(exp.fontTickPt,W);
  var fontAxis=fontPx(exp.fontAxisPt,W);
  var fontTitle=fontPx(exp.fontTitlePt,W);
  var titleH=exp.title.trim()?fontTitle+20*u:10*u;
  var m=exp.margins;
  var axisStyle=exp.axisStyle;
  if ((exp.logX||exp.logY)&&axisStyle==="cross") axisStyle="article";
  var padL=0,padB=0;
  if (state.mode==="2d"&&axisStyle!=="cross"){
    var tickOut=(exp.tickDir==="out"||exp.tickDir==="both")?exp.tickLen*u:0;
    padL=tickOut+6*u+fontTick*3.4+((exp.axisY||exp.unitY)?fontAxis*1.5:fontAxis*0.4);
    padB=tickOut+4*u+fontTick*1.25+((exp.axisX||exp.unitX)?fontAxis*1.55:fontAxis*0.3);
  }
  var entries=legendEntries();
  var legendOutsideH=0;
  var ox=m.left*u+padL;
  var pw=W-ox-m.right*u;
  if (exp.showLegend&&exp.legendPos==="outside"&&entries.length){
    var rowW=0, rows=1;
    entries.forEach(function(en){
      var w=46*u+en.label.length*fontLegend*0.56+22*u;
      if (rowW>0&&rowW+w>pw){ rows++; rowW=w; } else rowW+=w;
    });
    legendOutsideH=rows*(fontLegend+16*u)+8*u;
  }
  var oy=titleH+m.top*u;
  var ph=H-oy-m.bottom*u-padB-legendOutsideH;
  return {u:u,titleH:titleH,ox:ox,oy:oy,pw:Math.max(60,pw),ph:Math.max(60,ph),
    padL:padL,padB:padB,legendOutsideH:legendOutsideH,
    fontTick:fontTick,fontAxis:fontAxis,fontTitle:fontTitle,fontLegend:fontLegend};
}
function truncateText(c,text,maxW){
  if (c.measureText(text).width<=maxW) return text;
  while (text.length>1&&c.measureText(text+"…").width>maxW)
    text=text.slice(0,-1);
  return text+"…";
}
function drawLegendSample(c,en,x,y,u){
  var e=en.expr, st=en.style;
  var wPx=Math.max(0.8,(e.width||2.4)*u);
  c.strokeStyle=st.color; c.lineWidth=wPx; c.lineCap="round";
  c.setLineDash(dashPattern(st.dash,u,wPx));
  c.beginPath(); c.moveTo(x,y); c.lineTo(x+30*u,y); c.stroke();
  c.setLineDash([]);
  if (st.marker&&st.marker!=="none")
    drawMarker(c,st.marker,x+15*u,y,Math.max(1.8,(e.markerSize||5)*u*0.85),st.color,null);
}
function drawExportLegend(c,W,H,L,pal){
  var entries=legendEntries(), u=L.u;
  if (!entries.length) return;
  c.font="500 "+L.fontLegend+"px "+fontStack(exp.fontFamily);
  c.textBaseline="middle"; c.textAlign="left";
  var rowH=L.fontLegend+13*u;
  if (exp.legendPos==="outside"){
    var widths=entries.map(function(en){
      return 40*u+c.measureText(en.label).width+24*u;
    });
    var rows=[[]], rowW=0, avail=L.pw;
    entries.forEach(function(en,i){
      if (rowW>0&&rowW+widths[i]>avail){ rows.push([]); rowW=0; }
      rows[rows.length-1].push(i); rowW+=widths[i];
    });
    rows.forEach(function(row,r){
      var total=row.reduce(function(a,i){return a+widths[i];},0)-24*u;
      var x=L.ox+(L.pw-total)/2;
      var y=L.oy+L.ph+L.padB+16*u+r*rowH+rowH/2-6*u;
      row.forEach(function(i){
        drawLegendSample(c,entries[i],x,y,u);
        c.fillStyle=pal.text;
        c.font="500 "+L.fontLegend+"px "+fontStack(exp.fontFamily);
        c.textAlign="left"; c.textBaseline="middle";
        c.fillText(entries[i].label,x+40*u,y+1);
        x+=widths[i];
      });
    });
    return;
  }
  var maxText=0;
  entries.forEach(function(en){
    maxText=Math.max(maxText,c.measureText(en.label).width);
  });
  var pad=13*u;
  var boxW=Math.min(L.pw-20*u,pad*2+44*u+maxText);
  var boxH=pad*2+entries.length*rowH-rowH+L.fontLegend+4*u;
  var inset=14*u, bx, by;
  if (exp.legendPos==="tl"){ bx=L.ox+inset; by=L.oy+inset; }
  else if (exp.legendPos==="bl"){ bx=L.ox+inset; by=L.oy+L.ph-inset-boxH; }
  else if (exp.legendPos==="br"){ bx=L.ox+L.pw-inset-boxW; by=L.oy+L.ph-inset-boxH; }
  else { bx=L.ox+L.pw-inset-boxW; by=L.oy+inset; }
  if (exp.legendBorder){
    c.beginPath();
    if (c.roundRect) c.roundRect(bx,by,boxW,boxH,10*u); else c.rect(bx,by,boxW,boxH);
    c.fillStyle=pal.legendBg; c.fill();
    c.strokeStyle=pal.legendBorder;
    c.lineWidth=Math.max(0.5,exp.legendBorderW*u); c.stroke();
  }
  entries.forEach(function(en,i){
    var y=by+pad+L.fontLegend/2+i*rowH;
    drawLegendSample(c,en,bx+pad,y,u);
    c.fillStyle=pal.text;
    c.font="500 "+L.fontLegend+"px "+fontStack(exp.fontFamily);
    c.textAlign="left"; c.textBaseline="middle";
    c.fillText(truncateText(c,en.label,boxW-pad*2-40*u),bx+pad+40*u,y+1);
  });
}
function exportOptsBase(L,pal,ratio){
  return {pal:pal,u:L.u,fontTick:L.fontTick,fontAxis:L.fontAxis,
    fontFamily:exp.fontFamily,axisItalic:exp.axisItalic,
    showGrid:exp.gridMode!=="off",gridMode:exp.gridMode,gridStyle:exp.gridStyle,
    gridI:exp.gridI,showAxes:exp.showAxes,
    showNotable:exp.showNotable&&state.mode==="2d",
    axisStyle:exp.axisStyle,tickDir:exp.tickDir,tickLen:exp.tickLen,
    logX:exp.logX,logY:exp.logY,
    xmin:exp.xmin,xmax:exp.xmax,ymin:exp.ymin,ymax:exp.ymax,
    stepX:exp.stepX,stepY:exp.stepY,
    numCfg:{numFormat:exp.numFormat,decimalSep:exp.decimalSep,decimals:exp.decimals},
    axisX:exp.axisX.trim(),axisY:exp.axisY.trim(),axisZ:exp.axisZ.trim(),
    unitX:exp.unitX.trim(),unitY:exp.unitY.trim(),unitZ:exp.unitZ.trim(),
    paletteMode:exp.paletteMode,isExport:true,
    annotations:exp.annotations,fillBetween:exp.fillBetween,
    view3:{az:exp.view3.az,el:exp.view3.el,range:exp.view3.range,
           scale:exp.view3.scale*ratio}};
}
function renderExport(c,W,H){
  var pal=EXPORT_PALETTES[exp.bg];
  c.clearRect(0,0,W,H);
  if (pal.bg){ c.fillStyle=pal.bg; c.fillRect(0,0,W,H); }
  var L=exportLayout(W,H), ratio=W/exp.presetW;
  exp._annBoxes=[];
  if (exp.title.trim()){
    c.font="700 "+L.fontTitle+"px "+fontStack(exp.fontFamily);
    c.fillStyle=pal.text; c.textAlign="center"; c.textBaseline="middle";
    c.fillText(truncateText(c,exp.title.trim(),W-48*L.u),W/2,L.titleH/2+2*L.u);
  }
  var base=exportOptsBase(L,pal,ratio);
  if (state.mode==="3d"){
    var o3=Object.assign({},base,{ox:L.ox,oy:L.oy,pw:L.pw,ph:L.ph,
      view:{cx:0,cy:0,scale:1}});
    render3d(c,W,H,o3);
  } else if (exp.subfig>1){
    var panels=exp.subfig, cols=2, rows=panels/2;
    var gapX=36*L.u, gapY=34*L.u;
    var cellW=(L.pw+L.padL-gapX*(cols-1))/cols;
    var cellH=(L.ph+L.padB-gapY*(rows-1))/rows;
    var visible=exprs().filter(function(e){return e.visible&&e.ast;});
    var letters=["(a)","(b)","(c)","(d)"];
    /* todos os painéis com o mesmo intervalo da figura única */
    var d0=domainFor({cx:exp.view2.cx,cy:exp.view2.cy,
      scale:exp.view2.scale*ratio},L.pw,L.ph,exp);
    for (var i=0;i<panels;i++){
      if (!visible[i]) continue; // painel sem curva não é desenhado
      var col=i%cols, row=Math.floor(i/cols);
      var cellOx=L.ox-L.padL+col*(cellW+gapX);
      var cellOy=L.oy+row*(cellH+gapY);
      var plotPw=Math.max(50,cellW-L.padL);
      var plotPh=Math.max(50,cellH-L.padB);
      var op=Object.assign({},base,{
        ox:cellOx+L.padL,oy:cellOy,pw:plotPw,ph:plotPh,
        padL:L.padL,padB:L.padB,padR:0,padT:0,
        onlyId:visible[i]?visible[i].id:-1,
        panelLetter:letters[i],
        xmin:d0.x0,xmax:d0.x1,ymin:d0.y0,ymax:d0.y1,
        view:{cx:exp.view2.cx,cy:exp.view2.cy,
              scale:exp.view2.scale*ratio*(plotPw/L.pw)}});
      render2d(c,W,H,false,op);
    }
  } else {
    var o=Object.assign({},base,{ox:L.ox,oy:L.oy,pw:L.pw,ph:L.ph,
      padL:L.padL,padB:L.padB,padR:exp.margins.right*L.u,padT:L.oy,
      annBoxes:exp._annBoxes,
      view:{cx:exp.view2.cx,cy:exp.view2.cy,scale:exp.view2.scale*ratio}});
    render2d(c,W,H,false,o);
  }
  if (exp.showLegend) drawExportLegend(c,W,H,L,pal);
}
function getExpDomain(){
  var L=exportLayout(exp.presetW,exp.presetH);
  return {L:L,d:domainFor(exp.view2,L.pw,L.ph,exp)};
}

/* ---------- gravador vetorial: mesmo desenho vira SVG e PDF ---------- */
function parseColor(str){
  if (!str) return {r:0,g:0,b:0,a:1};
  str=String(str).trim();
  var m=str.match(/^#([0-9a-fA-F]{6})$/);
  if (m) return {r:parseInt(m[1].slice(0,2),16),g:parseInt(m[1].slice(2,4),16),
                 b:parseInt(m[1].slice(4,6),16),a:1};
  m=str.match(/^#([0-9a-fA-F]{3})$/);
  if (m) return {r:parseInt(m[1][0]+m[1][0],16),g:parseInt(m[1][1]+m[1][1],16),
                 b:parseInt(m[1][2]+m[1][2],16),a:1};
  m=str.match(/^rgba?\(([^)]+)\)$/);
  if (m){
    var p=m[1].split(",").map(function(s){return parseFloat(s);});
    return {r:p[0]||0,g:p[1]||0,b:p[2]||0,a:(p.length>3?p[3]:1)};
  }
  if (str==="white") return {r:255,g:255,b:255,a:1};
  if (str==="black") return {r:0,g:0,b:0,a:1};
  if (str==="transparent") return {r:0,g:0,b:0,a:0};
  return {r:0,g:0,b:0,a:1};
}
function colorHex(col){
  function h(v){ v=Math.max(0,Math.min(255,Math.round(v)));
    return (v<16?"0":"")+v.toString(16); }
  return "#"+h(col.r)+h(col.g)+h(col.b);
}
var _measureCtx=null;
function measureWithFont(font,text){
  if (!_measureCtx) _measureCtx=document.createElement("canvas").getContext("2d");
  _measureCtx.font=font;
  return _measureCtx.measureText(text).width;
}
function matMul(m,t){
  return [m[0]*t[0]+m[2]*t[1], m[1]*t[0]+m[3]*t[1],
          m[0]*t[2]+m[2]*t[3], m[1]*t[2]+m[3]*t[3],
          m[0]*t[4]+m[2]*t[5]+m[4], m[1]*t[4]+m[3]*t[5]+m[5]];
}
function createRecorder(W,H){
  var ops=[];
  var state={m:[1,0,0,1,0,0],clip:null};
  var stack=[];
  var rec={ops:ops,W:W,H:H,
    fillStyle:"#000",strokeStyle:"#000",lineWidth:1,lineCap:"butt",
    lineJoin:"miter",font:"10px sans-serif",textAlign:"left",
    textBaseline:"alphabetic",globalAlpha:1,_dash:[]};
  var path=[];
  function pt(x,y){
    var m=state.m;
    return [m[0]*x+m[2]*y+m[4], m[1]*x+m[3]*y+m[5]];
  }
  function snapshot(){
    return {m:state.m.slice(),clip:state.clip,
      fillStyle:rec.fillStyle,strokeStyle:rec.strokeStyle,
      lineWidth:rec.lineWidth,lineCap:rec.lineCap,lineJoin:rec.lineJoin,
      font:rec.font,textAlign:rec.textAlign,textBaseline:rec.textBaseline,
      globalAlpha:rec.globalAlpha,dash:rec._dash.slice()};
  }
  rec.save=function(){ stack.push(snapshot()); };
  rec.restore=function(){
    var s=stack.pop(); if (!s) return;
    state.m=s.m; state.clip=s.clip;
    rec.fillStyle=s.fillStyle; rec.strokeStyle=s.strokeStyle;
    rec.lineWidth=s.lineWidth; rec.lineCap=s.lineCap; rec.lineJoin=s.lineJoin;
    rec.font=s.font; rec.textAlign=s.textAlign; rec.textBaseline=s.textBaseline;
    rec.globalAlpha=s.globalAlpha; rec._dash=s.dash;
  };
  rec.translate=function(x,y){ state.m=matMul(state.m,[1,0,0,1,x,y]); };
  rec.rotate=function(a){
    var cos=Math.cos(a),sin=Math.sin(a);
    state.m=matMul(state.m,[cos,sin,-sin,cos,0,0]);
  };
  rec.scale=function(x,y){ state.m=matMul(state.m,[x,0,0,y,0,0]); };
  rec.setTransform=function(a,b,c2,d,e,f){ state.m=[a,b,c2,d,e,f]; };
  rec.beginPath=function(){ path=[]; };
  rec.moveTo=function(x,y){ var p=pt(x,y); path.push(["M",p[0],p[1]]); };
  rec.lineTo=function(x,y){ var p=pt(x,y); path.push(["L",p[0],p[1]]); };
  rec.closePath=function(){ path.push(["Z"]); };
  rec.rect=function(x,y,w,h){
    rec.moveTo(x,y); rec.lineTo(x+w,y); rec.lineTo(x+w,y+h);
    rec.lineTo(x,y+h); rec.closePath();
  };
  rec.roundRect=function(x,y,w,h,r){
    r=Math.min(r,w/2,h/2);
    rec.moveTo(x+r,y);
    rec.lineTo(x+w-r,y); rec.arc(x+w-r,y+r,r,-Math.PI/2,0);
    rec.lineTo(x+w,y+h-r); rec.arc(x+w-r,y+h-r,r,0,Math.PI/2);
    rec.lineTo(x+r,y+h); rec.arc(x+r,y+h-r,r,Math.PI/2,Math.PI);
    rec.lineTo(x,y+r); rec.arc(x+r,y+r,r,Math.PI,Math.PI*1.5);
    rec.closePath();
  };
  rec.arc=function(x,y,r,a0,a1){
    var steps=Math.max(10,Math.ceil(Math.abs(a1-a0)/0.22));
    for (var i=0;i<=steps;i++){
      var a=a0+(a1-a0)*i/steps;
      var px2=x+Math.cos(a)*r, py2=y+Math.sin(a)*r;
      if (i===0&&!path.length) rec.moveTo(px2,py2);
      else rec.lineTo(px2,py2);
    }
  };
  rec.clip=function(){ state.clip=path.slice(); };
  rec.setLineDash=function(d){ rec._dash=d?d.slice():[]; };
  rec.getLineDash=function(){ return rec._dash.slice(); };
  function pushPath(kind){
    if (!path.length) return;
    ops.push({type:"path",kind:kind,path:path.slice(),
      fill:rec.fillStyle,stroke:rec.strokeStyle,lineWidth:rec.lineWidth,
      lineCap:rec.lineCap,lineJoin:rec.lineJoin,dash:rec._dash.slice(),
      alpha:rec.globalAlpha,clip:state.clip});
  }
  rec.fill=function(){ pushPath("fill"); };
  rec.stroke=function(){ pushPath("stroke"); };
  rec.fillRect=function(x,y,w,h){
    var saved=path; path=[];
    rec.rect(x,y,w,h); pushPath("fill"); path=saved;
  };
  rec.clearRect=function(){};
  rec.measureText=function(text){
    return {width:measureWithFont(rec.font,String(text))};
  };
  function pushText(kind,text,x,y){
    ops.push({type:"text",kind:kind,text:String(text),x:x,y:y,
      m:state.m.slice(),font:rec.font,align:rec.textAlign,
      baseline:rec.textBaseline,fill:rec.fillStyle,stroke:rec.strokeStyle,
      lineWidth:rec.lineWidth,alpha:rec.globalAlpha,clip:state.clip});
  }
  rec.fillText=function(text,x,y){ pushText("fill",text,x,y); };
  rec.strokeText=function(text,x,y){ pushText("stroke",text,x,y); };
  return rec;
}
function parseFont(font){
  var m=String(font).match(/^(italic\s+|oblique\s+)?(?:(\d+|bold|normal)\s+)?([\d.]+)px\s+(.+)$/);
  if (!m) return {italic:false,weight:400,size:12,family:"sans-serif"};
  var w=m[2]==="bold"?700:(m[2]&&/^\d+$/.test(m[2])?+m[2]:400);
  return {italic:!!m[1],weight:w,size:parseFloat(m[3]),family:m[4]};
}
function pathToSvgD(path){
  return path.map(function(cmd){
    if (cmd[0]==="Z") return "Z";
    return cmd[0]+cmd[1].toFixed(2)+" "+cmd[2].toFixed(2);
  }).join("");
}
function renderToRecorder(){
  var rec=createRecorder(exp.presetW,exp.presetH);
  renderExport(rec,exp.presetW,exp.presetH);
  return rec;
}
function buildSVG(){
  var rec=renderToRecorder();
  var W=exp.presetW,H=exp.presetH;
  var clipIds={}, clips=[];
  function clipId(clip){
    if (!clip) return null;
    var key=pathToSvgD(clip);
    if (!(key in clipIds)){
      clipIds[key]="clip"+clips.length;
      clips.push({id:clipIds[key],d:key});
    }
    return clipIds[key];
  }
  var body=rec.ops.map(function(op){
    var cid=clipId(op.clip);
    var clipAttr=cid?' clip-path="url(#'+cid+')"':"";
    if (op.type==="path"){
      var attrs='d="'+pathToSvgD(op.path)+'"'+clipAttr;
      if (op.kind==="fill"){
        var col=parseColor(op.fill);
        attrs+=' fill="'+colorHex(col)+'"';
        var a=col.a*op.alpha;
        if (a<1) attrs+=' fill-opacity="'+a.toFixed(3)+'"';
        attrs+=' stroke="none"';
      } else {
        var scol=parseColor(op.stroke);
        attrs+=' fill="none" stroke="'+colorHex(scol)+'"'+
          ' stroke-width="'+op.lineWidth.toFixed(2)+'"'+
          ' stroke-linecap="'+op.lineCap+'" stroke-linejoin="'+op.lineJoin+'"';
        var sa=scol.a*op.alpha;
        if (sa<1) attrs+=' stroke-opacity="'+sa.toFixed(3)+'"';
        if (op.dash&&op.dash.length)
          attrs+=' stroke-dasharray="'+op.dash.map(function(v){
            return Math.max(0.1,v).toFixed(2);}).join(" ")+'"';
      }
      return "<path "+attrs+"/>";
    }
    var f=parseFont(op.font);
    var m=matMul(op.m,[1,0,0,1,op.x,op.y]);
    var anchor=op.align==="center"?"middle":op.align==="right"?"end":"start";
    var baseline=op.baseline==="middle"?"central":
      op.baseline==="top"?"hanging":"alphabetic";
    var dy=op.baseline==="bottom"?' dy="-0.18em"':"";
    var col2=parseColor(op.kind==="fill"?op.fill:op.stroke);
    var paint=op.kind==="fill"
      ?'fill="'+colorHex(col2)+'"'
      :'fill="none" stroke="'+colorHex(col2)+'" stroke-width="'+
        op.lineWidth.toFixed(2)+'" stroke-linejoin="round"';
    var alpha=col2.a*op.alpha;
    var opAttr=alpha<1?' opacity="'+alpha.toFixed(3)+'"':"";
    return '<text transform="matrix('+m.map(function(v){
        return v.toFixed(4);}).join(" ")+')"'+clipAttr+
      ' font-family="'+esc(f.family.replace(/"/g,"'"))+'"'+
      ' font-size="'+f.size.toFixed(2)+'"'+
      (f.weight>=600?' font-weight="'+f.weight+'"':"")+
      (f.italic?' font-style="italic"':"")+
      ' text-anchor="'+anchor+'" dominant-baseline="'+baseline+'"'+dy+
      " "+paint+opAttr+">"+esc(op.text)+"</text>";
  }).join("\n");
  var defs=clips.length?"<defs>"+clips.map(function(cl){
    return '<clipPath id="'+cl.id+'"><path d="'+cl.d+'"/></clipPath>';
  }).join("")+"</defs>":"";
  var sizeAttrs=exp.sizeMode==="cm"
    ?' width="'+exp.widthCm+'cm" height="'+exp.heightCm+'cm"'
    :' width="'+W+'" height="'+H+'"';
  return '<?xml version="1.0" encoding="UTF-8"?>\n'+
    '<svg xmlns="http://www.w3.org/2000/svg"'+sizeAttrs+
    ' viewBox="0 0 '+W+" "+H+'">\n'+defs+"\n"+body+"\n</svg>\n";
}
/* texto para PDF (WinAnsi): acentos latinos ficam, resto vira equivalente */
function pdfText(str){
  var supMap={"⁰":"0","¹":"1","²":"2","³":"3","⁴":"4","⁵":"5","⁶":"6",
              "⁷":"7","⁸":"8","⁹":"9","⁻":"-"};
  var out="", i=0;
  str=String(str);
  while (i<str.length){
    var ch=str[i];
    if (supMap[ch]!==undefined){
      var sup="";
      while (i<str.length&&supMap[str[i]]!==undefined){ sup+=supMap[str[i]]; i++; }
      out+="^"+sup; continue;
    }
    if (ch==="−"||ch==="–") out+="-";
    else if (ch==="—") out+="--";
    else if (ch==="∞") out+="inf";
    else if (ch==="π") out+="pi";
    else if (ch==="θ") out+="theta";
    else if (ch==="≤") out+="<=";
    else if (ch==="≥") out+=">=";
    else if (ch==="→") out+="->";
    else if (ch==="…") out+="...";
    else if (ch.charCodeAt(0)<=255) out+=ch;
    else out+="?";
    i++;
  }
  return out.replace(/\\/g,"\\\\").replace(/\(/g,"\\(").replace(/\)/g,"\\)");
}
function pdfFontName(family,italic,bold){
  var serif=/Times|Liberation Serif|serif/i.test(family)&&!/sans-serif/i.test(family);
  var mono=/Mono|Courier|monospace/i.test(family);
  if (mono) return "Courier"+(bold&&italic?"-BoldOblique":bold?"-Bold":italic?"-Oblique":"");
  if (serif) return "Times"+(bold&&italic?"-BoldItalic":bold?"-Bold":italic?"-Italic":"-Roman");
  return "Helvetica"+(bold&&italic?"-BoldOblique":bold?"-Bold":italic?"-Oblique":"");
}
function buildPDF(){
  var rec=renderToRecorder();
  var W=exp.presetW,H=exp.presetH;
  var pageW=physWidthCm()/2.54*72, pageH=physHeightCm()/2.54*72;
  var k=pageW/W;
  function X(x){ return (x*k).toFixed(2); }
  function Y(y){ return (pageH-y*k).toFixed(2); }
  var fonts={}, fontList=[];
  function fontRef(name){
    if (!(name in fonts)){ fonts[name]="F"+(fontList.length+1); fontList.push(name); }
    return fonts[name];
  }
  var alphas={}, alphaList=[];
  function alphaRef(a){
    a=Math.round(a*1000)/1000;
    if (a>=1) return null;
    if (!(a in alphas)){ alphas[a]="GS"+(alphaList.length+1); alphaList.push(a); }
    return alphas[a];
  }
  function pathCmds(path){
    return path.map(function(cmd){
      if (cmd[0]==="Z") return "h";
      return X(cmd[1])+" "+Y(cmd[2])+" "+(cmd[0]==="M"?"m":"l");
    }).join("\n");
  }
  var capCode={butt:0,round:1,square:2}, joinCode={miter:0,round:1,bevel:2};
  var content=rec.ops.map(function(op){
    var lines=[];
    if (op.clip) lines.push("q",pathCmds(op.clip),"W n");
    if (op.type==="path"){
      var col=parseColor(op.kind==="fill"?op.fill:op.stroke);
      var gs=alphaRef(col.a*op.alpha);
      if (gs) lines.push("/"+gs+" gs");
      if (op.kind==="fill"){
        lines.push((col.r/255).toFixed(4)+" "+(col.g/255).toFixed(4)+" "+
                   (col.b/255).toFixed(4)+" rg");
        lines.push(pathCmds(op.path),"f");
      } else {
        lines.push((col.r/255).toFixed(4)+" "+(col.g/255).toFixed(4)+" "+
                   (col.b/255).toFixed(4)+" RG");
        lines.push((op.lineWidth*k).toFixed(2)+" w");
        lines.push((capCode[op.lineCap]||0)+" J");
        lines.push((joinCode[op.lineJoin]||0)+" j");
        if (op.dash&&op.dash.length)
          lines.push("["+op.dash.map(function(v){
            return Math.max(0.1,v*k).toFixed(2);}).join(" ")+"] 0 d");
        else lines.push("[] 0 d");
        lines.push(pathCmds(op.path),"S");
      }
    } else {
      var f=parseFont(op.font);
      var col2=parseColor(op.kind==="fill"?op.fill:op.stroke);
      var gs2=alphaRef(col2.a*op.alpha);
      if (gs2) lines.push("/"+gs2+" gs");
      var sizePt=f.size*k;
      var textW=measureWithFont(op.font,op.text);
      var startX=op.x-(op.align==="center"?textW/2:op.align==="right"?textW:0);
      var baseY=op.y+(op.baseline==="top"?f.size*0.8:
        op.baseline==="middle"?f.size*0.35:
        op.baseline==="bottom"?-f.size*0.18:0);
      var m=op.m;
      var px2=m[0]*startX+m[2]*baseY+m[4];
      var py2=m[1]*startX+m[3]*baseY+m[5];
      var ref=fontRef(pdfFontName(f.family,f.italic,f.weight>=600));
      lines.push("BT");
      lines.push("/"+ref+" "+sizePt.toFixed(2)+" Tf");
      if (op.kind==="fill"){
        lines.push((col2.r/255).toFixed(4)+" "+(col2.g/255).toFixed(4)+" "+
                   (col2.b/255).toFixed(4)+" rg");
        lines.push("0 Tr");
      } else {
        lines.push((col2.r/255).toFixed(4)+" "+(col2.g/255).toFixed(4)+" "+
                   (col2.b/255).toFixed(4)+" RG");
        lines.push((op.lineWidth*k).toFixed(2)+" w");
        lines.push("1 Tr");
      }
      lines.push(m[0].toFixed(4)+" "+(-m[1]).toFixed(4)+" "+
                 (-m[2]).toFixed(4)+" "+m[3].toFixed(4)+" "+
                 X(px2)+" "+Y(py2)+" Tm");
      lines.push("("+pdfText(op.text)+") Tj");
      lines.push("ET");
    }
    if (op.clip) lines.push("Q");
    return lines.join("\n");
  }).join("\n");
  var objects=[];
  function addObject(body){ objects.push(body); return objects.length; }
  var contentId=addObject("<< /Length "+content.length+" >>\nstream\n"+content+"\nendstream");
  var fontIds=fontList.map(function(name){
    return addObject("<< /Type /Font /Subtype /Type1 /BaseFont /"+name+
                     " /Encoding /WinAnsiEncoding >>");
  });
  var gsIds=alphaList.map(function(a){
    return addObject("<< /Type /ExtGState /CA "+a+" /ca "+a+" >>");
  });
  var fontDict=fontList.map(function(name,i){
    return "/"+fonts[name]+" "+fontIds[i]+" 0 R";
  }).join(" ");
  var gsDict=alphaList.map(function(a,i){
    return "/"+alphas[a]+" "+gsIds[i]+" 0 R";
  }).join(" ");
  var resources="<< /Font << "+fontDict+" >>"+
    (gsDict?" /ExtGState << "+gsDict+" >>":"")+" >>";
  var pagesId=objects.length+2;
  var pageId=addObject("<< /Type /Page /Parent "+pagesId+" 0 R "+
    "/MediaBox [0 0 "+pageW.toFixed(2)+" "+pageH.toFixed(2)+"] "+
    "/Contents "+contentId+" 0 R /Resources "+resources+" >>");
  addObject("<< /Type /Pages /Kids ["+pageId+" 0 R] /Count 1 >>");
  var catalogId=addObject("<< /Type /Catalog /Pages "+pagesId+" 0 R >>");
  var pdf="%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  var offsets=[];
  objects.forEach(function(body,i){
    offsets.push(pdf.length);
    pdf+=(i+1)+" 0 obj\n"+body+"\nendobj\n";
  });
  var xrefPos=pdf.length;
  pdf+="xref\n0 "+(objects.length+1)+"\n0000000000 65535 f \n";
  offsets.forEach(function(off){
    var s=String(off);
    while (s.length<10) s="0"+s;
    pdf+=s+" 00000 n \n";
  });
  pdf+="trailer\n<< /Size "+(objects.length+1)+" /Root "+catalogId+" 0 R >>\n"+
       "startxref\n"+xrefPos+"\n%%EOF\n";
  var bytes=new Uint8Array(pdf.length);
  for (var i=0;i<pdf.length;i++) bytes[i]=pdf.charCodeAt(i)&0xff;
  return bytes;
}
/* ---------- preview ---------- */
var previewQueued=false;
function requestPreview(){
  if (!exp.open) return;
  scheduleStyleSnapshot();
  refreshPresetActive();
  if (previewQueued) return;
  previewQueued=true;
  requestAnimationFrame(function(){
    previewQueued=false;
    var cv=byId("previewCanvas");
    if (cv.width>10) renderExport(cv.getContext("2d"),cv.width,cv.height);
  });
}
function sizePreview(){
  if (!exp.open) return;
  var frame=byId("previewFrame");
  var checker=byId("previewChecker");
  var cv=byId("previewCanvas");
  var aspect=exp.presetW/exp.presetH;
  var fw=frame.clientWidth, fh=frame.clientHeight;
  if (fw<40||fh<40) return;
  var cssW=Math.min(fw,fh*aspect), cssH=cssW/aspect;
  checker.style.width=Math.round(cssW)+"px";
  checker.style.height=Math.round(cssH)+"px";
  var dpr=Math.min(2,window.devicePixelRatio||1);
  cv.width=Math.max(50,Math.round(cssW*dpr));
  cv.height=Math.max(50,Math.round(cssH*dpr));
  requestPreview();
}
function initExpViewFromMain(){
  var L=exportLayout(exp.presetW,exp.presetH);
  exp.view2={cx:state.view2.cx,cy:state.view2.cy,
    scale:state.view2.scale*Math.min(L.pw/Math.max(50,plotW),
                                     L.ph/Math.max(50,plotH))};
  var s3=state.view3.scale||fitScale3(plotW,plotH);
  exp.view3={az:state.view3.az,el:state.view3.el,range:state.view3.range,
    scale:s3*(Math.min(L.pw,L.ph)/Math.max(50,Math.min(plotW,plotH)))};
}
function recenterExp(){
  var L=exportLayout(exp.presetW,exp.presetH);
  exp.view2={cx:0,cy:0,scale:L.ph/11};
  exp.view3={az:-0.65,el:1.02,range:5.5,
    scale:Math.min(L.pw,L.ph)/(2*5.5*1.5)};
  exp.quadrant="all"; exp.quadMoved=false;
  syncQuadrantUI();
  requestPreview();
}
/* ---------- quadrante ---------- */
var QUAD_SIGNS={1:[1,1],2:[-1,1],3:[-1,-1],4:[1,-1]};
var QUAD_INFO={
  1:{name:"1º quadrante",signs:"x &gt; 0 e y &gt; 0"},
  2:{name:"2º quadrante",signs:"x &lt; 0 e y &gt; 0"},
  3:{name:"3º quadrante",signs:"x &lt; 0 e y &lt; 0"},
  4:{name:"4º quadrante",signs:"x &gt; 0 e y &lt; 0"}
};
/* origem no canto correspondente, eixos nas bordas, escala atual */
function frameQuadrant(){
  var L=exportLayout(exp.presetW,exp.presetH);
  var s=QUAD_SIGNS[exp.quadrant];
  if (!s) return;
  exp.view2.cx=s[0]*(L.pw/2)/exp.view2.scale;
  exp.view2.cy=s[1]*(L.ph/2)/exp.view2.scale;
}
/* título/legenda/fonte/preset mudam a área útil: mantém o canto exato,
   a menos que o usuário já tenha ajustado o enquadramento na mão */
function reframeQuadrantIfActive(){
  if (state.mode==="2d"&&exp.quadrant!=="all"&&!exp.quadMoved)
    frameQuadrant();
}
function syncQuadrantUI(){
  var sec=byId("expQuadrantSec");
  if (!sec) return;
  sec.style.display=state.mode==="2d"?"":"none";
  Array.prototype.forEach.call(sec.querySelectorAll(".quad-cell"),function(b){
    b.setAttribute("aria-pressed",
      +b.getAttribute("data-quad")===exp.quadrant?"true":"false");
  });
  byId("expQuadAll").setAttribute("aria-pressed",
    exp.quadrant==="all"?"true":"false");
}
function setQuadrant(q){
  if (state.mode!=="2d") return;
  var prev=exp.quadrant;
  if (q==="all"){
    /* desfaz o zoom do quadrante, voltando ao alcance anterior */
    if (prev!=="all") exp.view2.scale/=2;
    exp.view2.cx=0; exp.view2.cy=0;
    exp.quadrant="all";
  } else {
    /* o quadrante preenche o quadro: dobra a escala uma única vez,
       mantendo o alcance externo que já estava na tela */
    if (prev==="all") exp.view2.scale*=2;
    exp.quadrant=q;
    frameQuadrant();
  }
  exp.quadMoved=false;
  syncQuadrantUI();
  requestPreview();
}
function markQuadMoved(){
  if (exp.quadrant!=="all"&&!exp.quadMoved){
    exp.quadMoved=true;
    syncQuadrantUI();
  }
}
function zoomExpAt(cssX,cssY,factor){
  var cv=byId("previewCanvas");
  var rect=cv.getBoundingClientRect();
  var k=exp.presetW/Math.max(50,rect.width);
  var L=exportLayout(exp.presetW,exp.presetH);
  if (state.mode==="2d"){
    var info=getExpDomain(), d=info.d;
    var fracX=(cssX*k-L.ox)/L.pw, fracY=(cssY*k-L.oy)/L.ph;
    var manualX=exp.xmin!==null||exp.xmax!==null||exp.logX;
    var manualY=exp.ymin!==null||exp.ymax!==null||exp.logY;
    if (manualX){
      if (exp.logX){
        var lx0=Math.log10(d.x0), lx1=Math.log10(d.x1);
        var lxc=lx0+fracX*(lx1-lx0), lspan=(lx1-lx0)/factor;
        exp.xmin=Math.pow(10,lxc-fracX*lspan);
        exp.xmax=Math.pow(10,lxc+(1-fracX)*lspan);
      } else {
        var xc=d.x0+fracX*(d.x1-d.x0), xspan=(d.x1-d.x0)/factor;
        exp.xmin=xc-fracX*xspan;
        exp.xmax=xc+(1-fracX)*xspan;
      }
    }
    if (manualY){
      if (exp.logY){
        var ly0=Math.log10(d.y0), ly1=Math.log10(d.y1);
        var lyc=ly1-fracY*(ly1-ly0), lyspan=(ly1-ly0)/factor;
        exp.ymax=Math.pow(10,lyc+fracY*lyspan);
        exp.ymin=Math.pow(10,lyc-(1-fracY)*lyspan);
      } else {
        var yc=d.y1-fracY*(d.y1-d.y0), yspan=(d.y1-d.y0)/factor;
        exp.ymax=yc+fracY*yspan;
        exp.ymin=yc-(1-fracY)*yspan;
      }
    }
    if (!manualX||!manualY){
      var pxr=cssX*k-L.ox, pyr=cssY*k-L.oy;
      var wx=exp.view2.cx+(pxr-L.pw/2)/exp.view2.scale;
      var wy=exp.view2.cy-(pyr-L.ph/2)/exp.view2.scale;
      exp.view2.scale=Math.min(6000,Math.max(6,exp.view2.scale*factor));
      if (!manualX) exp.view2.cx=wx-(pxr-L.pw/2)/exp.view2.scale;
      if (!manualY) exp.view2.cy=wy+(pyr-L.ph/2)/exp.view2.scale;
    }
    markQuadMoved();
    if (manualX||manualY) syncExportControls();
  } else {
    exp.view3.scale=Math.min(900,Math.max(10,exp.view3.scale*factor));
  }
  requestPreview();
}

/* ---------- controles por curva ---------- */
function parseNumInput(str){
  if (typeof str!=="string") return null;
  str=str.trim().replace(",",".");
  if (!str) return null;
  var v=parseFloat(str);
  return isFinite(v)?v:null;
}
function fmtInputNum(v){
  if (typeof v!=="number"||!isFinite(v)) return "";
  return String(Math.round(v*10000)/10000).replace(".",",");
}
function buildCurveControls(){
  var box=byId("curveControls");
  byId("curvesSecTitle").textContent=
    state.mode==="2d"?"Curvas":"Superfícies";
  var list=exprs().filter(function(e){return e.visible;});
  if (!list.length){
    box.innerHTML='<p style="font-size:13px;color:var(--faint);margin:0 0 12px">Nenhuma curva visível.</p>';
    buildFillBetween();
    return;
  }
  var prefix=state.mode==="2d"?"y = ":"z = ";
  var is2d=state.mode==="2d";
  box.innerHTML=list.map(function(e){
    var markerOff=!e.marker||e.marker==="none";
    var fillAlpha=(typeof e.fillAlpha==="number"?e.fillAlpha:0.22);
    var errOff=!e.errMode||e.errMode==="none";
    return '<div class="curve-card" data-curve="'+e.id+'">'+
      '<div class="curve-head"><i data-role="dot" style="background:'+e.color+'"></i>'+
        '<span class="eq">'+esc(prefix+e.text)+'</span></div>'+
      '<div class="swatches" role="group" aria-label="Cor da curva">'+
        PALETTE.map(function(col){
          return '<button class="swatch" data-color="'+col+'" style="background:'+col+'" '+
            'aria-pressed="'+(e.color===col?"true":"false")+'" title="Cor '+col+'" aria-label="Usar a cor '+col+'"></button>';
        }).join("")+
        '<label class="color-pick" title="Cor personalizada">'+
          '<input type="color" data-role="color" value="'+e.color+'" aria-label="Cor personalizada" /></label>'+
      '</div>'+
      '<div class="ctl-row"><label>Legenda</label>'+
        '<input type="text" data-role="legendLabel" maxlength="60" '+
          'value="'+esc(e.legendLabel||"")+'" placeholder="'+esc(prefix+e.text)+'" '+
          'aria-label="Texto da legenda" /></div>'+
      '<div class="ctl-row"><label>Grossura</label>'+
        '<input type="range" data-role="width" min="0.8" max="8" step="0.2" value="'+e.width+'" aria-label="Grossura da linha" />'+
        '<span class="val" data-role="widthVal">'+fmt(e.width)+'</span></div>'+
      '<div class="ctl-row"><label for="dash-'+e.id+'">Traço</label>'+
        '<select id="dash-'+e.id+'" data-role="dash" aria-label="Tipo de traço">'+
          '<option value="solid"'+(e.dash==="solid"?" selected":"")+'>Contínua</option>'+
          '<option value="dashed"'+(e.dash==="dashed"?" selected":"")+'>Tracejada</option>'+
          '<option value="dotted"'+(e.dash==="dotted"?" selected":"")+'>Pontilhada</option>'+
        '</select></div>'+
      '<div class="ctl-row"><label for="marker-'+e.id+'">Ponto</label>'+
        '<select id="marker-'+e.id+'" data-role="marker" aria-label="Tipo de ponto">'+
          '<option value="none"'+(e.marker==="none"?" selected":"")+'>Nenhum</option>'+
          '<option value="circle"'+(e.marker==="circle"?" selected":"")+'>● Círculo</option>'+
          '<option value="square"'+(e.marker==="square"?" selected":"")+'>■ Quadrado</option>'+
          '<option value="triangle"'+(e.marker==="triangle"?" selected":"")+'>▲ Triângulo</option>'+
          '<option value="cross"'+(e.marker==="cross"?" selected":"")+'>+ Cruz</option>'+
          '<option value="x"'+(e.marker==="x"?" selected":"")+'>× X</option>'+
        '</select></div>'+
      '<div class="ctl-row'+(markerOff?" is-off":"")+'" data-role="markerSizeRow"><label>Tam. do ponto</label>'+
        '<input type="range" data-role="markerSize" min="2" max="12" step="0.5" value="'+e.markerSize+'" aria-label="Tamanho do ponto" />'+
        '<span class="val" data-role="markerSizeVal">'+fmt(e.markerSize)+'</span></div>'+
      '<div class="ctl-row'+(markerOff?" is-off":"")+'" data-role="markerSpacingRow"><label>Espaçamento</label>'+
        '<input type="range" data-role="markerSpacing" min="24" max="160" step="4" value="'+e.markerSpacing+'" aria-label="Espaçamento dos pontos" />'+
        '<span class="val" data-role="markerSpacingVal">'+fmt(e.markerSpacing)+'</span></div>'+
      (is2d?
      '<div class="ctl-toggles">'+
        '<button class="chip-toggle" data-role="fillUnder" aria-pressed="'+(e.fillUnder?"true":"false")+'">Área sob a curva</button>'+
      '</div>'+
      '<div class="ctl-row'+(e.fillUnder?"":" is-off")+'" data-role="fillAlphaRow"><label>Transparência</label>'+
        '<input type="range" data-role="fillAlpha" min="5" max="70" step="1" value="'+Math.round(fillAlpha*100)+'" aria-label="Opacidade da área sob a curva" />'+
        '<span class="val" data-role="fillAlphaVal">'+Math.round(fillAlpha*100)+'%</span></div>'+
      '<div class="ctl-row"><label for="err-'+e.id+'">Barra de erro</label>'+
        '<select id="err-'+e.id+'" data-role="errMode" aria-label="Barra de erro">'+
          '<option value="none"'+(errOff?" selected":"")+'>Nenhuma</option>'+
          '<option value="abs"'+(e.errMode==="abs"?" selected":"")+'>± valor</option>'+
          '<option value="pct"'+(e.errMode==="pct"?" selected":"")+'>± %</option>'+
        '</select></div>'+
      '<div class="ctl-row'+(errOff?" is-off":"")+'" data-role="errValueRow"><label>Erro ±</label>'+
        '<input type="text" inputmode="decimal" data-role="errValue" '+
          'value="'+fmtInputNum(typeof e.errValue==="number"?e.errValue:0.2)+'" aria-label="Tamanho do erro" /></div>'
      :"")+
    '</div>';
  }).join("");
  Array.prototype.forEach.call(box.querySelectorAll(".curve-card"),function(card){
    var e=findExpr(+card.getAttribute("data-curve"));
    if (!e) return;
    function setColor(col,fromPicker){
      e.color=col;
      card.querySelector('[data-role="dot"]').style.background=col;
      Array.prototype.forEach.call(card.querySelectorAll(".swatch"),function(sw){
        sw.setAttribute("aria-pressed",sw.getAttribute("data-color")===col?"true":"false");
      });
      if (!fromPicker) card.querySelector('[data-role="color"]').value=col;
      requestPreview(); requestDraw();
    }
    Array.prototype.forEach.call(card.querySelectorAll(".swatch"),function(sw){
      sw.onclick=function(){ setColor(sw.getAttribute("data-color")); renderPanel(); };
    });
    var picker=card.querySelector('[data-role="color"]');
    picker.addEventListener("input",function(){ setColor(picker.value,true); });
    picker.addEventListener("change",function(){ renderPanel(); });
    card.querySelector('[data-role="legendLabel"]').addEventListener("input",function(ev){
      e.legendLabel=ev.target.value;
      requestPreview();
    });
    [["width","widthVal"],["markerSize","markerSizeVal"],
     ["markerSpacing","markerSpacingVal"]].forEach(function(pair){
      var slider=card.querySelector('[data-role="'+pair[0]+'"]');
      slider.addEventListener("input",function(){
        e[pair[0]]=parseFloat(slider.value);
        card.querySelector('[data-role="'+pair[1]+'"]').textContent=fmt(e[pair[0]]);
        requestPreview(); requestDraw();
      });
    });
    card.querySelector('[data-role="dash"]').addEventListener("change",function(ev){
      e.dash=ev.target.value; requestPreview(); requestDraw();
    });
    card.querySelector('[data-role="marker"]').addEventListener("change",function(ev){
      e.marker=ev.target.value;
      var off=e.marker==="none";
      card.querySelector('[data-role="markerSizeRow"]').classList.toggle("is-off",off);
      card.querySelector('[data-role="markerSpacingRow"]').classList.toggle("is-off",off);
      requestPreview(); requestDraw();
    });
    if (state.mode!=="2d") return;
    var fillBtn=card.querySelector('[data-role="fillUnder"]');
    fillBtn.onclick=function(){
      e.fillUnder=!e.fillUnder;
      if (typeof e.fillAlpha!=="number") e.fillAlpha=0.22;
      fillBtn.setAttribute("aria-pressed",e.fillUnder?"true":"false");
      card.querySelector('[data-role="fillAlphaRow"]')
        .classList.toggle("is-off",!e.fillUnder);
      requestPreview();
    };
    var fillSlider=card.querySelector('[data-role="fillAlpha"]');
    fillSlider.addEventListener("input",function(){
      e.fillAlpha=parseInt(fillSlider.value,10)/100;
      card.querySelector('[data-role="fillAlphaVal"]').textContent=fillSlider.value+"%";
      requestPreview();
    });
    card.querySelector('[data-role="errMode"]').addEventListener("change",function(ev){
      e.errMode=ev.target.value;
      if (typeof e.errValue!=="number"||e.errValue<=0)
        e.errValue=e.errMode==="pct"?10:0.2;
      card.querySelector('[data-role="errValue"]').value=fmtInputNum(e.errValue);
      card.querySelector('[data-role="errValueRow"]')
        .classList.toggle("is-off",e.errMode==="none");
      requestPreview();
    });
    card.querySelector('[data-role="errValue"]').addEventListener("change",function(ev){
      var v=parseNumInput(ev.target.value);
      if (v!==null&&v>0) e.errValue=v;
      ev.target.value=fmtInputNum(e.errValue);
      requestPreview();
    });
  });
  buildFillBetween();
}
function buildFillBetween(){
  var box=byId("fillBetweenBox");
  if (!box) return;
  if (state.mode!=="2d"){ box.innerHTML=""; return; }
  var list=exprs().filter(function(e){return e.visible&&e.ast;});
  var prefix="y = ";
  function options(selected){
    return '<option value="">Nenhuma</option>'+list.map(function(e){
      return '<option value="'+e.id+'"'+(e.id===selected?" selected":"")+'>'+
        esc((e.legendLabel&&e.legendLabel.trim())||prefix+e.text)+'</option>';
    }).join("");
  }
  var fb=exp.fillBetween;
  var active=fb.aId&&fb.bId&&fb.aId!==fb.bId;
  box.innerHTML='<div class="ctl-subhead">Área entre curvas</div>'+
    '<div class="ctl-row"><label for="fillBetweenA">Curva A</label>'+
      '<select id="fillBetweenA" aria-label="Primeira curva da área entre curvas">'+
      options(fb.aId)+'</select></div>'+
    '<div class="ctl-row"><label for="fillBetweenB">Curva B</label>'+
      '<select id="fillBetweenB" aria-label="Segunda curva da área entre curvas">'+
      options(fb.bId)+'</select></div>'+
    '<div class="ctl-row'+(active?"":" is-off")+'" id="fillBetweenAlphaRow"><label>Transparência</label>'+
      '<input type="range" id="fillBetweenAlpha" min="5" max="70" step="1" '+
        'value="'+Math.round((fb.alpha||0.22)*100)+'" aria-label="Opacidade da área entre curvas" />'+
      '<span class="val" id="fillBetweenAlphaVal">'+Math.round((fb.alpha||0.22)*100)+'%</span></div>';
  byId("fillBetweenA").addEventListener("change",function(ev){
    exp.fillBetween.aId=ev.target.value?+ev.target.value:null;
    buildFillBetween(); requestPreview();
  });
  byId("fillBetweenB").addEventListener("change",function(ev){
    exp.fillBetween.bId=ev.target.value?+ev.target.value:null;
    buildFillBetween(); requestPreview();
  });
  byId("fillBetweenAlpha").addEventListener("input",function(ev){
    exp.fillBetween.alpha=parseInt(ev.target.value,10)/100;
    byId("fillBetweenAlphaVal").textContent=ev.target.value+"%";
    requestPreview();
  });
}

/* ---------- anotações ---------- */
var ANN_KIND_LABEL={text:"Texto",arrow:"Seta",vline:"Linha vertical",hline:"Linha horizontal"};
var nextAnnId=1;
function domainCenter(d,logX,logY){
  return {
    x:logX?Math.sqrt(d.x0*d.x1):(d.x0+d.x1)/2,
    y:logY?Math.sqrt(d.y0*d.y1):(d.y0+d.y1)/2
  };
}
function addAnnotation(type){
  var info=getExpDomain(), d=info.d;
  var center=domainCenter(d,exp.logX,exp.logY);
  var an={id:nextAnnId++,type:type,text:"",x:center.x,y:center.y,
          tx:center.x,ty:center.y,value:center.x};
  if (type==="text"){
    an.text="Texto";
  } else if (type==="arrow"){
    var first=exprs().filter(function(e){return e.visible&&e.ast;})[0];
    var tx=(d.x0<1&&1<d.x1)?1:center.x;
    var ty=center.y;
    if (first){
      var yv=evalAst(first.ast,envFor(tx,0));
      if (isFinite(yv)&&(!exp.logY||yv>0)) ty=yv;
    }
    an.tx=tx; an.ty=ty;
    an.x=exp.logX?tx/2.2:tx-(d.x1-d.x0)*0.2;
    an.y=exp.logY?ty*2.2:ty+(d.y1-d.y0)*0.2;
    an.text="ponto";
  } else if (type==="vline"){
    an.value=(d.x0<2.5&&2.5<d.x1)?2.5:center.x;
    an.text="x = "+fmtInputNum(an.value);
  } else if (type==="hline"){
    an.value=center.y;
    an.text="y = "+fmtInputNum(an.value);
  }
  exp.annotations.push(an);
  buildAnnotations();
  requestPreview();
}
function buildAnnotations(){
  var box=byId("annList");
  if (!box) return;
  if (!exp.annotations.length){ box.innerHTML=""; return; }
  box.innerHTML=exp.annotations.map(function(an){
    var fields="";
    if (an.type==="vline"||an.type==="hline"){
      fields=
        '<div class="ctl-row"><label>'+(an.type==="vline"?"x =":"y =")+'</label>'+
          '<input type="text" inputmode="decimal" data-role="value" value="'+fmtInputNum(an.value)+'" aria-label="Valor da linha de referência" /></div>'+
        '<div class="ctl-row"><label>Rótulo</label>'+
          '<input type="text" data-role="text" maxlength="60" value="'+esc(an.text||"")+'" aria-label="Rótulo da linha" /></div>';
    } else {
      fields=
        '<div class="ctl-row"><label>Texto</label>'+
          '<input type="text" data-role="text" maxlength="80" value="'+esc(an.text||"")+'" aria-label="Texto da anotação" /></div>'+
        '<div class="num-grid">'+
          '<label>x do texto<input type="text" inputmode="decimal" data-role="x" value="'+fmtInputNum(an.x)+'" aria-label="x do texto" /></label>'+
          '<label>y do texto<input type="text" inputmode="decimal" data-role="y" value="'+fmtInputNum(an.y)+'" aria-label="y do texto" /></label>'+
          (an.type==="arrow"
            ?'<label>x da ponta<input type="text" inputmode="decimal" data-role="tx" value="'+fmtInputNum(an.tx)+'" aria-label="x da ponta da seta" /></label>'+
             '<label>y da ponta<input type="text" inputmode="decimal" data-role="ty" value="'+fmtInputNum(an.ty)+'" aria-label="y da ponta da seta" /></label>'
            :"")+
        '</div>';
    }
    return '<div class="ann-item" data-ann="'+an.id+'">'+
      '<div class="ann-head"><span class="ann-kind">'+ANN_KIND_LABEL[an.type]+'</span>'+
        '<button class="ann-del" data-role="del" title="Excluir anotação" aria-label="Excluir anotação">'+icon("trash")+'</button></div>'+
      fields+'</div>';
  }).join("");
  Array.prototype.forEach.call(box.querySelectorAll(".ann-item"),function(item){
    var id=+item.getAttribute("data-ann");
    var an=exp.annotations.filter(function(a){return a.id===id;})[0];
    if (!an) return;
    item.querySelector('[data-role="del"]').onclick=function(){
      exp.annotations=exp.annotations.filter(function(a){return a.id!==id;});
      buildAnnotations(); requestPreview();
    };
    var textInput=item.querySelector('[data-role="text"]');
    if (textInput) textInput.addEventListener("input",function(){
      an.text=textInput.value; requestPreview();
    });
    ["x","y","tx","ty","value"].forEach(function(role){
      var input=item.querySelector('[data-role="'+role+'"]');
      if (!input) return;
      input.addEventListener("change",function(){
        var v=parseNumInput(input.value);
        if (v!==null) an[role]=v;
        input.value=fmtInputNum(an[role]);
        requestPreview();
      });
    });
  });
}
/* ---------- presets de exportação ----------
   Guardam a configuração inteira da janela (estilos por curva na ordem
   das visíveis, textos, legenda, fundo, grade, resolução, quadrante e
   enquadramento) em localStorage; no PaperDash real, IndexedDB. */
var EXPORT_PRESETS_KEY="paperdash-graficos-export-presets-v1";
var exportPresets=loadExportPresets();
var presetConfirmDeleteId=null, presetRenamingId=null, presetConfirmTimer=null;
var presetMenuOpen=false;
function setPresetMenu(open,focusButton){
  presetMenuOpen=!!open;
  var menu=byId("expPresetMenu");
  var btn=byId("expPresetsBtn");
  if (!menu||!btn) return;
  menu.hidden=!presetMenuOpen;
  btn.setAttribute("aria-expanded",presetMenuOpen?"true":"false");
  if (presetMenuOpen){
    renderPresetList();
    refreshPresetNameSuggestion();
    menu.focus({preventScroll:true});
  } else {
    if (presetRenamingId!==null||presetConfirmDeleteId!==null){
      presetRenamingId=null; presetConfirmDeleteId=null;
      clearTimeout(presetConfirmTimer);
      renderPresetList();
    }
    if (focusButton) btn.focus();
  }
}
function loadExportPresets(){
  try {
    var raw=store.getItem(EXPORT_PRESETS_KEY);
    var list=raw?JSON.parse(raw):[];
    if (!Array.isArray(list)) return [];
    return list.filter(function(pr){
      return pr&&typeof pr.name==="string"&&pr.config&&typeof pr.config==="object";
    }).map(function(pr){
      return {id:typeof pr.id==="number"?pr.id:Date.now()+Math.random(),
              name:pr.name,config:pr.config};
    });
  } catch (e){ return []; }
}
function persistExportPresets(){
  try { store.setItem(EXPORT_PRESETS_KEY,JSON.stringify(exportPresets)); }
  catch (e){ /* sem armazenamento: os presets valem só nesta sessão */ }
}
function captureExportConfig(){
  var visible=exprs().filter(function(e){return e.visible;});
  function curveIndex(id){
    for (var i=0;i<visible.length;i++) if (visible[i].id===id) return i;
    return null;
  }
  return {
    mode:state.mode,
    title:exp.title, titleTouched:!!exp.titleTouched, axisX:exp.axisX, axisY:exp.axisY, axisZ:exp.axisZ,
    unitX:exp.unitX, unitY:exp.unitY, unitZ:exp.unitZ, axisItalic:exp.axisItalic,
    showLegend:exp.showLegend, legendPos:exp.legendPos,
    legendBorder:exp.legendBorder, legendBorderW:exp.legendBorderW,
    fontFamily:exp.fontFamily, fontTitlePt:exp.fontTitlePt,
    fontAxisPt:exp.fontAxisPt, fontTickPt:exp.fontTickPt,
    fontLegendPt:exp.fontLegendPt, journal:exp.journal,
    bg:exp.bg, gridMode:exp.gridMode, gridStyle:exp.gridStyle, gridI:exp.gridI,
    showAxes:exp.showAxes, showNotable:exp.showNotable,
    axisStyle:exp.axisStyle, tickDir:exp.tickDir, tickLen:exp.tickLen,
    logX:exp.logX, logY:exp.logY,
    xmin:exp.xmin, xmax:exp.xmax, ymin:exp.ymin, ymax:exp.ymax,
    stepX:exp.stepX, stepY:exp.stepY,
    numFormat:exp.numFormat, decimalSep:exp.decimalSep, decimals:exp.decimals,
    paletteMode:exp.paletteMode,
    format:exp.format, sizeMode:exp.sizeMode,
    widthCm:exp.widthCm, heightCm:exp.heightCm, dpi:exp.dpi,
    presetW:exp.presetW, presetH:exp.presetH, subfig:exp.subfig,
    margins:{top:exp.margins.top,bottom:exp.margins.bottom,
             left:exp.margins.left,right:exp.margins.right},
    annotations:exp.annotations.map(function(an){
      return {id:an.id,type:an.type,text:an.text,x:an.x,y:an.y,
              tx:an.tx,ty:an.ty,value:an.value};
    }),
    fillBetween:{a:curveIndex(exp.fillBetween.aId),
                 b:curveIndex(exp.fillBetween.bId),
                 alpha:exp.fillBetween.alpha},
    quadrant:exp.quadrant, quadMoved:exp.quadMoved,
    view2:{cx:exp.view2.cx,cy:exp.view2.cy,scale:exp.view2.scale},
    view3:{az:exp.view3.az,el:exp.view3.el,scale:exp.view3.scale,range:exp.view3.range},
    density:state.density, fillSurface:state.fillSurface,
    curves:visible.map(function(e){
      return {color:e.color,width:e.width,dash:e.dash,marker:e.marker,
              markerSize:e.markerSize,markerSpacing:e.markerSpacing,
              legendLabel:e.legendLabel||"",fillUnder:!!e.fillUnder,
              fillAlpha:(typeof e.fillAlpha==="number"?e.fillAlpha:0.22),
              errMode:e.errMode||"none",
              errValue:(typeof e.errValue==="number"?e.errValue:0.2)};
    })
  };
}
function numOr(v,fallback){ return (typeof v==="number"&&isFinite(v))?v:fallback; }
function nullableNum(v){ return (typeof v==="number"&&isFinite(v))?v:null; }
function enumOr(v,list,fallback){ return list.indexOf(v)>=0?v:fallback; }
function applyExportConfig(cfg){
  if (!cfg) return;
  if ((cfg.mode==="2d"||cfg.mode==="3d")&&cfg.mode!==state.mode) setMode(cfg.mode);
  exp.title=typeof cfg.title==="string"?cfg.title:"";
  exp.titleTouched=!!cfg.titleTouched;
  exp.axisX=typeof cfg.axisX==="string"?cfg.axisX:"x";
  exp.axisY=typeof cfg.axisY==="string"?cfg.axisY:"y";
  exp.axisZ=typeof cfg.axisZ==="string"?cfg.axisZ:"z";
  exp.unitX=typeof cfg.unitX==="string"?cfg.unitX:"";
  exp.unitY=typeof cfg.unitY==="string"?cfg.unitY:"";
  exp.unitZ=typeof cfg.unitZ==="string"?cfg.unitZ:"";
  exp.axisItalic=cfg.axisItalic!==false;
  exp.showLegend=cfg.showLegend!==false;
  exp.legendPos=enumOr(cfg.legendPos,["tr","tl","br","bl","outside"],"tr");
  exp.legendBorder=cfg.legendBorder!==false;
  exp.legendBorderW=Math.min(3,Math.max(0.4,numOr(cfg.legendBorderW,1)));
  exp.fontFamily=enumOr(cfg.fontFamily,["sans","serif","mono"],"sans");
  exp.fontTitlePt=Math.min(24,Math.max(7,numOr(cfg.fontTitlePt,16)));
  exp.fontAxisPt=Math.min(20,Math.max(6,numOr(cfg.fontAxisPt,12)));
  exp.fontTickPt=Math.min(20,Math.max(6,numOr(cfg.fontTickPt,10)));
  exp.fontLegendPt=Math.min(20,Math.max(6,numOr(cfg.fontLegendPt,10)));
  exp.journal=JOURNAL_STYLES[cfg.journal]?cfg.journal:"";
  exp.bg=EXPORT_PALETTES[cfg.bg]?cfg.bg:"white";
  /* presets antigos guardavam showGrid booleano */
  exp.gridMode=enumOr(cfg.gridMode,["both","horizontal","vertical","off"],
    cfg.showGrid===false?"off":"both");
  exp.gridStyle=enumOr(cfg.gridStyle,["solid","dashed","dotted"],"solid");
  exp.gridI=Math.min(1,Math.max(0,numOr(cfg.gridI,0.58)));
  exp.showAxes=cfg.showAxes!==false;
  exp.showNotable=cfg.showNotable!==false;
  exp.axisStyle=enumOr(cfg.axisStyle,["cross","article","box"],"cross");
  exp.tickDir=enumOr(cfg.tickDir,["out","in","both","none"],"out");
  exp.tickLen=Math.min(14,Math.max(2,numOr(cfg.tickLen,5)));
  exp.logX=!!cfg.logX; exp.logY=!!cfg.logY;
  exp.xmin=nullableNum(cfg.xmin); exp.xmax=nullableNum(cfg.xmax);
  exp.ymin=nullableNum(cfg.ymin); exp.ymax=nullableNum(cfg.ymax);
  exp.stepX=nullableNum(cfg.stepX); exp.stepY=nullableNum(cfg.stepY);
  exp.numFormat=enumOr(cfg.numFormat,["auto","plain","scientific"],"auto");
  exp.decimalSep=cfg.decimalSep==="."?".":",";
  exp.decimals=(typeof cfg.decimals==="number")?
    Math.min(4,Math.max(0,Math.round(cfg.decimals))):null;
  exp.paletteMode=enumOr(cfg.paletteMode,["current","okabe","bw"],"current");
  exp.format=enumOr(cfg.format,["png","svg","pdf"],"png");
  exp.sizeMode=cfg.sizeMode==="cm"?"cm":"px";
  exp.dpi=enumOr(cfg.dpi,[150,300,600],150);
  exp.widthCm=Math.min(60,Math.max(2,numOr(cfg.widthCm,
    Math.round(numOr(cfg.presetW,1600))/exp.dpi*2.54)));
  exp.heightCm=Math.min(60,Math.max(2,numOr(cfg.heightCm,
    Math.round(numOr(cfg.presetH,1200))/exp.dpi*2.54)));
  exp.presetW=Math.round(numOr(cfg.presetW,1600));
  exp.presetH=Math.round(numOr(cfg.presetH,1200));
  exp.subfig=enumOr(cfg.subfig,[1,2,4],1);
  var m=cfg.margins||{};
  exp.margins={
    top:Math.min(160,Math.max(0,numOr(m.top,0))),
    bottom:Math.min(160,Math.max(0,numOr(m.bottom,22))),
    left:Math.min(160,Math.max(0,numOr(m.left,24))),
    right:Math.min(160,Math.max(0,numOr(m.right,24)))};
  exp.annotations=(Array.isArray(cfg.annotations)?cfg.annotations:[])
    .filter(function(an){return an&&ANN_KIND_LABEL[an.type];})
    .map(function(an){
      return {id:(typeof an.id==="number"?an.id:nextAnnId++),
        type:an.type,text:typeof an.text==="string"?an.text:"",
        x:numOr(an.x,0),y:numOr(an.y,0),tx:numOr(an.tx,0),ty:numOr(an.ty,0),
        value:numOr(an.value,0)};
    });
  exp.annotations.forEach(function(an){
    if (an.id>=nextAnnId) nextAnnId=an.id+1;
  });
  exp.quadrant=(state.mode==="2d"&&[1,2,3,4].indexOf(cfg.quadrant)>=0)?cfg.quadrant:"all";
  exp.quadMoved=!!cfg.quadMoved;
  if (cfg.view2) exp.view2={cx:numOr(cfg.view2.cx,0),cy:numOr(cfg.view2.cy,0),
    scale:Math.min(6000,Math.max(6,numOr(cfg.view2.scale,90)))};
  if (cfg.view3) exp.view3={az:numOr(cfg.view3.az,-0.65),
    el:Math.min(1.45,Math.max(0.12,numOr(cfg.view3.el,1.02))),
    scale:Math.min(900,Math.max(10,numOr(cfg.view3.scale,60))),
    range:numOr(cfg.view3.range,5.5)};
  if (typeof cfg.density==="number") state.density=cfg.density;
  if (typeof cfg.fillSurface==="boolean") state.fillSurface=cfg.fillSurface;
  var styles=Array.isArray(cfg.curves)?cfg.curves:[];
  var visible=exprs().filter(function(e){return e.visible;});
  visible.forEach(function(e,i){
    var st=styles[i];
    if (!st) return;
    if (typeof st.color==="string"&&/^#[0-9a-fA-F]{6}$/.test(st.color)) e.color=st.color;
    e.width=Math.min(8,Math.max(0.8,numOr(st.width,e.width)));
    if (["solid","dashed","dotted"].indexOf(st.dash)>=0) e.dash=st.dash;
    if (["none","circle","square","triangle","cross","x"].indexOf(st.marker)>=0)
      e.marker=st.marker;
    e.markerSize=Math.min(12,Math.max(2,numOr(st.markerSize,e.markerSize)));
    e.markerSpacing=Math.min(160,Math.max(24,numOr(st.markerSpacing,e.markerSpacing)));
    e.legendLabel=typeof st.legendLabel==="string"?st.legendLabel:"";
    e.fillUnder=!!st.fillUnder;
    e.fillAlpha=Math.min(0.7,Math.max(0.05,numOr(st.fillAlpha,0.22)));
    e.errMode=enumOr(st.errMode,["none","abs","pct"],"none");
    e.errValue=Math.max(0.0001,numOr(st.errValue,0.2));
  });
  var fb=cfg.fillBetween||{};
  exp.fillBetween={
    aId:(typeof fb.a==="number"&&visible[fb.a])?visible[fb.a].id:null,
    bId:(typeof fb.b==="number"&&visible[fb.b])?visible[fb.b].id:null,
    alpha:Math.min(0.7,Math.max(0.05,numOr(fb.alpha,0.22)))};
  buildCurveControls();
  buildAnnotations();
  syncExportControls();
  renderPanel();
  requestDraw();
  sizePreview();
  requestPreview();
}
function nextPresetName(){
  var used={};
  exportPresets.forEach(function(pr){ used[pr.name.trim().toLowerCase()]=true; });
  var n=1;
  while (used["preset "+n]) n++;
  return "Preset "+n;
}
function presetMeta(cfg){
  var parts=[(cfg.mode==="3d"?"3D":"2D"),
             numOr(cfg.presetW,1600)+"×"+numOr(cfg.presetH,1200),
             (cfg.format||"png").toUpperCase()];
  if (cfg.journal&&JOURNAL_STYLES[cfg.journal])
    parts.push(JOURNAL_STYLES[cfg.journal].label);
  if (cfg.mode!=="3d"&&cfg.subfig>1) parts.push(cfg.subfig+" painéis");
  else if (cfg.mode!=="3d"&&[1,2,3,4].indexOf(cfg.quadrant)>=0)
    parts.push(cfg.quadrant+"º quad.");
  if (cfg.logX&&cfg.logY) parts.push("log-log");
  else if (cfg.logX) parts.push("log x");
  else if (cfg.logY) parts.push("log y");
  parts.push(cfg.bg==="dark"?"escuro":
             cfg.bg==="transparent"?"transparente":"branco");
  return parts.join(" · ");
}
function renderPresetList(){
  var box=byId("expPresetList");
  if (!box) return;
  var count=byId("expPresetCount");
  if (count){
    count.textContent=exportPresets.length;
    count.hidden=exportPresets.length===0;
  }
  box.innerHTML=exportPresets.map(function(pr){
    if (pr.id===presetRenamingId){
      return '<div class="preset-item is-editing" data-preset="'+pr.id+'">'+
        '<input class="preset-rename-input" data-role="rename" maxlength="60" '+
          'value="'+esc(pr.name)+'" aria-label="Nome do preset" />'+
        '<button class="preset-icon-btn" data-role="renameOk" title="Salvar nome" aria-label="Salvar nome do preset">'+icon("check")+'</button>'+
        '<button class="preset-icon-btn" data-role="renameCancel" title="Cancelar" aria-label="Cancelar edição">'+icon("close")+'</button>'+
        '<button class="preset-update-btn" data-role="updateCurrent" '+
          'title="Sobrescrever o preset com a configuração atual da janela" '+
          'aria-label="Atualizar o preset '+esc(pr.name)+' com a configuração atual">'+
          icon("bookmark")+'<span>Atualizar com a configuração atual</span></button>'+
      '</div>';
    }
    var confirming=pr.id===presetConfirmDeleteId;
    return '<div class="preset-item" data-preset="'+pr.id+'">'+
      '<button class="preset-apply" data-role="apply" '+
        'title="Aplicar o preset '+esc(pr.name)+'" aria-label="Aplicar o preset '+esc(pr.name)+'">'+
        '<span class="preset-name">'+esc(pr.name)+'</span>'+
        '<span class="preset-meta">'+esc(presetMeta(pr.config))+'</span>'+
      '</button>'+
      (confirming
        ? '<button class="preset-confirm" data-role="deleteOk" aria-label="Confirmar exclusão do preset '+esc(pr.name)+'">Excluir</button>'+
          '<button class="preset-icon-btn" data-role="deleteCancel" title="Cancelar" aria-label="Cancelar exclusão">'+icon("close")+'</button>'
        : '<button class="preset-icon-btn" data-role="renameStart" title="Editar preset" aria-label="Editar o preset '+esc(pr.name)+'">'+icon("pencil")+'</button>'+
          '<button class="preset-icon-btn del" data-role="deleteStart" title="Excluir preset" aria-label="Excluir o preset '+esc(pr.name)+'">'+icon("trash")+'</button>')+
    '</div>';
  }).join("");
  Array.prototype.forEach.call(box.querySelectorAll(".preset-item"),function(item){
    var id=+item.getAttribute("data-preset");
    var pr=exportPresets.filter(function(x){return x.id===id;})[0];
    if (!pr) return;
    function on(role,fn){
      var el=item.querySelector('[data-role="'+role+'"]');
      if (el) el.onclick=fn;
    }
    on("apply",function(){
      presetConfirmDeleteId=null;
      /* aplicar um preset de outro estilo também guarda o estilo atual
         antes de sair dele; o preset em si nunca é alterado */
      if ((JOURNAL_STYLES[pr.config.journal]?pr.config.journal:"")!==exp.journal)
        snapshotCurrentStyle();
      applyExportConfig(pr.config);
      snapshotCurrentStyle();
      renderPresetList();
      toast("Preset “"+pr.name+"” aplicado.");
      setPresetMenu(false,true);
    });
    on("renameStart",function(){
      presetRenamingId=id; presetConfirmDeleteId=null;
      renderPresetList();
      var input=box.querySelector('[data-role="rename"]');
      if (input){ input.focus(); input.select(); }
    });
    on("deleteStart",function(){
      presetConfirmDeleteId=id;
      renderPresetList();
      clearTimeout(presetConfirmTimer);
      presetConfirmTimer=setTimeout(function(){
        if (presetConfirmDeleteId===id){ presetConfirmDeleteId=null; renderPresetList(); }
      },4000);
    });
    on("deleteCancel",function(){
      presetConfirmDeleteId=null; clearTimeout(presetConfirmTimer); renderPresetList();
    });
    on("deleteOk",function(){
      exportPresets=exportPresets.filter(function(x){return x.id!==id;});
      presetConfirmDeleteId=null; clearTimeout(presetConfirmTimer);
      persistExportPresets(); renderPresetList(); refreshPresetNameSuggestion();
      toast("Preset “"+pr.name+"” excluído.");
    });
    var renameInput=item.querySelector('[data-role="rename"]');
    if (renameInput){
      function commitRename(){
        var name=renameInput.value.trim();
        presetRenamingId=null;
        if (name&&name!==pr.name){
          pr.name=name; persistExportPresets();
          toast("Preset renomeado para “"+name+"”.");
        }
        renderPresetList(); refreshPresetNameSuggestion();
      }
      on("renameOk",commitRename);
      on("updateCurrent",function(){
        var name=renameInput.value.trim()||pr.name;
        pr.name=name;
        pr.config=captureExportConfig();
        presetRenamingId=null;
        persistExportPresets();
        renderPresetList(); refreshPresetNameSuggestion();
        toast("Preset “"+name+"” atualizado.");
      });
      on("renameCancel",function(){ presetRenamingId=null; renderPresetList(); });
      renameInput.addEventListener("keydown",function(ev){
        if (ev.key==="Enter"){ ev.preventDefault(); commitRename(); }
        if (ev.key==="Escape"){ ev.stopPropagation(); presetRenamingId=null; renderPresetList(); }
      });
    }
  });
  refreshPresetActive();
}
/* destaca o preset cuja configuração é exatamente a atual */
function refreshPresetActive(){
  var box=byId("expPresetList");
  if (!box||!exp.open) return;
  var current=JSON.stringify(captureExportConfig());
  Array.prototype.forEach.call(box.querySelectorAll(".preset-item"),function(item){
    var id=+item.getAttribute("data-preset");
    var pr=exportPresets.filter(function(x){return x.id===id;})[0];
    item.classList.toggle("is-active",
      !!pr&&JSON.stringify(pr.config)===current);
  });
}
function refreshPresetNameSuggestion(){
  var input=byId("expPresetName");
  if (input&&/^Preset \d+$/.test(input.value.trim()))
    input.value=nextPresetName();
}
function saveCurrentPreset(){
  var input=byId("expPresetName");
  var name=input.value.trim()||nextPresetName();
  var config=captureExportConfig();
  var existing=exportPresets.filter(function(pr){
    return pr.name.trim().toLowerCase()===name.toLowerCase();
  })[0];
  if (existing){
    existing.name=name; existing.config=config;
    toast("Preset “"+name+"” atualizado.");
  } else {
    exportPresets.push({id:Date.now(),name:name,config:config});
    toast("Preset “"+name+"” salvo.");
  }
  persistExportPresets();
  presetConfirmDeleteId=null; presetRenamingId=null;
  renderPresetList();
  input.value=nextPresetName();
  var list=byId("expPresetList");
  if (list) list.scrollTop=list.scrollHeight;
}

/* ---------- abrir / fechar / sincronizar ---------- */
function setSegPressed(segId,attr,value){
  Array.prototype.forEach.call(
    root.querySelectorAll("#"+segId+" button"),function(b){
      b.setAttribute("aria-pressed",
        String(b.getAttribute(attr))===String(value)?"true":"false");
    });
}
function syncExportControls(){
  var is2d=state.mode==="2d";
  Array.prototype.forEach.call(root.querySelectorAll(".only2d"),function(el){
    el.style.display=is2d?"":"none";
  });
  Array.prototype.forEach.call(root.querySelectorAll("[data-journal]"),function(b){
    b.setAttribute("aria-pressed",
      b.getAttribute("data-journal")===exp.journal?"true":"false");
  });
  byId("expTitle").value=exp.title;
  byId("expPalette").value=exp.paletteMode;
  byId("expFontFamily").value=exp.fontFamily;
  [["expFontTitle",exp.fontTitlePt],["expFontAxis",exp.fontAxisPt],
   ["expFontTick",exp.fontTickPt],["expFontLegend",exp.fontLegendPt]
  ].forEach(function(pair){
    byId(pair[0]).value=pair[1];
    byId(pair[0]+"Val").textContent=fmt(pair[1])+" pt";
  });
  byId("expLegendToggle")
    .setAttribute("aria-pressed",exp.showLegend?"true":"false");
  byId("expLegendBorderToggle")
    .setAttribute("aria-pressed",exp.legendBorder?"true":"false");
  byId("expLegendPos").value=exp.legendPos;
  byId("expLegendPosRow").style.opacity=exp.showLegend?"1":".38";
  byId("expLegendPos").disabled=!exp.showLegend;
  byId("expLegendBorderRow").style.opacity=
    exp.showLegend&&exp.legendBorder?"1":".38";
  byId("expLegendBorderW").value=exp.legendBorderW;
  byId("expLegendBorderWVal").textContent=fmt(exp.legendBorderW);
  setSegPressed("expBgSeg","data-bg",exp.bg);
  byId("expNotableToggle")
    .setAttribute("aria-pressed",exp.showNotable?"true":"false");
  byId("expAxisX").value=exp.axisX;
  byId("expAxisY").value=exp.axisY;
  byId("expAxisZ").value=exp.axisZ;
  byId("expUnitX").value=exp.unitX;
  byId("expUnitY").value=exp.unitY;
  byId("expUnitZ").value=exp.unitZ;
  byId("expAxisZRow").style.display=is2d?"none":"";
  byId("expUnitZRow").style.display=is2d?"none":"";
  byId("expAxisItalicToggle")
    .setAttribute("aria-pressed",exp.axisItalic?"true":"false");
  byId("expAxesToggle")
    .setAttribute("aria-pressed",exp.showAxes?"true":"false");
  byId("expAxisStyle").value=exp.axisStyle;
  byId("expTickDir").value=exp.tickDir;
  byId("expTickLen").value=exp.tickLen;
  byId("expTickLenVal").textContent=fmt(exp.tickLen);
  byId("expGridMode").value=exp.gridMode;
  byId("expGridStyle").value=exp.gridStyle;
  var gridOn=exp.gridMode!=="off";
  byId("expGridRow").style.opacity=gridOn?"1":".38";
  byId("expGridAlpha").disabled=!gridOn;
  byId("expGridAlpha").value=Math.round(exp.gridI*100);
  byId("expGridAlphaVal").textContent=Math.round(exp.gridI*100)+"%";
  byId("expLogXToggle")
    .setAttribute("aria-pressed",exp.logX?"true":"false");
  byId("expLogYToggle")
    .setAttribute("aria-pressed",exp.logY?"true":"false");
  byId("expXmin").value=fmtInputNum(exp.xmin);
  byId("expXmax").value=fmtInputNum(exp.xmax);
  byId("expYmin").value=fmtInputNum(exp.ymin);
  byId("expYmax").value=fmtInputNum(exp.ymax);
  byId("expStepX").value=fmtInputNum(exp.stepX);
  byId("expStepY").value=fmtInputNum(exp.stepY);
  byId("expNumFormat").value=exp.numFormat;
  setSegPressed("expDecimalSeg","data-sep",exp.decimalSep);
  byId("expDecimals").value=
    exp.decimals===null?"auto":String(exp.decimals);
  setSegPressed("expFormatSeg","data-format",exp.format);
  byId("expSubfig").value=String(exp.subfig);
  var presetSel=byId("expPreset");
  presetSel.value=exp.presetW+"x"+exp.presetH;
  byId("expWidthCm").value=fmtInputNum(physWidthCm());
  byId("expHeightCm").value=fmtInputNum(physHeightCm());
  setSegPressed("expDpiSeg","data-dpi",exp.dpi);
  byId("expColSingle").setAttribute("aria-pressed",
    exp.sizeMode==="cm"&&Math.abs(exp.widthCm-8.5)<0.01?"true":"false");
  byId("expColDouble").setAttribute("aria-pressed",
    exp.sizeMode==="cm"&&Math.abs(exp.widthCm-17)<0.01?"true":"false");
  [["expMarginTop",exp.margins.top],["expMarginBottom",exp.margins.bottom],
   ["expMarginLeft",exp.margins.left],["expMarginRight",exp.margins.right]
  ].forEach(function(pair){
    byId(pair[0]).value=pair[1];
    byId(pair[0]+"Val").textContent=pair[1];
  });
  byId("expSizeInfo").textContent=
    exp.presetW+" × "+exp.presetH+" px · "+
    fmtInputNum(Math.round(physWidthCm()*10)/10)+" × "+
    fmtInputNum(Math.round(physHeightCm()*10)/10)+" cm · "+
    effectiveDpi()+" dpi · "+exp.format.toUpperCase();
  byId("exportConfirm").innerHTML=
    icon("download")+"<span>Exportar "+exp.format.toUpperCase()+"</span>";
  syncQuadrantUI();
}
function setExportSize(w,h){
  var oldL=exportLayout(exp.presetW,exp.presetH);
  exp.presetW=Math.max(200,Math.round(w));
  exp.presetH=Math.max(200,Math.round(h));
  var newL=exportLayout(exp.presetW,exp.presetH);
  exp.view2.scale*=newL.pw/Math.max(50,oldL.pw);
  exp.view3.scale*=Math.min(newL.pw,newL.ph)/Math.max(50,Math.min(oldL.pw,oldL.ph));
  reframeQuadrantIfActive();
  syncExportControls();
  sizePreview();
}
function applyPhysicalSize(){
  exp.sizeMode="cm";
  setExportSize(cmToPx(exp.widthCm,exp.dpi),cmToPx(exp.heightCm,exp.dpi));
}
function openExport(){
  // Sem estilo ativo o título começa com o nome do gráfico; num estilo, vale o que o estilo guarda (artigo: sem título)
  if (!exp.journal && !exp.titleTouched) exp.title=byId("graphTitle").value;
  exp.quadrant="all"; exp.quadMoved=false;
  initExpViewFromMain();
  buildCurveControls();
  buildAnnotations();
  syncExportControls();
  presetConfirmDeleteId=null; presetRenamingId=null;
  renderPresetList();
  byId("expPresetName").value=nextPresetName();
  setPresetMenu(false);
  exp.open=true;
  byId("exportModal").hidden=false;
  byId("exportControls").scrollTop=0;
  requestAnimationFrame(function(){
    sizePreview();
    byId("exportClose").focus();
  });
}
function closeExport(){
  /* guarda os ajustes do estilo ativo para reaparecerem ao reabrir/recarregar */
  if (exp.open) snapshotCurrentStyle();
  setPresetMenu(false);
  exp.open=false;
  byId("exportModal").hidden=true;
  byId("exportBtn").focus();
}
function downloadBlob(blob,name){
  var url=URL.createObjectURL(blob);
  var a=document.createElement("a");
  a.download=name; a.href=url;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function(){ URL.revokeObjectURL(url); },4000);
}
function doExport(){
  var title=(exp.title||byId("graphTitle").value||"grafico")
    .normalize("NFD").replace(/[̀-ͯ]/g,"")
    .toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"grafico";
  var quadSuffix=(state.mode==="2d"&&exp.quadrant!=="all"&&exp.subfig===1)
    ?"-quadrante-"+exp.quadrant:"";
  var base=title+(state.mode==="3d"?"-3d":quadSuffix);
  if (exp.format==="svg"){
    downloadBlob(new Blob([buildSVG()],{type:"image/svg+xml;charset=utf-8"}),
      base+".svg");
  } else if (exp.format==="pdf"){
    downloadBlob(new Blob([buildPDF()],{type:"application/pdf"}),base+".pdf");
  } else {
    var off=document.createElement("canvas");
    off.width=exp.presetW; off.height=exp.presetH;
    renderExport(off.getContext("2d"),exp.presetW,exp.presetH);
    var a=document.createElement("a");
    a.download=base+".png";
    a.href=off.toDataURL("image/png");
    document.body.appendChild(a); a.click(); a.remove();
  }
  var quadName=quadSuffix?" · "+QUAD_INFO[exp.quadrant].name:"";
  var fmtLabel=exp.format.toUpperCase();
  closeExport();
  toast(fmtLabel+" exportado ("+exp.presetW+"×"+exp.presetH+")"+quadName+".");
}
function initExportControls(){
  byId("exportClose").innerHTML=icon("close");
  byId("expPresetsBtn").innerHTML=
    icon("bookmark")+"<span>Presets</span>"+
    '<span class="preset-count" id="expPresetCount" hidden></span>'+
    '<span class="preset-chevron" aria-hidden="true">'+icon("chevronUp")+"</span>";
  byId("expPresetsBtn").onclick=function(){
    setPresetMenu(!presetMenuOpen);
  };
  byId("expPresetMenuClose").innerHTML=icon("close");
  byId("expPresetMenuClose").onclick=function(){
    setPresetMenu(false,true);
  };
  on(document,"pointerdown",function(ev){
    if (!presetMenuOpen) return;
    var wrap=byId("expPresetWrap");
    if (wrap&&!wrap.contains(ev.target)) setPresetMenu(false);
  });
  byId("expSavePreset").innerHTML=
    icon("bookmark")+"<span>Salvar preset</span>";
  byId("expSavePreset").onclick=saveCurrentPreset;
  byId("expPresetName").addEventListener("keydown",function(ev){
    if (ev.key==="Enter"){ ev.preventDefault(); saveCurrentPreset(); }
  });
  renderPresetList();
  byId("expRecenter").innerHTML=icon("crosshair")+"<span>Recentralizar</span>";
  byId("exportClose").onclick=closeExport;
  byId("exportCancel").onclick=closeExport;
  byId("exportConfirm").onclick=doExport;
  var backdrop=byId("exportModal");
  backdrop.addEventListener("pointerdown",function(ev){
    if (ev.target===backdrop) closeExport();
  });
  on(document,"keydown",function(ev){
    if (!exp.open||ev.key!=="Escape") return;
    if (presetMenuOpen) setPresetMenu(false,true);
    else closeExport();
  });
  byId("expRecenter").onclick=function(){
    exp.xmin=exp.xmax=exp.ymin=exp.ymax=null;
    recenterExp();
    syncExportControls();
  };
  byId("expUseView").onclick=function(){
    exp.xmin=exp.xmax=exp.ymin=exp.ymax=null;
    initExpViewFromMain();
    exp.quadrant="all"; exp.quadMoved=false;
    syncExportControls();
    requestPreview();
  };
  Array.prototype.forEach.call(
    root.querySelectorAll("#expQuadrantSec .quad-cell"),function(b){
      b.onclick=function(){ setQuadrant(+b.getAttribute("data-quad")); };
    });
  byId("expQuadAll").onclick=function(){ setQuadrant("all"); };

  /* estilo */
  Array.prototype.forEach.call(root.querySelectorAll("[data-journal]"),function(b){
    b.onclick=function(){ applyJournal(b.getAttribute("data-journal")); };
  });
  var title=byId("expTitle");
  title.addEventListener("input",function(){
    exp.title=title.value; exp.titleTouched=true;
    reframeQuadrantIfActive();
    requestPreview();
  });
  byId("expPalette").addEventListener("change",function(ev){
    exp.paletteMode=ev.target.value; requestPreview();
  });
  byId("expFontFamily").addEventListener("change",function(ev){
    exp.fontFamily=ev.target.value; requestPreview();
  });
  [["expFontTitle","fontTitlePt"],["expFontAxis","fontAxisPt"],
   ["expFontTick","fontTickPt"],["expFontLegend","fontLegendPt"]
  ].forEach(function(pair){
    byId(pair[0]).addEventListener("input",function(ev){
      exp[pair[1]]=parseFloat(ev.target.value);
      byId(pair[0]+"Val").textContent=fmt(exp[pair[1]])+" pt";
      reframeQuadrantIfActive();
      requestPreview();
    });
  });
  byId("expLegendToggle").onclick=function(){
    exp.showLegend=!exp.showLegend;
    reframeQuadrantIfActive();
    syncExportControls(); requestPreview();
  };
  byId("expLegendBorderToggle").onclick=function(){
    exp.legendBorder=!exp.legendBorder;
    syncExportControls(); requestPreview();
  };
  byId("expLegendPos").addEventListener("change",function(ev){
    exp.legendPos=ev.target.value;
    reframeQuadrantIfActive();
    requestPreview();
  });
  byId("expLegendBorderW").addEventListener("input",function(ev){
    exp.legendBorderW=parseFloat(ev.target.value);
    byId("expLegendBorderWVal").textContent=fmt(exp.legendBorderW);
    requestPreview();
  });
  Array.prototype.forEach.call(root.querySelectorAll("#expBgSeg button"),function(b){
    b.onclick=function(){
      exp.bg=b.getAttribute("data-bg"); syncExportControls(); requestPreview();
    };
  });
  byId("expNotableToggle").onclick=function(){
    exp.showNotable=!exp.showNotable; syncExportControls(); requestPreview();
  };

  /* eixos */
  [["expAxisX","axisX"],["expAxisY","axisY"],["expAxisZ","axisZ"],
   ["expUnitX","unitX"],["expUnitY","unitY"],["expUnitZ","unitZ"]
  ].forEach(function(pair){
    byId(pair[0]).addEventListener("input",function(ev){
      exp[pair[1]]=ev.target.value; requestPreview();
    });
  });
  byId("expAxisItalicToggle").onclick=function(){
    exp.axisItalic=!exp.axisItalic; syncExportControls(); requestPreview();
  };
  byId("expAxesToggle").onclick=function(){
    exp.showAxes=!exp.showAxes; syncExportControls(); requestPreview();
  };
  byId("expAxisStyle").addEventListener("change",function(ev){
    exp.axisStyle=ev.target.value;
    reframeQuadrantIfActive(); requestPreview();
  });
  byId("expTickDir").addEventListener("change",function(ev){
    exp.tickDir=ev.target.value; requestPreview();
  });
  byId("expTickLen").addEventListener("input",function(ev){
    exp.tickLen=parseFloat(ev.target.value);
    byId("expTickLenVal").textContent=fmt(exp.tickLen);
    requestPreview();
  });
  byId("expGridMode").addEventListener("change",function(ev){
    exp.gridMode=ev.target.value; syncExportControls(); requestPreview();
  });
  byId("expGridStyle").addEventListener("change",function(ev){
    exp.gridStyle=ev.target.value; requestPreview();
  });
  byId("expGridAlpha").addEventListener("input",function(ev){
    exp.gridI=parseInt(ev.target.value,10)/100;
    byId("expGridAlphaVal").textContent=ev.target.value+"%";
    requestPreview();
  });
  function toggleLog(axis){
    if (axis==="x"){
      exp.logX=!exp.logX;
      if (exp.logX&&!(exp.xmin>0&&exp.xmax>exp.xmin)){
        exp.xmin=0.1; exp.xmax=10;
      }
    } else {
      exp.logY=!exp.logY;
      if (exp.logY&&!(exp.ymin>0&&exp.ymax>exp.ymin)){
        exp.ymin=0.1; exp.ymax=10;
      }
    }
    if ((exp.logX||exp.logY)&&exp.axisStyle==="cross") exp.axisStyle="article";
    exp.quadrant="all"; exp.quadMoved=false;
    syncExportControls(); requestPreview();
  }
  byId("expLogXToggle").onclick=function(){ toggleLog("x"); };
  byId("expLogYToggle").onclick=function(){ toggleLog("y"); };
  [["expXmin","xmin"],["expXmax","xmax"],["expYmin","ymin"],["expYmax","ymax"],
   ["expStepX","stepX"],["expStepY","stepY"]
  ].forEach(function(pair){
    byId(pair[0]).addEventListener("change",function(ev){
      var v=parseNumInput(ev.target.value);
      if (ev.target.value.trim()&&v===null){
        toast("Valor inválido.");
        syncExportControls(); return;
      }
      if ((pair[1]==="stepX"||pair[1]==="stepY")&&v!==null&&v<=0){
        toast("O passo precisa ser maior que zero.");
        syncExportControls(); return;
      }
      var old=exp[pair[1]];
      exp[pair[1]]=v;
      if ((exp.xmin!==null&&exp.xmax!==null&&exp.xmax<=exp.xmin)||
          (exp.ymin!==null&&exp.ymax!==null&&exp.ymax<=exp.ymin)){
        exp[pair[1]]=old;
        toast("O máximo precisa ser maior que o mínimo.");
        syncExportControls(); return;
      }
      exp.quadrant="all"; exp.quadMoved=false;
      syncExportControls(); requestPreview();
    });
  });
  byId("expNumFormat").addEventListener("change",function(ev){
    exp.numFormat=ev.target.value; requestPreview();
  });
  Array.prototype.forEach.call(root.querySelectorAll("#expDecimalSeg button"),function(b){
    b.onclick=function(){
      exp.decimalSep=b.getAttribute("data-sep");
      syncExportControls(); requestPreview();
    };
  });
  byId("expDecimals").addEventListener("change",function(ev){
    exp.decimals=ev.target.value==="auto"?null:+ev.target.value;
    requestPreview();
  });

  /* anotações */
  byId("annAddText").onclick=function(){ addAnnotation("text"); };
  byId("annAddArrow").onclick=function(){ addAnnotation("arrow"); };
  byId("annAddV").onclick=function(){ addAnnotation("vline"); };
  byId("annAddH").onclick=function(){ addAnnotation("hline"); };

  /* tamanho e formato */
  Array.prototype.forEach.call(root.querySelectorAll("#expFormatSeg button"),function(b){
    b.onclick=function(){
      exp.format=b.getAttribute("data-format");
      syncExportControls(); requestPreview();
    };
  });
  byId("expSubfig").addEventListener("change",function(ev){
    exp.subfig=+ev.target.value; requestPreview();
  });
  byId("expPreset").addEventListener("change",function(ev){
    var parts=ev.target.value.split("x");
    exp.sizeMode="px";
    exp.heightCm=exp.widthCm*(+parts[1])/(+parts[0]);
    setExportSize(+parts[0],+parts[1]);
    exp.dpi=Math.round(exp.presetW/(exp.widthCm/2.54));
    syncExportControls();
  });
  byId("expColSingle").onclick=function(){
    exp.widthCm=8.5; exp.heightCm=6.4; applyPhysicalSize();
  };
  byId("expColDouble").onclick=function(){
    exp.widthCm=17; exp.heightCm=11; applyPhysicalSize();
  };
  byId("expWidthCm").addEventListener("change",function(ev){
    var v=parseNumInput(ev.target.value);
    if (v===null||v<2||v>60){ toast("Largura inválida."); syncExportControls(); return; }
    exp.widthCm=v; applyPhysicalSize();
  });
  byId("expHeightCm").addEventListener("change",function(ev){
    var v=parseNumInput(ev.target.value);
    if (v===null||v<2||v>60){ toast("Altura inválida."); syncExportControls(); return; }
    exp.heightCm=v; applyPhysicalSize();
  });
  Array.prototype.forEach.call(root.querySelectorAll("#expDpiSeg button"),function(b){
    b.onclick=function(){
      exp.dpi=+b.getAttribute("data-dpi");
      applyPhysicalSize();
    };
  });
  [["expMarginTop","top"],["expMarginBottom","bottom"],
   ["expMarginLeft","left"],["expMarginRight","right"]
  ].forEach(function(pair){
    byId(pair[0]).addEventListener("input",function(ev){
      exp.margins[pair[1]]=parseInt(ev.target.value,10);
      byId(pair[0]+"Val").textContent=ev.target.value;
      reframeQuadrantIfActive();
      requestPreview();
    });
  });

  /* arrastar / zoom dentro do preview (anotações têm prioridade) */
  var cv=byId("previewCanvas");
  var pts={}, pinch=null, dragAnn=null;
  function pos(ev){
    var r=cv.getBoundingClientRect();
    return {x:ev.clientX-r.left,y:ev.clientY-r.top};
  }
  cv.addEventListener("pointerdown",function(ev){
    cv.setPointerCapture(ev.pointerId);
    var p=pos(ev);
    pts[ev.pointerId]=p; pinch=null;
    dragAnn=null;
    if (state.mode==="2d"&&exp.subfig===1){
      var k=exp.presetW/Math.max(50,cv.getBoundingClientRect().width);
      var hit=(exp._annBoxes||[]).filter(function(box){
        return p.x*k>=box.x&&p.x*k<=box.x+box.w&&
               p.y*k>=box.y&&p.y*k<=box.y+box.h;
      })[0];
      if (hit) dragAnn={id:hit.id};
    }
    cv.classList.add("dragging");
  });
  cv.addEventListener("pointermove",function(ev){
    if (!pts[ev.pointerId]) return;
    var p=pos(ev), prev=pts[ev.pointerId];
    pts[ev.pointerId]=p;
    var ids=Object.keys(pts);
    if (ids.length===2){
      var a=pts[ids[0]], b=pts[ids[1]];
      var dist=Math.hypot(a.x-b.x,a.y-b.y);
      if (pinch) zoomExpAt((a.x+b.x)/2,(a.y+b.y)/2,dist/pinch);
      pinch=dist;
      return;
    }
    if (ids.length!==1) return;
    var dx=p.x-prev.x, dy=p.y-prev.y;
    var k=exp.presetW/Math.max(50,cv.getBoundingClientRect().width);
    if (dragAnn){
      var an=exp.annotations.filter(function(a){return a.id===dragAnn.id;})[0];
      if (an){
        var info=getExpDomain(), d=info.d, L=info.L;
        if (exp.logX) an.x*=Math.pow(10,dx*k/L.pw*(Math.log10(d.x1)-Math.log10(d.x0)));
        else an.x+=dx*k/L.pw*(d.x1-d.x0);
        if (exp.logY) an.y*=Math.pow(10,-dy*k/L.ph*(Math.log10(d.y1)-Math.log10(d.y0)));
        else an.y-=dy*k/L.ph*(d.y1-d.y0);
        requestPreview();
      }
      return;
    }
    if (state.mode==="2d"){
      var info2=getExpDomain(), d2=info2.d, L2=info2.L;
      if (exp.xmin!==null||exp.xmax!==null){
        if (exp.logX){
          var fx=Math.pow(10,-dx*k/L2.pw*(Math.log10(d2.x1)-Math.log10(d2.x0)));
          if (exp.xmin!==null) exp.xmin*=fx;
          if (exp.xmax!==null) exp.xmax*=fx;
        } else {
          var shiftX=-dx*k/L2.pw*(d2.x1-d2.x0);
          if (exp.xmin!==null) exp.xmin+=shiftX;
          if (exp.xmax!==null) exp.xmax+=shiftX;
        }
      } else {
        exp.view2.cx-=dx*k/exp.view2.scale;
      }
      if (exp.ymin!==null||exp.ymax!==null){
        if (exp.logY){
          var fy=Math.pow(10,dy*k/L2.ph*(Math.log10(d2.y1)-Math.log10(d2.y0)));
          if (exp.ymin!==null) exp.ymin*=fy;
          if (exp.ymax!==null) exp.ymax*=fy;
        } else {
          var shiftY=dy*k/L2.ph*(d2.y1-d2.y0);
          if (exp.ymin!==null) exp.ymin+=shiftY;
          if (exp.ymax!==null) exp.ymax+=shiftY;
        }
      } else {
        exp.view2.cy+=dy*k/exp.view2.scale;
      }
      markQuadMoved();
    } else {
      exp.view3.az+=dx*0.008;
      exp.view3.el=Math.min(1.45,Math.max(0.12,exp.view3.el+dy*0.006));
    }
    requestPreview();
  });
  function endPt(ev){
    delete pts[ev.pointerId];
    if (!Object.keys(pts).length){
      cv.classList.remove("dragging"); pinch=null;
      if (dragAnn){ dragAnn=null; buildAnnotations(); }
      else if (state.mode==="2d"&&
               (exp.xmin!==null||exp.xmax!==null||exp.ymin!==null||exp.ymax!==null))
        syncExportControls();
    }
  }
  cv.addEventListener("pointerup",endPt);
  cv.addEventListener("pointercancel",endPt);
  cv.addEventListener("wheel",function(ev){
    ev.preventDefault();
    var p=pos(ev);
    zoomExpAt(p.x,p.y,Math.exp(-ev.deltaY*0.0016));
  },{passive:false});
  on(window,"resize",function(){ if (exp.open) sizePreview(); });
}
/* ---------- barra superior e controles ---------- */
function setMode(mode){
  if (state.mode===mode) return;
  state.mode=mode;
  state.hover=null; state.pinned=null;
  byId("mode2d").setAttribute("aria-pressed",mode==="2d"?"true":"false");
  byId("mode3d").setAttribute("aria-pressed",mode==="3d"?"true":"false");
  byId("notableBtn").style.display = mode==="2d" ? "" : "none";
  byId("coords").textContent =
    mode==="3d" ? "" : "";
  renderPanel();
  requestDraw();
}
function recenter(){
  if (state.mode==="2d") state.view2={cx:0,cy:0,scale:56};
  else state.view3={az:-0.65,el:1.02,scale:fitScale3(plotW,plotH),range:5.5};
  state.pinned=null;
  requestDraw();
}
function initControls(){
  byId("gridBtn").innerHTML=icon("grid");
  byId("notableBtn").innerHTML=icon("notable");
  byId("exportBtn").innerHTML=icon("download")+"<span>Exportar</span>";
  byId("fsBtn").innerHTML=icon("expand");
  byId("addBtn").innerHTML=icon("plus");
  byId("recenter").innerHTML=icon("crosshair");
  byId("mode2d").onclick=function(){setMode("2d");};
  byId("mode3d").onclick=function(){setMode("3d");};
  var gridBtn=byId("gridBtn");
  gridBtn.onclick=function(){
    state.showGrid=!state.showGrid;
    gridBtn.setAttribute("aria-pressed",state.showGrid?"true":"false");
    requestDraw();
  };
  var notableBtn=byId("notableBtn");
  notableBtn.onclick=function(){
    state.showNotable=!state.showNotable;
    notableBtn.setAttribute("aria-pressed",state.showNotable?"true":"false");
    if (!state.showNotable) state.pinned=null;
    requestDraw();
  };
  byId("exportBtn").onclick=openExport;
  initExportControls();
  byId("fsBtn").onclick=function(){
    var ws=byId("workspace");
    if (document.fullscreenElement) document.exitFullscreen().catch(function(){});
    else if (ws.requestFullscreen) ws.requestFullscreen().catch(function(){});
  };
  on(document,"fullscreenchange",function(){
    byId("fsBtn").innerHTML=
      icon(document.fullscreenElement?"compress":"expand");
    setTimeout(resizeCanvas,60);
  });
  byId("zoomIn").onclick=function(){zoomAt(plotW/2,plotH/2,1.35);};
  byId("zoomOut").onclick=function(){zoomAt(plotW/2,plotH/2,1/1.35);};
  byId("recenter").onclick=recenter;
  var addInput=byId("addInput");
  function submitAdd(){
    var text=addInput.value.trim();
    addInput.value="";
    addEquation(text);
    if (text) addInput.focus();
  }
  addInput.addEventListener("keydown",function(ev){
    if (ev.key==="Enter"){ ev.preventDefault(); submitAdd(); }
  });
  byId("addBtn").onclick=submitAdd;
  var panel=byId("panel");
  var handle=byId("drawerHandle");
  handle.onclick=function(){
    var collapsed=panel.classList.toggle("is-collapsed");
    handle.setAttribute("aria-expanded",collapsed?"false":"true");
    setTimeout(resizeCanvas,380);
  };
  initPanelResize(panel,handle);
}

/* painel de equações redimensionável: largura no layout lateral,
   altura na gaveta inferior do celular */
function initPanelResize(panel,handle){
  var resizer=byId("panelResizer");
  var workspace=byId("workspace");
  var mobileMq=window.matchMedia("(max-width:760px)");
  function clamp(v,lo,hi){ return Math.min(hi,Math.max(lo,v)); }
  function applyWidth(w){
    var max=Math.max(220,workspace.clientWidth-240);
    w=Math.round(clamp(w,220,Math.min(560,max)));
    panel.style.setProperty("--panel-w",w+"px");
    resizer.setAttribute("aria-valuenow",w);
    resizeCanvas();
    return w;
  }
  function applyHeight(h){
    var max=Math.max(140,workspace.clientHeight-160);
    h=Math.round(clamp(h,140,max));
    panel.classList.remove("is-collapsed");
    handle.setAttribute("aria-expanded","true");
    panel.style.height=h+"px";
    panel.style.maxHeight="none";
    resizer.setAttribute("aria-valuenow",h);
    resizeCanvas();
    return h;
  }
  function syncOrientation(){
    resizer.setAttribute("aria-orientation",mobileMq.matches?"horizontal":"vertical");
  }
  syncOrientation();
  if (mobileMq.addEventListener) mobileMq.addEventListener("change",syncOrientation);

  var drag=null;
  resizer.addEventListener("pointerdown",function(ev){
    if (ev.button!==undefined&&ev.button>0) return;
    ev.preventDefault();
    var mobile=mobileMq.matches;
    drag={id:ev.pointerId,mobile:mobile,
          startX:ev.clientX,startY:ev.clientY,
          startW:panel.getBoundingClientRect().width,
          startH:panel.getBoundingClientRect().height};
    try{ resizer.setPointerCapture(ev.pointerId); }catch(e){}
    resizer.classList.add("is-dragging");
    panel.classList.add("is-resizing");
    document.body.classList.add("is-resizing-panel",
      mobile?"is-resizing-panel-y":"is-resizing-panel-x");
  });
  resizer.addEventListener("pointermove",function(ev){
    if (!drag||ev.pointerId!==drag.id) return;
    if (drag.mobile) applyHeight(drag.startH-(ev.clientY-drag.startY));
    else applyWidth(drag.startW+(ev.clientX-drag.startX));
  });
  function endDrag(ev){
    if (!drag||ev.pointerId!==drag.id) return;
    drag=null;
    resizer.classList.remove("is-dragging");
    panel.classList.remove("is-resizing");
    document.body.classList.remove("is-resizing-panel",
      "is-resizing-panel-x","is-resizing-panel-y");
    resizeCanvas();
  }
  resizer.addEventListener("pointerup",endDrag);
  resizer.addEventListener("pointercancel",endDrag);
  resizer.addEventListener("dblclick",function(){
    if (mobileMq.matches){
      panel.style.height=""; panel.style.maxHeight="";
    } else {
      panel.style.removeProperty("--panel-w");
    }
    resizeCanvas();
  });
  resizer.addEventListener("keydown",function(ev){
    var step=ev.shiftKey?48:16, used=true;
    var r=panel.getBoundingClientRect();
    if (mobileMq.matches){
      if (ev.key==="ArrowUp") applyHeight(r.height+step);
      else if (ev.key==="ArrowDown") applyHeight(r.height-step);
      else used=false;
    } else {
      if (ev.key==="ArrowRight") applyWidth(r.width+step);
      else if (ev.key==="ArrowLeft") applyWidth(r.width-step);
      else used=false;
    }
    if (used) ev.preventDefault();
  });
}

/* ---------- gráfico salvo ---------- */
var resizeObserver=null;
function loadGraph(g){
  if (!g) return;
  ["mode","showGrid","showNotable","density","fillSurface","params","view2","view3"].forEach(function(k){
    if (g[k]!==undefined && g[k]!==null) state[k]=JSON.parse(JSON.stringify(g[k]));
  });
  ["exprs2d","exprs3d"].forEach(function(k){
    if (Array.isArray(g[k])) state[k]=g[k].map(function(e){
      return Object.assign(makeExpr(e.text||"", e.color, e.visible), JSON.parse(JSON.stringify(e)), {id:nextId++});
    });
  });
  for (var p in state.params) state.params[p].playing=false;
  byId("graphTitle").value=g.name||"Meu gráfico";
}
function serializeGraph(){
  function clean(list){ return list.map(function(e){
    var copy=Object.assign({},e); delete copy.ast; delete copy.error; delete copy.vars; return copy; }); }
  var params={};
  for (var p in state.params){ var v=state.params[p]; params[p]={value:v.value,min:v.min,max:v.max,dir:v.dir,playing:false}; }
  return JSON.parse(JSON.stringify({name:byId("graphTitle").value.trim()||"Meu gráfico",
    mode:state.mode, showGrid:state.showGrid, showNotable:state.showNotable, density:state.density,
    fillSurface:state.fillSurface, exprs2d:clean(state.exprs2d), exprs3d:clean(state.exprs3d),
    params:params, view2:state.view2, view3:state.view3}));
}
function syncBar(){
  byId("mode2d").setAttribute("aria-pressed",state.mode==="2d"?"true":"false");
  byId("mode3d").setAttribute("aria-pressed",state.mode==="3d"?"true":"false");
  byId("gridBtn").setAttribute("aria-pressed",state.showGrid?"true":"false");
  byId("notableBtn").setAttribute("aria-pressed",state.showNotable?"true":"false");
  byId("notableBtn").hidden=state.mode==="3d";
}

/* ---------- início ---------- */
loadGraph(saved);
readTheme();
initControls();
syncBar();
renderPanel();
resizeCanvas();
restoreActiveStyleSnapshot();
if (window.ResizeObserver)
  (resizeObserver=new ResizeObserver(resizeCanvas)).observe(byId("plotWrap"));
on(window,"resize",resizeCanvas);

["input","change","click"].forEach(function(type){ root.addEventListener(type,function(){ changed(); }); });
return {
  serialize:serializeGraph,
  attach:function(){ readTheme(); resizeCanvas(); renderPanel(); },
  retheme:function(){ readTheme(); requestDraw(); if (exp.open) requestPreview(); },
  leave:function(){
    for (var p in state.params) state.params[p].playing=false;
    animRunning=false;
    if (exp.open) closeExport();
  },
  dispose:function(){ if (resizeObserver) resizeObserver.disconnect(); }
};

  }

  // Usados pelo backup: grava o que está aberto e, depois de restaurar, relê tudo do banco
  function reset() {
    clearTimeout(saveTimer);
    const old = app;
    app = null;
    old?.leave();
    old?.dispose();
    controller?.abort();
    node?.remove();
    node = null;
    record = null;
  }

  // Como salvar e abrir na pasta do computador (ver js/componentes/arquivos/disk-folders.js)
  const arquivos = {
    item: (g) => ({ path: [], name: `${DiskFolders.safeName(g.name)}.json`, data: JSON.stringify(g, null, 2) }),
    async current() { return this.item(await currentGraphFile()); },
    async all() { return (await allGraphFiles()).map(this.item); },
    open: async (file) => importGraphFile(JSON.parse(await file.text()))
  };
  window.GraficosStudio = { leaveProject: save, enterProject: reset, renderWorkspace, arquivos };
})();
