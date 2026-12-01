// Run: node --test tests/betting-returns.test.mjs
// Regression checks for stake-inclusive pound-sterling paper returns.
import test from 'node:test';
import assert from 'node:assert/strict';
import {comparePaperPrices,settleEntry,settleTicket} from '../functions/_lib/backoffice-stats.mjs';

const win=(odds,stake=10)=>({betType:'win',winStake:stake,placeStake:0,priceBasis:'early',selectionOdds:odds,result:{position:1}});
const ew=(odds,position,runnerCount=10)=>({betType:'each-way',winStake:5,placeStake:5,priceBasis:'early',selectionOdds:odds,runnerCount,result:{position}});

test('WIN stake × (numerator ÷ denominator + 1), including stake',()=>{
 for(const [price,stake,expected] of [['1/1',10,20],['5/2',10,35],['4/1',10,50],['10/1',10,110],['20/1',5,105],['11/10',10,21],['15/8',10,28.75]]){
  assert.equal(settleEntry(win(price,stake)).returns,expected,price);
 }
});

test('favourite suffixes, penny rounding, malformed and ambiguous quotes',()=>{
 for(const [price,expected] of [['9/4F',32.5],['6/4 jf',25],['Evens',20],['4/7',15.71],['8/11',17.27]]){
  assert.equal(settleEntry(win(price)).returns,expected,price);
 }
 for(const quote of ['1/0','5/2–3/1','10/1 forecast']){
  assert.equal(settleEntry(win(quote)).status,'unpriced');
 }
});

test('legacy bets use a recorded final settlement quote where the initial quote was a range',()=>{
 assert.deepEqual(settleEntry({...win('11/8–6/4'),priceBasis:undefined,settlementOdds:'11/8'}),{status:'won',returns:23.75});
});

test('each-way winners credit both win and quarter-odds place stakes',()=>{
 assert.deepEqual(settleEntry(ew('10/1',1)),{status:'won',returns:72.5});
 assert.deepEqual(settleEntry(ew('10/1',2)),{status:'placed',returns:17.5});
 assert.deepEqual(settleEntry(ew('15/2',3)),{status:'placed',returns:14.38});
 assert.deepEqual(settleEntry(ew('10/1',4)),{status:'lost',returns:0});
});

test('losers get £0 and non-runners are refunded',()=>{
 assert.deepEqual(settleEntry({...win('3/1'),result:{position:2}}),{status:'lost',returns:0});
 assert.deepEqual(settleEntry({...ew('11/1',2),result:{status:'NR'}}),{status:'void',returns:10});
});

test('Lucky 15 rounds each of 15 win and 15 place lines independently',()=>{
 const ticket={totalStake:30,stakePerLinePerSide:1,eachWayFraction:.25,priceBasis:'early',
  legs:Array.from({length:4},(_,i)=>({horse:'Runner '+i,selectionOdds:'1/1',runnerCount:10,result:{position:1}}))
 };
 assert.deepEqual(settleTicket(ticket),{status:'settled',stake:30,returns:104.6});
 assert.equal(settleTicket({...ticket,legs:[...ticket.legs.slice(0,3),{...ticket.legs[3],result:null}]}).status,'open');
});

test('simulated BOG uses longer SP while preserving researched quote',()=>{
 const king={...win('9/2'),settlementOdds:'6/1'};
 assert.equal(king.selectionOdds,'9/2');
 assert.deepEqual(settleEntry(king),{status:'won',returns:70});
 assert.deepEqual(settleEntry({...win('3/1'),settlementOdds:'11/4'}),{status:'won',returns:40});
 assert.deepEqual(settleEntry({...win('3/1'),settlementOdds:'11/4',result:{position:2}}),{status:'lost',returns:0});
 assert.deepEqual(settleEntry({...win('11/10'),result:{position:1,sp:'11/8f'}}),{status:'won',returns:23.75});
 assert.deepEqual(settleEntry({...win('4/1'),result:{position:1,sp:'3/1'}}),{status:'won',returns:50});
});

test('simulated BOG applies higher SP to both WIN and PLACE components of an E/W result',()=>{
 assert.deepEqual(settleEntry({...ew('8/1',1),result:{position:1,sp:'12/1'}}),{status:'won',returns:85});
 assert.deepEqual(settleEntry({...ew('8/1',2),result:{position:2,sp:'12/1'}}),{status:'placed',returns:20});
});

test('Lucky 15 accepts SP uplift only where it beats that leg\'s preserved quote',()=>{
 const ticket={totalStake:30,stakePerLinePerSide:1,eachWayFraction:.25,priceBasis:'early',
  legs:Array.from({length:4},(_,i)=>({horse:'Runner '+i,selectionOdds:'1/1',runnerCount:10,result:{position:1}}))
 };
 const base=settleTicket(ticket);
 const higher={...ticket,legs:ticket.legs.map((x,i)=>i===0?{...x,result:{position:1,sp:'2/1'}}:x)};
 const lower={...ticket,legs:ticket.legs.map((x,i)=>i===0?{...x,result:{position:1,sp:'4/5'}}:x)};
 assert.equal(base.returns,104.6);
 assert.equal(settleTicket(lower).returns,base.returns);
 assert.ok(settleTicket(higher).returns>base.returns);
});

test('best documented bookmaker odds improve simulated WIN returns without rewriting researched quote',()=>{
 const example={...win('7/4'),bestAvailableOdds:'2/1',settlementOdds:'1/1 F'};
 assert.equal(example.selectionOdds,'7/4');
 assert.deepEqual(settleEntry(example),{status:'won',returns:30});
 assert.deepEqual(settleEntry({...win('15/8'),bestAvailableOdds:'2/1',settlementOdds:'13/8 F'}),{status:'won',returns:30});
 assert.deepEqual(settleEntry({...win('7/2'),bestAvailableOdds:'9/4',settlementOdds:'9/4 F'}),{status:'won',returns:45});
});
test('best documented bookmaker odds on each-way place are used with paper terms',()=>{
 const example={...ew('6/1',2),bestAvailableOdds:'18/1',settlementOdds:'14/1'};
 assert.deepEqual(settleEntry(example),{status:'placed',returns:27.5});
 const traditional={...example,ewFraction:.2};
 assert.deepEqual(settleEntry(traditional),{status:'placed',returns:23});
});
test('a non-runner still refunds stake even when a better bookmaker quote exists',()=>{
 const e={...ew('15/2',3),bestAvailableOdds:'11/1',result:{status:'NR'}};
 assert.deepEqual(settleEntry(e),{status:'void',returns:10});
});

test('paper price audit compares matched singles and gives the original quote its own SP cohort',()=>{
 const result={position:1,status:'Weighed in',sp:'2/1'};
 const entries=[
  {...win('3/1'),bestAvailableOdds:'5/1',settlementOdds:'9/2',result},
  {...win('3/1–4/1'),priceBasis:undefined,settlementOdds:'2/1',result},
  {...win('4/1'),result:{...result,status:'User reported'}},
  {...win('7/4'),result:{status:'NR'}},
 ];
 const undo=structuredClone(entries);
 const comparison=comparePaperPrices(entries);
 assert.deepEqual(entries,undo,'audit keeps the source ledger immutable');
 assert.equal(comparison.priced,2);
 assert.equal(comparison.voided,1);
 assert.equal(comparison.excluded,1);
 assert.deepEqual(comparison.sp,{stakes:20,returns:60,profit:40,roiPercent:200});
 assert.deepEqual(comparison.display,{stakes:20,returns:90,profit:70,roiPercent:350});
 assert.deepEqual(comparison.originalQuote,{count:1,stakes:10,returns:40,profit:30,roiPercent:300});
 assert.deepEqual(comparison.sameQuoteCohortSP,{stakes:10,returns:30,profit:20,roiPercent:200});
 assert.equal(comparePaperPrices([]).sp.roiPercent,null);
});
