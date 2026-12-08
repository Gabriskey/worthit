const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");

const ACCOUNTS = "expensepath-accounts-v1";
const RECORDS = "expensepath-records-v1";
const entry = {
  id: "e1", spendItAccountId: "a1", salary: 0.01,
  job: "Test income", date: "2026-12-08", paidTime: "09:00"
};
const owned = {
  id: "earnit_e1", source: "earnit", earnItEntryId: "e1",
  type: "income", accountId: "a1", amount: 0.01,
  description: "Old company", createdAt: 123
};
const manual = { id: "manual", type: "expense", accountId: "a1", amount: 0.02 };
const unrelated = { ...owned, id: "other", earnItEntryId: "e2" };
const clone = value => JSON.parse(JSON.stringify(value));

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

// Only the bridge runs in this VM. Auth, DOM and database are in-memory fakes;
// no Firebase imports, localStorage, real accounts or network are available.
function fixture() {
  let authCallback;
  const data = new Map();
  const loads = [], saves = [], errors = [];
  const select = {
    value: "", disabled: true, options: [], renders: 0,
    set innerHTML(value) { this.options = []; this.value = ""; this.renders++; },
    appendChild(option) { this.options.push(option); }
  };
  const h = {
    data, loads, saves, errors, select,
    raw(uid, key) { return data.has(`${uid}:${key}`) ? data.get(`${uid}:${key}`) : null; },
    setRaw(uid, key, value) { data.set(`${uid}:${key}`, value); },
    set(uid, key, value) { h.setRaw(uid, key, JSON.stringify(value)); },
    records(uid = "A") { return JSON.parse(h.raw(uid, RECORDS)); },
    auth(uid) { return authCallback(uid ? { uid } : null); }
  };
  const context = vm.createContext({
    window: {},
    document: {
      getElementById: id => id === "spendItAccountSelect" ? select : null,
      createElement: () => ({ value: "", textContent: "" })
    },
    console: { error: (...args) => errors.push(args) },
    watchAuthState(callback) { authCallback = callback; },
    async loadUserStorageKey(uid, app, key) {
      assert.equal(app, "spendit");
      loads.push({ uid, key });
      const raw = h.raw(uid, key);
      if (h.loadHook) await h.loadHook({ uid, key, raw });
      return raw;
    },
    async saveUserStorageKey(uid, app, key, value, options) {
      assert.equal(app, "spendit");
      assert.ok(options && Object.hasOwn(options, "expectedValue"), "explicit CAS baseline required");
      assert.equal(typeof options.isCurrentSession, "function", "session guard required");
      if (!options.isCurrentSession()) {
        throw new Error("Your signed-in account changed. Please reload before saving.");
      }
      const call = { uid, key, value, options };
      saves.push(call);
      if (h.saveHook) await h.saveHook(call);
      if (!options.isCurrentSession()) {
        throw new Error("Your signed-in account changed. Please reload before saving.");
      }
      // Synthetic CAS only: the parent tests the real database transaction.
      if (JSON.stringify(h.raw(uid, key)) !== JSON.stringify(options.expectedValue)) {
        throw new Error("Storage conflict. Reload and try again.");
      }
      h.setRaw(uid, key, value);
    }
  });
  const source = fs.readFileSync(path.join(__dirname, "../public/js/earnit-spendit-bridge.js"), "utf8")
    .replace(/^import[\s\S]*?from "[^"\n]+";\r?\n/gm, "");
  vm.runInContext(source, context);
  h.api = context.window;
  for (const uid of ["A", "B"]) {
    h.set(uid, ACCOUNTS, []);
    h.set(uid, RECORDS, [owned, manual, unrelated]);
    h.set(uid, "expensepath-ui-v1", { untouched: uid });
  }
  return h;
}

const operations = [
  { name: "sync", key: RECORDS, run: h => h.api.syncEarnItEntryToSpendIt({ ...entry }) },
  { name: "rename", key: RECORDS, run: h => h.api.renameEarnItCompanyInSpendIt([entry], "New company") },
  { name: "delete", key: RECORDS, run: h => h.api.deleteEarnItEntryFromSpendIt(entry) },
  { name: "bulk delete", key: RECORDS, run: h => h.api.deleteAllEarnItEntriesFromSpendIt([entry]) },
  { name: "create account", key: ACCOUNTS, run: h => h.api.createSpendItAccountForEarnIt({ name: "Temporary", initial: 0.01 }) }
];

async function changeAuth(h, backToA) {
  if (backToA) {
    await h.auth(null);
    await h.auth("A");
  } else {
    await h.auth("B");
  }
}

for (const op of operations) {
  for (const backToA of [false, true]) {
    const transition = backToA ? "A -> signed out -> A" : "A -> B";
    test(`${op.name}: ${transition} during read cancels with zero writes`, async () => {
      const h = fixture();
      await h.auth("A");
      const before = new Map(h.data);
      const gate = deferred(), started = deferred();
      let pause = true;
      h.loadHook = async ({ key }) => {
        if (key === op.key && pause) {
          pause = false;
          started.resolve();
          await gate.promise;
        }
      };
      const pending = op.run(h);
      const rejected = assert.rejects(pending, /signed-in account changed/);
      await started.promise;
      await changeAuth(h, backToA);
      const renders = h.select.renders;
      gate.resolve();
      await rejected;
      assert.equal(h.saves.length, 0);
      assert.deepEqual(h.data, before);
      assert.equal(h.select.renders, renders);
      assert.equal(h.errors.length, 0);
    });

    test(`${op.name}: ${transition} invalidates the save callback and prevents commit`, async () => {
      const h = fixture();
      await h.auth("A");
      const before = new Map(h.data);
      const gate = deferred(), started = deferred();
      h.saveHook = async () => { started.resolve(); await gate.promise; };
      const pending = op.run(h);
      const rejected = assert.rejects(pending, /signed-in account changed/);
      await started.promise;
      const { isCurrentSession } = h.saves[0].options;
      assert.equal(isCurrentSession(), true);
      if (backToA) {
        await h.auth(null);
        assert.equal(isCurrentSession(), false);
        await h.auth("A");
      } else {
        await h.auth("B");
      }
      assert.equal(isCurrentSession(), false);
      const renders = h.select.renders;
      gate.resolve();
      await rejected;
      assert.equal(h.saves.length, 1);
      assert.equal(h.saves[0].uid, "A");
      assert.deepEqual(h.data, before);
      assert.equal(h.select.renders, renders);
      assert.deepEqual(clone(h.api.getSpendItAccountsForEarnIt()), []);
    });
  }

  test(`${op.name}: malformed or non-array source causes zero writes`, async () => {
    for (const raw of ["{broken", "", "{}", "null", "false", "0", '"text"', {}, false, 0]) {
      const h = fixture();
      await h.auth("A");
      h.setRaw("A", op.key, raw);
      await assert.rejects(op.run(h), /Could not verify the current Spending/);
      assert.equal(h.saves.length, 0);
      assert.equal(h.raw("A", op.key), raw);
    }
  });

  test(`${op.name}: every save receives the exact, unchanged raw CAS baseline`, async () => {
    for (const nativeArray of [false, true]) {
      const h = fixture();
      await h.auth("A");
      const initial = op.key === ACCOUNTS ? [] : [owned, manual, unrelated];
      const raw = nativeArray ? clone(initial) : JSON.stringify(initial);
      h.setRaw("A", op.key, raw);
      await op.run(h);
      assert.equal(h.saves.length, 1);
      assert.equal(h.saves[0].options.expectedValue, raw);
      if (nativeArray) assert.deepEqual(raw, initial);
      assert.equal(h.raw("A", "expensepath-ui-v1"), '{"untouched":"A"}');
    }
  });

  test(`${op.name}: missing and null arrays are allowed and passed unchanged to CAS`, async () => {
    for (const raw of [null, undefined]) {
      const h = fixture();
      await h.auth("A");
      h.setRaw("A", op.key, raw);
      await op.run(h);
      if (op.name === "sync" || op.name === "create account") {
        assert.equal(h.saves.length, 1);
        assert.equal(h.saves[0].options.expectedValue, raw);
      } else {
        assert.equal(h.saves.length, 0);
      }
    }
  });

  test(`${op.name}: CAS conflict is surfaced without overwriting the newer list`, async () => {
    const h = fixture();
    await h.auth("A");
    const newer = op.key === ACCOUNTS ? [{ id: "new", name: "Other tab" }] : [owned, manual, unrelated, { id: "new", amount: 0.03 }];
    h.saveHook = () => h.set("A", op.key, newer);
    await assert.rejects(op.run(h), /Storage conflict/);
    assert.deepEqual(JSON.parse(h.raw("A", op.key)), newer);
    assert.deepEqual(clone(h.api.getSpendItAccountsForEarnIt()), []);
  });
}

for (const op of operations.filter(op => op.key === RECORDS)) {
  test(`${op.name}: conflicting explicit and generated IDs never modify manual or other entries`, async () => {
    for (const explicit of [false, true]) {
      for (const metadata of [{}, { source: "earnit" }, { source: "earnit", earnItEntryId: "other" }, { source: "manual", earnItEntryId: "e1" }]) {
        const h = fixture();
        await h.auth("A");
        const conflict = { ...manual, id: explicit ? "manual" : "earnit_e1", ...metadata };
        // Include a valid ownership match too: it must not hide the bad ID.
        const records = [conflict, { ...owned, id: "valid-old-id" }, unrelated];
        h.set("A", RECORDS, records);
        const linkedEntry = { ...entry, ...(explicit ? { spendItRecordId: "manual" } : {}) };
        const calls = {
          sync: () => h.api.syncEarnItEntryToSpendIt(linkedEntry),
          rename: () => h.api.renameEarnItCompanyInSpendIt([linkedEntry], "New company"),
          delete: () => h.api.deleteEarnItEntryFromSpendIt(linkedEntry),
          "bulk delete": () => h.api.deleteAllEarnItEntriesFromSpendIt([linkedEntry])
        };
        await assert.rejects(calls[op.name](), /linked Spending record/);
        assert.equal(h.saves.length, 0);
        assert.deepEqual(h.records(), records);
      }
    }
  });
}

test("sync keeps an existing owned record ID, creation timestamp, count and tiny balances on retry/move", async () => {
  for (const link of [undefined, "old-link", "stable-existing-id"]) {
    const h = fixture();
    await h.auth("A");
    h.set("A", RECORDS, [{ ...owned, id: "stable-existing-id", custom: "keep" }, manual, unrelated]);
    const moved = { ...entry, salary: 0.03, spendItAccountId: "a2", spendItRecordId: link };
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await h.api.syncEarnItEntryToSpendIt(moved);
      assert.equal(result.id, "stable-existing-id");
      assert.equal(result.createdAt, 123);
      assert.equal(result.custom, "keep");
      const records = h.records();
      assert.equal(records.length, 3);
      assert.deepEqual(records.slice(1), [manual, unrelated]);
      const balance = accountId => records.filter(r => r.accountId === accountId)
        .reduce((sum, r) => sum + Math.round(r.amount * 100) * (r.type === "income" ? 1 : -1), 0);
      assert.equal(balance("a1"), -1);
      assert.equal(balance("a2"), 3);
    }
  }
});

test("creation retries reuse one deterministic linked record; deletion retries are no-ops", async () => {
  const h = fixture();
  await h.auth("A");
  h.set("A", RECORDS, [manual, unrelated]);
  const first = await h.api.syncEarnItEntryToSpendIt(entry);
  const retry = await h.api.syncEarnItEntryToSpendIt(entry);
  assert.equal(first.id, "earnit_e1");
  assert.equal(retry.id, first.id);
  assert.equal(h.records().length, 3);
  assert.equal(await h.api.deleteEarnItEntryFromSpendIt(entry), true);
  const saves = h.saves.length;
  assert.equal(await h.api.deleteEarnItEntryFromSpendIt(entry), false);
  assert.equal(h.saves.length, saves);
  assert.deepEqual(h.records(), [manual, unrelated]);
});

test("bulk rename/delete require entry ownership, preserve unrelated entries and are retry safe", async () => {
  const h = fixture();
  await h.auth("A");
  const secondEntry = { ...entry, id: "e3" };
  const second = { ...owned, id: "old-e3-id", earnItEntryId: "e3" };
  const unverified = { id: "legacy", source: "earnit", description: "Keep" };
  h.set("A", RECORDS, [owned, manual, unrelated, second, unverified, null]);
  assert.equal(await h.api.renameEarnItCompanyInSpendIt([entry, secondEntry], "New company"), 2);
  const renamed = h.records();
  assert.equal(renamed.length, 6);
  assert.equal(renamed[0].description, "New company");
  assert.equal(renamed[3].description, "New company");
  assert.deepEqual([renamed[1], renamed[2], renamed[4], renamed[5]], [manual, unrelated, unverified, null]);
  assert.equal(await h.api.renameEarnItCompanyInSpendIt([entry, secondEntry], "New company"), 0);
  assert.equal(await h.api.deleteAllEarnItEntriesFromSpendIt([entry, secondEntry, null, {}]), 2);
  assert.deepEqual(h.records(), [manual, unrelated, unverified, null]);
  const saves = h.saves.length;
  assert.equal(await h.api.deleteAllEarnItEntriesFromSpendIt([entry, secondEntry]), 0);
  assert.equal(h.saves.length, saves);
});

test("account creation retry returns the existing account without another write", async () => {
  const h = fixture();
  await h.auth("A");
  const first = await h.api.createSpendItAccountForEarnIt({ name: "Temporary", initial: 0.01 });
  const second = await h.api.createSpendItAccountForEarnIt({ name: "Temporary", initial: 0.01 });
  assert.equal(second.id, first.id);
  assert.equal(h.saves.length, 1);
  assert.equal(JSON.parse(h.raw("A", ACCOUNTS)).length, 1);
});

for (const backToA of [false, true]) {
  for (const fail of [false, true]) {
    test(`stale account auth reload cannot render or log after ${backToA ? "A -> out -> A" : "A -> B"} (${fail ? "failure" : "success"})`, async () => {
      const h = fixture();
      h.set("A", ACCOUNTS, [{ id: "old-a", name: "Old A" }]);
      h.set("B", ACCOUNTS, [{ id: "b", name: "B" }]);
      const gate = deferred();
      let pause = true;
      h.loadHook = async () => { if (pause) { pause = false; await gate.promise; } };
      const oldReload = h.auth("A");
      if (backToA) h.set("A", ACCOUNTS, [{ id: "new-a", name: "New A session" }]);
      await changeAuth(h, backToA);
      const expected = backToA ? "new-a" : "b";
      const renders = h.select.renders;
      if (fail) gate.reject(new Error("Obsolete load failed"));
      else gate.resolve();
      await oldReload;
      assert.equal(h.api.getSpendItAccountsForEarnIt()[0].id, expected);
      assert.equal(h.select.options[1].value, expected);
      assert.equal(h.select.renders, renders);
      assert.equal(h.errors.length, 0);
    });
  }
}

test("sign-out immediately clears account choices and ignores an outstanding reload", async () => {
  const h = fixture();
  h.set("A", ACCOUNTS, [{ id: "a", name: "A" }]);
  await h.auth("A");
  const gate = deferred();
  h.loadHook = () => gate.promise;
  const reload = h.auth("A");
  await h.auth(null);
  assert.deepEqual(clone(h.api.getSpendItAccountsForEarnIt()), []);
  assert.equal(h.select.disabled, true);
  gate.resolve();
  await reload;
  assert.deepEqual(clone(h.api.getSpendItAccountsForEarnIt()), []);
  for (const op of operations) await assert.rejects(op.run(h), /[Ss]ign/);
  assert.equal(h.saves.length, 0);
});

test("a delayed auth account list cannot replace a newly created account in the same session", async () => {
  const h = fixture();
  const gate = deferred();
  let pause = true;
  h.loadHook = async () => { if (pause) { pause = false; await gate.promise; } };
  const reload = h.auth("A");
  const created = await h.api.createSpendItAccountForEarnIt({ name: "Temporary" });
  const renders = h.select.renders;
  gate.resolve();
  await reload;
  assert.equal(h.api.getSpendItAccountsForEarnIt()[0].id, created.id);
  assert.equal(h.select.options[1].value, created.id);
  assert.equal(h.select.renders, renders);
});
