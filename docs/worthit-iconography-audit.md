# Implemented universal icon system - 2026-12-10

This section supersedes the recommendations and current-state claims in the historical baseline below. Baseline line references remain historical; use the current source for implementation locations.

## Implemented behavior

- One shared classic script, public/js/worthit-icons.js, provides allowlisted fixed SVG paths, sanitized fixed sizes, safe unknown-key fallback, aria-hidden decorative markup, direct rendering, and data-attribute hydration for static markup. No external dependency was installed.
- Seven main pages load it before their application/shell scripts. Changed scripts/styles have versioned URLs to avoid mixing cached emoji consumers with new category metadata.
- Sidebar and Dashboard share the same destination artwork: layout-dashboard, banknote, wallet, heart, calendar-days, target, chart-line. Dashboard glyphs are gold and 32px; standard glyphs are 18-20px, viewBox 24, stroke 1.7, rounded ends/joins. PNG logo/favicon and wordmark remain intact. The 404 page has no application emoji and needs no renderer.
- Cloud loading uses the existing unchanged /assets/worthit_favicon.png, 56px and object-fit contain. Loading, error, recovery, authentication, save-status and completion code is unchanged. home-sync.js only changes the shared loading-module import URL to match auth-shell.js, preserving a single module instance.
- Edit/delete/add/close/unlink/records/recurrence/check/status/chevron/calendar/back/forward/menu controls use shared SVGs. Existing IDs, arguments, confirmations and protections are preserved. Destructive colors are retained, and icon-only controls have accessible labels/titles. New icon CSS separates glyph sizing from 44px mobile targets.
- Wallet picker glyphs use trusted SVG rather than textContent. All active and retained category rendering paths were converted; retained functions were not deleted. Unknown categories use an ellipsis glyph without changing stored category names. Native select options and chart drawing remain text/shapes.
- Calculator backspace and transfer-direction *display* use SVG; the backspace command remains U+232B and all numeric/operators/arithmetic validation remains unchanged.
- Backup/Restore status icons changed only in addResultLine/call-site display tokens. Diagnostic text is appended as a text node, not parsed as HTML. Restore planning/validation, writes, IDs and backup formats are unchanged.

## Final approved category mapping

The only canonical category definitions remain in public/js/spendit-categories.js. iconKey is in-memory presentation metadata, not transaction schema. Every existing name, color and all 71 subcategory names were compared with the pre-change source and verified identical.

| Exact category | Icon key | Unchanged color |
| --- | --- | --- |
| Food & Drinks | utensils | #AF5031 |
| Shopping | shopping-bag | #77C7CC |
| Housing | house | #F28A13 |
| Transportation | bus | #092F33 |
| Vehicle | car-front | #092F33 |
| Life & Entertainment | ticket | #4B5B34 |
| Communication, PC | laptop | #890204 |
| Financial expenses | receipt-text | #7D6A91 |
| Investments | trending-up | #B8845F |
| Income | banknote | #D7A958 |
| Others | ellipsis | #74766F |

Colored circles retain their original backgrounds and use a computed light/dark foreground with at least 4.5:1 contrast against the swatch (tested for all 11). Uncolored Dashboard filters use inherited currentColor, so a category foreground chosen for a dark circle is not incorrectly placed on a light uncolored surface. Chart palettes are unchanged.

## Wishlist compatibility and final emoji inventory

- Existing nonempty collection.symbol values remain escaped user content, including saved sparkle symbols. Native options remain text-only. No record was migrated or rewritten.
- Existing backup validation accepts empty/missing string symbols. New collections without a symbol use an empty supported string; cards and collection headings render folder-heart as a display fallback. Missing/empty existing symbols likewise get a display-only fallback. SVG is never persisted in symbol.
- The original legacy parser/migration behavior was preserved, including three sparkle literals in parseLegacyCategory(): wishlist.js lines 206, 213, 219 at validation time. That compatibility helper currently has no call site. These three literals were not stripped because this task explicitly preserves legacy behavior.
- One check-mark emoji remains in a non-rendered Planner source comment (planner.js:173). It never enters the interface.
- **Before: 35 emoji source occurrences across 17 unique sequences**, including dormant/default paths (historical audit methodology below).
- **After: zero application-generated visible decorative emoji usages.** Four pictographic source hits remain: the three legacy-parser defaults and one comment. Saved/user-entered emoji may still be visible by design and are not application-owned replacements.
- Decoded numeric entities, Unicode escapes, variation sequences and CSS were rescanned. No other application-owned pictographic literals remain. Mathematical operators, currency, semantic direction arrows and punctuation remain text. No blanket Unicode replacement was used.

## Validation and limitations

- Baseline: 191 tests passed before editing.
- Final suite: **208 tests passed**, including 17 new renderer/category/contrast/load-order/collection/backup-status tests. Existing safety assertions were preserved; isolated fixtures now load the real shared renderer and canonical categories without running browser hydration.
- Syntax checks cover modified public JavaScript and test/helper files; git diff --check passed.
- Actual isolated Edge/Playwright checks: all seven pages at 320, 390, 430 and 1440px in both light/dark themes; shared navigation/card icons, intact branding, image loading, saved custom collection symbols, missing-symbol folder fallback, all 11 category glyphs and 71 inherited subcategory icons, and category selection. No browser runtime errors occurred.
- Additional real-DOM synthetic Wallet tests at 390/1440px: expense/income/Planner expense, transfer with/without fee, edit initialization, save without duplicates, cancel, refresh, Add Entry, and generated-fee/Income protection notices passed. No production Firebase writes were used.
- Isolated browser tests stub authentication/cloud/purchase services. They are not a claim of production sign-in or real cloud restore/purchase testing. Existing regression tests cover the protected data paths; manual live checks are still required.
- Mobile document widths stayed at 320/390/430 for Dashboard, Income, Wallet, Planner, Net Worth. Wishlist/Savings retain their previously observed 904px content overflow at those widths; no new overflow was introduced. Desktop pages measured 1440px at a 1440px viewport. This icon task does not redesign those layouts.
- Adjacent issue confirmed but not modified: positionCategoryDropdown() uses sidebar.getBoundingClientRect().bottom as a top-header boundary. In a 390x400 viewport it produced a 122px dropdown below the button despite about 180px available above it; the top boundary is incorrectly 416px. Reproduce: open Wallet Add/Edit Entry on a short phone viewport, scroll the Category button into view, open the picker. The list remains scrollable but cannot choose the more spacious above-button position. A separate small layout task should handle this; no positioning/financial code was changed here.

## Changed/created files

- AGENTS.md
- docs/worthit-iconography-audit.md
- public/css/worthit-calendar.css
- public/css/worthit-icons.css
- public/css/worthit-shell.css
- public/earnit/index.html
- public/index.html
- public/js/auth-shell.js
- public/js/cloud-loading.js
- public/js/earnit-app.js
- public/js/home-sync.js
- public/js/planner.js
- public/js/savings.js
- public/js/spendit-app.js
- public/js/spendit-categories.js
- public/js/wishlist.js
- public/js/worthit-backup.js
- public/js/worthit-calendar.js
- public/js/worthit-icons.js
- public/js/worthit-shell.js
- public/networth.html
- public/planner.html
- public/savings.html
- public/spendit/index.html
- public/wishlist.html
- tests/health-audit.test.js
- tests/helpers/icons.cjs
- tests/input-safety.test.js
- tests/render-context-safety.test.js
- tests/spendit-edit-modal.test.js
- tests/worthit-calendar.test.js
- tests/worthit-icons.test.js

## Release and manual live tests

Deployment status: Firebase Hosting deployment succeeded to https://worthitright.web.app using the exact authorized command. Live shared icon JavaScript/CSS, canonical category mapping, loading helper, and all seven page entry points were fetched and verified byte-for-byte against the validated local files. No staging, commit or push is authorized by this task. AGENTS.md now defines TPCTC = Test Passed, Committed, Tree Clean (tested, committed, pushed, clean); defining the term does not authorize Git operations.

After release:
1. Refresh, visit every section, verify favicon/sidebar logo and matching gold Dashboard icons.
2. Open Wallet category selection, including subcategories; check the eleven swatches and selection. Verify the short-screen dropdown limitation separately.
3. With tiny synthetic/test-account values, check expense/income/transfer editing, calculator AC/backspace/operators, same record counts and balances, and both protected-record notices.
4. Check Planner payoff actions and Add to Wallet / Link Existing Wallet purchase options; verify links and no duplicate expenses.
5. Check Wishlist collection with a custom symbol and a new empty symbol, unlink a test wish, and test Savings actions with a temporary goal.
6. Open Backup/Restore preview and check success/warning/error icons and existing confirmation controls. Avoid a real restore merely for visual testing.
7. Check keyboard labels, Escape/Cancel, phone touch targets, and light/dark contrast.

---

## Historical baseline audit (before this implementation)

# WorthIt Iconography Audit

Inspected: 2026-12-10. Source: current local repository, including the pending branding work. Inspection only: no application code, stored records, category definitions, or icon libraries changed. Only AGENTS.md and this report are authorized edits in this task.

## 1. Executive summary

WorthIt currently mixes a small custom inline-SVG sidebar set, native emoji glyphs, text-symbol controls, CSS-drawn shapes, canvas/SVG charts, and PNG branding. The shared sidebar already has the desired professional line-icon direction. Wallet has one canonical category definition file, but its consumers expect text emoji rather than SVG. The highest compatibility risk is Wishlist collection symbols: some defaults are application-owned, but the same persisted field also contains user-entered symbols.

The pending user-supplied favicon PNG and shared-logo work are preserved exactly. That work already replaces the sidebar diamond-W placeholder with the supplied PNG. It is not an emoji-replacement change from this audit.

Recommendation: extend the existing inline-SVG approach through one shared allowlisted icon renderer and one category-to-icon mapping. No new dependency or paid service is needed. Lucide is an optional later source for a deliberately selected, consistently licensed subset, not something installed by this audit.

## 2. Total emoji usage count and methodology

- **35 emoji source occurrences** in first-party application HTML/JS/CSS.
- **17 unique emoji grapheme sequences** across those occurrences.
- **43 candidate pictographic occurrences** in the raw scan: the 35 above, **7 text-style heavy X close controls** (U+2716), and **1 check-mark emoji in a code comment** (U+2705).
- All **43 first-party .html/.js/.css files** under public were scanned. All eight standalone HTML pages, category definitions, shared utilities, dynamic templates, CSS generated content, numerical HTML entities, JavaScript Unicode escapes, and the two image assets were considered.
- Counts mean literal/decoded source occurrences, not rendered DOM nodes or unique features. Both branches on one source line count separately. Category definitions repeat at runtime for accounts/records and 71 subcategories; those repetitions cannot be counted without user data and are not added again.
- Counts include retained/unreachable templates and fallback definitions; they do not imply every source occurrence is currently visible. See the retained Wallet renderers and legacy Wishlist helper below.
- Emoji is counted by grapheme sequence, not individual UTF-16 code units. Shopping uses U+1F6CD U+FE0F; other native glyphs include presentation-capable characters without an explicit selector. No flags, skin-tone sequences, keycap sequences, or ZWJ emoji sequences were found. No additional emoji-only usages were found through decoded numeric entities or Unicode escapes.
- U+2716 heavy X is treated as functional typography here, not an emoji removal target by default. U+2713 check, U+2630 menu, U+2464 circled five, pencils, arrows, currency, and chart punctuation are reported separately. Unicode's broad pictographic/emoji properties alone do not determine intended UI meaning.

## 3. Unique emoji inventory

| Current emoji | Source occurrences | Source locations | Purpose / proposed replacement |
| --- | ---: | --- | --- |
| 💼 | 1 | [public/index.html:179](../public/index.html#L179) | Income application card -> income/download or briefcase-business |
| 💳 | 1 | [public/index.html:188](../public/index.html#L188) | Wallet application card -> wallet |
| ✨ | 8 | [public/index.html:196](../public/index.html#L196); [public/js/wishlist.js:163](../public/js/wishlist.js#L163); [public/js/wishlist.js:206](../public/js/wishlist.js#L206); [public/js/wishlist.js:213](../public/js/wishlist.js#L213); [public/js/wishlist.js:219](../public/js/wishlist.js#L219); [public/js/wishlist.js:392](../public/js/wishlist.js#L392); [public/js/wishlist.js:455](../public/js/wishlist.js#L455) | Wishlist card and collection defaults -> sparkles or folder-heart; persisted symbols require care |
| 📅 | 1 | [public/index.html:203](../public/index.html#L203) | Planner application card -> calendar-days |
| 🎯 | 1 | [public/index.html:210](../public/index.html#L210) | Savings application card -> target |
| 📊 | 1 | [public/index.html:217](../public/index.html#L217) | Net Worth application card -> chart-line |
| 💸 | 2 | [public/js/cloud-loading.js:64](../public/js/cloud-loading.js#L64); [public/js/spendit-categories.js:76](../public/js/spendit-categories.js#L76) | Loading brand decoration and Investments -> WorthIt PNG / trending-up |
| 🗑 | 6 | [public/js/savings.js:510](../public/js/savings.js#L510); [public/js/spendit-app.js:623](../public/js/spendit-app.js#L623); [public/js/spendit-app.js:690](../public/js/spendit-app.js#L690); [public/js/wishlist.js:1311](../public/js/wishlist.js#L1311); [public/js/wishlist.js:1479](../public/js/wishlist.js#L1479); [public/wishlist.html:395](../public/wishlist.html#L395) | Delete and unlink actions -> trash-2 / unlink (not trash for unlink) |
| 📋 | 4 | [public/js/spendit-app.js:593](../public/js/spendit-app.js#L593); [public/js/spendit-app.js:642](../public/js/spendit-app.js#L642); [public/spendit/index.html:237](../public/spendit/index.html#L237) | Wallet records heading -> clipboard-list |
| 🍴 | 2 | [public/js/spendit-categories.js:2](../public/js/spendit-categories.js#L2); [public/spendit/index.html:358](../public/spendit/index.html#L358) | Food & Drinks and initial category button -> utensils |
| 🛍️ | 1 | [public/js/spendit-categories.js:4](../public/js/spendit-categories.js#L4) | Shopping -> shopping-bag |
| 🏠 | 2 | [public/js/spendit-categories.js:18](../public/js/spendit-categories.js#L18); [public/wishlist.html:284](../public/wishlist.html#L284) | Housing and collection-symbol placeholder -> house / plain placeholder text |
| 🚌 | 1 | [public/js/spendit-categories.js:27](../public/js/spendit-categories.js#L27) | Transportation -> bus |
| 🚗 | 1 | [public/js/spendit-categories.js:34](../public/js/spendit-categories.js#L34) | Vehicle -> car |
| 🧍 | 1 | [public/js/spendit-categories.js:43](../public/js/spendit-categories.js#L43) | Life & Entertainment -> person-standing |
| 💻 | 1 | [public/js/spendit-categories.js:59](../public/js/spendit-categories.js#L59) | Communication, PC -> laptop |
| 💰 | 1 | [public/js/spendit-categories.js:84](../public/js/spendit-categories.js#L84) | Income category -> banknote |

## 4. Inventory grouped by page and feature

| Page / group | Emoji usages and exact lines | Rendering / meaning | Suggested replacement | Data implication |
| --- | --- | --- | --- | --- |
| Dashboard | 💼 [public/index.html:179](../public/index.html#L179); 💳 [public/index.html:188](../public/index.html#L188); ✨ [public/index.html:196](../public/index.html#L196); 📅 [public/index.html:203](../public/index.html#L203); 🎯 [public/index.html:210](../public/index.html#L210); 📊 [public/index.html:217](../public/index.html#L217) | Static application cards; decorative + section recognition | income / wallet / sparkles / calendar-days / target / chart-line | Display only |
| Shared loading | 💸 [public/js/cloud-loading.js:64](../public/js/cloud-loading.js#L64) | Dynamically built cloud-loading overlay on all seven sections; brand decoration | Keep the supplied WorthIt PNG, or a consistent loader | Display only; retain loading/error behavior |
| Wallet records | 📋 [public/js/spendit-app.js:593](../public/js/spendit-app.js#L593); 📋 [public/js/spendit-app.js:593](../public/js/spendit-app.js#L593); 🗑 [public/js/spendit-app.js:623](../public/js/spendit-app.js#L623); 📋 [public/js/spendit-app.js:642](../public/js/spendit-app.js#L642); 🗑 [public/js/spendit-app.js:690](../public/js/spendit-app.js#L690) | Dynamic record headings and delete actions; functional | clipboard-list / trash-2 | Display only; retain IDs, protections and click handlers |
| Wallet initial markup | 📋 [public/spendit/index.html:237](../public/spendit/index.html#L237); 🍴 [public/spendit/index.html:358](../public/spendit/index.html#L358) | Static records heading and initial category icon; functional | clipboard-list / utensils | Display only |
| Wallet category definitions | 🍴 [public/js/spendit-categories.js:2](../public/js/spendit-categories.js#L2); 🛍️ [public/js/spendit-categories.js:4](../public/js/spendit-categories.js#L4); 🏠 [public/js/spendit-categories.js:18](../public/js/spendit-categories.js#L18); 🚌 [public/js/spendit-categories.js:27](../public/js/spendit-categories.js#L27); 🚗 [public/js/spendit-categories.js:34](../public/js/spendit-categories.js#L34); 🧍 [public/js/spendit-categories.js:43](../public/js/spendit-categories.js#L43); 💻 [public/js/spendit-categories.js:59](../public/js/spendit-categories.js#L59); 💸 [public/js/spendit-categories.js:76](../public/js/spendit-categories.js#L76); 💰 [public/js/spendit-categories.js:84](../public/js/spendit-categories.js#L84) | Canonical definitions consumed by repeated dynamic rendering; category identification | See category table below | Display mapping only; category names/colors unchanged |
| Savings | 🗑 [public/js/savings.js:510](../public/js/savings.js#L510) | Dynamic goal delete action; functional/destructive | trash-2 | Display only; preserve goal ID and confirmation |
| Wishlist dynamic UI and defaults | ✨ [public/js/wishlist.js:163](../public/js/wishlist.js#L163); ✨ [public/js/wishlist.js:163](../public/js/wishlist.js#L163); ✨ [public/js/wishlist.js:206](../public/js/wishlist.js#L206); ✨ [public/js/wishlist.js:213](../public/js/wishlist.js#L213); ✨ [public/js/wishlist.js:219](../public/js/wishlist.js#L219); ✨ [public/js/wishlist.js:392](../public/js/wishlist.js#L392); ✨ [public/js/wishlist.js:455](../public/js/wishlist.js#L455); 🗑 [public/js/wishlist.js:1311](../public/js/wishlist.js#L1311); 🗑 [public/js/wishlist.js:1479](../public/js/wishlist.js#L1479) | Delete actions and collection fallback/default symbols; mixed display and persisted content | trash-2 / sparkles or folder-heart for app-owned defaults | Collection symbol can be persisted/user-owned; see compatibility section |
| Wishlist static UI | 🏠 [public/wishlist.html:284](../public/wishlist.html#L284); 🗑 [public/wishlist.html:395](../public/wishlist.html#L395) | Collection symbol placeholder example and Remove from Planner action | text example without an emoji / unlink | Placeholder is display only; user collection symbols must remain untouched |

### Page coverage without local emoji literals

- **Income:** no local emoji literals in earnit/index.html or earnit-app.js; it still receives the shared money-with-wings loading decoration. Pencil and date-range arrows are functional symbols listed below. User-entered source names/notes are not app-owned.
- **Planner:** shared loading emoji; local heavy-X payoff close control at planner.html:136 is text-style typography. Purchase forms use plain category/subcategory names, not category emojis. The check emoji at planner.js:173 exists only in a source comment and is never rendered.
- **Net Worth:** no local emoji literals in networth.html, networth.js, or networth-history-view.js. Its shared cloud-loading mark still contains an emoji. Charts use real SVG/canvas shapes rather than emoji.
- **404:** no emoji literals. The supplied PNG favicon is branding, not an emoji asset.
- **Sidebar and mobile navigation:** custom inline SVGs for all seven destinations, hamburger, sun/moon; no emoji literals. Supplied PNG logo alongside WORTHIT text. Same sidebar across viewport states.
- **Authentication, notices, backup, errors, empty states, tooltips:** auth-shell.js and worthit-modal.js have no emoji literals. The backup UI uses typographic check/X status symbols, not emojis. Text-only empty/error/tooltips do not add emojis; collection titles and user descriptions can carry user-owned symbols. cloud-loading.js inserts its money-with-wings mark into normal loading and retains it when error recovery UI is shown.

### Retained paths versus active UI

spendit-app.js:593 has two clipboard literals and :623 a trash literal in renderRecords(). It is called by render(), but its guard at :590 returns because current SpendIt HTML has no recordsTitle, recordFilter, or recordsList targets. These **three occurrences are retained-source inventory**, not an additional currently active account-history widget. The current account-detail path is renderAccountDetail() (:642 heading, :681 category, :690 delete).

renderCategories() (:2082-2085) builds emoji category cards but has no caller and the current HTML has no categoryGrid target. It must be included in a future source cleanup inventory without claiming it is visible today.

parseLegacyCategory() (wishlist.js:203-222) contains three sparkle defaults but has no caller in current source. Do not change its parsing or migration semantics as collateral icon cleanup. Active collection normalization, creation and editing separately still use sparkle defaults.

## 5. Shared emoji use and dynamic propagation

1. The **loading mark** at cloud-loading.js:64 is constructed in createCloudLoadingScreen(). CLOUD_LOADING_APPS (:1-10) covers home, earnit, spendit, planit, wishlist, saveit, ownit. One literal can therefore appear on all seven pages. A branded image is a closer semantic fit than a currency emoji.
2. **Category icons** come from spendit-categories.js, not stored account names. categories is assigned from window.WorthItSpendItCategories (spendit-app.js:4). Every consumer below needs to move together to avoid textContent displaying raw SVG markup.
3. **Wishlist collection symbols** are rendered at wishlist.js:336, :361, :378 (select options), :840 (toolbar/filter option), :1230 (collection card), and :1249 (collection title). All use the collection.symbol value. These are dynamic sinks, not new hardcoded emoji literals. The select options are native text controls; SVG cannot simply be placed inside an option.
4. Delete symbols are repeated per row/card in Wallet, Savings, and Wishlist. A single renderer can provide the same trash icon, but the original action, target ID, accessible label and confirmation must remain unchanged.

## 6. Complete Wallet category icon inventory

Canonical definition: public/js/spendit-categories.js. **11 categories, 71 named subcategories.** Nine category icons are emojis; Financial expenses and Others are text symbols. All subcategories inherit the parent category icon in the Wallet picker; none defines a separate emoji/icon/color field.

| Exact category | Current icon | Existing color | Suggested line icon | Definition |
| --- | --- | --- | --- | --- |
| Food & Drinks | 🍴 | `#AF5031` | `utensils` | [public/js/spendit-categories.js:2](../public/js/spendit-categories.js#L2) |
| Shopping | 🛍️ | `#77C7CC` | `shopping-bag` | [public/js/spendit-categories.js:4](../public/js/spendit-categories.js#L4) |
| Housing | 🏠 | `#F28A13` | `house` | [public/js/spendit-categories.js:18](../public/js/spendit-categories.js#L18) |
| Transportation | 🚌 | `#092F33` | `bus` | [public/js/spendit-categories.js:27](../public/js/spendit-categories.js#L27) |
| Vehicle | 🚗 | `#092F33` | `car` | [public/js/spendit-categories.js:34](../public/js/spendit-categories.js#L34) |
| Life & Entertainment | 🧍 | `#4B5B34` | `person-standing` | [public/js/spendit-categories.js:43](../public/js/spendit-categories.js#L43) |
| Communication, PC | 💻 | `#890204` | `laptop` | [public/js/spendit-categories.js:59](../public/js/spendit-categories.js#L59) |
| Financial expenses | ⑤ (circled five; non-emoji) | `#7D6A91` | `receipt-text` | [public/js/spendit-categories.js:66](../public/js/spendit-categories.js#L66) |
| Investments | 💸 | `#B8845F` | `trending-up` | [public/js/spendit-categories.js:76](../public/js/spendit-categories.js#L76) |
| Income | 💰 | `#D7A958` | `banknote` | [public/js/spendit-categories.js:84](../public/js/spendit-categories.js#L84) |
| Others | ☰ (trigram/menu; non-emoji) | `#74766F` | `ellipsis` | [public/js/spendit-categories.js:98](../public/js/spendit-categories.js#L98) |

### Every subcategory (inherits its parent icon and color)

- **Food & Drinks** (3): `Bar, cafe`; `Groceries`; `Restaurant, fast-food`.
- **Shopping** (11): `Clothes & shoes`; `Drug-store, chemist`; `Electronics, accessories`; `Free time`; `Gifts, joy`; `Health and beauty`; `Home, garden`; `Jewels, accessories`; `Kids`; `Pets, animals`; `Stationery, tools`.
- **Housing** (6): `Energy, utilities`; `Maintenance, repairs`; `Family`; `Property insurance`; `Rent`; `Services`.
- **Transportation** (4): `Business trips`; `Long distance`; `Public transport`; `Taxi`.
- **Vehicle** (6): `Fuel`; `Leasing`; `Parking`; `Rentals`; `Vehicle insurance`; `Vehicle maintenance`.
- **Life & Entertainment** (13): `Active sport, fitness`; `Alcohol, tobacco`; `Books, audio, subscriptions`; `Charity, gifts`; `Culture, sport events`; `Education, development`; `Health care, doctor`; `Maggie`; `Holiday, trips, hotels`; `Life events`; `Cigarettes`; `TV, Streaming`; `Wellness, beauty`.
- **Communication, PC** (4): `Internet`; `Phone, cell phone`; `Postal services`; `Software, apps, games`.
- **Financial expenses** (7): `Advisory`; `Charges, Fees`; `Child Support`; `Fines`; `Insurances`; `Loan, interests`; `Taxes`.
- **Investments** (5): `Collections`; `Financial investments`; `Realty`; `Savings`; `Vehicles, chattels`.
- **Income** (11): `Checks, coupons`; `Child Support`; `Dues & grants`; `Gifts`; `Interests, dividends`; `Lending, renting`; `Lottery, gambling`; `Refunds (tax, purchase)`; `Rental income`; `Sale`; `Wage, invoices`.
- **Others** (1): `Missing`.

### Category consumers and non-consumers

The following applies to **every category in the table**, rather than a separate icon mapping per screen:

| Component | Exact source | Current icon behavior |
| --- | --- | --- |
| Current account transaction records | spendit-app.js:681 in renderAccountDetail() | cat.icon inserted into category-colored record circle; includes normal transactions, transfers and generated fees via category lookup/fallback |
| Retained transaction list | spendit-app.js:617 in renderRecords() | cat.icon, currently guarded out by absent HTML targets |
| Dashboard category filters | spendit-app.js:1283 in renderDashboardCategories() | cat.icon inserted next to category name; separate text check at :1281 indicates selection |
| Retained category-card renderer | spendit-app.js:2084 in renderCategories() | c.icon in colored card circle; no current target/caller |
| Add/Edit Entry selected-category button | spendit-app.js:2104 in updateCategoryPickerButton() | categoryPickerIcon.textContent = cat.icon; needs an actual renderer, not assigning SVG as text |
| Add/Edit Entry initial markup | spendit/index.html:358 | hardcoded Food & Drinks fork/knife fallback; remove/centralize this duplicate when implementing |
| All Categories dropdown | spendit-app.js:2175 | cat.icon for each category |
| General category choice | spendit-app.js:2195 | same parent icon |
| Subcategory choices | spendit-app.js:2202 | all 71 subcategories repeat their parent icon |
| Expense Mix donut and legend | spendit-app.js:1517-1557 | colors, names and percentages only; no category emoji in canvas or legend |
| Expenses by Category donut/legend/tooltips | spendit-app.js:904-1001 | colors, names, amounts and percentages only; no emoji artwork |
| Other canvas charts | spendit-app.js chart render/draw functions | text labels, shapes, currency and colors; no category emoji drawing found |
| Planner Add to Wallet / Link Existing Wallet | planner.js:759, :802-803, :901-916 | shares category definitions for names and subcategories, but native option text is names only; no category icon currently rendered |

Unknown categories fall back to an existing category entry in the current rendering paths. A future mapping needs an explicit generic fallback icon without renaming or reclassifying the stored transaction. Keep all listed colors unchanged; use a contrasting icon stroke on dark swatches such as #092F33 and #4B5B34 instead of relying on dark-on-dark glyphs.

## 7. Existing non-emoji icon systems

- **Custom inline SVG:** worthit-shell.js:82-97 contains ten local icons: Dashboard, Income, Wallet, Wishlist, Planner, Savings, Net Worth, hamburger, sun and moon. ViewBox 0 0 24 24, 20px default dimensions, stroke=currentColor, 1.7 stroke width, rounded ends/joins. Icons are assembled by a private icon(name) helper inside the shell IIFE. This is reusable visual vocabulary, but not yet a public cross-app API.
- **Brand PNGs:** assets/worthit.png (older branded artwork) and assets/worthit_favicon.png (supplied logo/favicon). Both inspected visually: branded W/tag artwork, not separate emoji sprites. No SVG asset directory, emoji image pack, icon font, or image-based category glyphs found.
- **SVG chart:** networth-history-view.js:271 emits its own data visualization SVG. Keep chart drawing separate from action-icon cleanup.
- **Canvas:** Wallet charts and Income graphs render shapes/text, not a reusable icon set.
- **CSS shapes:** status dots, progress bars, account swatches, dropdown chevrons, payoff disclosure arrow, calendar selection rings, and decorative gradients. These are functional shapes rather than emoji. The Wallet account-picker chevron is a CSS-drawn shape (spendit.css:465 onward); payoff disclosure uses the arrow rules in styles.css:2108 onward.
- **Functional Unicode:** pencil, cross, plus, star, heart, menu, checks, arrows and calendar-grid marker (inventory below). Glyph appearance/weight varies across OS/fonts.
- **External systems:** no Lucide, Heroicons, Font Awesome, Bootstrap Icons, external icon font/CDN, package manifest or lockfile found in the current repository. Manrope is a font, not an icon library. Firebase imports are not an icon system. Nothing was installed for this audit.

## 8. Functional symbols and inconsistent iconography

These are excluded from the 35 emoji occurrences. Converting *controls* to SVG later is reasonable for consistency; converting all punctuation is not.

| Symbol / system | Role and exact locations | Suggested treatment |
| --- | --- | --- |
| Heavy X U+2716 | planner.html:136; savings.html:68; wishlist.html:213,253,276,310,344 (7 literals) | x icon for modal close; currently text-style, no emoji variation selector |
| Pencil U+270E | earnit-app.js:1732; planner.js:287; spendit-app.js:622,689; wishlist.js:1292,1406; spendit/index.html:221,229 | pencil icon, keep Edit label/title and event arguments |
| Trash versus unlink | wishlist.html:395 uses trash emoji for Remove from Planner | unlink icon is clearer; preserve non-destructive unlink semantics |
| Fullwidth plus U+FF0B | spendit-app.js:1223,1260; planner.html:249; savings.html:140; spendit/index.html:256; wishlist.html:428,438 | plus icon for add/FAB, not financial arithmetic |
| Check U+2713 | spendit-app.js:1281; spendit/index.html:52; savings.html:135; worthit-backup.js:1618,1639,1643,1689,1756,2022 | check/check-circle for selection/success, retain text/state announcements |
| Times U+00D7 | spendit/index.html:285; worthit-backup.js:1593,1704,1751 | x for close; circle-x for blocking/invalid backup; keep status meaning |
| Chevrons | auth-shell.js:186 U+25BE; spendit-app.js:2283 U+2304; CSS account picker chevron | chevron-down SVG or consistent CSS primitive, preserve expanded state |
| Star / heart | wishlist.js:1178 U+2606 unassigned collection; wishlist.html:433 U+2661 new-Wishlist quick action | folder/star/heart line icon; no stripping symbols from user names |
| Recurrence U+21BB | planner.html:244 | repeat icon |
| Back / next arrows | earnit/index.html:309,311; wishlist.html:151; spendit/index.html:215; spendit-app.js:2190; index.html:151 CSS CTA | arrow-left/right icons only when actual navigation controls |
| Calendar arrows | worthit-calendar.js:73-74 uses escaped U+2039/U+203A | chevron-left/right; preserve dates, min/max and keyboard behavior |
| Calendar grid U+25A6 | worthit-calendar.css:5 via CSS escape \25A6 | calendar-days; CSS content is a symbol, not an emoji |
| Transfer U+21C4 | spendit-app.js:2775 | arrows-left-right if used as icon; do not change calculator arithmetic/direction |
| Backspace U+232B | spendit-app.js:2815,2823 | delete/backspace icon only for key display; preserve command value comparisons |
| Circled five U+2464; trigram U+2630 | spendit-categories.js:66,98 | receipt-text / ellipsis; these are category icon outliers, not emoji |
| Currency, signs, separators | peso U+20B1; + - / * =, percentages, middle dot/bullet, em dash, date separators | retain as financial/typographic text; not icon cleanup targets |
| Data-direction arrows | earnit-app.js:1573,1954,1966; spendit-app.js:611-612,674-675; bridge error text | retain semantic direction if readable; do not alter descriptions already stored |
| Comment-only emoji | planner.js:173 U+2705 | not visible UI, excluded from counts and no functional need to change |

No emoji content was found in CSS declarations. CSS content does include the peso sign (styles.css:877), the Dashboard CTA arrow (index.html:151), and the escaped calendar grid symbol, which are explicitly distinguished above. Numeric entities such as planner's delete &#215; are times controls, not hidden emoji sequences.

## 9. Recommended replacement direction

Use WorthIt's existing dark neutral/gold design and Manrope text. Navigation/action icons: 24-unit SVG viewBox, rounded joins/caps, consistent 1.7-2px stroke, 18-20px normal controls, 20-24px cards. Choose one stroke width for the shared renderer rather than mixing families. Category colors remain the current swatch colors; choose accessible icon foreground contrast. Active navigation stays gold. Destructive actions retain a restrained semantic danger color and visible/accessible Delete wording. Do not use emoji-like multicolor illustrations as replacements.

Decorative icons should be aria-hidden. Icon-only controls require an accessible name. Status icons must retain text or programmatic status labels. Do not communicate selected, destructive, loading or error state by color alone. Maintain 44px touch targets even when the glyph is smaller.

## 10. Recommended technical implementation (future only)

1. Add one small classic shared module/file (for example public/js/worthit-icons.js) before app/shell consumers. Use fixed allowlisted icon keys and SVG path definitions; never concatenate user-controlled SVG/HTML. Return a trusted DOM node or trusted static markup consistently.
2. Move/reuse the shell's existing definitions; the shell must consume the same renderer as cards and actions. Avoid a second almost-identical renderer per app. Preserve the supplied brand PNG as a brand asset.
3. Keep category names, colors, subs, and record schemas intact. Put one category-name-to-icon-key map beside the canonical category definitions, or add a display-only iconKey to those in-memory definitions. Do not persist iconKey to records as part of a UI change.
4. Change every .icon rendering sink together, including categoryPickerIcon.textContent and any dormant templates retained in the code. Keep dynamic labels escaped and safe record-ID handlers unchanged. No innerHTML from user content.
5. Native select options cannot contain normal inline SVG. Keep them text-only or use an existing accessible custom selector; do not broadly redesign forms just to force icons into native options.
6. Use icon keys only for application-owned UI. Keep user-created Wishlist symbols and names as escaped text. If application defaults must become icons, use a separate presentation fallback when a symbol is missing; do not rewrite collections or infer that every saved sparkle/house symbol was generated by the app.
7. Lucide comparison: adopting the full library is unnecessary for this small existing app. Prefer the current lightweight inline-SVG architecture. If more glyph coverage is needed, select one consistent family/subset and verify attribution/license and load order during that later implementation. Suggested names here describe semantics, not a promise that a particular package/version is installed.

## 11. Files likely involved in a future implementation

- New shared icon renderer and optional shared icon CSS, outside this audit's edit scope.
- public/js/worthit-shell.js; public/css/worthit-shell.css: share icon paths/rendering and common dimensions.
- public/index.html: six Dashboard application-card emojis.
- public/js/cloud-loading.js: replace loading decoration without touching completion/error behavior.
- public/js/spendit-categories.js: canonical display-only mapping.
- public/js/spendit-app.js; public/spendit/index.html; public/css/spendit.css: category consumers, record headings/delete controls, initial picker glyph, controls/foreground contrast.
- public/js/wishlist.js; public/wishlist.html; public/css/styles.css: collection display defaults/options, delete/unlink, quick-action glyphs and close controls. Preserve user content.
- public/js/savings.js; public/savings.html; public/css/styles.css: goal delete and other control symbols.
- public/js/planner.js; public/planner.html: pencil/close/quick-add glyphs. Category purchase options are currently text-only and need no emoji removal.
- public/js/earnit-app.js; public/earnit/index.html: optional later pencil/graph-navigation consistency, not emoji literals.
- public/js/worthit-backup.js; public/js/auth-shell.js; public/js/worthit-calendar.js; public/css/worthit-calendar.css: optional later functional-symbol consistency. Never change restore validation/auth/date logic for visual cleanup.
- All seven HTML entry points if a new shared script/style must load before consumers; public/networth.html only for that shared include, not because its chart has emojis. public/404.html needs no icon cleanup. Existing tests may need fixture support for the new renderer; assertions must still exercise safety/protections.

## 12. Data compatibility concerns

**Wallet:** new manual record saves at spendit-app.js:2930-3014 store category/subcategory *names*, not cat.icon. Category emoji/color lives in the display definitions. A display-only mapping can therefore preserve balances, IDs, fees, Planner source/link metadata, reports and backup compatibility. Never replace category names with icon keys. Chart colors must remain unchanged.

**Wishlist:** normalizeWishlistCollection (:159-166) supplies a sparkle when symbol is absent; createWishlistCollection (:392) and saveEditedCollection (:455,469) can persist the chosen/default symbol via saveWishlistCollections (:178 onward) into wishlistCollections and the existing PlanIt sync path. Existing default sparkle and a user's chosen sparkle are indistinguishable without provenance. Render saved symbols as escaped user data; do not strip them or silently convert them to a new representation. parseLegacyCategory (:203-222) recognizes leading pictographic characters but currently has no callers; the separate legacy migration preserves item.category text. Neither parser nor migration should be altered by this icon cleanup.

**User records:** accounts, Income sources, descriptions, notes, Wishlist item names, collections, and Savings goal names may contain arbitrary user emojis. They were not read from browser/cloud data in this audit and must not be globally searched/replaced in storage. All counts here concern first-party source, not personal records.

**Other UI:** card/delete/loading emojis and functional controls are generated display markup. Replacing their glyphs should not write financial data. Use existing actions and IDs, not a new state/persistence architecture. Backups must retain legacy strings exactly.

## 13. Suggested implementation phases

1. Shared renderer + sidebar reuse + Dashboard cards + branded loading mark. No data-schema changes; verify no duplicate/missing icons and both themes.
2. Wallet category mapping and all active consumers together. Verify all 11 categories, all 71 inherited subcategory rows, record lists, Planner text options, charts/colors and safe IDs. Remove no retained functions merely because they are old.
3. Shared destructive/edit/close/add/selection controls across Planner, Wishlist, Savings, Wallet, Income, auth and backup. Keep functional typography/arithmetic distinct; preserve protection dialogs and confirmations.
4. Wishlist collection presentation policy as its own review. Preserve saved/user-authored symbols and avoid migrations; test legacy/missing/default values without modifying production records.

For each implementation: source/DOM checks, existing regression suite, isolated fixtures, 320/390/430px and desktop screenshots, dark/light contrast, accessible labels, keyboard focus, no duplicate records, no hidden controls. Follow the new Hosting workflow only on implementation tasks after validation; this audit does not deploy.

## 14. Risks and limits

- **Low:** replacing static cards/loading decoration via existing asset/allowlisted SVG; consistent dimensions and alternative names.
- **Low-medium:** action controls, because accidentally moving IDs/listeners or removing accessible names can break edits/deletes. Replace glyphs only.
- **Medium:** category consumers use both textContent and HTML templates; partial conversion can show raw markup or missing icons. Native options and canvas labels need a distinct text path.
- **High if migrated; low if preserved:** Wishlist collection symbols/user data. No blanket stripping, no rewriting, no assumption that matching a default means app ownership.
- **Medium:** contrast on dark category colors, mixed icon stroke families, cache/load order, and content shifts in existing mobile layouts.
- **Pre-existing adjacent concern, not fixed here:** Wallet's positionCategoryDropdown() (spendit-app.js:2115 onward) still uses full shell bottom as a top boundary; the sidebar now spans the viewport. Review this separately with a focused live test rather than changing positioning during the icon audit.
- This is a source and asset inspection, not a production browser/data census. Potentially unused source is explicitly marked; source counts are reproducible but not user-session icon counts. No Firebase queries, financial writes, migrations, installations, or deployments were performed.

## Appendix: complete decoded pictographic occurrence inventory

The following lists every candidate hit, including source comments and the seven text-X controls excluded from the emoji total. Rows with the same line are separate literal occurrences, not accidental duplicates.

| # | Glyph | Exact source | Classification |
| ---: | --- | --- | --- |
| 1 | 💼 | [public/index.html:179](../public/index.html#L179) | Static HTML |
| 2 | 💳 | [public/index.html:188](../public/index.html#L188) | Static HTML |
| 3 | ✨ | [public/index.html:196](../public/index.html#L196) | Static HTML |
| 4 | 📅 | [public/index.html:203](../public/index.html#L203) | Static HTML |
| 5 | 🎯 | [public/index.html:210](../public/index.html#L210) | Static HTML |
| 6 | 📊 | [public/index.html:217](../public/index.html#L217) | Static HTML |
| 7 | 💸 | [public/js/cloud-loading.js:64](../public/js/cloud-loading.js#L64) | Dynamic markup / string / default |
| 8 | ✅ | [public/js/planner.js:173](../public/js/planner.js#L173) | Comment only; excluded |
| 9 | 🗑 | [public/js/savings.js:510](../public/js/savings.js#L510) | Dynamic markup / string / default |
| 10 | 📋 | [public/js/spendit-app.js:593](../public/js/spendit-app.js#L593) | Dynamic markup / string / default |
| 11 | 📋 | [public/js/spendit-app.js:593](../public/js/spendit-app.js#L593) | Dynamic markup / string / default |
| 12 | 🗑 | [public/js/spendit-app.js:623](../public/js/spendit-app.js#L623) | Dynamic markup / string / default |
| 13 | 📋 | [public/js/spendit-app.js:642](../public/js/spendit-app.js#L642) | Dynamic markup / string / default |
| 14 | 🗑 | [public/js/spendit-app.js:690](../public/js/spendit-app.js#L690) | Dynamic markup / string / default |
| 15 | 🍴 | [public/js/spendit-categories.js:2](../public/js/spendit-categories.js#L2) | Category definition; dynamic consumers |
| 16 | 🛍️ | [public/js/spendit-categories.js:4](../public/js/spendit-categories.js#L4) | Category definition; dynamic consumers |
| 17 | 🏠 | [public/js/spendit-categories.js:18](../public/js/spendit-categories.js#L18) | Category definition; dynamic consumers |
| 18 | 🚌 | [public/js/spendit-categories.js:27](../public/js/spendit-categories.js#L27) | Category definition; dynamic consumers |
| 19 | 🚗 | [public/js/spendit-categories.js:34](../public/js/spendit-categories.js#L34) | Category definition; dynamic consumers |
| 20 | 🧍 | [public/js/spendit-categories.js:43](../public/js/spendit-categories.js#L43) | Category definition; dynamic consumers |
| 21 | 💻 | [public/js/spendit-categories.js:59](../public/js/spendit-categories.js#L59) | Category definition; dynamic consumers |
| 22 | 💸 | [public/js/spendit-categories.js:76](../public/js/spendit-categories.js#L76) | Category definition; dynamic consumers |
| 23 | 💰 | [public/js/spendit-categories.js:84](../public/js/spendit-categories.js#L84) | Category definition; dynamic consumers |
| 24 | ✨ | [public/js/wishlist.js:163](../public/js/wishlist.js#L163) | Dynamic markup / string / default |
| 25 | ✨ | [public/js/wishlist.js:163](../public/js/wishlist.js#L163) | Dynamic markup / string / default |
| 26 | ✨ | [public/js/wishlist.js:206](../public/js/wishlist.js#L206) | Dynamic markup / string / default |
| 27 | ✨ | [public/js/wishlist.js:213](../public/js/wishlist.js#L213) | Dynamic markup / string / default |
| 28 | ✨ | [public/js/wishlist.js:219](../public/js/wishlist.js#L219) | Dynamic markup / string / default |
| 29 | ✨ | [public/js/wishlist.js:392](../public/js/wishlist.js#L392) | Dynamic markup / string / default |
| 30 | ✨ | [public/js/wishlist.js:455](../public/js/wishlist.js#L455) | Dynamic markup / string / default |
| 31 | 🗑 | [public/js/wishlist.js:1311](../public/js/wishlist.js#L1311) | Dynamic markup / string / default |
| 32 | 🗑 | [public/js/wishlist.js:1479](../public/js/wishlist.js#L1479) | Dynamic markup / string / default |
| 33 | ✖ | [public/planner.html:136](../public/planner.html#L136) | Text-style close symbol; excluded |
| 34 | ✖ | [public/savings.html:68](../public/savings.html#L68) | Text-style close symbol; excluded |
| 35 | 📋 | [public/spendit/index.html:237](../public/spendit/index.html#L237) | Static HTML |
| 36 | 🍴 | [public/spendit/index.html:358](../public/spendit/index.html#L358) | Static HTML |
| 37 | ✖ | [public/wishlist.html:213](../public/wishlist.html#L213) | Text-style close symbol; excluded |
| 38 | ✖ | [public/wishlist.html:253](../public/wishlist.html#L253) | Text-style close symbol; excluded |
| 39 | ✖ | [public/wishlist.html:276](../public/wishlist.html#L276) | Text-style close symbol; excluded |
| 40 | 🏠 | [public/wishlist.html:284](../public/wishlist.html#L284) | Static HTML |
| 41 | ✖ | [public/wishlist.html:310](../public/wishlist.html#L310) | Text-style close symbol; excluded |
| 42 | ✖ | [public/wishlist.html:344](../public/wishlist.html#L344) | Text-style close symbol; excluded |
| 43 | 🗑 | [public/wishlist.html:395](../public/wishlist.html#L395) | Static HTML |
