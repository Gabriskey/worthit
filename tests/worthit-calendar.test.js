const test = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
function setup() {
  class Element {
    constructor() { this.children = []; this.attributes = {}; this.dataset = {}; this.listeners = {}; this.classList = {add(){}} }
    append(...items) { this.children.push(...items) }
    replaceChildren() { this.children = [] }
    setAttribute(key,value) { this.attributes[key] = value }
    addEventListener(name,callback) { this.listeners[name] = callback }
  }
  const context = {window:{},document:{readyState:'loading',addEventListener(){},createElement(){return new Element()}},Date}
  require('./helpers/icons.cjs')(context)
  vm.runInNewContext(fs.readFileSync('public/js/worthit-calendar.js','utf8'),context)
  return {api:context.window.WorthItCalendar,root:new Element()}
}
test('calendar rejects impossible dates and retains local calendar day',()=>{
  const {api}=setup()
  assert.equal(api.parse('2025-02-29'),null)
  assert.equal(api.parse('2024-02-30'),null)
  assert.equal(api.key(api.parse('2024-02-29')),'2024-02-29')
})
test('calendar renders leap February, selected date and disabled dates',()=>{
  const {api,root}=setup()
  api.render(root,{month:new Date(2024,1,1),selected:'2024-02-15',min:'2024-02-10',max:'2024-02-20'})
  const days=root.children[2].children.filter(day=>day.dataset.date)
  assert.equal(days.length,29)
  assert.equal(days.find(day=>day.dataset.date==='2024-02-09').disabled,true)
  assert.equal(days.find(day=>day.dataset.date==='2024-02-21').disabled,true)
  assert.equal(days.find(day=>day.dataset.date==='2024-02-15').attributes['aria-pressed'],'true')
})
test('calendar selection returns exact storage-compatible date only through callback',()=>{
  const {api,root}=setup();let selected=null
  api.render(root,{month:new Date(2026,11,1),onSelect:value=>{selected=value}})
  root.children[2].children.find(day=>day.dataset.date==='2026-12-09').listeners.click()
  assert.equal(selected,'2026-12-09')
})
test('calendar previous month honors minimum month',()=>{
  const {api,root}=setup()
  api.render(root,{month:new Date(2026,11,1),min:'2026-12-09'})
  assert.equal(root.children[0].children[0].disabled,true)
})
