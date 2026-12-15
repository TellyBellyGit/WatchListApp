/* RangePlot v1.0 — port of the supplied ThinkScript, not a redesigned strategy.
 * State is calculated over the host's displayed, ordered real candles only.
 * No resets at session/day boundaries unless the host changes the dataset.
 * Retrospective anchor colour intentionally looks one bar ahead, as trigger[-1].
 */
(function(global){
'use strict';
const colors={anchor:'#0096ff',pendingUp:'#96f096',pendingDown:'#ff7878',higherLow:'#c8f5c8',neutral:'#8c8c8c',boundary:'#c8c8c8',rising:'#00aa00',falling:'#ff0000'};
const defaults={enabled:true,showRangeLines:true,rangeLineShade:200,rangeLineLength:10,maxRangeLength:30,showCandleColors:false,showAnchorColor:true,showPaleGreenRange:true,showGreyRange:true,minElevationFactor:.5,minClosePosPct:65,showEma:false,ema_fast:9};
const bool=(key,label,requires)=>({key,label,type:'boolean',requires});
const num=(key,label,min,step,max)=>({key,label,type:'number',min,step,max});
function calculate(bars, settings={}){
  const p={...defaults,...settings},out=[];
  const ext=Math.max(0,p.rangeLineLength),k=2/(p.ema_fast+1);
  let previous={active:false,lockedHigh:NaN,lockedLow:NaN,pending:false,direction:0,break:false,barsSinceAnchor:0,sum:0,count:0,anchorHigh:NaN,anchorLow:NaN,barsAfterRange:ext+1,ema:NaN};
  for(let i=0;i<bars.length;i++){
    const b=bars[i],prior=bars[i-1],a=previous;
    const openAbove=a.active&&b.open>a.lockedHigh,openBelow=a.active&&b.open<a.lockedLow;
    const closeAbove=a.active&&b.close>a.lockedHigh,closeBelow=a.active&&b.close<a.lockedLow;
    const isBreak=a.active&&(a.pending?((a.direction===1&&closeAbove)||(a.direction===-1&&closeBelow)):((openAbove&&closeAbove)||(openBelow&&closeBelow)));
    const pending=a.active&&!isBreak&&(closeAbove||closeBelow), direction=pending?(closeAbove?1:-1):0;
    const rawConfirm=!!prior&&Math.max(b.open,b.close)<=prior.high&&Math.min(b.open,b.close)>=prior.low&&!a.break;
    const trigger=rawConfirm&&!a.active;
    const barsSinceAnchor=trigger?0:a.barsSinceAnchor+1;
    const active=i>0&&!isBreak&&barsSinceAnchor<p.maxRangeLength&&(trigger||a.active);
    const lockedHigh=trigger?prior.high:a.active?a.lockedHigh:NaN;
    const lockedLow=trigger?prior.low:a.active?a.lockedLow:NaN;
    const sum=trigger?b.close+prior.close:a.active?a.sum+b.close:0;
    const count=trigger?2:a.active?a.count+1:0;
    const avg=a.active&&a.count>0?a.sum/a.count:NaN;
    const height=a.active?lockedHigh-lockedLow:0;
    const elevation=a.active&&height>0&&b.close>=avg+height*p.minElevationFactor;
    const closePos=b.high>b.low?100*(b.close-b.low)/(b.high-b.low):0;
    const pendingUp=pending&&closeAbove&&b.close>=b.open&&(elevation||closePos>=p.minClosePosPct);
    const pendingDown=pending&&closeBelow&&b.close<b.open&&closePos<=100-p.minClosePosPct;
    const inRange=active&&b.close>=lockedLow&&b.close<=lockedHigh&&!pendingUp&&!pendingDown;
    const higherLow=!!prior&&p.showPaleGreenRange&&inRange&&b.low>prior.low;
    const anchorHigh=trigger?prior.high:a.anchorHigh,anchorLow=trigger?prior.low:a.anchorLow;
    const ended=a.active&&!active;
    const barsAfterRange=active?0:ended?1:Math.min(a.barsAfterRange+1,ext+1);
    const extended=!active&&barsAfterRange>0&&barsAfterRange<=ext;
    const ema=i===0?b.close:b.close*k+a.ema*(1-k);
    const row={active,lockedHigh,lockedLow,pending,direction,break:isBreak,trigger,barsSinceAnchor,sum,count,anchorHigh,anchorLow,barsAfterRange,extended,pendingUp,pendingDown,inRange,higherLow,upper:p.showRangeLines&&(active||extended)?anchorHigh:null,lower:p.showRangeLines&&(active||extended)?anchorLow:null,ema,emaRising:i>0&&ema>a.ema,color:null};
    out.push(row);previous=row;
  }
  // ThinkScript AssignPriceColor priority, including retrospective confirmation.
  out.forEach((r,i)=>{if(!p.showCandleColors)return;
    r.color=out[i+1]?.trigger&&p.showAnchorColor?colors.anchor:r.pendingUp?colors.pendingUp:r.pendingDown?colors.pendingDown:r.higherLow?colors.higherLow:r.inRange&&p.showGreyRange?colors.neutral:null;
  });
  return out;
}
function present(result,p,{pad}){
  const series=[],legend=[];
  const shade=Math.max(0,Math.min(255,Math.round(p.rangeLineShade??200)));
  const boundaryColor="#"+shade.toString(16).padStart(2,"0").repeat(3);
  if(p.showRangeLines){
    const name='RangePlot';legend.push(name);
    // One horizontal segment per visible bar; no sloping joins between ranges.
    series.push({id:'rangeplot-boundaries',name,type:'custom',coordinateSystem:'cartesian2d',silent:true,clip:true,z:5,dimensions:['bar','upper','lower'],encode:{x:0,y:[1,2],tooltip:[]},itemStyle:{color:boundaryColor},data:result.flatMap((r,i)=>Number.isFinite(r.upper)&&Number.isFinite(r.lower)?[[i+pad,r.upper,r.lower]]:[]),renderItem(params,api){
      const i=api.value(0),half=Math.abs(api.size([1,0])[0])/2;
      const children=[1,2].map(d=>{const [x,y]=api.coord([i,api.value(d)]);return {type:'line',shape:{x1:x-half,y1:y,x2:x+half,y2:y},style:{stroke:boundaryColor,lineWidth:1,lineCap:'butt'}};});
      return {type:'group',children};
    }});
  }
  if(p.showEma){const name='RangePlot EMA '+p.ema_fast;legend.push(name);
    series.push({id:'rangeplot-ema',name,type:'custom',coordinateSystem:'cartesian2d',silent:true,clip:true,z:6,dimensions:['bar','previous EMA','EMA','rising'],encode:{x:0,y:[1,2],tooltip:[]},itemStyle:{color:colors.rising},data:result.slice(1).map((r,j)=>[j+1+pad,result[j].ema,r.ema,r.emaRising?1:0]),renderItem(params,api){const i=api.value(0),a=api.coord([i-1,api.value(1)]),b=api.coord([i,api.value(2)]);return {type:'line',shape:{x1:a[0],y1:a[1],x2:b[0],y2:b[1]},style:{stroke:api.value(3)?colors.rising:colors.falling,lineWidth:1,lineCap:'round'}};}});
  }
  return {colors:result.map(r=>r.color),series,legend,replaceEma9:p.showEma&&p.ema_fast===9};
}
const module={id:'rangeplot',name:'RangePlot',description:'Range containment and breakout awareness. By default only the thin range boundaries are shown. Anchor colouring is retrospective: the next candle confirms it.',defaults,groups:[
  {name:'Display',fields:[bool('enabled','Enable RangePlot'),bool('showRangeLines','Range boundaries','enabled'),{key:'rangeLineShade',label:'Range line shade',type:'range',min:0,max:255,step:1,lowLabel:'Darker',highLabel:'Lighter',requires:'showRangeLines'},bool('showCandleColors','Candle colouring','enabled'),bool('showEma','Colour-changing EMA','enabled')]},
  {name:'Range parameters',fields:[num('rangeLineLength','Boundary extension (bars)',0,1),num('maxRangeLength','Maximum range length',1,1)]},
  {name:'Candle colour options',fields:[bool('showAnchorColor','Blue anchor','showCandleColors'),bool('showPaleGreenRange','Pale green higher lows','showCandleColors'),bool('showGreyRange','Grey containment','showCandleColors')]},
  {name:'Strength and EMA parameters',fields:[num('minElevationFactor','Minimum elevation factor',0,.01),num('minClosePosPct','Minimum close position (%)',0,.1,100),num('ema_fast','Fast EMA period',1,1)]}
],calculate,present};
global.AlpacaRangePlot=module;
global.AlpacaIndicators.register(module);
})(window);
