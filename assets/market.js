// Read only. The runtime branch is writable solely through repository permissions.
const CONFIG = 'https://raw.githubusercontent.com/cianmanrun/ZecMod/refs/heads/runtime/mint.json';
const GT = 'https://api.geckoterminal.com/api/v2/networks/solana/pools/';
const DEX = 'https://api.dexscreener.com/latest/dex/tokens/';
const KEY = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const num = a => a != null && a !== '' && Number.isFinite(+a) ? +a : null;
const sum = (a,b) => num(a) == null || num(b) == null ? null : +a + +b;

async function json(url, signal, timeout=8500) {
  const reply = await fetch(url,{cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer',
    signal:AbortSignal.any([signal,AbortSignal.timeout(timeout)])});
  if(!reply.ok) throw Error(String(reply.status));
  return reply.json();
}
const GH='https://api.github.com/repos/cianmanrun/ZecMod/contents/mint.json?ref=runtime';
const TOPIC='zecmod-sync-d678ad43a3144c98bab70d61';
// Last verified release. Older CDN snapshots must never undo this revision.
const RELEASE={mode:'live',mint:'DV3mZGuFc17v1NFacx5siBuFq64hMtEtK5aDEai3pump',revision:1798061906464};
export function watchConfig(commit, unavailable) {
  const ctrl=new AbortController(),signal=ctrl.signal;
  let revision=RELEASE.revision, timer, stream, requested=0, busy=false, queued=false, attempts=0, lastHint=0;
  async function read(){
    try{
      const res=await fetch(GH+'&ts='+Date.now(),{headers:{Accept:'application/vnd.github.raw+json'},
        cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
        signal:AbortSignal.any([signal,AbortSignal.timeout(4800)])});
      if(res.ok)return await res.json();
    }catch{}
    const reads=await Promise.allSettled([CONFIG,CONFIG.replace('/refs/heads/','/')].map(url=>
      json(url+'?t='+Date.now(),signal,4500)));
    const current=reads.filter(r=>r.status==='fulfilled').map(r=>r.value).sort((a,b)=>b.revision-a.revision)[0];
    if(!current)throw Error('config unavailable');
    return current;
  }
  async function tick(){
    if(signal.aborted||document.hidden)return;
    if(busy){queued=true;return}
    clearTimeout(timer);
    busy=true;
    let delay=120000;
    try{
      const v=await read();
      if(signal.aborted)return;
      if(!Number.isSafeInteger(v.revision)||!['clear','test','live'].includes(v.mode)||
        (v.mode==='clear'?v.mint!==null:typeof v.mint!=='string'||!KEY.test(v.mint)))throw Error('bad config');
      if(v.revision>=revision){
        revision=v.revision;commit(v);
        try{localStorage.setItem("zecmod:verified-mint",JSON.stringify(v))}catch{}
      }
      if(revision<requested&&attempts++<2)delay=1300;
    }catch{
      if(!signal.aborted)unavailable();
      delay=20000;
    }finally{
      busy=false;
      if(!signal.aborted) timer=setTimeout(tick,queued?100:delay);
      queued=false;
    }
  }
  // A notification is only a wake-up hint. A contract is never read from the relay.
  function connect(){
    if(signal.aborted||document.hidden||stream)return;
    stream=new EventSource('https://ntfy.sh/'+TOPIC+'/sse?since=20s');
    stream.onmessage=ev=>{
      try{
        const notice=JSON.parse(ev.data),rev=Number(notice.message);
        if(notice.event!=='message'||!Number.isSafeInteger(rev)||rev<=revision||Date.now()-lastHint<4000)return;
        lastHint=Date.now();requested=rev;attempts=0;tick();
      }catch{}
    };
  }
  function resume(){
    if(document.hidden){clearTimeout(timer);stream?.close();stream=null;return}
    connect();tick();
  }
  let initial=RELEASE;
  try{
    const cached=JSON.parse(localStorage.getItem('zecmod:verified-mint'));
    if(cached && Number.isSafeInteger(cached.revision) && cached.revision>revision &&
      (cached.mode==='clear'?cached.mint===null:['test','live'].includes(cached.mode)&&KEY.test(cached.mint))){
      initial=cached;revision=cached.revision;
    }
  }catch{}
  commit(initial);
  resume();
  window.addEventListener('online',resume);
  document.addEventListener('visibilitychange',resume);
  return ()=>{ctrl.abort();stream?.close();clearTimeout(timer);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume)};
}

export function trades(data,mint) {
  const unique=new Map();
  for(const {attributes:q} of data?.data||[]){
    const buy=q.to_token_address===mint;
    if(!buy && q.from_token_address!==mint || q.is_anomalous || !q.tx_hash || unique.has(q.tx_hash)) continue;
    const amount=num(buy?q.to_token_amount:q.from_token_amount);
    const t=Date.parse(q.block_timestamp);
    const priceUsd=num(buy?q.price_to_in_usd:q.price_from_in_usd);
    if(!Number.isFinite(t)||!(amount>0)||!(priceUsd>0))continue;
    unique.set(q.tx_hash,{t,amount,tx:q.tx_hash,owner:q.tx_from_address||'',side:buy?'buy':'sell',
      priceUsd,volumeUsd:num(q.volume_in_usd)??amount*priceUsd});
  }
  return [...unique.values()].sort((a,b)=>b.t-a.t);
}

export function bars(history,fills,ticks=[]) {
  const samples=new Map();
  for(const c of history) if(c[4]>0 && c[0]>0) samples.set(c[0]*1000,{t:c[0]*1000,c:+c[4]});
  for(const v of fills){
    const t=Math.floor(v.t/60000)*60000;
    if(!samples.has(t))samples.set(t,{t,c:v.priceUsd});
  }
  for(const v of ticks) if(!samples.has(v.t) || (v===ticks.at(-1) && v.t>=Math.floor(Date.now()/60000)*60000))samples.set(v.t,v);
  return [...samples.values()].filter(b=>b.t>Date.now()-21600000 && b.t<=Date.now()).sort((a,b)=>a.t-b.t);
}

export function candidates(data,mint){
  return (data?.pairs||[]).filter(p=>p.chainId==='solana' && KEY.test(p.pairAddress) &&
    p.baseToken?.address===mint && num(p.priceUsd)>0 && (p.liquidity?.usd>0 || (p.dexId==='pumpfun' && !p.liquidity && sum(p.txns?.m5?.buys,p.txns?.m5?.sells)>0)))
    .sort((a,b)=>Number(b.txns?.m5?.buys+b.txns?.m5?.sells>0)-Number(a.txns?.m5?.buys+a.txns?.m5?.sells>0)
      ||(b.liquidity?.usd||0)-(a.liquidity?.usd||0));
}

export function watchMarket(mint, update){
  const ctrl=new AbortController(), signal=ctrl.signal, timers=new Set(), listeners=[];
  const push=data=>{if(!signal.aborted)update(data)};
  let market=null, fills=[],history=[],ticks=[],pool='',priceTime=0,networkTime=0;
  const refreshBars=()=>push({candles:bars(history,fills,ticks)});
  function repeat(fn,ms,onFailure) {
    let busy=false, timer;
    async function run(){
      if(busy||signal.aborted)return;
      clearTimeout(timer);timers.delete(timer);
      busy=true;
      try { if(!document.hidden)await fn() } catch { if(!signal.aborted)onFailure?.() }
      finally {busy=false}
      if(!signal.aborted){timer=setTimeout(run,ms);timers.add(timer)}
    }
    run();listeners.push(run);
  }
  async function quote() {
    let item;
    for(const domain of ['api.jup.ag','lite-api.jup.ag']){
      try{
        const list=await json('https://'+domain+'/tokens/v2/search?query='+mint,signal,5000);
        item=list.find(a=>a.id===mint && a.usdPrice>0 && (a.circSupply>0||a.totalSupply>0));
        if(item)break;
      }catch {if(signal.aborted)return}
    }
    if(!item)throw Error('no market data');
    const at=Date.parse(item.updatedAt);
    if(at<priceTime)return;
    const stats=item.stats24h||{};
    market={mint,symbol:item.symbol,price:+item.usdPrice,supply:+(item.circSupply||item.totalSupply),amount:String(item.totalSupply??item.circSupply),
      decimals:item.decimals,slot:item.priceBlockId??'',createdAt:Date.parse(item.createdAt)||null,
      tokenProgram:item.tokenProgram||'',source:'Jupiter'};
    priceTime=at||Date.now();
    const t=Math.floor(priceTime/60000)*60000;
    ticks=ticks.filter(x=>x.t!==t).slice(-359);
    ticks.push({t,c:market.price});
    push({priceData:market,lastTick:priceTime,quoteError:false,
      overview:{holders:num(item.holderCount),liquidity:num(item.liquidity),
        volume24h:sum(stats.buyVolume,stats.sellVolume),trades24h:sum(stats.numBuys,stats.numSells)}});
    refreshBars();
  }
  async function pools(){
    let pairs=[];
    try{pairs=candidates(await json(DEX+mint,signal),mint)}catch{}
    if(!pairs.length){
      const list=await json('https://api.geckoterminal.com/api/v2/networks/solana/tokens/'+mint+'/pools',signal);
      pairs=(list.data||[]).filter(p=>p.relationships?.base_token?.data?.id==='solana_'+mint && KEY.test(p.attributes.address) && +p.attributes.base_token_price_usd>0)
        .sort((a,b)=>Number(b.attributes.volume_usd?.m5||0)-Number(a.attributes.volume_usd?.m5||0))
        .map(p=>({pairAddress:p.attributes.address}));
    }
    // A graduated pool can have a non-USD quote and no usable candles.
    for(const pair of pairs.slice(0,2)){
      const address=pair.pairAddress;
      const base=GT+address;
      const [tx,ohlcv]=await Promise.allSettled([
        json(base+'/trades',signal),
        json(base+'/ohlcv/minute?aggregate=1&limit=360&currency=usd&token=base',signal)
      ]);
      const incoming=trades(tx.value,mint);
      const raw=ohlcv.value;
      const rows=raw?.meta?.base?.address===mint?raw.data?.attributes?.ohlcv_list||[]:[];
      if(!incoming.length && !rows.length)continue;
      if(pool!==address){pool=address;history=[];fills=[]}
      if(rows.length)history=rows;
      if(incoming.length){
        const old=new Map(fills.map(t=>[t.tx,t]));
        for(const t of incoming)old.set(t.tx,t);
        fills=[...old.values()].sort((a,b)=>b.t-a.t).slice(0,500);
      }
      networkTime=Date.now();
      push({pool,fills,marketTime:networkTime,historyError:!incoming.length});
      refreshBars();return;
    }
    throw Error('no pool samples');
  }
  async function headers(){
    const {data}=await json('https://api.blockchair.com/zcash/stats',signal);
    if(data?.best_block_height && data.best_block_hash)
      push({zcash:{height:data.best_block_height,hash:data.best_block_hash,time:data.best_block_time}});
  }
  repeat(quote,6000,()=>push({quoteError:true}));
  repeat(pools,45000,()=>push({historyError:true}));
  repeat(headers,90000,()=>{});
  function resume(){if(!document.hidden)listeners.forEach(run=>run())}
  window.addEventListener('online',resume);
  document.addEventListener('visibilitychange',resume);
  return ()=>{ctrl.abort();timers.forEach(clearTimeout);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume)};
}
