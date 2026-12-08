# WorthIt Health Audit - 2026-12-08

Follow-up: the approved remaining bug fixes are described in [WorthIt audit fixes and user guide](worthit-audit-fixes-2026-12-08.md). This original report records the audit baseline; its outstanding-finding descriptions are historical, not the current implementation status.

## 1. Executive Summary

Baseline: `ed15b553db2df0c3c31a0755d94e75a13d2c01d6` (`Polish Spending entry modal and account summary`).

WorthIt has working core CRUD, stable Income/Spending record links, a shared Net Worth calculator, and a conservative centralized restore transaction. The largest remaining risks are whole-list concurrent writes, authentication changes during bridge operations, Planner installment inference, and multi-step purchase completion. Passing syntax checks does not establish financial integrity in those scenarios.

This pass records 24 findings: **0 Critical, 9 High, 10 Medium, 4 Low, 1 Enhancement**. Seven findings received small fixes; 17 remain recommendations or require a separate approved implementation. No production data was read or modified for this audit. Findings are source-confirmed or reproduced with synthetic in-memory fixtures; they are not claims of observed production corruption.

The baseline working tree was already dirty:

```text
 M public/css/spendit.css
 M public/js/spendit-app.js
 M public/spendit/index.html
```

These are the previous Account Details cleanup: removing Income/Expenses cards and their detail-only sums, with a two-column Balance/Records layout. They were preserved exactly. They are not counted as new audit fixes.

Scope: all seven pages; all 27 public JS files were included in syntax validation, with focused source tracing through CRUD, shared helpers, sync, bridge, calculator, backup, history, and shell code. This was not a complete interactive browser certification of every workflow.

## 2. Findings Fixed

### A01 - High - User text interpreted as markup

- Feature/files: names and account labels in `networth.js`, `savings.js`, `wishlist.js`, `planner.js`; Google profile label/email in `auth-shell.js`; helpers in `shared.js`.
- Root cause: user-controlled names were interpolated directly into `innerHTML`; Planner/Wishlist links were also interpolated directly into `href` attributes.
- Reproduction: use a synthetic name containing `<img ...>` or quotes, then render the corresponding list. Previously the output contained a real HTML element instead of literal text. A restored `javascript:` link also reached an anchor.
- Expected/actual: names should be text and links should be safe web URLs; previously names could become markup and link protocols were not checked at rendering.
- Fix: escape visible names, collection symbols/options, payoff categories, and linked account names; use text nodes for profile data; restrict rendered links to HTTP/HTTPS and escape their attributes. Invalid/unsafe links render as `#`; stored values are untouched.
- Risk: Low for these rendering contexts. Automatically fixed: Yes. Shared helpers load before consumers on the affected pages.
- Verification: isolated helper tests, actual Net Worth rendering fixture, and auth-shell profile rendering fixture. **Not a complete XSS clearance**: imported IDs and other metadata still need A19.

### A02 - Medium - Savings malformed edits silently save zero or change sign

- Feature/file: `savings.js`, `updateSavingsField()` and `addSavingsGoal()`.
- Root cause: broad character removal plus `Number(...) || 0` converted malformed input to zero; Target removed minus signs. Creation did not explicitly reject nonfinite values.
- Reproduction: edit Saved to `1.2.3`, or Target to `-50`. Previously the saved value could become zero or positive 50.
- Expected/actual: reject invalid edits and retain the old value; previously the goal changed.
- Fix: parse a complete decimal value after removing display grouping/peso/whitespace; require finite Saved >= 0 and Target > 0. Reject before save and restore display through the existing render. Creation explicitly checks finite values.
- Risk: Low; future saves only. Automatically fixed: Yes. No legacy goals rewritten. Existing allocation-capacity validation remains in place.
- Verification: malformed strings, Infinity, negatives, zero Saved, `.5`, grouped peso decimals; invalid edits produce no storage writes and retain previous values.

### A03 - High - Nonempty Planner data crashes restore validation

- Feature/file: `worthit-backup.js`, `validateFinancePlanner()`.
- Root cause: `assertRecord(entry, location)` followed by a line beginning `[` was parsed as indexing the function's undefined return value, due to automatic semicolon insertion rules.
- Reproduction: preview a valid v1 backup containing one ordinary Planner entry.
- Expected/actual: preview succeeds; previously it threw a TypeError before record validation.
- Fix: explicitly terminate the assertion statement. Risk: Low. Automatically fixed: Yes.
- Verification: full v1 backup validation with nonempty Planner data, duplicate-ID rejection, malformed-record rejection, and empty-array handling.

### A04 - Medium - Restore rejects app-created undated Planner entries

- Feature/files: validator in `worthit-backup.js`; creators in `planner.js` (`addMonth`, `addGlobal`) and `wishlist.js` (`convertWishlistToPlannerEntry`).
- Root cause: creators store `date: null`, while validation required every present date to be a string.
- Reproduction: export an undated Planner entry and preview that export. After A03 is addressed, the original date validator still rejects it.
- Expected/actual: current app data round-trips; previously its valid null date failed.
- Fix: permit null only for the optional Planner date. Objects, arrays, and numeric date values remain invalid. No schema or backup-version change.
- Risk: Low. Automatically fixed: Yes. Verification: dated/null/absent-date fixtures; invalid types still rejected; original serialized string preserved.

### A05 - Low - Income source Notes cannot be cleared

- Feature/file: `earnit-app.js`, `saveCompanyEdits()`.
- Root cause: empty `newNotes` fell back to the previous note.
- Reproduction: clear an existing source note, Save, reopen. Previously the old note returned.
- Fix/expected: save the explicitly entered empty note. Risk: Low. Automatically fixed: Yes.
- Verification: execute the real save function with synthetic settings and an empty Notes input; settings retain an empty string. No bridge matching behavior changed.

### A06 - Medium - Planner Save Link reads the wrong input and references unavailable functions

- Feature/files: `planner.js`, `savePlannerLink()`; actual field is `plannerLinkEditInput` in `planner.html`.
- Root cause: Save looked up nonexistent `plannerLinkInput`; linked items then called Wishlist-only loaders/savers not loaded by the Planner page.
- Reproduction: open a Planner row's Edit Link modal, enter a URL, Save; an unlinked row could lose its URL, while a linked row could throw.
- Fix: read the existing modal input and use `syncWishlistLinkFromPlannerEntry()`, also used by the existing Remove Link path. Only an explicit `wishlistId` is updated; unrelated same-name wishes are not touched.
- Risk: Low. Automatically fixed: Yes. Verification: execute real Save Link with in-memory Planner and Wishlist data; both linked URLs update, unrelated same-name item stays unchanged.

### A07 - Low - Wishlist's mobile layout is overridden by later CSS

- Feature/file: `public/css/styles.css`.
- Root cause: final unconditional eight-column table rules occur after the <=900px one-column rule at equal specificity.
- Reproduction: evaluate the cascade at 390px; the later desktop grid wins, squeezing all columns into the phone width.
- Fix: restore the existing <=900px one-column rule after the final alignment rules. No desktop redesign.
- Risk: Low. Automatically fixed: Yes. Verification: source/cascade review only; visual browser verification remains required.

## 3. Findings Requiring Separate Approval or Follow-up

The entries below were not automatically changed. Each proposed change needs focused regression coverage and review of the affected writers or product behavior.

### A08 - High - Auth changes can redirect an Income bridge write

- Location: `earnit-spendit-bridge.js`, sync/rename/delete methods; reads and writes separately use mutable `currentUser.uid`.
- Root cause/reproduction: pause user A's read, switch auth to B, resolve A's read; a synthetic bridge run writes A's retrieved list under B's document.
- Expected/actual: cancel obsolete operations; current code can write to B. Owner rules do not prevent B from writing B's document.
- Recommendation: capture UID plus auth generation at operation start; check after awaits and before side effects; use the captured UID consistently, including account-list loads.
- Risk: Medium, because every mutation path and sign-out/re-sign-in sequence must be covered. Priority P0. Auto-fixed: No. Verification: deferred-promise synthetic reproduction, no real accounts.

### A09 - High - Whole-list stale writes can silently lose newer financial records

- Location: all app sync writers, `spendit-app.js` save paths, `earnit-app.js` `renderAll()`, `database.js` `saveUserStorageKey()`.
- Root cause: sibling keys are merged safely, but a single serialized list is replaced wholesale without comparing it to its previously loaded cloud version.
- Reproduction: two tabs load `[]`; A saves record one; B saves record two from its old list. Final value contains only two. An old tab can also undo a restore or a bridge-created income. Income rendering itself calls saves.
- Expected/actual: preserve both or reject a stale save; currently last writer wins silently.
- Recommendation: compare-and-set conflict detection against the loaded value, then explicit refresh/resolve UX. A transaction around an already stale replacement is insufficient. Cover every writer before changing semantics.
- Risk: High; shared persistence behavior. Priority P0. Auto-fixed: No. Verification: synthetic interleaved whole-value writes and source tracing.

### A10 - High - Incorrect linked ID can overwrite/delete a manual Spending record

- Location: `earnit-spendit-bridge.js`, `syncEarnItEntryToSpendIt()` and `deleteEarnItEntryFromSpendIt()`.
- Root cause/reproduction: an ID match succeeds without proving EarnIt ownership. A synthetic entry pointing to manual expense ID `manual` overwrites/deletes that manual expense. Bulk deletion already checks source ownership.
- Expected/actual: preserve unrelated manual data; direct matching bypasses that guarantee.
- Recommendation: require proven `source: "earnit"` and matching entry ownership; reject conflicting IDs. Decide compatibility for old linked records missing ownership metadata before rollout.
- Risk: Medium; legacy linkage compatibility. Priority P0. Auto-fixed: No. Verification: synthetic matching-ID fixtures.

### A11 - High - Malformed bridge source data is replaced as if empty

- Location: `earnit-spendit-bridge.js`, permissive `parseStorageArray()` used by record mutations.
- Reproduction/root cause: return broken JSON or a structured non-array from the records read; parser returns `[]`, and syncing one income saves a replacement one-record list.
- Expected/actual: stop with an error and zero writes; current mutation can overwrite unreadable existing data.
- Recommendation: use a throwing parser for mutations, retaining permissive parsing only for display. Preserve truly missing values as empty where currently supported. No automatic repair of malformed stored data.
- Risk: Medium due to existing legacy formats. Priority P0. Auto-fixed: No. Verification: synthetic invalid JSON/non-array loader responses.

### A12 - High - Planner purchase completion is not one recoverable operation

- Location: `planner-spendit-purchase.js` `createPlannerPurchaseExpense()`; `planner.js` `savePlannerPurchaseExpense()` / `finalizePlannerPurchase()`; PlanIt saves.
- Root cause: Spending expense commits first; purchase history, Wishlist state, and Planner removal are separate writes. PlanIt save errors are logged/caught rather than awaited by finalization.
- Reproduction: commit the expense, interrupt/fail completion, then refresh and retry the still-present Planner item. A fresh expense ID can create a second expense. Concurrent Link Existing validations can also both approve one expense.
- Expected/actual: one purchase, one expense or proven link; success of the first write does not guarantee completion.
- Recommendation: stable purchase operation identity and a transaction covering affected app keys; explicit recovery that reuses an already committed expense. Add interrupted-write and concurrent-link tests.
- Risk: High; cross-app transaction scope, not a cosmetic retry button. Priority P1. Auto-fixed: No. Verification: source-confirmed failure ordering; no live failure injection.

### A13 - Medium - Restore does not validate newer purchase/transfer relationships

- Location: `worthit-backup.js`, record/purchased-item validators and relationship blockers.
- Root cause: newer `transferFeeRecordId`, `transferRecordId`, purchased `spendItRecordId`, and `spendingLinkMode` are preserved but not validated as related fields.
- Reproduction: synthetic backup references a nonexistent generated fee or purchase expense; Replace planning can report zero blockers.
- Expected/actual: check the resulting graph; fields are retained but dangling/wrong-ownership links can pass.
- Recommendation: optional-field type checks and reciprocal transfer ownership/account checks; resolve purchase expense links against resulting data, including surviving purchases when only Spending is replaced. Keep older missing metadata valid.
- Risk: Medium; restore blocker policy and legitimate historical missing links need review. Priority P1. Auto-fixed: No. Verification: synthetic validator/plan fixture.

### A14 - High - Installment identity and financial inference remain label/month based

- Location: `networth-calculator.js` `getRecurringPlannerPayoffs()`; `shared.js` consumers; Home/OwnIt burn formulas; `planner.js` month storage.
- Root cause: lowercase labels group entries, with no stable series ID and no requirement that entries carry `recurring: true`. Month names have no year identity. Same-name manual payoffs suppress inferred Planner payoffs.
- Reproduction: ordinary `Same label` entries in November and December, amount 10 each, produce one inferred liability of 20. Labels normalizing to the same generated ID can also collide. Current-month planner 10 plus inferred monthlyDue 10 produces Burn 20 for that one obligation.
- Expected/actual: unrelated expenses should not become one installment; financial totals depend on inference. The intended treatment of installment burn and original/remaining debt requires a product decision.
- Recommendation: stable series identity and explicit year-aware planning semantics, with a reviewed legacy compatibility plan. Never auto-group/delete/migrate legacy records by label. Reuse the canonical calculator after semantics are approved.
- Risk: High; could change historical/current totals. Priority P1. Auto-fixed: No. Verification: executed synthetic inference example and source-traced burn sum. No financial formula changed.

### A15 - Medium - Wishlist lifecycle can leave or revive Planner relationships

- Location: `wishlist.js` `deleteItem()`, `markWishlistPurchased()`, `getSyncedWishlistItems()`.
- Root cause: deleting a wish removes only the wish; marking it purchased does not remove/resolve an existing Planner entry. Reconciliation treats any surviving Planner relationship as planned.
- Reproduction: plan a synthetic wish, mark purchased, reconcile: `purchased -> planned`, with Planner entry still present. Deleting the wish leaves the Planner entry's `wishlistId` dangling.
- Expected/actual: deliberate, consistent ownership when purchasing/deleting linked wishes; current paths disagree with Planner-origin completion.
- Recommendation: explicit unlink/resolve policy and shared confirmation UX; route purchase completion through the existing approved Spending choice where appropriate. Do not silently cascade-delete data.
- Risk: Medium; relationship/product semantics. Priority P1. Auto-fixed: No. Verification: executed purchase/reconciliation fixture; source-traced deletion.

### A16 - Medium - Hydration reconciliation changes can remain local only

- Location: `planit-sync.js` `loadPlanItForUser()` and `wishlist.js` `reloadPlanItWishlistFromStorage()`.
- Root cause: Wishlist reconciliation runs during reload before `cloudReady = true`; its existing save helper returns early. `lastKnownValues` still reflects the old cloud value.
- Reproduction: hydrate cloud with a stale planning link; reconciliation clears it locally, but its cloud save is skipped; next fresh hydration retrieves the old link again.
- Expected/actual: intentional repairs should persist or be clearly read-only; current ordering masks stale cloud state.
- Recommendation: review an explicit post-hydration reconciliation-save step after readiness, with identity checks and repeat-load tests. Do not add a generic queue as an incidental fix.
- Risk: Medium; changes synchronization timing. Priority P1. Auto-fixed: No. Verification: source/control-flow trace, not live cloud testing.

### A17 - Medium - Malformed snapshot sources become plausible zero totals

- Location: `networth-history.js` storage parsing and `captureNetWorthSnapshot()`.
- Root cause/reproduction: malformed present accounts JSON is converted to `[]`; an eligible-day synthetic capture then builds a zero snapshot. Missing and corrupt sources are conflated.
- Expected/actual: skip capture and preserve a valid existing snapshot on invalid input; current defaulting can replace it before the day becomes locked.
- Recommendation: distinguish missing optional values from invalid present values; fail capture on invalid financial sources. Never repair historical snapshots automatically.
- Risk: Medium; capture semantics. Priority P1. Auto-fixed: No. Verification: synthetic malformed-source capture.

### A18 - Medium - Failed snapshot attempt is remembered as captured

- Location: `networth-history.js` `initializeNetWorthHistoryCapture()`.
- Root cause: UID is added to `capturedUserIds` before capture succeeds, without a date key.
- Reproduction: fail the first eligible-day capture; sign out and in as the same user without page reload. The auth callback skips another attempt. A relevant save/reload can still trigger capture, so this is not permanent loss by itself.
- Expected/actual: allow another explicit eligible-day attempt after failure; current auth attempt is suppressed.
- Recommendation: successful UID/date tracking plus an in-flight guard, with no backfilling and no new background retry service.
- Risk: Medium. Priority P2. Auto-fixed: No. Verification: source/control-flow confirmation; browser retry sequence still needs testing.

### A19 - High - Imported identifiers still reach inline executable contexts

- Location: `worthit-backup.js` `stableId()`; dynamically generated `onclick` / `onblur` attributes in Wishlist, Savings, Spending, and purchase lists; color/type metadata also merits contextual validation.
- Root cause: arbitrary nonempty string IDs are accepted, then interpolated into JavaScript string literals inside HTML attributes. HTML escaping alone is insufficient for that nested context.
- Reproduction: synthetic accepted ID containing an apostrophe reaches a generated inline handler and breaks its string literal. Maliciously crafted metadata has script-injection potential. No exploit was run in a browser/account.
- Expected/actual: an ID is data, never executable code; current render paths do not fully guarantee this for imported values.
- Recommendation: data attributes plus listeners, or correct serialization for both contexts, preserving original IDs. Add malicious/quoted-ID render tests and validate color/type display contexts. Do not rename IDs or impose a migration.
- Risk: Medium; broad handler coverage needed. Priority P1. Auto-fixed: No. Verification: source/grammar trace. A01 only addresses the specifically listed text/link contexts.

### A20 - Medium - Cloud-load failure can leave writable UI without persistence

- Location: EarnIt/SpendIt/PlanIt/SaveIt sync modules and their normal save paths.
- Root cause: failed hydration ends loading but leaves `cloudReady` false; saves can update local cache/render successful UI while cloud helpers return early. On refresh, cloud can replace those edits. This concerns the failed-load path, not the earlier signed-out PlanIt testing false alarm.
- Reproduction: fail initial hydration, dismiss loading, then make a normal local edit. The readiness check prevents a cloud write without a dedicated unsynced-edit recovery flow.
- Expected/actual: block editing or clearly retain pending local changes; current user feedback can imply durable success.
- Recommendation: explicit failed-load/readiness UI with Retry/Refresh and a reviewed editing policy. Do not silently enqueue or overwrite data.
- Risk: Medium; persistence UX across apps. Priority P1. Auto-fixed: No. Verification: source/control-flow trace only.

### A21 - Medium - Planner calendar and numeric edge validation is incomplete

- Location: `planner.js` `addMonthly()`, `addPayoff()`, inline numeric parsing.
- Root cause: recurring date strings combine day 1..31 with any selected month; payoff due day relies on input attributes, and some numeric checks use comparisons without finite-value checks.
- Reproduction: select February with day 31; constructed date is impossible. Programmatic or permissive-form inputs can also pass nonfinite payoff values or out-of-range due days. Reachability of every malformed value through browser-native number inputs needs live verification.
- Expected/actual: valid calendar dates and finite values; string construction does not guarantee either.
- Recommendation: final-boundary validation and an explicit short-month policy (reject vs last-day rule). Preserve existing records. Do not silently change dates or round stored legacy values.
- Risk: Medium for date-policy decisions. Priority P2. Auto-fixed: No. Verification: source construction review; no claim all browser input variants were reproduced.

### A22 - Low - Repeated document requests and redraw work

- Location: `database.js` `loadUserStorageKey()` and app sync modules; `earnit-app.js` `renderAll()` / resize listener.
- Root cause: each requested key calls the full app-document loader (PlanIt requests nine keys from one document); Income resize redraw also invokes save paths.
- Reproduction: instrument a mock loader during PlanIt hydration and count calls. Source has nine helper invocations; actual billed/network reads may be coalesced/cached by the SDK and were not measured.
- Recommendation: one app-state read per document within a hydration operation; separate visual redraws from financial saves in a later scoped change. Profile before broader caching work.
- Risk: Medium for sync/save timing, Low for measurement. Priority P2. Auto-fixed: No. Verification: static call-count analysis; no production performance measurements.

### A23 - Low - Navigation documentation and implementation disagree

- Location: `AGENTS.md` canonical order vs `worthit-shell.js` `MAIN_NAV`.
- Reproduction: docs list Income before Spending; current visible shell lists Spending before Income.
- Expected/actual: one intentional documented order; this may be stale documentation from a later approved UI change.
- Recommendation: confirm the desired order, then update the documentation or shell only. No unsolicited navigation reorder was made.
- Risk: Low. Priority P3. Auto-fixed: No. Verification: source comparison.

### A24 - Enhancement - Roadmap capabilities remain incomplete

- Location: Planner identity/management and Spending navigation/history.
- Current implementation: recurring entries and manual/derived payoff controls exist; account-specific record history exists; the seven-section shell exists. There is no implemented stable installment-series management or global searchable transaction history visible in the current page.
- Benefit: series controls would avoid name collisions; global search would make records across accounts easier to find.
- Recommendation: approve these as separate features. Stable IDs/conflict protection are prerequisites for dependable series operations; global history can reuse record data without a new financial schema.
- Risk: Medium/High depending on scope. Priority P2/P3. Auto-built: No. Verification: source/UI-markup inspection. Optional features are not classified as bugs.

## 4. UI/UX Improvements

Implemented: literal user-text rendering, functioning Planner Save Link, source note clearing, malformed Savings feedback, and restored Wishlist narrow-screen cascade. Previous Account Details cleanup preserved.

Remaining: failed-load and unsaved-change communication (A20), metadata-safe event handlers (A19), linked Wishlist purchase/delete choices (A15), navigation-documentation reconciliation (A23). Icon-only actions, full modal keyboard behavior, dropdown flip positions, and text overflow require browser checks; no blanket accessibility or visual pass is claimed.

## 5. Financial Accuracy

- Spending balance and canonical Net Worth use initial + income - expense + incoming transfers - outgoing transfers. Savings allocations are not added again to Net Worth.
- Synthetic transfer-fee create/edit/remove verification retained expected record counts 2 -> 2 -> 1 and corresponding source balances. Generated fees are separate expenses; ordinary manual fees are not matched just by category.
- Total Balance sums every account through `accountBalance()` independently of report visibility. Account deletion has record/Income/Savings dependency checks. Income-owned record edit/delete guards exist in Spending.
- The calculator applies pending operations on submit. Division by zero currently returns zero; `5 / 0 + 1` can yield 1, and sub-cent input is accepted. This is additional evidence for the numeric-validation follow-up in A21; correction must define error/precision behavior without rewriting historical data.
- Liability inference and burn overlap need approval (A14); their financial formulas were deliberately untouched. Fully paid manual payoff effectiveMonthlyDue behavior remains unchanged.
- No existing amounts, balances, transfers, liabilities, or historical snapshots were recalculated or migrated by this audit.

## 6. Cross-App Integrity

| Integration | Current ownership/path | Main audit result |
| --- | --- | --- |
| Income -> Spending | `earnit` entry owns `source: earnit` income; stable `spendItRecordId`/`earnItEntryId` | Sequential matching/retry exists; auth, collision, malformed-read and concurrency risks remain A08-A11 |
| Wishlist <-> Planner | Shared `planit` app data and sync module | Save Link fixed; lifecycle/readiness inconsistencies remain A15-A16 |
| Planner -> Spending | Spending expense plus PlanIt purchase/Planner state | Partial failure/concurrent linking A12; restore checks A13 |
| Savings -> Spending | Goal allocation references an account; no new money created | Existing capacity checks retained; numeric validation fixed; stale-cache concurrency remains |
| Dashboard/Net Worth | Canonical calculator reads Spending and PlanIt | Shared account totals preserved; installment inference A14 |
| Net Worth History | Own snapshot collection, eligible Manila dates, source transaction reads | No backfill; malformed-source/retry risks A17-A18 |

Storage map: `earnit` owns salary entries/company/UI keys; `spendit` owns accounts/records/UI; `planit` owns financePlanner, collapsedMonths, Wishlist items/collections/preferences, payoffs and purchased items; `saveit` owns savingsGoals. Home/OwnIt have no independent financial app document. `worthit-theme` is local-only.

## 7. Security and Privacy

Rules inspected: owner-only app access; owner-only snapshot reads; snapshot creates/updates constrained to the current eligible server-time Manila date; deletes denied; locked historical fields protected. No broad recursive owner-write rule remains in the local file. Deployed rules were not queried or tested.

A01 reduces confirmed text/link injection exposure. A19 remains a security task; this report does not certify all imported values safe. A08 is client-side wrong-account write selection, not a cross-user rules bypass. Financial list logging was not added; existing loaded-user email logs are unnecessary privacy noise and can be removed later.

Main sync modules check UID before applying hydration. This does not solve every in-flight mutation or auth-generation case. Normal sign-out clears the shared private-cache list and each page rerenders; old async operations and same-browser multi-tab state require focused follow-up. No live sign-out or production account switching was performed.

## 8. Performance

A22 records the concrete redundant helper calls; no latency, billing, or large-data benchmark was run. Charts/list render repeatedly, but no unsupported performance claims or new caching architecture were introduced. Snapshot writes already use a transaction over the source app documents.

## 9. Code Quality

Keep the canonical Net Worth calculator and existing shell/modal/database helpers. The new text/link helpers are small shared rendering functions. The Planner backup semicolon failure demonstrates a real automatic-semicolon-insertion hazard; only that confirmed statement was corrected.

Technical debt includes whole-array persistence, name-based installment inference, inline event-handler interpolation, month-only Planner storage, and legacy migrations running during initialization. No broad refactor, dead-code purge, dependency installation, or storage cleanup was performed.

## 10. Prioritized Roadmap

| Priority | Bug fixes / decisions | Features |
| --- | --- | --- |
| P0 | A08 auth-safe bridge operations; A09 conflict prevention; A10 ownership proof; A11 fail closed on malformed mutation inputs | None |
| P1 | Review/finalize current low-risk patch; A12 recoverable purchases; A13 restore relationship checks; A14 financial-series semantics; A15-A17 relationship/capture correctness; A19 safe handler contexts; A20 failed-load UX | Series identity design only after approval |
| P2 | A18 capture retry; A21 calendar/calculator validation; measure A22 | Stable series management; global history/search after integrity protections |
| P3 | A23 documentation consistency; focused accessibility review | Dashboard hierarchy improvements only when requested |

## 11. Test Results and Limits

- Baseline `node --test tests/*.test.js`: 3 existing test files passed; zero existing failures.
- Final `node --test tests/*.test.js`: **11 passing, zero failing** (8 new regression tests plus 3 existing test-file entries).
- One intermediate new-test run failed because the test fixture lacked the existing `sanitizeEntry` dependency. The fixture was completed; no application workaround was added, and the final suite passes.
- `node --check` passed for all **27** `public/js/*.js` files. The new test file is also executed successfully by Node.
- Static HTML check: all seven pages' **59** local script/stylesheet references exist; the one classic inline script parses.
- `git diff --check`: passed. Git prints existing LF/CRLF conversion notices; no whitespace errors.
- Synthetic diagnostics reproduced wrong-account bridge writes, stale list replacement, manual-ID collision, malformed bridge replacement, newer restore-link acceptance, same-label installment inference, and Wishlist purchased -> planned reconciliation. No network or production writes were used.
- Browser/visual testing was **not performed**. No installed Playwright, Puppeteer, jsdom, package manifest, configured browser test runner, or Firebase emulator suite exists. Existing interactive browser tools were not attached to the real financial session. No responsive viewport, 100% zoom, real Google sign-in, live Firestore outage, or deployed-rules pass is claimed.
- Test fixture DOM objects prove selected rendering/control-flow output, not browser layout or actual HTML execution. Manual checklist below remains necessary.

## 12. Changed Files

New audit changes:

| File | Reason |
| --- | --- |
| `public/js/shared.js` | Text escaping and safe rendered web-link helpers |
| `public/js/auth-shell.js` | Render profile label/email with textContent |
| `public/js/networth.js` | Escape user-supplied list/account names |
| `public/js/savings.js` | Reject malformed/nonfinite future saves; escape names/account options |
| `public/js/wishlist.js` | Escape visible text/options and safely render links |
| `public/js/planner.js` | Fix Save Link field/helper; escape labels/payoff/purchase text and links |
| `public/js/earnit-app.js` | Permit explicit clearing of source Notes |
| `public/js/worthit-backup.js` | Correct assertion termination and permit existing null Planner dates |
| `public/css/styles.css` | Restore narrow-screen Wishlist grid precedence |
| `tests/health-audit.test.js` | Isolated synthetic regression fixtures |
| `docs/worthit-health-audit-2026-12-08.md` | This internal report, outside Firebase Hosting's public directory |

Pre-existing modifications preserved: `public/css/spendit.css`, `public/js/spendit-app.js`, `public/spendit/index.html`. They were not edited during this audit.

## 13. Data Safety Confirmation

| Item | Changed by audit? |
| --- | --- |
| Real financial records/localStorage | No; only synthetic in-memory fixtures used |
| Firestore documents | No reads/writes for testing |
| Firestore rules / Firebase config | No |
| Storage keys / document paths / existing IDs | No |
| Historical snapshots / capture schedule | No |
| Balance, Net Worth, liability, burn formulas | No |
| Backup format/version | No; validation now accepts app-created null dates |
| Future user input behavior | Yes: invalid Savings saves rejected; Planner link/Income Notes saves corrected |
| Rendering | Yes: escaped text, safe URL protocols, mobile Wishlist grid |
| Deployment / staging / commit / push | None |

## 14. Targeted Manual Live Checklist

Use a dedicated test account and tiny disposable values; no need to repeat the entire financial app suite for these changes.

1. Preview (do not confirm restore) a v1 backup containing both a dated and undated Planner row. Preview must show counts without a TypeError; malformed/duplicate-ID backups must still be rejected.
2. Add/edit a test Savings goal. Saved `0` and `12.50` remain valid within capacity; `-5`, `1.2.3`, and text are rejected with the previous value restored. Target must remain positive. Confirm an invalid edit does not show a successful save.
3. Give test names ordinary special characters such as `Laptop & <Stand>`. Check Wishlist table/collection, Planner label/payoff/purchased list, Savings, and Net Worth display literal text; link actions still work for HTTPS URLs.
4. On Planner, edit a linked item's URL and Save. Reopen it and check the associated Wishlist URL; unrelated same-name items must stay unchanged. Test Remove and Cancel too.
5. On Income, clear a source's Notes, Save, reopen, then refresh; Notes remain empty.
6. On Wishlist, use table view at 390px/768px and desktop 1366px/1920px at 100% zoom. Verify usable fields/actions, intended stack on narrow screens, desktop columns, and no new horizontal overflow.
7. Verify signed-in profile label/menu, sign-out confirmation, and console errors in the test account.
8. Review the pre-existing Spending Account Details change separately: Balance/Records only, edit pencil retained, records/filter unchanged.

## 15. Final Git Status

Expected actual status after this report is added, verified at completion:

```text
 M public/css/spendit.css
 M public/css/styles.css
 M public/js/auth-shell.js
 M public/js/earnit-app.js
 M public/js/networth.js
 M public/js/planner.js
 M public/js/savings.js
 M public/js/shared.js
 M public/js/spendit-app.js
 M public/js/wishlist.js
 M public/js/worthit-backup.js
 M public/spendit/index.html
?? docs/worthit-health-audit-2026-12-08.md
?? tests/health-audit.test.js
```
