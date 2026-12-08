# WorthIt Remaining Fixes - Plain-Language Guide

Baseline: commit `6649de1`. Work started from a clean working tree. These changes are local, uncommitted, and not deployed.

The user approved implementing the remaining audit fixes and explicitly chose to count only explicitly recorded installments as installment debt. Ordinary repeated expenses must not become debt just because their names match.

## What You Will Notice

| Original finding | What changed | What this means in everyday use |
| --- | --- | --- |
| A08 - Account switching | Income bridge and page loading now remember the exact signed-in session that began an operation. Old responses are rejected after sign-out or account changes. | A delayed save for one account cannot be redirected into the next account you sign into. |
| A09 - Older pages overwriting newer data | Financial saves check the currently stored cloud value inside a transaction before replacing it. Quick saves from one page are ordered. Existing restore transactions remain authoritative. | If another tab/app changed the list, the older save stops instead of erasing newer work. Reload and re-enter the rejected change. WorthIt does not guess how to combine conflicting money edits. |
| A10 - Unrelated Spending records | The Income bridge must prove that an existing record belongs to the same Income entry. Conflicting IDs stop the action. | Editing/deleting Income cannot accidentally take over a manually entered Spending record just because a link is wrong. Older unverifiable links stop safely rather than being repaired by guessing. |
| A11 - Unreadable saved data | Bridge mutations and financial-page loading reject broken or wrongly shaped data instead of treating it as an empty list. | A reading error cannot silently turn into replacing your old records with a new, mostly empty list. |
| A12 - Half-completed purchases | Planner completion saves the Spending expense/link, purchase history, Wishlist completion, and removal of the Planner row together. Retries use the same operation identity. | A purchase finishes as one operation. A failed save leaves the cloud unchanged; a lost response can be retried without another expense. Linking an existing expense still creates no new expense. |
| A13 - Backup relationships | Restore checks fee ownership in both directions, account references, and links from purchase history to Spending. | A backup with broken new links is stopped or clearly warned about. An expense deliberately deleted from old history can still appear as unavailable; replacing Spending must not newly break a present link. Older backups without new optional metadata still work. |
| A14 - Incorrect installment inference | Ordinary same-name expenses are no longer inferred as debt. Explicit recurring entries and legacy entries with an explicitly stored installment total remain recognized. New series get separate internal identities. | Repeated rent/food labels no longer become a loan. Two new installment plans with the same name remain separate. This can change today's displayed Net Worth, as approved, without changing balances or saved history. |
| A14 - Monthly obligation display | Scheduled Planner payments are not added a second time through the derived payoff list. Paid-off manual items no longer count as active. Dated rows from another year do not enter this month's Burn. | One scheduled payment is counted once in Burn. A paid-off item does not inflate the active count. Future January dates still count as future obligations across December. |
| A15 - Wishlist/Planner consistency | A wish still linked to Planner cannot be directly deleted or marked purchased in Wishlist. Editing its web link affects only its explicitly linked Planner row. | Remove its Planner date before deleting the wish, or complete its purchase from Planner. No related entries are automatically deleted. An unrelated wish with the same name stays untouched. |
| A15 - Purchased wishes reappearing | Reconciliation preserves purchased status. | A previously purchased wish will not silently turn back into a planned wish merely because a legacy Planner link survives. Existing ambiguous old records are not automatically deleted. |
| A16 - Dates returning after reload | Wishlist reconciliation runs through the existing save path after cloud readiness. Cloud reload skips the old Wishlist migration routine. Relationship repairs preserve unrelated raw fields. | A stale planned date that gets cleared can stay cleared in the cloud; loading the page does not start a new legacy-data migration. |
| A17 - Incorrect historical zero values | Snapshot capture stops on invalid present financial sources rather than calculating from fake empty lists. | A reading/parsing problem will not save a misleading zero Net Worth snapshot over valid data. Genuinely missing optional data still works. |
| A18 - Failed history attempts | Success is remembered by account and Manila date only after capture succeeds. Failed attempts can retry when the app is focused/visible again, with one attempt at a time. | A temporary failure does not suppress another attempt. The 1st/15th schedule remains; missed past dates are not invented. |
| A19 - Unsafe imported identifiers | Dynamic action arguments and attribute values are encoded for their actual HTML/JavaScript contexts. Unsafe account-color values use a display-only fallback. | Quotes or unusual characters in imported identifiers cannot turn the relevant buttons into executable text. Existing IDs are preserved. |
| A20 - False impression that saving works | Failed loading/saving produces an explicit recovery screen. Background forms are disabled; Reload asks before discarding changes that never reached the cloud. Leaving with a financial save pending triggers the browser's standard warning where supported. | You can see that saving has stopped. A canceled Reload leaves the current page/cache in place. After reloading, re-enter any rejected change; there is no automatic offline recovery queue. |
| A21 - Invalid money/calendar input | Planner amounts, manual payoff fields, Spending amounts/accounts/balance adjustments, and recurring dates have final-save validation. Calculator errors stay blocked until AC. | Division by zero, overflowing numbers, negative invalid amounts, impossible dates such as February 31, and due day 32 are rejected before records change. Valid decimal values retain their precision. |
| A22 - Unnecessary work | Page hydration reads each required app document once; Income redraws no longer save financial entries/settings. | Loading needs fewer repeated reads. Hovering a graph or resizing the page does not write your income list back to the cloud. Financial conflict checks require a read when saving; that read is deliberate protection. |
| A23 - Navigation consistency | The shell follows the order already specified in AGENTS.md. | Dashboard, Income, Spending, Wishlist, Planner, Savings, Net Worth. Internal filenames/routes/data ownership remain unchanged. |
| Extra safety found during integration | Empty Income loads no longer invent an example salary. New Planner rows get stable IDs; old purchase/delete dialogs check their original target snapshot instead of trusting a list position. | An empty account shows no fake salary. Sorting or changing a list while a dialog is open cannot silently target a different Planner item. Ambiguous old identical rows are blocked rather than guessed. |

## What Was Deliberately Not Done

- No existing financial records, cloud documents, stored IDs, or historical snapshots were migrated, rewritten, deleted, or repaired during development/testing.
- No Firebase project settings, authentication configuration, Firestore rules, storage-key names, or backup version changed.
- Ordinary account balance arithmetic is unchanged. The approved derived-debt classification and monthly Burn/active-obligation displays changed as explained above.
- No automatic merge of conflicting money changes, no background retry service, and no offline financial save queue was added.
- Existing old installment rows without a shared series identity cannot always be safely separated by source alone. Their existing explicit legacy grouping remains compatible; a manual review/approved migration would be needed to split ambiguous old series. Historical snapshots stay locked.
- Legacy manual-payoff/name override behavior is retained for old inferred groups. New explicitly identified series remain separate from same-name manual payoffs. Avoid entering the same debt twice; name matching is not reliable proof that two entries represent one debt.
- Sub-cent decimal amounts remain supported as before; existing or future values are not silently rounded to cents. A stricter cent-only input policy would need a separate decision.
- A24's global Spending History/search, complete installment-series management, and Dashboard redesign are new features, not missing bug fixes. They were not built in this pass.

## How the Saving Protection Works

WorthIt still stores each app's existing data in the same Firestore locations. Before replacing a financial list, the app checks whether its original copy still matches the cloud copy. The check and replacement happen together, so another tab cannot slip a change between them.

If the copies differ, the older save is rejected. The screen explains that the last change did not reach the cloud. The current local cache is not automatically erased, but choosing Reload explicitly replaces it with the latest cloud data. This is intentionally conservative; it avoids silently merging or discarding somebody else's money changes.

If two rapid saves were made from the same page, they are processed in order. Layout preferences such as graph settings can continue using normal last-saved preference behavior; they do not create financial conflicts. A failed/stale operation from an obsolete signed-in session cannot pause a newer account's saves.

Planner purchases use the existing multi-document transaction helper to save all affected lists together. New purchase history includes optional operation evidence (`plannerPurchaseTarget`) so a retry can prove it is retrying the same completed purchase. New recurring series use optional `installmentSeriesId`; ordinary new Planner rows use their existing supported optional `id` field. These are additions for future user actions, not a migration of old data, and exports preserve them.

## Changed Files

Application changes:

| Files | Purpose |
| --- | --- |
| `public/js/database.js` | Checked/ordered financial writes; pending-save events for multi-document transactions |
| `public/js/cloud-loading.js`, `public/css/worthit-shell.css` | Recoverable error screen, keyboard protection, Reload confirmation, pending-save unload warning |
| `public/js/earnit-sync.js`, `public/js/spendit-sync.js`, `public/js/planit-sync.js`, `public/js/saveit-sync.js` | Expected-value save checks, session guards, strict loading validation, fewer document reads, error reporting |
| `public/js/home-sync.js`, `public/js/ownit-sync.js` | Session-safe reads/error display; fewer OwnIt reads |
| `public/js/earnit-spendit-bridge.js` | Ownership, strict mutation parsing, stable sequential retry, account/session protection |
| `public/js/earnit-app.js` | Financial saves only on changes; no automatically invented sample income |
| `public/js/planner-spendit-purchase.js`, `public/js/planner.js` | Atomic purchases, stale-target protection, stable new entry/series IDs, numeric/date validation, safe rendered identifiers |
| `public/js/wishlist.js` | Linked-action guards, durable reconciliation, purchased-state preservation, safe identifiers; no migration during cloud reload |
| `public/js/savings.js`, `public/js/shared.js` | Safe rendered action arguments/attributes |
| `public/js/spendit-app.js` | Calculator/input protections and safe account/record rendering |
| `public/js/worthit-backup.js` | Newer relationship validation and missing-history warnings |
| `public/js/networth-calculator.js`, `public/js/networth.js`, `public/index.html` | Approved explicit-installment classification and shared current-month Burn calculations |
| `public/js/networth-history.js` | Strict source handling, successful-date tracking, safe eligible-day retry |
| `public/js/worthit-shell.js` | Documented canonical navigation order |

Tests updated: `tests/networth-calculator.test.js`, `tests/networth-history.test.js`.

Tests added: `tests/backup-relationships.test.js`, `tests/cloud-loading.test.js`, `tests/cross-app-recovery.test.js`, `tests/earnit-bridge-safety.test.js`, `tests/input-safety.test.js`, `tests/planner-purchase-safety.test.js`, `tests/render-context-safety.test.js`, `tests/sync-safety.test.js`.

Documentation: this guide and a follow-up pointer in `docs/worthit-health-audit-2026-12-08.md`.

## Verification

All tests use synthetic records, fake DOM objects, or mocked cloud transactions. No real financial account or production Firestore data was accessed for testing. These are meaningful source/control-flow/transaction-plan regressions, but not a live Firebase integration or browser layout certification.

Commands:

```powershell
node --experimental-vm-modules --test tests/*.test.js
node --test tests/*.test.js
Get-ChildItem public/js -Filter *.js | ForEach-Object { node --check $_.FullName }
git diff --check
git status --short --untracked-files=all
```

The VM flag lets tests load real ES modules against fake Firebase dependencies. The ordinary test command remains usable; its backup test runs a child with that flag, so its outer count differs from the fully expanded run.

Intermediate failures were missing helpers in isolated test fixtures and an over-broad function extractor, not production-data failures. The fixtures were corrected without application workarounds. Final results are reported in the completion message.

Final verification: **179/179 expanded tests passed**, with zero failures. The ordinary command passed **171/171 outer tests** (the nine backup module tests are represented by one wrapper there). All **27 application JavaScript files** passed syntax checks, and `git diff --check` passed. No files were staged.

No browser or live cloud tests are claimed. Browser-dependent recovery focus, visual rendering, native unload prompts, and deployed-rule behavior still need a test-account smoke check.

## Short Manual Test Before Deployment

Use a dedicated test account with tiny temporary values, not the real financial account.

1. Open Spending in two tabs. Save a tiny expense in one; try another change from the older tab. It should stop with a clear Reload message, leaving the first expense intact. Reload and re-enter the rejected edit.
2. In Income, add linked income, change its amount/account, then delete with the existing linked-delete choice. Confirm counts/balances and that a manual Spending expense stays intact.
3. Complete one Wishlist-linked Planner purchase using Add to Spending. Verify one expense, one purchased-history item, the Planner row gone, and Wishlist purchased. Reload; there must be no duplicate. Test Link Existing with a different item; no new expense should appear.
4. Try deleting/purchasing a wish while it is still planned. Confirm the explanation. Remove its Planner date before deletion, or use Planner to complete its purchase.
5. In a test profile, simulate a failed load with DevTools Offline, then restore the connection and use Reload. Verify the explanation, confirmation dialog, sign-out access, and that forms cannot be edited behind the error screen.
6. Try Spending `5 / 0 + 1`, then Save. It must refuse. Press AC and try a valid positive decimal. Try Planner February 31, negative payment, and payoff due day 32; each must be rejected.
7. Add two ordinary same-name expenses across months: they must not create installment debt. Add an explicit recurring installment: it should appear as a Planner-managed payoff and its scheduled payment should count once in monthly Burn.
8. Preview backups with transfer fees and purchase links without applying them. Valid backups must preview; newly broken links should be blocked or historical missing expenses clearly warned about.
9. Check navigation, dropdowns, item actions, and the browser console on desktop/mobile. Check that an empty Income account displays an empty state.

No deployment, staging, commit, or push was performed for this batch.
