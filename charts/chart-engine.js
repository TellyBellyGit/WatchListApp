    (function () {
      // =========================================================================
      // 1. DOM REFERENCES & INITIAL STATE
      // =========================================================================
      const symbolInput = document.getElementById('symbolInput');
      const quickSymbolInput = symbolInput;
      const dateInput = document.getElementById('dateInput');
      const rangeSelect = document.getElementById('rangeSelect');
      const intervalButtons=[...document.querySelectorAll('[data-interval]')];
      const intervalSpec={'1m':{api:'1Min',title:'1 minute',label:'1-minute'},'5m':{api:'5Min',title:'5 minutes',label:'5-minute'},'1d':{api:'1Day',title:'Daily',label:'daily'}};
      let selectedInterval='1m',loadedInterval='1m';
      const rangeChoices={intraday:[['1d','1 Day'],['5d','Last 5 Days (Full Sessions)']],daily:[['3mo','Last 3 Months'],['6mo','Last 6 Months'],['12mo','Last 1 Year']]};
      const rangeMemory={intraday:'5d',daily:'12mo'};
      function rangeGroup(interval){return interval==='1d'?'daily':'intraday';}
      function syncIntervalControls(interval){
        selectedInterval=interval;
        intervalButtons.forEach(b=>{const on=b.dataset.interval===interval;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
        const group=rangeGroup(interval);
        if(rangeSelect.dataset.group!==group){rangeSelect.replaceChildren(...rangeChoices[group].map(([v,n])=>new Option(n,v)));rangeSelect.dataset.group=group;rangeSelect.value=rangeMemory[group];}
      }
      rangeSelect.dataset.group='intraday';
      rangeSelect.addEventListener('change',()=>{rangeMemory[rangeGroup(selectedInterval)]=rangeSelect.value;});
      const feedSelect = document.getElementById('feedSelect');
      const sessionFilterSelect = document.getElementById('sessionFilterSelect');
      const apiKeyInput = document.getElementById('apiKeyInput');
      const apiSecretInput = document.getElementById('apiSecretInput');
      const toggleKeysBtn = document.getElementById('toggleKeysBtn');
      
      const previousDayBtn = document.getElementById('previousDayBtn');
      const nextDayBtn = document.getElementById('nextDayBtn');
      const loadBtn = document.getElementById('loadBtn');
      const loadSpinner = document.getElementById('loadSpinner');
      const demoBtn = document.getElementById('demoBtn');
      const exportCsvBtn = document.getElementById('exportCsvBtn');
      const fitBtn = document.getElementById('fitBtn');
      const toggleVwap = document.getElementById('toggleVwap');
      const toggleEma9 = document.getElementById('toggleEma9');
      const toggleEma20 = document.getElementById('toggleEma20');
      const toggleVolMA = document.getElementById('toggleVolMA');
      const toggleEma50=document.getElementById('toggleEma50'),toggleEma200=document.getElementById('toggleEma200');
      const periodInputs=Object.fromEntries([9,20,50,200,'Vol'].map(n=>[n,document.getElementById('period'+n)]));
      const periods={9:9,20:20,50:50,200:200,Vol:20};

      const statusText = document.getElementById('statusText');
      const sessionBreakdownBadge = document.getElementById('sessionBreakdownBadge');
      const cutoffBadge = document.getElementById('cutoffBadge');
      const errorBanner = document.getElementById('errorBanner');
      const errorMessage = document.getElementById('errorMessage');
      const dismissErrorBtn = document.getElementById('dismissErrorBtn');

      const legendSymbol = document.getElementById('legendSymbol');
      const legendSession = document.getElementById('legendSession');
      const legendTime = document.getElementById('legendTime');
      const legendOpen = document.getElementById('legendOpen');
      const legendHigh = document.getElementById('legendHigh');
      const legendLow = document.getElementById('legendLow');
      const legendClose = document.getElementById('legendClose');
      const legendVol = document.getElementById('legendVol');

      const chartContainer = document.getElementById('chartContainer');


      // Store full downloaded dataset and active filtered view
      let allLoadedBars = [];
      let currentBars = [];
      let filteredBars = [], normalDrawingSource = "demo";
      
      let barLookupMap = new Map();
      let currentSymbol = 'ChartLab Lite',loadedDate=null;
      
      // V0.3: ephemeral trade-review executions, scoped to the loaded ticker and review date.
      const tradeBtn=document.getElementById('tradeBtn'),tradeDialog=document.getElementById('tradeDialog');
      let tradeReview=null, matchedTrades=[];
      function validateTradeMarkers(items){
        if(!Array.isArray(items)||items.length>200)throw Error('Supply an array of up to 200 executions.');
        return items.map((m,i)=>{
          const side=String(m?.side||'').toLowerCase(),date=String(m?.date||''),time=String(m?.time||''),price=Number(m?.price);
          if(!['buy','sell'].includes(side)||!validDate(date)||!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time)||!Number.isFinite(price)||price<=0)throw Error('Execution '+(i+1)+': valid side, ET date, time and positive price required.');
          const quantity=m.quantity==null||m.quantity===''?null:Number(m.quantity);
          if(quantity!==null&&(!Number.isFinite(quantity)||quantity<=0))throw Error('Execution '+(i+1)+': invalid quantity.');
          return {side,date,time:time.length===5?time+':00':time,price,...(quantity===null?{}:{quantity})};
        });
      }
      function activeTradeReview(){return tradeReview&&tradeReview.ticker===currentSymbol&&tradeReview.date===loadedDate?tradeReview:null;}
      function matchTradeMarkers(bars,interval,markers){
        const byKey=new Map(bars.map((b,i)=>[interval==='1d'?b.dateET:b.dateET+' '+b.timeET.slice(0,5),i]));
        const matched=[];
        for(const m of markers){
          const minute=Number(m.time.slice(3,5)),bucket=interval==='5m'?Math.floor(minute/5)*5:minute;
          const key=interval==='1d'?m.date:m.date+' '+m.time.slice(0,3)+String(bucket).padStart(2,'0');
          const i=byKey.get(key);if(i!==undefined)matched.push({marker:m,index:i});
        }
        return matched;
      }
      function syncTradeMatches(){
        const review=activeTradeReview();matchedTrades=matchTradeMarkers(currentBars,loadedInterval,review?.markers||[]);
        const count=review?.markers.length||0,missing=count-matchedTrades.length;
        tradeBtn.disabled=loadBtn.disabled||!loadedDate;
        tradeBtn.dataset.markers=String(count>0);tradeBtn.dataset.missing=String(missing>0);
        tradeBtn.textContent=missing?'Trade ('+matchedTrades.length+'/'+count+')':'Trade';
        tradeBtn.title=count?matchedTrades.length+' of '+count+' execution markers matched. '+(missing?'Some execution candles are outside the loaded/filtered data. ':'')+'Edit or clear trade markers.':'Add trade execution markers';
      }
      function tradeFocusZoom(){
        const review=activeTradeReview();if(!review?.focus||!matchedTrades.length)return null;
        const bars=currentBars,{pad,total}=panLayout(bars.length),indices=matchedTrades.map(m=>m.index);
        let first=Math.min(...indices),last=Math.max(...indices);
        if(loadedInterval==='1d'){first=Math.max(0,first-5);last=Math.min(bars.length-1,last+5);}
        else{
          const start=bars[first].time-1800,end=bars[last].time+1800;
          while(first>0&&bars[first-1].time>=start)first--;
          while(last<bars.length-1&&bars[last+1].time<=end)last++;
        }
        const pct=i=>total>1?i/(total-1)*100:0;
        return {start:pct(Math.max(0,pad+first-1)),end:pct(Math.min(total-1,pad+last+1))};
      }
      function tradeSeries(pad){
        if(!matchedTrades.length)return null;
        const executions=matchedTrades.map(m=>m.marker);
        return {id:'trade-executions',name:'Trade executions',type:'custom',coordinateSystem:'cartesian2d',clip:true,z:20,
          dimensions:['bar','execution price','execution index'],encode:{x:0,y:1,tooltip:[]},
          data:matchedTrades.map((m,i)=>[m.index+pad,m.marker.price,i]),
          tooltip:{trigger:'item',showContent:true,formatter:p=>{const m=executions[p.value[2]];return m?(m.side==='buy'?'Entry':'Exit')+' · '+m.date+' '+m.time+' ET<br>Price: $'+m.price+(m.quantity==null?'':'<br>Quantity: '+m.quantity):'';}},
          renderItem(params,api){const m=executions[api.value(2)],point=api.coord([api.value(0),api.value(1)]);if(!m||!point.every(Number.isFinite))return;const [x,y]=point,d=m.side==='buy'?1:-1;return {type:'polygon',shape:{points:[[x,y],[x-6,y+d*10],[x+6,y+d*10]]},style:{fill:m.side==='buy'?'#009b42':'#d32929',stroke:'#fff',lineWidth:.6}};}
        };
      }
      function setTradeMarkers(items,options={}){
        const markers=validateTradeMarkers(items);
        if(!markers.length){tradeReview=null;syncTradeMatches();renderChart(true);return 0;}
        const ticker=String(options.ticker|| (loadedDate?currentSymbol:symbolInput.value)||'').trim().toUpperCase();
        const date=options.date||markers.map(m=>m.date).sort().at(-1);
        if(!/^[A-Z0-9][A-Z0-9.\-]{0,14}$/.test(ticker)||!validDate(date))throw Error('Supply a valid trade ticker and review date.');
        if(markers.some(m=>m.date>date))throw Error('Review date must be on or after the final execution date.');
        tradeReview={ticker,date,markers,focus:options.focus!==false};
        syncTradeMatches();if(activeTradeReview()){const zoom=tradeFocusZoom();if(zoom)manualPriceRange=null;renderChart(true,false,zoom);}
        else if(loadedDate)renderChart(true);
        return markers.length;
      }
      function getTradeMarkers(){const r=tradeReview;return r?{ticker:r.ticker,date:r.date,focus:r.focus,markers:r.markers.map(m=>({...m}))}:null;}
      const concealed=()=>false;
      const displaySymbol=()=>concealed()?'Practice session':currentSymbol;

      // Default date input to today's US Eastern date (or local date formatted YYYY-MM-DD)
      function getDefaultTradingDateString() {
        try {
          const now = new Date();
          // Convert to America/New_York YYYY-MM-DD so users in UK/EU get the active US session date
          const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/New_York',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
          }).formatToParts(now);
          const y = parts.find(p => p.type === 'year').value;
          const m = parts.find(p => p.type === 'month').value;
          const d = parts.find(p => p.type === 'day').value;
          return `${y}-${m}-${d}`;
        } catch (e) {
          return new Date().toISOString().slice(0, 10);
        }
      }

      dateInput.value = getDefaultTradingDateString();

      const localConfig=window.ALPACA_CONFIG||window.API_CONFIG?.alpaca||{};
      apiKeyInput.value=localConfig.keyId||'';apiSecretInput.value=localConfig.secretKey||'';
      toggleKeysBtn.addEventListener('click',()=>{const show=apiKeyInput.type==='password';apiKeyInput.type=apiSecretInput.type=show?'text':'password';toggleKeysBtn.textContent=show?'Hide':'Show';});
      document.getElementById('configFile').addEventListener('change',async e=>{const msg=document.getElementById('configMessage');try{const file=e.target.files[0];if(!file)return;const txt=(await file.text()).trim().replace(/^window\.(?:API_CONFIG|ALPACA_CONFIG)\s*=\s*/,'').replace(/;\s*$/,'');const obj=JSON.parse(txt),c=obj.alpaca||obj;if(typeof c.keyId!=='string'||typeof c.secretKey!=='string'||!c.keyId.trim()||!c.secretKey.trim())throw Error('Configuration must contain Alpaca keyId and secretKey.');apiKeyInput.value=c.keyId.trim();apiSecretInput.value=c.secretKey.trim();msg.textContent='Alpaca keys loaded for this tab.';}catch(err){msg.textContent=err.message;}finally{e.target.value='';}});
      // =========================================================================
      // 2. ECHARTS INITIALIZATION
const themes={
 classic:{name:'Classic / SharpCharts-inspired',desc:'Hollow up candles · framed panels · muted colours',bg:'#e6ebf3',panel:'#fffefa',text:'#253043',muted:'#515b6d',grid:'#d5d9df',frame:'#9aa6b7',up:'#fffefa',upEdge:'#273d34',down:'#bf4245',downEdge:'#942e35',vu:'#94a99d',vd:'#c69a9c',veU:'#6e8978',veD:'#ae7378',ma:['#28805c','#be8a2e','#98434a'],vw:'#536c99',vm:'#596574',font:'Arial, sans-serif',line:1.25,wick:1,gridV:true,frameOn:true},
 paper:{name:'Financial newspaper',desc:'Warm paper · editorial serif type · ink and burgundy',bg:'#f4e8d9',panel:'#fbf3e9',text:'#382e29',muted:'#6b5b50',grid:'#e0d1c0',frame:'#bba997',up:'#fbf3e9',upEdge:'#3b4844',down:'#803d48',downEdge:'#66303a',vu:'#8c9c92',vd:'#b58d8e',veU:'#8c9c92',veD:'#b58d8e',ma:['#316a5b','#b17d37','#893f60'],vw:'#475e82',vm:'#675b52',font:'Georgia, serif',line:1.4,wick:1,gridV:false,frameOn:true},
 minimal:{name:'Minimalist white',desc:'Open space · fine horizontal rules · restrained labels',bg:'#ffffff',panel:'#ffffff',text:'#202a35',muted:'#697786',grid:'#e9edf1',frame:'#e0e5eb',up:'#268877',upEdge:'#268877',down:'#d26063',downEdge:'#d26063',vu:'#a9d2c9',vd:'#e6b9bb',veU:'#a9d2c9',veD:'#e6b9bb',ma:['#27875d','#d38e34','#ba5660'],vw:'#607eae',vm:'#8c98a6',font:'Arial, sans-serif',line:1.2,wick:.9,gridV:false,frameOn:false},
 dark:{name:'Professional dark',desc:'Deep blue-black · subdued grid · thin luminous lines',bg:'#121a26',panel:'#151e2b',text:'#d6e0ec',muted:'#9aabbd',grid:'#2b3747',frame:'#415267',up:'#48b39a',upEdge:'#48b39a',down:'#d76d75',downEdge:'#d76d75',vu:'#3c746d',vd:'#82525e',veU:'#3c746d',veD:'#82525e',ma:['#63c899','#e1af65','#e58b94'],vw:'#e1e7ef',vm:'#91a2b5',font:'Arial, sans-serif',line:1.25,wick:1,gridV:true,frameOn:true},
 tv:{name:'TradingView-inspired',desc:'Neutral charcoal · teal/red candles · crisp axes',bg:'#131722',panel:'#131722',text:'#d1d4dc',muted:'#9598a1',grid:'#272b36',frame:'#363a45',up:'#26a69a',upEdge:'#26a69a',down:'#ef5350',downEdge:'#ef5350',vu:'#266b65',vd:'#853f43',veU:'#266b65',veD:'#853f43',ma:['#66bb6a','#ff9800','#ef5350'],vw:'#e0e3eb',vm:'#9fa8b8',font:'Arial, sans-serif',line:1.35,wick:1,gridV:true,frameOn:false}
};

      const chartTheme = document.getElementById('chartTheme');
      const rendererSelect = document.getElementById('rendererSelect');
      let chart = null;
      let dataMode = 'Enter a ticker';
      // Empty category slots are display-only. They let the real candles pan
      // beyond either edge without fabricating OHLCV records or future dates.
      function panLayout(n) {
        const pad = n ? Math.max(60,n) : 0;
        const total = n + 2*pad;
        const rightGap = n ? Math.max(3,Math.ceil(n*0.10)) : 0;
        const leftGap = n ? Math.max(1,Math.ceil(n*0.015)) : 0;
        const pct = i => total > 1 ? i/(total-1)*100 : 0;
        return {pad,total,fit:n?{start:pct(pad-leftGap),end:pct(pad+n-1+rightGap)}:{start:0,end:100}};
      }
      function chartZoom() {
        const z = chart?.getOption()?.dataZoom?.[0];
        return z && Number.isFinite(z.start) && Number.isFinite(z.end) ? {start:z.start,end:z.end} : panLayout(currentBars.length).fit;
      }

      // Explicit visible-candle auto scale. A manually positioned range stays fixed
      // until reset, a new dataset, or a double-click on the price axis.
      function visiblePriceRange(z=chartZoom()) {
        const bars=currentBars, {pad,total}=panLayout(bars.length);
        if(!bars.length)return null;
        const from=Math.max(0,Math.round(z.start/100*(total-1))-pad);
        const to=Math.min(bars.length-1,Math.round(z.end/100*(total-1))-pad);
        let lo=Infinity,hi=-Infinity;
        for(let i=from;i<=to;i++){const b=bars[i];if(!b)continue;lo=Math.min(lo,b.low);hi=Math.max(hi,b.high);}
        for(const m of matchedTrades){if(m.index>=from&&m.index<=to){lo=Math.min(lo,m.marker.price);hi=Math.max(hi,m.marker.price);}}
        // When panned entirely into blank padding, use the nearest real candle.
        if(!Number.isFinite(lo)||!Number.isFinite(hi)){
          const b=bars[Math.max(0,Math.min(bars.length-1,from))];lo=b.low;hi=b.high;
        }
        if(!Number.isFinite(lo)||!Number.isFinite(hi))return null;
        const span=Math.max(hi-lo,Math.abs(hi)*.005,0.00001), margin=span*.10;
        return {min:Math.max(0,lo-margin),max:hi+margin};
      }
      let appliedPriceRange=null;
      function applyEffectivePriceRange(range){
        if(!chart||chart.isDisposed())return;
        if(range&&appliedPriceRange&&range.min===appliedPriceRange.min&&range.max===appliedPriceRange.max)return;
        appliedPriceRange=range;
        chart.setOption({yAxis:[{min:range?.min??null,max:range?.max??null}]},{silent:true});
        drawings.refresh();
      }
      // Manual price-axis scale: independent of horizontal dataZoom. Capture only
      // gestures that begin in the right-hand gutter of the PRICE panel.
      let manualPriceRange = null, scaleDrag = null, scaleClaimed = false;
      function priceRect() {
        return chart && !chart.isDisposed() ? chart.getModel()?.getComponent('grid',0)?.coordinateSystem?.getRect() : null;
      }
      function onPriceAxis(e) {
        const r=priceRect(), box=chartContainer.getBoundingClientRect();
        if(!r || !currentBars.length) return false;
        const x=e.clientX-box.left,y=e.clientY-box.top;
        return x>=r.x+r.width && x<=box.width && y>=r.y && y<=r.y+r.height;
      }
      function consumeScaleEvent(e){e.preventDefault();e.stopImmediatePropagation();}
      function updatePriceAxis(range) {
        manualPriceRange=range;
        if(!chart || chart.isDisposed())return;
        applyEffectivePriceRange(range||visiblePriceRange());
      }
      chartContainer.addEventListener('pointerdown',e=>{
        scaleClaimed=false;
        if(e.button!==0 || !onPriceAxis(e))return;
        const r=priceRect();
        const min=chart.convertFromPixel({yAxisIndex:0},r.y+r.height);
        const max=chart.convertFromPixel({yAxisIndex:0},r.y);
        if(!Number.isFinite(min)||!Number.isFinite(max)||max<=min)return;
        scaleDrag={pointer:e.pointerId,y:e.clientY,min,max,height:r.height};
        scaleClaimed=true;
        chartContainer.classList.add('price-axis-hover');
        try{chartContainer.setPointerCapture(e.pointerId);}catch{}
        consumeScaleEvent(e);
      },true);
      chartContainer.addEventListener('pointermove',e=>{
        if(!scaleDrag){chartContainer.classList.toggle('price-axis-hover',onPriceAxis(e));return;}
        if(e.pointerId!==scaleDrag.pointer)return;
        consumeScaleEvent(e);
        const d=scaleDrag, span=d.max-d.min, mid=(d.min+d.max)/2;
        // Up stretches candles; down compresses them. Keep the visible midpoint fixed.
        const factor=Math.exp(Math.max(-3,Math.min(3,(e.clientY-d.y)*3/Math.max(1,d.height))));
        const half=span*factor/2;
        const min=mid-half,max=mid+half;
        if(Number.isFinite(min)&&Number.isFinite(max)&&max>min)updatePriceAxis({min,max});
      },true);
      function endPriceDrag(e){
        if(!scaleDrag||e.pointerId!==scaleDrag.pointer)return;
        consumeScaleEvent(e);scaleDrag=null;
        try{if(chartContainer.hasPointerCapture(e.pointerId))chartContainer.releasePointerCapture(e.pointerId);}catch{}
        chartContainer.classList.toggle('price-axis-hover',onPriceAxis(e));
      }
      for(const type of ['pointerup','pointercancel','lostpointercapture'])chartContainer.addEventListener(type,endPriceDrag,true);
      chartContainer.addEventListener('pointerleave',()=>{if(!scaleDrag)chartContainer.classList.remove('price-axis-hover');},true);
      // Suppress compatibility mouse events so ECharts cannot pan at the same time.
      for(const type of ['mousedown','mouseup','mousemove','click'])chartContainer.addEventListener(type,e=>{
        if(scaleClaimed&&(type!=='mousemove'||scaleDrag))consumeScaleEvent(e);
      },true);
      chartContainer.addEventListener('dblclick',e=>{
        if(onPriceAxis(e)){consumeScaleEvent(e);updatePriceAxis(null);}
      },true);

      // Drawing engine is a separate browser-only module.
      const drawings = window.AlpacaDrawingTools ? window.AlpacaDrawingTools.create({
        container:chartContainer,getBars:()=>currentBars,getPad:()=>panLayout(currentBars.length).pad,
        getTheme:()=>chartTheme.value,buttons:[...document.querySelectorAll('[data-draw]')],hint:document.getElementById('drawingHint')
      }) : {attach(){},setScope(){},refresh(){},canPan:()=>true};
      if(!window.AlpacaDrawingTools){document.getElementById('drawingHint').textContent='Drawing tools unavailable — place drawing-tools.js alongside this HTML file.';document.querySelectorAll('[data-draw]').forEach(b=>b.disabled=true);}

      // Free two-axis panning. Register AFTER drawing-tools.js: a drawing hit
      // consumes its own pointer event before this handler can claim the gesture.
      let panDrag=null, panClaimed=false, panFrame=0;
      const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
      function insidePrice(e){const r=priceRect(),b=chartContainer.getBoundingClientRect();return r&&e.clientX-b.left>=r.x&&e.clientX-b.left<r.x+r.width&&e.clientY-b.top>=r.y&&e.clientY-b.top<=r.y+r.height;}
      function applyPan(){
        panFrame=0;const d=panDrag;if(!d||!chart||chart.isDisposed())return;
        const dx=d.xNow-d.x,dy=d.yNow-d.y;
        if(!d.moved&&Math.hypot(dx,dy)<3)return;
        d.moved=true;
        chartContainer.classList.add('chart-panning');
        if(!d.vertical&&Math.abs(dy)>=4)d.vertical=true;
        if(d.vertical){
          const shift=dy*(d.max-d.min)/Math.max(1,d.height);
          updatePriceAxis({min:d.min+shift,max:d.max+shift});
        }
        const width=d.zoom.end-d.zoom.start;
        const start=clamp(d.zoom.start-dx/Math.max(1,d.width)*width,0,Math.max(0,100-width));
        if(Math.abs(dx)>=1||d.lastStart!==null){
          if(d.lastStart!==start){d.lastStart=start;chart.dispatchAction({type:'dataZoom',dataZoomIndex:0,start,end:start+width});}
        }
        drawings.refresh();
      }
      chartContainer.addEventListener('pointerdown',e=>{
        panClaimed=false;
        if(e.button!==0||!currentBars.length||!drawings.canPan()||!insidePrice(e)||scaleDrag)return;
        const r=priceRect(),min=chart.convertFromPixel({yAxisIndex:0},r.y+r.height),max=chart.convertFromPixel({yAxisIndex:0},r.y);
        if(!Number.isFinite(min)||!Number.isFinite(max)||max<=min)return;
        panDrag={pointer:e.pointerId,x:e.clientX,y:e.clientY,xNow:e.clientX,yNow:e.clientY,min,max,width:r.width,height:r.height,zoom:chartZoom(),moved:false,vertical:false,lastStart:null};
        panClaimed=true;try{chartContainer.setPointerCapture(e.pointerId);}catch{}consumeScaleEvent(e);
      },true);
      chartContainer.addEventListener('pointermove',e=>{
        if(!panDrag||e.pointerId!==panDrag.pointer)return;
        consumeScaleEvent(e);panDrag.xNow=e.clientX;panDrag.yNow=e.clientY;
        if(!panFrame)panFrame=requestAnimationFrame(applyPan);
      },true);
      function endPan(e){
        if(!panDrag||panDrag.pointer!==e.pointerId)return;
        consumeScaleEvent(e);if(panFrame){cancelAnimationFrame(panFrame);panFrame=0;}
        if(e.type==='pointerup'){panDrag.xNow=e.clientX;panDrag.yNow=e.clientY;applyPan();}
        panDrag=null;chartContainer.classList.remove('chart-panning');
        try{if(chartContainer.hasPointerCapture(e.pointerId))chartContainer.releasePointerCapture(e.pointerId);}catch{}
      }
      for(const type of ['pointerup','pointercancel','lostpointercapture'])chartContainer.addEventListener(type,endPan,true);
      for(const type of ['mousedown','mouseup','mousemove','click'])chartContainer.addEventListener(type,e=>{if(panClaimed&&(type!=='mousemove'||panDrag))consumeScaleEvent(e);},true);
      // Clear the compatibility-event flag even when an earlier drawing listener
      // claims the next gesture (capture on the document precedes the module).
      document.addEventListener('pointerdown',()=>{panClaimed=false;},true);

      // Price/volume layout. One small divider in the existing inter-panel gap;
      // ratio persists through resizing and style/renderer changes in this tab.
      const volumeDivider=document.getElementById('volumeDivider');
      let volumeShare=.16,dividerDrag=null,layoutFrame=0;
      function panelGeometry(){
        const compact=chartContainer.closest('main').classList.contains('chart-only');
        const h=chartContainer.clientHeight||400,w=chartContainer.clientWidth||800;
        const legendTop=compact?43:49;
        const top=legendTop+(w<760?39:24),bottom=compact?43:52,gap=compact?12:15;
        const available=Math.max(100,h-top-bottom-gap);
        const vh=clamp(Math.round(available*volumeShare),Math.min(38,available*.3),Math.max(38,available-75));
        const ph=available-vh,vt=top+ph+gap;
        return {top,ph,vt,vh,gap,available,legendTop,titleTop:compact?3:9,sliderHeight:compact?12:18,sliderBottom:compact?4:7};
      }
      function syncDivider(g){
        const r=priceRect();if(!r)return;
        volumeDivider.style.left=(chartContainer.offsetLeft+r.x)+'px';
        volumeDivider.style.width=r.width+'px';
        volumeDivider.style.top=(chartContainer.offsetTop+g.vt-g.gap/2)+'px';
        volumeDivider.style.setProperty('--divider-color',themes[chartTheme.value].frame);
        volumeDivider.setAttribute('aria-valuenow',String(Math.round(volumeShare*100)));volumeDivider.hidden=false;
      }
      function resizeWorkspace(){
        layoutFrame=0;if(!chart||chart.isDisposed())return;
        chart.resize();const g=panelGeometry();
        chart.setOption({title:{top:g.titleTop},legend:{top:g.legendTop},grid:[{top:g.top,height:g.ph},{top:g.vt,height:g.vh}],dataZoom:[{}, {height:g.sliderHeight,bottom:g.sliderBottom}]},{silent:true});
        syncDivider(g);drawings.refresh();
      }
      function queueLayout(){if(!layoutFrame)layoutFrame=requestAnimationFrame(resizeWorkspace);}
      function setVolumeShare(v){volumeShare=clamp(v,.07,.45);queueLayout();}
      volumeDivider.addEventListener('pointerdown',e=>{if(e.button!==0)return;const g=panelGeometry();dividerDrag={pointer:e.pointerId,y:e.clientY,share:g.vh/g.available,available:g.available};volumeDivider.classList.add('dragging');try{volumeDivider.setPointerCapture(e.pointerId);}catch{}e.preventDefault();});
      volumeDivider.addEventListener('pointermove',e=>{if(dividerDrag?.pointer!==e.pointerId)return;setVolumeShare(dividerDrag.share-(e.clientY-dividerDrag.y)/dividerDrag.available);e.preventDefault();});
      for(const type of ['pointerup','pointercancel','lostpointercapture'])volumeDivider.addEventListener(type,e=>{if(dividerDrag?.pointer!==e.pointerId)return;dividerDrag=null;volumeDivider.classList.remove('dragging');try{if(volumeDivider.hasPointerCapture(e.pointerId))volumeDivider.releasePointerCapture(e.pointerId);}catch{}});
      volumeDivider.addEventListener('dblclick',()=>setVolumeShare(.16));
      volumeDivider.addEventListener('keydown',e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();setVolumeShare(volumeShare+(e.key==='ArrowUp'?.02:-.02));}else if(e.key==='Home'){e.preventDefault();setVolumeShare(.16);}});

      // Indicator registry and rendering are independent of Alpaca and drawing tools.
      const indicatorsDialog=document.getElementById('indicatorsDialog');
      const indicatorButton=document.getElementById('indicatorsBtn');
      const visibilityRoot=document.getElementById('indicatorVisibility');
      const indicators=window.AlpacaIndicators?window.AlpacaIndicators.create({dialog:indicatorsDialog,host:document.getElementById('indicatorSettings'),button:indicatorButton,visibility:visibilityRoot,onChange:()=>renderChart(true)}):{build:()=>({colors:[],series:[],legend:[],statuses:[],replaceEma9:false})};
      if(!window.AlpacaIndicators){indicatorButton.disabled=true;indicatorButton.title='Place indicator-engine.js in the application folder.';}
      document.getElementById('closeIndicatorsBtn').addEventListener('click',()=>indicatorsDialog.close());
      indicatorsDialog.addEventListener('click',e=>{if(e.target===indicatorsDialog){const r=indicatorsDialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)indicatorsDialog.close();}});
      function renderChart(keepZoom = true, recreate = false, overrideZoom = null) {
        if (!window.echarts) { showError('ECharts could not load. Check your internet connection and refresh.'); return; }
        
        const z = overrideZoom || (keepZoom ? chartZoom() : panLayout(currentBars.length).fit);
        if(recreate && chart){chart.dispose();chart=null;}
        if(!chart){
          chart=echarts.init(chartContainer,null,{renderer:rendererSelect.value});
          chart.on('dataZoom',()=>{if(!manualPriceRange)applyEffectivePriceRange(visiblePriceRange());});
        }
        const effectiveRange=manualPriceRange||visiblePriceRange(z);
        appliedPriceRange=effectiveRange;
        const t=themes[chartTheme.value], bars=currentBars;
        const {pad}=panLayout(bars.length);
        const cat=[...Array.from({length:pad},(_,i)=>'__empty_left_'+i),...bars.map(b=>loadedInterval==='1d'?b.dateET:b.dateET+' '+b.timeET.slice(0,5)),...Array.from({length:pad},(_,i)=>'__empty_right_'+i)];
        const padded=(values,empty=null)=>[...Array(pad).fill(empty),...values,...Array(pad).fill(empty)];
        const blankLabel=v=>String(v).startsWith('__empty_')?'':concealed()?String(v).slice(11):String(v);
        const timeLabel=v=>concealed()?blankLabel(v):blankLabel(v)?(loadedInterval==='1d'?v.slice(0,10):(v.slice(11)==='09:30'?v.slice(5,10)+' 09:30':v.slice(11))):'';
        const fmtPrice=x=>Number(x).toFixed(Math.abs(x)<1?4:Math.abs(x)<10?3:2);
        const axisLabel={color:t.muted,fontSize:10,hideOverlap:true,margin:8};
        const axisLine={show:true,lineStyle:{color:t.frame,width:.8}};
        const splitLine={show:true,lineStyle:{color:t.grid,width:.7}};
        const xbase={type:'category',data:cat,boundaryGap:true,axisLine,axisTick:{show:false},splitLine:{show:t.gridV,lineStyle:{color:t.grid,width:.65}},axisPointer:{label:{show:true,formatter:p=>blankLabel(p.value)}}};
        const ybase={position:'right',axisLine,axisTick:{show:false},axisLabel,splitLine,splitNumber:6};
        const gridBase={left:8,right:68,show:true,backgroundColor:t.panel,borderColor:t.frameOn?t.frame:t.panel,borderWidth:t.frameOn?.8:0};
        const line=(name,field,color)=>({name,type:'line',data:padded(bars.map(b=>b[field])),showSymbol:false,connectNulls:false,lineStyle:{color,width:t.line},itemStyle:{color},silent:true,z:4});
        const directionalEma=(name,field)=>{
          const green=t.ma[0],red=t.ma[2];
          return {id:'base-'+field,name,type:'custom',coordinateSystem:'cartesian2d',silent:true,clip:true,z:4,
            dimensions:['bar','previous EMA','EMA','rising'],encode:{x:0,y:[1,2],tooltip:[]},itemStyle:{color:green},
            data:bars.slice(1).map((b,j)=>[j+1+pad,bars[j][field],b[field],b[field+'Rising']?1:0]),
            renderItem(params,api){const i=api.value(0),a=api.coord([i-1,api.value(1)]),b=api.coord([i,api.value(2)]);return {type:'line',shape:{x1:a[0],y1:a[1],x2:b[0],y2:b[1]},style:{stroke:api.value(3)?green:red,lineWidth:t.line,lineCap:'round'}};}};
        };
        const areas=[];
        for(let i=0;i<bars.length;){let j=i+1;while(j<bars.length&&bars[j].session===bars[i].session&&bars[j].dateET===bars[i].dateET)j++;if(loadedInterval!=='1d'&&bars[i].session!=='REGULAR')areas.push([{xAxis:i+pad,itemStyle:{color:bars[i].session==='PRE-MARKET'?'rgba(130,145,165,.12)':'rgba(100,115,140,.21)'}},{xAxis:j-1+pad}]);i=j;}
        const indicatorOutput=indicators.build(bars,{pad,theme:t,interval:loadedInterval});
        const series=[{name:'Price',type:'candlestick',data:padded(bars.map((b,i)=>{const value=[b.open,b.close,b.low,b.high],c=indicatorOutput.colors[i];return c?{value,itemStyle:{color:c,color0:c,borderColor:c,borderColor0:c}}:value;}),['-','-','-','-']),itemStyle:{color:t.up,color0:t.down,borderColor:t.upEdge,borderColor0:t.downEdge,borderWidth:t.wick},barMaxWidth:13,barMinWidth:1,large:false,z:3,markArea:{silent:true,label:{show:false},data:areas}}];
        const legend=[];
        if(toggleEma9.checked&&!indicatorOutput.replaceEma9){series.push(directionalEma('EMA '+periods[9],'_ema9'));legend.push('EMA '+periods[9]);}
        if(toggleEma20.checked){series.push(directionalEma('EMA '+periods[20],'_ema20'));legend.push('EMA '+periods[20]);}
        if(toggleEma50.checked){series.push(line('EMA '+periods[50],'_ema50','#a7aeb8'));legend.push('EMA '+periods[50]);}
        if(toggleEma200.checked){series.push(line('EMA '+periods[200],'_ema200','#747d89'));legend.push('EMA '+periods[200]);}
        if(toggleVwap.checked&&loadedInterval!=='1d'){series.push(line('VWAP','_vwap',t.vw));legend.push('VWAP');}
        series.push({name:'Volume',type:'bar',xAxisIndex:1,yAxisIndex:1,data:padded(bars.map(b=>({value:b.volume,itemStyle:{color:b.close>=b.open?t.vu:t.vd,borderColor:b.close>=b.open?t.veU:t.veD,borderWidth:t.frameOn?.4:0}}))),barMaxWidth:13,markArea:{silent:true,label:{show:false},data:areas}});
        if(toggleVolMA.checked){series.push({...line('Vol MA'+periods.Vol,'_volMA20',t.vm),id:'volume-ma20',xAxisIndex:1,yAxisIndex:1,lineStyle:{color:t.vm,width:1.2}});
        legend.push('Vol MA'+periods.Vol);}
        series.push(...indicatorOutput.series);legend.push(...indicatorOutput.legend);
        const executions=tradeSeries(pad);if(executions)series.push(executions);
        const legendEl=document.getElementById('chartLegend');
        const indicatorStatuses=indicatorOutput.statuses||[];
        const sourceEl=document.getElementById('chartSource');
        sourceEl.textContent=dataMode+' · '+(bars.length?bars[0].dateET+' — '+bars[bars.length-1].dateET:'No data');
        for(const status of indicatorStatuses){const span=document.createElement('span');span.textContent=' · '+status.text;span.style.color=status.color;span.style.fontWeight='600';sourceEl.append(span);}
        sourceEl.title=sourceEl.textContent;
        document.getElementById('chartInfoRow').style.fontFamily=t.font;
        const geometry=panelGeometry(), {top,ph,vt,vh,legendTop,titleTop,sliderHeight,sliderBottom}=geometry;
        const wrap=document.getElementById('wrap');
        for(const [key,value] of Object.entries({bg:t.bg,panel:t.panel,text:t.text,muted:t.muted,frame:t.frame,grid:t.grid}))document.documentElement.style.setProperty('--lite-'+key,value);
        wrap.style.background=t.bg;wrap.style.color=t.text;wrap.style.borderColor=t.frame;
        // Position the floating control on the existing legend row; it does not take layout space.
        for(const [key,value] of Object.entries({text:t.text,muted:t.muted,frame:t.frame,panel:t.panel,grid:t.grid,hover:t.grid}))visibilityRoot.style.setProperty('--iv-'+key,value);
        document.getElementById('styleName').textContent=t.name;
        document.getElementById('styleDesc').textContent=' · '+t.desc;
        legendEl.style.color=t.text;
        chart.setOption({backgroundColor:t.bg,animation:false,textStyle:{fontFamily:t.font,color:t.text},title:{text:displaySymbol()+' · '+intervalSpec[loadedInterval].title,subtext:'',left:8,top:titleTop,textStyle:{fontFamily:t.font,fontSize:17,fontWeight:'bold',color:t.text},subtextStyle:{fontFamily:t.font,fontSize:10,color:t.muted},itemGap:4},legend:{data:legend,left:8,top:legendTop,itemWidth:19,itemHeight:8,itemGap:16,selectedMode:false,textStyle:{color:t.text,fontSize:11,fontFamily:t.font}},grid:[{...gridBase,top,height:ph},{...gridBase,top:vt,height:vh}],xAxis:[{...xbase,gridIndex:0,axisLabel:{show:false},axisPointer:{label:{show:false}}},{...xbase,gridIndex:1,axisLabel:{...axisLabel,formatter:timeLabel}}],yAxis:[{...ybase,gridIndex:0,scale:true,min:effectiveRange?.min??null,max:effectiveRange?.max??null,axisLabel:{...axisLabel,formatter:fmtPrice}},{...ybase,gridIndex:1,min:0,splitNumber:3,axisLabel:{...axisLabel,formatter:formatVolume}}],axisPointer:{link:[{xAxisIndex:[0,1]}],lineStyle:{color:t.muted,type:'dashed'},label:{backgroundColor:t.muted,color:'#fff'}},tooltip:{trigger:'axis',showContent:false,axisPointer:{type:'cross',crossStyle:{color:t.muted,type:'dashed'}}},dataZoom:[{type:'inside',xAxisIndex:[0,1],...z,filterMode:'filter',zoomOnMouseWheel:true,moveOnMouseMove:drawings.canPan(),moveOnMouseWheel:false},{type:'slider',xAxisIndex:[0,1],...z,filterMode:'filter',left:8,right:68,bottom:sliderBottom,height:sliderHeight,showDataShadow:false,backgroundColor:t.panel,borderColor:t.frame,fillerColor:'rgba(110,140,177,.18)',handleStyle:{color:t.frame,borderColor:t.frame},textStyle:{color:t.muted,fontSize:10},brushSelect:false,showDetail:false}],series},true);
        chart.off('updateAxisPointer');
        chart.on('updateAxisPointer', e=>{const idx=e.axesInfo?.find(a=>a.axisDim==='x')?.value;const i=typeof idx==='number'?idx:cat.indexOf(idx);const b=bars[i-pad];if(b)updateLegend(b);else if(i>=0){legendTime.textContent='--';[legendOpen,legendHigh,legendLow,legendClose,legendVol].forEach(el=>el.textContent='--');}});
        chart.getZr().off('globalout');chart.getZr().on('globalout',()=>{const b=bars.at(-1);if(b)updateLegend(b);});
        const b=bars.at(-1);if(b)updateLegend(b);else{legendSymbol.textContent=currentSymbol;legendSession.textContent='';legendTime.textContent='--';[legendOpen,legendHigh,legendLow,legendClose,legendVol].forEach(el=>el.textContent='--');}
        drawings.attach(chart);syncDivider(geometry);
      }
      new ResizeObserver(queueLayout).observe(chartContainer);
      chartTheme.addEventListener('change',()=>renderChart(true));
      rendererSelect.addEventListener('change',()=>renderChart(true,true));
      document.getElementById('exportChartBtn').addEventListener('click',()=>{if(!chart)return;drawings.refresh();chart.getZr().flush();const type=rendererSelect.value==='svg'?'svg':'png';const link=document.createElement('a');const exportSubtitle=document.getElementById('chartSource').textContent;try{chart.setOption({title:{subtext:exportSubtitle}},{silent:true});chart.getZr().flush();link.href=chart.getDataURL({type,pixelRatio:2,backgroundColor:themes[chartTheme.value].bg});}finally{chart.setOption({title:{subtext:''}},{silent:true});}link.download=currentSymbol+'_'+loadedInterval+'.'+type;link.click();});
      // =========================================================================
      // 3. HELPER FUNCTIONS (UI, MATH, TIMEZONES)
      // =========================================================================
      function showError(msg) {
        errorMessage.textContent = msg;
        errorBanner.classList.remove('hidden');
      }

      function hideError() {
        errorBanner.classList.add('hidden');
        errorMessage.textContent = '';
      }

      function setStatus(htmlMessage, dotColor = 'bg-blue-500') {
        statusText.innerHTML = `<span class="inline-block w-2 h-2 rounded-full ${dotColor}"></span><span>${htmlMessage}</span>`;
      }

      function setLoading(isLoading) {
        
        loadBtn.disabled = isLoading;
        tradeBtn.disabled=isLoading||!loadedDate;
        dateInput.disabled=isLoading;feedSelect.disabled=isLoading;
        quickSymbolInput.disabled = isLoading;
        intervalButtons.forEach(b=>b.disabled=isLoading);
        demoBtn.disabled=isLoading;
        rangeSelect.disabled=isLoading;
        previousDayBtn.disabled = isLoading;
        nextDayBtn.disabled = isLoading;
        if (isLoading) {
          loadSpinner.classList.remove('hidden');
          loadBtn.classList.add('opacity-80');loadBtn.lastChild.textContent='Loading…';
        } else {
          loadSpinner.classList.add('hidden');
          loadBtn.classList.remove('opacity-80');loadBtn.lastChild.textContent='Load';
        }
      }

      function formatNumber(num, decimals = 2) {
        if (num === null || num === undefined || isNaN(num)) return '--';
        return Number(num).toFixed(decimals);
      }

      function formatVolume(vol) {
        if (vol === null || vol === undefined || isNaN(vol)) return '--';
        if (vol >= 1_000_000) return (vol / 1_000_000).toFixed(2) + 'M';
        if (vol >= 1_000) return (vol / 1_000).toFixed(1) + 'K';
        return vol.toString();
      }

      function formatETTimestamp(unixSeconds) {
        const d = new Date(unixSeconds * 1000);
        return new Intl.DateTimeFormat('en-US', {
          timeZone: 'America/New_York',
          year: 'numeric',
          month: 'short',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(d) + ' ET';
      }

      // Extract US Eastern Time metadata & classify session (PRE-MARKET, REGULAR, AFTER-HOURS)
      const etPartsFormatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/New_York',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      });

      function getEasternSessionInfo(unixSeconds) {
        const d = new Date(unixSeconds * 1000);
        const parts = etPartsFormatter.formatToParts(d);
        const getPart = (type) => parts.find((p) => p.type === type)?.value || '00';
        const year = getPart('year');
        const month = getPart('month');
        const day = getPart('day');
        const hour = parseInt(getPart('hour'), 10) % 24;
        const minute = parseInt(getPart('minute'), 10);
        const second = getPart('second');

        const totalMinutes = hour * 60 + minute;
        let session = 'AFTER-HOURS';
        if (totalMinutes >= 4 * 60 && totalMinutes < 9 * 60 + 30) {
          session = 'PRE-MARKET';
        } else if (totalMinutes >= 9 * 60 + 30 && totalMinutes < 16 * 60) {
          session = 'REGULAR';
        }

        const dateET = `${year}-${month}-${day}`;
        const timeET = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${second}`;
        return {
          dateET,
          timeET,
          timestampET: `${dateET} ${timeET} ET`,
          session,
        };
      }

      function applySessionBadgeStyle(session) {
        legendSession.textContent = session;
        if (session === 'PRE-MARKET') {
          legendSession.className = 'text-[10px] font-semibold tracking-wide';
        } else if (session === 'REGULAR') {
          legendSession.className = 'text-[10px] font-semibold tracking-wide';
        } else {
          legendSession.className = 'text-[10px] font-semibold tracking-wide';
        }
      }

      // Compute Exponential Moving Average (EMA)
      function calculateEMA(bars, period) {
        if (!bars || bars.length === 0) return [];
        const k = 2 / (period + 1);
        const result = [];
        let ema = bars[0].close, rising = true;

        for (let i = 0; i < bars.length; i++) {
          const close = bars[i].close;
          const previous = ema;
          ema = i === 0 ? close : close * k + ema * (1 - k);
          if (ema > previous) rising = true;
          else if (ema < previous) rising = false;
          result.push({
            time: bars[i].time,
            value: Number(ema.toFixed(4)),
            rising,
          });
        }
        return result;
      }

      // Compute Cumulative Daily VWAP (resets at the start of each US Eastern trading day)
      function calculateDailyVWAP(bars) {
        if (!bars || bars.length === 0) return [];
        const result = [];
        let currentDay = null;
        let cumPV = 0;
        let cumVol = 0;

        for (let i = 0; i < bars.length; i++) {
          const b = bars[i];
          const dayKey = b.dateET || getEasternSessionInfo(b.time).dateET;
          if (dayKey !== currentDay) {
            currentDay = dayKey;
            cumPV = 0;
            cumVol = 0;
          }

          const typicalPrice = (b.vwap !== undefined && b.vwap !== '' && !isNaN(Number(b.vwap)) && Number(b.vwap) > 0)
            ? Number(b.vwap)
            : (b.high + b.low + b.close) / 3;
          const vol = Number(b.volume) || 0;

          cumPV += typicalPrice * vol;
          cumVol += vol;

          const vwapVal = cumVol > 0 ? cumPV / cumVol : typicalPrice;
          result.push({
            time: b.time,
            value: Number(vwapVal.toFixed(4)),
          });
        }
        return result;
      }

      // Update Top-Left Legend from a bar object
      function updateLegend(bar) {
        if (!bar) return;
        legendSymbol.textContent = displaySymbol();
        const sessionLabel = bar.session || getEasternSessionInfo(bar.time).session;
        applySessionBadgeStyle(sessionLabel);
        legendTime.textContent = concealed()?bar.timeET+' ET':loadedInterval==='1d'?bar.dateET:formatETTimestamp(bar.time);

        const isUp = bar.close >= bar.open;
        const priceColorClass = isUp ? 'text-emerald-400' : 'text-rose-400';

        [legendOpen, legendHigh, legendLow, legendClose].forEach((el) => {
          el.className = priceColorClass;
        });

        legendOpen.textContent = formatNumber(bar.open, bar.close < 1 ? 4 : 2);
        legendHigh.textContent = formatNumber(bar.high, bar.close < 1 ? 4 : 2);
        legendLow.textContent = formatNumber(bar.low, bar.close < 1 ? 4 : 2);
        legendClose.textContent = formatNumber(bar.close, bar.close < 1 ? 4 : 2);
        legendVol.textContent = formatVolume(bar.volume);


      }

      // Render the existing V0.5 session-filtered bars and calculations using ECharts.
      function applySessionFilterAndRender(focusTrade=false) {
        
        const filter=sessionFilterSelect.value;

        filteredBars=loadedInterval==='1d'||filter==='ALL'?allLoadedBars:allLoadedBars.filter(b=>b.session===filter);
        manualPriceRange=null;
        renderVisibleBars(filteredBars,false,null,focusTrade===true);
        
      }

      function renderVisibleBars(filtered,keepZoom=false,zoom=null,focusTrade=false){
        const vwapData=calculateDailyVWAP(filtered), ema9Data=calculateEMA(filtered,periods[9]), ema20Data=calculateEMA(filtered,periods[20]), ema50Data=calculateEMA(filtered,periods[50]), ema200Data=calculateEMA(filtered,periods[200]);
        barLookupMap.clear();
        let volumeSum=0;
        filtered.forEach((b,i)=>{
          b._vwap=loadedInterval==='1d'?null:(vwapData[i]?.value??null);b._ema9=ema9Data[i]?.value??null;b._ema20=ema20Data[i]?.value??null;
          b._ema50=ema50Data[i]?.value??null;b._ema200=ema200Data[i]?.value??null;
          b._ema9Rising=ema9Data[i]?.rising??true;b._ema20Rising=ema20Data[i]?.rising??true;
          volumeSum+=Number(b.volume)||0;
          if(i>=periods.Vol)volumeSum-=Number(filtered[i-periods.Vol].volume)||0;
          b._volMA20=i>=periods.Vol-1?volumeSum/periods.Vol:null;
          barLookupMap.set(b.time,b);
        });
        currentBars=filtered;
        syncTradeMatches();
        renderChart(keepZoom,false,zoom||(focusTrade?tradeFocusZoom():null));
      }

      function renderBarsOnChart(symbol, rawBars, scope, interval=selectedInterval, externalSource=null) {
        
        loadedInterval=interval;
        toggleVwap.disabled=interval==='1d';
        toggleVwap.title=interval==='1d'?'Intraday VWAP is not applicable to daily candles':'';
        sessionFilterSelect.disabled=interval==='1d';
        sessionFilterSelect.title=interval==='1d'?'Session filtering applies only to intraday candles':'';
        document.getElementById('intervalFoot').textContent='US Eastern time · '+intervalSpec[interval].label+' bars';
        const isDemo=scope.startsWith('["demo",');
        const drawingSource=externalSource?'external:'+externalSource:(isDemo?'demo':feedSelect.value);
        // Preserve existing 1-minute drawing storage; isolate other intervals.
        dataMode = externalSource || (isDemo ? "Demo data" : "Alpaca · " + feedSelect.value.toUpperCase());
        normalDrawingSource=interval==='1m'?drawingSource:drawingSource+':'+interval;
        drawings.setScope(normalDrawingSource,symbol);
        // Sort ascending by Unix timestamp (seconds), deduplicate, and tag ET sessions
        const seen = new Set();
        const cleaned = [];

        rawBars
          .slice()
          .sort((a, b) => a.time - b.time)
          .forEach((b) => {
            if (!seen.has(b.time)) {
              seen.add(b.time);
              const etInfo = getEasternSessionInfo(b.time);
              cleaned.push({
                ...b,
                session: interval==='1d'?'DAILY':etInfo.session,
                dateET: etInfo.dateET,
                timeET: etInfo.timeET,
                timestampET: etInfo.timestampET,
              });
            }
          });

        allLoadedBars = cleaned;
        currentSymbol = symbol;loadedDate=dateInput.value;

        // Compute session breakdown counts
        let preCount = 0;
        let regCount = 0;
        let postCount = 0;
        const uniqueDays = new Set();

        cleaned.forEach((b) => {
          uniqueDays.add(b.dateET);
          if (b.session === 'PRE-MARKET') preCount++;
          else if (b.session === 'REGULAR') regCount++;
          else postCount++;
        });

        if (cleaned.length > 0) {
          sessionBreakdownBadge.textContent = interval==='1d'?`${cleaned.length} daily bars`:`${uniqueDays.size}d • Pre: ${preCount} | Reg: ${regCount} | Post: ${postCount}`;
        } else {
          sessionBreakdownBadge.textContent = '';
        }

        applySessionFilterAndRender(true);
      }

      // =========================================================================
      // 5. ALPACA MARKET DATA REST API v2 FETCHER (WITH 15-MIN SIP CLAMP & PAGINATION)
      // =========================================================================
      function etDateTime(day,hour=0){
        const target=Date.parse(day+'T'+String(hour).padStart(2,'0')+':00:00Z');
        let ms=target;
        for(let i=0;i<3;i++){
          const p=getEasternSessionInfo(ms/1000);
          const represented=Date.parse(p.dateET+'T'+p.timeET+'Z');
          ms+=target-represented;
        }
        return new Date(ms);
      }
      function shiftDay(day,days){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
      function dailyStart(day,range){
        const d=new Date(day+'T12:00:00Z'),date=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-parseInt(range,10));
        const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(date,last));return d.toISOString().slice(0,10);
      }
      const barCache=new Map();
      let hostProvider=null;
      async function fetchAlpacaBars({allowCache=false}={}) {
        if(loadBtn.disabled)return false;
        
        hideError();

        const symbol = symbolInput.value.trim().toUpperCase();
        symbolInput.value = symbol;
        quickSymbolInput.value = symbol;

        const selectedDate = dateInput.value || getDefaultTradingDateString(); dateInput.value=selectedDate;
        const rangeMode = rangeSelect.value;
        const interval=selectedInterval, spec=intervalSpec[interval], daily=interval==='1d';
        const feed = feedSelect.value; // 'sip' or 'iex'
        const apiKey = apiKeyInput.value.trim();
        const apiSecret = apiSecretInput.value.trim();
        const cacheKey=JSON.stringify([symbol,selectedDate,rangeMode,interval,feed]);

        if (!/^[A-Z0-9][A-Z0-9.\-]{0,14}$/.test(symbol)) {
          showError('Please enter a valid US stock ticker symbol (e.g., AAPL, NVDA, TSLA).');
          return;
        }
        if (!validDate(selectedDate)) {
          showError('Please select a valid trading date that is not in the future.');
          return;
        }
        if(hostProvider){setLoading(true);try{const result=await hostProvider({ticker:symbol,date:selectedDate,interval,range:rangeMode,feed});const payload=Array.isArray(result)?{bars:result}:result;if(!payload||!Array.isArray(payload.bars))throw Error('Host data provider must return bars.');setLoading(false);window.ChartLabLite.setBars({ticker:symbol,date:selectedDate,interval,bars:payload.bars,source:payload.source||'Watchlist data'});return true;}catch(err){showError(err.message);return false;}finally{setLoading(false);}}
        if(allowCache&&barCache.has(cacheKey)){const cached=barCache.get(cacheKey);if(selectedDate!==getDefaultTradingDateString()||Date.now()-cached.at<60000){renderBarsOnChart(symbol,cached.bars,cacheKey,interval);setStatus('Cached '+cached.bars.length+' bars · '+feed.toUpperCase());cutoffBadge.textContent=cached.cutoff;cutoffBadge.classList.toggle('hidden',!cached.cutoff);return true;}}
        if (!apiKey || !apiSecret) {
          showError('Missing Alpaca API credentials. Open chart settings (gear) to enter or import keys, or load Demo Data to test.');
          return;
        }

        
        // Build start & end ISO timestamps covering full US sessions (04:00 ET pre-market to 20:00 ET after-hours).
        // When '5d' (Last 5 Days) is selected, step back 7 calendar days so at least 5 full US trading sessions are captured across weekends.
        const startDay=daily?dailyStart(selectedDate,rangeMode):shiftDay(selectedDate,rangeMode==='5d'?-10:0);
        const startDateObj=etDateTime(startDay,daily?0:4);
        let endDateObj=daily?etDateTime(shiftDay(selectedDate,1),0):etDateTime(selectedDate,20);
        endDateObj=new Date(endDateObj.getTime()-1);

        const nowMs = Date.now();
        // Alpaca free-tier SIP blocks the most recent 15 minutes; clamp to now - 16 minutes to prevent 403/422 errors
        const safeSipCutoffMs = nowMs - 16 * 60 * 1000;
        const safeIexCutoffMs = nowMs - 5 * 1000;

        let clampedInfo = '';

        if (feed === 'sip' && endDateObj.getTime() > safeSipCutoffMs) {
          endDateObj = new Date(safeSipCutoffMs);
          const etTimeStr = new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/New_York',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
          }).format(endDateObj);
          clampedInfo = `Free SIP cutoff: ${etTimeStr} ET (-16m)`;
          cutoffBadge.textContent = clampedInfo;
          cutoffBadge.classList.remove('hidden');
        } else if (feed === 'iex' && endDateObj.getTime() > safeIexCutoffMs) {
          endDateObj = new Date(safeIexCutoffMs);
          cutoffBadge.textContent = 'Live IEX feed (no 15m lag)';
          cutoffBadge.classList.remove('hidden');
        } else {
          cutoffBadge.classList.add('hidden');
        }

        // Guard against requesting future dates or before pre-market opens
        if (endDateObj.getTime() <= startDateObj.getTime()) {
          showError(`No market bars available yet for ${selectedDate} before pre-market open (04:00 AM ET) or for a future date.`);
          return;
        }

        const startISO = startDateObj.toISOString();
        const endISO = endDateObj.toISOString();
        const rangeLabel = daily?`${rangeSelect.selectedOptions[0].text} (ending ${selectedDate})`:rangeMode==='5d'?`Last 5 Trading Days (ending ${selectedDate})`:selectedDate;

        setLoading(true);
        setStatus(`Fetching ${spec.label} ${feed.toUpperCase()} bars for <strong>${symbol}</strong> • ${rangeLabel}...`, 'bg-amber-400');

        try {
          let allRawBars = [];
          let pageToken = null;
          let pageCount = 0;

          do {
            pageCount++;
            const url = new URL(`https://data.alpaca.markets/v2/stocks/${encodeURIComponent(symbol)}/bars`);
            url.searchParams.set('timeframe', spec.api);
            url.searchParams.set('start', startISO);
            url.searchParams.set('end', endISO);
            url.searchParams.set('limit', '10000');
            url.searchParams.set('adjustment', 'split');
            url.searchParams.set('feed', feed);
            if (pageToken) {
              url.searchParams.set('page_token', pageToken);
            }

            const response = await fetch(url.toString(), {
              method: 'GET',
              headers: {
                'APCA-API-KEY-ID': apiKey,
                'APCA-API-SECRET-KEY': apiSecret,
                'Accept': 'application/json',
              },
            });

            if (!response.ok) {
              let detail = '';
              try {
                const errJson = await response.json();
                detail = errJson.message || JSON.stringify(errJson);
              } catch (_) {
                detail = response.statusText;
              }
              if (response.status === 401 || response.status === 403) {
                throw new Error(`Authentication or feed permission denied (${response.status}): ${detail}`);
              }
              throw new Error(`Alpaca API error (${response.status}): ${detail}`);
            }

            const data = await response.json();
            const bars = Array.isArray(data.bars) ? data.bars : [];
            allRawBars = allRawBars.concat(bars);
            pageToken = data.next_page_token || null;

            if (pageToken) {
              setStatus(`Fetching page ${pageCount + 1} for <strong>${symbol}</strong> (${allRawBars.length} bars loaded)...`, 'bg-amber-400');
            }
          } while (pageToken);

          if (allRawBars.length === 0) {
            renderBarsOnChart(symbol, [], JSON.stringify([feed, symbol, selectedDate, rangeMode]),interval);
            setStatus(`No ${spec.label} bars returned for <strong>${symbol}</strong> (${rangeLabel}).`, 'bg-gray-500');
            showError(`No bars found for ${symbol} (${rangeLabel}). Check if the date is a weekend, US market holiday, or if pre-market hasn't traded yet.`);
            return;
          }

          // Keep only the most recent 5 trading sessions if '5d' was requested (in case 7 calendar days returned 6 trading days)
          let trimmedRawBars = allRawBars.filter(b=>{
            const e=getEasternSessionInfo(Math.floor(new Date(b.t).getTime()/1000));
            return e.dateET>=startDay&&e.dateET<=selectedDate&&(daily||(e.timeET>='04:00:00'&&e.timeET<'20:00:00'));
          });
          if (!daily && rangeMode === '5d') {
            const tradingDates = [];
            const seenDates = new Set();
            trimmedRawBars.forEach((b) => {
              const dStr = getEasternSessionInfo(Math.floor(new Date(b.t).getTime() / 1000)).dateET;
              if (!seenDates.has(dStr)) {
                seenDates.add(dStr);
                tradingDates.push(dStr);
              }
            });
            if (tradingDates.length > 5) {
              const allowedDates = new Set(tradingDates.sort().slice(-5));
              trimmedRawBars = trimmedRawBars.filter((b) => {
                const dStr = getEasternSessionInfo(Math.floor(new Date(b.t).getTime() / 1000)).dateET;
                return allowedDates.has(dStr);
              });
            }
          }

          // Map Alpaca bar format { t, o, h, l, c, v, vw, n } into chart + CSV format
          const formattedBars = trimmedRawBars.map((b) => ({
            time: Math.floor(new Date(b.t).getTime() / 1000),
            open: b.o,
            high: b.h,
            low: b.l,
            close: b.c,
            volume: b.v,
            vwap: b.vw ?? '',
            tradeCount: b.n ?? '',
          }));

          if(formattedBars.length){barCache.set(cacheKey,{bars:formattedBars,at:Date.now(),cutoff:cutoffBadge.classList.contains('hidden')?'':cutoffBadge.textContent});if(barCache.size>20)barCache.delete(barCache.keys().next().value);}
          renderBarsOnChart(symbol, formattedBars, JSON.stringify([feed, symbol, selectedDate, rangeMode]),interval);
          
          setStatus(
            `Loaded <strong>${formattedBars.length}</strong> ${spec.label} bars for <strong>${symbol}</strong> (${feed.toUpperCase()}) · ${rangeLabel}.${daily&&selectedDate===getDefaultTradingDateString()?" Today’s daily candle may be incomplete.":""}`,
            'bg-emerald-400'
          );
          return true;
        } catch (err) {
          console.error(err);
          setStatus(`Failed to load <strong>${symbol}</strong>.`, 'bg-rose-500');
          showError(err.message || 'Network or CORS error while contacting data.alpaca.markets.');
        } finally {
          setLoading(false);
        }
      }

      // =========================================================================
      // 6. DEMO DATA GENERATOR & CSV EXPORTER
      // =========================================================================
      function exportLoadedBarsToCSV() {
        
        if (!allLoadedBars || allLoadedBars.length === 0) {
          showError('No bars loaded yet to export. Click "Load Chart" or "Demo Data" first.');
          return;
        }
        hideError();

        const header = [
          'Timestamp_ET',
          'Date_ET',
          'Time_ET',
          'Session',
          'Open',
          'High',
          'Low',
          'Close',
          'Volume',
          'VWAP',
          'TradeCount',
        ].join(',');

        const rows = allLoadedBars.map((b) =>
          [
            `"${b.timestampET}"`,
            b.dateET,
            b.timeET,
            b.session,
            b.open,
            b.high,
            b.low,
            b.close,
            b.volume,
            b.vwap !== undefined && b.vwap !== '' ? b.vwap : '',
            b.tradeCount !== undefined && b.tradeCount !== '' ? b.tradeCount : '',
          ].join(',')
        );

        const csvContent = [header, ...rows].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);

        const firstDate = allLoadedBars[0].dateET;
        const lastDate = allLoadedBars[allLoadedBars.length - 1].dateET;
        const fileName = firstDate === lastDate
          ? `${currentSymbol}_${loadedInterval}_${loadedInterval==='1d'?'daily':'full_sessions'}_${lastDate}.csv`
          : `${currentSymbol}_${loadedInterval}_${loadedInterval==='1d'?'daily':'full_sessions'}_${firstDate}_to_${lastDate}.csv`;

        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', fileName);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);

        setStatus(`Exported <strong>${allLoadedBars.length}</strong> ${intervalSpec[loadedInterval].label} bars to <strong>${fileName}</strong>.`, 'bg-emerald-400');
      }

      function loadDemoData() {
        
        
        hideError();
        const symbol = 'DEMO';
        symbolInput.value = symbol;
        quickSymbolInput.value = symbol;
        const selectedDate = dateInput.value || getDefaultTradingDateString();
        const interval=selectedInterval,daily=interval==='1d',spec=intervalSpec[interval];
        const numDays = rangeSelect.value === '5d' ? 5 : 1;

        let demoBars = [];
        let price = 185.40;

        // Generate full 16-hour sessions (04:00 ET to 20:00 ET = 960 minutes/day) across selected number of weekdays
        const anchorDate = new Date(`${selectedDate}T09:00:00Z`);
        const sessionDates = [];
        let offset = 0;
        while (daily?shiftDay(selectedDate,-offset)>=dailyStart(selectedDate,rangeSelect.value):sessionDates.length < numDays) {
          const candidate = new Date(anchorDate.getTime() - offset * 24 * 60 * 60 * 1000);
          const dow = candidate.getUTCDay();
          if (dow !== 0 && dow !== 6) {
            sessionDates.unshift(candidate.toISOString().slice(0, 10));
          }
          offset++;
        }

        sessionDates.forEach((dayStr) => {
          // 04:00 ET is 09:00 UTC (EST) / 08:00 UTC (EDT); use 09:00 UTC through 01:00 UTC next day (960 mins)
          const dayStartTs = Math.floor(etDateTime(dayStr,daily?0:4).getTime()/1000);
          if(daily){const open=price,close=Math.max(1,open+(Math.random()-.45)*4),high=Math.max(open,close)+Math.random()*2,low=Math.max(.01,Math.min(open,close)-Math.random()*2);demoBars.push({time:dayStartTs,open,high,low,close,volume:Math.round(1000000+Math.random()*5000000),vwap:'',tradeCount:''});price=close;return;}
          for (let m = 0; m < 960; m++) {
            const time = dayStartTs + m * 60;
            // Minute 330 is 09:30 ET open, minute 720 is 16:00 ET close
            const isRegular = m >= 330 && m < 720;
            const isOpenSpike = m >= 330 && m <= 365;
            const volatility = isOpenSpike ? 0.55 : isRegular ? 0.24 : 0.14;
            const drift = Math.sin((m + price) / 50) * 0.03;

            const open = price;
            const change = (Math.random() - 0.485) * volatility + drift;
            const close = Math.max(1, open + change);
            const high = Math.max(open, close) + Math.random() * (volatility * 0.7);
            const low = Math.min(open, close) - Math.random() * (volatility * 0.7);
            const baseVol = isOpenSpike ? 145000 : isRegular ? 42000 : 8500;
            const volume = Math.floor(baseVol * (0.35 + Math.random() * 1.4));
            const vwap = Number(((open + high + low + close) / 4).toFixed(4));

            demoBars.push({
              time,
              open: Number(open.toFixed(2)),
              high: Number(high.toFixed(2)),
              low: Number(low.toFixed(2)),
              close: Number(close.toFixed(2)),
              volume,
              vwap,
              tradeCount: Math.max(5, Math.floor(volume / 120)),
            });

            price = close;
          }
        });

        if(interval==='5m'){
          const grouped=new Map();
          for(const b of demoBars){const time=Math.floor(b.time/300)*300,prev=grouped.get(time);if(!prev)grouped.set(time,{...b,time,pv:b.vwap*b.volume});else{prev.high=Math.max(prev.high,b.high);prev.low=Math.min(prev.low,b.low);prev.close=b.close;prev.volume+=b.volume;prev.pv+=b.vwap*b.volume;prev.tradeCount+=b.tradeCount;}}
          demoBars=[...grouped.values()].map(({pv,...b})=>({...b,vwap:b.volume?pv/b.volume:''}));
        }
        cutoffBadge.textContent = daily?'Simulated daily bars':`Simulated ${numDays}-Day Full Sessions`;
        cutoffBadge.classList.remove('hidden');

        renderBarsOnChart(symbol, demoBars, JSON.stringify(['demo', symbol, selectedDate, numDays, Date.now()]),interval);
        setStatus(
          `Displaying <strong>${demoBars.length}</strong> simulated ${spec.label} bars for <strong>${symbol}</strong>.`,
          'bg-cyan-400'
        );
      }

      // =========================================================================
      // 7. EVENT LISTENERS
      // =========================================================================
      // Move the selected ET calendar date without local-time or DST drift.
      // Keep the current ticker, range, feed and session filter unchanged.
      function navigateChartDate(direction) {
        if (loadBtn.disabled) return;
        const selected = dateInput.value || getDefaultTradingDateString();
        const day = new Date(`${selected}T00:00:00Z`);
        if (!Number.isFinite(day.getTime())) return;
        day.setUTCDate(day.getUTCDate() + direction);
        const nextDate = day.toISOString().slice(0, 10);
        if (nextDate > getDefaultTradingDateString()) {
          showError('Cannot load a future trading date.');
          return;
        }
        dateInput.value = nextDate;
        return fetchAlpacaBars();
      }
      fitBtn.addEventListener('click',()=>{if(chart){manualPriceRange=null;chart.dispatchAction({type:'dataZoom',...panLayout(currentBars.length).fit});updatePriceAxis(null);drawings.refresh();}});
      
      // Dismiss error banner
      dismissErrorBtn.addEventListener('click', hideError);

      const fullscreenBtn=document.getElementById('fullscreenBtn');
      function syncFullscreen(){const active=!!document.fullscreenElement;fullscreenBtn.setAttribute('aria-pressed',String(active));fullscreenBtn.querySelector('span').textContent=active?'Exit Full Screen':'Full Screen';fullscreenBtn.title=active?'Exit full screen':'Enter full screen (Esc to exit)';queueLayout();}
      fullscreenBtn.addEventListener('click',async()=>{
        try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else showError('Full screen is not supported by this browser. Try F11.');}
        catch{showError('The browser did not allow full screen. Try F11 instead.');}
      });
      document.addEventListener('fullscreenchange',syncFullscreen);
      const settingsDialog=document.getElementById('settingsDialog');
      document.getElementById('settingsBtn').addEventListener('click',()=>settingsDialog.showModal());
      document.getElementById('closeSettingsBtn').addEventListener('click',()=>settingsDialog.close());
      settingsDialog.addEventListener('click',e=>{if(e.target===settingsDialog){const r=settingsDialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)settingsDialog.close();}});

      const standardToggles=[toggleVwap,toggleEma9,toggleEma20,toggleEma50,toggleEma200,toggleVolMA];
      standardToggles.forEach(el=>el.addEventListener('change',()=>renderChart(true)));
      document.getElementById('indicatorShowAll').addEventListener('click',()=>{standardToggles.forEach(el=>el.checked=true);renderChart(true);});
      document.getElementById('indicatorHideAll').addEventListener('click',()=>{standardToggles.forEach(el=>el.checked=false);renderChart(true);});
      function syncStandardLabels(){for(const n of [9,20,50,200])document.getElementById('toggleEma'+n).nextElementSibling.textContent=periods[n]+' EMA';toggleVolMA.nextElementSibling.textContent='Volume MA'+periods.Vol;}
      for(const [n,input] of Object.entries(periodInputs))input.addEventListener('change',()=>{periods[n]=Math.max(1,Math.min(1000,Math.round(Number(input.value)|| (n==='Vol'?20:Number(n)))));input.value=periods[n];syncStandardLabels();renderVisibleBars(currentBars,true);});
      document.getElementById('resetPeriods').addEventListener('click',()=>{for(const [n,input] of Object.entries(periodInputs)){periods[n]=n==='Vol'?20:Number(n);input.value=periods[n];}syncStandardLabels();renderVisibleBars(currentBars,true);});
      previousDayBtn.addEventListener('click',()=>navigateChartDate(-1));nextDayBtn.addEventListener('click',()=>navigateChartDate(1));
      loadBtn.addEventListener('click',()=>fetchAlpacaBars());
      symbolInput.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&!loadBtn.disabled)fetchAlpacaBars();});
      symbolInput.addEventListener('focus',()=>symbolInput.select());
      dateInput.addEventListener('keydown',e=>{if(e.key==='Enter'&&!loadBtn.disabled)fetchAlpacaBars();});
      demoBtn.addEventListener('click',()=>{settingsDialog.close();loadDemoData();});
      exportCsvBtn.addEventListener('click',exportLoadedBarsToCSV);
      sessionFilterSelect.addEventListener('change',applySessionFilterAndRender);
      intervalButtons.forEach(button=>button.addEventListener('click',async()=>{const next=button.dataset.interval;if(loadBtn.disabled||next===selectedInterval)return;rangeMemory[rangeGroup(selectedInterval)]=rangeSelect.value;syncIntervalControls(next);if(dataMode==='Demo data'&&symbolInput.value==='DEMO'){loadDemoData();return;}if(!symbolInput.value.trim()){loadedInterval=next;toggleVwap.disabled=next==='1d';renderChart(false);return;}const success=await fetchAlpacaBars({allowCache:true});if(!success&&loadedInterval!==next)syncIntervalControls(loadedInterval);}));
      const statsBtn=document.getElementById('statsBtn'),statsOverlay=document.getElementById('statsOverlay');
      statsBtn.addEventListener('click',()=>{statsOverlay.hidden=!statsOverlay.hidden;statsBtn.setAttribute('aria-pressed',String(!statsOverlay.hidden));});
      // Manual trade markers: tab-local, no fetching, no drawing storage changes.
      const tradeRows=document.getElementById('tradeRows'),tradeError=document.getElementById('tradeError');
      function appendTradeRow(marker={side:'buy',date:loadedDate||dateInput.value}){
        if(tradeRows.children.length>=200)return;
        const row=document.createElement('div');row.className='trade-row';
        row.innerHTML='<label class="field"><span>Side</span><select class="trade-side"><option value="buy">Entry</option><option value="sell">Exit</option></select></label><label class="field"><span>Date (ET)</span><input class="trade-date" type="date"></label><label class="field"><span>Time (ET)</span><input class="trade-time" type="time" step="1"></label><label class="field trade-price"><span>Price ($)</span><input class="trade-price-input" type="number" step="any" min="0" placeholder="0.0000"></label><button type="button" class="trade-remove" aria-label="Remove execution" title="Remove execution">×</button>';
        row.querySelector('.trade-side').value=marker.side;
        row.querySelector('.trade-date').value=marker.date||loadedDate;row.querySelector('.trade-date').max=loadedDate||getDefaultTradingDateString();
        row.querySelector('.trade-time').value=marker.time||'';row.querySelector('.trade-price-input').value=marker.price??'';
        if(marker.quantity!=null)row.dataset.quantity=marker.quantity;
        row.querySelector('.trade-remove').addEventListener('click',()=>row.remove());tradeRows.append(row);
      }
      function openTradeDialog(){
        if(!loadedDate||loadBtn.disabled)return;
        tradeRows.replaceChildren();tradeError.hidden=true;
        const review=activeTradeReview();
        document.getElementById('tradeContext').textContent=currentSymbol+' · '+loadedDate+' · Review executions';
        const markers=review?.markers||[];
        if(markers.length)markers.forEach(appendTradeRow);else{appendTradeRow({side:'buy',date:loadedDate});appendTradeRow({side:'sell',date:loadedDate});}
        document.getElementById('tradeCoverage').textContent=(markers.length?matchedTrades.length+' of '+markers.length+' markers match the current candles. ':'')+'Only loaded, unfiltered execution candles can display markers. For earlier executions, select an appropriate chart history range.';
        tradeDialog.showModal();
      }
      tradeBtn.addEventListener('click',openTradeDialog);
      document.getElementById('closeTradeBtn').addEventListener('click',()=>tradeDialog.close());
      document.getElementById('addTradeBuy').addEventListener('click',()=>appendTradeRow({side:'buy',date:loadedDate}));
      document.getElementById('addTradeSell').addEventListener('click',()=>appendTradeRow({side:'sell',date:loadedDate}));
      document.getElementById('clearTradeBtn').addEventListener('click',()=>{setTradeMarkers([]);tradeDialog.close();});
      document.getElementById('tradeForm').addEventListener('submit',e=>{
        e.preventDefault();tradeError.hidden=true;
        try{
          const rows=[...tradeRows.children].map(row=>({side:row.querySelector('.trade-side').value,date:row.querySelector('.trade-date').value,time:row.querySelector('.trade-time').value,price:row.querySelector('.trade-price-input').value,quantity:row.dataset.quantity})).filter(m=>m.time||m.price);
          setTradeMarkers(rows,{ticker:currentSymbol,date:loadedDate});tradeDialog.close();
        }catch(err){tradeError.textContent=err.message;tradeError.hidden=false;}
      });
      // Public same-origin integration interface; no credentials in query parameters.
      const params=new URLSearchParams(location.search);
      function normalInterval(value){return ({'1':'1m','5':'5m','daily':'1d','1m':'1m','5m':'5m','1d':'1d'})[String(value||'1m').toLowerCase()]||'1m';}
      function validDate(value){return /^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value&&value<=getDefaultTradingDateString();}
      function selectRequest(ticker,date,interval){const t=String(ticker||'').trim().toUpperCase(),d=date||getDefaultTradingDateString();if(!/^[A-Z0-9][A-Z0-9.\-]{0,14}$/.test(t))throw Error('Invalid ticker.');if(!validDate(d))throw Error('Invalid or future trading date.');symbolInput.value=t;dateInput.value=d;syncIntervalControls(normalInterval(interval));}
      window.ChartLabLite={
        async load(ticker,date,interval='1m'){if(loadBtn.disabled)return false;try{selectRequest(ticker,date,interval);return !!(await fetchAlpacaBars({allowCache:true}));}catch(e){showError(e.message);return false;}},
        setBars({ticker,date,interval='1m',bars,source='Watchlist data'}){if(loadBtn.disabled)throw Error('Chart is loading.');selectRequest(ticker,date,interval);if(!Array.isArray(bars))throw Error('bars must be an array.');const cleaned=bars.map(b=>{const t=typeof b.time==='number'?b.time:Date.parse(b.t||b.time)/1000;const result={time:t,open:Number(b.open??b.o),high:Number(b.high??b.h),low:Number(b.low??b.l),close:Number(b.close??b.c),volume:Number(b.volume??b.v),vwap:b.vwap??b.vw??''};if(!Number.isFinite(t)||!Number.isFinite(new Date(t*1000).getTime())||![result.open,result.high,result.low,result.close,result.volume].every(Number.isFinite)||result.volume<0||result.low>Math.min(result.open,result.close)||result.high<Math.max(result.open,result.close))throw Error('Invalid OHLCV bar.');return result;});if(cleaned.some(b=>getEasternSessionInfo(b.time).dateET>dateInput.value))throw Error('Host bars extend beyond the requested date.');hideError();cutoffBadge.classList.add('hidden');renderBarsOnChart(symbolInput.value,cleaned,'external',selectedInterval,String(source).slice(0,80));statusText.textContent='Received '+cleaned.length+' bars from host app.';return cleaned.length;},
        setTradeMarkers,
        getTradeMarkers,
        clearTradeMarkers(){return setTradeMarkers([]);},
        setDataProvider(provider){if(provider!==null&&typeof provider!=='function')throw Error('Expected a function or null.');hostProvider=provider;},
        setCredentials({keyId,secretKey}){apiKeyInput.value=String(keyId||'');apiSecretInput.value=String(secretKey||'');},
        getState:()=>({ticker:currentSymbol,date:loadedDate,interval:loadedInterval,barCount:currentBars.length,source:dataMode})
      };
      dateInput.max=getDefaultTradingDateString();
      const initialTicker=params.get('ticker')||params.get('symbol');const theme=params.get('theme');if(Object.hasOwn(themes,theme))chartTheme.value=theme;
      let initialDate=params.get('date'),tradeParamError=null;
      const urlMarkers=[];
      try{
        for(const [prefix,side] of [['entry','buy'],['exit','sell']]){
          const date=params.get(prefix+'Date'),time=params.get(prefix+'Time'),price=params.get(prefix+'Price');
          if(date!==null||time!==null||price!==null)urlMarkers.push({side,date:date||initialDate,time,price});
        }
        if(urlMarkers.length){const clean=validateTradeMarkers(urlMarkers);initialDate=initialDate||clean.map(m=>m.date).sort().at(-1);setTradeMarkers(clean,{ticker:params.get('demo')==='1'?'DEMO':initialTicker,date:initialDate,focus:params.get('focus')!=='0'});}
      }catch(err){tradeParamError=err.message;}

      if(params.get('stats')==='0'){statsOverlay.hidden=true;statsBtn.setAttribute('aria-pressed','false');}
      if(params.get('demo')==='1'){syncIntervalControls(normalInterval(params.get('interval')));if(validDate(initialDate||''))dateInput.value=initialDate;loadDemoData();if(tradeParamError)showError(tradeParamError);}
      else {syncIntervalControls(normalInterval(params.get('interval')));loadedInterval=selectedInterval;toggleVwap.disabled=loadedInterval==='1d';renderChart(false);if(initialTicker)window.ChartLabLite.load(initialTicker,initialDate,params.get('interval')).then(ok=>{if(ok&&tradeParamError)showError(tradeParamError);});else if(tradeParamError)showError(tradeParamError);}
    })();
