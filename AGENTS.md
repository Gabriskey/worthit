# WorthIt Development Instructions

WorthIt is a personal finance web app hosted on Firebase.

The developer using this repository is still learning web development, so changes should be small, understandable, and easy to review.

---

## Project Structure

Firebase Hosting deploys only the `/public` directory.

Main apps:

- EarnIt — income and earnings tracking
- SpendIt — accounts, income, expenses, and transaction records
- PlanIt — financial planning and wishlist tools
- SaveIt — savings goals
- OwnIt — net worth calculations derived from other WorthIt data

Shared code lives primarily in:

- `/public/js`
- `/public/css`

Do not create duplicate root copies of files that already belong inside `/public`.

---

## User-Facing Names Vs Internal Names

WorthIt's visible navigation order is:

`Dashboard | Income | Wallet | Wishlist | Planner | Savings | Net Worth`

Preserve this order for future visible navigation changes unless the user requests otherwise.

| User-facing section | Internal name and route | Cloud data ownership |
| --- | --- | --- |
| Dashboard | Home, `/` | Read-only dashboard |
| Income | EarnIt, `/earnit/` | `earnit` Firestore app document |
| Wallet | SpendIt, `/spendit/` | `spendit` Firestore app document |
| Wishlist | `/wishlist.html` | Owned and synced internally by PlanIt, in the `planit` Firestore app document |
| Planner | PlanIt, `/planner.html` | `planit` Firestore app document |
| Savings | SaveIt, `/savings.html` | `saveit` Firestore app document |
| Net Worth | OwnIt, `/networth.html` | Read-only derived page with no independent financial Firestore document |

The plain-language names are user-facing only. Do not rename internal implementation identifiers unless the user explicitly requests an architecture or data migration. In particular, preserve existing filenames, app-name values such as `earnit`, `spendit`, `planit`, and `saveit`, `source: "earnit"`, `spendItAccountId`, `spendItRecordId`, cloud-save helpers such as `savePlanItKeyToCloud()` and `saveSaveItToCloud()`, Firestore document names, localStorage keys, routes, and folder names.

Do not perform broad internal search-and-replace operations such as `EarnIt` to `Income`, `SpendIt` to `Wallet`, `PlanIt` to `Planner`, `SaveIt` to `Savings`, or `OwnIt` to `Net Worth`.

### Wishlist And Planner

Wishlist and Planner are separate top-level user-facing navigation sections. Internally, they remain one PlanIt data system: Wishlist uses `planit-sync.js`, shares the `planit` Firestore document, retains existing Wishlist <-> Planner links, and keeps `wishlistItems` as a PlanIt-owned storage key. Do not create a separate Wishlist Firestore document or sync architecture unless explicitly requested.

---

## Firebase

WorthIt uses:

- Firebase Hosting
- Firebase Authentication
- Cloud Firestore
- localStorage as a local browser cache

Firestore data is user-specific.

Existing Firebase configuration and user data must be treated as production data.

### Never do these unless explicitly requested

- Do not deploy except Firebase Hosting under the standing authorization below.
- Do not deploy Firestore rules.
- Do not change the Firebase project ID.
- Do not change Firebase configuration.
- Do not delete Firestore documents.
- Do not perform database migrations.
- Do not modify authentication configuration.
- Do not reset or clear user data.

### Standing Hosting Deployment Authorization

Codex is authorized to deploy requested application changes automatically after successful implementation and validation. Use exactly:

```powershell
firebase.cmd deploy --only hosting --project worthitright --account ryantoy423@gmail.com
```

This authorization covers Firebase Hosting only. Do not deploy if tests fail, during inspection-only or audit-only tasks, or when the user says not to deploy. Identify unrelated uncommitted application changes before including them in a deployment. Never automatically deploy Firestore rules, change Firebase configuration, or modify production financial data for testing. Verify deployment success and report the result. Explicit task restrictions take precedence.

---

## Data Safety

Preserving existing user data is a top priority.

Do not rename, remove, or change the meaning of existing localStorage keys or Firestore storage keys unless explicitly requested.

Important existing storage includes data for:

- EarnIt
- SpendIt
- PlanIt
- SaveIt
- shared WorthIt settings

Do not assume an empty localStorage value means the user's cloud data is empty.

Do not add automatic destructive migrations.

When changing synchronization logic:

1. Inspect the existing Firebase and localStorage behavior first.
2. Preserve backwards compatibility.
3. Avoid overwriting sibling data.
4. Never delete unrelated records.
5. Prefer stable IDs when linking records between apps.

---

## Net Worth History V1

Net Worth history is captured client-side only when a signed-in user opens a normal WorthIt section on the 1st or 15th of the month in `Asia/Manila`, beginning on `2026-09-15`. Each date uses one document at `users/{uid}/netWorthSnapshots/{YYYY-MM-DD}`. The current eligible-day snapshot is refreshed after relevant Wallet or PlanIt source saves; after that Manila date ends, it becomes historical and locked. Missed dates remain missing; never backfill or fake a historical date.

If WorthIt later moves to Blaze, a scheduler/backend capture may be added so snapshots can run while the app is closed. It must reuse the canonical Net Worth calculator and must never fabricate or backdate snapshots.

---

## EarnIt and SpendIt

EarnIt and SpendIt have an existing linked-record system.

An EarnIt income can create a corresponding SpendIt income.

Linked SpendIt records may contain fields such as:

- `source: "earnit"`
- `earnItEntryId`
- a stable linked SpendIt record ID

Existing behavior includes:

- creating a SpendIt income from EarnIt
- editing the linked record
- moving it to another SpendIt account
- optionally deleting the linked SpendIt record
- optionally deleting linked SpendIt records when clearing EarnIt entries

Never delete manually created SpendIt transactions when modifying EarnIt-linked records.

Before changing this bridge, inspect:

- `/public/earnit/index.html`
- `/public/js/earnit-spendit-bridge.js`
- `/public/js/earnit-sync.js`
- `/public/js/spendit-sync.js`
- `/public/spendit/index.html`

---

## Editing Rules

Before editing:

1. Inspect the relevant existing implementation.
2. Search for related functions and storage keys.
3. Understand how the feature currently saves and loads data.
4. Prefer extending existing code over creating duplicate systems.

While editing:

- Make the smallest reasonable change.
- Do not refactor unrelated code.
- Do not rename files unnecessarily.
- Preserve current UI and behavior unless the request requires changing them.
- Keep existing coding style where practical.
- Do not replace working systems just because another architecture may be cleaner.
- Do not silently remove features.
- Do not introduce new frameworks unless explicitly requested.

---

## Git Rules

TPCTC = Test Passed, Committed, Tree Clean. This means the requested implementation was successfully tested, committed, pushed, and the working tree is clean. The abbreviation does not authorize automatic commits or pushes; wait for an explicit request.

Git is used as the project's safety/checkpoint system.

Do not:

- run `git commit`
- run `git push`
- create branches
- rewrite Git history
- reset commits

unless explicitly requested.

The human developer reviews and commits changes manually.

Before making significant changes, check the current repository state when appropriate.

After making changes, report which files were modified.

---

## Codex Task Workflow

For each coding task:

### Before making changes

Briefly explain:

- what files appear relevant
- what existing behavior you found
- what you plan to change

Then make the requested changes.

### Implementation, Validation, And Release

1. Inspect the repository and current Git status.
2. Implement the requested changes, preserving existing user work.
3. Run relevant automated tests and syntax checks.
4. Run `git diff --check`.
5. Review the changes for unintended modifications; identify any unrelated uncommitted application changes before deployment.
6. If validation passes, automatically deploy requested application changes to Firebase Hosting using the exact command above, subject to the stated exceptions.
7. Verify the deployment succeeded.
8. Report every changed file, what changed and why, tests/results, data-safety considerations, deployment result, and exact manual live-test steps. Keep explanations beginner-friendly and include lines added/removed.
9. Wait for the user's live-test confirmation before committing or pushing, unless explicitly instructed otherwise. Confirmation alone does not authorize automatic commits or pushes; retain the existing Git rules.

Inspection-only, audit-only, and explicitly no-deploy tasks must not deploy. Do not stage, commit, or push automatically.

---

## Testing

Prefer safe, reversible tests.

For features involving money or linked records:

- use tiny temporary values when possible
- verify record counts before and after
- verify balances
- verify edits do not create duplicates
- verify manual SpendIt records remain untouched

When testing deletion behavior, never use real production data unnecessarily.

---

## Scope Discipline

Only change what the task requires.

For example, if asked to modify EarnIt:

Do not also redesign SpendIt, OwnIt, authentication, Firebase configuration, or unrelated UI unless required for the requested behavior.

If a requested change appears to require a risky migration or destructive data operation, stop and explain the risk before performing it.

---

## Developer Preference

The developer prefers:

- incremental changes
- simple explanations
- minimal code edits
- preservation of existing functionality
- explicit testing instructions

Avoid unnecessary abstractions or large rewrites.

When possible, explain new concepts in plain language.
