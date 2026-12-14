const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), vm = require('node:vm')
const types = require('../public/js/account-types.js')
const calculator = require('../public/js/networth-calculator.js')
const source = fs.readFileSync('public/js/spendit-app.js', 'utf8')

function load(context, name) {
  const start = source.indexOf('function ' + name + '(')
  assert.notEqual(start, -1)
  const rest = source.slice(start)
  for (const end of [rest.indexOf('\n'), ...Array.from(rest.matchAll(/^\}/gm), m => m.index + 1)]) {
    try { new vm.Script(rest.slice(0, end)).runInContext(context); return }
    catch (error) { if (!(error instanceof SyntaxError)) throw error }
  }
  assert.fail('Cannot load ' + name)
}

function fixture() {
  const nodes = new Map(), values = new Map(), writes = [], cloud = []
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, {
      innerHTML: '', textContent: '', classes: new Set(),
      classList: { toggle(name, on) { const classes = nodes.get(id).classes; on ? classes.add(name) : classes.delete(name) } }
    })
    return nodes.get(id)
  }
  const buttons = ['card', 'list'].map(view => ({ dataset: { accountsView: view }, attrs: {}, setAttribute(k, v) { this.attrs[k] = v } }))
  const accounts = [
    { id: 'a', name: 'Custom Blue', type: 'e-wallet', initial: 100, color: '#027CFF' },
    { id: 'b', name: 'Custom Green', type: 'multi-currency', initial: 10, color: '#9EE771' }
  ]
  const records = [
    { id: 'income', type: 'income', accountId: 'a', amount: 20 },
    { id: 'transfer', type: 'transfer', fromId: 'a', toId: 'b', amount: 5 },
    { id: 'fee', type: 'expense', accountId: 'a', amount: 1, source: 'transfer-fee' }
  ]
  const context = vm.createContext({
    accounts, records, accountsView: 'card', selectedAccountId: 'a', currentPageId: 'dashboardPage',
    categoryPieRange: 'all', categoryPieStartDate: '', categoryPieEndDate: '',
    enabledAccountIds: new Set(['a']), UI_KEY: 'expensepath-ui-v1',
    document: { getElementById: node, querySelectorAll: () => buttons },
    window: { WorthItAccountTypes: types, saveSpendItKeyToCloud: (key, raw) => cloud.push([key, raw]) },
    localStorage: { getItem: key => values.get(key) ?? null, setItem(key, raw) { writes.push(key); values.set(key, raw) } },
    accountBalance: id => calculator.calculateSpendItAccountBalance(accounts.find(a => a.id === id), records),
    accountIsEnabled: id => context.enabledAccountIds.has(id), money: n => 'PHP ' + n,
    saveAccounts() { assert.fail('View switching must not save accounts') },
    saveRecords() { assert.fail('View switching must not save records') }
  })
  require('./helpers/icons.cjs')(context)
  for (const name of ['escapeHtml', 'spendItHandlerArg', 'safeSpendItAccountColor', 'accountColor',
    'accountOptionTextColor', 'formatAccountType', 'saveUi', 'loadUi', 'setAccountsView', 'renderDashboardAccounts']) load(context, name)
  return { context, accounts, records, node, buttons, values, writes, cloud }
}

test('Card/List views share balances, ordering, stored colors, contrast, type icons and Add Account', () => {
  const f = fixture(), original = JSON.stringify([f.accounts, f.records])
  f.context.renderDashboardAccounts()
  const cards = f.node('dashboardAccountsGrid').innerHTML
  assert.ok(cards.includes('background:#027CFF;color:#FFFFFF'))
  assert.ok(cards.includes('background:#9EE771;color:#061313'))
  assert.ok(cards.includes(types.label('e-wallet')))
  assert.ok(cards.includes(types.label('multi-currency')))
  assert.ok(cards.includes(f.context.window.WorthItIcons.render('smartphone', 20)))
  assert.ok(cards.includes(f.context.window.WorthItIcons.render('globe', 20)))
  assert.ok(cards.indexOf('Custom Blue') < cards.indexOf('Custom Green'))
  assert.ok(cards.includes('is-excluded'))
  assert.doesNotMatch(cards, /account-dot|eye_open\.png|eye_closed\.png/)
  assert.equal(f.node('dashboardTotalBalance').textContent, 'PHP 129')
  f.context.setAccountsView('list')
  assert.equal(f.node('dashboardAccountsGrid').innerHTML, cards)
  assert.ok(f.node('dashboardAccountsGrid').classes.has('is-list-view'))
  assert.equal(f.buttons[1].attrs['aria-pressed'], 'true')
  assert.equal(f.buttons[0].attrs['aria-pressed'], 'false')
  assert.equal(JSON.stringify([f.accounts, f.records]), original)
  assert.deepEqual(f.writes, ['expensepath-ui-v1'])
  assert.deepEqual(f.cloud.map(([key]) => key), ['expensepath-ui-v1'])
  assert.equal(JSON.parse(f.values.get('expensepath-ui-v1')).accountsView, 'list')
  assert.deepEqual(JSON.parse(f.values.get('expensepath-ui-v1')).enabledAccountIds, ['a'])
  f.context.setAccountsView('card')
  assert.equal(f.node('dashboardAccountsGrid').classes.has('is-list-view'), false)
  const count = f.writes.length
  f.context.setAccountsView('unsupported')
  assert.equal(f.writes.length, count)
})

test('view preference defaults safely and survives reading existing UI preferences', () => {
  for (const [stored, expected] of [[{}, 'card'], [{ accountsView: 'list' }, 'list'], [{ accountsView: 'card' }, 'card'], [{ accountsView: '<script>' }, 'card']]) {
    const f = fixture()
    f.values.set('expensepath-ui-v1', JSON.stringify(stored))
    vm.runInContext(source.slice(source.indexOf('let ui = loadUi();'), source.indexOf('let selectedAccountId')), f.context)
    assert.equal(vm.runInContext('accountsView', f.context), expected)
  }
})

test('empty accounts retain Add Account in both views and report zero without financial saves', () => {
  const f = fixture()
  f.accounts.length = 0
  for (const view of ['card', 'list']) {
    f.context.setAccountsView(view)
    assert.equal(f.node('dashboardTotalBalance').textContent, 'PHP 0')
    assert.match(f.node('dashboardAccountsGrid').innerHTML, /onclick="openAccountModal\(\)"/)
    assert.doesNotMatch(f.node('dashboardAccountsGrid').innerHTML, /onclick="openAccountPage/)
  }
})
