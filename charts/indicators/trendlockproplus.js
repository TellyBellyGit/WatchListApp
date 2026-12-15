/* TrendLockProPlus Final — independent port of supplied ThinkScript.
   Calculations use real displayed bars, not padded chart positions.
   Initial EMA seeds use first available sample; no unavailable TOS prefetch.
   HMA uses truncated half/square-root periods, finite full windows.
   This module deliberately uses its own original range state, not RangePlot. */
(function(global){'use strict';
const defaults={enabled:true,showYellow:true,showGrey:true,showCyan:true,showMagenta:true,showGreen:true,showEntryLine:true,price:'close',HMAlength:9,emaLength:50,ema21length:21,emaMinRisePercent:.35,minScoreThreshold:50,usePreviousCandleFilter:true,macdFast:8,macdSlow:17,macdLength:9,rvol_multiplier:1.5,rvol_length:60,atr_multiplier:1.5,ema_period:34,hma_period:34,dema_period:34,tema_period:34,zlema_period:34,rocLen:55,maLen:7,neutralThr:.5,maType:'EXPONENTIAL',smartTrendSource:'hl2'};
const finite=Number.isFinite, nan=NaN, clamp=v=>Math.min(100,Math.max(0,v));
const length=n=>Math.max(1,Math.round(n));
function windowFn(a,n,fn){n=length(n);return a.map((_,i)=>{if(i<n-1)return nan;const w=a.slice(i-n+1,i+1);return w.every(finite)?fn(w):nan;});}
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const sma=(a,n)=>windowFn(a,n,mean);
const sd=(a,n)=>windowFn(a,n,w=>{const m=mean(w);return Math.sqrt(mean(w.map(x=>(x-m)**2)));});
const wma=(a,n)=>windowFn(a,n,w=>w.reduce((s,x,j)=>s+x*(j+1),0)/(w.length*(w.length+1)/2));
function ema(a,n){const k=2/(length(n)+1);let prior=nan;return a.map(v=>{if(!finite(v)){prior=nan;return nan;}prior=finite(prior)?v*k+prior*(1-k):v;return prior;});}
function wilders(a,n){n=length(n);const seeds=sma(a,n);let prior=nan;return a.map((v,i)=>{prior=!finite(v)?nan:finite(prior)?prior+(v-prior)/n:seeds[i];return prior;});}
function hma(a,n){n=length(n);const half=wma(a,Math.max(1,Math.floor(n/2))),full=wma(a,n);return wma(a.map((_,i)=>2*half[i]-full[i]),Math.max(1,Math.floor(Math.sqrt(n))));}
function ma(a,n,type){return ({SIMPLE:sma,WEIGHTED:wma,HULL:hma,WILDERS:wilders,EXPONENTIAL:ema}[type]||ema)(a,n);}
function source(b,key){switch(key){case 'hl2':return (b.high+b.low)/2;case 'hlc3':return (b.high+b.low+b.close)/3;case 'ohlc4':return (b.open+b.high+b.low+b.close)/4;default:return b[key];}}
function calculate(bars,settings={}){
 const p={...defaults,...settings},c=bars.map(b=>b.close),v=bars.map(b=>b.volume),price=bars.map(b=>source(b,p.price)),smart=bars.map(b=>source(b,p.smartTrendSource));
 const H=hma(price,p.HMAlength),E50=ema(price,p.emaLength),E21=ema(price,p.ema21length),E9=ema(c,9);
 const macF=ema(c,p.macdFast),macS=ema(c,p.macdSlow),mac=c.map((_,i)=>macF[i]-macS[i]),macSig=ema(mac,p.macdLength);
 const hChange=H.map((x,i)=>x-H[i-1]),eChange=E9.map((x,i)=>x-E9[i-1]),hAvg=sma(hChange.map(Math.abs),10),eAvg=sma(eChange.map(Math.abs),10),volAvg=sma(v,20);
 const ec=ema(c,p.ema_period),hc=hma(c,p.hma_period),d1=ema(c,p.dema_period),d2=ema(d1,p.dema_period),t1=ema(c,p.tema_period),t2=ema(t1,p.tema_period),t3=ema(t2,p.tema_period),lag=length(p.zlema_period/2),zl=ema(c.map((x,i)=>2*x-c[i-lag]),p.zlema_period);
 const comp=c.map((_,i)=>(ec[i]+hc[i]+2*d1[i]-d2[i]+3*t1[i]-3*t2[i]+t3[i]+zl[i])/5);
 const roc=smart.map((x,i)=>(x-smart[i-p.rocLen])/smart[i-p.rocLen]*100),rlo=windowFn(roc,p.rocLen,w=>Math.min(...w)),rhi=windowFn(roc,p.rocLen,w=>Math.max(...w)),base=ma(smart,p.maLen,p.maType),rwma=smart.map((x,i)=>base[i]+(roc[i]-rlo[i])/(rhi[i]-rlo[i])*(x-base[i])),rmean=sma(rwma,p.rocLen),rsd=sd(rwma,p.rocLen),osc=rwma.map((x,i)=>(x-rmean[i])/rsd[i]);
 const rvMean=sma(v,p.rvol_length),rvSd=sd(v,p.rvol_length),tr=bars.map((b,i)=>i?Math.max(b.high-b.low,Math.abs(b.high-c[i-1]),Math.abs(b.low-c[i-1])):nan),avgRange=sma(tr,14);
 const out=[];let a={active:false,lockedHigh:nan,lockedLow:nan,pending:false,break:false,barsSinceAnchor:0,exitCount:0,exitCondition:false,triggerState:nan,blueArmed:false,magentaArmed:false,countSinceArrow:Infinity,signalHighLevel:nan,highestClose:nan};
 for(let i=0;i<bars.length;i++){
  const b=bars[i],prev=bars[i-1],prev2=out[i-2];
  const openOutside=a.active&&(b.open>a.lockedHigh||b.open<a.lockedLow),closeOutside=a.active&&(b.close>a.lockedHigh||b.close<a.lockedLow);
  const isBreak=a.active&&(a.pending?closeOutside:openOutside&&closeOutside),pending=a.active&&!isBreak&&closeOutside;
  const rawConfirm=!!prev&&Math.max(b.open,b.close)<=prev.high&&Math.min(b.open,b.close)>=prev.low&&!a.break,rawTrigger=rawConfirm&&!a.active;
  const barsSinceAnchor=rawTrigger?0:a.barsSinceAnchor+1,active=i>0&&!isBreak&&barsSinceAnchor<30&&(rawTrigger||a.active),lockedHigh=rawTrigger?prev.high:a.active?a.lockedHigh:nan,lockedLow=rawTrigger?prev.low:a.active?a.lockedLow:nan;
  const candleRange=b.high-b.low,isGreen=b.close>=b.open,isRed=b.close<b.open,candleScore=candleRange>0?(b.close-b.open)/candleRange*100:0;
  const hmaScore=hAvg[i]>0?clamp(hChange[i]/hAvg[i]*50):0,ema9Score=eAvg[i]>0?clamp(eChange[i]/eAvg[i]*50):0,volScore=volAvg[i]>0?clamp(v[i]/volAvg[i]*50):0;
  const finalScore=Math.round(candleScore*.30+hmaScore*.30+ema9Score*.20+volScore*.20);
  const emaPctChange=(E50[i]-E50[i-1])/E50[i-1]*100;
  const entryCondition=H[i]>H[i-1]&&emaPctChange>=p.emaMinRisePercent&&isGreen&&E9[i]>E9[i-1]&&b.close>=E21[i]&&E21[i]>=E21[i-1]&&finalScore>=p.minScoreThreshold;
  const prevCandleLowClose=!!prev&&prev.high>prev.low&&prev.close-prev.low<.5*(prev.high-prev.low),initialEntryCondition=entryCondition&&(!p.usePreviousCandleFilter||!prevCandleLowClose);
  const exitCount=isRed&&b.close<H[i]?a.exitCount+1:0,exitCondition=exitCount>=2||(b.close<b.low+candleRange*.30&&isRed);
  const block=!!(a.exitCondition&&prev2?.triggerState===0),triggerState=initialEntryCondition&&a.triggerState===1&&!block?0:exitCondition&&a.triggerState===0?1:!finite(a.triggerState)?1:a.triggerState,inTrade=a.triggerState===0;
  const startedInsideRange=!!prev&&a.active&&prev.open<=a.lockedHigh&&prev.open>=a.lockedLow,macdHist=mac[i]-macSig[i];
  const buy=initialEntryCondition&&!block&&a.triggerState===1;
  const grey=buy&&startedInsideRange&&macdHist<0,yellow=buy&&!grey;
  const cyan=inTrade&&entryCondition&&a.blueArmed,magenta=inTrade&&entryCondition&&a.magentaArmed;
  const blueArmed=!inTrade?false:cyan?false:(isRed||b.close<E9[i])?true:a.blueArmed,magentaArmed=!inTrade?false:magenta?false:finalScore<p.minScoreThreshold?true:a.magentaArmed;
  const rawRelVol=(v[i]-rvMean[i])/rvSd[i],isRising=comp[i]>comp[i-1],longSignal=osc[i]>p.neutralThr&&osc[i-1]<=p.neutralThr,rangeExpansion=candleRange>avgRange[i]*p.atr_multiplier;
  const reliableSignal=isRising&&longSignal&&rawRelVol>p.rvol_multiplier&&rangeExpansion,green=reliableSignal&&rawRelVol>=1;
  const signalHighLevel=reliableSignal?b.close:a.signalHighLevel,countSinceArrow=reliableSignal?0:a.countSinceArrow+1,highestClose=reliableSignal?b.close:countSinceArrow<=10?Math.max(b.close,a.highestClose):b.close;
  const entryLine=countSinceArrow<=10?signalHighLevel:null,entryLineColor=countSinceArrow===0?'grey':b.close>=highestClose?'green':'red';
  const row={active,lockedHigh,lockedLow,pending,break:isBreak,barsSinceAnchor,exitCount,exitCondition,triggerState,inTrade,blueArmed,magentaArmed,entryCondition,initialEntryCondition,finalScore,macdHist,rawRelVol,oscillator:osc[i],reliableSignal,yellow,grey,cyan,magenta,green,low:b.low,countSinceArrow,signalHighLevel,highestClose,entryLine,entryLineColor};out.push(row);a=row;
 }
 return out;
}
// Compact, outlined signal arrows. Preserve simultaneous independent plots by stacking.
const palette={yellow:'#e5c000',grey:'#808080',cyan:'#00c5db',magenta:'#e000c9',green:'#009b36',red:'#d42f39'};
function present(result,p,{pad,theme}){
 const series=[],legend=[];const kinds=['yellow','grey','cyan','magenta','green'];const data=[];
 result.forEach((r,i)=>{const flags=kinds.map(k=>r[k]&&p['show'+k[0].toUpperCase()+k.slice(1)]?1:0);if(flags.some(Boolean))data.push([i+pad,r.low,...flags]);});
 if(kinds.some(k=>p['show'+k[0].toUpperCase()+k.slice(1)])){
  legend.push('TrendLockPro+');series.push({id:'trendlock-arrows',name:'TrendLockPro+',type:'custom',coordinateSystem:'cartesian2d',silent:true,clip:true,z:8,dimensions:['bar','low',...kinds],encode:{x:0,y:1,tooltip:[]},itemStyle:{color:palette.green},data,renderItem(params,api){const [x,y]=api.coord([api.value(0),api.value(1)]);let offset=3;const children=[];kinds.forEach((k,j)=>{if(!api.value(j+2))return;const w=k==='green'?6:4.5,h=k==='green'?15:12,tip=y+offset;children.push({type:'polygon',shape:{points:[[x,tip],[x-w,tip+6],[x-w*.44,tip+6],[x-w*.44,tip+h],[x+w*.44,tip+h],[x+w*.44,tip+6],[x+w,tip+6]]},style:{fill:palette[k],stroke:theme?.panel==='#131722'?'#151b24':'#3b454f',lineWidth:.45}});offset+=h+2;});return {type:'group',children};}});
 }
 if(p.showEntryLine){series.push({id:'trendlock-entryline',name:'TrendLock entry level',type:'custom',coordinateSystem:'cartesian2d',silent:true,clip:true,z:6,dimensions:['bar','level','color'],encode:{x:0,y:1,tooltip:[]},data:result.flatMap((r,i)=>finite(r.entryLine)?[[i+pad,r.entryLine,r.entryLineColor==='grey'?0:r.entryLineColor==='green'?1:2]]:[]),renderItem(params,api){const [x,y]=api.coord([api.value(0),api.value(1)]),half=Math.abs(api.size([1,0])[0])/2;return {type:'line',shape:{x1:x-half,y1:y,x2:x+half,y2:y},style:{stroke:[palette.grey,palette.green,palette.red][api.value(2)],lineWidth:1.5,lineDash:[2,2],lineCap:'butt'}};}});}
 return {series,legend};
}
const bool=(key,label)=>({key,label,type:'boolean'}),num=(key,label,min=1,step=1,max)=>({key,label,type:'number',min,step,max}),sel=(key,label,options)=>({key,label,type:'select',options:options.map(value=>({value,label:value}))});
const sources=['close','open','high','low','hl2','hlc3','ohlc4'];
const module={id:'trendlock',name:'TrendLockProPlus Final',description:'Initial, continuation, score-reconfirmation and reliable-momentum arrows. Green signal entry level extends through the next 10 bars. Calculations retain the original internal range rules; no candle recolouring.',defaults,groups:[
{name:'Display',fields:[bool('enabled','Enable TrendLockProPlus'),bool('showYellow','Yellow initial'),bool('showGrey','Grey initial'),bool('showCyan','Cyan continuation'),bool('showMagenta','Magenta reconfirmation'),bool('showGreen','Green reliable momentum'),bool('showEntryLine','Dotted entry level')]},
{name:'Trend and entry score',fields:[sel('price','Price source',sources),num('HMAlength','HMA period'),num('emaLength','Trend EMA period'),num('ema21length','Filter EMA period'),num('emaMinRisePercent','Minimum EMA rise (%)',0,.01),num('minScoreThreshold','Minimum score',-100,1,100),bool('usePreviousCandleFilter','Previous candle filter')]},
{name:'MACD (grey arrow)',fields:[num('macdFast','Fast'),num('macdSlow','Slow'),num('macdLength','Signal')]},
{name:'Reliable momentum — volume and expansion',fields:[num('rvol_multiplier','Relative volume threshold',0,.1),num('rvol_length','Relative volume period'),num('atr_multiplier','Range expansion multiplier',0,.1)]},
{name:'Reliable momentum — composite trend',fields:[num('ema_period','EMA period'),num('hma_period','HMA period'),num('dema_period','DEMA period'),num('tema_period','TEMA period'),num('zlema_period','ZLEMA period')]},
{name:'Smart trend oscillator',fields:[num('rocLen','ROC period'),num('maLen','MA period'),num('neutralThr','Neutral threshold',-100,.1),sel('maType','Average type',['EXPONENTIAL','SIMPLE','WEIGHTED','WILDERS','HULL']),sel('smartTrendSource','Source',sources)]}
],calculate,present};global.AlpacaTrendLock=module;global.AlpacaIndicators.register(module);
})(window);
