import {
  watchAuthState
} from "./auth.js";

import {
  loadUserAppState,
  saveUserStorageKey
} from "./database.js";

const APP_NAME = "saveit";
const STORAGE_KEY = "savingsGoals";
const CLOUD_KEYS = [
  {
    appName: APP_NAME,
    storageKey: STORAGE_KEY
  },
  {
    appName: "spendit",
    storageKey: "expensepath-accounts-v1"
  },
  {
    appName: "spendit",
    storageKey: "expensepath-records-v1"
  }
];

let currentUser = null;
let cloudReady = false;
let authEpoch = 0;
let lastKnownValue = null;

function refreshSaveIt() {
  if (
    typeof window.renderSavingsPage === "function"
  ) {
    window.renderSavingsPage();
  }
}

function finishSaveItCloudLoading(user) {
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

  if (typeof value === "string") {
    const parsed = JSON.parse(value);

    if (!Array.isArray(parsed)) {
      throw new Error(
        `Cloud ${storageKey} is not an array.`
      );
    }

    return value;
  }

  if (Array.isArray(value)) {
    return JSON.stringify(value);
  }

  throw new Error(
    `Cloud ${storageKey} has an invalid format.`
  );
}

async function loadSaveItForUser(user) {
  cloudReady = false;
  const epoch = authEpoch;

  const userId = user.uid;

  const [saveItState, spendItState] = await Promise.all([
    loadUserAppState(userId, APP_NAME),
    loadUserAppState(userId, "spendit")
  ]);
  const entries = CLOUD_KEYS.map(({ appName, storageKey }) => ({
    storageKey,
    value: (appName === APP_NAME ? saveItState : spendItState)?.storage?.[storageKey] ?? null
  }));

  // Account changed while Firestore was loading.
  if (
    !currentUser ||
    currentUser.uid !== userId || epoch !== authEpoch
  ) {
    return false;
  }

  const normalizedEntries = entries.map(
    ({
      storageKey,
      value
    }) => ({
      storageKey,
      value: normalizeCloudValue(
        value,
        storageKey
      )
    })
  );

  normalizedEntries.forEach(
    ({
      storageKey,
      value
    }) => {
      if (value === null) {
        localStorage.removeItem(storageKey);
      } else {
        localStorage.setItem(storageKey, value);
      }
    }
  );

  cloudReady = true;
  lastKnownValue = normalizedEntries.find(entry => entry.storageKey === STORAGE_KEY)?.value ?? null;

  refreshSaveIt();

  return true;
}

async function saveSaveItToCloud(rawValue) {
  if (
    !currentUser ||
    !cloudReady
  ) {
    return;
  }

  if (lastKnownValue === rawValue) return;
  const userId = currentUser.uid;
  const epoch = authEpoch;
  const previousValue = lastKnownValue;
  lastKnownValue = rawValue;

  try {
    await saveUserStorageKey(
      userId,
      APP_NAME,
      STORAGE_KEY,
      rawValue,
      { expectedValue: previousValue, isCurrentSession: () => epoch === authEpoch && currentUser?.uid === userId }
    );

    console.log(
      "SaveIt synced to Firestore."
    );
  } catch (error) {
    if (epoch === authEpoch && lastKnownValue === rawValue) lastKnownValue = previousValue;
    console.error(
      "SaveIt cloud save failed:",
      error
    );
  }
}

window.saveSaveItToCloud =
  saveSaveItToCloud;

watchAuthState(async user => {
  const epoch = ++authEpoch;
  currentUser = user;
  cloudReady = false;

  if (!user) {
    window.resetWorthItCloudError?.();
    lastKnownValue = null;
    localStorage.removeItem(
      STORAGE_KEY
    );

    refreshSaveIt();
    finishSaveItCloudLoading();
    return;
  }

  window
    .showWorthItCloudLoading
    ?.();

  try {
    const loaded =
      await loadSaveItForUser(user);

    if (loaded) {
      console.log(
        `SaveIt loaded for ${user.email}`
      );
    }

  } catch (error) {
    if (epoch === authEpoch) window.failWorthItCloudLoading?.("Could not load Savings. Please check your connection and reload before making changes.");
    console.error(
      "SaveIt cloud load failed:",
      error
    );
  } finally {
    if (epoch === authEpoch) finishSaveItCloudLoading(user);
  }
});
