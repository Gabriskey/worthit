const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")
const test = require("node:test")

const read = name => fs.readFileSync(path.join(__dirname, "../public/js", name), "utf8")

// Exercise the real submit/edit functions with synthetic DOM and storage only.
// Exclude unrelated startup/render and purchase handlers, which need a browser.
function section(source, start, end) {
  const from = source.indexOf(start)
  const to = source.indexOf(end, from + start.length)
  assert.ok(from >= 0 && to > from, `Missing source section: ${start}`)
  return source.slice(from, to)
}

function fixture(year = 2026) {
  const values = new Map()
  const nodes = new Map()
  const writes = []
  const cloudWrites = []
  const notices = []
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, {
      value: "", textContent: "", innerHTML: "", handlers: {},
      classList: { add() {}, remove() {} }, focus() {},
      addEventListener(type, handler) { this.handlers[type] = handler }
    })
    return nodes.get(id)
  }
  class TestDate extends Date {
    constructor(...args) { super(...(args.length ? args : [`${year}-01-01T12:00:00`])) }
  }
  const context = vm.createContext({
    console, Date: TestDate,
    document: { getElementById: node, addEventListener() {}, readyState: "loading" },
    window: {
      savePlanItKeyToCloud: (...args) => cloudWrites.push(args),
      WorthItModal: { notice: message => notices.push(message) }
    },
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem(key, value) { writes.push(key); values.set(key, value) }
    },
    showToast: message => notices.push(message),
    render() {}, renderPayoffTracker() {}, toggleGlobal() {}, closePayoffModal() {},
    editingPayoffId: "", monthChecks: node("monthChecks")
  })
  require("./helpers/icons.cjs")(context)
  return { context, values, nodes, node, writes, cloudWrites, notices }
}

function plannerFixture(year) {
  const f = fixture(year)
  vm.runInContext(read("shared.js"), f.context)
  // shared.js defines showToast; use a notice collector instead of its DOM timer.
  f.context.showToast = message => f.notices.push(message)
  const source = read("planner.js")
  for (const [start, end] of [
    ["function createPlannerEntryId(", "function normalizePlannerLink("],
    ["function parsePlannerNumber(", "function cyclePriority("],
    ["function addGlobal()", "function escapePlannerPurchaseHtml("],
    ["function getPlannerPayoffError(", "function deletePayoff("],
    ["function updatePlannerInstallmentTotal(", "function renderPayoffTracker("]
  ]) vm.runInContext(section(source, start, end), f.context)
  f.select = months => {
    const checks = months.map(value => ({ value, checked: true }))
    f.node("monthChecks").querySelectorAll = selector =>
      selector === "input:checked" ? checks.filter(c => c.checked) : checks
  }
  f.fill = fields => {
    for (const [id, value] of Object.entries(fields)) f.node(id).value = value
  }
  f.fill({ gLabel: "Synthetic bill", gAmount: "0.125", gDay: "15", gInstallmentTotal: "" })
  f.select(["January"])
  f.fillPayoff = fields => f.fill({
    payoffName: "Synthetic payoff", payoffTotal: "1", payoffPaid: "0.2",
    payoffMonthly: "0.1", payoffDueDay: "15", payoffCategory: "Installment", ...fields
  })
  f.fillPayoff()
  return f
}

const malformed = ["NaN", "Infinity", "-Infinity", "1e309", "1.2.3", "12abc", "1-2", "0x10"]
const oldPlanner = { January: [{ id: "old", label: "Old", amount: 0.123456, date: "2026-02-31" }] }
const oldPayoff = { id: "old", name: "Old", total: 1, paid: 0.123456, monthly: 0.00123, dueDay: 31 }

test("Planner create and inline amount edits reject malformed/nonfinite values without writes", () => {
  for (const value of [...malformed, "", "0", "-0.01"]) {
    const f = plannerFixture()
    const raw = JSON.stringify(oldPlanner)
    f.values.set("financePlanner", raw)
    f.node("gAmount").value = value
    f.context.addGlobal()
    f.context.addMonthly()
    f.context.updateField("January", 0, "amount", value)
    assert.equal(f.values.get("financePlanner"), raw, value)
    assert.equal(f.writes.length, 0, value)
    assert.equal(f.cloudWrites.length, 0, value)
    assert.equal(f.notices.length, 3, value)
  }
})

test("recurring submission rejects the entire selection before any data mutation", () => {
  for (const [year, months, day] of [
    [2026, ["January", "February"], "31"],
    [2026, ["January", "April"], "31"],
    [2026, ["January", "February"], "29"],
    [2028, ["January", "February"], "30"]
  ]) {
    const f = plannerFixture(year)
    const data = structuredClone(oldPlanner)
    const before = JSON.stringify(data)
    let reads = 0
    f.context.loadData = () => { reads++; return data }
    f.select(months)
    f.node("gDay").value = day
    f.context.addMonthly()
    assert.equal(JSON.stringify(data), before)
    assert.equal(reads, 0, "all months validated before even loading mutation data")
    assert.equal(f.writes.length, 0)
    assert.equal(f.cloudWrites.length, 0)
    assert.match(f.notices.at(-1), /not valid.*Nothing was added/)
    assert.equal(f.node("gDay").value, day, "keep invalid form available for correction")
  }
})

test("recurring days must be integers; optional installment totals must be finite and nonnegative", () => {
  for (const [id, values] of [
    ["gDay", [...malformed, "", "0", "32", "1.5", "15days"]],
    ["gInstallmentTotal", [...malformed, "-0.01"]]
  ]) {
    for (const value of values) {
      const f = plannerFixture()
      f.node(id).value = value
      f.context.addMonthly()
      assert.equal(f.writes.length, 0, `${id}: ${value}`)
      assert.equal(f.cloudWrites.length, 0)
      assert.equal(f.notices.length, 1)
    }
  }
})

test("valid recurring dates include leap day and preserve existing dates and decimal precision", () => {
  for (const [year, day] of [[2026, "28"], [2028, "29"]]) {
    const f = plannerFixture(year)
    f.values.set("financePlanner", JSON.stringify(oldPlanner))
    f.select(["January", "February"])
    f.fill({ gDay: day, gInstallmentTotal: "1.234567" })
    f.context.addMonthly()
    const data = JSON.parse(f.values.get("financePlanner"))
    assert.deepEqual(data.January[0], oldPlanner.January[0])
    assert.equal(data.January.length, 2)
    assert.equal(data.February.length, 1)
    assert.equal(data.February[0].date, `${year}-02-${day}`)
    assert.equal(data.February[0].amount, 0.125)
    assert.equal(data.February[0].installmentTotal, 1.234567)
    assert.equal(f.writes.length, 1)
    assert.equal(f.cloudWrites.length, 1)
  }
})

test("Planner valid one-time create and amount edits preserve sub-cent values and old siblings", () => {
  const f = plannerFixture()
  f.values.set("financePlanner", JSON.stringify(oldPlanner))
  f.node("gAmount").value = "0.00123456"
  f.context.addGlobal()
  f.context.updateField("January", 1, "amount", "0.00234567")
  const data = JSON.parse(f.values.get("financePlanner"))
  assert.equal(data.January.length, 2)
  assert.equal(data.January[1].amount, 0.00234567)
  assert.deepEqual(data.January[0], oldPlanner.January[0])
  assert.equal(f.writes.length, 2)
})

test("manual payoff creation and modal edits reject invalid values before any mutation", () => {
  const cases = [
    ...["Total", "Paid", "Monthly", "DueDay"].flatMap(field => malformed.map(value => [field, value])),
    ["Total", "0"], ["Total", "-1"], ["Paid", "-0.1"], ["Paid", "1.01"],
    ["Monthly", "-0.1"], ["DueDay", ""], ["DueDay", "0"], ["DueDay", "32"], ["DueDay", "1.5"]
  ]
  for (const edit of [false, true]) {
    for (const [field, value] of cases) {
      const f = plannerFixture()
      const payoffs = [structuredClone(oldPayoff)]
      const before = JSON.stringify(payoffs)
      f.context.loadPayoffs = () => payoffs
      if (edit) f.context.editingPayoffId = "old"
      f.node(`payoff${field}`).value = value
      f.context.addPayoff()
      assert.equal(JSON.stringify(payoffs), before, `${edit}/${field}/${value}`)
      assert.equal(f.writes.length, 0)
      assert.equal(f.cloudWrites.length, 0)
      assert.equal(f.notices.length, 1)
    }
  }
})

test("payoff inline edits and installment totals reject malformed or out-of-range numbers", () => {
  for (const [key, extras] of [
    ["total", ["0", "-1", "0.01"]], ["paid", ["-1", "1.01"]],
    ["monthly", ["-1"]], ["dueDay", ["0", "32", "1.5"]]
  ]) {
    for (const value of [...malformed, "", ...extras]) {
      const f = plannerFixture()
      const payoffs = [structuredClone(oldPayoff)]
      f.context.loadPayoffs = () => payoffs
      f.context.updatePayoffField("old", key, value)
      assert.deepEqual(payoffs, [oldPayoff], `${key}/${value}`)
      assert.equal(f.writes.length, 0)
      assert.equal(f.cloudWrites.length, 0)
    }
  }
  for (const value of [...malformed, "-1", ""]) {
    const f = plannerFixture()
    f.values.set("financePlanner", JSON.stringify(oldPlanner))
    f.context.updatePlannerInstallmentTotal("Old", value)
    assert.equal(f.writes.length, 0)
    assert.equal(f.cloudWrites.length, 0)
  }
})

test("valid payoff create/edit retains precision, boundaries and unrelated historical records", () => {
  const f = plannerFixture()
  f.values.set("worthitPayoffs", JSON.stringify([oldPayoff]))
  f.fillPayoff({ payoffTotal: "0.123456", payoffPaid: "0", payoffMonthly: "0", payoffDueDay: "1" })
  f.context.addPayoff()
  let payoffs = JSON.parse(f.values.get("worthitPayoffs"))
  assert.equal(payoffs.length, 2)
  assert.deepEqual(payoffs[0], oldPayoff)
  assert.equal(payoffs[1].total, 0.123456)
  const id = payoffs[1].id
  f.context.editingPayoffId = id
  f.fillPayoff({ payoffTotal: "0.123456", payoffPaid: "0.123456", payoffMonthly: "0.001234", payoffDueDay: "31" })
  f.context.addPayoff()
  payoffs = JSON.parse(f.values.get("worthitPayoffs"))
  assert.equal(payoffs.length, 2)
  assert.equal(payoffs[1].id, id)
  assert.equal(payoffs[1].paid, 0.123456)
  assert.equal(payoffs[1].monthly, 0.001234)
  assert.equal(payoffs[1].dueDay, 31)
  f.context.updatePayoffField(id, "paid", "0")
  f.context.updatePayoffField(id, "monthly", "0")
  payoffs = JSON.parse(f.values.get("worthitPayoffs"))
  assert.equal(payoffs[1].paid, 0)
  assert.equal(payoffs[1].monthly, 0)
  assert.deepEqual(payoffs[0], oldPayoff)
})

function spendingFixture() {
  const f = fixture()
  const source = read("spendit-app.js")
  const oldRecords = [{ id: "old", type: "income", amount: 0.123456, accountId: "a", description: "Keep" }]
  let nextId = 0
  Object.assign(f.context, {
    loadAccounts: () => [{ id: "a", initial: 1 }, { id: "b", initial: 0 }],
    loadRecords: () => structuredClone(oldRecords), loadUi: () => ({}),
    editingRecordId: null, editingAccountId: null, selectedBankPresetName: "", balanceAdjustMode: "record",
    closeRecordModal() {}, closeAccountModal() {}, closeBalanceAdjustModal() {},
    findBankPreset: () => null, uid: () => `synthetic-${++nextId}`, nowDate: () => "2026-01-01", nowTime: () => "12:00"
  })
  f.context.window.WorthItSpendItCategories = []
  for (const id of [
    "recordAmount", "amountPreview", "calculatorStatus", "recordAccount", "recordCategory",
    "recordDescription", "recordNotes", "recordDate", "recordTime", "recordFromAccount", "recordToAccount",
    "accountName", "accountType", "accountInitial", "accountColor", "adjustBalanceInput"
  ]) f.context[id] = f.node(id)
  vm.runInContext(source.slice(0, source.indexOf("let currentPageId")), f.context)
  f.eval = code => vm.runInContext(code, f.context)
  f.context.saveRecords = () => {
    f.writes.push("records")
    f.values.set("records", f.eval("JSON.stringify(records)"))
  }
  f.context.saveAccounts = () => {
    f.writes.push("accounts")
    f.values.set("accounts", f.eval("JSON.stringify(accounts)"))
  }
  for (const [start, end] of [
    ["function getLinkedTransferFee(", "function loadUi("],
    ["function accountBalance(", "document.querySelectorAll('[data-range]')"],
    ["function insertAdjustedBalance(", "function editAccount("],
    ["document.getElementById('accountForm').addEventListener('submit'", "accountType.addEventListener("],
    ["function parseSpendItNumber(", "function editRecord("]
  ]) f.eval(section(source, start, end))
  f.node("recordAccount").value = "a"
  f.node("recordCategory").value = "Income|"
  f.submit = () => f.node("recordForm").handlers.submit({ preventDefault() {} })
  f.records = () => JSON.parse(f.eval("JSON.stringify(records)"))
  f.accounts = () => JSON.parse(f.eval("JSON.stringify(accounts)"))
  f.keys = text => { for (const key of text) f.context.pressNum(key) }
  f.oldRecords = oldRecords
  return f
}

test("division by zero blocks equals, chained operators and pending-operation submit until AC", () => {
  for (const suffix of ["", "+1", "*2"]) {
    for (const equals of [false, true]) {
      const f = spendingFixture()
      f.keys(`5/0${suffix}`)
      if (equals) f.context.calculateAmount()
      f.submit()
      assert.deepEqual(f.records(), f.oldRecords)
      assert.equal(f.writes.length, 0)
      assert.equal(f.node("recordAmount").value, "")
      assert.match(f.node("calculatorStatus").textContent, /divide by zero.*AC/)
      assert.match(f.notices.at(-1), /divide by zero/)
      f.context.pressNum("9")
      assert.equal(f.node("recordAmount").value, "", "digits cannot hide a previous error")
      f.context.clearNum()
      assert.equal(f.node("calculatorStatus").textContent, "")
      f.keys("0.125")
      f.submit()
      assert.equal(f.records().length, 2)
      assert.equal(f.records()[0].amount, 0.125)
      assert.equal(f.context.accountBalance("a"), 1 + 0.123456 + 0.125)
    }
  }
})

test("nonfinite operands, malformed numbers, arithmetic overflow and digit overflow block saves", () => {
  for (const value of malformed) {
    const f = spendingFixture()
    f.context.editingRecordId = "old"
    f.context.setAmountCalculatorValue(value)
    f.submit()
    assert.equal(f.writes.length, 0, value)
    assert.deepEqual(f.records(), f.oldRecords)
    assert.match(f.notices.at(-1), /finite/)
  }
  for (const [left, operator, right] of [
    ["1e308", "+", "1" + "0".repeat(308)], ["1e308", "*", "2"], ["1e308", "/", "0.1"]
  ]) {
    for (const chained of [false, true]) {
      const f = spendingFixture()
      f.context.setAmountCalculatorValue(left)
      f.context.pressNum(operator)
      f.keys(right)
      if (chained) f.context.pressNum("+")
      f.submit()
      assert.equal(f.writes.length, 0)
      assert.deepEqual(f.records(), f.oldRecords)
      assert.match(f.notices.at(-1), /too large/)
    }
  }
  const f = spendingFixture()
  f.keys("9".repeat(310))
  f.submit()
  assert.equal(f.writes.length, 0)
  assert.match(f.notices.at(-1), /finite/)
})

test("Wallet keeps its valid sequential arithmetic and operator replacement behavior", () => {
  for (const [keys, amount] of [["2+3*4", 20], ["1.2+0.1", 1.3], ["2+*3", 6], ["5-2", 3], ["5/2", 2.5]]) {
    const f = spendingFixture()
    f.keys(keys)
    assert.equal(f.context.calculateAmount(), true)
    f.submit()
    assert.equal(f.records()[0].amount, amount, keys)
    assert.deepEqual(f.records()[1], f.oldRecords[0])
    assert.equal(f.writes.length, 1)
  }
})

test("positive decimal create/edit saves finite amounts without rounding historical or entered precision", () => {
  const f = spendingFixture()
  f.keys("0.00123456")
  f.submit()
  assert.equal(f.records()[0].amount, 0.00123456)
  assert.ok(Number.isFinite(f.records()[0].amount))
  assert.deepEqual(f.records()[1], f.oldRecords[0])
  f.context.editingRecordId = f.records()[0].id
  f.context.setAmountCalculatorValue(0.00234567)
  f.submit()
  assert.equal(f.records().length, 2)
  assert.equal(f.records()[0].amount, 0.00234567)
  assert.deepEqual(f.records()[1], f.oldRecords[0])
})

test("account create/edit and balance adjustments reject invalid numbers and overflow before mutation", () => {
  for (const value of malformed) {
    for (const editing of [null, "a"]) {
      const f = spendingFixture()
      const before = f.accounts()
      f.context.editingAccountId = editing
      f.node("accountName").value = "Synthetic account"
      f.node("accountInitial").value = value
      f.node("accountForm").handlers.submit({ preventDefault() {} })
      assert.deepEqual(f.accounts(), before)
      for (const mode of ["initial", "record"]) {
        f.context.balanceAdjustMode = mode
        f.node("adjustBalanceInput").value = value
        f.context.insertAdjustedBalance()
        assert.deepEqual(f.accounts(), before)
        assert.deepEqual(f.records(), f.oldRecords)
      }
      assert.equal(f.writes.length, 0)
    }
  }
  const f = spendingFixture()
  f.eval("accounts[0].initial = -1e308; records = []")
  f.node("adjustBalanceInput").value = "1e308"
  f.context.insertAdjustedBalance()
  assert.equal(f.writes.length, 0)
  assert.equal(f.records().length, 0)
  assert.equal(f.accounts()[0].initial, -1e308)
})

test("existing transfer fee finite/nonnegative validation still prevents partial transfer writes", () => {
  const f = spendingFixture()
  f.eval("recordType = 'transfer'")
  f.node("recordFromAccount").value = "a"
  f.node("recordToAccount").value = "b"
  for (const fee of [...malformed.filter(value => value !== "0x10"), "-0.01"]) {
    f.context.setAmountCalculatorValue(0.25)
    f.node("recordTransferFee").value = fee
    f.submit()
    assert.equal(f.writes.length, 0, fee)
    assert.deepEqual(f.records(), f.oldRecords)
  }
  f.node("recordTransferFee").value = "0.001"
  f.submit()
  const records = f.records()
  assert.equal(records.length, 3)
  assert.equal(records[0].amount, 0.25)
  assert.equal(records[1].amount, 0.001)
  assert.deepEqual(records[2], f.oldRecords[0])
  assert.equal(f.context.accountBalance("a"), 1 + 0.123456 - 0.25 - 0.001)
  assert.equal(f.context.accountBalance("b"), 0.25)
})
