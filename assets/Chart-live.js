import {_,v,y} from "./index-live.js";
const R=y(v(),1), jsx=_(), h=(tag,p,key)=>Array.isArray(p.children)?jsx.jsxs(tag,p,key):jsx.jsx(tag,p,key);
const usd=x=>'$'+Number(x).toLocaleString('en-US',{maximumFractionDigits:2});
const compact=x=>'$'+new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2}).format(x);
const utc=t=>new Date(t).toISOString().slice(11,16);
function Plot({candles,supply,floorTotal}){
  const ref=R.useRef(null);
  const [width,resize]=R.useState(400),[hover,set]=R.useState(null);
  R.useEffect(()=>{
    const obs=new ResizeObserver(([entry])=>resize(Math.max(190,entry.contentRect.width)));
    obs.observe(ref.current);return ()=>obs.disconnect();
  },[]);
  const bars=supply?candles.filter(x=>x.c>0):[], n=bars.length;
  const values=bars.map(x=>x.c*supply), bottom=168, left=69, right=width-10;
  const points=[];
  const first=bars[0]?.t,last=bars.at(-1)?.t;
  let low=Math.min(...values),high=Math.max(...values);
  const pad=(high-low||high)*.09;
  low=Math.max(0,low-pad);high+=pad;
  const x=t=>n===1?(left+right)/2:left+(right-left)*(t-first)/(last-first);
  const y=val=>8+(bottom-8)*(high-val)/(high-low);
  const i=hover==null?n-1:Math.min(n-1,Math.max(hover,0));
  const move=e=>{
    const mouse=e.clientX-e.currentTarget.getBoundingClientRect().left;
    set(bars.reduce((a,b,j)=>Math.abs(x(b.t)-mouse)<Math.abs(x(bars[a].t)-mouse)?j:a,0));
  };
  if(n){
    for(let k=0;k<4;k++){
      const v=low+(high-low)*k/3;
      points.push(h('g',{children:[h('line',{x1:left,x2:right,y1:y(v),y2:y(v),stroke:'#303030'}),h('text',{x:left-8,y:y(v)+3,textAnchor:'end',children:compact(v)})]},'y'+k));
    }
    const line=bars.map((b,j)=>x(b.t)+','+y(values[j])).join(' ');
    if(n>1){
      points.push(h('polygon',{points:left+','+bottom+' '+line+' '+right+','+bottom,fill:'#fec41a',fillOpacity:.09},'area'));
      points.push(h('polyline',{points:line,fill:'none',stroke:'#fec41a',strokeWidth:1.5},'path'));
    }
    for(const k of new Set([0,Math.floor((n-1)/2),n-1])){
      if(k!==0&&k!==n-1&&(x(bars[k].t)-left<60||right-x(bars[k].t)<60))continue;
      points.push(h('text',{x:x(bars[k].t),y:186,textAnchor:k===0?'start':k===n-1?'end':'middle',children:utc(bars[k].t)},'x'+k));
    }
    points.push(h('line',{x1:x(bars[i].t),x2:x(bars[i].t),y1:8,y2:bottom,stroke:'#888',strokeDasharray:'2 4'},'cursor'));
    points.push(h('circle',{cx:x(bars[i].t),cy:y(values[i]),r:3.5,fill:'#fec41a'},'point'));
  }
  return h('div',{ref,className:'market-plot',children:n?[
    h('div',{className:'market-tip',children:utc(bars[i].t)+' UTC  ·  '+usd(values[i])+'  ·  '+n+' samples'}),
    h('svg',{width,height:194,viewBox:'0 0 '+width+' 194',tabIndex:0,role:'img','aria-label':'Market capitalization from one-minute observations. Arrow keys inspect observations.',
      onPointerMove:move,onPointerLeave:()=>set(null),onBlur:()=>set(null),
      onKeyDown:e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();set(Math.max(0,Math.min(n-1,i+(e.key==='ArrowRight'?1:-1))))}},
      children:points}),
    h('div',{className:'market-tip',children:'Current supply × price · '+(floorTotal!=null?'Model floor '+usd(floorTotal):'No floor estimate')})
  ]:'Waiting for market observations.'});
}
export {Plot as t};
