/* Example ChartLab indicator — copy to indicators/ only if you want to install it. */
(function (global) {
  'use strict';
  const defaults={enabled:false,length:10};
  function calculate(bars, settings) {
    const n=Math.max(1,Math.round(settings.length));
    let sum=0;
    return bars.map((b,i)=>{
      sum+=b.close;
      if(i>=n)sum-=bars[i-n].close;
      return i>=n-1?sum/n:null;
    });
  }
  function present(result,settings,{pad=0,theme}) {
    const name='Example SMA '+settings.length;
    return {legend:[name],series:[{
      id:'example-sma-line',name,type:'custom',coordinateSystem:'cartesian2d',silent:true,clip:true,z:6,
      dimensions:['bar','previous','current'],encode:{x:0,y:[1,2],tooltip:[]},
      itemStyle:{color:theme?.ma?.[1]||'#be8a2e'},
      data:result.flatMap((v,i)=>i>0&&Number.isFinite(v)&&Number.isFinite(result[i-1])?[[i+pad,result[i-1],v]]:[]),
      renderItem(params,api){
        const i=api.value(0),a=api.coord([i-1,api.value(1)]),b=api.coord([i,api.value(2)]);
        return {type:'line',shape:{x1:a[0],y1:a[1],x2:b[0],y2:b[1]},style:{stroke:theme?.ma?.[1]||'#be8a2e',lineWidth:1}};
      }
    }]};
  }
  global.AlpacaIndicators.register({
    id:'example-sma',name:'Example SMA',version:'1.0.0',description:'Illustrative simple moving average overlay.',
    defaults,groups:[{name:'Display and parameters',fields:[
      {key:'enabled',label:'Enable Example SMA',type:'boolean'},
      {key:'length',label:'SMA length',type:'number',min:1,max:200,step:1}
    ]}],calculate,present
  });
})(window);
