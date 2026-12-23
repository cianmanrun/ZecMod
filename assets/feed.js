import {watchConfig,watchMarket} from './market.js';

const blank={mint:null,priceData:null,lastTick:null,dir:null,fills:[],candles:[],overview:null,holders:[],zcash:null,hashes:{},pool:null,mode:'clear'};
export function useFeed(R,hash,pin) {
  const [data,set]=R.useState(blank);
  const writer=R.useRef(null);
  R.useEffect(()=>{
    let stop, current=-1;
    const start=config=>{
      if(current===config.revision){set(x=>({...x,configError:false}));return}
      stop?.();
      current=config.revision;
      set({...blank,...config});
      if(config.mint)stop=watchMarket(config.mint,patch=>set(old=>old.revision===config.revision?{...old,...patch}:old));
    };
    writer.current=mint=>start({mode:mint?'test':'clear',mint,revision:Date.now()});
    if(location.search==='?preview'&&['localhost','127.0.0.1'].includes(location.hostname)){
      writer.current(window.__ZECMOD_MINT__||null);
      return ()=>stop?.();
    }
    const end=watchConfig(start,()=>set(x=>({...x,configError:true})));
    return ()=>{end();stop?.()};
  },[]);
  const rate=data.priceData?.supply>0?pin/data.priceData.supply:null;
  R.useEffect(()=>{
    if(!rate||!data.fills.length)return;
    let active=true;
    Promise.all(data.fills.map(async item=>[item.tx,await hash(item.tx+':'+(item.side==='buy'?Math.floor(item.amount*rate):'nullifier'))]))
      .then(result=>{if(active)set(s=>({...s,hashes:Object.fromEntries(result)}))})
      .catch(()=>{if(active)set(s=>({...s,hashes:{}}))});
    return ()=>{active=false};
  },[rate,data.fills]);
  return R.useMemo(()=>({...data,setMintRemote:async mint=>writer.current?.(mint),wantCandles:()=>{},refreshHolders:()=>{}}),[data]);
}

export function tickerLine(h,m){
  if(!m.mint)return m.configError?h('div',{className:'market-line',role:'status',children:'Mint configuration unavailable · reconnecting'}):null;
  const link=(href,children)=>h('a',{href,children,target:'_blank',rel:'noreferrer'});
  return h('div',{className:'market-line',role:'status',children:[
    h('span',{className:'market-tag',children:(m.mode==='test'?'TEST · ':'')+(m.priceData?.symbol||'Solana')}),
    link('https://solscan.io/token/'+m.mint,m.mint),
    m.price!=null?h('span',{children:'$'+m.price.toPrecision(6)}):null,
    m.configError?'Config offline · retrying':m.quoteError?'Quote unavailable · retrying':m.priceData?'Jupiter · '+new Date(m.lastTick).toISOString().slice(11,19)+' UTC':'Fetching quote…',
    m.pool?link('https://www.geckoterminal.com/solana/pools/'+m.pool,'Pool ↗'):null,
    h('div',{className:'market-note',children:(m.mode==='test'?'External token for testing. ':'')+
      'Price and supply via Jupiter. '+(m.historyError?'Pool feed delayed. Showing available observations. ':m.pool?'Selected pool trades and candles via GeckoTerminal. ':'Checking for a priced pool. ')+
      'Dust, fees, reserves and note counts are calculations on sampled trades, not verified on-chain actions.'})
  ]});
}
