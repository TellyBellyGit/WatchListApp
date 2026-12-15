/* Indicator engine v1.1 — browser-only classic script; modules register independently. */
(function (global) {
  'use strict';
  const registry = new Map();
  function register(module) {
    if (!module.id || registry.has(module.id) || typeof module.calculate !== 'function' || typeof module.present !== 'function') throw new Error('Invalid or duplicate indicator module');
    registry.set(module.id, module);
  }
  function create({dialog, host, button, visibility, onChange}) {
    const states = new Map();
    const controls = new Map();
    const visibilityControls = new Map();
    function reset(module) { states.set(module.id, {...module.defaults}); }
    function sync(module) {
      const values = states.get(module.id);
      const quick=visibilityControls.get(module.id);if(quick)quick.checked=!!values.enabled;
      for (const {field, input, readout} of controls.get(module.id)) {
        if(field.type==='boolean') input.checked=!!values[field.key]; else input.value=values[field.key];
        input.disabled=!!(field.requires && !values[field.requires]);
        if(readout)readout.textContent=values[field.key];
      }
    }
    for (const module of registry.values()) {
      reset(module);
      states.get(module.id).enabled=false; // Startup: custom indicators are opt-in.
      const section=document.createElement('section');
      const title=document.createElement('h3'); title.textContent=module.name; section.append(title);
      const note=document.createElement('p'); note.className='info'; note.textContent=module.description; section.append(note);
      const fields=[]; controls.set(module.id,fields);
      for (const group of module.groups) {
        const caption=document.createElement('div'); caption.className='indicator-group-label'; caption.textContent=group.name; section.append(caption);
        const row=document.createElement('div'); row.className='indicator-fields'; section.append(row);
        for (const field of group.fields) {
          const label=document.createElement('label'); label.className=field.type==='boolean'?'check':'field';
          const input=document.createElement(field.type==='select'?'select':'input'); input.id=module.id+'-'+field.key;
          if(field.type==='select'){for(const option of field.options){const el=document.createElement('option');el.value=option.value;el.textContent=option.label;input.append(el);}}else input.type=field.type==='boolean'?'checkbox':field.type;
          const text=document.createElement('span');text.textContent=field.label;
          if (field.type==='boolean') label.append(input,text); else {label.append(text,input); if(field.min!==undefined)input.min=field.min;if(field.max!==undefined)input.max=field.max;if(field.step!==undefined)input.step=field.step;}
          if(field.help) label.title=field.help;
          let readout=null;
          if(field.type==='range'){const ends=document.createElement('div');ends.className='shade-caption';const left=document.createElement('span'),right=document.createElement('span');left.textContent=field.lowLabel||'Low';right.textContent=field.highLabel||'High';readout=document.createElement('output');ends.append(left,readout,right);label.append(ends);}
          fields.push({field,input,readout}); row.append(label);
          input.addEventListener(field.type==='range'?'input':'change',()=>{
            const values=states.get(module.id);
            if(field.type==='boolean') values[field.key]=input.checked;
            else if(field.type==='number'||field.type==='range') {
              let n=input.valueAsNumber;if(!Number.isFinite(n)){sync(module);return;}
              if(field.min!==undefined)n=Math.max(field.min,n);if(field.max!==undefined)n=Math.min(field.max,n);if(field.step===1)n=Math.round(n);values[field.key]=n;
            } else values[field.key]=input.value;
            sync(module);onChange();
          });
        }
      }
      const resetBtn=document.createElement('button');resetBtn.type='button';resetBtn.textContent='Reset RangePlot defaults'.replace('RangePlot',module.name);resetBtn.addEventListener('click',()=>{reset(module);sync(module);onChange();});section.append(resetBtn);
      host.append(section);sync(module);
    }
    if (!registry.size) {const p=document.createElement('p');p.className='info';p.textContent='No indicator modules loaded. Check the indicators folder.';host.append(p);}
    // Quick controls and detailed settings share the same enabled flag.
    // No module parameters are modified when visibility changes.
    if(visibility && registry.size) {
      const trigger=visibility.querySelector('#indicatorVisibilityBtn');
      const panel=visibility.querySelector('#indicatorVisibilityPanel');
      const list=visibility.querySelector('#indicatorVisibilityList');
      const shortNames={rangeplot:'RangePlot',trendlock:'TrendLockProPlus',trendstructure:'TrendStructure'};
      function setOpen(open){panel.hidden=!open;trigger.setAttribute('aria-expanded',String(open));}
      function setEnabled(module,enabled){states.get(module.id).enabled=enabled;sync(module);}
      for(const module of registry.values()){
        if(!Object.hasOwn(module.defaults,'enabled'))continue;
        const label=document.createElement('label');label.className='iv-option';
        const input=document.createElement('input');input.type='checkbox';input.id='quick-visibility-'+module.id;
        const text=document.createElement('span');text.textContent=shortNames[module.id]||module.name;
        label.append(input,text);list.append(label);visibilityControls.set(module.id,input);sync(module);
        input.addEventListener('change',()=>{setEnabled(module,input.checked);onChange();});
      }
      if(visibilityControls.size){
        visibility.hidden=false;
        trigger.addEventListener('click',()=>setOpen(panel.hidden));
        document.addEventListener('pointerdown',e=>{if(!visibility.contains(e.target))setOpen(false);},true);
        document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();e.stopPropagation();setOpen(false);trigger.focus();}},true);
        const all=enabled=>{for(const id of visibilityControls.keys())setEnabled(registry.get(id),enabled);onChange();};
        visibility.querySelector('#indicatorShowAll').addEventListener('click',()=>all(true));
        visibility.querySelector('#indicatorHideAll').addEventListener('click',()=>all(false));
        button.addEventListener('click',()=>setOpen(false));
      }
    }
    button.addEventListener('click',()=>dialog.showModal());
    function build(bars, context) {
      const output={colors:Array(bars.length).fill(null),series:[],legend:[],statuses:[],replaceEma9:false};
      for(const module of registry.values()){
        const settings=states.get(module.id);if(!settings.enabled)continue;
        const result=module.present(module.calculate(bars,settings,context),settings,{...context,priorSeries:output.series});
        if(result.colors) result.colors.forEach((c,i)=>{if(c)output.colors[i]=c;});
        output.statuses.push(...(result.statuses||[]));output.series.push(...(result.series||[]));output.legend.push(...(result.legend||[]));output.replaceEma9 ||= !!result.replaceEma9;
      }
      return output;
    }
    return {build, getAllSettings:()=>Object.fromEntries([...states].map(([id,p])=>[id,{...p}])), getSettings: id => states.has(id) ? {...states.get(id)} : null};
  }
  global.AlpacaIndicators={register,create,list:()=>[...registry.values()]};
})(window);
