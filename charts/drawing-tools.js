/* Alpaca ECharts interactive drawings, v1.0. Classic script: works from file://.
 * Host supplies chart, bars and theme; no API credentials or market-data requests.
 */
(function(global){
'use strict';
function create({container,getBars,getPad,getTheme,buttons,hint}){
  const storageKey='alpaca_echarts_drawings_v1';
  const clone=x=>JSON.parse(JSON.stringify(x));
  const uid=()=>global.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  const finite=p=>Array.isArray(p)&&p.length>=2&&p.every(Number.isFinite);
  let records={},storageOK=true,source='demo',symbol='',tool='cursor',magnet=false;
  let chart=null,root=null,layer=null,labels=null,raf=null,index=new Map(),hits=[],selected=null,first=null,hover=null,drag=null,claimed=false;
  const histories=new Map();
  try{const v=JSON.parse(localStorage.getItem(storageKey)||'{}');if(v&&typeof v==='object'&&!Array.isArray(v))records=v;}catch{storageOK=false;}
  const key=()=>JSON.stringify([source,symbol]);
  function items(){let a=records[key()];if(!Array.isArray(a))a=records[key()]=[];for(const d of a)if(d&&!d.id)d.id=uid();return a;}
  const history=()=>{if(!histories.has(key()))histories.set(key(),{undo:[],redo:[]});return histories.get(key());};
  function persist(){try{localStorage.setItem(storageKey,JSON.stringify(records));storageOK=true;}catch{storageOK=false;}syncButtons();}
  function commit(before){if(JSON.stringify(before)===JSON.stringify(items()))return;const h=history();h.undo.push(before);if(h.undo.length>100)h.undo.shift();h.redo=[];persist();}
  function change(fn){const before=clone(items());fn(items());commit(before);refresh();}
  function undo(redo=false){cancelDrag();first=hover=null;const h=history(),from=redo?h.redo:h.undo,to=redo?h.undo:h.redo;if(!from.length)return;to.push(clone(items()));records[key()]=from.pop();selected=null;persist();prompt();refresh();}
  function msg(s=''){hint.textContent=s+(storageOK?'':(s?' · ':'')+'Drawings saved for this tab only.');hint.classList.toggle('warn',!storageOK);}
  const names={buy:'Buy arrow',sell:'Sell arrow',level:'Horizontal level',line:'Trendline',box:'Rectangle',vertical:'Vertical line'};
  function prompt(){msg(({cursor:selected?'Drag drawing or its handles · Double-click for properties · Delete to remove':'',buy:'Click a candle to mark a buy.',sell:'Click a candle to mark a sell.',level:'Click to place a horizontal level.',vertical:'Click to place a vertical line.',line:first?'Move the mouse to align the line; click to finish.':'Click the first point of the trendline.',box:first?'Move the mouse to size the rectangle; click to finish.':'Click the first corner.',erase:'Click a drawing to remove it.'})[tool]||'');syncButtons();}
  function syncButtons(){const h=history();buttons.forEach(b=>{const k=b.dataset.draw;if(k==='undo'||k==='redo'){b.disabled=!h[k].length;return;}b.setAttribute('aria-pressed',String(k==='magnet'?magnet:k===tool));});}
  function select(k){cancelDrag();tool=k;first=hover=null;selected=null;container.classList.toggle('drawing-active',tool!=='cursor');container.style.cursor='';if(chart&&!chart.isDisposed())chart.setOption({dataZoom:[{moveOnMouseMove:tool==='cursor'}]});prompt();refresh();}
  function setScope(s,t){cancelDrag();source=s;symbol=t;selected=first=hover=null;prompt();}
  function rect(){return chart?.getModel()?.getComponent('grid',0)?.coordinateSystem?.getRect();}
  function inRect(p,r){return r&&p[0]>=r.x&&p[0]<=r.x+r.width&&p[1]>=r.y&&p[1]<=r.y+r.height;}
  const bars=()=>getBars();
  function barAt(t){return bars()[index.get(t)];}
  function xAt(t){const i=index.get(t);return i===undefined?NaN:chart.convertToPixel({xAxisIndex:0},i+getPad());}
  function yAt(price){return chart.convertToPixel({yAxisIndex:0},price);}
  function px(a){if(!a)return null;const p=[xAt(a.time),yAt(a.price)];return finite(p)?p:null;}
  function anchor(p,{clamp=false,snap=magnet,requireBar=true}={}){const r=rect();if(!r||!bars().length)return null;const point=clamp?[Math.max(r.x,Math.min(r.x+r.width,p[0])),Math.max(r.y,Math.min(r.y+r.height,p[1]))]:p;if(!inRect(point,r))return null;
    const xy=chart.convertFromPixel({xAxisIndex:0,yAxisIndex:0},point);if(!finite(xy))return null;let i=Math.round(xy[0])-getPad();if((clamp||!requireBar))i=Math.max(0,Math.min(bars().length-1,i));const b=bars()[i];if(!b)return null;
    let price=xy[1];if(snap){const candidates=[b.open,b.high,b.low,b.close].filter(Number.isFinite).map(v=>({v,d:Math.abs(yAt(v)-point[1])})).sort((a,b)=>a.d-b.d);if(candidates[0]?.d<=14)price=candidates[0].v;}
    return {time:b.time,price,date:b.dateET};
  }
  function dist(p,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy,q=l?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l)):0;return Math.hypot(p[0]-a[0]-q*dx,p[1]-a[1]-q*dy);}
  const pointDist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  function add(kind,shape,style,z=102,group=layer){group.add(new global.echarts.graphic[kind]({silent:true,z,shape,style}));}
  function line(a,b,style){add('Line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1]},style);}
  function palette(d){const dark=['dark','tv'].includes(getTheme());return {stroke:d.color||({buy:'#16954f',sell:'#d33b43'}[d.type]||(dark?'#a6b9d0':'#526e91')),lineWidth:d.width||1.4,lineDash:d.style==='dash'?[6,4]:d.style==='dot'?[2,3]:null,fill:'none'};}
  function handle(p,r,d,part,style){if(!inRect(p,r))return;add('Circle',{cx:p[0],cy:p[1],r:4},{fill:'#fff',stroke:style.stroke,lineWidth:1.5},110);hits.push({d,part,test:q=>pointDist(q,p),priority:2});}
  function priceLabel(y,r,d,style){const price=d.a.price,fmt=Number(price).toFixed(Math.abs(price)<1?4:Math.abs(price)<10?3:2);labels.add(new global.echarts.graphic.Text({silent:true,z:120,style:{x:r.x+r.width+2,y,text:fmt,fill:'#fff',backgroundColor:style.stroke,padding:[3,5],font:'11px Arial',verticalAlign:'middle'}}));}
  function draw(d,r,preview=false){if(!d?.a)return;const st=palette(d),active=!preview&&selected===d.id,addHit=(test,part='body')=>{if(!preview)hits.push({d,part,test,priority:1});};if(preview){st.opacity=.75;st.lineDash=[5,3];}
    if(d.type==='buy'||d.type==='sell'){const b=barAt(d.a.time);if(!b)return;const buy=d.type==='buy',p=px({time:b.time,price:buy?b.low:b.high});if(!p||!inRect(p,r))return;const dir=buy?1:-1,x=p[0],y=buy?Math.min(p[1]+4,r.y+r.height-19):Math.max(p[1]-4,r.y+19);const points=[[x,y],[x-6,y+dir*7],[x-2.5,y+dir*7],[x-2.5,y+dir*16],[x+2.5,y+dir*16],[x+2.5,y+dir*7],[x+6,y+dir*7]];add('Polygon',{points},{fill:st.stroke,stroke:active?'#406a9c':st.stroke,lineWidth:active?1.7:.7,opacity:st.opacity},105);addHit(q=>dist(q,[x,y],[x,y+dir*16]));if(active)handle([x,y+dir*16],r,d,'body',st);return;}
    if(d.type==='level'){if(!bars().some(b=>b.dateET===d.a.date))return;const y=yAt(d.a.price);if(!Number.isFinite(y)||y<r.y||y>r.y+r.height)return;const a=[r.x,y],b=[r.x+r.width,y];line(a,b,st);priceLabel(y,r,d,st);addHit(p=>dist(p,a,b));if(active)handle([r.x+r.width/2,y],r,d,'body',st);return;}
    if(d.type==='vertical'){const x=xAt(d.a.time);if(!Number.isFinite(x)||x<r.x||x>r.x+r.width)return;const a=[x,r.y],b=[x,r.y+r.height];line(a,b,st);addHit(p=>dist(p,a,b));if(active)handle([x,r.y+r.height/2],r,d,'body',st);return;}
    const a=px(d.a),b=px(d.b);if(!a||!b)return;
    if(d.type==='line'){line(a,b,st);addHit(p=>dist(p,a,b));if(active){handle(a,r,d,'a',st);handle(b,r,d,'b',st);}}
    if(d.type==='box'){const x=Math.min(a[0],b[0]),y=Math.min(a[1],b[1]),w=Math.abs(a[0]-b[0]),h=Math.abs(a[1]-b[1]);add('Rect',{x,y,width:w,height:h},{...st,fill:'rgba(95,126,166,.10)'},100);const c=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];addHit(p=>Math.min(...c.map((v,i)=>dist(p,v,c[(i+1)%4]))));if(active){handle(a,r,d,'a',st);handle(b,r,d,'b',st);handle([a[0],b[1]],r,d,'ab',st);handle([b[0],a[1]],r,d,'ba',st);}}
  }
  function refresh(){if(!chart||chart.isDisposed()||!root)return;layer.removeAll();labels.removeAll();hits=[];const r=rect();if(!r||r.width<=0||r.height<=0)return;layer.setClipPath(new global.echarts.graphic.Rect({shape:{x:r.x,y:r.y,width:r.width,height:r.height}}));items().forEach(d=>draw(d,r));if(hover&&['buy','sell','level','vertical','line','box'].includes(tool)){if(first||!['line','box'].includes(tool))draw({type:tool,a:first||hover,b:first?hover:undefined},r,true);}if(first&&!hover){const p=px(first);if(p&&inRect(p,r))add('Circle',{cx:p[0],cy:p[1],r:3},{fill:'#6688af'});}chart.getZr().refresh();}
  function schedule(){if(raf!==null)return;raf=requestAnimationFrame(()=>{raf=null;refresh();});}
  function findHit(p){return hits.map(h=>({...h,distance:h.test(p)})).filter(h=>h.distance<=(h.priority===2?9:8)).sort((a,b)=>b.priority-a.priority||a.distance-b.distance)[0];}
  function position(e){const r=container.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];}
  function stop(e){e.preventDefault();e.stopImmediatePropagation();}
  function cancelDrag(){if(!drag)return;const i=items().findIndex(d=>d.id===drag.id);if(i>=0)items()[i]=drag.original;try{container.releasePointerCapture(drag.pointer);}catch{}drag=null;container.style.cursor='';}
  function down(e){claimed=false;if(e.button!==0||!chart||chart.isDisposed()||!inRect(position(e),rect()))return;const p=position(e),hit=findHit(p);
    if(tool==='cursor'){if(!hit){selected=null;prompt();refresh();return;}selected=hit.d.id;drag={id:selected,part:hit.part,original:clone(hit.d),before:clone(items()),start:p,pointer:e.pointerId};claimed=true;try{container.setPointerCapture(e.pointerId);}catch{}container.style.cursor='grabbing';prompt();refresh();stop(e);return;}
    claimed=true;stop(e);
    if(tool==='erase'){if(hit){change(a=>a.splice(a.findIndex(d=>d.id===hit.d.id),1));select('cursor');}return;}
    const a=anchor(p,{requireBar:tool!=='level'});if(!a){msg('Select a real candle, not the empty chart margin.');return;}
    if(['line','box'].includes(tool)&&!first){first=a;hover=a;prompt();refresh();return;}
    const d={id:uid(),type:tool,a:first||a};if(first)d.b=a;if(tool==='buy'||tool==='sell')d.a.price=tool==='buy'?barAt(a.time).low:barAt(a.time).high;change(list=>list.push(d));select('cursor');selected=d.id;prompt();refresh();
  }
  function move(e){if(!chart||chart.isDisposed())return;const p=position(e);if(drag){stop(e);if(e.pointerId!==drag.pointer)return;const a=anchor(p,{clamp:true,snap:magnet});if(!a)return;const d=clone(drag.original),o=drag.original,part=drag.part;
      if(d.type==='level'){const y=chart.convertFromPixel({yAxisIndex:0},Math.max(rect().y,Math.min(rect().y+rect().height,p[1])));if(Number.isFinite(y))d.a.price=magnet?a.price:y;}
      else if(['buy','sell','vertical'].includes(d.type)){d.a=a;const b=barAt(a.time);if(d.type==='buy')d.a.price=b.low;if(d.type==='sell')d.a.price=b.high;}
      else if(part==='a'||part==='b')d[part]=a;
      else if(part==='ab'){d.a={...d.a,time:a.time,date:a.date};d.b.price=a.price;}
      else if(part==='ba'){d.b={...d.b,time:a.time,date:a.date};d.a.price=a.price;}
      else{const start=anchor(drag.start,{clamp:true,snap:false}),end=anchor(p,{clamp:true,snap:false});if(!start||!end)return;let dx=index.get(end.time)-index.get(start.time);const ai=index.get(o.a.time),bi=index.get(o.b.time);dx=Math.max(-Math.min(ai,bi),Math.min(bars().length-1-Math.max(ai,bi),dx));const dy=end.price-start.price;for(const k of ['a','b']){const b=bars()[index.get(o[k].time)+dx];d[k]={time:b.time,date:b.dateET,price:o[k].price+dy};}}
      const i=items().findIndex(x=>x.id===d.id);if(i>=0)items()[i]=d;schedule();return;
    }
    if(tool!=='cursor'){hover=anchor(p,{requireBar:tool!=='level'});schedule();}else container.style.cursor=inRect(p,rect())&&findHit(p)?'grab':'';
  }
  function up(e){if(!drag)return;if(e.pointerId!==drag.pointer)return;stop(e);const before=drag.before;drag=null;try{container.releasePointerCapture(e.pointerId);}catch{}container.style.cursor='';commit(before);prompt();refresh();}
  function removeSelected(){if(!selected)return;change(a=>{const i=a.findIndex(d=>d.id===selected);if(i>=0)a.splice(i,1);});selected=null;prompt();refresh();}
  // Native dialog deliberately kept out of the permanent chart chrome.
  const dialog=document.createElement('dialog');dialog.innerHTML='<div class="dialoghead"><h2>Drawing properties</h2><button type="button" data-close>Close</button></div><form class="dialogbody"><section><div class="form"><label class="field"><span>Colour</span><input type="color" name="color"></label><label class="field"><span>Line width</span><select name="width"><option value="1">Thin</option><option value="1.4">Normal</option><option value="2">Medium</option><option value="3">Thick</option></select></label><label class="field"><span>Line style</span><select name="style"><option value="solid">Solid</option><option value="dash">Dashed</option><option value="dot">Dotted</option></select></label></div><p class="note" data-note></p></section><section><button type="submit" class="primary">Apply</button> <button type="button" data-reset>Use theme default</button></section></form>';document.body.append(dialog);
  const form=dialog.querySelector('form');let editing=null;
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  function properties(d){editing=d.id;const st=palette(d);form.elements.color.value=st.stroke;form.elements.width.value=String(d.width||1.4);form.elements.style.value=d.style||'solid';const arrow=['buy','sell'].includes(d.type);form.elements.width.disabled=arrow;form.elements.style.disabled=arrow;form.elements.color.disabled=arrow;dialog.querySelector('[data-note]').textContent=arrow?'Trade arrows retain their green / red identification.':names[d.type]||'Drawing';dialog.showModal();}
  form.onsubmit=e=>{e.preventDefault();change(a=>{const d=a.find(d=>d.id===editing);if(d&&!['buy','sell'].includes(d.type)){d.color=form.elements.color.value;d.width=Number(form.elements.width.value);d.style=form.elements.style.value;}});dialog.close();};
  dialog.querySelector('[data-reset]').onclick=()=>{change(a=>{const d=a.find(d=>d.id===editing);if(d){delete d.color;delete d.width;delete d.style;}});dialog.close();};
  container.addEventListener('pointerdown',down,true);container.addEventListener('pointermove',move,true);container.addEventListener('pointerup',up,true);container.addEventListener('pointercancel',()=>{cancelDrag();claimed=false;refresh();},true);container.addEventListener('lostpointercapture',()=>{if(drag){cancelDrag();refresh();}},true);
  // Prevent ECharts' compatibility mouse events from initiating a pan when the drawing layer owns the gesture.
  for(const k of ['mousedown','mouseup','click','mousemove'])container.addEventListener(k,e=>{if(claimed&&(k!=='mousemove'||drag))stop(e);},true);
  container.addEventListener('pointerleave',()=>{if(!drag){hover=null;schedule();}},true);
  container.addEventListener('dblclick',e=>{if(tool!=='cursor')return;const h=findHit(position(e));if(h){stop(e);selected=h.d.id;refresh();properties(h.d);}},true);
  buttons.forEach(b=>b.addEventListener('click',()=>{const k=b.dataset.draw;if(k==='undo'||k==='redo')undo(k==='redo');else if(k==='magnet'){magnet=!magnet;syncButtons();msg(magnet?'Magnet on · snaps to nearby OHLC values.':'Magnet off.');}else select(k);}));
  document.addEventListener('keydown',e=>{if(dialog.open||e.target.closest?.('input,textarea,select,[contenteditable=true]'))return;if(e.key==='Escape'){select('cursor');e.preventDefault();}else if(['Delete','Backspace'].includes(e.key)&&selected){e.preventDefault();removeSelected();}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo(e.shiftKey);}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();undo(true);}});
  function attach(next){if(chart!==next){cancelDrag();if(raf!==null){cancelAnimationFrame(raf);raf=null;}chart=next;root=new global.echarts.graphic.Group({silent:true});layer=new global.echarts.graphic.Group({silent:true});labels=new global.echarts.graphic.Group({silent:true});root.add(layer);root.add(labels);chart.on('dataZoom',schedule);}const zr=chart.getZr();zr.remove(root);zr.add(root);index=new Map(bars().map((b,i)=>[b.time,i]));refresh();syncButtons();}
  syncButtons();return {attach,setScope,refresh,snapshot:()=>clone(items()),canPan:()=>tool==='cursor'};
}
global.AlpacaDrawingTools={create};
})(window);
