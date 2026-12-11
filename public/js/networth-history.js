/* Client-side Net Worth history capture for the current eligible Manila day. */

(() => {
  const FIRST_SNAPSHOT_DATE = "2026-09-15"
  const MANILA_TIME_ZONE = "Asia/Manila"
  const NET_WORTH_SOURCE_KEYS = Object.freeze({
    spendit: new Set([
      "expensepath-accounts-v1",
      "expensepath-records-v1"
    ]),
    planit: new Set([
      "financePlanner",
      "worthitPayoffs"
    ])
  })

  function roundMoney(value) {
    const amount = Number(value)

    if (!Number.isFinite(amount)) {
      return 0
    }

    const rounded = Math.round(
      (Math.abs(amount) + Number.EPSILON) * 100
    ) / 100

    return amount < 0 ? -rounded : rounded
  }

  function getManilaDate(now = new Date()) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: MANILA_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(now)
    const value = type => parts.find(part => part.type === type)?.value

    return `${value("year")}-${value("month")}-${value("day")}`
  }

  function isEligibleSnapshotDate(asOfDate) {
    if (typeof asOfDate !== "string" || asOfDate < FIRST_SNAPSHOT_DATE) {
      return false
    }

    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(asOfDate)

    return Boolean(match) && ["01", "15"].includes(match[3]) &&
      Number(match[2]) >= 1 && Number(match[2]) <= 12
  }

  function assertRecord(value, location) {
    if (Object.prototype.toString.call(value) !== "[object Object]") {
      throw new Error(`${location} must contain an object.`)
    }
  }

  function storageValue(appState, storageKey, fallback) {
    if (appState === null || appState === undefined) return fallback

    assertRecord(appState, "Financial source")
    const storage = appState?.storage

    if (storage === null || storage === undefined) return fallback

    assertRecord(storage, "Financial source storage")

    if (!Object.prototype.hasOwnProperty.call(storage, storageKey)) {
      return fallback
    }

    const value = storage[storageKey]

    if (value === null || value === undefined) {
      return fallback
    }

    if (typeof value !== "string") {
      return value
    }

    try {
      return JSON.parse(value) ?? fallback
    } catch {
      throw new Error(`${storageKey} contains invalid JSON.`)
    }
  }

  function arrayStorageValue(appState, storageKey) {
    const value = storageValue(appState, storageKey, [])

    if (!Array.isArray(value)) {
      throw new Error(`${storageKey} must contain an array.`)
    }

    return value
  }

  function objectStorageValue(appState, storageKey) {
    const value = storageValue(appState, storageKey, {})

    assertRecord(value, storageKey)
    return value
  }

  function validateRecords(records, location, numericFields, stringFields = []) {
    records.forEach((record, index) => {
      const path = `${location}[${index}]`
      assertRecord(record, path)

      numericFields.forEach(key => {
        if (!Object.prototype.hasOwnProperty.call(record, key)) return

        const value = record[key]
        // Older source data may store numbers as strings; never coerce blanks,
        // booleans, nulls, arrays or objects into a financial zero.
        if (
          !(typeof value === "number" ||
            (typeof value === "string" && value.trim() !== "")) ||
          !Number.isFinite(Number(value))
        ) {
          throw new Error(`${path}.${key} must be a finite numeric value.`)
        }
      })

      stringFields.forEach(key => {
        if (Object.prototype.hasOwnProperty.call(record, key) &&
          typeof record[key] !== "string") {
          throw new Error(`${path}.${key} must be a string.`)
        }
      })
    })
  }

  function readFinancialSources(spendItState, planItState) {
    const accounts = arrayStorageValue(spendItState, "expensepath-accounts-v1")
    const records = arrayStorageValue(spendItState, "expensepath-records-v1")
    const financePlanner = objectStorageValue(planItState, "financePlanner")
    const payoffs = arrayStorageValue(planItState, "worthitPayoffs")

    validateRecords(accounts, "expensepath-accounts-v1", ["initial"], ["id"])
    validateRecords(records, "expensepath-records-v1", ["amount"],
      ["accountId", "fromId", "toId"])
    records.forEach(record => {
      if (!["income", "expense", "transfer"].includes(record.type)) {
        throw new Error("Wallet record must have an income, expense or transfer type.")
      }
    })
    validateRecords(payoffs, "worthitPayoffs",
      ["total", "paid", "monthly", "dueDay", "entryCount"], ["name", "source"])

    Object.entries(financePlanner).forEach(([month, entries]) => {
      if (!Array.isArray(entries)) {
        throw new Error(`financePlanner.${month} must contain an array.`)
      }

      validateRecords(entries, `financePlanner.${month}`,
        ["amount", "installmentTotal"], ["label"])
    })

    return { accounts, records, financePlanner, payoffs }
  }

  function buildSnapshot(result, asOfDate) {
    ["netWorth", "totalAccountBalances", "remainingLiabilities"].forEach(key => {
      if (!Number.isFinite(result[key]) || !Number.isFinite(roundMoney(result[key]))) {
        throw new Error(`Net Worth snapshot ${key} must be a finite money amount.`)
      }
    })

    return {
      date: asOfDate,
      netWorth: roundMoney(result.netWorth),
      totalAccountBalances: roundMoney(result.totalAccountBalances),
      remainingLiabilities: roundMoney(result.remainingLiabilities),
      timezone: MANILA_TIME_ZONE,
      calculationVersion: 1
    }
  }

  function isNetWorthSourceChange(change) {
    const appName = String(change?.appName || "")
    const storageKey = String(change?.storageKey || "")

    return NET_WORTH_SOURCE_KEYS[appName]?.has(storageKey) || false
  }

  async function captureNetWorthSnapshot({
    userId,
    asOfDate,
    currentDate = getManilaDate(),
    refreshUserNetWorthSnapshot,
    calculateNetWorth,
    isCurrentAttempt = () => true
  }) {
    if (
      asOfDate !== currentDate ||
      !isEligibleSnapshotDate(asOfDate)
    ) {
      return { status: "ineligible" }
    }

    return refreshUserNetWorthSnapshot(
      userId,
      asOfDate,
      (spendItState, planItState) => {
        // A transaction can finish reading after sign-out or Manila midnight.
        if (!isCurrentAttempt()) return null

        if (spendItState === null && planItState === null) {
          return null
        }

        const result = calculateNetWorth({
          ...readFinancialSources(spendItState, planItState),
          asOfDate
        })

        return {
          result,
          snapshot: buildSnapshot(result, asOfDate)
        }
      }
    )
  }

  function initializeNetWorthHistoryCapture({
    watchAuthState,
    refreshUserNetWorthSnapshot,
    calculateNetWorth,
    eventTarget = window,
    getCurrentDate = getManilaDate,
    onError = error => console.warn("Net Worth history capture failed:", error)
  }) {
    const capturedDates = new Set()
    const inFlight = new Map()
    const pendingRefresh = new Map()
    let currentUser = null
    let authVersion = 0

    const refreshTodayForUser = async (force = false) => {
      if (!currentUser) return

      const userId = currentUser.uid
      const currentDate = getCurrentDate()
      const key = `${userId}/${currentDate}`
      const version = authVersion
      const isCurrentAttempt = () => authVersion === version &&
        currentUser?.uid === userId && getCurrentDate() === currentDate

      if (!isEligibleSnapshotDate(currentDate)) return

      if (inFlight.has(key)) {
        // Coalesce source saves during a read into one fresh attempt afterward.
        if (force || inFlight.get(key) !== version) pendingRefresh.set(key, version)
        return
      }

      if (!force && capturedDates.has(key)) return

      inFlight.set(key, version)

      try {
        const outcome = await captureNetWorthSnapshot({
          userId,
          asOfDate: currentDate,
          currentDate,
          refreshUserNetWorthSnapshot,
          calculateNetWorth,
          isCurrentAttempt
        })

        if (isCurrentAttempt() &&
          (outcome.status === "created" || outcome.status === "updated")) {
          capturedDates.add(key)
          eventTarget.dispatchEvent(
            new CustomEvent("worthit:networth-snapshot-refreshed")
          )
        }
      } catch (error) {
        // A failed refresh must remain retryable even after an earlier success.
        capturedDates.delete(key)
        if (isCurrentAttempt()) {
          onError(error)
        }
      } finally {
        inFlight.delete(key)
        const pendingVersion = pendingRefresh.get(key)
        pendingRefresh.delete(key)

        if (pendingVersion === authVersion && currentUser?.uid === userId &&
          getCurrentDate() === currentDate) {
          await refreshTodayForUser(true)
        }
      }
    }

    watchAuthState(user => {
      if (currentUser?.uid !== user?.uid) authVersion += 1
      currentUser = user
      return refreshTodayForUser()
    })

    eventTarget.addEventListener("worthit:cloud-storage-saved", event => {
      const change = event.detail

      if (!currentUser || change?.userId !== currentUser.uid ||
        !isNetWorthSourceChange(change)) return

      return refreshTodayForUser(true)
    })

    eventTarget.addEventListener("focus", () => refreshTodayForUser())
    eventTarget.document.addEventListener("visibilitychange", () => {
      if (eventTarget.document.visibilityState === "visible") {
        return refreshTodayForUser()
      }
    })
  }

  const api = {
    FIRST_SNAPSHOT_DATE,
    MANILA_TIME_ZONE,
    roundMoney,
    isNetWorthSourceChange,
    getManilaDate,
    isEligibleSnapshotDate,
    buildSnapshot,
    readFinancialSources,
    captureNetWorthSnapshot,
    initializeNetWorthHistoryCapture
  }

  if (typeof module === "object" && module.exports) {
    module.exports = api
  }

  globalThis.WorthItNetWorthHistory = api

  if (typeof window !== "undefined" && window.document) {
    Promise.all([
      import("./auth.js"),
      import("./database.js")
    ]).then(([{ watchAuthState }, { refreshUserNetWorthSnapshot }]) => {
      initializeNetWorthHistoryCapture({
        watchAuthState,
        refreshUserNetWorthSnapshot,
        calculateNetWorth: globalThis.WorthItNetWorthCalculator.calculateNetWorth
      })
    }).catch(error => {
      console.warn("Net Worth history could not start:", error)
    })
  }
})()
