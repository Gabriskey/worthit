import {
  watchAuthState
} from "./auth.js";

import {
  loadUserAppState
} from "./database.js";


const CLOUD_KEYS = [
  {
    appName: "spendit",
    storageKey:
      "expensepath-accounts-v1"
  },

  {
    appName: "spendit",
    storageKey:
      "expensepath-records-v1"
  },

  {
    appName: "saveit",
    storageKey:
      "savingsGoals"
  },

  {
    appName: "planit",
    storageKey:
      "financePlanner"
  },

  {
    appName: "planit",
    storageKey:
      "wishlistItems"
  },

  {
    appName: "planit",
    storageKey:
      "worthitPayoffs"
  }
];


let currentUser = null;
let authEpoch = 0;


function normalizeCloudValue(value) {
  if (value === null) {
    return null;
  }

  if (typeof value === "string") {
    return value;
  }

  return JSON.stringify(value);
}


function refreshOwnIt() {
  if (
    typeof window.renderNetWorthPage ===
    "function"
  ) {
    window.renderNetWorthPage();
  }
}


async function loadOwnItForUser(user) {
  const epoch = authEpoch;
  const userId =
    user.uid;


  const appNames = [...new Set(CLOUD_KEYS.map(item => item.appName))];
  const states = new Map(await Promise.all(appNames.map(async appName => [
    appName, await loadUserAppState(userId, appName)
  ])));
  const entries = CLOUD_KEYS.map(({ appName, storageKey }) => ({
    storageKey, value: states.get(appName)?.storage?.[storageKey] ?? null
  }));


  if (
    !currentUser ||
    currentUser.uid !== userId || epoch !== authEpoch
  ) {
    return;
  }


  entries.forEach(
    ({
      storageKey,
      value
    }) => {

      const normalizedValue =
        normalizeCloudValue(value);


      if (
        normalizedValue === null
      ) {
        localStorage.removeItem(
          storageKey
        );

        return;
      }


      localStorage.setItem(
        storageKey,
        normalizedValue
      );
    }
  );


  refreshOwnIt();
}


watchAuthState(async user => {
  const epoch = ++authEpoch;
  currentUser = user;


  if (!user) {
    window.resetWorthItCloudError?.();

    CLOUD_KEYS.forEach(
      ({ storageKey }) => {
        localStorage.removeItem(
          storageKey
        );
      }
    );


    refreshOwnIt();

    window
      .finishWorthItCloudLoading
      ?.();

    return;
  }


  window
    .showWorthItCloudLoading
    ?.();


  try {

    await loadOwnItForUser(
      user
    );


    console.log(
      `OwnIt loaded for ${user.email}`
    );

  } catch (error) {
    if (epoch === authEpoch) window.failWorthItCloudLoading?.("Could not load Net Worth. Please check your connection and reload.");

    console.error(
      "OwnIt cloud load failed:",
      error
    );
  } finally {
    if (epoch === authEpoch) window
      .finishWorthItCloudLoading
      ?.();
  }
});
