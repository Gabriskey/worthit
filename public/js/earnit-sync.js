import {
  watchAuthState
} from "./auth.js";

import {
  loadUserAppState,
  saveUserStorageKey
} from "./database.js";


const APP_NAME =
  "earnit";


const STORAGE_KEYS = [
  "salary-growth-tracker-v1",
  "salary-growth-tracker-companies-v1",
  "salary-growth-tracker-ui-v1",
  "salary-growth-tracker-active-page"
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

  if (storageKey !== "salary-growth-tracker-active-page") {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    const expectsArray = storageKey === "salary-growth-tracker-v1";
    if (expectsArray ? !Array.isArray(parsed) : !parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(`Cloud ${storageKey} has an invalid format.`);
    }
  }

  if (typeof value === "string") {
    return value;
  }

  return JSON.stringify(value);
}


async function loadEarnItForUser(user) {
  cloudReady = false;
  const epoch = authEpoch;

  const userId =
    user.uid;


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


  window
    .reloadEarnItFromStorage
    ?.();


  cloudReady = true;
}


async function saveEarnItKeyToCloud(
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
      `EarnIt synced: ${storageKey}`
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
      "EarnIt cloud save failed:",
      error
    );
  }
}


window.saveEarnItKeyToCloud =
  saveEarnItKeyToCloud;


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
      .reloadEarnItFromStorage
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

    await loadEarnItForUser(
      user
    );


    console.log(
      `EarnIt loaded for ${user.email}`
    );

  } catch (error) {
    if (epoch === authEpoch) window.failWorthItCloudLoading?.("Could not load Income. Please check your connection and reload before making changes.");

    console.error(
      "EarnIt cloud load failed:",
      error
    );
  } finally {
    if (epoch === authEpoch) window
      .finishWorthItCloudLoading
      ?.();
  }
});
