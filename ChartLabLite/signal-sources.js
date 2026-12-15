/* Standard signal event contract. Legacy adapters preserve existing indicator files. */
(function(g){'use strict';
const idOK=x=>typeof x==='string'&&/^[a-z][a-z0-9_-]*$/.test(x);
const legacy={
 trendlock:{name:'TrendLockProPlus',signals:[{id:'green',label:'Reliable momentum',colour:'green'},{id:'grey',label:'Weak initial entry',colour:'grey'},{id:'yellow',label:'Initial entry',colour:'yellow'},{id:'cyan',label:'Pullback continuation',colour:'cyan'},{id:'magenta',label:'Momentum score reconfirmation',colour:'magenta'}],extract:rows=>rows.flatMap((r,index)=>['green','grey','yellow','cyan','magenta'].filter(c=>r[c]).map(type=>({index,type})))},
 trendstructure:{name:'TrendStructure',signals:[{id:'green',label:'Strong recovery',colour:'green'},{id:'grey',label:'Weak recovery',colour:'grey'}],extract(rows,bars,p){let pullbackLow=null,previousRecoveryLow=null;const events=[];rows.forEach((r,index)=>{const b=bars[index];let structural=null;
 if(r.newDay||r.trendBroken){pullbackLow=null;previousRecoveryLow=null;}
 if(r.stage===2)pullbackLow=pullbackLow===null?b.low:Math.min(pullbackLow,b.low);
 if(r.rawSignal){previousRecoveryLow=pullbackLow===null?null:Math.min(pullbackLow,b.low);structural=previousRecoveryLow;pullbackLow=null;}
 if(p.confirmOnNextBar&&r.nextBarConfirmed)structural=previousRecoveryLow===null?null:Math.min(previousRecoveryLow,b.low);
 if(r.stage!==2&&!r.rawSignal)pullbackLow=null;
 if(r.displayedSignal)events.push({index,type:r.displayedStrongTrend?'green':'grey',structural});});return events;}}
};
function definition(m){return m.signalSource||legacy[m.id]||null;}
function validateSource(m){const d=definition(m);if(!d)return null;if(!Array.isArray(d.signals)||!d.signals.length||typeof d.extract!=='function')throw Error('Invalid signalSource: '+m.id);const ids=new Set();for(const s of d.signals){if(!idOK(s.id)||ids.has(s.id)||typeof s.label!=='string'||!s.label.trim()||typeof s.colour!=='string'||!s.colour.trim())throw Error('Invalid signal type: '+m.id);ids.add(s.id);}return d;}
function sources(modules=g.AlpacaIndicators.list()){return modules.flatMap(m=>{const d=validateSource(m);return d?[{id:m.id,name:d.name||m.name,version:m.version||'legacy',signals:d.signals,module:m,definition:d}]:[];});}
function eventsFor(source,bars,p,context){const rows=source.module.calculate(bars,p,context),events=source.definition.extract(rows,bars,p,context);if(!Array.isArray(events))throw Error('Signal events must be an array: '+source.id);return events.map(e=>{if(!e||!Number.isInteger(e.index)||e.index<0||e.index>=bars.length||!source.signals.some(s=>s.id===e.type)||(e.structural!=null&&(!Number.isFinite(e.structural)||e.structural<=0)))throw Error('Invalid signal event: '+source.id);return e;});}
function collect(bars,settings,context,selection,modules){const available=sources(modules),chosen=selection.sources||[],selected=available.filter(s=>chosen.includes(s.id));if(!selected.length||selected.length!==new Set(chosen).size)throw Error('Select available signal sources.');const map=new Map();
 for(const s of selected){const p=settings[s.id];if(!p)throw Error('Missing settings: '+s.id);const types=selection.types?.[s.id]||[];if(!types.length||types.some(t=>!s.signals.some(x=>x.id===t)))throw Error('Select at least one signal type for '+s.name);for(const e of eventsFor(s,bars,p,context)){if(!types.includes(e.type))continue;const t=s.signals.find(t=>t.id===e.type),a=map.get(e.index)||[];a.push({source:s.id,name:s.name,type:e.type,label:t.label,colour:t.colour,structural:e.structural??null});map.set(e.index,a);}}
 return [...map].sort((a,b)=>a[0]-b[0]).flatMap(([index,raw])=>{const unique=raw.filter((e,i)=>raw.findIndex(x=>x.source===e.source&&x.type===e.type)===i),ids=new Set(unique.map(e=>e.source));if(selection.mode==='all'&&ids.size!==selected.length)return [];const lows=unique.map(e=>e.structural).filter(Number.isFinite);return [{index,sources:[...new Set(unique.map(e=>e.name))],colours:[...new Set(unique.map(e=>e.colour))],structural:lows.length?Math.min(...lows):null,events:unique}];});
}
g.ChartLabSignalSources={sources,validateSource,eventsFor,collect};
})(typeof window!=='undefined'?window:globalThis);
