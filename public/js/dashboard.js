/* Read-only Dashboard models and presentation. No financial persistence or snapshot capture. */
;(function (root, factory) {
  const api = factory(root)
  if (typeof module === 'object' && module.exports) module.exports = api
  root.WorthItDashboard = api
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  const calculator =
    typeof module === 'object' && module.exports
      ? require('./networth-calculator.js')
      : root.WorthItNetWorthCalculator
  const history =
    typeof module === 'object' && module.exports
      ? require('./spendit-history.js')
      : root.WorthItSpendItHistory
  const accountTypes = typeof module === 'object' && module.exports
    ? require('./account-types.js') : root.WorthItAccountTypes
  function monthKey(date) {
    return history.dateKey(date).slice(0, 7)
  }
  function availableMonths(records, now = new Date()) {
    const current = monthKey(now)
    return [
      ...new Set([
        current,
        ...records
          .filter(
            (r) => history.validDate(r.date) && r.date.slice(0, 7) <= current
          )
          .map((r) => r.date.slice(0, 7))
      ])
    ]
      .sort()
      .reverse()
  }
  function cashFlow(records, accounts, month) {
    const [year, index] = month.split('-').map(Number),
      date = new Date(year, index - 1, 1)
    const totals = history.query(records, accounts, { date: 'month' }, date)
    const days = Array.from(
      { length: new Date(year, index, 0).getDate() },
      (_, i) => ({ day: i + 1, income: 0, expenses: 0 })
    )
    records
      .filter((r) => history.validDate(r.date) && r.date.slice(0, 7) === month)
      .forEach((r) => {
        const day = days[Number(r.date.slice(8)) - 1]
        if (r.type === 'income') day.income += Number(r.amount)
        if (r.type === 'expense') day.expenses += Number(r.amount)
      })
    // Weekly bins keep the entire month readable on mobile; totals still use every record.
    const buckets = []
    for (let i = 0; i < days.length; i += 7) {
      const group = days.slice(i, i + 7)
      buckets.push({
        label: `${i + 1}-${i + group.length}`,
        income: group.reduce((sum, d) => sum + d.income, 0),
        expenses: group.reduce((sum, d) => sum + d.expenses, 0)
      })
    }
    return {
      income: totals.income,
      expenses: totals.expenses,
      net: totals.net,
      total: totals.total,
      buckets
    }
  }
  function upcomingPayments(financePlanner, payoffStats, rawPayoffs, today) {
    const payments = [],
      series = new Map(),
      month = today.slice(0, 7)
    for (const entries of Object.values(financePlanner))
      for (const item of entries) {
        if (
          item.wishlistId ||
          item.status === 'purchased' ||
          !history.validDate(item.date) ||
          !(Number(item.amount) > 0)
        )
          continue
        const recurring =
          item.recurring === true || Number(item.installmentTotal) > 0
        const key = item.installmentSeriesId
          ? `series:${item.installmentSeriesId}`
          : `legacy:${String(item.label || '')
              .trim()
              .toLowerCase()}`
        if (recurring) {
          const active = payoffStats.payoffs.some(
            (p) =>
              p.source === 'planner' &&
              Number(p.total) > Number(p.paid) &&
              (item.installmentSeriesId
                ? p.installmentSeriesId === item.installmentSeriesId
                : p.name.toLowerCase().trim() ===
                  String(item.label || '')
                    .trim()
                    .toLowerCase())
          )
          if (!active || item.date.slice(0, 7) < month) continue
          if (series.has(key) && series.get(key).date <= item.date) continue
          series.set(key, {
            name: item.label || 'Installment',
            amount: Number(item.amount),
            date: item.date,
            kind: 'Installment',
            overdueEligible: true
          })
        } else
          payments.push({
            name: item.label || 'Planned payment',
            amount: Number(item.amount),
            date: item.date,
            kind: 'Planned payment',
            overdueEligible: true
          })
      }
    payments.push(...series.values())
    for (const p of payoffStats.payoffs) {
      if (
        p.source === 'planner' ||
        Number(p.total) <= Number(p.paid) ||
        !(p.effectiveMonthlyDue > 0)
      )
        continue
      const raw = rawPayoffs.find((item) => item.id === p.id),
        day = Number(raw?.dueDay),
        date =
          Number.isInteger(day) && day >= 1 && day <= 31
            ? month + '-' + String(day).padStart(2, '0')
            : null
      payments.push({
        name: p.name || 'Payoff',
        amount: p.effectiveMonthlyDue,
        date: date && history.validDate(date) ? date : null,
        kind:
          day >= 1 && day <= 31
            ? 'Monthly payoff, due day ' + day
            : 'Monthly payoff, date unavailable'
      })
    }
    return payments
      .sort(
        (a, b) =>
          Number(!!(b.overdueEligible && b.date && b.date < today)) -
            Number(!!(a.overdueEligible && a.date && a.date < today)) ||
          (a.date || '9999').localeCompare(b.date || '9999')
      )
      .slice(0, 5)
  }
  function goalProgress(goal) {
    const target = Number(goal.target || 0),
      saved = Number(goal.saved || 0)
    return {
      ...goal,
      target,
      saved,
      percent: target > 0 ? Math.min((saved / target) * 100, 100) : 0
    }
  }
  function model(data, today = new Date()) {
    const asOfDate = history.dateKey(today),
      financial = calculator.calculateNetWorth({ ...data, asOfDate })
    return {
      financial,
      months: availableMonths(data.records, today),
      payments: upcomingPayments(
        data.financePlanner,
        financial.payoffStats,
        data.payoffs,
        asOfDate
      ),
      goals: (data.goals || [])
        .map(goalProgress)
        .filter((g) => g.saved < g.target)
        .slice(0, 4),
      recent: history.query(
        data.records,
        data.accounts,
        { date: 'all' },
        today,
        10,
        5
      ).visible
    }
  }
  function accountColors(value, light = false) {
    let color = String(value || '').trim()
    if (!/^#(?:[a-f0-9]{3}|[a-f0-9]{4}|[a-f0-9]{6}|[a-f0-9]{8})$/i.test(color))
      color = '#24e384'
    const raw = color.slice(1)
    const hex = raw.length <= 4 ? [...raw].map((c) => c + c).join('') : raw
    const alpha = hex.length === 8 ? parseInt(hex.slice(6), 16) / 255 : 1
    const background = light ? 255 : 24
    const channels = [0, 2, 4].map(
      (i) =>
        parseInt(hex.slice(i, i + 2), 16) * alpha + background * (1 - alpha)
    )
    const brightness =
      (channels[0] * 299 + channels[1] * 587 + channels[2] * 114) / 1000
    return { color, text: brightness >= 155 ? '#061313' : '#FFFFFF' }
  }
  function snapshotComparisonDate(value) {
    if (!history.validDate(value)) return null
    const [year, month, day] = value.split('-').map(Number)
    return new Date(year, month - 1, day).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric'
    })
  }
  function displayDate(value, today = new Date()) {
    if (!history.validDate(value)) return 'Undated / invalid date'
    const yesterday = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - 1
    )
    if (value === history.dateKey(today)) return 'Today'
    if (value === history.dateKey(yesterday)) return 'Yesterday'
    const [year, month, day] = value.split('-').map(Number)
    return new Date(year, month - 1, day).toLocaleDateString('en-PH', {
      month: 'short',
      day: 'numeric',
      ...(year !== today.getFullYear() ? { year: 'numeric' } : {})
    })
  }
  function initialize() {
    const doc = root.document
    if (!doc?.getElementById('dashboard')) return
    let state = { status: 'loading' },
      selectedMonth = null
    const $ = (id) => doc.getElementById(id),
      money = (value) => root.formatCurrency(value),
      signed = (value) => (value > 0 ? '+' : '') + money(value)
    function node(tag, cls, text) {
      const el = doc.createElement(tag)
      if (cls) el.className = cls
      if (text !== undefined) el.textContent = text
      return el
    }
    function icon(key) {
      const span = node('span')
      span.innerHTML = root.WorthItIcons.render(key, 16)
      return span
    }
    function empty(id, text) {
      $(id).replaceChildren(node('p', 'dashboard-muted', text))
    }
    function svgNode(tag, attributes = {}, text) {
      const el = doc.createElementNS('http://www.w3.org/2000/svg', tag)
      for (const [k, v] of Object.entries(attributes))
        el.setAttribute(k, String(v))
      if (text !== undefined) el.textContent = text
      return el
    }
    function renderTrend(current) {
      if (state.historyStatus !== 'ready') {
        empty(
          'dashboardTrend',
          state.historyStatus === 'unavailable'
            ? 'Net Worth history is unavailable.'
            : 'Loading history...'
        )
        $('dashboardGrowth').textContent = ''
        return
      }
      const presentation =
          root.WorthItNetWorthHistoryView.prepareHistoryPresentation(
            state.snapshots || []
          ),
        latest = presentation.latest
      if (latest) {
        $('dashboardGrowth').textContent =
          signed(current - latest.netWorth) +
          (snapshotComparisonDate(latest.date)
            ? ' since ' + snapshotComparisonDate(latest.date)
            : ' \u00b7 Snapshot date unavailable')
        $('dashboardGrowth').title =
          'Compared with the saved snapshot on ' + latest.date
        $('dashboardGrowth').className =
          current - latest.netWorth < 0
            ? 'dashboard-negative'
            : 'dashboard-positive'
      } else {
        $('dashboardGrowth').textContent = 'No snapshots yet'
        $('dashboardGrowth').className = 'dashboard-muted'
      }
      if (presentation.points.length < 2) {
        empty(
          'dashboardTrend',
          latest
            ? 'One snapshot saved. A trend needs at least two.'
            : 'Your recorded Net Worth history will appear here.'
        )
        return
      }
      const graph = root.WorthItNetWorthHistoryView.buildGraphModel(
          presentation.points
        ),
        svg = svgNode('svg', {
          viewBox: '0 0 900 300',
          role: 'img',
          'aria-label':
            'Stored Net Worth snapshots; latest snapshot ' + latest.date,
          preserveAspectRatio: 'none'
        })
      svg.append(
        svgNode('polyline', {
          points: graph.points.map((p) => p.x + ',' + p.y).join(' '),
          fill: 'none',
          stroke: 'var(--accent)',
          'stroke-width': 2,
          'vector-effect': 'non-scaling-stroke'
        })
      )
      for (const p of graph.points) {
        const dot = svgNode('circle', {
          cx: p.x,
          cy: p.y,
          r: 4,
          fill: 'var(--accent)'
        })
        dot.append(svgNode('title', {}, p.date + ': ' + money(p.netWorth)))
        svg.append(dot)
      }
      $('dashboardTrend').replaceChildren(svg)
    }
    function renderCash(data) {
      const flow = cashFlow(data.records, data.accounts, selectedMonth)
      $('dashboardIncome').textContent = money(flow.income)
      $('dashboardExpenses').textContent = money(flow.expenses)
      $('dashboardNetCashFlow').textContent = signed(flow.net)
      $('dashboardNetCashFlow').className =
        flow.net < 0 ? 'dashboard-negative' : 'dashboard-gold'
      $('dashboardCashEmpty').textContent = flow.total
        ? ''
        : 'No dated transactions recorded for this month.'
      const width = Math.max(240, $('dashboardCashChart').clientWidth || 600),
        height = $('dashboardCashChart').clientHeight || 220,
        left = 55,
        right = 10,
        top = 18,
        bottom = 30,
        plot = width - left - right,
        baseline = height - bottom,
        all = flow.buckets.flatMap((b) => [b.income, b.expenses]),
        min = Math.min(0, ...all),
        max = Math.max(1, ...all),
        span = max - min,
        y = (value) => top + ((max - value) / span) * (baseline - top),
        zero = y(0)
      const svg = svgNode('svg', {
        viewBox: `0 0 ${width} ${height}`,
        role: 'img',
        'aria-label': `Income ${money(flow.income)}, expenses ${money(flow.expenses)} for ${selectedMonth}`
      })
      for (let i = 0; i < 4; i++) {
        const value = min + (span * i) / 3,
          position = y(value)
        svg.append(
          svgNode('line', {
            x1: left,
            x2: width - right,
            y1: position,
            y2: position,
            class: 'dashboard-chart-grid'
          }),
          svgNode(
            'text',
            {
              x: left - 6,
              y: position + 4,
              'text-anchor': 'end',
              class: 'dashboard-chart-label'
            },
            root.WorthItNetWorthHistoryView
              ? root.WorthItNetWorthHistoryView.formatCompactCurrency(value)
              : money(value)
          )
        )
      }
      flow.buckets.forEach((bucket, index) => {
        const center = left + ((index + 0.5) * plot) / flow.buckets.length,
          bw = Math.min(26, (plot / flow.buckets.length) * 0.3)
        for (const [j, key] of ['income', 'expenses'].entries()) {
          const value = bucket[key],
            bar = svgNode('rect', {
              x: center + (j ? 2 : -bw - 2),
              y: Math.min(y(value), zero),
              width: bw,
              height: Math.abs(y(value) - zero),
              rx: 4,
              fill:
                key === 'income'
                  ? 'var(--dashboard-green)'
                  : 'var(--dashboard-red)',
              tabindex: 0,
              role: 'img',
              'aria-label': `${selectedMonth} days ${bucket.label}, ${key}: ${money(value)}`
            })
          bar.append(
            svgNode(
              'title',
              {},
              `${selectedMonth} days ${bucket.label}: ${key === 'income' ? 'Income' : 'Expenses'} ${money(value)}`
            )
          )
          svg.append(bar)
        }
        svg.append(
          svgNode(
            'text',
            {
              x: center,
              y: height - 9,
              'text-anchor': 'middle',
              class: 'dashboard-chart-label'
            },
            bucket.label
          )
        )
      })
      $('dashboardCashChart').replaceChildren(svg)
    }
    function render() {
      const today = new Date()
      $('dashboardMonth').textContent = today.toLocaleDateString('en-PH', {
        month: 'long',
        year: 'numeric'
      })
      const ready = state.status === 'ready'
      $('dashboardStatus').textContent = ready
        ? ''
        : state.status === 'signedout'
          ? 'Sign in to see your financial overview.'
          : state.status === 'error'
            ? 'Your financial overview is unavailable. Reload to try again.'
            : 'Loading your financial overview...'
      if (!ready) {
        for (const id of [
          'dashNetWorth',
          'dashAccountBalances',
          'dashLiabilities',
          'dashboardIncome',
          'dashboardExpenses',
          'dashboardNetCashFlow'
        ])
          $(id).textContent = '\u2014'
        for (const id of [
          'dashboardAccounts',
          'dashboardSavings',
          'dashboardRecent',
          'dashboardPayments',
          'dashboardTrend',
          'dashboardCashChart'
        ])
          empty(
            id,
            state.status === 'signedout'
              ? 'Sign in to view this section.'
              : state.status === 'error'
                ? 'Unavailable'
                : 'Loading...'
          )
        $('dashboardGrowth').textContent = ''
        $('dashboardCashMonth').replaceChildren()
        $('dashboardCashMonth').disabled = true
        $('dashboardCashEmpty').textContent = ''
        return
      }
      const data = state.data,
        result = model(data, today),
        financial = result.financial
      $('dashNetWorth').textContent = money(financial.netWorth)
      $('dashAccountBalances').textContent = money(
        financial.totalAccountBalances
      )
      $('dashLiabilities').textContent = money(financial.remainingLiabilities)
      const monthSelect = $('dashboardCashMonth')
      if (!result.months.includes(selectedMonth))
        selectedMonth = result.months[0]
      monthSelect.replaceChildren(
        ...result.months.map((key) => {
          const option = node(
            'option',
            '',
            new Date(
              Number(key.slice(0, 4)),
              Number(key.slice(5)) - 1,
              1
            ).toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })
          )
          option.value = key
          return option
        })
      )
      monthSelect.value = selectedMonth
      monthSelect.disabled = false
      renderTrend(financial.netWorth)
      renderCash(data)
      $('dashboardAccounts').replaceChildren(
        ...financial.accountBalances.map((account) => {
          const colors = accountColors(
              account.color,
              doc.documentElement.dataset.theme === 'light'
            ),
            card = node('a', 'dashboard-account')
          card.href = 'spendit/'
          card.setAttribute(
            'aria-label',
            (account.name || 'Account') +
              ', ' +
              money(account.balance) +
              '. View Wallet'
          )
          card.style.backgroundColor = colors.color
          card.style.color = colors.text
          card.append(
            node('span', '', account.name || 'Unnamed account'),
            node(
              'small',
              '',
              accountTypes.label(account.type)
            ),
            node('strong', '', money(account.balance))
          )
          return card
        })
      )
      if (!financial.accountBalances.length)
        empty('dashboardAccounts', 'No Wallet accounts yet.')
      $('dashboardPayments').replaceChildren(
        ...result.payments.map((payment) => {
          const row = node('div', 'dashboard-payment'),
            past =
              payment.overdueEligible &&
              payment.date &&
              payment.date < history.dateKey(today)
          row.append(
            node('strong', '', payment.name),
            node('span', '', money(payment.amount)),
            node(
              'small',
              past ? 'is-overdue' : '',
              (payment.date
                ? (past ? 'Overdue \u00b7 ' : '') +
                  displayDate(payment.date, today) +
                  ' \u00b7 '
                : '') + payment.kind
            )
          )
          return row
        })
      )
      if (!result.payments.length)
        empty(
          'dashboardPayments',
          'No upcoming payments with a recorded due date or monthly obligation.'
        )
      $('dashboardSavings').replaceChildren(
        ...result.goals.map((goal) => {
          const row = node('div', 'dashboard-goal'),
            heading = node('div', 'dashboard-goal-heading'),
            track = node('div', 'dashboard-goal-track'),
            fill = node('div', 'dashboard-goal-fill')
          heading.append(
            node('strong', '', goal.name || 'Savings goal'),
            node('span', '', goal.percent.toFixed(0) + '%')
          )
          fill.style.width = Math.max(0, goal.percent) + '%'
          track.append(fill)
          track.setAttribute('role', 'progressbar')
          track.setAttribute('aria-label', goal.name || 'Savings goal')
          track.setAttribute(
            'aria-valuenow',
            Math.max(0, Math.round(goal.percent))
          )
          track.setAttribute('aria-valuemin', '0')
          track.setAttribute('aria-valuemax', '100')
          row.append(
            heading,
            track,
            node('small', '', money(goal.saved) + ' / ' + money(goal.target))
          )
          return row
        })
      )
      if (state.savingsStatus !== 'ready')
        empty('dashboardSavings', 'Savings goals are unavailable.')
      else if (!result.goals.length)
        empty(
          'dashboardSavings',
          data.goals?.length
            ? 'All savings goals are complete.'
            : 'No savings goals yet.'
        )
      const names = new Map(
        data.accounts.map((a) => [a.id, a.name || 'Account unavailable'])
      )
      $('dashboardRecent').replaceChildren(
        ...result.recent.map((record) => {
          const row = node('div', 'history-row'),
            glyph = node('div', 'history-record-icon'),
            details = node('div', 'history-record-details'),
            amount = node('strong', 'history-amount history-' + record.type),
            transfer = record.type === 'transfer'
          if (transfer) {
            glyph.classList.add('history-transfer-icon')
            glyph.append(icon('arrows-left-right'))
          } else {
            glyph.style.backgroundColor = (
              root.WorthItSpendItCategories.find(
                (c) => c.name === record.category
              ) || root.WorthItSpendItCategories.at(-1)
            ).color
            glyph.innerHTML = root.renderWorthItCategoryIcon(record.category)
          }
          const accountName = transfer
            ? (names.get(record.fromId) || 'Account unavailable') +
              ' \u2192 ' +
              (names.get(record.toId) || 'Account unavailable')
            : names.get(record.accountId) || 'Account unavailable'
          details.append(
            node(
              'div',
              'history-record-name',
              record.description ||
                record.name ||
                (transfer ? accountName : record.category || 'Transaction')
            ),
            node(
              'div',
              'history-record-meta',
              (transfer
                ? 'Transfer \u00b7 '
                : accountName +
                  ' \u00b7 ' +
                  (record.subcategory || record.category || 'Transaction') +
                  ' \u00b7 ') +
                displayDate(record.date, today) +
                (record.time ? ' \u00b7 ' + record.time : '')
            )
          )
          amount.textContent = transfer
            ? money(record.amount)
            : signed(
                record.type === 'expense'
                  ? -Number(record.amount)
                  : Number(record.amount)
              )
          row.append(glyph, details, amount)
          return row
        })
      )
      if (!result.recent.length)
        empty('dashboardRecent', 'No Wallet transactions yet.')
    }
    $('dashboardCashMonth').addEventListener('change', (event) => {
      selectedMonth = event.target.value
      if (state.status === 'ready') renderCash(state.data)
    })
    new ResizeObserver(() => {
      if (state.status === 'ready' && selectedMonth) renderCash(state.data)
    }).observe($('dashboardCashChart'))
    root.addEventListener('worthit:themechange', () => {
      if (state.status === 'ready') render()
    })
    root.renderWorthItHome = (next) => {
      if (next) {
        if (next.status !== 'ready') selectedMonth = null
        state = next
      }
      render()
    }
    render()
  }
  const api = {
    monthKey,
    availableMonths,
    cashFlow,
    upcomingPayments,
    goalProgress,
    model,
    accountColors,
    snapshotComparisonDate,
    displayDate,
    initialize
  }
  if (root.document) initialize()
  return api
})
