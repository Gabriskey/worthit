const assert = require("node:assert/strict")
const {
  calculateNetWorth
} = require("../public/js/networth-calculator.js")
const {
  MANILA_TIME_ZONE,
  getManilaDate,
  isEligibleSnapshotDate,
  isNetWorthSourceChange,
  buildSnapshot,
  captureNetWorthSnapshot,
  initializeNetWorthHistoryCapture
} = require("../public/js/networth-history.js")

function appState(storage) {
  return { storage }
}

function createSnapshotWriter(initial = {}) {
  const snapshots = new Map(Object.entries(initial))
  let timestampCount = 0
  let transaction = Promise.resolve()

  return {
    snapshots,
    refresh(userId, date, buildSnapshot, states) {
      const run = transaction.then(async () => {
        const outcome = await buildSnapshot(
          states.spendit ?? null,
          states.planit ?? null
        )

        if (!outcome) {
          return { status: "skipped" }
        }

        const key = `${userId}/${date}`
        const existing = snapshots.get(key)
        timestampCount += 1
        const serverTime = `SERVER_TIMESTAMP_${timestampCount}`

        if (existing) {
          snapshots.set(key, {
            ...existing,
            netWorth: outcome.snapshot.netWorth,
            totalAccountBalances: outcome.snapshot.totalAccountBalances,
            remainingLiabilities: outcome.snapshot.remainingLiabilities,
            updatedAt: serverTime
          })
          return { status: "updated", ...outcome }
        }

        snapshots.set(key, {
          ...outcome.snapshot,
          capturedAt: serverTime,
          updatedAt: serverTime
        })
        return { status: "created", ...outcome }
      })

      transaction = run.catch(() => {})
      return run
    }
  }
}

function capture({
  userId = "user",
  asOfDate = "2026-09-15",
  currentDate = asOfDate,
  states,
  writer
}) {
  return captureNetWorthSnapshot({
    userId,
    asOfDate,
    currentDate,
    refreshUserNetWorthSnapshot: (id, date, buildSnapshot) =>
      writer.refresh(id, date, buildSnapshot, states),
    calculateNetWorth
  })
}

async function verifyInvalidSources() {
  const sourceKeys = [
    ["spendit", "expensepath-accounts-v1", []],
    ["spendit", "expensepath-records-v1", []],
    ["planit", "financePlanner", {}],
    ["planit", "worthitPayoffs", []]
  ]

  async function rejectsWithoutWriting(states) {
    for (const initial of [{}, {
      "user/2026-09-15": { netWorth: 123, capturedAt: "original", updatedAt: "original" },
      "user/2026-09-01": { netWorth: 456 }
    }]) {
      const writer = createSnapshotWriter(initial)
      const before = [...writer.snapshots]
      let calculations = 0

      await assert.rejects(captureNetWorthSnapshot({
        userId: "user",
        asOfDate: "2026-09-15",
        currentDate: "2026-09-15",
        refreshUserNetWorthSnapshot: (id, date, build) =>
          writer.refresh(id, date, build, states),
        calculateNetWorth(input) {
          calculations += 1
          return calculateNetWorth(input)
        }
      }), /must|invalid/)
      assert.equal(calculations, 0, "invalid sources must fail before calculation")
      assert.deepEqual([...writer.snapshots], before, "invalid sources must never write")
    }
  }

  for (const [app, key, empty] of sourceKeys) {
    const wrongShape = Array.isArray(empty) ? {} : []
    for (const value of ["{broken", "", "undefined", 7, false,
      wrongShape, JSON.stringify(wrongShape), '"wrong"', "true", "42"]) {
      await rejectsWithoutWriting({ [app]: appState({ [key]: value }) })
    }

    for (const value of [undefined, null, "null", empty, JSON.stringify(empty)]) {
      const writer = createSnapshotWriter()
      const outcome = await capture({ states: { [app]: appState({ [key]: value }) }, writer })
      assert.equal(outcome.status, "created")
      assert.equal(outcome.snapshot.netWorth, 0)
    }
  }

  for (const app of ["spendit", "planit"]) {
    for (const value of [false, 1, "bad", [], { storage: false }, { storage: [] }]) {
      await rejectsWithoutWriting({ [app]: value })
    }
  }

  for (const [app, key] of sourceKeys) {
    for (const entry of [null, false, 1, "bad", []]) {
      const value = key === "financePlanner" ? { September: [entry] } : [entry]
      await rejectsWithoutWriting({ [app]: appState({ [key]: value }) })
      await rejectsWithoutWriting({ [app]: appState({ [key]: JSON.stringify(value) }) })
    }
  }

  for (const entries of [null, false, {}, "bad", 1]) {
    await rejectsWithoutWriting({ planit: appState({ financePlanner: { September: entries } }) })
  }

  const numericFields = [
    ["spendit", "expensepath-accounts-v1", "initial"],
    ["spendit", "expensepath-records-v1", "amount"],
    ...["amount", "installmentTotal"].map(key => ["planit", "financePlanner", key]),
    ...["total", "paid", "monthly", "dueDay", "entryCount"]
      .map(key => ["planit", "worthitPayoffs", key])
  ]
  for (const [app, key, field] of numericFields) {
    for (const amount of [NaN, Infinity, -Infinity, "NaN", "Infinity", "1e309",
      "bad", "1.2.3", "", " ", null, undefined, false, true, [], [1], {}]) {
      const entry = { type: "income", label: "Loan", [field]: amount }
      const value = key === "financePlanner" ? { September: [entry] } : [entry]
      await rejectsWithoutWriting({ [app]: appState({ [key]: value }) })
    }
  }

  for (const record of [{ type: "unknown", amount: 1 }, { amount: 1 },
    { type: "income", accountId: {}, amount: 1 }]) {
    await rejectsWithoutWriting({ spendit: appState({ "expensepath-records-v1": [record] }) })
  }
  await rejectsWithoutWriting({ planit: appState({ worthitPayoffs: [{ name: false }] }) })
  await rejectsWithoutWriting({ planit: appState({ financePlanner: { September: [{ label: {} }] } }) })

  const numericStrings = await capture({
    states: {
      spendit: appState({
        "expensepath-accounts-v1": [{ id: "cash", initial: "100.50" }],
        "expensepath-records-v1": [{ type: "income", accountId: "cash", amount: "2" }]
      }),
      planit: appState({ worthitPayoffs: [{ total: "10", paid: "1" }] })
    },
    writer: createSnapshotWriter()
  })
  assert.equal(numericStrings.snapshot.netWorth, 93.5)

  for (const initial of [Number.MAX_VALUE, 1e308]) {
    const writer = createSnapshotWriter()
    await assert.rejects(capture({
      states: { spendit: appState({ "expensepath-accounts-v1": [
        { initial }, { initial }
      ] }) },
      writer
    }), /finite/)
    assert.equal(writer.snapshots.size, 0)
  }

  for (const field of ["netWorth", "totalAccountBalances", "remainingLiabilities"]) {
    for (const value of [NaN, Infinity, -Infinity, null, "bad", undefined]) {
      assert.throws(() => buildSnapshot({
        netWorth: 0, totalAccountBalances: 0, remainingLiabilities: 0, [field]: value
      }, "2026-09-15"), /finite/)
    }
  }
}

function eventFixture() {
  const listeners = new Map()
  return {
    dispatched: [],
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, [])
      listeners.get(type).push(handler)
    },
    dispatchEvent(event) {
      this.dispatched.push(event.type)
    },
    async emit(type, detail) {
      await Promise.all((listeners.get(type) || []).map(handler => handler({ detail })))
    }
  }
}

function historyFixture() {
  let authCallback
  const fixture = {
    date: "2026-09-15",
    states: { spendit: appState({ "expensepath-accounts-v1": [{ id: "cash", initial: 1 }] }) },
    writer: createSnapshotWriter(),
    calls: [],
    errors: [],
    events: eventFixture(),
    signIn: user => authCallback(user),
    save(userId = "user", appName = "spendit", storageKey = "expensepath-accounts-v1") {
      return this.events.emit("worthit:cloud-storage-saved", { userId, appName, storageKey })
    }
  }
  fixture.events.document = { ...eventFixture(), visibilityState: "visible" }

  initializeNetWorthHistoryCapture({
    watchAuthState(callback) { authCallback = callback },
    async refreshUserNetWorthSnapshot(id, date, build) {
      fixture.calls.push(`${id}/${date}`)
      await fixture.beforeRead?.()
      if (fixture.failure) throw fixture.failure
      const outcome = await fixture.writer.refresh(id, date, build, fixture.states)
      await fixture.afterWrite?.()
      return outcome
    },
    calculateNetWorth,
    eventTarget: fixture.events,
    getCurrentDate: () => fixture.date,
    onError: error => fixture.errors.push(error)
  })
  return fixture
}

function deferred() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

async function verifyCaptureLifecycle() {
  const fixture = historyFixture()
  fixture.date = "2026-09-14"
  await fixture.signIn({ uid: "user" })
  await fixture.events.emit("focus")
  assert.equal(fixture.calls.length, 0)

  fixture.date = "2026-09-15"
  fixture.failure = new Error("offline")
  await fixture.events.emit("focus")
  assert.equal(fixture.calls.length, 1)
  assert.equal(fixture.errors.length, 1)
  assert.equal(fixture.writer.snapshots.size, 0)

  fixture.failure = null
  await fixture.signIn({ uid: "user" })
  assert.equal(fixture.writer.snapshots.get("user/2026-09-15").netWorth, 1)
  await fixture.signIn({ uid: "user" })
  await fixture.events.emit("focus")
  await fixture.events.document.emit("visibilitychange")
  assert.equal(fixture.calls.length, 2, "success suppresses repeated opens for this user/date")

  fixture.states.spendit.storage["expensepath-accounts-v1"] = [{ id: "cash", initial: 2 }]
  await fixture.save("other")
  await fixture.save("user", "planit", "wishlistItems")
  assert.equal(fixture.calls.length, 2)
  await fixture.save()
  assert.equal(fixture.writer.snapshots.size, 1)
  assert.equal(fixture.writer.snapshots.get("user/2026-09-15").netWorth, 2)

  fixture.failure = new Error("refresh failed")
  await fixture.save()
  fixture.failure = null
  await fixture.events.emit("focus")
  assert.equal(fixture.calls.length, 5, "failed forced refresh must remain retryable")

  fixture.date = "2026-09-16"
  await fixture.save()
  await fixture.events.emit("focus")
  assert.equal(fixture.calls.length, 5)
  fixture.date = "2026-10-01"
  fixture.events.document.visibilityState = "hidden"
  await fixture.events.document.emit("visibilitychange")
  assert.equal(fixture.calls.length, 5)
  fixture.events.document.visibilityState = "visible"
  await fixture.events.document.emit("visibilitychange")
  assert.equal(fixture.writer.snapshots.size, 2)
  assert.equal(fixture.writer.snapshots.get("user/2026-09-15").netWorth, 2)
  fixture.date = "2026-11-15"
  await fixture.signIn({ uid: "user" })
  assert.equal(fixture.writer.snapshots.has("user/2026-10-15"), false, "never backfill")
  await fixture.signIn({ uid: "other" })
  assert.equal(fixture.writer.snapshots.has("other/2026-11-15"), true)

  const skipped = historyFixture()
  skipped.states = {}
  await skipped.signIn({ uid: "user" })
  skipped.states = { planit: appState({}) }
  await skipped.events.emit("focus")
  assert.equal(skipped.calls.length, 2, "skipped capture is retryable")
  assert.equal(skipped.writer.snapshots.size, 1)

  const invalid = historyFixture()
  invalid.states.spendit.storage["expensepath-accounts-v1"] = "bad JSON"
  await invalid.signIn({ uid: "user" })
  assert.equal(invalid.errors.length, 1)
  assert.equal(invalid.writer.snapshots.size, 0)
  invalid.states.spendit.storage["expensepath-accounts-v1"] = [{ initial: 1 }]
  await invalid.events.document.emit("visibilitychange")
  assert.equal(invalid.writer.snapshots.size, 1, "fixed sources can retry on visibility")

  const concurrent = historyFixture()
  const readGate = deferred()
  concurrent.beforeRead = () => readGate.promise
  const pending = concurrent.signIn({ uid: "user" })
  await Promise.all([
    concurrent.signIn({ uid: "user" }), concurrent.events.emit("focus"),
    concurrent.events.document.emit("visibilitychange")
  ])
  assert.equal(concurrent.calls.length, 1, "overlapping opens share one active attempt")
  await concurrent.save()
  await concurrent.save()
  assert.equal(concurrent.calls.length, 1)
  readGate.resolve()
  await pending
  assert.equal(concurrent.calls.length, 2, "concurrent saves coalesce into one subsequent refresh")
  assert.equal(concurrent.writer.snapshots.size, 1)

  const queuedSave = historyFixture()
  const saveGate = deferred()
  const firstWritten = deferred()
  queuedSave.afterWrite = () => { firstWritten.resolve(); return saveGate.promise }
  const queuedPending = queuedSave.signIn({ uid: "user" })
  await firstWritten.promise
  queuedSave.states.spendit.storage["expensepath-accounts-v1"] = [{ initial: 2 }]
  await queuedSave.save()
  saveGate.resolve()
  await queuedPending
  assert.equal(queuedSave.calls.length, 2)
  assert.equal(queuedSave.writer.snapshots.get("user/2026-09-15").netWorth, 2,
    "source saved after the active read is included by the queued refresh")

  const stale = historyFixture()
  const staleGate = deferred()
  stale.beforeRead = () => staleGate.promise
  const stalePending = stale.signIn({ uid: "user" })
  await stale.signIn(null)
  await stale.save()
  staleGate.resolve()
  await stalePending
  assert.equal(stale.writer.snapshots.size, 0, "sign-out before calculation prevents a write")
  assert.equal(stale.events.dispatched.length, 0)
  await stale.signIn({ uid: "user" })
  assert.equal(stale.writer.snapshots.size, 1)

  const switched = historyFixture()
  const switchGate = deferred()
  switched.beforeRead = () => switchGate.promise
  const oldUser = switched.signIn({ uid: "user" })
  const newUser = switched.signIn({ uid: "other" })
  await switched.save("user")
  switchGate.resolve()
  await Promise.all([oldUser, newUser])
  assert.equal(switched.writer.snapshots.has("user/2026-09-15"), false)
  assert.equal(switched.writer.snapshots.has("other/2026-09-15"), true)
  assert.equal(switched.events.dispatched.length, 1)

  const sameUser = historyFixture()
  const sameUserGate = deferred()
  sameUser.beforeRead = () => sameUserGate.promise
  const oldSession = sameUser.signIn({ uid: "user" })
  await sameUser.signIn(null)
  await sameUser.signIn({ uid: "user" })
  sameUserGate.resolve()
  await oldSession
  assert.equal(sameUser.calls.length, 2)
  assert.equal(sameUser.writer.snapshots.size, 1)
  assert.equal(sameUser.events.dispatched.length, 1, "only the new auth session reports success")

  const late = historyFixture()
  const writeGate = deferred()
  const written = deferred()
  late.afterWrite = () => { written.resolve(); return writeGate.promise }
  const latePending = late.signIn({ uid: "user" })
  await written.promise
  await late.signIn(null)
  writeGate.resolve()
  await latePending
  assert.equal(late.events.dispatched.length, 0, "stale completion must not dispatch refresh")
  await late.signIn({ uid: "user" })
  assert.equal(late.calls.length, 2, "stale completion must not mark capture successful")

  const staleFailure = historyFixture()
  await staleFailure.signIn({ uid: "user" })
  const failureGate = deferred()
  staleFailure.beforeRead = () => failureGate.promise
  staleFailure.failure = new Error("late failure")
  const failingSave = staleFailure.save()
  await staleFailure.signIn(null)
  failureGate.resolve()
  await failingSave
  assert.equal(staleFailure.errors.length, 0, "stale failures must not report to the new auth state")
  staleFailure.failure = null
  await staleFailure.signIn({ uid: "user" })
  assert.equal(staleFailure.calls.length, 3, "a stale failure still removes previous retry suppression")

  const midnight = historyFixture()
  const midnightGate = deferred()
  midnight.beforeRead = () => midnightGate.promise
  const midnightPending = midnight.signIn({ uid: "user" })
  midnight.date = "2026-09-16"
  midnightGate.resolve()
  await midnightPending
  assert.equal(midnight.writer.snapshots.size, 0, "late reads cannot write a past date")
}

async function main() {
  assert.equal(MANILA_TIME_ZONE, "Asia/Manila")
  assert.equal(getManilaDate(new Date("2026-09-14T16:00:00.000Z")), "2026-09-15")
  assert.equal(isEligibleSnapshotDate("2026-09-14"), false)
  assert.equal(isEligibleSnapshotDate("2026-09-15"), true)
  assert.equal(isEligibleSnapshotDate("2026-10-01"), true)
  assert.equal(isEligibleSnapshotDate("2026-10-15"), true)
  assert.equal(isEligibleSnapshotDate("2026-10-16"), false)
  assert.equal(isEligibleSnapshotDate("2026-09-01"), false)
  assert.equal(isEligibleSnapshotDate("2026-13-01"), false)
  assert.equal(isEligibleSnapshotDate("2027-00-15"), false)
  assert.equal(getManilaDate(new Date("2026-09-14T15:59:59.999Z")), "2026-09-14")
  assert.equal(getManilaDate(new Date("2026-09-15T16:00:00.000Z")), "2026-09-16")

  assert.deepEqual(
    buildSnapshot({
      netWorth: 446.18999999999996,
      totalAccountBalances: -446.18999999999996,
      remainingLiabilities: 100.005
    }, "2026-10-01"),
    {
      date: "2026-10-01",
      netWorth: 446.19,
      totalAccountBalances: -446.19,
      remainingLiabilities: 100.01,
      timezone: "Asia/Manila",
      calculationVersion: 1
    }
  )

  assert.equal(isNetWorthSourceChange({
    appName: "spendit",
    storageKey: "expensepath-accounts-v1"
  }), true)
  assert.equal(isNetWorthSourceChange({
    appName: "spendit",
    storageKey: "expensepath-records-v1"
  }), true)
  assert.equal(isNetWorthSourceChange({
    appName: "planit",
    storageKey: "financePlanner"
  }), true)
  assert.equal(isNetWorthSourceChange({
    appName: "planit",
    storageKey: "worthitPayoffs"
  }), true)
  assert.equal(isNetWorthSourceChange({
    appName: "planit",
    storageKey: "wishlistItems"
  }), false)
  assert.equal(isNetWorthSourceChange({
    appName: "saveit",
    storageKey: "savingsGoals"
  }), false)

  const states = {
    spendit: appState({
      "expensepath-accounts-v1": JSON.stringify([{ id: "cash", initial: 100 }]),
      "expensepath-records-v1": JSON.stringify([
        { type: "income", accountId: "cash", amount: 25 }
      ])
    }),
    planit: appState({
      financePlanner: {},
      worthitPayoffs: [{ id: "loan", total: 50, paid: 20, monthly: 10 }]
    })
  }
  const writer = createSnapshotWriter()
  const first = await capture({ states, writer })
  const snapshotKey = "user/2026-09-15"

  assert.equal(first.status, "created")
  assert.deepEqual(writer.snapshots.get(snapshotKey), {
    date: "2026-09-15",
    netWorth: 95,
    totalAccountBalances: 125,
    remainingLiabilities: 30,
    capturedAt: "SERVER_TIMESTAMP_1",
    updatedAt: "SERVER_TIMESTAMP_1",
    timezone: "Asia/Manila",
    calculationVersion: 1
  })

  const capturedAt = writer.snapshots.get(snapshotKey).capturedAt
  const updated = await capture({
    states: {
      ...states,
      spendit: appState({
        "expensepath-accounts-v1": [{ id: "cash", initial: 200 }],
        "expensepath-records-v1": []
      })
    },
    writer
  })
  assert.equal(updated.status, "updated")
  assert.equal(writer.snapshots.size, 1)
  assert.equal(writer.snapshots.get(snapshotKey).capturedAt, capturedAt)
  assert.notEqual(writer.snapshots.get(snapshotKey).updatedAt, capturedAt)
  assert.equal(writer.snapshots.get(snapshotKey).netWorth, 170)

  await capture({
    states: {
      ...states,
      spendit: appState({
        "expensepath-accounts-v1": [{ id: "cash", initial: 300 }],
        "expensepath-records-v1": []
      })
    },
    writer
  })
  assert.equal(writer.snapshots.get(snapshotKey).netWorth, 270)

  const sep16 = await capture({
    asOfDate: "2026-09-15",
    currentDate: "2026-09-16",
    states,
    writer
  })
  assert.equal(sep16.status, "ineligible")
  assert.equal(writer.snapshots.get(snapshotKey).netWorth, 270)

  const oct1 = await capture({
    asOfDate: "2026-10-01",
    currentDate: "2026-10-01",
    states,
    writer
  })
  assert.equal(oct1.status, "created")
  assert.equal(writer.snapshots.size, 2)
  assert.equal(writer.snapshots.get(snapshotKey).netWorth, 270)

  const oct1Updated = await capture({
    asOfDate: "2026-10-01",
    currentDate: "2026-10-01",
    states: {
      ...states,
      spendit: appState({
        "expensepath-accounts-v1": [{ id: "cash", initial: 400 }],
        "expensepath-records-v1": []
      })
    },
    writer
  })
  assert.equal(oct1Updated.status, "updated")
  assert.equal(writer.snapshots.size, 2)
  assert.equal(writer.snapshots.get("user/2026-10-01").netWorth, 370)
  assert.equal(writer.snapshots.get(snapshotKey).netWorth, 270)

  const nonEligible = await capture({
    asOfDate: "2026-10-02",
    currentDate: "2026-10-02",
    states,
    writer
  })
  assert.equal(nonEligible.status, "ineligible")
  assert.equal(writer.snapshots.size, 2)

  const missedDateWriter = createSnapshotWriter()
  await capture({
    asOfDate: "2026-10-01",
    currentDate: "2026-10-01",
    states,
    writer: missedDateWriter
  })
  assert.equal(missedDateWriter.snapshots.has("user/2026-09-15"), false)
  assert.equal(missedDateWriter.snapshots.has("user/2026-10-01"), true)

  const simultaneousWriter = createSnapshotWriter()
  const simultaneous = await Promise.all([
    capture({ states, writer: simultaneousWriter }),
    capture({ states, writer: simultaneousWriter })
  ])
  assert.deepEqual(
    simultaneous.map(result => result.status).sort(),
    ["created", "updated"]
  )
  assert.equal(simultaneousWriter.snapshots.size, 1)

  const spendItOnlyWriter = createSnapshotWriter()
  const spendItOnly = await capture({
    states: {
      spendit: appState({
        "expensepath-accounts-v1": [{ id: "cash", initial: 40 }],
        "expensepath-records-v1": []
      })
    },
    writer: spendItOnlyWriter
  })
  assert.equal(spendItOnly.status, "created")
  assert.equal(spendItOnlyWriter.snapshots.get(snapshotKey).netWorth, 40)

  const planItOnlyWriter = createSnapshotWriter()
  const planItOnly = await capture({
    states: {
      planit: appState({
        financePlanner: {},
        worthitPayoffs: [{ id: "loan", total: 25, paid: 0 }]
      })
    },
    writer: planItOnlyWriter
  })
  assert.equal(planItOnly.status, "created")
  assert.equal(planItOnlyWriter.snapshots.get(snapshotKey).netWorth, -25)

  const emptyWriter = createSnapshotWriter()
  const empty = await capture({ states: {}, writer: emptyWriter })
  assert.equal(empty.status, "skipped")
  assert.equal(emptyWriter.snapshots.size, 0)

  const explicitDateWriter = createSnapshotWriter()
  const explicitDate = await capture({
    asOfDate: "2026-11-15",
    currentDate: "2026-11-15",
    states: {
      planit: appState({
        financePlanner: {
          September: [{ label: "Phone", amount: 10, installmentTotal: 100, recurring: true }],
          October: [{ label: "Phone", amount: 10, installmentTotal: 100, recurring: true }]
        },
        worthitPayoffs: []
      })
    },
    writer: explicitDateWriter
  })
  assert.equal(explicitDate.result.remainingLiabilities, 0)

  await verifyInvalidSources()
  await verifyCaptureLifecycle()

  console.log("Net Worth history verification passed.")
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
