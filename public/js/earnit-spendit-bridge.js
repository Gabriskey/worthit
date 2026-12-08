import {
  watchAuthState
} from "./auth.js";

import {
  loadUserStorageKey,
  saveUserStorageKey
} from "./database.js";

const SPENDIT_APP =
  "spendit";

const SPENDIT_ACCOUNT_KEY =
  "expensepath-accounts-v1";

const SPENDIT_RECORD_KEY =
  "expensepath-records-v1";

let currentUser = null;
let authEpoch = 0;
let accountListVersion = 0;


let spendItAccounts = [];

function captureAuthSession() {
  if (!currentUser) {
    throw new Error("No signed-in user.");
  }

  return { uid: currentUser.uid, epoch: authEpoch };
}

function isCurrentAuthSession(session) {
  return currentUser?.uid === session.uid &&
    authEpoch === session.epoch;
}

function assertAuthSession(session) {
  if (!isCurrentAuthSession(session)) {
    throw new Error(
      "Your signed-in account changed. Please try again."
    );
  }
}

async function loadSpendItStorage(session, storageKey) {
  assertAuthSession(session);
  const value = await loadUserStorageKey(
    session.uid, SPENDIT_APP, storageKey
  );
  assertAuthSession(session);
  return value;
}

async function saveSpendItStorage(session, storageKey, value, expectedValue) {
  assertAuthSession(session);
  await saveUserStorageKey(
    session.uid, SPENDIT_APP, storageKey, value,
    {
      expectedValue,
      isCurrentSession: () => isCurrentAuthSession(session)
    }
  );
  assertAuthSession(session);
}

function isOwnedEarnItRecord(record, entryId) {
  return record?.source === "earnit" &&
    record.earnItEntryId != null &&
    String(record.earnItEntryId) === String(entryId);
}

function assertLinkedRecordIds(records, entries) {
  for (const entry of entries) {
    const recordId = String(
      entry.spendItRecordId || `earnit_${entry.id}`
    );

    if (records.some(record =>
      record?.id != null &&
      String(record.id) === recordId &&
      !isOwnedEarnItRecord(record, entry.id)
    )) {
      throw new Error(
        "The linked Spending record belongs to another entry or is not verified as EarnIt income."
      );
    }
  }
}


function parseStorageArray(value) {
  if (value === null) {
    return [];
  }

  try {
    const parsed =
      typeof value === "string"
        ? JSON.parse(value)
        : value;

    return Array.isArray(parsed)
      ? parsed
      : [];
  } catch (error) {
    console.error(
      "Could not read SpendIt accounts:",
      error
    );

    return [];
  }
}

function parseStorageArrayForMutation(value, label) {
  if (value === null || value === undefined) {
    return [];
  }

  let parsed;

  try {
    parsed =
      typeof value === "string"
        ? JSON.parse(value)
        : value;
  } catch (error) {
    throw new Error(
      `Could not verify the current Spending ${label}.`
    );
  }

  if (!Array.isArray(parsed)) {
    throw new Error(
      `Could not verify the current Spending ${label}.`
    );
  }

  // Keep a native-array load unchanged for the database comparison.
  return parsed.slice();
}

function createSpendItAccountId() {
  return `acct_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}


function renderSpendItAccounts() {
  const select =
    document.getElementById(
      "spendItAccountSelect"
    );

  if (!select) return;


  const previousValue =
    select.value;


  select.innerHTML = "";


  const placeholder =
    document.createElement(
      "option"
    );

  placeholder.value = "";


  if (!spendItAccounts.length) {
    placeholder.textContent =
      "No Spending accounts found";

    select.appendChild(
      placeholder
    );

    select.disabled = true;

    return;
  }


  placeholder.textContent =
    "Choose Spending account";

  select.appendChild(
    placeholder
  );


  spendItAccounts.forEach(
    account => {
      if (
        !account ||
        !account.id
      ) {
        return;
      }

      const option =
        document.createElement(
          "option"
        );

      option.value =
        String(account.id);

      option.textContent =
        String(
          account.name ||
          "Unnamed account"
        );

      select.appendChild(
        option
      );
    }
  );


  select.disabled = false;


  const previousStillExists =
    spendItAccounts.some(
      account =>
        String(account.id) ===
        previousValue
    );


  if (previousStillExists) {
    select.value =
      previousValue;
  }
}


async function loadSpendItAccounts(
  session
) {
  const version = ++accountListVersion;
  const value =
    await loadSpendItStorage(
      session,
      SPENDIT_ACCOUNT_KEY
    );

  assertAuthSession(session);
  if (version !== accountListVersion) return;

  spendItAccounts =
    parseStorageArray(value);

  renderSpendItAccounts();
}

async function createSpendItAccountForEarnIt(
  accountData
) {
  if (!currentUser) {
    throw new Error(
      "Sign in before creating a Spending account."
    );
  }

  const name =
    String(
      accountData?.name || ""
    ).trim();

  if (!name) {
    throw new Error(
      "Please enter an account name."
    );
  }

  const session = captureAuthSession();
  const rawAccounts = await loadSpendItStorage(
    session,
    SPENDIT_ACCOUNT_KEY
  );
  assertAuthSession(session);
  const accounts =
    parseStorageArrayForMutation(
      rawAccounts, "accounts"
    );

  if (accounts.length) {
    accountListVersion += 1;
    spendItAccounts = accounts;
    renderSpendItAccounts();
    return accounts[0];
  }

  const account = {
    id: createSpendItAccountId(),
    name,
    type: String(accountData?.type || "general"),
    initial: Number(accountData?.initial || 0),
    color: String(accountData?.color || "#24e384")
  };

  accounts.push(account);

  await saveSpendItStorage(
    session,
    SPENDIT_ACCOUNT_KEY,
    JSON.stringify(accounts),
    rawAccounts
  );

  assertAuthSession(session);
  accountListVersion += 1;
  spendItAccounts = accounts;
  renderSpendItAccounts();

  return account;
}

async function syncEarnItEntryToSpendIt(
  entry
) {
  if (!currentUser) {
    throw new Error(
      "No signed-in user."
    );
  }

  if (!entry?.id) {
    throw new Error(
      "EarnIt entry has no ID."
    );
  }

  if (!entry.spendItAccountId) {
    throw new Error(
      "No SpendIt account selected."
    );
  }

  const session = captureAuthSession();
  const rawRecords =
    await loadSpendItStorage(
      session,
      SPENDIT_RECORD_KEY
    );

  assertAuthSession(session);
  const records =
    parseStorageArrayForMutation(
      rawRecords, "records"
    );

  assertLinkedRecordIds(records, [entry]);

  const existingIndex =
    records.findIndex(
      record =>
        isOwnedEarnItRecord(record, entry.id)
    );

  const existingRecord =
    existingIndex >= 0
      ? records[existingIndex]
      : null;

  const recordId =
    existingRecord?.id ??
    (entry.spendItRecordId || `earnit_${entry.id}`);

  const now =
    Date.now();

  const spendItRecord = {
    ...(existingRecord || {}),

    id: recordId,

    type: "income",

    amount:
      Number(entry.salary || 0),

    accountId:
      String(
        entry.spendItAccountId
      ),

    category: "Income",
    subcategory: "",

    description:
      String(
        entry.job || ""
      ).trim(),

    date:
      String(
        entry.date || ""
      ),

    time:
      String(
        entry.paidTime || ""
      ),

    source: "earnit",

    earnItEntryId:
      String(entry.id),

    createdAt:
      existingRecord?.createdAt ||
      now,

    updatedAt:
      now
  };

  if (existingIndex >= 0) {
    records[existingIndex] =
      spendItRecord;
  } else {
    records.unshift(
      spendItRecord
    );
  }

  await saveSpendItStorage(
    session,
    SPENDIT_RECORD_KEY,
    JSON.stringify(records),
    rawRecords
  );

  assertAuthSession(session);
  return spendItRecord;
}

async function renameEarnItCompanyInSpendIt(
  earnItEntries,
  companyName
) {
  if (!currentUser) {
    throw new Error(
      "No signed-in user."
    );
  }

  const session = captureAuthSession();
  const safeEntries =
    Array.isArray(earnItEntries)
      ? earnItEntries.filter(
          entry => entry?.id
        )
      : [];

  if (!safeEntries.length) {
    return 0;
  }

  const entryIds =
    new Set(
      safeEntries.map(
        entry => String(entry.id)
      )
    );

  const rawRecords =
    await loadSpendItStorage(
      session,
      SPENDIT_RECORD_KEY
    );

  assertAuthSession(session);
  const records =
    parseStorageArrayForMutation(
      rawRecords, "records"
    );

  assertLinkedRecordIds(records, safeEntries);
  let updatedCount = 0;

  const nextRecords =
    records.map(record => {
      /*
        Only EarnIt-created records can be
        changed by a company rename.
      */
      if (
        record?.source !== "earnit"
      ) {
        return record;
      }

      const matchesEntryId =
        entryIds.has(
          String(
            record.earnItEntryId ||
            ""
          )
        );

      if (
        !matchesEntryId
      ) {
        return record;
      }

      if (
        record.description === companyName
      ) {
        return record;
      }

      updatedCount += 1;

      return {
        ...record,
        description: companyName
      };
    });

  if (!updatedCount) {
    return 0;
  }

  await saveSpendItStorage(
    session,
    SPENDIT_RECORD_KEY,
    JSON.stringify(nextRecords),
    rawRecords
  );

  assertAuthSession(session);
  return updatedCount;
}

async function deleteEarnItEntryFromSpendIt(
  entry
) {
  if (!currentUser) {
    throw new Error(
      "No signed-in user."
    );
  }

  if (!entry?.id) {
    throw new Error(
      "EarnIt entry has no ID."
    );
  }

  const session = captureAuthSession();
  const rawRecords =
    await loadSpendItStorage(
      session,
      SPENDIT_RECORD_KEY
    );

  assertAuthSession(session);
  const records =
    parseStorageArrayForMutation(
      rawRecords, "records"
    );

  assertLinkedRecordIds(records, [entry]);

  const nextRecords =
    records.filter(
      record =>
        !isOwnedEarnItRecord(record, entry.id)
    );

  /*
    Nothing linked was found.
    That is safe — there is simply
    nothing in SpendIt to delete.
  */
  if (
    nextRecords.length ===
    records.length
  ) {
    return false;
  }

  await saveSpendItStorage(
    session,
    SPENDIT_RECORD_KEY,
    JSON.stringify(nextRecords),
    rawRecords
  );

  assertAuthSession(session);
  return true;
}

async function deleteAllEarnItEntriesFromSpendIt(
  earnItEntries
) {
  if (!currentUser) {
    throw new Error(
      "No signed-in user."
    );
  }

  const session = captureAuthSession();
  const safeEntries =
    Array.isArray(earnItEntries)
      ? earnItEntries.filter(entry => entry?.id)
      : [];

  if (!safeEntries.length) {
    return 0;
  }

  const entryIds =
    new Set(
      safeEntries
        .map(entry =>
          String(
            entry?.id || ""
          )
        )
        .filter(Boolean)
    );

  const rawRecords =
    await loadSpendItStorage(
      session,
      SPENDIT_RECORD_KEY
    );

  assertAuthSession(session);
  const records =
    parseStorageArrayForMutation(
      rawRecords, "records"
    );

  assertLinkedRecordIds(records, safeEntries);
  const nextRecords =
    records.filter(record => {

      /*
        Never touch manually created
        SpendIt records.
      */
      if (
        record?.source !== "earnit"
      ) {
        return true;
      }

      const matchesEntryId =
        entryIds.has(
          String(
            record.earnItEntryId ||
            ""
          )
        );

      return !matchesEntryId;
    });

  const deletedCount =
    records.length -
    nextRecords.length;

  if (!deletedCount) {
    return 0;
  }

  await saveSpendItStorage(
    session,
    SPENDIT_RECORD_KEY,
    JSON.stringify(nextRecords),
    rawRecords
  );

  assertAuthSession(session);
  return deletedCount;
}

watchAuthState(async user => {

  authEpoch += 1;
  currentUser = user;

  spendItAccounts = [];
  renderSpendItAccounts();


  if (!user) {
    return;
  }

  const session = captureAuthSession();
  try {
    await loadSpendItAccounts(
      session
    );
  } catch (error) {
    if (!isCurrentAuthSession(session)) return;

    console.error(
      "Could not load SpendIt accounts into EarnIt:",
      error
    );

    renderSpendItAccounts();
  }

});


window.getSpendItAccountsForEarnIt =
  function() {
    return spendItAccounts.map(
      account => ({
        ...account
      })
    );
  };

window.createSpendItAccountForEarnIt =
  createSpendItAccountForEarnIt;

  window.syncEarnItEntryToSpendIt =
  syncEarnItEntryToSpendIt;

  window.renameEarnItCompanyInSpendIt =
  renameEarnItCompanyInSpendIt;

  window.deleteEarnItEntryFromSpendIt =
  deleteEarnItEntryFromSpendIt;

  window.deleteAllEarnItEntriesFromSpendIt =
  deleteAllEarnItEntriesFromSpendIt;
