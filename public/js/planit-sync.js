import {
  watchAuthState
} from "./auth.js";

import {
  loadUserAppState,
  saveUserStorageKey
} from "./database.js";

const APP_NAME = "planit";

const STORAGE_KEYS = [
  "financePlanner",
  "collapsedMonths",

  "wishlistItems",
  "wishlistCollections",
  "wishlistSortState",
  "wishlistFilterState",
  "wishlistViewState",

  "worthitPayoffs",
  "worthitPurchasedItems"
];

let currentUser = null;
let cloudReady = false;
let authEpoch = 0;

const lastKnownValues =
  new Map();

function normalizeCloudValue(value, storageKey) {
  if (value === null) {
    return null;
  }

  const parsed = typeof value === "string" ? JSON.parse(value) : value;
  const expectsArray = ["wishlistItems", "wishlistCollections", "worthitPayoffs", "worthitPurchasedItems"].includes(storageKey);
  if (expectsArray ? !Array.isArray(parsed) : !parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Cloud ${storageKey} has an invalid format.`);
  }

  if (typeof value === "string") {
    return value;
  }

  return JSON.stringify(value);
}

async function loadPlanItForUser(user) {
  cloudReady = false;
  const epoch = authEpoch;

  const userId = user.uid;

  const state = await loadUserAppState(userId, APP_NAME);
  const entries = STORAGE_KEYS.map(storageKey => [storageKey, state?.storage?.[storageKey] ?? null]);

  if (
    !currentUser ||
    currentUser.uid !== userId || epoch !== authEpoch
  ) {
    return;
  }

  const normalizedEntries = entries.map(([key, value]) => [key, normalizeCloudValue(value, key)]);
  normalizedEntries.forEach(
    ([storageKey, normalizedValue]) => {

      if (
        normalizedValue === null
      ) {
        localStorage.removeItem(
          storageKey
        );
      } else {
        localStorage.setItem(
          storageKey,
          normalizedValue
        );
      }

      lastKnownValues.set(
        storageKey,
        normalizedValue
      );
    }
  );

  /*
    Re-read the variables that the
    Planner/Wishlist scripts created
    before Firestore finished loading.
  */

  cloudReady = true;

  window
    .reloadPlanItPlannerFromStorage
    ?.();

  window
    .reloadPlanItWishlistFromStorage
    ?.();

}

async function savePlanItKeyToCloud(
  storageKey,
  rawValue
) {
  if (
    !currentUser ||
    !cloudReady
  ) {
    return;
  }

  if (
    !STORAGE_KEYS.includes(
      storageKey
    )
  ) {
    return;
  }

  if (
    lastKnownValues.get(
      storageKey
    ) === rawValue
  ) {
    return;
  }

  const userId = currentUser.uid;
  const epoch = authEpoch;
  const previousValue =
    lastKnownValues.get(
      storageKey
    );

  lastKnownValues.set(
    storageKey,
    rawValue
  );

  try {
    await saveUserStorageKey(
      userId,
      APP_NAME,
      storageKey,
      rawValue,
      { expectedValue: previousValue, isCurrentSession: () => epoch === authEpoch && currentUser?.uid === userId }
    );

    console.log(
      `PlanIt synced: ${storageKey}`
    );
  } catch (error) {
    if (
      epoch === authEpoch && lastKnownValues.get(
        storageKey
      ) === rawValue
    ) {
      lastKnownValues.set(
        storageKey,
        previousValue
      );
    }

    console.error(
      "PlanIt cloud save failed:",
      error
    );
  }
}

window.savePlanItKeyToCloud =
  savePlanItKeyToCloud;

window.isPlanItCloudReady = () => Boolean(currentUser && cloudReady);
window.applyPlanItCommittedStorageValues = (userId, storage) => {
  if (!currentUser || currentUser.uid !== userId || !cloudReady) return false;
  Object.entries(storage).forEach(([key, value]) => {
    if (!STORAGE_KEYS.includes(key)) return;
    const raw = normalizeCloudValue(value, key);
    if (raw === null) localStorage.removeItem(key);
    else localStorage.setItem(key, raw);
    lastKnownValues.set(key, raw);
  });
  window.reloadPlanItPlannerFromStorage?.();
  window.reloadPlanItWishlistFromStorage?.();
  return true;
};

watchAuthState(async user => {
  const epoch = ++authEpoch;
  currentUser = user;
  cloudReady = false;

  if (!user) {
    window.resetWorthItCloudError?.();
    lastKnownValues.clear();

    STORAGE_KEYS.forEach(
      storageKey => {
        localStorage.removeItem(
          storageKey
        );
      }
    );

    window
      .reloadPlanItPlannerFromStorage
      ?.();

    window
      .reloadPlanItWishlistFromStorage
      ?.();

    window
      .finishWorthItCloudLoading
      ?.();

    return;
  }

  window
    .showWorthItCloudLoading
    ?.();

  try {
    await loadPlanItForUser(user);

    console.log(
      `PlanIt loaded for ${user.email}`
    );

  } catch (error) {
    if (epoch === authEpoch) window.failWorthItCloudLoading?.("Could not load Planner and Wishlist. Please check your connection and reload before making changes.");
    console.error(
      "PlanIt cloud load failed:",
      error
    );
  } finally {
    if (epoch === authEpoch) window
      .finishWorthItCloudLoading
      ?.();
  }
});
