// ChartLab build-time indicator discovery. Only trusted, self-contained scripts.
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const coreOrder=['rangeplot.js','trendlockproplus.js','trendstructure.js'];
const filenameOK=/^[a-z][a-z0-9_-]*\.js$/;
const forbidden=/(?:^|[-_])(?:config|credentials?|secrets?|keys?|private|backup|example)(?:[-_.]|$)/i;
const begin='<!-- INDICATORS:BEGIN -->',end='<!-- INDICATORS:END -->';
const htmlFile='chart.html';
const validation=String.raw`
const modules=[];
const ids=new Set();
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const str=x=>typeof x==='string'&&x.trim().length>0;
const fail=m=>{throw Error(m);};
window=globalThis;
window.AlpacaIndicators={register(m){
 if(!m||!str(m.id)||!/^[a-z][a-z0-9_-]*$/.test(m.id))fail('Invalid indicator id');
 if(ids.has(m.id))fail('Duplicate indicator id: '+m.id);
 if(!str(m.name)||!str(m.description))fail('Name and description required');
 if(m.version!==undefined&&!str(m.version))fail('Version must be a non-empty string');
 if(!m.defaults||typeof m.defaults!=='object'||typeof m.defaults.enabled!=='boolean')fail('defaults.enabled must be boolean');
 if(typeof m.calculate!=='function'||typeof m.present!=='function')fail('calculate and present functions required');
 if(!Array.isArray(m.groups))fail('groups must be an array');
 const keys=new Set();
 for(const g of m.groups){
  if(!g||!str(g.name)||!Array.isArray(g.fields))fail('Invalid settings group');
  for(const f of g.fields){
   if(!f||!str(f.key)||!str(f.label)||!own(m.defaults,f.key)||keys.has(f.key))fail('Invalid, missing default or duplicate settings field: '+f?.key);
   keys.add(f.key);const d=m.defaults[f.key];
   if(f.requires!==undefined&&typeof m.defaults[f.requires]!=='boolean')fail('Invalid requires setting: '+f.key);
   if(f.type==='boolean'){if(typeof d!=='boolean')fail('Boolean default required: '+f.key);}
   else if(f.type==='number'||f.type==='range'){
    if(!Number.isFinite(d))fail('Finite numeric default required: '+f.key);
    for(const k of ['min','max','step'])if(f[k]!==undefined&&!Number.isFinite(f[k]))fail('Invalid '+k+': '+f.key);
    if((f.min!==undefined&&d<f.min)||(f.max!==undefined&&d>f.max)||(f.step!==undefined&&f.step<=0))fail('Invalid bounds/default: '+f.key);
   }else if(f.type==='select'){
    if(typeof d!=='string'||!Array.isArray(f.options)||!f.options.length||f.options.some(o=>!o||!str(o.value)||!str(o.label))||!f.options.some(o=>o.value===d))fail('Invalid select options/default: '+f.key);
   }else if(f.type==='text'||f.type==='color'){if(typeof d!=='string')fail('String default required: '+f.key);}
   else fail('Unsupported field type: '+f.type);
  }
 }
 if(!keys.has('enabled'))fail('Expose enabled as a settings field');
 ids.add(m.id);modules.push(m);
}};
`;
const smoke=String.raw`
(()=>{
 const bars=Array.from({length:240},(_,i)=>{const p=1+i*.001+Math.sin(i/5)*.03;return {time:1796115600+i*60,dateET:'2026-12-01',timeET:String(4+Math.floor(i/60)).padStart(2,'0')+':'+String(i%60).padStart(2,'0')+':00',open:p,high:p+.02,low:p-.02,close:p+.005,volume:1000+i%13*100};});
 for(const theme of [{panel:'#fffefa',text:'#253043',muted:'#515b6d',ma:['#28805c','#be8a2e','#98434a']},{panel:'#131722',text:'#d1d4dc',muted:'#9598a1',ma:['#66bb6a','#ff9800','#ef5350']}]){
  for(const n of [1,240]){
   const input=bars.slice(0,n).map(b=>Object.freeze({...b}));Object.freeze(input);
   const priorSeries=[],seriesIds=new Set();
   for(const m of modules){
    try{
     const settings={...m.defaults,enabled:true},context={pad:5,theme,interval:'1m'};
     const calculated=m.calculate(input,settings,context);
     if(m.signalSource){const source=ChartLabSignalSources.sources([m])[0];const events=ChartLabSignalSources.eventsFor(source,input,settings,context);if(n>1){for(const k of [Math.floor(n/2),n-1]){const early=ChartLabSignalSources.eventsFor(source,Object.freeze(input.slice(0,k)),settings,context);const key=e=>JSON.stringify([e.index,e.type,e.structural??null]);if(JSON.stringify(early.map(key).sort())!==JSON.stringify(events.filter(e=>e.index<k).map(key).sort()))fail('Signal events differ when future candles are removed');}}}
     const out=m.present(calculated,settings,{...context,priorSeries});
     if(!out||typeof out!=='object'||typeof out.then==='function')fail('present must return a synchronous object');
     for(const k of ['series','legend','statuses','colors'])if(out[k]!==undefined&&!Array.isArray(out[k]))fail(k+' must be an array');
     if(out.colors&&out.colors.length!==n)fail('colors must align with the real candle array');
     for(const s of out.series||[]){if(!s||!str(s.id)||!str(s.name)||!str(s.type))fail('Each series requires id, name and type');if(seriesIds.has(s.id))fail('Duplicate chart series id: '+s.id);seriesIds.add(s.id);priorSeries.push(s);}
    }catch(e){fail(m.id+' smoke test ('+n+' candles): '+e.message);}
   }
  }
 }
})()
`;
export async function discoverIndicators(base=root){
 const dir=path.join(base,'indicators');
 const entries=await fs.readdir(dir,{withFileTypes:true});
 const files=[];
 for(const e of entries){
  if(!/\.js$/i.test(e.name))continue;
  if(!e.isFile()||e.isSymbolicLink()||!filenameOK.test(e.name)||forbidden.test(e.name))throw Error('Unsafe or non-module indicator filename: '+e.name+' (use lowercase module names; keep private/config/backup files outside indicators/)');
  files.push(e.name);
 }
 files.sort((a,b)=>{const rank=f=>coreOrder.includes(f)?coreOrder.indexOf(f):coreOrder.length;return rank(a)-rank(b)||(a<b?-1:a>b?1:0);});
 const context=vm.createContext(Object.create(null),{codeGeneration:{strings:false,wasm:false}});
 vm.runInContext('var window;\n'+validation,context,{timeout:1000});
 vm.runInContext(await fs.readFile(path.join(base,'signal-sources.js'),'utf8'),context,{timeout:1000});
 const items=[];
 for(const file of files){
  const source=await fs.readFile(path.join(dir,file));
  try{
   const before=vm.runInContext('modules.length',context,{timeout:1000});
   new vm.Script(source.toString('utf8'),{filename:'indicators/'+file}).runInContext(context,{timeout:2000});
   if(vm.runInContext('modules.length',context,{timeout:1000})!==before+1)throw Error('Each file must register exactly one indicator');
   vm.runInContext('ChartLabSignalSources.validateSource(modules.at(-1))',context,{timeout:1000});
   const meta=JSON.parse(vm.runInContext('JSON.stringify((({id,name,version=null})=>({id,name,version}))(modules.at(-1)))',context,{timeout:1000}));
   items.push({...meta,file:'indicators/'+file,sha256:createHash('sha256').update(source).digest('hex'),source});
  }catch(e){throw Error('Indicator '+file+': '+e.message);}
 }
 try{vm.runInContext(smoke,context,{timeout:10000});}catch(e){throw Error('Indicator validation: '+e.message);}
 return items;
}
export function generatedHtml(html,items){
 if(html.split(begin).length!==2||html.split(end).length!==2||html.indexOf(begin)>html.indexOf(end))throw Error('Missing or duplicate generated indicator block');
 const tags=items.map(x=>'<script src="./'+x.file+'?v='+x.sha256.slice(0,16)+'"></script>').join('\n');
 return html.slice(0,html.indexOf(begin)+begin.length)+'\n'+tags+'\n'+html.slice(html.indexOf(end));
}
export async function prepareIndicators(base=root){
 const items=await discoverIndicators(base);
 const source=await fs.readFile(path.join(base,htmlFile),'utf8');
 const html=generatedHtml(source,items);
 const manifest=JSON.stringify({schemaVersion:1,indicators:items.map(({source,...x})=>x)},null,2)+'\n';
 // Generated block only; no manual editing of the application source required.
 if(html!==source)await fs.writeFile(path.join(base,htmlFile),html);
 await fs.writeFile(path.join(base,'indicator-manifest.json'),manifest);
 console.log('Validated '+items.length+' indicator module(s): '+items.map(x=>x.id).join(', '));
 return {items,html,manifest};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{await prepareIndicators();}catch(e){console.error('Indicator preparation stopped: '+e.message);process.exitCode=1;}
}
