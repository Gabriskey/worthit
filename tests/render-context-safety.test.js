const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")
const test = require("node:test")

const read = file => fs.readFileSync(path.join(__dirname, "../public/js", file), "utf8")
const ids = [
  "ordinary-id", "quote'and\"double", "back\\slash\\", "line\nreturn\rtab\tend",
  "'); globalThis.renderInjected = true; //",
  '\"); globalThis.renderInjected = true; //',
  'x\" onpointerenter=\"globalThis.renderInjected=true',
  '<img src=x onerror="globalThis.renderInjected=true">&quot;&#39;',
  "x'] , [onclick='anything\\", "unicode\u2028separator\u2029end"
]
const metadata = '\"><img src=x onerror="globalThis.renderInjected=true">'

// Compile only the actual function being exercised. App startup, migrations,
// Firebase imports, and real browser/storage access never run in this fixture.
function load(context, file, ...names) {
  const source = read(file)
  for (const name of names) {
    const start = source.search(new RegExp(`^\\s*(?:async )?function ${name}\\(`, "m"))
    assert.notEqual(start, -1, `Missing ${file}:${name}`)
    const rest = source.slice(start).trimStart()
    const ends = [rest.indexOf("\n"), ...Array.from(rest.matchAll(/^\}/gm), match => match.index + 1)]
    let compiled
    for (const end of ends) {
      if (end < 0) continue
      try { compiled = new vm.Script(rest.slice(0, end)); break } catch (error) {
        if (!(error instanceof SyntaxError)) throw error
      }
    }
    assert.ok(compiled, `Could not extract ${file}:${name}`)
    compiled.runInContext(context)
  }
}

function fixture(globals = {}) {
  const elements = new Map()
  const forbidden = () => assert.fail("Unexpected storage, network, or persistence access")
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      innerHTML: "", textContent: "", value: "", style: { setProperty(key, value) { this[key] = value } }, dataset: {},
      classList: { toggle() {}, remove() {} },
      querySelector() { return null }, querySelectorAll() { return [] }
    })
    return elements.get(id)
  }
  const context = vm.createContext({
    document: { getElementById: element, querySelectorAll() { return [] } },
    window: {}, localStorage: { getItem: forbidden, setItem: forbidden, removeItem: forbidden },
    fetch: forbidden, renderInjected: false, formatCurrency: value => `PHP ${Number(value) || 0}`,
    ...globals
  })
  require("./helpers/icons.cjs")(context)
  context.window.WorthItAccountTypes = require("../public/js/account-types.js")
  load(context, "shared.js", "escapeWorthItHtml", "worthItHandlerArg", "cap")
  return { context, element }
}

// HTML character references are decoded once by the browser before compiling
// event code. Decode the generated attributes once here, including literal &quot; IDs.
function decode(value) {
  return value.replace(/&(amp|lt|gt|quot|#39);/g, (_, entity) => ({
    amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'"
  })[entity])
}

function assertSafeMarkup(html) {
  // Inspect attribute names in tags, not escaped payload text inside values.
  for (const [tag] of html.matchAll(/<[a-z](?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
    for (const attribute of tag.matchAll(/\s+([^\s=/>]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/g)) {
      assert.doesNotMatch(attribute[1], /^(onerror|onpointerenter)$/i, tag)
    }
  }
  assert.doesNotMatch(html, /<img\s+src=x/i)
}

function exerciseHandlers(context, html, names, expectedId, secondId) {
  const calls = []
  for (const name of names) context[name] = (...args) => calls.push({ name, args })
  for (const match of html.matchAll(/\b(onclick|onblur|onchange|onkeydown)="([^"]*)"/g)) {
    const code = decode(match[2])
    if (!names.some(name => code.includes(`${name}(`))) continue
    const element = { innerText: "edited", textContent: "edited", value: "chosen" }
    const event = { target: element, currentTarget: element, key: "Enter", preventDefault() {}, stopPropagation() {} }
    const before = calls.length
    vm.runInContext(`(function(event) { ${code}\n})`, context).call(element, event)
    assert.equal(calls.length, before + 1, `Expected exactly one call: ${code}`)
    assert.equal(calls.at(-1).args[0], expectedId, code)
    if (calls.at(-1).name === "restorePurchasedItem") assert.equal(calls.at(-1).args[1], secondId)
  }
  assert.equal(context.renderInjected, false)
  for (const name of names) assert.ok(calls.some(call => call.name === name), `No generated ${name} handler exercised`)
  assertSafeMarkup(html)
  return calls
}

test("shared handler arguments survive HTML decoding and JavaScript execution", () => {
  const { context } = fixture()
  for (const id of [...ids, 0, null, undefined]) {
    const encoded = context.worthItHandlerArg(id)
    assert.doesNotMatch(encoded, /[<>"']/)
    context.accept = actual => assert.equal(actual, String(id))
    vm.runInContext(`accept(${decode(encoded)})`, context)
  }
  assert.equal(context.renderInjected, false)
})

test("Savings emits safe blur/change/delete handlers and account option IDs", () => {
  for (const id of ids) {
    const goals = [{ id, name: "Goal", target: 1, saved: 0.25, accountId: id }]
    const before = JSON.stringify(goals)
    const { context, element } = fixture({
      loadSavingsGoals: () => goals,
      loadSpendItAccountsForSavings: () => [{ id, name: "Test account" }]
    })
    load(context, "savings.js", "renderSavingsSummary", "renderSavingsPage")
    context.renderSavingsPage()
    const html = element("savingsList").innerHTML
    const calls = exerciseHandlers(context, html,
      ["updateSavingsField", "updateSavingsGoalAccount", "openSavingsDeleteModal"], id)
    assert.deepEqual(calls.filter(call => call.name === "updateSavingsField").map(call => call.args[1]), ["name", "target", "saved"])
    assert.ok(html.includes(`value="${context.escapeWorthItHtml(id)}" selected`))
    assert.equal(JSON.stringify(goals), before)
  }
})

function wishlistFixture(id) {
  const items = [{ id, name: "Wish", price: 0.25, priority: metadata, plannedMonth: metadata, collectionId: id }]
  const collections = [{ id, name: "Collection", symbol: "*" }]
  const f = fixture({
    loadWishlistItems: () => items, loadWishlistCollections: () => collections,
    loadPurchasedItems: () => [], getCollectionName: () => "Collection",
    wishlistViewState: { screenMode: "table", displayStyle: "small", activeCollectionId: "" },
    wishlistFilterState: { priority: "all", collectionId: "all" },
    filterWishlistItems: value => value, sortWishlistItems: value => value,
    updateWishlistToolbar() {}, updateWishlistToolbarVisibility() {},
    formatWishlistDateAdded: () => "December 08, 2026", safeWorthItLink: () => "#",
    UNASSIGNED_COLLECTION_FILTER: "unassigned"
  })
  load(f.context, "wishlist.js", "getCollectionOptionsMarkup", "populateWishlistCollectionsSelect",
    "populateWishlistCollectionFilter", "getWishlistCollectionStats", "formatWishlistPlannedDate",
    "formatWishlistPriority", "formatWishlistPrice", "renderWishlistCollections",
    "renderPurchasedWishlistItems", "renderWishlist", "openMoveWishlistItemModal")
  return { ...f, items, collections }
}

test("Wishlist table, collections, restore, options, and nested edit links preserve arbitrary IDs", () => {
  for (const id of ids) {
    const { context, element, items } = wishlistFixture(id)
    const before = JSON.stringify(items)
    for (const link of ["", "https://example.invalid"]) {
      items[0].link = link
      context.renderWishlist()
      const html = element("wishlistTableBody").innerHTML
      exerciseHandlers(context, html, ["editWishlistLink", "updateWishlistItem", "toggleWishlistPriority",
        "updateWishlistItemCollection", "openWishlistPlannerModal", "markWishlistPurchased", "confirmWishlistDelete"], id)
      assert.ok(html.includes(`data-id="${context.escapeWorthItHtml(id)}"`))
      assert.ok(html.includes(`data-wishlist-priority-id="${context.escapeWorthItHtml(id)}"`))
      assert.ok(html.includes(`<span>${context.escapeWorthItHtml(metadata)}</span>`))
    }
    delete items[0].link
    assert.equal(JSON.stringify(items), before)

    items[0].plannedMonth = ""
    context.renderWishlist()
    const unplannedCalls = exerciseHandlers(context, element("wishlistTableBody").innerHTML,
      ["openWishlistPlannerModal"], id)
    assert.equal(unplannedCalls[0].args[1], "copy")

    context.renderWishlistCollections(items)
    exerciseHandlers(context, element("wishlistCollectionsGrid").innerHTML, ["openWishlistCollection"], id)
    context.wishlistViewState.activeCollectionId = id
    for (const status of ["unplanned", "planned", "purchased"]) {
      items[0].status = status
      context.renderWishlistCollections(items)
      exerciseHandlers(context, element("wishlistCollectionsGrid").innerHTML,
        ["openMoveWishlistItemModal", "openWishlistPlannerModal", "confirmWishlistDelete",
          status === "purchased" ? "restoreWishlistItem" : "markWishlistPurchased"], id)
    }
    context.renderPurchasedWishlistItems(items)
    exerciseHandlers(context, element("purchasedWishlistList").innerHTML, ["restorePurchasedItem"], id, id)
    const linkedId = `linked-"\\'${id}`
    context.loadPurchasedItems = () => [{ id, wishlistId: linkedId, price: 0.25 }]
    context.renderPurchasedWishlistItems()
    exerciseHandlers(context, element("purchasedWishlistList").innerHTML, ["restorePurchasedItem"], id, linkedId)

    context.populateWishlistCollectionsSelect()
    context.populateWishlistCollectionFilter()
    for (const key of ["wishlistCollection", "wishlistCollectionFilter"]) {
      assert.ok(element(key).innerHTML.includes(`value="${context.escapeWorthItHtml(id)}"`))
      assertSafeMarkup(element(key).innerHTML)
    }
    context.wishlistMoveItemId = null
    context.moveWishlistItemModal = { style: {} }
    items[0].collectionId = "different"
    load(context, "wishlist.js", "openMoveWishlistItemModal")
    context.openMoveWishlistItemModal(id)
    assert.ok(element("moveWishlistItemCollection").innerHTML.includes(`value="${context.escapeWorthItHtml(id)}"`))
  }
})

test("Wishlist priority's delayed visual update uses a fixed selector and exact dataset match", () => {
  for (const id of ids) {
    const { context, items } = wishlistFixture(id)
    items[0].priority = "low"
    const pill = { dataset: { wishlistPriorityId: id }, textContent: "", className: "" }
    const unrelated = { dataset: { wishlistPriorityId: "unrelated" }, textContent: "unchanged" }
    context.document.querySelectorAll = selector => {
      assert.equal(selector, ".wishlist-pill[data-wishlist-priority-id]")
      return [unrelated, pill]
    }
    context.wishlistSortState = { column: "priority" }
    context.wishlistPrioritySortDelayTimer = null
    context.clearTimeout = () => {}
    context.setTimeout = () => 1
    context.saveWishlistItems = value => assert.equal(value, items)
    load(context, "wishlist.js", "toggleWishlistPriority")
    context.toggleWishlistPriority(id)
    assert.equal(pill.textContent, "MEDIUM")
    assert.equal(unrelated.textContent, "unchanged")
    assert.equal(context.renderInjected, false)
  }
})

test("Planner link-existing and purchased item renderers preserve arbitrary IDs", () => {
  for (const id of ids) {
    const { context, element } = fixture({
      getPlannerPurchaseTarget: () => ({ item: { label: "Item", amount: 0.25 }, month: metadata }),
      plannerPurchaseStep: "existing", plannerPurchaseSelectedRecordId: "",
      plannerPurchaseContext: { eligibleExpenses: [{ id, accountId: id, amount: 0.25 }], accounts: [{ id, type: metadata }] },
      loadPurchasedItems: () => [{ id, name: "Purchased", price: 0.25 }],
      loadPlannerPurchasedSpendItContext() {}, plannerPurchasedSpendItContext: null,
      renderPlannerPurchasedSpendItDetails: () => "", formatPlannerDueDate: () => "December 08, 2026"
    })
    load(context, "planner.js", "escapePlannerPurchaseHtml", "plannerPurchaseSummary", "toDateInputValue",
      "renderPlannerPurchaseModal", "renderPlannerPurchasedItems")
    context.renderPlannerPurchaseModal()
    exerciseHandlers(context, element("plannerPurchaseModalContent").innerHTML, ["selectPlannerPurchaseExpense"], id)
    context.renderPlannerPurchasedItems()
    exerciseHandlers(context, element("plannerPurchasedList").innerHTML, ["removePurchasedItemFromPlanner"], id)
    context.plannerPurchaseStep = "add"
    context.renderPlannerPurchaseModal()
    assert.ok(element("plannerPurchaseModalContent").innerHTML.includes(`value="${context.escapeWorthItHtml(id)}"`))
    assertSafeMarkup(element("plannerPurchaseModalContent").innerHTML)
  }
})

test("Planner render allowlists imported priority and escapes amount markup", () => {
  const month = "January"
  const data = { [month]: [{ label: "Item", amount: metadata, priority: metadata }] }
  const before = JSON.stringify(data)
  const { context, element } = fixture({
    months: [month], loadData: () => data, collapsed: {}, getDueStatus: () => "",
    findWishlistItemByPlannerEntry: () => null, requestAnimationFrame() {}, runTotalsAnimation() {}
  })
  context.planner = element("planner")
  context.summary = element("summary")
  load(context, "planner.js", "render")
  context.render()
  assertSafeMarkup(element("planner").innerHTML)
  assert.ok(element("planner").innerHTML.includes('class="priority-cell priority-LOW"'))
  assert.ok(element("planner").innerHTML.includes(context.escapeWorthItHtml(metadata)))
  assert.equal(JSON.stringify(data), before)
})

function spendingFixture(id) {
  const accounts = [{ id, name: "Account", initial: 1, type: metadata, color: metadata }]
  const records = [{ id, accountId: id, type: "expense", amount: 0.25, date: "2026-12-08" }]
  const f = fixture({
    accounts, records, accountsView: 'card', selectedAccountId: id, categories: [{ name: "Other", color: "#123456", icon: "*" }],
    accountBalance: () => 0.75, accountIsEnabled: () => true, getAccountPreset: () => null,
    renderTransferAccountPickers() {}, accountHistory: { setAccount(accountId) { this.lastAccountId = accountId } }
  })
  // Deliberately provide no shared helpers: Wallet must work independently.
  delete f.context.escapeWorthItHtml
  delete f.context.worthItHandlerArg
  load(f.context, "spendit-app.js", "escapeHtml", "spendItHandlerArg", "safeSpendItAccountColor",
    "accountColor", "accountOptionTextColor", "formatAccountType", "money", "formatDisplayDate",
    "sortNewestFirst", "renderRecords", "renderAccountDetail", "renderDashboardAccounts",
    "renderAccountPicker", "populateAccountSelects")
  f.element("recordFilter").value = "all"
  return { ...f, accounts, records }
}

test("Wallet nested record/transfer edit, delete, account click and keyboard handlers preserve IDs", () => {
  for (const id of ids) {
    const { context, element, accounts, records } = spendingFixture(id)
    const before = JSON.stringify(accounts)
    for (const type of ["expense", "transfer"]) {
      records[0].type = type
      records[0].fromId = id
      context.renderRecords()
      context.renderAccountDetail()
      for (const key of ["recordsList"]) {
        exerciseHandlers(context, element(key).innerHTML, [type === "transfer" ? "editTransfer" : "editRecord", "deleteRecord"], id)
      }
    }
    assert.equal(context.accountHistory.lastAccountId, id)
    assert.equal(element("accountDetailType").textContent, metadata)
    context.renderDashboardAccounts()
    exerciseHandlers(context, element("dashboardAccountsGrid").innerHTML, ["openAccountPage", "toggleAccountForReports"], id)
    assert.ok(element("dashboardAccountsGrid").innerHTML.includes('style="background:#24e384;color:'))
    assertSafeMarkup(element("accountDetailTitle").innerHTML)
    context.populateAccountSelects()
    for (const key of ["recordAccount", "recordFromAccount", "recordToAccount", "recordAccountPicker"]) {
      const html = element(key).innerHTML
      assertSafeMarkup(html)
      assert.ok(html.includes(context.escapeHtml(metadata)))
      assert.ok(html.includes(`${key === "recordAccountPicker" ? "data-account-id" : "value"}="${context.escapeHtml(id)}"`))
    }
    assert.equal(JSON.stringify(accounts), before)
  }
})

test("Wallet account CSS permits only hex colors, with a render-only fallback", () => {
  const { context, accounts } = spendingFixture("test")
  for (const color of ["#abc", "#ABCD", "#123456", "#12345678"]) {
    assert.equal(context.safeSpendItAccountColor(color), color)
  }
  for (const color of [metadata, "red;background:url(https://example.invalid)", "#12345", "var(--unsafe)", ""]) {
    assert.equal(context.safeSpendItAccountColor(color), "#24e384")
  }
  assert.equal(accounts[0].color, metadata)
})
