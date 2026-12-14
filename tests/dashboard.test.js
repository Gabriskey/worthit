const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  vm = require('node:vm')
const dashboard = require('../public/js/dashboard.js'),
  calculator = require('../public/js/networth-calculator.js'),
  history = require('../public/js/spendit-history.js')
const now = new Date(2026, 11, 10),
  sources = {
    accounts: [
      { id: 'a', name: 'Cash', initial: 100, color: '#027CFF' },
      { id: 'b', name: 'Hidden from reports', initial: 20 }
    ],
    records: [
      {
        id: 'income',
        type: 'income',
        source: 'earnit',
        earnItEntryId: 'e',
        accountId: 'a',
        amount: 50,
        date: '2026-12-10'
      },
      {
        id: 'expense',
        type: 'expense',
        source: 'planner',
        accountId: 'a',
        amount: 10,
        date: '2026-12-09'
      },
      {
        id: 'transfer',
        type: 'transfer',
        fromId: 'a',
        toId: 'b',
        amount: 15,
        date: '2026-12-08'
      },
      {
        id: 'fee',
        type: 'expense',
        source: 'transfer-fee',
        accountId: 'a',
        amount: 2,
        date: '2026-12-08'
      },
      {
        id: 'old',
        type: 'expense',
        accountId: 'a',
        amount: 3,
        date: '2025-12-10'
      }
    ],
    financePlanner: {},
    payoffs: [
      { id: 'p', name: 'Debt', total: 100, paid: 75, monthly: 5, dueDay: 15 }
    ],
    goals: [{ name: 'Savings', saved: 10, target: 100, accountId: 'a' }]
  }
test('Dashboard balances and Net Worth reuse canonical values, including all accounts and excluding Savings allocations', () => {
  const before = JSON.stringify(sources),
    result = dashboard.model(sources, now),
    canonical = calculator.calculateNetWorth({
      ...sources,
      asOfDate: '2026-12-10'
    })
  assert.deepEqual(result.financial, canonical)
  assert.equal(result.financial.totalAccountBalances, 155)
  assert.equal(result.financial.remainingLiabilities, 25)
  assert.equal(result.financial.netWorth, 130)
  assert.equal(result.financial.accountBalances.length, 2)
  assert.equal(result.goals[0].percent, 10)
  assert.equal(JSON.stringify(sources), before)
})
test('monthly cash flow counts Income links once, Planner expenses and fees once, and excludes transfer principal', () => {
  const flow = dashboard.cashFlow(sources.records, sources.accounts, '2026-12')
  assert.equal(flow.income, 50)
  assert.equal(flow.expenses, 12)
  assert.equal(flow.net, 38)
  assert.equal(
    flow.buckets.reduce((s, b) => s + b.income, 0),
    flow.income
  )
  assert.equal(
    flow.buckets.reduce((s, b) => s + b.expenses, 0),
    flow.expenses
  )
  assert.equal(
    dashboard.cashFlow(sources.records, sources.accounts, '2025-12').expenses,
    3
  )
})
test('recorded month options and selected month handle year and leap-day boundaries without changing current metrics', () => {
  assert.deepEqual(
    dashboard.availableMonths(
      [...sources.records, { date: '2027-01-01' }],
      now
    ),
    ['2026-12', '2025-12']
  )
  const records = [
    { id: 'leap', type: 'income', amount: 5, date: '2024-02-29' },
    { id: 'next', type: 'expense', amount: 2, date: '2024-03-01' }
  ]
  assert.equal(dashboard.cashFlow(records, [], '2024-02').income, 5)
  assert.equal(dashboard.cashFlow(records, [], '2024-02').expenses, 0)
  const before = dashboard.model(sources, now).financial
  dashboard.cashFlow(sources.records, sources.accounts, '2025-12')
  assert.deepEqual(dashboard.model(sources, now).financial, before)
})
test('upcoming payments prioritize recorded overdue dates and exclude purchased/Wishlist items and settled payoffs', () => {
  const data = {
    ...sources,
    financePlanner: {
      December: [
        { label: 'Later', amount: 5, date: '2026-12-28' },
        { label: 'Today', amount: 7, date: '2026-12-10' },
        { label: 'Overdue', amount: 2, date: '2026-12-01' },
        { label: 'Wish', wishlistId: 'w', amount: 50, date: '2026-12-01' },
        {
          label: 'Purchased',
          status: 'purchased',
          amount: 50,
          date: '2026-12-01'
        }
      ]
    },
    payoffs: [
      ...sources.payoffs,
      {
        id: 'settled',
        name: 'Settled',
        total: 20,
        paid: 20,
        monthly: 9,
        dueDay: 1
      }
    ]
  }
  const result = dashboard.model(data, now)
  assert.deepEqual(
    result.payments.map((p) => p.name),
    ['Overdue', 'Today', 'Debt', 'Later']
  )
  assert.equal(result.payments[2].amount, 5)
})
test('explicit installment series appear once, derived payoffs are not added a second time and no dates are invented', () => {
  const installment = {
    label: 'Installment',
    amount: 10,
    recurring: true,
    installmentSeriesId: 'series',
    installmentTotal: 100
  }
  const data = {
    ...sources,
    financePlanner: {
      December: [
        { ...installment, date: '2026-12-15' },
        { ...installment, date: '2026-12-20' }
      ],
      January: [{ ...installment, date: '2027-01-15' }]
    },
    payoffs: [
      { id: 'no-day', name: 'No date', total: 20, paid: 0, monthly: 1 },
      { id: 'settled', total: 20, paid: 30, monthly: 10 }
    ]
  }
  const result = dashboard.model(data, now)
  assert.equal(
    result.payments.filter((p) => p.name === 'Installment').length,
    1
  )
  assert.equal(
    result.payments.find((p) => p.name === 'Installment').date,
    '2026-12-15'
  )
  assert.equal(result.payments.find((p) => p.name === 'No date').date, null)
})
test('recent records use shared all-time ordering, preserve transfer identity and return only five real records', () => {
  const data = {
    ...sources,
    records: [
      ...sources.records,
      {
        id: 'new',
        type: 'expense',
        amount: 1,
        date: '2026-12-10',
        time: '23:00'
      },
      { id: 'undated', type: 'income', amount: 2 }
    ]
  }
  const before = JSON.stringify(data)
  assert.deepEqual(
    dashboard.model(data, now).recent,
    history.query(data.records, data.accounts, { date: 'all' }, now, 10, 5)
      .visible
  )
  assert.equal(dashboard.model(data, now).recent[0].id, 'new')
  assert.equal(
    dashboard.model(data, now).recent.filter((r) => r.id === 'transfer').length,
    1
  )
  assert.equal(JSON.stringify(data), before)
})
test('empty Dashboard is honest, completed Savings goals are not active, and charts use only saved snapshots', () => {
  const result = dashboard.model(
    { accounts: [], records: [], financePlanner: {}, payoffs: [], goals: [] },
    now
  )
  assert.equal(result.financial.netWorth, 0)
  assert.deepEqual(result.recent, [])
  assert.deepEqual(result.payments, [])
  assert.equal(
    dashboard.model({ ...sources, goals: [{ saved: 100, target: 100 }] }, now)
      .goals.length,
    0
  )
  const view = require('../public/js/networth-history-view.js')
  const points = view.prepareHistoryPresentation([
    { date: '2026-10-15', netWorth: -5 },
    { date: '2026-12-01', netWorth: 10 }
  ])
  assert.equal(points.points.length, 2)
  assert.equal(view.buildGraphModel(points.points).points.length, 2)
})
function syncFixture(load, loadSnapshots = async () => []) {
  let callback
  const values = new Map(),
    renders = [],
    events = {},
    calls = [],
    errors = []
  const window = {
    WorthItSpendItHistory: history,
    WorthItNetWorthCalculator: calculator,
    WorthItNetWorthHistory: require('../public/js/networth-history.js'),
    renderWorthItHome: (s) => renders.push(s),
    addEventListener: (key, handler) => (events[key] = handler),
    showWorthItCloudLoading() {},
    finishWorthItCloudLoading() {},
    resetWorthItCloudError() {},
    failWorthItCloudLoading: (message) => errors.push(message)
  }
  const context = vm.createContext({
    window,
    console: { error() {} },
    Date,
    loadUserAppState: (uid, app) => {
      calls.push([uid, app])
      return load(uid, app)
    },
    loadUserNetWorthSnapshots: loadSnapshots,
    watchAuthState: (cb) => (callback = cb),
    localStorage: {
      setItem: (k, v) => values.set(k, v),
      getItem: (k) => values.get(k) || null,
      removeItem: (k) => values.delete(k)
    }
  })
  vm.runInContext(
    fs
      .readFileSync('public/js/home-sync.js', 'utf8')
      .replace(/^import .*\r?\n/gm, ''),
    context
  )
  return {
    auth: (user) => callback(user),
    values,
    renders,
    calls,
    errors,
    events
  }
}
const cloudState = (app) => ({
  storage:
    app === 'spendit'
      ? {
          'expensepath-accounts-v1': JSON.stringify(sources.accounts),
          'expensepath-records-v1': JSON.stringify(sources.records)
        }
      : app === 'planit'
        ? {
            financePlanner: '{}',
            worthitPayoffs: JSON.stringify(sources.payoffs)
          }
        : { savingsGoals: JSON.stringify(sources.goals) }
})
test('fresh browser consolidates three source reads and one history read; sign-out clears private cache and in-memory view', async () => {
  let reads = 0
  const f = syncFixture(
    async (uid, app) => cloudState(app),
    async () => {
      reads++
      return [{ date: '2026-12-01', netWorth: 1 }]
    }
  )
  await f.auth({ uid: 'A' })
  assert.deepEqual(
    f.calls.map((c) => c[1]),
    ['spendit', 'planit', 'saveit']
  )
  assert.equal(reads, 1)
  assert.equal(f.renders.at(-1).status, 'ready')
  assert.ok(f.values.has('savingsGoals'))
  await f.auth(null)
  assert.equal(f.values.size, 0)
  assert.equal(f.renders.at(-1).status, 'signedout')
})
test('required read failures and malformed financial sources never turn stale cache into displayed zeros', async () => {
  for (const mode of ['offline', 'corrupt']) {
    const f = syncFixture(async (uid, app) => {
      if (app === 'spendit') {
        if (mode === 'offline') throw Error('Offline')
        return { storage: { 'expensepath-records-v1': 'broken' } }
      }
      return cloudState(app)
    })
    f.values.set('expensepath-records-v1', 'old private cache')
    await f.auth({ uid: 'A' })
    assert.equal(f.renders.at(-1).status, 'error')
    assert.equal(f.errors.length, 1)
    assert.equal(f.values.get('expensepath-records-v1'), 'old private cache')
  }
})
test('optional Savings/history failures show unavailable sections while preserving valid core financial data', async () => {
  const f = syncFixture(
    async (uid, app) => {
      if (app === 'saveit') throw Error('Optional unavailable')
      return cloudState(app)
    },
    async () => {
      throw Error('History unavailable')
    }
  )
  await f.auth({ uid: 'A' })
  assert.equal(f.renders.at(-1).status, 'ready')
  assert.equal(f.renders.at(-1).savingsStatus, 'unavailable')
  assert.equal(f.renders.at(-1).historyStatus, 'unavailable')
  assert.equal(f.errors.length, 0)
})
test('late results after an auth change cannot hydrate or render a previous user, including snapshot refreshes', async () => {
  let release
  const gate = new Promise((r) => (release = r)),
    f = syncFixture(async (uid, app) => {
      if (uid === 'A') await gate
      return cloudState(app)
    })
  const pending = f.auth({ uid: 'A' })
  await f.auth(null)
  release()
  await pending
  assert.equal(f.values.size, 0)
  assert.equal(f.renders.at(-1).status, 'signedout')
  let releaseSnapshot
  const sf = syncFixture(
    async (uid, app) => cloudState(app),
    () =>
      releaseSnapshot
        ? new Promise((r) => (releaseSnapshot = r))
        : Promise.resolve([])
  )
  await sf.auth({ uid: 'B' })
  releaseSnapshot = () => {}
  const updating = sf.events['worthit:networth-snapshot-refreshed']()
  await sf.auth(null)
  releaseSnapshot([{ date: '2026-12-01', netWorth: 5 }])
  await updating
  assert.equal(sf.renders.at(-1).status, 'signedout')
})
test('backup/restore modal and confirmations are preserved byte-for-byte, Dashboard ordinary actions have no financial writes', () => {
  const html = fs.readFileSync('public/index.html', 'utf8'),
    prior = require('node:child_process').execFileSync(
      'git',
      ['show', 'HEAD:public/index.html'],
      { encoding: 'utf8' }
    ),
    modal = (s) =>
      s.slice(
        s.indexOf('  <div\n    id="worthitBackupModal"'),
        s.indexOf('\n  </main>')
      )
  assert.equal(modal(html), modal(prior))
  assert.doesNotMatch(html, /openWorthItBackupModal|Data Management/)
  assert.match(fs.readFileSync('public/js/auth-shell.js', 'utf8'), /data-worthit-backup/)
  assert.match(html, /js\/worthit-backup.js/)
  assert.doesNotMatch(html, /class="tool-card"/)
  assert.doesNotMatch(
    fs.readFileSync('public/js/dashboard.js', 'utf8'),
    /localStorage|setItem|saveUser|refreshUserNetWorthSnapshot|captureNetWorthSnapshot/
  )
})

test('manual payoff totals do not pretend to know whether this month was paid, and optional corrupt data is not an empty section', async () => {
  const data = {
    ...sources,
    payoffs: [
      {
        id: 'manual',
        name: 'Monthly',
        total: 100,
        paid: 25,
        monthly: 10,
        dueDay: 1
      }
    ],
    financePlanner: {
      December: [{ label: 'Overdue plan', amount: 1, date: '2026-12-09' }]
    }
  }
  const payments = dashboard.model(data, now).payments
  assert.equal(payments[0].name, 'Overdue plan')
  assert.equal(
    payments.find((p) => p.name === 'Monthly').overdueEligible,
    undefined
  )
  const f = syncFixture(
    async (uid, app) => (app === 'saveit' ? { storage: [] } : cloudState(app)),
    async () => [{ date: '2026-12-01', netWorth: null }]
  )
  await f.auth({ uid: 'A' })
  assert.equal(f.renders.at(-1).status, 'ready')
  assert.equal(f.renders.at(-1).savingsStatus, 'unavailable')
  assert.equal(f.renders.at(-1).historyStatus, 'unavailable')
})

test('Dashboard dates stay on the local calendar across midnight and year boundaries', () => {
  assert.equal(
    dashboard.displayDate('2027-01-01', new Date(2027, 0, 1, 23, 59)),
    'Today'
  )
  assert.equal(
    dashboard.displayDate('2026-12-31', new Date(2027, 0, 1, 0, 1)),
    'Yesterday'
  )
  assert.equal(
    dashboard.displayDate('2026-02-31', now),
    'Undated / invalid date'
  )
})

test('switching signed-in users discards the old user response without replacing the new Dashboard', async () => {
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  const f = syncFixture(async (uid, app) => {
    if (uid === 'A') await gate
    const state = cloudState(app)
    if (uid === 'B' && app === 'spendit')
      state.storage['expensepath-accounts-v1'] = JSON.stringify([
        { id: 'B-only', initial: 999 }
      ])
    return state
  })
  const old = f.auth({ uid: 'A' })
  await f.auth({ uid: 'B' })
  release()
  await old
  assert.equal(f.renders.at(-1).data.accounts[0].id, 'B-only')
  assert.equal(
    JSON.parse(f.values.get('expensepath-accounts-v1'))[0].id,
    'B-only'
  )
})

test('a snapshot refreshed during initial hydration is read after the core Dashboard is ready', async () => {
  let release,
    snapshotReads = 0
  const gate = new Promise((resolve) => {
    release = resolve
  })
  const f = syncFixture(
    async (uid, app) => {
      if (app === 'spendit') await gate
      return cloudState(app)
    },
    async () =>
      ++snapshotReads === 1 ? [] : [{ date: '2026-12-01', netWorth: 10 }]
  )
  const loading = f.auth({ uid: 'A' })
  await f.events['worthit:networth-snapshot-refreshed']()
  release()
  await loading
  assert.equal(snapshotReads, 2)
  assert.equal(f.renders.at(-1).snapshots.length, 1)
})

test('account presentation preserves supported stored colors and contrasts safely in both themes', () => {
  assert.equal(dashboard.accountColors('#027CFF').text, '#FFFFFF')
  assert.equal(dashboard.accountColors('#9EE771').text, '#061313')
  assert.equal(dashboard.accountColors('#fff').color, '#fff')
  assert.equal(dashboard.accountColors('#fff').text, '#061313')
  assert.equal(dashboard.accountColors('#ffffff00', true).text, '#061313')
  assert.equal(dashboard.accountColors('#ffffff00', false).text, '#FFFFFF')
  assert.equal(
    dashboard.accountColors('red;background:url(evil)').color,
    '#24e384'
  )
})


test('snapshot comparison dates preserve the saved calendar day and include its year', () => {
  for (const [date, label] of [
    ['2026-12-01', 'Dec 1, 2026'],
    ['2026-01-01', 'Jan 1, 2026'],
    ['2026-12-31', 'Dec 31, 2026'],
    ['2024-02-29', 'Feb 29, 2024']
  ]) assert.equal(dashboard.snapshotComparisonDate(date), label)
  for (const date of [null, undefined, '', '2026-02-31', 'not a date'])
    assert.equal(dashboard.snapshotComparisonDate(date), null)
})

test('backup menu is shared, ordered after cloud status, and uses one authenticated Dashboard modal', () => {
  const auth = fs.readFileSync('public/js/auth-shell.js', 'utf8')
  assert.ok(auth.indexOf('data-worthit-cloud-status') < auth.indexOf('data-worthit-backup'))
  assert.ok(auth.indexOf('data-worthit-backup') < auth.indexOf('data-worthit-signout'))
  assert.ok(auth.indexOf('if (!user)') < auth.indexOf('data-worthit-backup'))
  assert.match(auth, /shell.dataset.root \|\| "\.\/"/)
  assert.match(auth, /#backup-restore/)
  for (const file of ['index.html', 'earnit/index.html', 'spendit/index.html', 'planner.html', 'wishlist.html', 'savings.html', 'networth.html']) {
    const html = fs.readFileSync('public/' + file, 'utf8')
    for (const asset of ['auth-shell.js', 'worthit-shell.css', 'worthit-icons.js']) {
      const updatedIcons = asset === 'worthit-icons.js' &&
        ['index.html', 'earnit/index.html', 'spendit/index.html', 'planner.html'].includes(file)
      const version = updatedIcons
        ? (file === 'spendit/index.html' ? '20261214-account-views-1' : '20261214-account-types-1')
        : '20261214-dashboard-polish-1'
      assert.ok(html.includes(asset + '?v=' + version), file + ': ' + asset)
    }
    assert.equal((html.match(/id="worthitBackupModal"/g) || []).length, file === 'index.html' ? 1 : 0)
  }
})
