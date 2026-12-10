const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const source = fs.readFileSync('public/js/spendit-app.js', 'utf8')
function section(start, end) {
  const from = source.indexOf(start), to = source.indexOf(end, from + start.length)
  assert.ok(from >= 0 && to > from)
  return source.slice(from, to)
}
function fixture(sidebar = true) {
  const nodes = new Map(), notices = [], writes = [], pickerCalls = []
  const node = id => {
    if (!nodes.has(id)) {
      const classes = new Set()
      nodes.set(id, {value:'', textContent:'', innerHTML:'', hidden:false, handlers:{},
        classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c),toggle(c,on){on?classes.add(c):classes.delete(c)}},
        style:{setProperty(key,value){this[key]=value}}, getBoundingClientRect:()=>({height:900}),
        addEventListener(event,fn){this.handlers[event]=fn}})
    }
    return nodes.get(id)
  }
  const context = vm.createContext({console,Date,Number,Math,String,accounts:[{id:'a',name:'A'},{id:'b',name:'B'}],
    document:{body:{classList:{contains:()=>sidebar}},getElementById:node},
    window:{WorthItModal:{notice:message=>notices.push(message)}},
    render(){},closeCategoryPicker(){},updateCategoryPickerButton(){},syncSelectedCategory(){},
    renderAccountPicker:(...args)=>pickerCalls.push(args),renderTransferAccountPickers:()=>pickerCalls.push(['transfer']),
    nowDate:()=> '2026-12-10',nowTime:()=> '12:00',uid:()=>assert.fail('Editing must not create a new ID'),
    saveRecords:()=>writes.push(vm.runInContext('JSON.stringify(records)',context)),
    openDeleteModal:(title,message,callback)=>{context.confirmDelete=callback},
    transferFeeDescription:()=> 'Synthetic fee'
  })
  require('./helpers/icons.cjs')(context)
  for (const id of ['recordAmount','amountPreview','calculatorStatus','recordAccount','recordCategory','recordDescription','recordNotes','recordDate','recordTime','recordFromAccount','recordToAccount']) context[id]=node(id)
  vm.runInContext(`let records=[],editingRecordId=null,selectedAccountId='a',recordType='expense',calculatorAccumulator=null,calculatorCurrentInput='',calculatorPendingOperator='',calculatorWaitingForOperand=false,calculatorJustCalculated=false,calculatorError='';`,context)
  for(const [start,end] of [
    ['function getLinkedTransferFee(', 'function loadUi('],
    ['function closeRecordModal(', 'window.addEventListener(\'resize\''],
    ['function setRecordType(', 'function parseSpendItNumber('],
    ['function parseSpendItNumber(', 'function escapeHtml(']
  ]) vm.runInContext(section(start,end),context)
  const run = code=>vm.runInContext(code,context)
  return {context,node,notices,writes,pickerCalls,run,records:()=>JSON.parse(run('JSON.stringify(records)')),
    seed:records=>{context.seed=records;run('records=JSON.parse(JSON.stringify(seed))')},
    submit:()=>node('recordForm').handlers.submit({preventDefault(){}})}
}
const base = {id:'quote\'and"stable',type:'expense',accountId:'a',amount:12.5,category:'Food & Drinks',subcategory:'Groceries',description:'Fixture',date:'2026-12-10',time:'10:30',notes:'Original note'}
for(const variant of [base,{...base,type:'income',category:'Income',subcategory:''},{...base,source:'planner',plannerEntryId:'planner-test'},
  {...base,type:'transfer',fromId:'a',toId:'b',category:'Transfer'},
  {...base,type:'transfer',fromId:'a',toId:'b',category:'Transfer',transferFeeRecordId:'fee'}]) {
 test(`shared edit opens and updates same ID: ${variant.type} / ${variant.source || (variant.transferFeeRecordId ? 'with fee' : 'manual')}`,()=>{
  const f=fixture();const fee={id:'fee',type:'expense',source:'transfer-fee',transferRecordId:variant.id,accountId:'a',amount:1}
  f.seed(variant.transferFeeRecordId?[variant,fee]:[variant])
  const before=f.records()
  if(variant.type==='transfer')f.context.editTransfer(variant.id);else f.context.editRecord(variant.id)
  assert.equal(f.node('recordModalBackdrop').classList.contains('open'),true)
  assert.equal(f.node('recordModalBackdrop').style['--record-modal-shell-height'],'0px')
  assert.equal(f.node('recordAmount').value,'12.5')
  assert.equal(f.run('calculatorCurrentInput'),'12.5')
  assert.equal(f.run('recordType'),variant.type)
  assert.equal(f.node('recordNotes').value,'Original note')
  assert.equal(f.node('recordDate').value,variant.date)
  assert.equal(f.node('recordTime').value,variant.time)
  assert.equal(f.node('recordDescription').value,variant.description)
  if(variant.type==='transfer') {
    assert.equal(f.node('recordFromAccount').value,'a');assert.equal(f.node('recordToAccount').value,'b')
    assert.equal(f.node('recordTransferFee').value,variant.transferFeeRecordId?'1':'')
  } else {
    assert.equal(f.node('recordAccount').value,'a');assert.equal(f.node('recordCategory').value,`${variant.category}|${variant.subcategory}`)
  }
  f.context.closeRecordModal();assert.deepEqual(f.records(),before);assert.equal(f.writes.length,0)
  if(variant.type==='transfer')f.context.editTransfer(variant.id);else f.context.editRecord(variant.id)
  f.context.setAmountCalculatorValue(13.25);f.submit()
  assert.equal(f.writes.length,1)
  assert.equal(f.records().length,before.length)
  assert.equal(f.records().find(r=>r.id===variant.id).amount,13.25)
  if(variant.transferFeeRecordId)assert.equal(f.records().find(r=>r.id==='fee').transferRecordId,variant.id)
 })
}
test('generated fees and Income links keep their existing edit/delete notices',()=>{
 const f=fixture()
 for(const source of ['transfer-fee','earnit']) {
  f.seed([{...base,source}]);f.context.editRecord(base.id);f.context.deleteRecord(base.id)
  assert.equal(f.node('recordModalBackdrop').classList.contains('open'),false)
  assert.equal(f.writes.length,0)
 }
 assert.equal(f.notices[0],'This transfer fee is managed by its transfer. Edit the transfer instead.')
 assert.match(f.notices[2],/Edit it from Income instead/)
})
test('legacy top header retains its offset; sidebar ignores full viewport height',()=>{
 for(const sidebar of [true,false]) {const f=fixture(sidebar);f.context.updateRecordModalViewport();assert.equal(f.node('recordModalBackdrop').style['--record-modal-shell-height'],sidebar?'0px':'900px')}
})
test('switching edits clears stale notes and delete targets only the selected ID',()=>{
 const f=fixture();f.seed([base,{...base,id:'second',notes:undefined}]);f.context.editRecord(base.id);f.context.closeRecordModal();f.context.editRecord('second');assert.equal(f.node('recordNotes').value,'');f.context.deleteRecord('second');f.context.confirmDelete();assert.deepEqual(f.records().map(r=>r.id),[base.id])
})
