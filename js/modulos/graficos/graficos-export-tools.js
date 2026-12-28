/* Peças da exportação: paletas, estilos de periódico, quadrantes, conversões para SVG e PDF e baixar o arquivo. */
(() => {
const { numOr } = window.GraficosBase;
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
function matMul(m,t){
  return [m[0]*t[0]+m[2]*t[1], m[1]*t[0]+m[3]*t[1],
          m[0]*t[2]+m[2]*t[3], m[1]*t[2]+m[3]*t[3],
          m[0]*t[4]+m[2]*t[5]+m[4], m[1]*t[4]+m[3]*t[5]+m[5]];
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
var QUAD_SIGNS={1:[1,1],2:[-1,1],3:[-1,-1],4:[1,-1]};
var QUAD_INFO={
  1:{name:"1º quadrante",signs:"x &gt; 0 e y &gt; 0"},
  2:{name:"2º quadrante",signs:"x &lt; 0 e y &gt; 0"},
  3:{name:"3º quadrante",signs:"x &lt; 0 e y &lt; 0"},
  4:{name:"4º quadrante",signs:"x &gt; 0 e y &lt; 0"}
};
var ANN_KIND_LABEL={text:"Texto",arrow:"Seta",vline:"Linha vertical",hline:"Linha horizontal"};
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
function downloadBlob(blob,name){
  var url=URL.createObjectURL(blob);
  var a=document.createElement("a");
  a.download=name; a.href=url;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function(){ URL.revokeObjectURL(url); },4000);
}

Object.assign(window.GraficosBase ||= {}, {
  EXPORT_PALETTES, JOURNAL_STYLES, parseColor, colorHex, matMul, parseFont, pathToSvgD, pdfText, pdfFontName,
  QUAD_SIGNS, QUAD_INFO, ANN_KIND_LABEL, presetMeta, downloadBlob
});
})();
