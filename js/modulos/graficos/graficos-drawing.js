/* Peças do desenho no canvas: traços, marcadores, fontes, cores, nome do eixo e amostra da legenda. */
(() => {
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
var FONT_STACKS={
  sans:'Inter, system-ui, -apple-system, "Segoe UI", sans-serif',
  serif:'"Times New Roman", Times, "Liberation Serif", serif',
  mono:'"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace'
};
/* "sans" (e valor desconhecido) é a fonte escolhida para o módulo; serifada e mono são do estilo da exportação */
function fontStack(family){
  if (family!=="sans"&&FONT_STACKS[family]) return FONT_STACKS[family];
  return window.PDFonts?.family("graficos")||FONT_STACKS.sans;
}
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
function hexRgb(hex){
  return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)];
}
function mixRgb(a,b,t){
  return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t];
}
function rgba(rgb,alpha){
  return "rgba("+Math.round(rgb[0])+","+Math.round(rgb[1])+","+Math.round(rgb[2])+","+alpha+")";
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

Object.assign(window.GraficosBase ||= {}, {
  dashPattern, drawMarker, fontStack, effectiveStyle, drawAxisName, hexRgb, mixRgb, rgba, truncateText,
  drawLegendSample
});
})();
