/* TrendStructure Baseline Final V4 — independent port of supplied ThinkScript.
   EMA initialises from first available real candle; no Thinkorswim prefetch.
   Daily reset affects stage only, not EMAs. Orange markers intentionally look one bar ahead.
   Alpaca bars do not contain TickSize(); use configurable override or price-based approximation. */
(function(global){'use strict';
const defaults={enabled:true,fastLength:9,mediumLength:21,slowLength:50,resetEachDay:true,confirmOnNextBar:false,showTrendLine:true,showPullbackDots:false,showOrangeMarkers:true,showRecoveryArrows:true,showStatus:true,slopeLookback:10,minTrendSlope:.25,tickSizeOverride:0};
const palette={green:'#009b36',grey:'#808080',cyan:'#00b8d1',orange:'#e58b24'};
function calculate(bars,settings={},context={}){
 const p={...defaults,...settings},out=[];const k=[p.fastLength,p.mediumLength,p.slowLength].map(n=>2/(Math.max(1,Math.round(n))+1));
 for(let i=0;i<bars.length;i++){
  const b=bars[i],prev=bars[i-1],a=out[i-1];
  const [fastEMA,mediumEMA,slowEMA]=i?k.map((v,j)=>b.close*v+[a.fastEMA,a.mediumEMA,a.slowEMA][j]*(1-v)):[b.close,b.close,b.close];
  const trendOK=!!a&&fastEMA>mediumEMA&&mediumEMA>slowEMA&&mediumEMA>a.mediumEMA;
  const trendBroken=b.close<slowEMA||mediumEMA<=slowEMA;
  const newDay=!!prev&&p.resetEachDay&&context.interval!=='1d'&&b.dateET!==prev.dateET;
  const pullback=(!!prev&&b.close<prev.close&&b.low<prev.low)||b.close<fastEMA;
  const recovery=!!prev&&b.close>b.open&&b.close>fastEMA&&(b.close>prev.high||(prev.close<=a.fastEMA&&b.close>prev.close));
  const stage=!a?0:newDay?(trendOK&&!trendBroken?1:0):trendBroken?0:a.stage===2?(trendOK&&recovery?1:2):(a.stage===1||trendOK)?(pullback?2:1):0;
  const rawSignal=!!a&&!newDay&&a.stage===2&&stage===1;
  const nextBarConfirmed=!!a&&a.rawSignal&&!newDay&&b.close>b.open&&b.close>prev.high&&b.close>fastEMA&&trendOK&&!trendBroken;
  const displayedSignal=p.confirmOnNextBar?nextBarConfirmed:rawSignal;
  const old=out[i-Math.max(1,Math.round(p.slopeLookback))]?.mediumEMA;
  const trendSlope=old>0?(mediumEMA-old)/old*100:0;
  const strongTrend=trendSlope>=p.minTrendSlope,displayedStrongTrend=p.confirmOnNextBar?!!a&&a.strongTrend:strongTrend;
  const pullbackStart=stage===2&&a?.stage!==2,recoveryMarker=p.showRecoveryArrows&&displayedSignal;
  const tick=p.tickSizeOverride>0?p.tickSizeOverride:(b.close<1?.0001:.01);
  const status=displayedSignal?(displayedStrongTrend?'RECOVERY - STRONG SLOPE':'RECOVERY - WEAK SLOPE'):stage===2?'PULLBACK':stage===1?'TREND ARMED':'WAITING FOR TREND';
  const statusColor=displayedSignal?(displayedStrongTrend?'green':'grey'):stage===2?'cyan':stage===1?'green':'grey';
  out.push({fastEMA,mediumEMA,slowEMA,trendOK,trendBroken,newDay,pullback,recovery,stage,rawSignal,nextBarConfirmed,displayedSignal,trendSlope,strongTrend,displayedStrongTrend,pullbackStart,recoveryMarker,status,statusColor,low:b.low,high:b.high,tick,pullbackDot:p.showPullbackDots&&stage===2?b.low-2*tick:null,orangeMarker:null});
 }
 if(p.showOrangeMarkers)out.forEach((r,i)=>{const n=out[i+1];if(n&&(n.pullbackStart||n.recoveryMarker))r.orangeMarker=r.high+2*r.tick;});
 return out;
}
function present(result,p,{pad=0,theme,priorSeries=[]}){
 const series=[],legend=[],statuses=[];const name='TrendStructure';
 const base={type:'custom',coordinateSystem:'cartesian2d',silent:true,clip:true};
 if(p.showTrendLine){const lineName='TrendStructure EMA '+p.mediumLength;legend.push(lineName);
  series.push({...base,id:'trendstructure-ema',name:lineName,z:6,dimensions:['bar','previous EMA','EMA','qualified'],encode:{x:0,y:[1,2],tooltip:[]},itemStyle:{color:palette.green},data:result.slice(1).map((r,j)=>[j+1+pad,result[j].mediumEMA,r.mediumEMA,r.trendOK?1:0]),renderItem(params,api){const i=api.value(0),a=api.coord([i-1,api.value(1)]),b=api.coord([i,api.value(2)]);return {type:'line',shape:{x1:a[0],y1:a[1],x2:b[0],y2:b[1]},style:{stroke:api.value(3)?palette.green:palette.grey,lineWidth:1.6,lineCap:'round'}};}});
 }
 if(p.showRecoveryArrows){legend.push(name);const occupied=new Map();const prior=priorSeries.find(s=>s.id==='trendlock-arrows');for(const d of prior?.data||[]){let h=0;d.slice(2).forEach((flag,i)=>{if(flag)h+=(i===4?15:12)+2;});occupied.set(d[0],h);}
  series.push({...base,id:'trendstructure-arrows',name,z:8,dimensions:['bar','low','strong','offset'],encode:{x:0,y:1,tooltip:[]},itemStyle:{color:palette.green},data:result.flatMap((r,i)=>r.displayedSignal?[[i+pad,r.low,r.displayedStrongTrend?1:0,occupied.get(i+pad)||0]]:[]),renderItem(params,api){const [x,y]=api.coord([api.value(0),api.value(1)]),tip=y+3+api.value(3),w=4.5,h=12;return {type:'polygon',shape:{points:[[x,tip],[x-w,tip+6],[x-w*.44,tip+6],[x-w*.44,tip+h],[x+w*.44,tip+h],[x+w*.44,tip+6],[x+w,tip+6]]},style:{fill:api.value(2)?palette.green:palette.grey,stroke:'#3b454f',lineWidth:.45}};}});
 }
 function dots(id,field,color,radius){series.push({...base,id:'trendstructure-'+id,name:'TrendStructure '+id,z:7,dimensions:['bar','price'],encode:{x:0,y:1,tooltip:[]},itemStyle:{color},data:result.flatMap((r,i)=>Number.isFinite(r[field])?[[i+pad,r[field]]]:[]),renderItem(params,api){const [cx,cy]=api.coord([api.value(0),api.value(1)]);return {type:'circle',shape:{cx,cy,r:radius},style:{fill:color}};}});}
 if(p.showPullbackDots)dots('pullback-dots','pullbackDot',palette.cyan,2.5);
 if(p.showOrangeMarkers)dots('orange-markers','orangeMarker',palette.orange,2);
 if(p.showStatus&&result.length){const r=result.at(-1);statuses.push({text:r.status,color:palette[r.statusColor]});}
 return {series,legend,statuses};
}
const bool=(key,label)=>({key,label,type:'boolean'}),num=(key,label,min=1,step=1)=>({key,label,type:'number',min,step});
const module={id:'trendstructure',name:'TrendStructure Baseline Final (V4)',description:'Qualified 21 EMA trend, pullback/recovery state and slope-classified arrows. Orange markers appear retrospectively on the preceding candle. No candle recolouring.',defaults,groups:[{name:'Display',fields:[bool('enabled','Enable TrendStructure'),bool('showTrendLine','Trend EMA'),bool('showPullbackDots','Cyan pullback dots'),bool('showOrangeMarkers','Orange retrospective markers'),bool('showRecoveryArrows','Recovery arrows'),bool('showStatus','Trend status')]},{name:'Trend and confirmation',fields:[num('fastLength','Fast EMA period'),num('mediumLength','Medium EMA period'),num('slowLength','Slow EMA period'),bool('resetEachDay','Reset each ET day (intraday only)'),bool('confirmOnNextBar','Confirm on next bar'),num('slopeLookback','Slope lookback (bars)'),num('minTrendSlope','Minimum trend slope (%)',0,.01)]},{name:'Marker positioning',fields:[{...num('tickSizeOverride','Tick size override (0 = auto)',0,.0001),help:'Alpaca does not supply Thinkorswim TickSize(). Auto uses $0.01 at or above $1, $0.0001 below $1; override if necessary.'}]}],calculate,present};
global.AlpacaTrendStructure=module;global.AlpacaIndicators.register(module);
})(window);
