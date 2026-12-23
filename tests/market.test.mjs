import test from "node:test";
import assert from "node:assert/strict";
import {bars,trades,candidates} from "../assets/market.js";

const mint="A".repeat(44);
test("quotes cannot select a similarly named asset or an unpriced pool",()=>{
 const a={chainId:"solana",pairAddress:"B".repeat(44),baseToken:{address:mint},priceUsd:"0.1",liquidity:{usd:4}};
 assert.deepEqual(candidates({pairs:[{...a,priceUsd:null},{...a,baseToken:{address:"C".repeat(44)}},a]},mint),[a]);
});
test("direction, amount, price and deduplication come from the exact mint",()=>{
 const trade={to_token_address:mint,from_token_address:"SOL",to_token_amount:"10",price_to_in_usd:"0.03",tx_hash:"buy",block_timestamp:"2026-12-23T20:00:00Z"};
 const sell={...trade,from_token_address:mint,to_token_address:"SOL",from_token_amount:"20",price_from_in_usd:"0.04",tx_hash:"sell"};
 const items=trades({data:[trade,sell,trade,{...trade,is_anomalous:true,tx_hash:"no"}].map(attributes=>({attributes}))},mint);
 assert.deepEqual(items.map(i=>[i.side,i.amount,i.priceUsd]),[["buy",10,.03],["sell",20,.04]]);
});
test("no invented bars, ascending minute observations, latest quote takes precedence",()=>{
 const t=Math.floor(Date.now()/60000)*60000;
 assert.deepEqual(bars([],[]),[]);
 const b=bars([[t/1000,0,0,0,7],[(t-180000)/1000,0,0,0,2]],[{t:t-1,priceUsd:4}],[{t,c:8}]);
 assert.deepEqual(b,[{t:t-180000,c:2},{t:t-60000,c:4},{t,c:8}]);
});

test("active Pump bonding curve before a liquidity field is published",()=>{
 const a={dexId:"pumpfun",chainId:"solana",pairAddress:"B".repeat(44),baseToken:{address:mint},priceUsd:"0.000007",txns:{m5:{buys:7,sells:3}}};
 assert.deepEqual(candidates({pairs:[{...a,txns:{}},{...a,dexId:"other"},a]},mint),[a]);
});
