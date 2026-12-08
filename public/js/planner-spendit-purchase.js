import { watchAuthState } from "./auth.js"
import {
  loadUserAppState,
  runUserStorageRestoreTransaction
} from "./database.js"

const SPENDIT_APP = "spendit"
const PLANIT_APP = "planit"
const ACCOUNT_KEY = "expensepath-accounts-v1"
const RECORD_KEY = "expensepath-records-v1"
const PURCHASED_ITEMS_KEY = "worthitPurchasedItems"
const PLANNER_KEY = "financePlanner"
const WISHLIST_KEY = "wishlistItems"

let currentUser = null
let authEpoch = 0
let resolveAuthState
const authStateReady = new Promise(resolve => {
  resolveAuthState = resolve
})

watchAuthState(user => {
  authEpoch++
  currentUser = user
  resolveAuthState?.()
  resolveAuthState = null
})

function parseStorageArray(value, label) {
  if (value === null || value === undefined) return []

  let parsed = value

  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value)
    } catch {
      throw new Error(`Could not read current ${label}.`)
    }
  }

  if (!Array.isArray(parsed)) {
    throw new Error(`Could not read current ${label}.`)
  }

  return JSON.parse(JSON.stringify(parsed))
}

function storageValue(state, key) {
  const storage = state?.storage

  if (storage === null || storage === undefined) return null
  if (typeof storage !== "object" || Array.isArray(storage)) {
    throw new Error("Could not read current purchase storage.")
  }

  return Object.prototype.hasOwnProperty.call(storage, key)
    ? storage[key]
    : null
}

async function requireSignedInUser() {
  await authStateReady

  if (!currentUser) {
    throw new Error("Sign in to add or link a Spending expense.")
  }

  return { uid: currentUser.uid, epoch: authEpoch }
}

function assertCurrentUser(user) {
  if (currentUser?.uid !== user.uid || authEpoch !== user.epoch) {
    throw new Error("The signed-in account changed. Reload before completing this purchase.")
  }
}

function requirePlanItReady() {
  if (
    typeof window.applyPlanItCommittedStorageValues !== "function" ||
    (window.isPlanItCloudReady && !window.isPlanItCloudReady())
  ) {
    throw new Error("Planner cloud data is not ready. Reload before completing this purchase.")
  }
}

function isNormalExpense(record, accounts) {
  return record?.id && record.type === "expense" &&
    Boolean(record.accountId) &&
    !record.source && !record.transferRecordId && !record.transferFeeRecordId &&
    !record.earnItEntryId && Number.isFinite(record.amount) && record.amount > 0 &&
    accounts.filter(account => String(account?.id || "") === String(record.accountId || "")).length === 1
}

function getEligibleExpenses(records, linkedRecordIds, accounts) {
  return records.filter(record => {
    return (
      isNormalExpense(record, accounts) &&
      records.filter(other => String(other?.id) === String(record.id)).length === 1 &&
      !linkedRecordIds.has(String(record.id || ""))
    )
  })
}

async function loadSpendItPurchaseContext() {
  const user = await requireSignedInUser()
  assertCurrentUser(user)
  requirePlanItReady()
  const [spendItState, planItState] = await Promise.all([
    loadUserAppState(user.uid, SPENDIT_APP),
    loadUserAppState(user.uid, PLANIT_APP)
  ])
  assertCurrentUser(user)
  requirePlanItReady()

  const accounts = parseStorageArray(
    storageValue(spendItState, ACCOUNT_KEY),
    "Spending accounts"
  )
  const records = parseStorageArray(
    storageValue(spendItState, RECORD_KEY),
    "Spending records"
  )
  const purchasedItems = parseStorageArray(
    storageValue(planItState, PURCHASED_ITEMS_KEY),
    "purchase history"
  )
  const linkedRecordIds = new Set(
    purchasedItems
      .map(item => String(item?.spendItRecordId || ""))
      .filter(Boolean)
  )

  return {
    accounts,
    records,
    eligibleExpenses: getEligibleExpenses(records, linkedRecordIds, accounts)
  }
}

function validLocalDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""))
  if (!match) return false

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)

  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  )
}

function normalizeExpenseInput(input, accounts) {
  const accountId = String(input?.accountId || "")
  const description = String(input?.description || "").trim()
  const notes = String(input?.notes || "").trim()
  const amount = Number(input?.amount)
  const date = String(input?.date || "")
  const time = String(input?.time || "")
  const category = String(input?.category || "")
  const subcategory = String(input?.subcategory || "")
  const categories = window.WorthItSpendItCategories || []
  const categoryDefinition = categories.find(item => item.name === category)

  if (!accountId || accounts.filter(account => String(account?.id) === accountId).length !== 1) {
    throw new Error("Choose an existing Spending account.")
  }

  if (!description) {
    throw new Error("Enter a purchase name.")
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Amount must be greater than 0.")
  }

  if (!validLocalDate(date)) {
    throw new Error("Choose a valid purchase date.")
  }

  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error("Choose a valid purchase time.")
  }

  if (!categoryDefinition || category === "Income") {
    throw new Error("Choose a Spending category.")
  }

  if (subcategory && !categoryDefinition.subs.includes(subcategory)) {
    throw new Error("Choose a valid Spending subcategory.")
  }

  return {
    accountId,
    amount,
    category,
    subcategory,
    date,
    time,
    description: notes ? `${description}: ${notes}` : description
  }
}

// Compare JSON structure, including extra fields, without depending on key order.
function sameJson(left, right) {
  if (left === right) return true
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false
  if (Array.isArray(left) !== Array.isArray(right)) return false
  const keys = Object.keys(left)
  return keys.length === Object.keys(right).length && keys.every(key =>
    Object.prototype.hasOwnProperty.call(right, key) && sameJson(left[key], right[key])
  )
}

function readPlanner(state) {
  let planner = storageValue(state, PLANNER_KEY)
  if (planner === null || planner === undefined) return {}
  if (typeof planner === "string") {
    try { planner = JSON.parse(planner) } catch { throw new Error("Could not read current Planner data.") }
  }
  if (!planner || typeof planner !== "object" || Array.isArray(planner) ||
      Object.values(planner).some(entries => !Array.isArray(entries))) {
    throw new Error("Could not read current Planner data.")
  }
  return JSON.parse(JSON.stringify(planner))
}

function purchaseTarget(target) {
  if (!target || typeof target.month !== "string" || !target.month ||
      !Number.isInteger(target.index) || target.index < 0 ||
      !target.item || typeof target.item !== "object" || Array.isArray(target.item) ||
      typeof target.purchaseId !== "string" || !target.purchaseId.trim()) {
    throw new Error("A current Planner purchase target is required. Reopen the purchase dialog.")
  }
  const copy = JSON.parse(JSON.stringify(target))
  copy.itemId = String(copy.itemId || "")
  if (copy.itemId !== String(copy.item.id || "") ||
      ((copy.item.wishlistId || copy.item.id) &&
       copy.purchaseId !== String(copy.item.wishlistId || copy.item.id))) {
    throw new Error("The Planner purchase identity conflicts. Reopen the purchase dialog.")
  }
  return copy
}

function findTargetEntries(planner, target) {
  const matches = []
  Object.entries(planner).forEach(([month, entries]) => {
    entries.forEach((item, index) => {
      if (target.itemId
        ? String(item?.id || "") === target.itemId
        : month === target.month && !item?.id && sameJson(item, target.item)) {
        matches.push({ month, index, item })
      }
    })
  })
  return matches
}

function conflict() {
  throw new Error("This Planner purchase changed or conflicts with an existing purchase. Reload before trying again.")
}

async function completePlannerPurchase(input, selectedRecordId, suppliedTarget, mode) {
  // Copy before any await: the UI must not change this operation while it runs.
  const target = purchaseTarget(suppliedTarget)
  const expenseInput = input ? { ...input } : null
  const recordId = mode === "created"
    ? `planner_purchase_${encodeURIComponent(target.purchaseId)}`
    : String(selectedRecordId || "")
  if (!recordId) throw new Error("Choose a Spending expense to link.")
  const user = await requireSignedInUser()
  assertCurrentUser(user)
  requirePlanItReady()
  const createdAt = Date.now()
  const purchasedAt = new Date(createdAt).toISOString()
  const identity = { month: target.month, itemId: target.itemId, item: target.item }

  const result = await runUserStorageRestoreTransaction(user.uid, [SPENDIT_APP, PLANIT_APP], freshStates => {
    assertCurrentUser(user)
    requirePlanItReady()
    const spendItState = freshStates.get(SPENDIT_APP)
    const planItState = freshStates.get(PLANIT_APP)
    const accounts = parseStorageArray(storageValue(spendItState, ACCOUNT_KEY), "Spending accounts")
    const records = parseStorageArray(storageValue(spendItState, RECORD_KEY), "Spending records")
    const purchasedItems = parseStorageArray(storageValue(planItState, PURCHASED_ITEMS_KEY), "purchase history")
    const wishlistItems = parseStorageArray(storageValue(planItState, WISHLIST_KEY), "Wishlist items")
    const planner = readPlanner(planItState)
    const matches = findTargetEntries(planner, target)
    const history = purchasedItems.filter(item => String(item?.id || "") === target.purchaseId)
    const relatedHistory = purchasedItems.filter(item =>
      (target.itemId && String(item?.plannerEntryId || "") === target.itemId) ||
      (target.item.wishlistId && String(item?.wishlistId || "") === String(target.item.wishlistId))
    )
    const recordMatches = records.filter(record => String(record?.id || "") === recordId)
    const wishlistMatches = target.item.wishlistId
      ? wishlistItems.filter(item => String(item?.id || "") === String(target.item.wishlistId))
      : []
    let record = recordMatches[0]
    const planItStorage = {
      [PLANNER_KEY]: JSON.stringify(planner),
      [PURCHASED_ITEMS_KEY]: JSON.stringify(purchasedItems)
    }
    if (target.item.wishlistId) planItStorage[WISHLIST_KEY] = JSON.stringify(wishlistItems)

    // Recovery requires the exact operation and Planner snapshot, never just an ID.
    if (history.length) {
      const purchased = history[0]
      if (history.length !== 1 || matches.length || relatedHistory.some(item => item !== purchased) ||
          purchased.source !== "planner" || purchased.spendingLinkMode !== mode ||
          String(purchased.plannerEntryId || "") !== target.itemId ||
          String(purchased.wishlistId || "") !== String(target.item.wishlistId || "") ||
          !sameJson(purchased.plannerPurchaseTarget, identity) ||
          purchased.spendItRecordId !== recordId || recordMatches.length !== 1 ||
          !isNormalExpense(record, accounts) ||
          purchasedItems.some(item => item !== purchased && String(item?.spendItRecordId || "") === recordId)) conflict()
      if (target.item.wishlistId && (wishlistMatches.length !== 1 ||
          wishlistMatches[0].status !== "purchased" || wishlistMatches[0].plannerEntryId ||
          wishlistMatches[0].plannedMonth || wishlistMatches[0].plannedDate ||
          Object.values(planner).some(entries => entries.some(item =>
            String(item?.wishlistId || "") === String(target.item.wishlistId)
          )))) conflict()
      return {
        storageUpdates: {}, record, purchasedItem: purchased, alreadyCompleted: true,
        rawRecords: JSON.stringify(records), planItStorage
      }
    }

    if (relatedHistory.length || matches.length !== 1 || matches[0].month !== target.month ||
        !sameJson(matches[0].item, target.item)) conflict()
    if (purchasedItems.some(item => String(item?.spendItRecordId || "") === recordId)) conflict()

    if (mode === "created") {
      // An orphan with this ID has no proven ownership; never adopt or overwrite it.
      if (recordMatches.length) conflict()
      record = { id: recordId, createdAt, type: "expense", ...normalizeExpenseInput(expenseInput, accounts) }
    } else if (recordMatches.length !== 1 || !isNormalExpense(record, accounts)) {
      throw new Error("This Spending expense is no longer available to link. Refresh the list and choose another expense.")
    }

    if (target.item.wishlistId) {
      const wishlistItem = wishlistMatches[0]
      if (wishlistMatches.length !== 1 || wishlistItem.status === "purchased" ||
          (wishlistItem.plannerEntryId && String(wishlistItem.plannerEntryId) !== target.itemId) ||
          (wishlistItem.plannedMonth && wishlistItem.plannedMonth !== target.month) ||
          Object.values(planner).some(entries => entries.some(item =>
            item !== matches[0].item && String(item?.wishlistId || "") === String(target.item.wishlistId)
          ))) conflict()
      Object.assign(wishlistItem, {
        status: "purchased", purchasedAt, plannedMonth: "", plannedDate: "", plannerEntryId: ""
      })
      planItStorage[WISHLIST_KEY] = JSON.stringify(wishlistItems)
    }

    const purchasedItem = {
      id: target.purchaseId,
      wishlistId: target.item.wishlistId || "",
      plannerEntryId: target.itemId,
      name: target.item.label || "Purchased Item",
      price: Number(target.item.amount || 0),
      source: "planner", purchasedAt, spendItRecordId: recordId, spendingLinkMode: mode,
      plannerPurchaseTarget: identity
    }
    purchasedItems.unshift(purchasedItem)
    planner[target.month].splice(matches[0].index, 1)
    planItStorage[PLANNER_KEY] = JSON.stringify(planner)
    planItStorage[PURCHASED_ITEMS_KEY] = JSON.stringify(purchasedItems)
    const rawRecords = JSON.stringify(mode === "created" ? [record, ...records] : records)
    return {
      storageUpdates: {
        [SPENDIT_APP]: mode === "created" ? { [RECORD_KEY]: rawRecords } : {},
        [PLANIT_APP]: planItStorage
      },
      record, purchasedItem, alreadyCompleted: false, rawRecords, planItStorage
    }
  })

  assertCurrentUser(user)
  if (!window.applyPlanItCommittedStorageValues(user.uid, result.planItStorage)) {
    throw new Error("The purchase was saved, but Planner could not refresh. Reload to see the completed purchase.")
  }
  assertCurrentUser(user)
  localStorage.setItem(RECORD_KEY, result.rawRecords)
  Object.entries({ [SPENDIT_APP]: { [RECORD_KEY]: result.rawRecords }, [PLANIT_APP]: result.planItStorage })
    .forEach(([appName, storage]) => Object.keys(storage).forEach(storageKey => {
      window.dispatchEvent(new CustomEvent("worthit:cloud-storage-saved", {
        detail: { userId: user.uid, appName, storageKey }
      }))
    }))
  return { recordId: result.record.id, record: result.record, purchasedItem: result.purchasedItem, alreadyCompleted: result.alreadyCompleted }
}

async function createPlannerPurchaseExpense(input, target) {
  return completePlannerPurchase(input, null, target, "created")
}

async function verifySpendItPurchaseExpense(recordId, target) {
  return completePlannerPurchase(null, recordId, target, "existing")
}

window.PlannerSpendItPurchase = {
  loadSpendItPurchaseContext,
  createPlannerPurchaseExpense,
  verifySpendItPurchaseExpense
}

window.dispatchEvent(new Event("planner-spendit-purchase-ready"))
