import {
  watchAuthState
} from "./auth.js";

import {
  loadUserAppState,
  saveUserStorageKey
} from "./database.js";

const APP_NAME = "spendit";

const STORAGE_KEYS = [
  "expensepath-accounts-v1",
  "expensepath-records-v1",
  "expensepath-ui-v1"
];

let currentUser = null;
let cloudReady = false;
let authEpoch = 0;
const lastKnownValues =
  new Map();

function finishSpendItCloudLoading(user) {
  if (
    !user ||
    currentUser?.uid === user.uid
  ) {
    window
      .finishWorthItCloudLoading
      ?.();
  }
}

function normalizeCloudValue(value, storageKey) {
  if (value === null) {
    return null;
  }

  const parsed = typeof value === "string" ? JSON.parse(value) : value;
  const expectsArray = storageKey === "expensepath-accounts-v1" || storageKey === "expensepath-records-v1";
  if (expectsArray ? !Array.isArray(parsed) : !parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Cloud ${storageKey} has an invalid format.`);
  }

  if (typeof value === "string") {
    return value;
  }

  return JSON.stringify(value);
}

async function loadSpendItForUser(user) {
  cloudReady = false;
  const epoch = authEpoch;

  const userId = user.uid;

  const state = await loadUserAppState(userId, APP_NAME);
  const entries = STORAGE_KEYS.map(storageKey => [storageKey, state?.storage?.[storageKey] ?? null]);

  // Account changed while Firestore was loading.
  if (
    !currentUser ||
    currentUser.uid !== userId || epoch !== authEpoch
  ) {
    return;
  }

  const normalizedEntries = entries.map(([key, value]) => [key, normalizeCloudValue(value, key)]);
  normalizedEntries.forEach(
    ([storageKey, normalizedValue]) => {

if (normalizedValue === null) {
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

  if (
    typeof window.reloadSpendItFromStorage ===
    "function"
  ) {
    window.reloadSpendItFromStorage();
  }

  cloudReady = true;
}

async function saveSpendItKeyToCloud(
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
    !STORAGE_KEYS.includes(storageKey)
  ) {
    return;
  }

  if (
  lastKnownValues.get(storageKey) ===
  rawValue
) {
  return;
}

const userId = currentUser.uid;
const epoch = authEpoch;
const previousValue =
  lastKnownValues.get(storageKey);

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
      `SpendIt synced: ${storageKey}`
    );
} catch (error) {
  if (
    epoch === authEpoch && lastKnownValues.get(storageKey) ===
    rawValue
  ) {
    lastKnownValues.set(
      storageKey,
      previousValue
    );
  }

  console.error(
    "SpendIt cloud save failed:",
    error
  );
}
}

window.saveSpendItKeyToCloud =
  saveSpendItKeyToCloud;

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

    window.reloadSpendItFromStorage?.();

    finishSpendItCloudLoading(user);

    return;
  }

  window
    .showWorthItCloudLoading
    ?.();

  try {
    await loadSpendItForUser(user);

    console.log(
  `SpendIt loaded for ${user.email}`
);

  } catch (error) {
    if (epoch === authEpoch) window.failWorthItCloudLoading?.("Could not load Spending. Please check your connection and reload before making changes.");
    console.error(
      "SpendIt cloud load failed:",
      error
    );
  } finally {
    if (epoch === authEpoch) finishSpendItCloudLoading(user);
  }
});
