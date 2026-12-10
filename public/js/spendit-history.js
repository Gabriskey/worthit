/* Read-only Wallet history queries. No storage, Firebase, or balance mutations. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.WorthItSpendItHistory=api})(typeof window!=='undefined'?window:globalThis,function(){
  const dateOptions=Object.freeze([['today','Today'],['week','This Week'],['month','This Month'],['lastMonth','Last Month'],['last2','Last 2 Months'],['last6','Last 6 Months'],['year','This Year'],['all','All Time']])
  function dateKey(date){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`}
  function validDate(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const [y,m,d]=value.split('-').map(Number);const date=new Date(y,m-1,d);return dateKey(date)===value}
  function dateRange(preset='month',now=new Date()){
    if(preset==='all')return null
    const y=now.getFullYear(),m=now.getMonth(),d=now.getDate();let start=new Date(y,m,1),end=new Date(y,m+1,0)
    if(preset==='today')start=end=new Date(y,m,d)
    if(preset==='week'){start=new Date(y,m,d-((now.getDay()+6)%7));end=new Date(start);end.setDate(start.getDate()+6)}
    if(['lastMonth','last2','last6'].includes(preset)){const count=preset==='lastMonth'?1:preset==='last2'?2:6;start=new Date(y,m-count,1);end=new Date(y,m,0)}
    if(preset==='year'){start=new Date(y,0,1);end=new Date(y,11,31)}
    return {start:dateKey(start),end:dateKey(end)}
  }
  function query(records,accounts,state={},now=new Date(),windowSize=10,pageSize=10){
    pageSize=Number.isInteger(pageSize)&&pageSize>0?pageSize:10
    const names=new Map(accounts.map(account=>[account.id,String(account.name||'')]))
    const search=String(state.search||'').trim().toLowerCase(),range=dateRange(state.date||'month',now)
    const filtered=records.map((record,index)=>({record,index,date:validDate(record.date)?record.date:''})).filter(({record:r})=>{
      if(range&&(!validDate(r.date)||r.date<range.start||r.date>range.end))return false
      if(state.account&&![r.accountId,r.fromId,r.toId].includes(state.account))return false
      if(state.type&&r.type!==state.type)return false
      if(state.category&&(r.category!==state.category[0]||(state.category[1]!==null&&(r.subcategory||'')!==state.category[1])))return false
      if(!search)return true
      return [r.description,r.name,r.notes,r.category,r.subcategory,names.get(r.accountId),names.get(r.fromId),names.get(r.toId)].some(value=>String(value??'').toLowerCase().includes(search))
    })
    filtered.sort((a,b)=>b.date.localeCompare(a.date)||String(b.record.time||'').localeCompare(String(a.record.time||''))||(Number(b.record.createdAt)||0)-(Number(a.record.createdAt)||0)||String(a.record.id).localeCompare(String(b.record.id))||a.index-b.index)
    const all=filtered.map(item=>item.record)
    const income=all.filter(r=>r.type==='income').reduce((sum,r)=>sum+Number(r.amount),0)
    const expenses=all.filter(r=>r.type==='expense').reduce((sum,r)=>sum+Number(r.amount),0)
    const totalPages=Math.ceil(all.length/pageSize),page=Math.max(1,Math.min(Math.trunc(Number(state.page))||1,totalPages||1))
    const size=Math.max(1,Math.min(10,windowSize)),firstPage=Math.max(1,Math.min(page-Math.floor(size/2),totalPages-size+1))
    const pages=Array.from({length:Math.min(totalPages,size)},(_,i)=>firstPage+i)
    const offset=(page-1)*pageSize,visible=all.slice(offset,offset+pageSize),groups=[]
    for(const record of visible){const date=validDate(record.date)?record.date:null;let group=groups.at(-1);if(!group||group.date!==date){group={date,records:[]};groups.push(group)}group.records.push(record)}
    return {income,expenses,net:income-expenses,total:all.length,page,totalPages,pages,groups,visible,start:visible.length?offset+1:0,end:offset+visible.length,undated:records.filter(r=>!validDate(r.date)).length}
  }
  function create(container,options){
    const doc=container.ownerDocument,scoped=!!options.accountScoped;let accountId=null;const state={search:'',account:'',type:'',category:null,date:'month',page:1};let accounts=[],records=[]
    const icons=window.WorthItIcons
    function element(tag,className,text){const node=doc.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node}
    function icon(key){const span=element('span');span.innerHTML=icons.render(key,18);return span}
    function button(label,key,callback){const node=element('button','history-icon-button');node.type='button';node.setAttribute('aria-label',label);node.title=label;node.append(icon(key));node.addEventListener('click',callback);return node}
    const heading=element('div','history-heading'),title=element('h2','','TRANSACTION HISTORY')
    const filters=element('div','history-filters');filters.id=container.id+'Filters'
    const toggle=button('Toggle transaction filters','filter',()=>{filters.hidden=!filters.hidden;toggle.setAttribute('aria-expanded',String(!filters.hidden))});toggle.setAttribute('aria-controls',filters.id);toggle.setAttribute('aria-expanded','true');heading.append(title,toggle)
    const searchRow=element('div','history-search'),search=element('input');search.type='search';search.placeholder='Search transactions...';search.setAttribute('aria-label','Search transactions');
    const clearSearch=button('Clear search','x',()=>{search.value='';state.search='';state.page=1;render()});clearSearch.hidden=true
    searchRow.append(icon('search'),search,clearSearch)
    search.addEventListener('input',()=>{state.search=search.value;state.page=1;render()})
    function select(label){const node=element('select');node.setAttribute('aria-label',label);filters.append(node);return node}
    const accountSelect=scoped?null:select('History account'),typeSelect=select('History transaction type'),categorySelect=select('History category'),dateSelect=select('History date range')
    function option(value,label){const node=element('option','',label);node.value=value;return node}
    typeSelect.append(...[['','All types'],['expense','Expenses'],['income','Income'],['transfer','Transfers']].map(([value,label])=>option(value,label)))
    dateSelect.append(...dateOptions.map(([value,label])=>option(value,label)));dateSelect.value='month'
    categorySelect.append(option('','All categories'))
    for(const category of options.categories){const group=element('optgroup');group.label=category.name;group.append(option(JSON.stringify([category.name,null]),category.name));for(const sub of category.subs)group.append(option(JSON.stringify([category.name,sub]),sub));categorySelect.append(group)}
    accountSelect?.addEventListener('change',()=>{const selected=accounts[accountSelect.selectedIndex-1];state.account=selected?selected.id:'';state.page=1;render()})
    typeSelect.addEventListener('change',()=>{state.type=typeSelect.value;state.page=1;render()})
    categorySelect.addEventListener('change',()=>{state.category=categorySelect.value?JSON.parse(categorySelect.value):null;state.page=1;render()})
    dateSelect.addEventListener('change',()=>{state.date=dateSelect.value;state.page=1;render()})
    const clearFilters=element('button','history-clear','Clear Filters');clearFilters.type='button';clearFilters.hidden=true;clearFilters.addEventListener('click',()=>{Object.assign(state,{search:'',account:'',type:'',category:null,date:'month',page:1});search.value='';typeSelect.value='';categorySelect.value='';dateSelect.value='month';render()})
    const summaries=element('div','history-summaries'),totals=[]
    for(const label of ['Income','Expenses','Net Cash Flow']){const card=element('div','history-summary'),name=element('span','',label),value=element('strong');card.append(name,value);summaries.append(card);totals.push(value)}
    const list=element('div','history-list'),status=element('p','history-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite')
    const footer=element('div','history-footer'),count=element('span','history-count'),pagination=element('nav','history-pagination');pagination.setAttribute('aria-label','Transaction history pages');footer.append(count,pagination)
    container.append(heading,searchRow,filters,clearFilters,summaries,status,list,footer)
    const small=matchMedia('(max-width: 600px)');small.addEventListener('change',()=>render())
    function render(){
      const source=options.getData();accounts=Array.isArray(source.accounts)?source.accounts.filter(account=>account&&typeof account==='object'):[];records=Array.isArray(source.records)?source.records:[]
      if(scoped){records=accounts.some(a=>a.id===accountId)?records.filter(r=>[r.accountId,r.fromId,r.toId].includes(accountId)):[];state.account=accountId}
      else {accountSelect.replaceChildren(option('','All accounts'),...accounts.map((a,i)=>option(String(i),a.name||'Account name unavailable')))
      const selected=accounts.findIndex(a=>a.id===state.account);if(selected<0)state.account='';accountSelect.selectedIndex=selected+1}
      clearSearch.hidden=!state.search;const changed=!!(state.search||(!scoped&&state.account)||state.type||state.category||state.date!=='month');clearFilters.hidden=!changed
      list.replaceChildren();pagination.replaceChildren()
      if(source.status!=='ready'){
        totals.forEach(value=>{value.textContent='\u2014';value.className=''})
        status.textContent=source.status==='loading'?'Loading transaction history...':'Transaction history is unavailable until Wallet data loads successfully.';count.textContent='';return
      }
      const result=query(records,accounts,state,new Date(),small.matches?3:10,options.pageSize);state.page=result.page
      totals[0].textContent=options.money(result.income);totals[0].className='history-income'
      totals[1].textContent=options.money(result.expenses);totals[1].className='history-expense'
      totals[2].textContent=(result.net>=0?'+':'')+options.money(result.net);totals[2].className=result.net>=0?'history-transfer':'history-expense'
      status.textContent=result.total?'':records.length?'No matching transactions.':'No transactions yet.'
      const names=new Map(accounts.map(a=>[a.id,a.name||'Account name unavailable']))
      for(const group of result.groups){const parts=group.date?.split('-').map(Number);const label=parts?new Date(parts[0],parts[1]-1,parts[2]).toLocaleDateString('en-PH',{month:'long',day:'numeric',year:'numeric'}):'Undated / invalid date';const date=element('h3','history-date',label);list.append(date)
        for(const record of group.records){const row=element('div','history-row'),glyph=element('div','history-record-icon'),details=element('div','history-record-details'),amount=element('strong','history-amount history-'+record.type)
          if(record.type==='transfer'){glyph.append(icon('arrows-left-right'));glyph.classList.add('history-transfer-icon')}
          else {const category=options.categories.find(c=>c.name===record.category)||options.categories.at(-1);glyph.style.background=category.color;glyph.innerHTML=window.renderWorthItCategoryIcon(record.category)}
          const transferNames=(names.get(record.fromId)||'Account unavailable')+' \u2192 '+(names.get(record.toId)||'Account unavailable')
          const name=element('div','history-record-name',record.type==='transfer'&&scoped?transferNames:record.description||record.name||(record.type==='transfer'?transferNames:record.category||'Transaction'));name.title=name.textContent
          const meta=element('div','history-record-meta',record.type==='transfer'?(scoped?(record.fromId===accountId?'Transfer sent':'Transfer received'):(record.description?transferNames+' \u00b7 ':'')+'Transfer between accounts'):(record.subcategory||record.category||'Category unavailable')+(scoped?'':' \u00b7 '+(names.get(record.accountId)||'Account unavailable')))
          if(record.time)meta.append(doc.createTextNode(' \u00b7 '+record.time));details.append(name,meta)
          const value=Number(record.amount),signed=record.type==='expense'?-value:value
          amount.textContent=record.type==='transfer'?(scoped?(record.fromId===accountId?'-':'+'):'')+options.money(value):(signed>0?'+':'')+options.money(signed)
          const edit=button('Edit transaction','pencil',()=>options.onEdit(record.id,record.type));edit.dataset.recordId=String(record.id)
          row.append(glyph,details,amount,edit);list.append(row)
        }
      }
      count.textContent=`Showing ${result.start}${result.total?'\u2013'+result.end:''} of ${result.total} records`
      if(result.undated&&state.date!=='all')count.append(doc.createTextNode(` \u00b7 ${result.undated} undated/invalid-date records outside date filters`))
      const go=page=>{state.page=page;render()}
      const prev=button('Previous history page','chevron-left',()=>go(result.page-1));prev.disabled=result.page<=1
      pagination.append(prev)
      for(const page of result.pages){const b=element('button','history-page',String(page));b.type='button';b.setAttribute('aria-label',`History page ${page}`);if(page===result.page)b.setAttribute('aria-current','page');b.addEventListener('click',()=>go(page));pagination.append(b)}
      const next=button('Next history page','chevron-right',()=>go(result.page+1));next.disabled=result.page>=result.totalPages;pagination.append(next)
    }
    // Read the same loading/error indicators as the existing app shell, without changing sync.
    new MutationObserver(()=>render()).observe(doc.documentElement,{attributes:true,attributeFilter:['class']})
    const observedScreens=new WeakSet()
    const errorScreen=()=>doc.querySelector('[data-worthit-cloud-loading]')
    const observer=new MutationObserver(mutations=>{if(mutations.some(m=>m.type==='attributes'||[...m.addedNodes].some(n=>n.nodeType===1&&n.hasAttribute('data-worthit-cloud-loading')))){const screen=errorScreen();if(screen&&!observedScreens.has(screen)){observedScreens.add(screen);observer.observe(screen,{attributes:true,attributeFilter:['class']})}render()}})
    observer.observe(doc.body,{childList:true})
    function setAccount(id){if(accountId!==id){accountId=id;Object.assign(state,{search:'',type:'',category:null,date:'month',page:1});search.value='';typeSelect.value='';categorySelect.value='';dateSelect.value='month'}render()}
    return {render,setAccount}
  }
  return {dateOptions,dateKey,validDate,dateRange,query,create}
})
