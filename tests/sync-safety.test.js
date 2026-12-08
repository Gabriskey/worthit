const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")
const read = name => fs.readFileSync(path.join(__dirname, "../public/js", name), "utf8")
const strip = source => source.replace(/^import[\s\S]*?from "[^"\n]+";?\r?\n/gm, "")
  .replace(/^import "[^"\n]+";?\r?\n/gm, "").replace(/^export \{[\s\S]*?\};?\s*$/m, "")
const clone = value => JSON.parse(JSON.stringify(value))

function cloud() {
  const docs = new Map([["users/A/apps/spendit", { data: { storage: { records: "[]", sibling: "keep" } } }]])
  let chain = Promise.resolve()
  let writes = 0
  let gate = null
  return {
    docs,
    get writes() { return writes },
    pause(promise) { gate = promise },
    transaction(db, build) {
      const next = chain.catch(() => {}).then(async () => {
        const pending = []
        const result = await build({
          async get(ref) {
            if (gate) { const wait = gate; gate = null; await wait }
            const data = docs.has(ref) ? clone(docs.get(ref)) : null
            return { exists: () => data !== null, data: () => data }
          },
          set(ref, value) { pending.push([ref, value]) }
        })
        for (const [ref, value] of pending) {
          const old = docs.get(ref) || { data: { storage: {} } }
          docs.set(ref, { ...old, data: { storage: { ...old.data.storage, ...value.data.storage } } })
          writes++
        }
        return result
      })
      chain = next.catch(() => {})
      return next
    }
  }
}

function database(server) {
  const events = []
  const errors = []
  const auth = { currentUser: { uid: "A" } }
  const context = vm.createContext({
    app: {}, auth, getFirestore: () => ({}),
    doc: (db, ...parts) => parts.join("/"),
    FieldPath: class { constructor(...parts) { this.parts = parts } },
    serverTimestamp: () => "server-time",
    runTransaction: (db, build) => server.transaction(db, build),
    CustomEvent: class { constructor(type) { this.type = type } },
    window: { dispatchEvent: event => events.push(event.type), failWorthItCloudLoading: message => errors.push(message) }
  })
  vm.runInContext(strip(read("database.js")), context)
  return { context, auth, events, errors }
}

test("a stale tab cannot replace another tab's newer records or sibling keys", async () => {
  const server = cloud()
  const a = database(server), b = database(server)
  await a.context.saveUserStorageKey("A", "spendit", "records", '[{"id":"one"}]', { expectedValue: "[]" })
  await assert.rejects(b.context.saveUserStorageKey("A", "spendit", "records", '[{"id":"two"}]', { expectedValue: "[]" }), /Newer changes/)
  const storage = server.docs.get("users/A/apps/spendit").data.storage
  assert.equal(storage.records, '[{"id":"one"}]')
  assert.equal(storage.sibling, "keep")
  assert.equal(server.writes, 1)
  assert.equal(b.errors.length, 1)
})

test("fast sequential saves stay ordered and an already-completed retry makes no duplicate write", async () => {
  const server = cloud(), { context } = database(server)
  await Promise.all([
    context.saveUserStorageKey("A", "spendit", "records", "[1]", { expectedValue: "[]" }),
    context.saveUserStorageKey("A", "spendit", "records", "[1,2]", { expectedValue: "[1]" })
  ])
  await context.saveUserStorageKey("A", "spendit", "records", "[1,2]", { expectedValue: "[]" })
  assert.equal(server.writes, 2)
  assert.equal(server.docs.get("users/A/apps/spendit").data.storage.records, "[1,2]")
})

test("auth changing during a transaction read results in no write", async () => {
  const server = cloud(), client = database(server)
  let release
  server.pause(new Promise(resolve => { release = resolve }))
  const saving = client.context.saveUserStorageKey("A", "spendit", "records", "[1]", { expectedValue: "[]" })
  await new Promise(resolve => setImmediate(resolve))
  client.auth.currentUser = { uid: "B" }
  release()
  await assert.rejects(saving, /account changed/)
  assert.equal(server.writes, 0)
  assert.equal(client.errors.length, 0, "a prior user's error must not cover the new user's page")
})

test("legacy structured baselines are comparable without changing stored keys", async () => {
  const server = cloud(), { context } = database(server)
  server.docs.get("users/A/apps/spendit").data.storage.records = [{ id: "one" }]
  await context.saveUserStorageKey("A", "spendit", "records", '[{"id":"one"},{"id":"two"}]', { expectedValue: '[{"id":"one"}]' })
  assert.equal(server.writes, 1)
  await assert.rejects(context.saveUserStorageKey("A", "spendit", "records", "[]"), /Load the latest/)
})

test("an old tab cannot undo a completed restore", async () => {
  const server = cloud(), { context } = database(server)
  await context.runUserStorageRestoreTransaction("A", ["spendit"], () => ({ storageUpdates: { spendit: { records: '["restored"]' } } }))
  await assert.rejects(context.saveUserStorageKey("A", "spendit", "records", '["old tab"]', { expectedValue: "[]" }), /Newer changes/)
  assert.equal(server.docs.get("users/A/apps/spendit").data.storage.records, '["restored"]')
})

test("an obsolete session failure does not block a new session in the same account", async () => {
  const server = cloud(), client = database(server)
  let release, current = true
  server.pause(new Promise(resolve => { release = resolve }))
  const save = client.context.saveUserStorageKey("A", "spendit", "records", "[1]", { expectedValue: "[]", isCurrentSession: () => current })
  await new Promise(resolve => setImmediate(resolve))
  current = false
  release()
  await assert.rejects(save, /account changed/)
  assert.equal(client.errors.length, 0)
  await client.context.saveUserStorageKey("A", "spendit", "records", "[2]", { expectedValue: "[]" })
  assert.equal(server.writes, 1)
})

function syncFixture(file, states) {
  const values = new Map(), reads = [], saves = [], errors = []
  let authCallback
  const window = {
    showWorthItCloudLoading() {}, finishWorthItCloudLoading() {},
    failWorthItCloudLoading: message => errors.push(message)
  }
  const context = vm.createContext({
    console: { log() {}, error() {} }, window,
    watchAuthState: callback => { authCallback = callback },
    loadUserAppState: async (uid, app) => { reads.push(app); if (states instanceof Error) throw states; return typeof states === "function" ? states(uid, app) : states[app] || null },
    saveUserStorageKey: async (...args) => saves.push(args),
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key)
    }
  })
  vm.runInContext(strip(read(file)), context)
  return { context, window, reads, saves, errors, values, auth: user => authCallback(user), signIn: () => authCallback({ uid: "A" }) }
}

for (const [file, app, key, helper, expectedReads] of [
  ["spendit-sync.js", "spendit", "expensepath-records-v1", "saveSpendItKeyToCloud", 1],
  ["earnit-sync.js", "earnit", "salary-growth-tracker-v1", "saveEarnItKeyToCloud", 1],
  ["planit-sync.js", "planit", "wishlistItems", "savePlanItKeyToCloud", 1],
  ["saveit-sync.js", "saveit", "savingsGoals", "saveSaveItToCloud", 2]
]) {
  test(`${file}: one read per app document, plus a real loaded baseline on save`, async () => {
    const f = syncFixture(file, { [app]: { storage: { [key]: "[]" } } })
    await f.signIn()
    assert.equal(f.reads.length, expectedReads)
    await (app === "saveit" ? f.window[helper]("[1]") : f.window[helper](key, "[1]"))
    assert.equal(f.saves[0][4].expectedValue, "[]")
  })
  test(`${file}: failed hydration reports a blocked page and makes no save`, async () => {
    const f = syncFixture(file, new Error("offline"))
    await f.signIn()
    assert.equal(f.errors.length, 1)
    await (app === "saveit" ? f.window[helper]("[1]") : f.window[helper](key, "[1]"))
    assert.equal(f.saves.length, 0)
  })
  test(`${file}: corrupted cloud data does not partially hydrate or become writable`, async () => {
    const f = syncFixture(file, { [app]: { storage: { [key]: "broken JSON" } } })
    f.values.set(key, "previous cache")
    await f.signIn()
    assert.equal(f.errors.length, 1)
    assert.equal(f.values.get(key), "previous cache")
    assert.equal(f.saves.length, 0)
  })
  test(`${file}: an old A response cannot replace fresh data after A signs out and back in`, async () => {
    let release, first = true
    const f = syncFixture(file, async (uid, name) => {
      if (name !== app) return null
      if (first) { first = false; return new Promise(resolve => { release = resolve }) }
      return { storage: { [key]: '[{"id":"fresh"}]' } }
    })
    const oldLoad = f.signIn()
    await new Promise(resolve => setImmediate(resolve))
    await f.auth(null)
    await f.signIn()
    release({ storage: { [key]: '[{"id":"old"}]' } })
    await oldLoad
    assert.equal(f.values.get(key), '[{"id":"fresh"}]')
  })
}

test("Wishlist reconciliation during hydration can use the existing cloud save path", async () => {
  const f = syncFixture("planit-sync.js", { planit: { storage: { wishlistItems: "[]" } } })
  f.window.reloadPlanItWishlistFromStorage = () => f.window.savePlanItKeyToCloud("wishlistItems", '[{"id":"reconciled"}]')
  await f.signIn()
  assert.equal(f.saves.length, 1)
  assert.equal(f.saves[0][4].expectedValue, "[]")
})
