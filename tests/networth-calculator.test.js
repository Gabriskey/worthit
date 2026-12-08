const assert = require("node:assert/strict")
const {
  calculateNetWorth
} = require("../public/js/networth-calculator.js")

function calculate(input) {
  const before = JSON.stringify(input)
  const result = calculateNetWorth(input)
  assert.equal(JSON.stringify(input), before, "calculator must not mutate inputs")
  return result
}

let result = calculate({
  accounts: [{ id: "cash", initial: 100 }],
  records: [],
  financePlanner: {},
  payoffs: [],
  asOfDate: "2026-09-15"
})
assert.equal(result.totalAccountBalances, 100)
assert.equal(result.remainingLiabilities, 0)
assert.equal(result.netWorth, 100)

result = calculate({
  accounts: [{ id: "cash", initial: 100 }],
  records: [
    { type: "income", accountId: "cash", amount: 50 },
    { type: "expense", accountId: "cash", amount: 20 }
  ],
  financePlanner: {},
  payoffs: [],
  asOfDate: "2026-09-15"
})
assert.equal(result.totalAccountBalances, 130)

result = calculate({
  accounts: [
    { id: "a", initial: 100 },
    { id: "b", initial: 50 }
  ],
  records: [{ type: "transfer", fromId: "a", toId: "b", amount: 30 }],
  financePlanner: {},
  payoffs: [],
  asOfDate: "2026-09-15"
})
assert.deepEqual(result.accountBalances.map(account => account.balance), [70, 80])
assert.equal(result.totalAccountBalances, 150)

result = calculate({
  accounts: [{ id: "cash", initial: 0 }],
  records: [{ type: "income", accountId: "cash", amount: 75, source: "earnit" }],
  financePlanner: {},
  payoffs: [],
  asOfDate: "2026-09-15"
})
assert.equal(result.netWorth, 75)

result = calculate({
  accounts: [{ id: "cash", initial: 100 }],
  records: [],
  financePlanner: {},
  payoffs: [{ id: "manual", total: 100, paid: 40, monthly: 20 }],
  asOfDate: "2026-09-15"
})
assert.equal(result.remainingLiabilities, 60)
assert.equal(result.netWorth, 40)

result = calculate({
  accounts: [],
  records: [],
  financePlanner: {},
  payoffs: [{ id: "paid", total: 100, paid: 100, monthly: 20 }],
  asOfDate: "2026-09-15"
})
assert.equal(result.remainingLiabilities, 0)
assert.equal(result.payoffStats.monthlyDue, 0)
assert.equal(result.payoffStats.activeCount, 0, "fully paid payoffs are not active obligations")

result = calculate({
  accounts: [],
  records: [],
  financePlanner: {
    September: [{ label: "Phone", recurring: true, amount: 10, installmentTotal: 100, date: "2026-09-15" }],
    October: [{ label: "Phone", recurring: true, amount: 10, installmentTotal: 100, date: "2026-10-15" }]
  },
  payoffs: [],
  asOfDate: "2026-09-15"
})
assert.equal(result.remainingLiabilities, 100)
assert.equal(result.payoffStats.monthlyDue, 10)

result = calculate({
  accounts: [{ id: "cash", initial: 200 }, { id: "bank", initial: 80 }],
  records: [{ type: "expense", accountId: "bank", amount: 30 }],
  financePlanner: {},
  payoffs: [{ id: "loan", total: 150, paid: 50 }],
  asOfDate: "2026-09-15"
})
assert.equal(result.totalAccountBalances, 250)
assert.equal(result.remainingLiabilities, 100)
assert.equal(result.netWorth, 150)

result = calculate({
  accounts: [],
  records: [],
  financePlanner: {
    September: [{ label: "Phone", amount: 10, date: "2026-09-15" }],
    October: [{ label: "Phone", amount: 10, date: "2026-10-15" }]
  },
  payoffs: [],
  asOfDate: "2026-11-15"
})
assert.equal(result.remainingLiabilities, 0)

console.log("Net Worth calculator verification passed.")

result = calculate({ accounts: [], records: [], payoffs: [], asOfDate: "2026-09-15",
  financePlanner: { September: [{ label: "Rent", amount: 10 }], October: [{ label: "Rent", amount: 10 }] }
})
assert.equal(result.remainingLiabilities, 0, "ordinary repeated expenses must not become debt")

result = calculate({ accounts: [], records: [], payoffs: [{ id: "manual", total: 10, paid: 0, monthly: 2 }], asOfDate: "2026-09-15",
  financePlanner: { September: [
    { label: "Phone", recurring: true, installmentSeriesId: "one", amount: 10 },
    { label: "Phone", recurring: true, installmentSeriesId: "two", amount: 20 }
  ] }
})
assert.equal(result.payoffStats.payoffs.length, 3, "separate same-name series must remain separate")
assert.equal(result.payoffStats.manualMonthlyDue, 2, "burn must not add scheduled installments twice")

result = calculate({ accounts: [], records: [], payoffs: [], asOfDate: "2026-12-08",
  financePlanner: { January: [
    { label: "Old", recurring: true, installmentSeriesId: "old", amount: 10, date: "2026-01-15" },
    { label: "Next year", recurring: true, installmentSeriesId: "future", amount: 20, date: "2027-01-15" }
  ] }
})
assert.equal(result.remainingLiabilities, 20, "future January dates must survive the December year boundary")

result = calculate({ accounts: [], records: [], asOfDate: "2026-12-08",
  payoffs: [{ id: "manual", name: "Phone", total: 5, paid: 0 }],
  financePlanner: { December: [{ label: "Phone", recurring: true, installmentSeriesId: "separate", amount: 20 }] }
})
assert.equal(result.remainingLiabilities, 25, "a named manual payoff must not hide a separate new series")

result = calculate({ accounts: [], records: [], payoffs: [], asOfDate: "2026-12-08",
  financePlanner: { December: [{ label: "Legacy installment", amount: 20, installmentTotal: 100 }] }
})
assert.equal(result.remainingLiabilities, 100, "an explicitly stored legacy installment total remains recognized")

const { calculatePlannerMonthlyTotal } = require("../public/js/networth-calculator.js")
assert.equal(calculatePlannerMonthlyTotal({ December: [
  { amount: 10, date: "2026-12-15" }, { amount: 50, date: "2027-12-15" }, { amount: 5, date: null }
] }, "2026-12-08"), 15, "this month's burn excludes dated payments belonging to another year")
