const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")
const read = name => fs.readFileSync(path.join(__dirname, "../public/js", name), "utf8")

function functionSource(file, name) {
  const source = read(file)
  const start = source.indexOf(`function ${name}(`)
  assert.ok(start >= 0)
  for (let end = source.indexOf("}", start); end !== -1; end = source.indexOf("}", end + 1)) {
    const candidate = source.slice(start, end + 1)
    try {
      new vm.Script(`(${candidate})`)
      return candidate
    } catch {}
  }
  throw new Error(`Could not isolate ${name}`)
}

function fixture() {
  const storage = new Map(), writes = [], messages = []
  const context = vm.createContext({
    console, document: { addEventListener() {}, getElementById() { return null } },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => { writes.push(key); storage.set(key, value) }
    },
    window: { WorthItModal: { notice: message => messages.push(message) } }
  })
  vm.runInContext(read("shared.js"), context)
  Object.assign(context, {
    loadWishlistItems: () => JSON.parse(storage.get("wishlistItems") || "[]"),
    saveWishlistItems: items => context.saveWishlistItemsRaw(items),
    renderWishlist() {}, closeDeleteModal() {}, showToast() {},
    addPurchasedItem() { assert.fail("Blocked action must not create purchase history") }
  })
  return { context, storage, writes, messages }
}

test("linked wishes cannot be purchased or deleted through a path that leaves Planner behind", () => {
  const { context, storage, writes, messages } = fixture()
  storage.set("wishlistItems", JSON.stringify([{ id: "w", name: "Item", status: "planned" }]))
  storage.set("financePlanner", JSON.stringify({ December: [{ id: "p", wishlistId: "w" }] }))
  vm.runInContext(functionSource("wishlist.js", "markWishlistPurchased"), context)
  vm.runInContext(functionSource("wishlist.js", "deleteItem"), context)
  context.markWishlistPurchased("w")
  context.wishlistDeleteCollectionId = null
  context.wishlistDeleteId = "w"
  context.deleteItem()
  assert.equal(messages.length, 2)
  assert.equal(writes.length, 0)
  assert.equal(JSON.parse(storage.get("financePlanner")).December.length, 1)
  assert.equal(JSON.parse(storage.get("wishlistItems"))[0].status, "planned")
})

test("reconciliation never reopens a previously purchased wish", () => {
  const { context, storage, writes } = fixture()
  storage.set("wishlistItems", JSON.stringify([{ id: "w", status: "purchased", plannedDate: "2026-12-15" }]))
  storage.set("financePlanner", JSON.stringify({ December: [{ id: "p", wishlistId: "w" }] }))
  for (const name of ["getSyncedWishlistItems", "syncWishlistPlannerState"]) {
    vm.runInContext(functionSource("wishlist.js", name), context)
  }
  assert.equal(context.getSyncedWishlistItems()[0].status, "purchased")
  assert.equal(context.syncWishlistPlannerState(context.loadWishlistItems())[0].status, "purchased")
  assert.equal(writes.length, 0)
})

test("clearing a stale Planner link preserves unknown and legacy Wishlist fields", () => {
  const { context, storage } = fixture()
  storage.set("wishlistItems", JSON.stringify([{ id: "w", status: "planned", plannedDate: "2026-12-15", priority: "very-high", extra: "keep" }]))
  vm.runInContext(functionSource("wishlist.js", "getSyncedWishlistItems"), context)
  context.getSyncedWishlistItems()
  const item = JSON.parse(storage.get("wishlistItems"))[0]
  assert.equal(item.status, "wishlist")
  assert.equal(item.plannedDate, "")
  assert.equal(item.priority, "very-high")
  assert.equal(item.extra, "keep")
})

test("cloud reload can initialize Wishlist without starting legacy migration", () => {
  const { context } = fixture()
  for (const name of ["renderWishlistPlannerMonthButtons", "populateWishlistCollectionsSelect", "populateWishlistCollectionFilter"]) context[name] = () => {}
  context.migrateLegacyWishlistData = () => assert.fail("Cloud reload must not migrate legacy items")
  vm.runInContext(functionSource("wishlist.js", "initWishlistPage"), context)
  context.initWishlistPage(false)
})

test("editing a Wishlist URL does not rename an unrelated same-name Planner link", () => {
  const { context, storage } = fixture()
  storage.set("wishlistItems", JSON.stringify([{ id: "w", name: "Same name", link: "old" }]))
  storage.set("financePlanner", JSON.stringify({ December: [
    { id: "linked", wishlistId: "w", label: "Same name", link: "old" },
    { id: "manual", label: "Same name", link: "keep" }
  ] }))
  context.wishlistLinkTargetId = "w"
  context.document.getElementById = () => ({ value: "https://example.test/new" })
  context.normalizeWishlistLink = value => value
  context.closeWishlistLinkModal = () => {}
  vm.runInContext(functionSource("wishlist.js", "saveWishlistLink"), context)
  context.saveWishlistLink()
  const entries = JSON.parse(storage.get("financePlanner")).December
  assert.equal(entries[0].link, "https://example.test/new")
  assert.equal(entries[1].link, "keep")
})

test("Income redraws and chart hover do not call financial saves", () => {
  const { context } = fixture()
  const noop = () => {}
  Object.assign(context, {
    saveEntries() { assert.fail("A redraw must not save entries") },
    saveCompanySettings() { assert.fail("A redraw must not save source settings") },
    getSavedCompanies: () => [], hiddenCompanies: new Set(),
    graphDisplayLabel: {}, graphMode: "monthly", formatGraphRangeLabel: () => "",
    getVisibleSortedEntries: () => [], buildGaps: () => [], getInsightsEntries: value => value,
    chartCanvasOnly: {}, chartShellOnly: {}, drawChart: () => ({ sorted: [], gaps: [] }),
    requestAnimationFrame: callback => callback(), loadUiState: () => ({})
  })
  for (const name of ["syncActivePage", "renderCompanyDropdown", "renderCompaniesList", "renderEntries", "syncZoomButtons",
    "syncInsightsIncomeTypeFilter", "syncGraphModeButtons", "syncValueToggleButton", "syncGraphStyleSwitch", "renderStats",
    "renderHeroSummary", "renderInsights", "renderLegendOnly", "renderGapSummaryOnly", "hideChartTooltip", "saveUiState"]) {
    context[name] = noop
  }
  vm.runInContext(functionSource("earnit-app.js", "renderAll"), context)
  context.renderAll(false)
})

test("empty Income data never invents a sample salary entry", () => {
  const { context } = fixture()
  context.STORAGE_KEY = "salary-growth-tracker-v1"
  context.seedDemoEntries = () => assert.fail("An empty account must not create sample income")
  vm.runInContext(functionSource("earnit-app.js", "loadEntries"), context)
  assert.equal(context.loadEntries().length, 0)
})

test("a legacy purchase window follows its original row after reorder and refuses changed/ambiguous rows", () => {
  const { context, storage } = fixture()
  const first = { label: "First", amount: 1 }, second = { label: "Second", amount: 2 }
  storage.set("financePlanner", JSON.stringify({ December: [first, second] }))
  context.document.getElementById = () => ({ style: {} })
  context.renderPlannerPurchaseModal = () => {}
  for (const name of ["markPlannerPurchased", "getPlannerPurchaseTarget"]) vm.runInContext(functionSource("planner.js", name), context)
  context.markPlannerPurchased("December", 0)
  storage.set("financePlanner", JSON.stringify({ December: [second, first] }))
  assert.equal(context.getPlannerPurchaseTarget().index, 1)
  storage.set("financePlanner", JSON.stringify({ December: [second, { ...first, amount: 5 }] }))
  assert.equal(context.getPlannerPurchaseTarget(), null)
  storage.set("financePlanner", JSON.stringify({ December: [first, first] }))
  assert.equal(context.getPlannerPurchaseTarget(), null)
})

test("Planner deletion identifies its original item instead of deleting a replacement at the old index", () => {
  const { context, storage } = fixture()
  const first = { id: "first", label: "First", amount: 1 }, second = { id: "second", label: "Second", amount: 2 }
  storage.set("financePlanner", JSON.stringify({ December: [first, second] }))
  context.document.getElementById = () => ({ style: {} })
  context.render = () => {}
  for (const name of ["removeExpense", "deletePlannerItem"]) vm.runInContext(functionSource("planner.js", name), context)
  context.removeExpense("December", 0)
  storage.set("financePlanner", JSON.stringify({ December: [second, first] }))
  context.deletePlannerItem()
  assert.equal(JSON.parse(storage.get("financePlanner")).December[0].id, "second")
  assert.equal(JSON.parse(storage.get("financePlanner")).December.length, 1)
})
