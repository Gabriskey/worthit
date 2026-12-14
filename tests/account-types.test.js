const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const types = require('../public/js/account-types.js')
const calculator = require('../public/js/networth-calculator.js')

test('all nine classifications have the approved order, labels and real shared icons', () => {
  assert.deepEqual(types.options.map(o => [o.label, o.icon]), [
    ['General', 'wallet'], ['Cash', 'banknote'], ['Bank Account', 'landmark'],
    ['Digital Bank', 'building-2'], ['E-Wallet', 'smartphone'], ['Multi-Currency', 'globe'],
    ['Credit Card', 'credit-card'], ['Savings', 'piggy-bank'], ['Investment', 'trending-up']
  ])
  const context = vm.createContext({ window: {}, document: { readyState: 'loading', addEventListener() {} } })
  vm.runInContext(fs.readFileSync('public/js/worthit-icons.js', 'utf8'), context)
  for (const option of types.options) assert.ok(context.window.WorthItIcons.keys.includes(option.icon))
})

test('legacy classifications display canonically without modifying stored values', () => {
  for (const [raw, expected] of [
    ['general', 'General'], ['cash', 'Cash'], ['credit card', 'Credit Card'],
    ['Savings', 'Savings'], ['savings account', 'Savings'], ['SAVINGS_ACCOUNT', 'Savings'],
    ['BANK ACCOUNT', 'Bank Account'], ['e wallet', 'E-Wallet'], ['multi_currency', 'Multi-Currency']
  ]) assert.equal(types.label(raw), expected)
  assert.equal(types.label('Unrecognized legacy type'), 'Unrecognized legacy type')
  assert.equal(types.label(null), 'Account')
  const original = [{ id: 'old', type: 'Savings', initial: 10 }]
  const before = JSON.stringify(original)
  original.forEach(a => types.label(a.type))
  assert.equal(JSON.stringify(original), before)
})

test('reclassification has no effect on balances, transfer direction or Net Worth', () => {
  const records = [
    { id: 'income', type: 'income', accountId: 'a', amount: 10 },
    { id: 'expense', type: 'expense', accountId: 'a', amount: 2 },
    { id: 'transfer', type: 'transfer', fromId: 'a', toId: 'b', amount: 3 },
    { id: 'fee', type: 'expense', source: 'transfer-fee', accountId: 'a', amount: 1 }
  ]
  const before = JSON.stringify(records)
  for (const { value } of types.options) {
    const result = calculator.calculateNetWorth({
      accounts: [{ id: 'a', type: value, initial: 100 }, { id: 'b', initial: 0 }],
      records, financePlanner: {}, payoffs: [], asOfDate: '2026-12-14'
    })
    assert.equal(result.totalAccountBalances, 107)
    assert.equal(result.netWorth, 107)
    assert.equal(calculator.calculateSpendItAccountBalance({ id: 'a', initial: 100, type: value }, records), 104)
  }
  assert.equal(JSON.stringify(records), before)
})

test('existing backup validation accepts all new and legacy account classifications unchanged', () => {
  const forbidden = () => assert.fail('Unexpected financial data access')
  const context = vm.createContext({
    console, window: {}, document: { readyState: 'loading', addEventListener() {} },
    watchAuthState() {}, loadUserAppState: forbidden, runUserStorageRestoreTransaction: forbidden
  })
  vm.runInContext(fs.readFileSync('public/js/worthit-backup.js', 'utf8')
    .replace(/^import[\s\S]*?from "[^\"]+"\r?\n/gm, ''), context)
  const accounts = [...types.options.map(o => o.value), 'Savings', 'savings account', 'custom legacy']
    .map((type, index) => ({ id: 'account-' + index, name: 'Synthetic', type, initial: 1 }))
  const backup = {
    format: 'worthit-backup', version: 1, exportedAt: '2026-12-14T00:00:00Z', included: ['spendit'],
    data: { spendit: { 'expensepath-accounts-v1': JSON.stringify(accounts), 'expensepath-records-v1': '[]' } }
  }
  const before = JSON.stringify(backup)
  context.validateBackup(backup)
  assert.equal(JSON.stringify(backup), before)
})

function dropdownFixture() {
  class Node {
    constructor() {
      this.children = []; this.attrs = {}; this.style = {}; this.handlers = {}; this.value = ''; this.hidden = false
      this.classList = { toggle() {} }; this.scrollHeight = 330
    }
    append(...items) { this.children.push(...items) }
    after() {}
    setAttribute(k, v) { this.attrs[k] = v }
    removeAttribute(k) { delete this.attrs[k] }
    addEventListener(k, fn) { this.handlers[k] = fn }
    getBoundingClientRect() { return { top: 450, bottom: 494, left: 20, width: 220, height: Math.min(330, parseFloat(this.style.maxHeight) || 330) } }
    scrollIntoView() {}
    focus() {}
    contains(target) { return target === this || this.children.includes(target) }
    dispatchEvent(event) { this.handlers[event.type]?.(event) }
    get options() { return this.children }
  }
  const body = new Node(), document = {
    body, handlers: {}, createElement() { return new Node() }, querySelectorAll() { return [] },
    addEventListener(k, fn) { this.handlers[k] = fn }
  }
  const window = { document, innerWidth: 320, innerHeight: 600, WorthItIcons: { render: () => '<svg></svg>' }, addEventListener() {} }
  const context = vm.createContext({ window, Event })
  vm.runInContext(fs.readFileSync('public/js/account-types.js', 'utf8'), context)
  const select = new Node()
  select.ownerDocument = document; select.id = 'accountType'; select.value = 'Savings'
  // The trigger is inserted immediately after the select in the real DOM.
  let trigger
  select.after = node => { trigger = node }
  const instance = window.WorthItAccountTypes.attach(select)
  return { api: instance, select, panel: body.children[0], trigger, document, window }
}

test('custom dropdown preserves legacy values, keyboard selection, outside close and upward positioning', () => {
  const f = dropdownFixture()
  f.api.setValue('Savings')
  assert.equal(f.select.value, 'Savings')
  assert.equal(f.trigger.children[0].textContent, 'Savings')
  f.trigger.handlers.click()
  assert.equal(f.panel.hidden, false)
  assert.ok(parseFloat(f.panel.style.top) < 450)
  assert.equal(f.panel.children[7].attrs['aria-selected'], 'true')
  const key = key => f.trigger.handlers.keydown({ key, preventDefault() {}, stopPropagation() {} })
  key('Home'); key('ArrowDown'); key('Enter')
  assert.equal(f.select.value, 'cash')
  assert.equal(f.panel.hidden, true)
  f.trigger.handlers.click(); key('Escape'); assert.equal(f.panel.hidden, true)
  f.trigger.handlers.click(); key('Tab'); assert.equal(f.panel.hidden, true)
  f.trigger.handlers.click(); f.document.handlers.pointerdown({ target: {} }); assert.equal(f.panel.hidden, true)
  f.api.setValue('Unknown legacy'); assert.equal(f.select.value, 'Unknown legacy')
  assert.equal(f.trigger.children[0].textContent, 'Unknown legacy')
})
