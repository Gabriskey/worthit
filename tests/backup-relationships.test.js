const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")
const test = require("node:test")
const { spawnSync } = require("node:child_process")

const read = name => fs.readFileSync(path.join(__dirname, "../public/js", name), "utf8")
const ACCOUNTS = "expensepath-accounts-v1"
const RECORDS = "expensepath-records-v1"
const PURCHASES = "worthitPurchasedItems"
const KEYS = {
  spendit: [ACCOUNTS, RECORDS],
  planit: ["financePlanner", "worthitPayoffs", PURCHASES],
  wishlist: ["wishlistItems", "wishlistCollections"]
}
const copy = value => JSON.parse(JSON.stringify(value))

// Keep the ordinary `node --test tests/*.test.js` command usable while loading
// actual ES modules with synthetic auth/database dependencies, never Firebase.
if (typeof vm.SourceTextModule !== "function") {
  test("backup relationships using isolated VM modules", () => {
    const env = { ...process.env }
    delete env.NODE_TEST_CONTEXT
    const result = spawnSync(process.execPath, ["--experimental-vm-modules", "--test", __filename], {
      encoding: "utf8", env
    })
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.match(result.stdout, /real purchase expense creator/, "The child must execute the module tests")
  })
} else {
  async function fixture(dependencies = {}) {
    const values = new Map()
    const forbidden = () => assert.fail("Unexpected storage or cloud access")
    const context = vm.createContext({
      console,
      document: { readyState: "loading", addEventListener() {} },
      window: {},
      localStorage: { getItem: forbidden, setItem: forbidden, removeItem: forbidden }
    })
    const modules = {
      "./auth.js": { watchAuthState() {} },
      "./database.js": {
        loadUserAppState: forbidden,
        runUserStorageRestoreTransaction: forbidden,
        ...dependencies
      }
    }
    async function load(name, exports = "") {
      const module = new vm.SourceTextModule(read(name) + exports, { context, identifier: name })
      await module.link(specifier => {
        assert.ok(Object.hasOwn(modules, specifier), `Unexpected import ${specifier}`)
        const definitions = modules[specifier]
        return new vm.SyntheticModule(Object.keys(definitions), function () {
          for (const [key, value] of Object.entries(definitions)) this.setExport(key, value)
        }, { context })
      })
      await module.evaluate()
      return module.namespace
    }
    const api = await load("worthit-backup.js", `
      export { validateBackup, buildAddRestorePlan, buildReplaceRestorePlan };
    `)
    return { api, context, modules, load, values }
  }

  function data({ accounts = [{ id: "a" }, { id: "b" }], records = [], purchases = [] } = {}) {
    return {
      spendit: { [ACCOUNTS]: accounts, [RECORDS]: records },
      planit: { financePlanner: {}, worthitPayoffs: [], [PURCHASES]: purchases },
      wishlist: { wishlistItems: [], wishlistCollections: [] }
    }
  }

  function backup(api, contents, included = ["spendit", "planit"]) {
    const rawData = {}
    for (const area of included) {
      rawData[area] = {}
      for (const key of KEYS[area]) {
        rawData[area][key] = contents[area][key] === null ? null : JSON.stringify(contents[area][key])
      }
    }
    const file = {
      format: "worthit-backup", version: 1, exportedAt: "2026-12-08T00:00:00Z",
      included, data: rawData
    }
    const before = JSON.stringify(file)
    const result = api.validateBackup(file)
    assert.equal(JSON.stringify(file), before, "Validation must not rewrite the backup")
    assert.equal(JSON.stringify(result.rawData), JSON.stringify(rawData))
    return result
  }

  function plan(api, mode, incoming, current = data({ accounts: [] }), selected = ["spendit", "planit"]) {
    const valid = backup(api, incoming)
    const before = JSON.stringify({ valid, current })
    const result = mode === "add"
      ? api.buildAddRestorePlan(valid, current, selected)
      : api.buildReplaceRestorePlan(valid, current, backup(api, current).rawData, selected)
    assert.equal(JSON.stringify({ valid, current }), before, "Planning must not mutate source data")
    return result
  }

  function feePair() {
    return [
      { id: "transfer", type: "transfer", amount: 1, fromId: "a", toId: "b", transferFeeRecordId: "fee" },
      { id: "fee", type: "expense", amount: .01, accountId: "a", source: "transfer-fee", transferRecordId: "transfer" }
    ]
  }

  function expense(id = "expense") {
    return { id, type: "expense", amount: 1, accountId: "a" }
  }

  function purchase(overrides = {}) {
    return { id: "purchase", name: "Test", price: 1, spendItRecordId: "expense", spendingLinkMode: "created", ...overrides }
  }

  test("new metadata is optional, typed, and retains original IDs and serialized values", async () => {
    const { api } = await fixture()
    for (const field of ["transferFeeRecordId", "transferRecordId"]) {
      for (const value of [null, 1, true, {}, []]) {
        const incoming = data({ records: [{ ...expense(), [field]: value }] })
        assert.throws(() => backup(api, incoming), new RegExp(`${field} must be a string`))
      }
    }
    for (const field of ["spendItRecordId", "spendingLinkMode"]) {
      for (const value of [null, 1, true, {}, []]) {
        assert.throws(() => backup(api, data({ purchases: [purchase({ [field]: value })] })),
          new RegExp(`${field} must be a string`))
      }
    }
    assert.throws(() => backup(api, data({ purchases: [purchase({ spendingLinkMode: "other" })] })),
      /spendingLinkMode must be empty, created, or existing/)
    const oddId = "expense'\"<>& / id"
    const incoming = data({
      records: [expense(oddId), { id: 123, type: "income", amount: 1, accountId: "b" }],
      purchases: [purchase({ spendItRecordId: oddId, spendingLinkMode: "" })]
    })
    for (const mode of ["add", "replace"]) {
      assert.equal(plan(api, mode, incoming).blockers.length, 0)
    }
    for (const purchases of [[{ id: "legacy", price: 1 }], [purchase({ spendItRecordId: "", spendingLinkMode: "" })]]) {
      for (const mode of ["add", "replace"]) {
        const result = plan(api, mode, data({ purchases }))
        assert.equal(result.blockers.length, 0)
        assert.equal(result.warnings.length, 0)
      }
    }
  })

  test("transfer fees require reciprocal ownership, correct source/type/account, and distinct endpoints", async () => {
    const { api } = await fixture()
    const invalid = [
      records => records.pop(),
      records => records.shift(),
      records => { records[0].type = "expense"; records[0].accountId = "a" },
      records => { records[0].toId = "a" },
      records => { records[0].fromId = "missing" },
      records => { records[0].toId = "missing" },
      records => { records[0].transferFeeRecordId = "missing" },
      records => { delete records[0].transferFeeRecordId },
      records => { records[1].type = "income" },
      records => { records[1].source = "manual" },
      records => { delete records[1].source },
      records => { records[1].transferRecordId = "missing" },
      records => { delete records[1].transferRecordId },
      records => { records[1].accountId = "b" },
      records => { records[1].accountId = "missing" },
      records => { records[0].transferFeeRecordId = "transfer" },
      records => { records[1].transferRecordId = "fee" },
      records => { records.push({ ...records[0], id: "second-transfer" }) },
      records => { records.push({ ...records[1], id: "second-fee" }) }
    ]
    for (const mode of ["add", "replace"]) {
      assert.equal(plan(api, mode, data({ records: feePair() })).blockers.length, 0)
      const [noFee] = feePair()
      delete noFee.transferFeeRecordId
      assert.equal(plan(api, mode, data({ records: [noFee] })).blockers.length, 0)
      for (const mutate of invalid) {
        const records = feePair()
        mutate(records)
        assert.ok(plan(api, mode, data({ records })).blockers.length, `${mode}: ${mutate}`)
      }
    }
  })

  test("fee validation uses retained Add records and ignores unselected backup records", async () => {
    const { api } = await fixture()
    const current = data({ records: feePair() })
    const incoming = copy(current)
    incoming.spendit[RECORDS][1].accountId = "b"
    const added = plan(api, "add", incoming, current, ["spendit"])
    assert.ok(added.blockers.some(message => /same-ID/.test(message)))
    assert.ok(!added.blockers.some(message => /matching transfer/.test(message)))
    assert.ok(plan(api, "replace", incoming, current, ["spendit"]).blockers.some(message => /matching transfer/.test(message)))
    assert.equal(plan(api, "replace", incoming, current, ["planit"]).blockers.length, 0)
  })

  test("purchase links resolve to expenses with accounts without requiring optional mode or matching amounts", async () => {
    const { api } = await fixture()
    for (const mode of ["add", "replace"]) {
      for (const spendingLinkMode of [undefined, "", "created", "existing"]) {
        const item = purchase({ price: 2, spendingLinkMode })
        if (spendingLinkMode === undefined) delete item.spendingLinkMode
        const result = plan(api, mode, data({ records: [expense()], purchases: [item] }))
        assert.equal(result.blockers.length, 0)
        assert.equal(result.warnings.length, 0)
      }
      for (const record of [
        { ...expense(), type: "income" },
        { id: "expense", type: "transfer", fromId: "a", toId: "b", amount: 1 },
        { ...expense(), accountId: "missing" },
        { id: "expense", type: "expense", amount: 1 }
      ]) {
        const result = plan(api, mode, data({ records: [record], purchases: [purchase()] }))
        assert.ok(result.blockers.some(message => /Purchased item.*expense and account/.test(message)))
      }
      const incomplete = plan(api, mode, data({ purchases: [purchase({ spendItRecordId: "" })] }))
      assert.ok(incomplete.blockers.some(message => /incomplete Spending link/.test(message)))
    }
  })

  test("historically removed purchase expenses warn without blocking either restore mode", async () => {
    const { api } = await fixture()
    for (const mode of ["add", "replace"]) {
      for (const spendingLinkMode of [undefined, "", "created", "existing"]) {
        const item = purchase({ spendingLinkMode })
        if (spendingLinkMode === undefined) delete item.spendingLinkMode
        const incoming = data({ purchases: [item] })
        for (const current of [data(), copy(incoming)]) {
          const result = plan(api, mode, incoming, current)
          assert.equal(result.blockers.length, 0)
          assert.equal(result.warnings.length, 1)
          assert.match(result.warnings[0], /expense is unavailable.*may have been deleted/)
        }
      }
    }
  })

  test("Spending replacement checks surviving purchases and blocks newly broken links", async () => {
    const { api } = await fixture()
    const current = data({ records: [expense()], purchases: [purchase()] })
    for (const records of [[], [{ ...expense(), type: "income" }]]) {
      const incoming = data({ records })
      const result = plan(api, "replace", incoming, current, ["spendit"])
      assert.ok(result.blockers.some(message => /Purchased item/.test(message)))
    }
    const noAccount = data({ accounts: [{ id: "b" }], records: [expense()] })
    assert.ok(plan(api, "replace", noAccount, current, ["spendit"]).blockers.some(message => /Purchased item/.test(message)))
    const gone = plan(api, "replace", data(), current, ["spendit"])
    assert.ok(gone.blockers.some(message => /would lose/.test(message)))
    assert.equal(gone.warnings.length, 0)

    // Replacing purchase history too may deliberately remove the purchase itself.
    assert.equal(plan(api, "replace", data(), current).blockers.length, 0)
    const history = data({ purchases: [purchase()] })
    const alreadyGone = plan(api, "replace", data(), history, ["spendit"])
    assert.equal(alreadyGone.blockers.length, 0)
    assert.equal(alreadyGone.warnings.length, 1)
  })

  test("partial selection and Add resolve purchases against the data actually kept", async () => {
    const { api } = await fixture()
    const incoming = data({ records: [expense()], purchases: [purchase()] })
    for (const mode of ["add", "replace"]) {
      const current = data({ records: [expense()] })
      const linked = plan(api, mode, incoming, current, ["planit"])
      assert.equal(linked.blockers.length, 0)
      assert.equal(linked.warnings.length, 0)
      const missing = plan(api, mode, incoming, data(), ["planit"])
      assert.equal(missing.warnings.length, 1, "Unselected backup Spending cannot prove a link")
    }
    const current = data({ records: [{ ...expense(), type: "income" }] })
    const conflict = plan(api, "add", incoming, current)
    assert.ok(conflict.blockers.some(message => /Purchased item/.test(message)))
    assert.ok(conflict.blockers.some(message => /same-ID/.test(message)))
    const repaired = plan(api, "add", incoming, data({ purchases: [purchase()] }), ["spendit"])
    assert.equal(repaired.blockers.length, 0)
    assert.equal(repaired.warnings.length, 0)
    const wrongRepair = copy(incoming)
    wrongRepair.spendit[RECORDS][0].type = "income"
    assert.ok(plan(api, "add", wrongRepair, data({ purchases: [purchase()] }), ["spendit"])
      .blockers.some(message => /Purchased item/.test(message)))
  })

  test("actual Spending submit handler generates accepted fees, fee edits, and fee removal", async () => {
    const { api } = await fixture()
    let submit
    let sequence = 0
    const input = value => ({ value })
    const context = vm.createContext({
      records: [expense("manual")], accounts: [{ id: "a", name: "A" }, { id: "b", name: "B" }],
      recordType: "transfer", editingRecordId: null, calculatorError: null,
      recordAmount: input("1"), recordFromAccount: input("a"), recordToAccount: input("b"),
      recordDescription: input("Test"), recordNotes: input(""),
      recordDate: input("2026-12-08"), recordTime: input("12:00"),
      uid: () => `generated_${++sequence}`, readTransferFee: () => .01,
      calculateAmount: () => true, parseSpendItNumber: Number,
      saveRecords() {}, closeRecordModal() {}, render() {},
      window: { WorthItModal: { notice: message => assert.fail(message) } },
      document: { getElementById: () => ({ addEventListener: (_, handler) => { submit = handler } }) }
    })
    const source = read("spendit-app.js")
    vm.runInContext(source.slice(source.indexOf("function getLinkedTransferFee("), source.indexOf("function readTransferFee(")), context)
    vm.runInContext(source.slice(source.indexOf("document.getElementById('recordForm').addEventListener"), source.indexOf("function editRecord(id)")), context)
    for (const fee of [.01, .02, 0]) {
      context.readTransferFee = () => fee
      submit({ preventDefault() {} })
      const records = copy(context.records)
      assert.equal(records.length, fee ? 3 : 2)
      assert.deepEqual(records.find(record => record.id === "manual"), expense("manual"))
      for (const mode of ["add", "replace"]) {
        assert.equal(plan(api, mode, data({ records })).blockers.length, 0)
      }
      context.editingRecordId = records.find(record => record.type === "transfer").id
      context.recordFromAccount.value = "b"
      context.recordToAccount.value = "a"
    }
  })

  test("real purchase expense creator and shared history writers produce accepted backups", async () => {
    const newItem = { id: "new", label: "Test", amount: 2, date: null }
    const existingItem = { id: "existing", label: "Manual", amount: 1, date: null }
    const states = new Map([
      ["spendit", { storage: { [ACCOUNTS]: JSON.stringify([{ id: "a" }]), [RECORDS]: JSON.stringify([expense("manual")]) } }],
      ["planit", { storage: {
        financePlanner: JSON.stringify({ December: [newItem, existingItem] }),
        wishlistItems: "[]", [PURCHASES]: "[]"
      } }]
    ])
    const { api, context, modules, load, values } = await fixture({
      loadUserAppState: async (_, app) => states.get(app),
      runUserStorageRestoreTransaction: async (userId, apps, build) => {
        assert.equal(userId, "synthetic-test-user")
        assert.deepEqual(copy(apps), ["spendit", "planit"])
        const result = await build(states)
        assert.ok(result.storageUpdates.planit[PURCHASES])
        assert.ok(result.storageUpdates.planit.financePlanner)
        for (const [app, storage] of Object.entries(result.storageUpdates)) {
          Object.assign(states.get(app).storage, storage)
        }
        return result
      }
    })
    modules["./auth.js"].watchAuthState = callback => callback({ uid: "synthetic-test-user" })
    context.localStorage = {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value)
    }
    context.window.dispatchEvent = () => {}
    context.window.isPlanItCloudReady = () => true
    context.window.applyPlanItCommittedStorageValues = (userId, storage) => {
      assert.equal(userId, "synthetic-test-user")
      for (const [key, value] of Object.entries(storage)) values.set(key, value)
      return true
    }
    context.window.WorthItSpendItCategories = [{ name: "Food", subs: [] }]
    context.Event = function () {}
    context.CustomEvent = function () {}
    await load("planner-spendit-purchase.js")
    const created = await context.window.PlannerSpendItPurchase.createPlannerPurchaseExpense({
      accountId: "a", amount: 1, description: "Test", date: "2026-12-08", time: "12:00", category: "Food"
    }, {
      month: "December", index: 0, itemId: "new", item: newItem, purchaseId: "new"
    })
    const linked = await context.window.PlannerSpendItPurchase.verifySpendItPurchaseExpense("manual", {
      month: "December", index: 0, itemId: "existing", item: existingItem, purchaseId: "existing"
    })
    const committedPurchases = JSON.parse(states.get("planit").storage[PURCHASES])
    assert.deepEqual(JSON.parse(values.get(PURCHASES)), committedPurchases)
    assert.equal(committedPurchases.length, 2)
    assert.equal(created.purchasedItem.spendItRecordId, created.recordId)
    assert.equal(created.purchasedItem.spendingLinkMode, "created")
    assert.equal(linked.purchasedItem.spendItRecordId, "manual")
    assert.equal(linked.purchasedItem.spendingLinkMode, "existing")
    assert.deepEqual(JSON.parse(states.get("planit").storage.financePlanner), { December: [] })
    vm.runInContext(read("shared.js"), context)
    context.addPurchasedItem({ id: "wishlist", source: "wishlist", name: "Old wish" })
    const incoming = data({
      accounts: [{ id: "a" }],
      records: JSON.parse(states.get("spendit").storage[RECORDS]),
      purchases: JSON.parse(values.get(PURCHASES))
    })
    incoming.planit.financePlanner = JSON.parse(states.get("planit").storage.financePlanner)
    assert.equal(incoming.spendit[RECORDS].length, 2)
    assert.deepEqual(incoming.spendit[RECORDS].find(record => record.id === "manual"), expense("manual"))
    assert.equal(incoming.planit[PURCHASES].length, 3)
    for (const mode of ["add", "replace"]) {
      const result = plan(api, mode, incoming)
      assert.equal(result.blockers.length, 0)
      assert.equal(result.warnings.length, 0)
    }
  })
}
