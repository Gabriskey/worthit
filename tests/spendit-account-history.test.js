const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const history=require('../public/js/spendit-history.js'),now=new Date(2026,11,10)
const accounts=[{id:'a',name:'A'},{id:'b',name:'B'},{id:'c',name:'C'}]
const data=Array.from({length:65},(_,i)=>({id:'r'+i,type:i%2?'income':'expense',amount:1,accountId:'a',date:'2026-12-10',description:'Record '+i,category:'Income'}))
test('account 25-row pagination and global 10-row pagination share full filtered summaries',()=>{
 for(const [size,ranges]of [[25,[[1,1,25],[2,26,50],[3,51,65]]],[10,[[1,1,10],[2,11,20],[7,61,65]]]])for(const [page,start,end]of ranges){const result=history.query(data,accounts,{account:'a',page},now,10,size);assert.equal(result.start,start);assert.equal(result.end,end);assert.equal(result.income,32);assert.equal(result.expenses,33);assert.equal(result.net,-1)}
 assert.equal(history.query(data.slice(0,50),accounts,{page:3},now,10,25).page,2)
})
function fixture(){
 class Node{constructor(tag){this.tagName=tag;this.children=[];this.handlers={};this.attrs={};this.dataset={};this.style={};this.value='';this.textContent='';this.hidden=false;this.classList={add(){}}}append(...nodes){this.children.push(...nodes)}replaceChildren(...nodes){this.children=nodes}setAttribute(k,v){this.attrs[k]=v}addEventListener(k,v){this.handlers[k]=v}get selectedIndex(){return this.children.findIndex(c=>c.value===this.value)}set selectedIndex(i){this.value=this.children[i]?.value||''}}
 const document={createElement:tag=>new Node(tag),createTextNode:text=>({textContent:text}),documentElement:{},body:{},querySelector:()=>null};const window={WorthItIcons:{render:()=>'<svg></svg>'},renderWorthItCategoryIcon:()=>'<svg></svg>'};const context=vm.createContext({window,document,matchMedia:()=>({matches:false,addEventListener(){}}),MutationObserver:class{observe(){}},Date:class extends Date{constructor(...args){super(...(args.length?args:[2026,11,10]))}}});vm.runInContext(fs.readFileSync('public/js/spendit-history.js','utf8'),context)
 const source={accounts,records:structuredClone(data),status:'ready'},edits=[]
 function create(scoped){const root=new Node('section');root.id=scoped?'account':'global';root.ownerDocument=document;const api=window.WorthItSpendItHistory.create(root,{accountScoped:scoped,pageSize:scoped?25:10,categories:[{name:'Income',color:'#fff',subs:[]}],money:n=>String(n),getData:()=>source,onEdit:(...args)=>edits.push(args)});return {root,api}}
 const all=root=>[root,...root.children.flatMap(c=>c.children?all(c):[c])],find=(root,cls)=>all(root).filter(n=>n.className?.split(' ').includes(cls)),select=(root,label)=>all(root).find(n=>n.attrs?.['aria-label']===label)
 return {create,source,edits,all,find,select}
}
test('account scope survives clear/search/filter, switching accounts resets only its own state',()=>{
 const f=fixture(),global=f.create(false),account=f.create(true);global.api.render();account.api.setAccount('a')
 assert.equal(f.find(account.root,'history-row').length,25);assert.equal(f.select(account.root,'History account'),undefined)
 assert.equal(f.all(account.root).filter(n=>n.tagName==='select').length,3)
 const search=f.select(global.root,'Search transactions');search.value='Record';search.handlers.input();f.select(global.root,'History page 2').handlers.click()
 const local=f.select(account.root,'Search transactions');local.value='absent';local.handlers.input();assert.equal(f.find(account.root,'history-row').length,0)
 f.find(account.root,'history-clear')[0].handlers.click();assert.equal(f.find(account.root,'history-row').length,25)
 const type=f.select(account.root,'History transaction type');type.value='income';type.handlers.change();assert.equal(f.find(account.root,'history-row').length,25)
 account.api.setAccount('b');assert.equal(local.value,'');assert.equal(type.value,'');assert.equal(f.find(account.root,'history-row').length,0)
 global.api.render();assert.equal(search.value,'Record');assert.equal(f.select(global.root,'History page 2').attrs['aria-current'],'page')
 account.api.setAccount(null);assert.equal(f.find(account.root,'history-row').length,0)
})
test('account transfers have directional gold signs, fees stay expenses and edit callbacks retain hostile IDs',()=>{
 const f=fixture(),id=`quote'and\"<tag>`,account=f.create(true);f.source.records=[
 {id,type:'transfer',fromId:'b',toId:'a',amount:20,date:'2026-12-10',time:'10:30'},
 {id:'out',type:'transfer',fromId:'a',toId:'c',amount:10,date:'2026-12-10'},
 {id:'fee',type:'expense',source:'transfer-fee',accountId:'a',amount:1,date:'2026-12-10'},
 {id:'unrelated',type:'expense',accountId:'c',amount:99,date:'2026-12-10'}]
 const before=JSON.stringify(f.source);account.api.setAccount('a');assert.equal(f.find(account.root,'history-row').length,3)
 const rows=f.find(account.root,'history-row'),incoming=rows.find(r=>r.children[3].dataset.recordId===id),outgoing=rows.find(r=>r.children[3].dataset.recordId==='out')
 assert.equal(incoming.children[2].textContent,'+20');assert.equal(outgoing.children[2].textContent,'-10');assert.match(incoming.children[2].className,/history-transfer/);assert.match(incoming.children[1].children[1].textContent,/Transfer received/)
 incoming.children[3].handlers.click();assert.deepEqual(f.edits,[[id,'transfer']]);assert.equal(f.find(account.root,'history-summary')[1].children[1].textContent,'1')
 assert.equal(JSON.stringify(f.source),before)
 f.source.records[2].accountId='c';account.api.render();assert.equal(f.find(account.root,'history-row').length,2)
})

test('account category/date/type/search compose without leaking unrelated or undated records',()=>{
 const f=fixture(),account=f.create(true);f.source.records=[
 {id:'match',accountId:'a',type:'income',category:'Income',amount:4,date:'2026-12-10',notes:'needle'},
 {id:'wrong-account',accountId:'b',type:'income',category:'Income',amount:100,date:'2026-12-10',notes:'needle'},
 {id:'wrong-date',accountId:'a',type:'income',category:'Income',amount:100,date:'2026-11-30',notes:'needle'},
 {id:'undated',accountId:'b',type:'income',amount:1}];account.api.setAccount('a')
 const category=f.select(account.root,'History category');category.value=JSON.stringify(['Income',null]);category.handlers.change()
 const date=f.select(account.root,'History date range');date.value='today';date.handlers.change()
 const type=f.select(account.root,'History transaction type');type.value='income';type.handlers.change()
 const search=f.select(account.root,'Search transactions');search.value='needle';search.handlers.input()
 assert.equal(f.find(account.root,'history-row').length,1);assert.equal(f.find(account.root,'history-summary')[0].children[1].textContent,'4')
 assert.equal(f.find(account.root,'history-count')[0].textContent,'Showing 1\u20131 of 1 records')
 f.source.status='loading';account.api.render();assert.equal(f.find(account.root,'history-row').length,0);assert.match(f.find(account.root,'history-status')[0].textContent,/Loading/)
 f.source.status='unavailable';account.api.render();assert.equal(f.find(account.root,'history-row').length,0);assert.match(f.find(account.root,'history-status')[0].textContent,/unavailable/)
})

test('account edits/reassignment and last-page deletion refresh summaries and clamp pagination',()=>{
 const f=fixture(),account=f.create(true);f.source.records=structuredClone(data.slice(0,51));account.api.setAccount('a');f.select(account.root,'History page 3').handlers.click();assert.equal(f.find(account.root,'history-row').length,1)
 f.source.records.pop();account.api.render();assert.equal(f.select(account.root,'History page 2').attrs['aria-current'],'page');assert.equal(f.find(account.root,'history-row').length,25)
 f.source.records[0].accountId='b';f.source.records[1].amount=12;account.api.render();assert.equal(f.find(account.root,'history-count')[0].textContent,'Showing 26\u201349 of 49 records');assert.equal(f.find(account.root,'history-summary')[0].children[1].textContent,'36')
})

test('All Time in both components keeps filters, resets page and includes undated rows at their existing page size',()=>{
 const f=fixture(),global=f.create(false),account=f.create(true)
 f.source.records=[...structuredClone(data),{id:'old',type:'income',amount:2,accountId:'a',category:'Income',date:'2020-01-01',description:'Record old'},{id:'invalid',type:'income',amount:3,accountId:'a',category:'Income',date:'2026-02-31',description:'Record invalid'},{id:'undated',type:'income',amount:4,accountId:'a',category:'Income',description:'Record undated'},{id:'outside',type:'income',amount:100,accountId:'b',date:'2010-01-01'}]
 for(const [view,size]of [[global,10],[account,25]]){
  if(view===account)view.api.setAccount('a');else view.api.render()
  const date=f.select(view.root,'History date range');assert.equal(date.value,'month');assert.equal(date.children.at(-1).textContent,'All Time')
  const search=f.select(view.root,'Search transactions');search.value='Record';search.handlers.input();f.select(view.root,'History page 2').handlers.click()
  date.value='all';date.handlers.change();assert.equal(search.value,'Record');assert.equal(f.select(view.root,'History page 1').attrs['aria-current'],'page');assert.equal(f.find(view.root,'history-row').length,size)
  assert.equal(f.find(view.root,'history-count')[0].textContent,`Showing 1\u2013${size} of 68 records`)
  assert.equal(f.find(view.root,'history-summary')[0].children[1].textContent,'41')
  f.select(view.root,'History page '+Math.ceil(68/size)).handlers.click();assert.ok(f.find(view.root,'history-date').some(n=>n.textContent==='Undated / invalid date'))
  assert.ok(f.find(view.root,'history-row').some(r=>r.children[3].dataset.recordId==='undated'))
 }
})

test('Wallet floating add toggles only with Wallet navigation and closes its menu inside an account',()=>{
 const source=fs.readFileSync('public/js/spendit-app.js','utf8'),nodes=new Map(),menus=[],pages=[{id:'dashboardPage'},{id:'accountDetailPage'}]
 const context=vm.createContext({accounts:[{id:'a'}],document:{getElementById(id){if(!nodes.has(id))nodes.set(id,{style:{}});return nodes.get(id)},querySelectorAll:()=>pages.map(p=>({...p,classList:{toggle(){}}}))},saveUi(){},toggleQuick:force=>menus.push(force)})
 vm.runInContext(source.slice(source.indexOf('function setPage('),source.indexOf('\nfunction render(){')),context)
 context.setPage('dashboardPage');assert.equal(nodes.get('quickAddBtn').style.display,'grid')
 context.setPage('accountDetailPage');assert.equal(nodes.get('quickAddBtn').style.display,'none');assert.deepEqual(menus,[false])
 context.setPage('dashboardPage');assert.equal(nodes.get('quickAddBtn').style.display,'grid')
})
