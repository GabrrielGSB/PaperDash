/* Números: escrita na tela, notação científica, domínio e divisões dos eixos, e leitura dos campos. */
(() => {
function fmt(n){
  if (!isFinite(n)) return "∞";
  if (Math.abs(n) < 1e-9) n = 0;
  var s = (Math.round(n*1000)/1000).toString();
  return s.replace(".",",");
}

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
function cmToPx(cm,dpi){ return Math.round(cm/2.54*dpi); }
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
function domainCenter(d,logX,logY){
  return {
    x:logX?Math.sqrt(d.x0*d.x1):(d.x0+d.x1)/2,
    y:logY?Math.sqrt(d.y0*d.y1):(d.y0+d.y1)/2
  };
}
function numOr(v,fallback){ return (typeof v==="number"&&isFinite(v))?v:fallback; }
function nullableNum(v){ return (typeof v==="number"&&isFinite(v))?v:null; }
function enumOr(v,list,fallback){ return list.indexOf(v)>=0?v:fallback; }

Object.assign(window.GraficosBase ||= {}, {
  fmt, fmtNumExp, domainFor, ticksFor, cmToPx, parseNumInput, fmtInputNum, domainCenter, numOr, nullableNum, enumOr
});
})();
