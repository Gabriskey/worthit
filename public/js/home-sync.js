import { watchAuthState } from "./auth.js"
import { loadUserAppState, loadUserNetWorthSnapshots } from "./database.js"
import "./cloud-loading.js?v=20261210-icons-1"

const HOME_STORAGE_KEYS = Object.freeze([
  "expensepath-accounts-v1", "expensepath-records-v1", "financePlanner",
  "worthitPayoffs", "wishlistItems", "savingsGoals"
])
let currentUser = null
let authEpoch = 0
let historyEpoch = 0
let lastReady = null
let historyNeedsRefresh = false

function readCloudStorageValue(appState, storageKey) {
  const value = appState?.storage?.[storageKey]
  return value == null ? null : typeof value === "string" ? value : JSON.stringify(value)
}
function applyHomeStorageValues(storageValues) {
  storageValues.forEach(([key, value]) => {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  })
}
function clearHomePrivateCache() {
  HOME_STORAGE_KEYS.forEach(key => localStorage.removeItem(key))
}
function readSavingsGoals(state) {
  if (state != null && (Object.prototype.toString.call(state) !== "[object Object]" ||
    (state.storage != null && Object.prototype.toString.call(state.storage) !== "[object Object]"))) throw new Error("Savings source is unreadable.")
  const raw = readCloudStorageValue(state, "savingsGoals")
  const goals = raw === null ? [] : JSON.parse(raw)
  if (!Array.isArray(goals) || goals.some(goal => !goal || typeof goal !== "object" || Array.isArray(goal) ||
    ["target", "saved"].some(key => goal[key] !== undefined &&
      (!((typeof goal[key] === "number") || (typeof goal[key] === "string" && goal[key].trim())) || !Number.isFinite(Number(goal[key])))))) {
    throw new Error("Savings goals are unreadable.")
  }
  return goals
}
function optionalRead(promise) {
  return promise.then(value => ({ value }), error => ({ error }))
}
function historyResult(outcome) {
  if (outcome.error || !Array.isArray(outcome.value) || outcome.value.some(snapshot =>
    !window.WorthItSpendItHistory.validDate(snapshot?.date) ||
    !((typeof snapshot.netWorth === "number") || (typeof snapshot.netWorth === "string" && snapshot.netWorth.trim())) || !Number.isFinite(Number(snapshot.netWorth)))) {
    return { historyStatus: "unavailable", snapshots: [] }
  }
  return { historyStatus: "ready", snapshots: outcome.value }
}
async function loadHomeForUser(user) {
  const epoch = authEpoch
  const [spendItState, planItState, savings, snapshots] = await Promise.all([
    loadUserAppState(user.uid, "spendit"),
    loadUserAppState(user.uid, "planit"),
    optionalRead(loadUserAppState(user.uid, "saveit")),
    optionalRead(loadUserNetWorthSnapshots(user.uid))
  ])
  if (epoch !== authEpoch || currentUser?.uid !== user.uid) return

  // Validate all required sources before updating any financial cache.
  const financial = window.WorthItNetWorthHistory.readFinancialSources(spendItState, planItState)
  const result = window.WorthItNetWorthCalculator.calculateNetWorth({ ...financial, asOfDate: window.WorthItSpendItHistory.dateKey(new Date()) })
  if (![result.netWorth, result.totalAccountBalances, result.remainingLiabilities].every(Number.isFinite)) throw new Error("Financial totals are unreadable.")
  let goals = [], savingsStatus = "unavailable"
  if (!savings.error) {
    try { goals = readSavingsGoals(savings.value); savingsStatus = "ready" }
    catch (error) { console.error("Dashboard Savings load failed:", error) }
  } else console.error("Dashboard Savings load failed:", savings.error)
  const values = [
    ["expensepath-accounts-v1", readCloudStorageValue(spendItState, "expensepath-accounts-v1")],
    ["expensepath-records-v1", readCloudStorageValue(spendItState, "expensepath-records-v1")],
    ["financePlanner", readCloudStorageValue(planItState, "financePlanner")],
    ["worthitPayoffs", readCloudStorageValue(planItState, "worthitPayoffs")],
    ["wishlistItems", readCloudStorageValue(planItState, "wishlistItems")]
  ]
  if (savingsStatus === "ready") values.push(["savingsGoals", readCloudStorageValue(savings.value, "savingsGoals")])
  applyHomeStorageValues(values)
  lastReady = { status: "ready", data: { ...financial, goals }, savingsStatus, ...historyResult(snapshots) }
  window.renderWorthItHome?.(lastReady)
  if (historyNeedsRefresh) {
    historyNeedsRefresh = false
    await refreshDashboardHistory()
  }
}
watchAuthState(async user => {
  const epoch = ++authEpoch
  ++historyEpoch
  currentUser = user
  lastReady = null
  historyNeedsRefresh = false
  window.renderWorthItHome?.({ status: user ? "loading" : "signedout" })
  if (!user) {
    window.resetWorthItCloudError?.()
    clearHomePrivateCache()
    window.finishWorthItCloudLoading?.()
    return
  }
  window.showWorthItCloudLoading?.()
  try {
    await loadHomeForUser(user)
  } catch (error) {
    if (epoch === authEpoch) {
      window.renderWorthItHome?.({ status: "error" })
      window.failWorthItCloudLoading?.("Could not load your Dashboard. Please check your connection and reload.")
      console.error("Home cloud load failed:", error)
    }
  } finally {
    if (epoch === authEpoch && currentUser?.uid === user.uid) window.finishWorthItCloudLoading?.()
  }
})
// Read updated snapshots after the existing capture system announces a refresh.
async function refreshDashboardHistory() {
  if (!currentUser) return
  if (!lastReady) { historyNeedsRefresh = true; return }
  const epoch = authEpoch, request = ++historyEpoch, uid = currentUser.uid
  const outcome = await optionalRead(loadUserNetWorthSnapshots(uid))
  if (epoch !== authEpoch || request !== historyEpoch || currentUser?.uid !== uid || !lastReady) return
  lastReady = { ...lastReady, ...historyResult(outcome) }
  window.renderWorthItHome?.(lastReady)
}
window.addEventListener("worthit:networth-snapshot-refreshed", refreshDashboardHistory)
