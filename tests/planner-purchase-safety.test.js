const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");

const ACCOUNTS = "expensepath-accounts-v1";
const RECORDS = "expensepath-records-v1";
const PLANNER = "financePlanner";
const HISTORY = "worthitPurchasedItems";
const WISHLIST = "wishlistItems";
const clone = value => JSON.parse(JSON.stringify(value));
const item = { id: "p1", wishlistId: "w1", label: "Test purchase", amount: 0.01, date: "2026-12-08" };
const target = () => ({ month: "December", index: 0, itemId: "p1", item: clone(item), purchaseId: "w1" });
const input = { accountId: "a1", description: "Test purchase", amount: 0.01, date: "2026-12-08", time: "09:00", category: "Other", subcategory: "", notes: "" };
const manual = { id: "manual", type: "expense", accountId: "a1", amount: 0.02, description: "Keep me" };
const other = { id: "p2", label: "Keep planner item", amount: 0.03 };

function deferred() {
  let resolve;
  const promise = new Promise(yes => { resolve = yes; });
  return { promise, resolve };
}

// Execute only this module. The database, auth and browser are in-memory fakes;
// no Firebase imports, production data or network are used.
function fixture() {
  let authCallback;
  let queue = Promise.resolve();
  const data = new Map();
  const local = new Map();
  const events = [], transactions = [], applied = [], loads = [];
  const h = {
    data, local, events, transactions, applied, loads, ready: true,
    auth(uid) { authCallback(uid ? { uid } : null); },
    raw(app, key, uid = "A") { return data.get(`${uid}:${app}`).storage[key]; },
    get(app, key, uid = "A") {
      const raw = h.raw(app, key, uid);
      return typeof raw === "string" ? JSON.parse(raw) : clone(raw);
    },
    set(app, key, value, uid = "A") { h.setRaw(app, key, JSON.stringify(value), uid); },
    setRaw(app, key, value, uid = "A") { data.get(`${uid}:${app}`).storage[key] = value; }
  };
  for (const uid of ["A", "B"]) {
    data.set(`${uid}:spendit`, { storage: {
      [ACCOUNTS]: JSON.stringify([{ id: "a1", initial: 0.10 }]),
      [RECORDS]: JSON.stringify([manual]), sibling: uid
    } });
    data.set(`${uid}:planit`, { storage: {
      [PLANNER]: JSON.stringify({ December: [item, other], January: [] }),
      [HISTORY]: "[]",
      [WISHLIST]: JSON.stringify([{ id: "w1", name: "Test purchase", status: "planned", plannerEntryId: "p1", plannedMonth: "December", plannedDate: "2026-12-08", extra: "keep" }]),
      sibling: uid
    } });
  }
  const window = {
    WorthItSpendItCategories: [{ name: "Other", subs: ["Misc"] }, { name: "Income", subs: [] }],
    isPlanItCloudReady: () => h.ready,
    applyPlanItCommittedStorageValues(uid, storage) {
      applied.push({ uid, storage: clone(storage) });
      if (h.applyHook && h.applyHook(uid, storage) === false) return false;
      for (const [key, value] of Object.entries(storage)) local.set(key, value);
      return true;
    },
    dispatchEvent(event) { events.push(event); }
  };
  const context = vm.createContext({
    window,
    localStorage: { setItem: (key, value) => local.set(key, value) },
    Event: class { constructor(type) { this.type = type; } },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
    watchAuthState(callback) { authCallback = callback; },
    async loadUserAppState(uid, app) {
      loads.push({ uid, app });
      const state = clone(data.get(`${uid}:${app}`));
      if (h.loadHook) await h.loadHook({ uid, app });
      return state;
    },
    runUserStorageRestoreTransaction(uid, apps, build) {
      const run = queue.then(async () => {
        assert.deepEqual(Array.from(apps), ["spendit", "planit"]);
        const call = { uid, committed: false, attempts: [] };
        transactions.push(call);
        if (h.beforeBuild) await h.beforeBuild(call);
        const execute = () => build(new Map(Array.from(apps, app => [app, clone(data.get(`${uid}:${app}`))])));
        let result = await execute();
        call.attempts.push(clone(result));
        // Simulate Firestore re-running the callback after another writer wins.
        if (h.retryHook) {
          await h.retryHook(call);
          result = await execute();
          call.attempts.push(clone(result));
        }
        if (h.beforeCommit) await h.beforeCommit(call);
        for (const [app, storage] of Object.entries(result.storageUpdates)) {
          Object.assign(data.get(`${uid}:${app}`).storage, clone(storage));
        }
        call.committed = true;
        if (h.afterCommit) await h.afterCommit(call);
        return result;
      });
      queue = run.catch(() => {});
      return run;
    }
  });
  const source = fs.readFileSync(path.join(__dirname, "../public/js/planner-spendit-purchase.js"), "utf8")
    .replace(/^import[\s\S]*?from "[^"\n]+"\r?\n/gm, "");
  vm.runInContext(source, context);
  h.api = window.PlannerSpendItPurchase;
  h.window = window;
  h.auth("A");
  h.events.length = 0;
  return h;
}

const operations = [
  { name: "create", run: (h, t = target()) => h.api.createPlannerPurchaseExpense(input, t), count: 2, mode: "created" },
  { name: "link", run: (h, t = target()) => h.api.verifySpendItPurchaseExpense("manual", t), count: 1, mode: "existing" }
];

for (const op of operations) {
  test(`${op.name}: one atomic completion preserves siblings, manual records and balance`, async () => {
    const h = fixture();
    const beforeB = clone([...h.data].filter(([key]) => key.startsWith("B:")));
    const result = await op.run(h);
    assert.equal(h.transactions.length, 1);
    assert.equal(h.transactions[0].committed, true);
    assert.equal(result.alreadyCompleted, false);
    assert.equal(result.recordId, result.record.id);
    const records = h.get("spendit", RECORDS);
    assert.equal(records.length, op.count);
    assert.deepEqual(records.find(record => record.id === "manual"), manual);
    assert.equal(Math.round((0.10 - records.reduce((sum, record) => sum + record.amount, 0)) * 100), op.name === "create" ? 7 : 8);
    assert.deepEqual(h.get("planit", PLANNER), { December: [other], January: [] });
    const [purchase] = h.get("planit", HISTORY);
    assert.equal(purchase.id, "w1");
    assert.equal(purchase.spendItRecordId, result.recordId);
    assert.equal(purchase.spendingLinkMode, op.mode);
    assert.deepEqual(purchase.plannerPurchaseTarget, { month: "December", itemId: "p1", item });
    const [wishlist] = h.get("planit", WISHLIST);
    assert.equal(wishlist.status, "purchased");
    assert.equal(wishlist.purchasedAt, purchase.purchasedAt);
    assert.deepEqual([wishlist.plannedMonth, wishlist.plannedDate, wishlist.plannerEntryId], ["", "", ""]);
    assert.equal(wishlist.extra, "keep");
    assert.equal(h.raw("spendit", "sibling"), "A");
    assert.equal(h.raw("planit", "sibling"), "A");
    assert.deepEqual(clone([...h.data].filter(([key]) => key.startsWith("B:"))), beforeB);
    assert.equal(h.applied.length, 1);
    assert.equal(h.local.get(PLANNER), h.raw("planit", PLANNER));
    assert.equal(h.local.get(RECORDS), h.raw("spendit", RECORDS));
    if (op.name === "link") assert.deepEqual(h.transactions[0].attempts[0].storageUpdates.spendit, {});
  });

  test(`${op.name}: repeated and concurrent same-operation calls return the committed record`, async () => {
    const h = fixture();
    const results = await Promise.all([op.run(h), op.run(h), op.run(h)]);
    assert.equal(new Set(results.map(result => result.recordId)).size, 1);
    assert.deepEqual(results.map(result => result.alreadyCompleted), [false, true, true]);
    assert.equal(h.get("spendit", RECORDS).length, op.count);
    assert.equal(h.get("planit", HISTORY).length, 1);
    assert.deepEqual(h.transactions[1].attempts[0].storageUpdates, {});
  });

  test(`${op.name}: failed commit makes zero cloud or local changes`, async () => {
    const h = fixture();
    const before = clone([...h.data]);
    h.beforeCommit = () => { throw new Error("Synthetic write failure"); };
    await assert.rejects(op.run(h), /Synthetic write failure/);
    assert.deepEqual(clone([...h.data]), before);
    assert.equal(h.local.size, 0);
    assert.equal(h.applied.length, 0);
    assert.equal(h.events.length, 0);
    h.beforeCommit = null;
    await op.run(h);
    assert.equal(h.get("spendit", RECORDS).length, op.count);
  });

  test(`${op.name}: lost committed response is recoverable without a duplicate`, async () => {
    const h = fixture();
    h.afterCommit = () => { throw new Error("Synthetic lost response"); };
    await assert.rejects(op.run(h), /Synthetic lost response/);
    assert.equal(h.local.size, 0);
    h.afterCommit = null;
    const result = await op.run(h);
    assert.equal(result.alreadyCompleted, true);
    assert.equal(h.get("spendit", RECORDS).length, op.count);
    assert.equal(h.get("planit", HISTORY).length, 1);
  });

  test(`${op.name}: stale, missing, moved or duplicate stable Planner targets reject safely`, async () => {
    for (const planner of [
      { December: [{ ...item, amount: 0.02 }, other] },
      { December: [{ ...item, extra: true }, other] },
      { December: [other] },
      { December: [other], January: [item] },
      { December: [item, item, other] },
      { December: [item], January: [item] }
    ]) {
      const h = fixture();
      h.set("planit", PLANNER, planner);
      const before = clone([...h.data]);
      await assert.rejects(op.run(h), /changed or conflicts/);
      assert.deepEqual(clone([...h.data]), before);
      assert.equal(h.applied.length, 0);
    }
  });

  test(`${op.name}: reordered entries and reordered JSON object keys remain safe`, async () => {
    const h = fixture();
    h.setRaw("planit", PLANNER, { December: [other, Object.fromEntries(Object.entries(item).reverse())] });
    await op.run(h);
    assert.deepEqual(h.get("planit", PLANNER), { December: [other] });
  });

  test(`${op.name}: legacy targets use unique exact snapshots, never a stale index`, async () => {
    const legacy = { label: "Legacy", amount: 0.01, details: { a: 1, b: [2] } };
    const t = { month: "December", index: 0, itemId: "", item: legacy, purchaseId: "legacy-operation" };
    const h = fixture();
    h.set("planit", PLANNER, { December: [other, legacy] });
    await op.run(h, t);
    assert.deepEqual(h.get("planit", PLANNER), { December: [other] });
    assert.equal((await op.run(h, t)).alreadyCompleted, true);
    for (const entries of [[other], [legacy, legacy], [{ ...legacy, amount: 0.02 }, other]]) {
      const bad = fixture();
      bad.set("planit", PLANNER, { December: entries });
      const before = clone([...bad.data]);
      await assert.rejects(op.run(bad, t), /changed or conflicts/);
      assert.deepEqual(clone([...bad.data]), before);
    }
  });

  test(`${op.name}: missing or conflicting UI identities are rejected before writes`, async () => {
    for (const t of [undefined, {}, { ...target(), itemId: "other" }, { ...target(), purchaseId: "other" }, { ...target(), item: null }]) {
      const h = fixture();
      const run = op.name === "create"
        ? h.api.createPlannerPurchaseExpense(input, t)
        : h.api.verifySpendItPurchaseExpense("manual", t);
      await assert.rejects(run, /target is required|identity conflicts/);
      assert.equal(h.transactions.length, 0);
    }
  });

  test(`${op.name}: malformed source values are never treated as empty`, async () => {
    for (const [app, key] of [["spendit", ACCOUNTS], ["spendit", RECORDS], ["planit", HISTORY], ["planit", WISHLIST], ["planit", PLANNER]]) {
      for (const raw of ["{broken", "", "null", "false", '"text"', key === PLANNER ? "[]" : "{}"] ) {
        const h = fixture();
        h.setRaw(app, key, raw);
        const before = clone([...h.data]);
        await assert.rejects(op.run(h), /Could not read current/);
        assert.deepEqual(clone([...h.data]), before);
        assert.equal(h.applied.length, 0);
      }
    }
  });

  test(`${op.name}: retry callback uses fresh state and preserves other-tab additions`, async () => {
    const h = fixture();
    h.retryHook = () => {
      h.set("planit", PLANNER, { December: [other, item, { id: "new" }], January: [] });
      h.set("spendit", RECORDS, [manual, { ...manual, id: "new-record" }]);
    };
    await op.run(h);
    assert.equal(h.transactions[0].attempts.length, 2);
    assert.deepEqual(h.get("planit", PLANNER).December, [other, { id: "new" }]);
    assert.ok(h.get("spendit", RECORDS).some(record => record.id === "new-record"));
  });

  test(`${op.name}: changed target on transaction retry aborts the whole purchase`, async () => {
    const h = fixture();
    h.retryHook = () => h.set("planit", PLANNER, { December: [{ ...item, label: "Other tab edit" }, other] });
    await assert.rejects(op.run(h), /changed or conflicts/);
    assert.deepEqual(h.get("spendit", RECORDS), [manual]);
    assert.deepEqual(h.get("planit", HISTORY), []);
    assert.equal(h.local.size, 0);
  });

  test(`${op.name}: completed history cannot authorize a different operation or missing expense`, async () => {
    for (const mutate of [
      h => h.set("planit", HISTORY, [{ ...h.get("planit", HISTORY)[0], plannerEntryId: "other" }]),
      h => h.set("planit", HISTORY, [{ ...h.get("planit", HISTORY)[0], plannerPurchaseTarget: undefined }]),
      h => h.set("planit", HISTORY, [{ ...h.get("planit", HISTORY)[0], spendItRecordId: "different" }]),
      h => h.set("planit", PLANNER, { December: [item] }),
      h => h.set("spendit", RECORDS, []),
      h => h.set("spendit", ACCOUNTS, []),
      h => h.set("planit", WISHLIST, [{ ...h.get("planit", WISHLIST)[0], plannerEntryId: "new-plan" }]),
      h => h.set("planit", WISHLIST, [{ ...h.get("planit", WISHLIST)[0], status: "wishlist" }]),
      h => h.set("planit", PLANNER, { December: [{ id: "new-plan", wishlistId: "w1" }] }),
      h => h.set("planit", HISTORY, [...h.get("planit", HISTORY), { id: "elsewhere", spendItRecordId: h.get("planit", HISTORY)[0].spendItRecordId }])
    ]) {
      const h = fixture();
      await op.run(h);
      mutate(h);
      const before = clone([...h.data]);
      await assert.rejects(op.run(h), /changed or conflicts/);
      assert.deepEqual(clone([...h.data]), before);
    }
  });

  for (const backToA of [false, true]) {
    for (const phase of ["beforeBuild", "afterCommit"]) {
      test(`${op.name}: auth ${backToA ? "A -> signed out -> A" : "A -> B"} at ${phase} never applies stale results`, async () => {
        const h = fixture();
        const gate = deferred(), started = deferred();
        h[phase] = async () => { started.resolve(); await gate.promise; };
        const pending = op.run(h);
        const rejected = assert.rejects(pending, /signed-in account changed/);
        await started.promise;
        if (backToA) { h.auth(null); h.auth("A"); } else h.auth("B");
        gate.resolve();
        await rejected;
        assert.equal(h.applied.length, 0);
        assert.equal(h.local.size, 0);
        assert.equal(h.events.length, 0);
        assert.equal(h.transactions[0].committed, phase === "afterCommit");
        assert.deepEqual(h.get("spendit", RECORDS, "B"), [manual]);
      });
    }
  }

  test(`${op.name}: failed local refresh can recover a committed purchase`, async () => {
    const h = fixture();
    h.applyHook = () => false;
    await assert.rejects(op.run(h), /purchase was saved/);
    assert.equal(h.local.size, 0);
    assert.equal(h.events.length, 0);
    h.applyHook = null;
    assert.equal((await op.run(h)).alreadyCompleted, true);
    assert.equal(h.get("spendit", RECORDS).length, op.count);
  });

  test(`${op.name}: cloud readiness is checked before the transaction`, async () => {
    const h = fixture();
    h.ready = false;
    await assert.rejects(op.run(h), /cloud data is not ready/);
    assert.equal(h.transactions.length, 0);
  });

  test(`${op.name}: operation snapshots cannot be changed while awaiting the transaction`, async () => {
    const h = fixture();
    const t = target();
    const gate = deferred(), started = deferred();
    h.beforeBuild = async () => { started.resolve(); await gate.promise; };
    const pending = op.run(h, t);
    await started.promise;
    t.item.label = "Changed after submit";
    t.purchaseId = "different";
    gate.resolve();
    const result = await pending;
    assert.equal(result.purchasedItem.name, item.label);
    assert.equal(result.purchasedItem.id, "w1");
  });

  test(`${op.name}: an expense linked by another purchase is rejected transactionally`, async () => {
    const h = fixture();
    const id = op.name === "create" ? "planner_purchase_w1" : "manual";
    h.set("planit", HISTORY, [{ id: "past-purchase", spendItRecordId: id }]);
    const before = clone([...h.data]);
    await assert.rejects(op.run(h), /changed or conflicts/);
    assert.deepEqual(clone([...h.data]), before);
    assert.equal(h.applied.length, 0);
  });
}

test("two different Planner purchases cannot link the same expense concurrently", async () => {
  const h = fixture();
  const second = { month: "December", index: 1, itemId: "p2", item: other, purchaseId: "p2" };
  const results = await Promise.allSettled([
    h.api.verifySpendItPurchaseExpense("manual", target()),
    h.api.verifySpendItPurchaseExpense("manual", second)
  ]);
  assert.deepEqual(results.map(result => result.status).sort(), ["fulfilled", "rejected"]);
  assert.equal(h.get("planit", HISTORY).length, 1);
  assert.equal(h.get("planit", PLANNER).December.length, 1);
  assert.deepEqual(h.get("spendit", RECORDS), [manual]);
});

test("existing expense validation checks fresh ownership, account, amount and unique IDs", async () => {
  for (const records of [
    [{ ...manual, source: "earnit" }], [{ ...manual, source: "transfer-fee" }],
    [{ ...manual, type: "income" }], [{ ...manual, transferRecordId: "transfer" }],
    [{ ...manual, transferFeeRecordId: "fee" }], [{ ...manual, earnItEntryId: "income" }],
    [{ ...manual, accountId: "missing" }], [{ ...manual, amount: -1 }], [manual, manual], []
  ]) {
    const h = fixture();
    h.set("spendit", RECORDS, records);
    const before = clone([...h.data]);
    await assert.rejects(h.api.verifySpendItPurchaseExpense("manual", target()), /no longer available/);
    assert.deepEqual(clone([...h.data]), before);
  }
});

test("new deterministic expense IDs never overwrite or adopt an unproven record", async () => {
  const h = fixture();
  const result = await h.api.createPlannerPurchaseExpense(input, target());
  const otherSession = fixture();
  otherSession.set("spendit", RECORDS, [{ ...manual, id: result.recordId }, manual]);
  const before = clone([...otherSession.data]);
  await assert.rejects(otherSession.api.createPlannerPurchaseExpense(input, target()), /changed or conflicts/);
  assert.deepEqual(clone([...otherSession.data]), before);
});

test("create validates expense fields without writing any purchase data", async () => {
  for (const patch of [{ amount: 0 }, { amount: Infinity }, { accountId: "missing" }, { description: " " }, { date: "2026-02-30" }, { time: "24:00" }, { category: "Income" }, { category: "bad" }, { subcategory: "bad" }]) {
    const h = fixture();
    const before = clone([...h.data]);
    await assert.rejects(h.api.createPlannerPurchaseExpense({ ...input, ...patch }, target()));
    assert.deepEqual(clone([...h.data]), before);
  }
});

test("conflicting or missing Wishlist links never partially complete a purchase", async () => {
  for (const wishlist of [[], [{ id: "w1", plannerEntryId: "different" }], [{ id: "w1", plannedMonth: "January" }], [{ id: "w1", status: "purchased" }], [{ id: "w1" }, { id: "w1" }]]) {
    const h = fixture();
    h.set("planit", WISHLIST, wishlist);
    const before = clone([...h.data]);
    await assert.rejects(h.api.createPlannerPurchaseExpense(input, target()), /changed or conflicts/);
    assert.deepEqual(clone([...h.data]), before);
  }
});

test("load context excludes linked/non-normal expenses and detects auth epoch changes after awaits", async () => {
  const h = fixture();
  h.set("spendit", RECORDS, [manual, { ...manual, id: "linked" }, { ...manual, id: "fee", source: "transfer-fee" }, { ...manual, id: "orphan", accountId: "missing" }]);
  h.set("planit", HISTORY, [{ id: "past", spendItRecordId: "linked" }]);
  assert.deepEqual(clone((await h.api.loadSpendItPurchaseContext()).eligibleExpenses), [manual]);
  for (const backToA of [false, true]) {
    h.auth("A");
    const gate = deferred(), started = deferred();
    h.loadHook = async () => { started.resolve(); await gate.promise; };
    const pending = h.api.loadSpendItPurchaseContext();
    const rejected = assert.rejects(pending, /signed-in account changed/);
    await started.promise;
    if (backToA) { h.auth(null); h.auth("A"); } else h.auth("B");
    gate.resolve();
    await rejected;
  }
  assert.equal(h.transactions.length, 0);
  assert.equal(h.local.size, 0);
});

test("signed-out and unready context reads fail before loading app data", async () => {
  const h = fixture();
  h.auth(null);
  await assert.rejects(h.api.loadSpendItPurchaseContext(), /Sign in/);
  h.auth("A");
  h.ready = false;
  await assert.rejects(h.api.loadSpendItPurchaseContext(), /cloud data is not ready/);
  assert.equal(h.loads.length, 0);
});

test("malformed app storage containers and empty account identities cannot authorize writes", async () => {
  for (const op of operations) {
    for (const storage of [false, "unreadable", []]) {
      const h = fixture();
      h.data.get("A:spendit").storage = storage;
      const before = clone([...h.data]);
      await assert.rejects(op.run(h), /Could not read current purchase storage/);
      assert.deepEqual(clone([...h.data]), before);
    }
  }
  const h = fixture();
  h.set("spendit", ACCOUNTS, [{}]);
  h.set("spendit", RECORDS, [{ ...manual, accountId: "" }]);
  await assert.rejects(h.api.verifySpendItPurchaseExpense("manual", target()), /no longer available/);
  assert.deepEqual(h.get("planit", HISTORY), []);
});
