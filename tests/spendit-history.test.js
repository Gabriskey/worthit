const test=require('node:test')
const assert=require('node:assert/strict')
const history=require('../public/js/spendit-history.js')
const now=new Date(2026,11,10,23,59)
const accounts=[{id:'cash',name:'Cash'},{id:'bpi',name:'BPI'},{id:'hidden',name:'Disabled Reporting Account'}]
const records=[
 {id:'income',type:'income',amount:10000,accountId:'cash',category:'Income',description:'Project payment',date:'2026-12-10',time:'11:00'},
 {id:'expense',type:'expense',amount:2000,accountId:'cash',category:'Food & Drinks',subcategory:'Groceries',description:'Weekly groceries',notes:'Family essentials',date:'2026-12-10',time:'10:00',source:'planner'},
 {id:'transfer',type:'transfer',amount:5000,fromId:'cash',toId:'bpi',description:'Move money',date:'2026-12-10',transferFeeRecordId:'fee'},
 {id:'fee',type:'expense',amount:15,accountId:'cash',category:'Financial expenses',subcategory:'Charges, Fees',date:'2026-12-10',source:'transfer-fee',transferRecordId:'transfer'},
 {id:'linked',type:'income',amount:50,accountId:'hidden',category:'Income',date:'2026-12-01',source:'earnit',earnItEntryId:'entry'},
 {id:'prior',type:'expense',amount:8,accountId:'cash',date:'2026-11-30'},
 {id:'future',type:'expense',amount:9,accountId:'bpi',date:'2027-01-01'},
 {id:'undated',type:'expense',amount:7,accountId:'cash'},
 {id:'bad-date',type:'expense',amount:7,accountId:'cash',date:'2026-02-31'}
]
const query=(state={})=>history.query(records,accounts,state,now)
test('date presets use inclusive local calendar boundaries and exact approved order',()=>{
 assert.deepEqual(history.dateOptions.map(([key])=>key),['today','week','month','lastMonth','last2','last6','year','all'])
 for(const [key,start,end]of [['today','2026-12-10','2026-12-10'],['week','2026-12-07','2026-12-13'],['month','2026-12-01','2026-12-31'],['lastMonth','2026-11-01','2026-11-30'],['last2','2026-10-01','2026-11-30'],['last6','2026-06-01','2026-11-30'],['year','2026-01-01','2026-12-31']])assert.deepEqual(history.dateRange(key,now),{start,end})
})
test('date ranges cross December/January, week boundaries and leap February correctly',()=>{
 assert.deepEqual(history.dateRange('last2',new Date(2027,0,2)),{start:'2026-11-01',end:'2026-12-31'})
 assert.deepEqual(history.dateRange('lastMonth',new Date(2024,2,1)),{start:'2024-02-01',end:'2024-02-29'})
 assert.deepEqual(history.dateRange('week',new Date(2027,0,1)),{start:'2026-12-28',end:'2027-01-03'})
 assert.deepEqual(history.dateRange('week',new Date(2026,11,13)),{start:'2026-12-07',end:'2026-12-13'})
 assert.deepEqual(history.dateRange('month',new Date(2026,11,10,0,1)),history.dateRange('month',now))
})
test('inclusive days include month-end records and reject rolled-over invalid dates',()=>{
 assert.equal(history.validDate('2024-02-29'),true);assert.equal(history.validDate('2026-02-29'),false);assert.equal(history.validDate('2026-02-31'),false)
 const data=['2026-12-01','2026-12-31','2026-11-30','2027-01-01'].map((date,i)=>({id:String(i),type:'expense',amount:1,date}))
 assert.equal(history.query(data,[],{},now).total,2)
})
test('summary includes fee expenses and excludes transfer principal, including disabled reporting accounts',()=>{
 const result=query();assert.equal(result.income,10050);assert.equal(result.expenses,2015);assert.equal(result.net,8035);assert.equal(result.total,5);assert.equal(result.undated,2)
 const cash=query({account:'cash'});assert.equal(cash.income,10000);assert.equal(cash.expenses,2015);assert.equal(cash.net,7985)
 const dest=query({account:'bpi'});assert.deepEqual(dest.visible.map(r=>r.id),['transfer']);assert.equal(dest.income,0);assert.equal(dest.expenses,0)
})
test('type and category filters keep fees, linked income and Planner expenses in their real types',()=>{
 assert.equal(query({type:'transfer'}).total,1);assert.equal(query({type:'expense'}).total,2);assert.equal(query({type:'income'}).total,2)
 assert.deepEqual(query({category:['Food & Drinks',null]}).visible.map(r=>r.id),['expense'])
 assert.deepEqual(query({category:['Financial expenses','Charges, Fees']}).visible.map(r=>r.id),['fee'])
})
test('search covers descriptions, notes, names, accounts, category/subcategory and both transfer accounts',()=>{
 for(const [search,id]of [['PROJECT','income'],['essentials','expense'],['Groceries','expense'],['Financial expenses','fee'],['Disabled Reporting','linked'],['bpi','transfer']])assert.ok(query({search}).visible.some(r=>r.id===id))
 assert.equal(query({account:'cash',type:'expense',category:['Food & Drinks',null],date:'month',search:'groceries'}).total,1)
 assert.equal(query({account:'bpi',type:'expense',category:['Food & Drinks',null],search:'groceries'}).total,0)
})
test('summary uses all matching records rather than the current 10-row page',()=>{
 const data=Array.from({length:486},(_,i)=>({id:'r'+i,type:i%2?'income':'expense',amount:1,date:'2026-12-10'}))
 const result=history.query(data,accounts,{page:12},now);assert.equal(result.totalPages,49);assert.equal(result.visible.length,10);assert.equal(result.income,243);assert.equal(result.expenses,243);assert.equal(result.net,0);assert.equal(result.start,111);assert.equal(result.end,120);assert.equal(result.pages.length,10);assert.ok(result.pages.includes(12))
 const last=history.query(data,accounts,{page:49},now);assert.equal(last.end,486);assert.equal(last.visible.length,6);assert.equal(last.pages.at(-1),49)
 const mobile=history.query(data,accounts,{page:49},now,3);assert.deepEqual(mobile.pages,[47,48,49])
})
test('deleting final record of last page clamps to existing page without losing filters',()=>{
 const data=Array.from({length:20},(_,i)=>({id:'r'+i,type:'expense',amount:1,date:'2026-12-10'}))
 const result=history.query(data,accounts,{page:3,search:'',type:'expense'},now);assert.equal(result.page,2);assert.equal(result.totalPages,2);assert.equal(result.visible.length,10)
})
test('groups are newest first, times descend, fallback is deterministic, and split date groups repeat headings',()=>{
 const data=Array.from({length:30},(_,i)=>({id:String(i).padStart(2,'0'),type:'expense',amount:1,date:'2026-12-10',time:i<2?'10:00':''}))
 const first=history.query(data,accounts,{},now),second=history.query(data,accounts,{page:2},now)
 assert.equal(first.groups[0].date,'2026-12-10');assert.equal(second.groups[0].date,'2026-12-10');assert.equal(first.visible[0].time,'10:00');assert.equal(second.visible.length,10)
 assert.deepEqual(history.query([...data].reverse(),accounts,{},now).visible.map(r=>r.id),first.visible.map(r=>r.id))
})
test('read-only queries do not mutate original records/accounts or persist anything',()=>{
 const input=structuredClone(records),original=JSON.stringify(input),names=JSON.stringify(accounts);input.forEach(Object.freeze);Object.freeze(input)
 history.query(input,accounts,{search:'cash',page:10},now);assert.equal(JSON.stringify(input),original);assert.equal(JSON.stringify(accounts),names)
 const source=require('node:fs').readFileSync('public/js/spendit-history.js','utf8');assert.doesNotMatch(source,/localStorage|Firestore|saveRecords\(|setItem\(/)
})
test('empty results return zero totals and no invented records/pages',()=>{
 for(const data of [[],records]){const result=history.query(data,accounts,{search:'absent'},now);assert.equal(result.total,0);assert.equal(result.income,0);assert.equal(result.expenses,0);assert.equal(result.net,0);assert.deepEqual(result.groups,[]);assert.deepEqual(result.pages,[]);assert.equal(result.page,1)}
})
test('analytics retain month-to-date scope and no hidden category exclusions',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),source=fs.readFileSync('public/js/spendit-app.js','utf8')
 class TestDate extends Date {constructor(...args){super(...(args.length?args:[2026,11,10,12]))}}
 const context=vm.createContext({Date:TestDate,records:[
  {id:'legacy',type:'expense',amount:1,accountId:'a',category:'Legacy category',date:'2026-12-10'},
  {id:'income',type:'income',amount:1,accountId:'a',date:'2026-12-10'},
  {id:'future',type:'expense',amount:1,accountId:'a',date:'2026-12-31'},
  {id:'disabled-account',type:'expense',amount:1,accountId:'b',date:'2026-12-10'}
 ],recordUsesEnabledAccount:record=>record.accountId==='a'})
 vm.runInContext(source.slice(source.indexOf('function parseDateKey('),source.indexOf('function getDashboardExpenses(')),context)
 assert.deepEqual(Array.from(context.getDashboardRecords(),record=>record.id),['legacy','income'])
 assert.equal(history.query(context.records,[{id:'a',name:'A'},{id:'b',name:'B'}],{},now).total,4)
})

test('65 matching records display the requested 10-row ranges and unchanged full-dataset summaries',()=>{
 const data=Array.from({length:65},(_,i)=>({id:'r'+i,type:'income',amount:1,date:'2026-12-10'}))
 for(const [page,start,end]of [[1,1,10],[2,11,20],[3,21,30],[7,61,65]]){
  const result=history.query(data,accounts,{page},now)
  assert.equal(result.start,start);assert.equal(result.end,end);assert.equal(result.total,65);assert.equal(result.totalPages,7)
  assert.equal(result.visible.length,end-start+1);assert.equal(result.income,65);assert.equal(result.expenses,0);assert.equal(result.net,65)
 }
})

test('All Time includes historical/future and undated records without inventing or changing dates',()=>{
 assert.equal(history.dateRange('all',now),null)
 const before=JSON.stringify(records),result=query({date:'all'})
 assert.equal(result.total,9);assert.equal(result.income,10050);assert.equal(result.expenses,2046);assert.equal(result.net,8004)
 assert.equal(result.visible[0].id,'future');assert.equal(result.groups.at(-1).date,null)
 assert.deepEqual(result.groups.at(-1).records.map(r=>r.id).sort(),['bad-date','undated'])
 assert.equal(query({date:'all',account:'cash',type:'expense'}).expenses,2037)
 assert.deepEqual(query({date:'all',account:'cash',search:'groceries',category:['Food & Drinks',null]}).visible.map(r=>r.id),['expense'])
 assert.equal(JSON.stringify(records),before)
 const unusual=[{id:'null',type:'expense',amount:1,date:null},{id:'numeric',type:'expense',amount:2,date:123}]
 assert.equal(history.query(unusual,[],{date:'all'},now).groups[0].date,null)
 assert.equal(history.query(unusual,[],{date:'month'},now).total,0)
})
