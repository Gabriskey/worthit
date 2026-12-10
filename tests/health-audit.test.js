const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")
const test = require("node:test")

const read = name => fs.readFileSync(path.join(__dirname, "../public/js", name), "utf8")

function fixture() {
  const values = new Map()
  const nodes = new Map()
  const writes = []
  const notices = []
  const context = vm.createContext({
    console, URL,
    document: {
      baseURI: "https://worthit.example/",
      readyState: "loading",
      addEventListener() {},
      getElementById: id => nodes.get(id) || null
    },
    window: {},
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem(key, value) { writes.push(key); values.set(key, value) }
    },
    watchAuthState() {}
  })
  require("./helpers/icons.cjs")(context)
  vm.runInContext(read("shared.js"), context)
  context.showToast = message => notices.push(message)
  return { context, values, nodes, writes, notices }
}

test("user text and HTTP links cannot inject markup in shared render helpers", () => {
  const { context } = fixture()
  assert.equal(context.escapeWorthItHtml('<img src=x onerror="alert(1)">'),
    "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;")
  assert.equal(context.escapeWorthItHtml("A & B's <Goal>"), "A &amp; B&#39;s &lt;Goal&gt;")
  assert.equal(context.safeWorthItLink("javascript:alert(1)"), "#")
  assert.equal(context.safeWorthItLink("data:text/html,<script>alert(1)</script>"), "#")
  assert.equal(context.safeWorthItLink('https://example.com/?x=" onclick="alert(1)'),
    "https://example.com/?x=&quot; onclick=&quot;alert(1)")
  assert.equal(context.safeWorthItLink("https://example.com/?a=1&b=2"),
    "https://example.com/?a=1&amp;b=2")
})

test("Net Worth renders synthetic account, goal, payoff and wish names literally", () => {
  const { context, nodes, values, writes } = fixture()
  const name = '<img src=x onerror="alert(1)">'
  values.set("expensepath-accounts-v1", JSON.stringify([{ id: "a", name, initial: 100 }]))
  values.set("savingsGoals", JSON.stringify([{ id: "g", name, saved: 10, target: 20, accountId: "a" }]))
  values.set("wishlistItems", JSON.stringify([{ id: "w", name, price: 20 }]))
  values.set("worthitPayoffs", JSON.stringify([{ id: "p", name, total: 10, paid: 0, monthly: 2 }]))
  for (const id of ["nwSpendItAccountsList", "nwSavingsList", "nwDebtList", "nwWishlistList", "nwBurnList"]) {
    nodes.set(id, { innerHTML: "" })
  }
  context.WorthItNetWorthCalculator = require("../public/js/networth-calculator.js")
  vm.runInContext(read("networth.js"), context)
  for (const node of nodes.values()) assert.ok(!node.innerHTML.includes("<img"))
  assert.ok(nodes.get("nwSpendItAccountsList").innerHTML.includes("&lt;img"))
  assert.equal(writes.length, 0)
})

test("Savings invalid inline edits preserve the old goal without saves", () => {
  const { context, values, writes, notices } = fixture()
  values.set("savingsGoals", JSON.stringify([{ id: "g", name: "Goal", target: 100, saved: 20, accountId: "a" }]))
  values.set("expensepath-accounts-v1", JSON.stringify([{ id: "a", initial: 2000 }]))
  vm.runInContext(read("savings.js"), context)
  let renders = 0
  context.renderSavingsPage = () => { renders++ }
  for (const value of ["1.2.3", "abc", "1-2", "Infinity", "-50"]) {
    context.updateSavingsField("g", "saved", value)
    assert.equal(JSON.parse(values.get("savingsGoals"))[0].saved, 20)
  }
  for (const value of ["0", "-50", "1.2.3", "Infinity"]) {
    context.updateSavingsField("g", "target", value)
    assert.equal(JSON.parse(values.get("savingsGoals"))[0].target, 100)
  }
  assert.equal(writes.length, 0)
  assert.equal(renders, 9)
  assert.equal(notices.length, 9)
  for (const [value, expected] of [["0", 0], ["₱1,234.56", 1234.56], [".5", .5]]) {
    context.updateSavingsField("g", "saved", value)
    assert.equal(JSON.parse(values.get("savingsGoals"))[0].saved, expected)
  }
})

test("Savings creation rejects nonfinite amounts before any save", () => {
  const { context, nodes, writes } = fixture()
  vm.runInContext(read("savings.js"), context)
  for (const [id, value] of Object.entries({ savingsName: "Goal", savingsTarget: "100", savingsSaved: "0", savingsAccount: "a" })) {
    nodes.set(id, { value, focus() {} })
  }
  nodes.get("savingsTarget").value = "Infinity"
  context.addSavingsGoal()
  nodes.get("savingsTarget").value = "100"
  nodes.get("savingsSaved").value = "not-a-number"
  context.addSavingsGoal()
  assert.equal(writes.length, 0)
})

test("backup preview accepts actual dated/undated Planner shapes and rejects malformed ones", () => {
  const { context, writes } = fixture()
  const source = read("worthit-backup.js").replace(/^import[\s\S]*?from "[^"\n]+"\r?\n/gm, "")
  vm.runInContext(source, context)
  const planner = { December: [
    { label: "Undated", amount: 1, date: null, link: "", priority: "LOW" },
    { id: "p", label: "Dated", amount: 2, date: "2026-12-15", link: "", priority: "HIGH" }
  ] }
  const backup = {
    format: "worthit-backup", version: 1, exportedAt: "2026-12-08T00:00:00Z", included: ["planit"],
    data: { planit: { financePlanner: JSON.stringify(planner), worthitPayoffs: null, worthitPurchasedItems: null } }
  }
  assert.equal(context.validateBackup(backup).data.planit.financePlanner.December.length, 2)
  assert.equal(context.validateBackup(backup).rawData.planit.financePlanner, JSON.stringify(planner))
  for (const date of [12, {}, []]) assert.throws(() => context.validateFinancePlanner({ December: [{ date }] }), /date must be a string/)
  assert.throws(() => context.validateFinancePlanner({ December: [null] }), /must be an object/)
  assert.throws(() => context.validateFinancePlanner({ December: [{ id: "p" }, { id: "p" }] }), /duplicate ID/)
  assert.doesNotThrow(() => context.validateFinancePlanner({ December: [] }))
  assert.equal(writes.length, 0)
})

test("clearing Income source notes persists an empty note", async () => {
  const { context } = fixture()
  const source = read("earnit-app.js")
  const start = source.indexOf("async function saveCompanyEdits()")
  const end = source.indexOf("function resetEntryForm()", start)
  const input = value => ({ value })
  Object.assign(context, {
    companyOriginalNameInput: input("Source"), companyEditNameInput: input("Source"),
    companyEditColorInput: input("#123456"), companyEditIncomeTypeInput: input(""),
    companyEditNotesInput: input(""), jobInput: input(""), jobSelect: input(""),
    entries: [], companySettings: { Source: { color: "#123456", notes: "Old note" } },
    hiddenCompanies: new Set(), isIncomeType: () => false, sanitizeEntry: entry => entry,
    getCompanySettings: () => ({ color: "#123456", notes: "Old note" }),
    saveEntries() {}, saveCompanySettings() {}, saveUiState() {}, closeCompanyModal() {}, renderAll() {}
  })
  vm.runInContext(source.slice(start, end), context)
  await context.saveCompanyEdits()
  assert.equal(context.companySettings.Source.notes, "")
})

test("Planner Save Link reads the real modal and updates only an explicit Wishlist link", () => {
  const { context, values, nodes } = fixture()
  const source = read("planner.js")
  const start = source.indexOf("function savePlannerLink()")
  const end = source.indexOf("function removePlannerLink()", start)
  nodes.set("plannerLinkEditInput", { value: "https://example.com/new" })
  values.set("financePlanner", JSON.stringify({ December: [{ id: "p", label: "Item", wishlistId: "w", link: "old" }] }))
  values.set("wishlistItems", JSON.stringify([{ id: "w", name: "Item", link: "old" }, { id: "other", name: "Item", link: "keep" }]))
  Object.assign(context, {
    plannerLinkTarget: { month: "December", index: 0 },
    normalizePlannerLink: value => value,
    closePlannerLinkModal() {}, render() {}
  })
  vm.runInContext(source.slice(start, end), context)
  context.savePlannerLink()
  assert.equal(JSON.parse(values.get("financePlanner")).December[0].link, "https://example.com/new")
  const wishes = JSON.parse(values.get("wishlistItems"))
  assert.equal(wishes[0].link, "https://example.com/new")
  assert.equal(wishes[1].link, "keep")
})

test("auth shell renders profile text as text nodes", () => {
  const { context } = fixture()
  const created = []
  const element = () => {
    const children = new Map()
    return {
      dataset: {}, classList: { remove() {} }, append() {}, before() {}, setAttribute() {},
      querySelector(selector) {
        if (!children.has(selector)) children.set(selector, element())
        return children.get(selector)
      }
    }
  }
  const shell = element()
  context.document.getElementById = () => shell
  context.document.createElement = () => { const node = element(); created.push(node); return node }
  context.window.addEventListener = () => {}
  let onAuth
  context.watchAuthState = callback => { onAuth = callback }
  vm.runInContext(read("auth-shell.js").replace(/^import[\s\S]*?;\r?\n/gm, ""), context)
  context.initializeAuthShell()
  const displayName = "<img/src=x/onerror=alert(1)>"
  onAuth({ displayName, email: "user@example.test" })
  const button = created.find(node => node.className === "worthit-shell__account")
  const menu = created.find(node => node.className === "worthit-shell__account-menu")
  assert.ok(!button.innerHTML.includes(displayName))
  assert.ok(!menu.innerHTML.includes(displayName))
  assert.equal(button.querySelector("span").textContent, displayName)
  assert.equal(menu.querySelector(".worthit-shell__account-info strong").textContent, displayName)
  assert.equal(menu.querySelector(".worthit-shell__account-info span").textContent, "user@example.test")
})
