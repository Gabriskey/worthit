const ACCOUNT_KEY = 'expensepath-accounts-v1';
const RECORD_KEY = 'expensepath-records-v1';
const UI_KEY = 'expensepath-ui-v1';
const categories = window.WorthItSpendItCategories;

const BANK_PRESETS = Object.freeze([
  { name: 'GCash', color: '#027CFF', textColor: '#FFFFFF' },
  { name: 'BPI', color: '#A42D31', textColor: '#FFFFFF' },
  { name: 'Wise', color: '#9EE771', textColor: '#07130A' },
  { name: 'PayPal', color: '#0E319F', textColor: '#FFFFFF' },
  { name: 'GoTyme', color: '#00F0FB', textColor: '#061313' }
]);
const BANK_PRESET_ACCOUNT_TYPES = new Set([
  'credit card',
  'savings account'
]);

let accounts = loadAccounts();
let records = loadRecords();
let ui = loadUi();
const CATEGORY_PIE_RANGES = new Set(['today', 'yesterday', 'last7', 'last30', 'last90', 'all', 'custom']);
let selectedAccountId = ui.selectedAccountId || accounts[0]?.id || '';
let recordType = 'income';
let calculatorAccumulator = null;
let calculatorCurrentInput = '';
let calculatorPendingOperator = '';
let calculatorWaitingForOperand = false;
let calculatorJustCalculated = false;
let calculatorError = '';
let currentPageId = ui.currentPageId || 'dashboardPage';
let editingRecordId = null;
let selectedBankPresetName = '';

let editingTransferId = null;
let pendingDelete = null;

let dashboardRange = 'thisMonth';
let dashboardCashFlowMode = 'monthly';
let dashboardSpendMode = 'weekly';
let dashboardEnabledCategories = new Set(categories.map(c => c.name));
let dashboardCollapsedCategories = new Set();
let categoryPieRange = CATEGORY_PIE_RANGES.has(ui.categoryPieRange) ? ui.categoryPieRange : 'all';
let categoryPieStartDate = String(ui.categoryPieStartDate || '');
let categoryPieEndDate = String(ui.categoryPieEndDate || '');
let hoveredCategoryPieSliceIndex = -1;
let cashFlowResizeFrame = 0;

let enabledAccountIds = new Set(ui.enabledAccountIds || accounts.map(a => a.id));

function accountIsEnabled(id){
  return enabledAccountIds.has(id);
}

function recordUsesEnabledAccount(record){
  if (!enabledAccountIds.size) return false;

  if (record.type === 'transfer') {
    return enabledAccountIds.has(record.fromId) || enabledAccountIds.has(record.toId);
  }

  return enabledAccountIds.has(record.accountId);
}

function toggleAccountForReports(id){
  if (enabledAccountIds.has(id)) {
    enabledAccountIds.delete(id);
  } else {
    enabledAccountIds.add(id);
  }

  saveUi();
  render();
}

function uid(prefix='id'){ return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2,8)}`; }
function money(value){
  return new Intl.NumberFormat('en-PH',{
    style:'currency',
    currency:'PHP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  }).format(Number(value)||0);
}

function compactMoney(value){
  const num = Number(value) || 0;

  if (num >= 1000000) return `₱${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `₱${(num / 1000).toFixed(1)}K`;

  return `₱${Math.round(num)}`;
}

function nowDate(){
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function formatDisplayDate(dateString){
  if (!dateString) return '';

  const [year, month, day] = dateString.split('-').map(Number);
  if (!year || !month || !day) return dateString;

  const date = new Date(year, month - 1, day);

  return date.toLocaleDateString('en-US', {
    month: 'long',
    day: '2-digit',
    year: 'numeric'
  }).toUpperCase();
}
function nowTime(){ const d = new Date(); return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; }
function loadAccounts(){ try { return JSON.parse(localStorage.getItem(ACCOUNT_KEY) || '[]'); } catch { return []; } }

function saveAccounts(){
  const raw =
    JSON.stringify(accounts);

  localStorage.setItem(
    ACCOUNT_KEY,
    raw
  );

  window.saveSpendItKeyToCloud?.(
    ACCOUNT_KEY,
    raw
  );
}

function loadRecords(){ try { return JSON.parse(localStorage.getItem(RECORD_KEY) || '[]'); } catch { return []; } }

function saveRecords(){
  const raw =
    JSON.stringify(records);

  localStorage.setItem(
    RECORD_KEY,
    raw
  );

  window.saveSpendItKeyToCloud?.(
    RECORD_KEY,
    raw
  );
}

function getLinkedTransferFee(transfer){
  if (!transfer?.transferFeeRecordId) return null;

  return records.find(record =>
    record.id === transfer.transferFeeRecordId &&
    record.source === 'transfer-fee' &&
    record.transferRecordId === transfer.id
  ) || null;
}

function transferFeeDescription(fromId, toId){
  const fromName = accounts.find(account => account.id === fromId)?.name || 'Account';
  const toName = accounts.find(account => account.id === toId)?.name || 'Account';
  return `Transfer fee: ${fromName} to ${toName}`;
}

function readTransferFee(){
  const raw = document.getElementById('recordTransferFee')?.value.trim() || '';
  if (!raw) return 0;

  const fee = Number(raw);
  if (!Number.isFinite(fee)) {
    window.WorthItModal.notice('Enter a valid transfer fee.');
    return null;
  }

  if (fee < 0) {
    window.WorthItModal.notice('Transfer fee cannot be negative.');
    return null;
  }

  return fee;
}

function loadUi(){ try { return JSON.parse(localStorage.getItem(UI_KEY) || '{}'); } catch { return {}; } }

function saveUi(){
  const raw =
    JSON.stringify({
      selectedAccountId,
      currentPageId,
      categoryPieRange,
      categoryPieStartDate,
      categoryPieEndDate,
      enabledAccountIds:
        [...enabledAccountIds]
    });

  localStorage.setItem(
    UI_KEY,
    raw
  );

  window.saveSpendItKeyToCloud?.(
    UI_KEY,
    raw
  );
}

window.reloadSpendItFromStorage =
  function() {
    accounts =
      loadAccounts();

    records =
      loadRecords();

    ui =
      loadUi();

    selectedAccountId =
      ui.selectedAccountId ||
      accounts[0]?.id ||
      "";

    currentPageId =
      ui.currentPageId ||
      "dashboardPage";

    categoryPieRange =
      CATEGORY_PIE_RANGES.has(ui.categoryPieRange)
        ? ui.categoryPieRange
        : 'all';

    categoryPieStartDate =
      String(ui.categoryPieStartDate || '');

    categoryPieEndDate =
      String(ui.categoryPieEndDate || '');

    enabledAccountIds =
      new Set(
        ui.enabledAccountIds ||
        accounts.map(
          account => account.id
        )
      );

    setPage(currentPageId);
    render();
  };

function accountBalance(accountId){
  const account = accounts.find(a => a.id === accountId);
  let balance = Number(account?.initial || 0);
  records.forEach(r => {
    const amount = Number(r.amount || 0);
    if (r.type === 'income' && r.accountId === accountId) balance += amount;
    if (r.type === 'expense' && r.accountId === accountId) balance -= amount;
    if (r.type === 'transfer') {
      if (r.fromId === accountId) balance -= amount;
      if (r.toId === accountId) balance += amount;
    }
  });
  return balance;
}

document.querySelectorAll('[data-range]').forEach(btn => {
  btn.addEventListener('click', () => setDashboardRange(btn.dataset.range));
});

const categoryPieRangeSelect = document.getElementById('categoryPieRangeSelect');
const categoryPieStartDateInput = document.getElementById('categoryPieStartDate');
const categoryPieEndDateInput = document.getElementById('categoryPieEndDate');

categoryPieRangeSelect?.addEventListener('change', () => {
  categoryPieRange = categoryPieRangeSelect.value;
  updateCategoryPieChartRange();
});

categoryPieStartDateInput?.addEventListener('change', () => {
  categoryPieStartDate = categoryPieStartDateInput.value;
  updateCategoryPieChartRange();
});

categoryPieEndDateInput?.addEventListener('change', () => {
  categoryPieEndDate = categoryPieEndDateInput.value;
  updateCategoryPieChartRange();
});

document.querySelectorAll('[data-cashflow-mode]').forEach(btn => {
  btn.addEventListener('click', () => {
    dashboardCashFlowMode = btn.dataset.cashflowMode;
    renderDashboard();
  });
});

window.addEventListener('resize', () => {
  if (cashFlowResizeFrame) return;

  cashFlowResizeFrame = requestAnimationFrame(() => {
    cashFlowResizeFrame = 0;
    const canvas = document.getElementById('dashboardCashFlowChart');
    const rect = canvas?.getBoundingClientRect();

    if (rect?.width && rect.height) renderDashboardCashFlowChart();
  });
});

document.querySelectorAll('[data-spend-mode]').forEach(btn => {
  btn.addEventListener('click', () => {
    dashboardSpendMode = btn.dataset.spendMode;
    renderDashboard();
  });
});

function setPage(pageId){
  if (pageId !== 'accountDetailPage') {
    pageId = 'dashboardPage';
  }

  currentPageId = pageId;

  const inAccountPage = pageId === 'dashboardPage' || pageId === 'accountDetailPage';

  document.querySelectorAll('.page').forEach(p => {
    p.classList.toggle('active', p.id === pageId);
  });

  const hideHero = pageId === 'accountDetailPage';
  document.getElementById('mainHero').style.display = hideHero ? 'none' : '';

  document.getElementById('quickAddBtn').style.display = inAccountPage ? 'grid' : 'none';

  if (!inAccountPage) {
    toggleQuick(false);
  }

saveUi();
}

function render(){
  if (!accounts.length) {
    selectedAccountId = '';
  } else if (!accounts.some(a => a.id === selectedAccountId)) {
    selectedAccountId = accounts[0].id;
  }
  saveUi();
  renderSummary();
  renderRecords();
  renderAccountDetail();
  populateAccountSelects();
  renderDashboard();
  renderCharts();
}

function renderSummary(){
  const net = accounts.reduce((sum,a) => sum + accountBalance(a.id), 0);
  const income = records.filter(r => r.type === 'income').reduce((s,r) => s + Number(r.amount || 0), 0);
  const expense = records.filter(r => r.type === 'expense').reduce((s,r) => s + Number(r.amount || 0), 0);
  const selected = accounts.find(a => a.id === selectedAccountId);
  const selectedRecords = records.filter(r => r.accountId === selectedAccountId || r.fromId === selectedAccountId || r.toId === selectedAccountId);

  setText('sumNet', money(net));
  setText('sumIncome', money(income));
  setText('sumExpense', money(expense));
  setText('sumAccounts', accounts.length);
  setText('statSelected', selected?.name || '—');
  setText('statBalance', money(selected ? accountBalance(selected.id) : 0));
  setText('statRecords', selectedRecords.length);
  setText('statTransfers', selectedRecords.filter(r => r.type === 'transfer').length);
}

function openAccountPage(id){
  selectedAccountId = id;
  setPage('accountDetailPage');
  render();
}

function backToAccounts(){
  setPage('dashboardPage');
  render();
}

function openDeleteModal(title, text, onDelete, confirmLabel = 'Delete'){
  pendingDelete = onDelete;
  document.getElementById('deleteModalTitle').textContent = title;
  document.getElementById('deleteModalText').textContent = text;
  document.getElementById('deleteModalConfirmButton').textContent = confirmLabel;
  document.getElementById('deleteModalBackdrop').classList.add('open');
}

function closeDeleteModal(){
  pendingDelete = null;
  document.getElementById('deleteModalBackdrop').classList.remove('open');
}

function confirmDelete(){
  const action = pendingDelete;
  closeDeleteModal();

  if (typeof action === 'function') {
    action();
  }
}

function accountUsesId(value, id){
  return String(value || '') === String(id);
}

function parseAccountDependencyCollection(value, label){
  if (value === null) return [];

  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;

    if (!Array.isArray(parsed)) {
      throw new Error(`${label} is not an array.`);
    }

    return parsed;
  } catch (error) {
    throw new Error(`Could not verify ${label} dependencies.`);
  }
}

async function loadCrossAppAccountDependencies(id){
  const [
    { auth },
    { loadUserStorageKey }
  ] = await Promise.all([
    import('./firebase.js'),
    import('./database.js')
  ]);

  const user = auth.currentUser;

  if (!user) {
    throw new Error('Sign in before deleting an account.');
  }

  const [earnItValue, savingsValue] = await Promise.all([
    loadUserStorageKey(
      user.uid,
      'earnit',
      'salary-growth-tracker-v1'
    ),
    loadUserStorageKey(
      user.uid,
      'saveit',
      'savingsGoals'
    )
  ]);

  if (auth.currentUser?.uid !== user.uid) {
    throw new Error('Your signed-in account changed. Please try again.');
  }

  const earnItEntries = parseAccountDependencyCollection(
    earnItValue,
    'Income'
  );
  const savingsGoals = parseAccountDependencyCollection(
    savingsValue,
    'Savings'
  );

  return {
    earnItEntries: earnItEntries.filter(entry =>
      accountUsesId(entry?.spendItAccountId, id)
    ).length,
    savingsGoals: savingsGoals.filter(goal =>
      accountUsesId(goal?.accountId, id)
    ).length
  };
}

function setAccountDeleteChecking(isChecking){
  const button = document.getElementById('accountModalDeleteButton');
  if (!button) return;

  button.disabled = isChecking;
  button.textContent = isChecking ? 'Checking account...' : 'Delete Account';
}

function setAccountDeleteVisibility(isVisible){
  const button = document.getElementById('accountModalDeleteButton');
  if (!button) return;

  button.hidden = !isVisible;
  button.disabled = false;
  button.textContent = 'Delete Account';
}

function accountDependencyMessage(account, counts){
  const dependencies = [
    [counts.records, 'Wallet record'],
    [counts.earnItEntries, 'Income entry'],
    [counts.savingsGoals, 'Savings goal']
  ].filter(([count]) => count > 0);

  const detailLines = dependencies.map(([count, label]) =>
    `- ${count} ${label}${count === 1 ? '' : 's'}`
  );

  return `Cannot delete ${account.name} because it is still in use:\n\n${detailLines.join('\n')}\n\nMove or delete those items first, then try again.`;
}

async function deleteAccount(id){
  const account = accounts.find(a => a.id === id);
  if (!account) return;

  const countDependentRecords = () => records.filter(record =>
    accountUsesId(record.accountId, id) ||
    accountUsesId(record.fromId, id) ||
    accountUsesId(record.toId, id)
  ).length;

  if (countDependentRecords()) {
    await window.WorthItModal.notice(accountDependencyMessage(account, {
      records: countDependentRecords(),
      earnItEntries: 0,
      savingsGoals: 0
    }), {
      title: 'Account still in use',
      variant: 'warning'
    });
    return;
  }

  setAccountDeleteChecking(true);

  try {
    const crossAppCounts =
      await loadCrossAppAccountDependencies(id);
    const recordCount = countDependentRecords();
    const currentAccount = accounts.find(a => a.id === id);

    if (!currentAccount) return;

    if (
      recordCount ||
      crossAppCounts.earnItEntries ||
      crossAppCounts.savingsGoals
    ) {
      await window.WorthItModal.notice(accountDependencyMessage(currentAccount, {
        records: recordCount,
        ...crossAppCounts
      }), {
        title: 'Account still in use',
        variant: 'warning'
      });
      return;
    }

    openDeleteModal(
      `Delete ${currentAccount.name}?`,
      'This account is empty and is not used by Income or Savings. This cannot be undone.',
      () => {
        closeAccountModal();
        accounts = accounts.filter(a => a.id !== id);
        saveAccounts();
        render();
      },
      'Delete Account'
    );
  } catch (error) {
    console.error('Could not verify account dependencies:', error);
    await window.WorthItModal.notice(
      error.message || 'Could not verify Income and Savings dependencies. Please try again.',
      {
        title: 'Could not verify dependencies',
        variant: 'warning'
      }
    );
  } finally {
    setAccountDeleteChecking(false);
  }
}

function sortNewestFirst(a, b) {
  const dateCompare = `${b.date || ''}T${b.time || ''}`.localeCompare(`${a.date || ''}T${a.time || ''}`);
  if (dateCompare !== 0) return dateCompare;

  return Number(b.createdAt || 0) - Number(a.createdAt || 0);
}

function renderRecords(){
  const recordsTitle = document.getElementById('recordsTitle');
  const recordFilter = document.getElementById('recordFilter');
  const recordsList = document.getElementById('recordsList');

  if (!recordsTitle || !recordFilter || !recordsList) return;

  const selected = accounts.find(a => a.id === selectedAccountId);
  recordsTitle.innerHTML = window.WorthItIcons.render("clipboard-list") + (selected ? ` ${escapeHtml(selected.name)} Records` : " Records");
  const filter = recordFilter.value;
  let list = records.filter(r => r.accountId === selectedAccountId || r.fromId === selectedAccountId || r.toId === selectedAccountId);
  if (filter !== 'all') list = list.filter(r => r.type === filter);
  list.sort(sortNewestFirst);
  if (!list.length) {
    recordsList.innerHTML = '<div class="empty">No records for this account yet.</div>';
    return;
  }
  recordsList.innerHTML = list.map(r => {
    const cat = categories.find(c => c.name === r.category) || categories[categories.length - 1];
    let title = r.description || r.category || 'Record';
    let meta = `${formatDisplayDate(r.date)} ${r.time || ''}`;
    let amountClass = r.type;
    let sign = r.type === 'income' ? '+' : '-';
    if (r.type === 'transfer') {
      const from = accounts.find(a => a.id === r.fromId)?.name || 'Account';
      const to = accounts.find(a => a.id === r.toId)?.name || 'Account';
      title = r.description || `Transfer: ${from} → ${to}`;
      meta = `${from} → ${to} · ${formatDisplayDate(r.date)} ${r.time || ''}`;
      amountClass = r.fromId === selectedAccountId ? 'expense' : 'income';
      sign = r.fromId === selectedAccountId ? '-' : '+';
    }
    return `<div class="record-row">
      <div class="record-icon" style="background:${cat.color}">${window.renderWorthItCategoryIcon(cat.name)}</div>
      <div><div class="record-title">${escapeHtml(title)}</div><div class="record-meta">${escapeHtml(r.subcategory || r.category || 'Transfer')} · ${escapeHtml(meta)}</div></div>
      <div>
  <div class="record-amount ${escapeHtml(amountClass)}">${sign}${money(r.amount)}</div>
<div class="record-actions">
  <button class="record-edit-btn" type="button" onclick="${r.type === 'transfer' ? `editTransfer(${spendItHandlerArg(r.id)})` : `editRecord(${spendItHandlerArg(r.id)})`}" title="Edit">${window.WorthItIcons.render("pencil")}</button>
  <button class="record-delete-btn" type="button" onclick="deleteRecord(${spendItHandlerArg(r.id)})" title="Delete">${window.WorthItIcons.render("trash-2")}</button>
</div>
</div>
    </div>`;
  }).join('');
}

function renderAccountDetail(){
  const selected = accounts.find(a => a.id === selectedAccountId);
  if (!selected) return;

  const accountRecords = records.filter(r =>
    r.accountId === selectedAccountId ||
    r.fromId === selectedAccountId ||
    r.toId === selectedAccountId
  );

  document.getElementById('accountDetailTitle').innerHTML =
  `<span class="account-dot" style="background:${safeSpendItAccountColor(selected.color)}"></span>${escapeHtml(selected.name)}`;
  document.getElementById('accountDetailRecordsTitle').innerHTML = window.WorthItIcons.render("clipboard-list") + ` ${escapeHtml(selected.name)} Records`;
  document.getElementById('detailBalance').textContent = money(accountBalance(selected.id));
  document.getElementById('detailRecords').textContent = accountRecords.length;

  const filter = document.getElementById('detailRecordFilter').value;

  let list = [...accountRecords];

  if (filter !== 'all') {
    list = list.filter(r => r.type === filter);
  }

  list.sort(sortNewestFirst);

  if (!list.length) {
    document.getElementById('accountDetailRecordsList').innerHTML =
      '<div class="empty">No records for this account yet.</div>';
    return;
  }

  document.getElementById('accountDetailRecordsList').innerHTML = list.map(r => {
    const cat = categories.find(c => c.name === r.category) || categories[categories.length - 1];

    let title = r.description || r.category || 'Record';
    let meta = `${formatDisplayDate(r.date)} ${r.time || ''}`;
    let amountClass = r.type;
    let sign = r.type === 'income' ? '+' : '-';

    if (r.type === 'transfer') {
      const from = accounts.find(a => a.id === r.fromId)?.name || 'Account';
      const to = accounts.find(a => a.id === r.toId)?.name || 'Account';

      title = r.description || `Transfer: ${from} → ${to}`;
      meta = `${from} → ${to} · ${formatDisplayDate(r.date)} ${r.time || ''}`;
      amountClass = r.fromId === selectedAccountId ? 'expense' : 'income';
      sign = r.fromId === selectedAccountId ? '-' : '+';
    }

    return `<div class="record-row">
      <div class="record-icon" style="background:${cat.color}">${window.renderWorthItCategoryIcon(cat.name)}</div>
      <div>
        <div class="record-title">${escapeHtml(title)}</div>
        <div class="record-meta">${escapeHtml(r.subcategory || r.category || 'Transfer')} · ${escapeHtml(meta)}</div>
      </div>
      <div>
  <div class="record-amount ${escapeHtml(amountClass)}">${sign}${money(r.amount)}</div>
<div class="record-actions">
  <button class="record-edit-btn" type="button" onclick="${r.type === 'transfer' ? `editTransfer(${spendItHandlerArg(r.id)})` : `editRecord(${spendItHandlerArg(r.id)})`}" title="Edit">${window.WorthItIcons.render("pencil")}</button>
  <button class="record-delete-btn" type="button" onclick="deleteRecord(${spendItHandlerArg(r.id)})" title="Delete">${window.WorthItIcons.render("trash-2")}</button>
</div>
</div>
    </div>`;
  }).join('');
}

function renderCharts(){
  renderCategoryPieChart();
  renderWeeklyTrendChart();
  renderDashboardCashFlowChart();
  renderDashboardSpendChart();
  renderDashboardSpendingMixChart();
}

function clearCanvas(canvas){
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

function setupCanvas(canvas){
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * devicePixelRatio;
  canvas.height = rect.height * devicePixelRatio;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  return { ctx, width: rect.width, height: rect.height };
}

function setupCashFlowCanvas(canvas){
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;

  const dpr = window.devicePixelRatio || 1;
  const backingWidth = Math.round(rect.width * dpr);
  const backingHeight = Math.round(rect.height * dpr);

  if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
    canvas.width = backingWidth;
    canvas.height = backingHeight;
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(backingWidth / rect.width, 0, 0, backingHeight / rect.height, 0, 0);

  return { ctx, width: rect.width, height: rect.height };
}

function clearCashFlowCanvas(ctx, width, height){
  ctx.clearRect(0, 0, width, height);
}

function formatCategoryPieDate(date){
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric'
  });
}

function formatCategoryPieDateRange(start, end){
  if (dateKey(start) === dateKey(end)) {
    return formatCategoryPieDate(start);
  }

  return `${formatCategoryPieDate(start)} - ${formatCategoryPieDate(end)}`;
}

function getCategoryPieRangeState(){
  const today = parseDateKey(nowDate());

  if (categoryPieRange === 'all') {
    return { valid: true, label: 'All Time', start: null, end: null };
  }

  if (categoryPieRange === 'today') {
    return { valid: true, label: 'Today', start: today, end: today };
  }

  if (categoryPieRange === 'yesterday') {
    const yesterday = addDays(today, -1);
    return { valid: true, label: 'Yesterday', start: yesterday, end: yesterday };
  }

  if (categoryPieRange === 'last7' || categoryPieRange === 'last30' || categoryPieRange === 'last90') {
    const days = categoryPieRange === 'last7'
      ? 7
      : categoryPieRange === 'last30'
        ? 30
        : 90;
    const start = addDays(today, -(days - 1));

    return {
      valid: true,
      label: formatCategoryPieDateRange(start, today),
      start,
      end: today
    };
  }

  const start = parseDateKey(categoryPieStartDate);
  const end = parseDateKey(categoryPieEndDate);

  if (!start || !end) {
    return {
      valid: false,
      label: 'Custom Range',
      message: 'Choose both a start date and an end date.'
    };
  }

  if (start > end) {
    return {
      valid: false,
      label: 'Custom Range',
      message: 'Start date must be on or before end date.'
    };
  }

  return {
    valid: true,
    label: formatCategoryPieDateRange(start, end),
    start,
    end
  };
}

function setCategoryPieRangeError(message = ''){
  const error = document.getElementById('categoryPieRangeError');
  if (!error) return;

  error.textContent = message;
  error.hidden = !message;
}

function syncCategoryPieRangeControls(){
  const customRange = document.getElementById('categoryPieCustomRange');

  if (categoryPieRangeSelect) {
    categoryPieRangeSelect.value = categoryPieRange;
  }

  if (categoryPieStartDateInput) {
    categoryPieStartDateInput.value = categoryPieStartDate;
  }

  if (categoryPieEndDateInput) {
    categoryPieEndDateInput.value = categoryPieEndDate;
  }

  if (customRange) {
    customRange.hidden = categoryPieRange !== 'custom';
  }
}

function updateCategoryPieChartRange(){
  const range = getCategoryPieRangeState();
  setCategoryPieRangeError(range.valid ? '' : range.message);
  hoveredCategoryPieSliceIndex = -1;
  saveUi();
  renderCategoryPieChart();
}

function getCategoryPieSliceIndex(x, y, cx, cy, radius, slices){
  const dx = x - cx;
  const dy = y - cy;
  const distance = Math.sqrt(dx * dx + dy * dy);

  if (distance > radius) return -1;

  let angle = Math.atan2(dy, dx);
  if (angle < -Math.PI / 2) angle += Math.PI * 2;

  return slices.findIndex(slice =>
    angle >= slice.start && angle <= slice.end
  );
}

function attachCategoryPieHover(canvas, slices, cx, cy, radius){
  const tooltip = getCanvasTooltip();

  canvas.onmousemove = function(event){
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const nextIndex = getCategoryPieSliceIndex(x, y, cx, cy, radius, slices);

    canvas.style.cursor = nextIndex >= 0 ? 'pointer' : 'default';

    if (nextIndex >= 0) {
      tooltip.textContent = slices[nextIndex].title;
      tooltip.style.left = event.clientX + 'px';
      tooltip.style.top = event.clientY + 'px';
      tooltip.style.opacity = '1';
    } else {
      tooltip.style.opacity = '0';
    }

    if (nextIndex !== hoveredCategoryPieSliceIndex) {
      hoveredCategoryPieSliceIndex = nextIndex;
      renderCategoryPieChart();
    }
  };

  canvas.onmouseleave = function(){
    tooltip.style.opacity = '0';
    canvas.style.cursor = 'default';

    if (hoveredCategoryPieSliceIndex !== -1) {
      hoveredCategoryPieSliceIndex = -1;
      renderCategoryPieChart();
    }
  };
}

function renderCategoryPieChart(){
  const canvas = document.getElementById('categoryPieChart');
  const legend = document.getElementById('categoryPieLegend');
  const rangeLabel = document.getElementById('categoryPieRangeLabel');
  if (!canvas || !legend || !rangeLabel) return;

  const range = getCategoryPieRangeState();
  syncCategoryPieRangeControls();
  rangeLabel.textContent = range.label;
  setCategoryPieRangeError(range.valid ? '' : range.message);

  const { ctx, width, height } = setupCanvas(canvas);
  clearCanvas(canvas);

  if (!range.valid) {
    drawEmptyChart(ctx, range.message);
    legend.innerHTML = '';
    hoveredCategoryPieSliceIndex = -1;
    canvas.style.cursor = 'default';
    attachCanvasHover(canvas, []);
    return;
  }

  const expenseTotals = {};
  records
    .filter(r =>
      r.type === 'expense' &&
      recordUsesEnabledAccount(r) &&
      (!range.start || isWithinRange(r, range))
    )
    .forEach(r => {
      expenseTotals[r.category] = (expenseTotals[r.category] || 0) + Number(r.amount || 0);
    });

  const data = Object.entries(expenseTotals)
    .filter(([, total]) => total > 0)
    .map(([name, total]) => ({
      name,
      total,
      cat: categories.find(c => c.name === name) || categories[categories.length - 1]
    }));
  const total = data.reduce((sum, item) => sum + item.total, 0);

  if (!total) {
    const emptyMessage = range.start ? 'No expenses in this range.' : 'No expense data yet.';
    drawEmptyChart(ctx, emptyMessage);
    legend.innerHTML = `<div class="empty">${emptyMessage}</div>`;
    hoveredCategoryPieSliceIndex = -1;
    canvas.style.cursor = 'default';
    attachCanvasHover(canvas, []);
    return;
  }

  let start = -Math.PI / 2;
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(width, height) * 0.40;
  const slices = [];

  data.forEach((item, index) => {
    const categoryName = item.name;
    const amount = item.total;
    const slice = (item.total / total) * Math.PI * 2;
    const end = start + slice;
    const midpoint = start + slice / 2;
    const isHovered = index === hoveredCategoryPieSliceIndex;
    const offset = isHovered ? 8 : 0;
    const sliceCx = cx + Math.cos(midpoint) * offset;
    const sliceCy = cy + Math.sin(midpoint) * offset;

    ctx.beginPath();
    ctx.moveTo(sliceCx, sliceCy);
    ctx.arc(sliceCx, sliceCy, radius, start, end);
    ctx.closePath();
    ctx.fillStyle = item.cat.color;
    ctx.fill();

    if (isHovered) {
      ctx.strokeStyle = 'rgba(255,255,255,.72)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    slices.push({
      kind: 'arc',
      cx,
      cy,
      radius,
      start,
      end,
      title: `${categoryName} · ${money(amount)} · ${Math.round((amount / total) * 100)}%`
    });

    start = end;
  });

  legend.innerHTML = data.map(item => `
    <div class="category-pie-legend-item" title="${escapeHtml(item.name)} - ${money(item.total)}">
      <span class="category-pie-legend-name"><span class="category-pie-legend-dot" style="background:${item.cat.color}"></span>${escapeHtml(item.name)}</span>
      <strong>${money(item.total)}</strong>
    </div>
  `).join('');

  attachCategoryPieHover(canvas, slices, cx, cy, radius);
}

function renderWeeklyTrendChart(){
  const canvas = document.getElementById('weeklyTrendChart');
  if (!canvas) return;

  const { ctx, width, height } = setupCanvas(canvas);
  clearCanvas(canvas);

  const today = new Date();
  const day = today.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;

  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() + mondayOffset + i);

    return {
      label: d.toLocaleDateString('en-PH', { weekday: 'short' }),
      date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`,
      total: 0
    };
  });

records
  .filter(r => r.type === 'expense' && recordUsesEnabledAccount(r))
    .forEach(r => {
      const day = weekDays.find(d => d.date === r.date);
      if (day) day.total += Number(r.amount || 0);
    });

  const max = Math.max(...weekDays.map(d => d.total), 1);
  const chartLeft = 34;
  const chartBottom = height - 34;
  const chartTop = 24;
  const chartWidth = width - 54;
  const chartHeight = chartBottom - chartTop;

  ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--border');
  ctx.beginPath();
  ctx.moveTo(chartLeft, chartTop);
  ctx.lineTo(chartLeft, chartBottom);
  ctx.lineTo(width - 20, chartBottom);
  ctx.stroke();

  ctx.beginPath();
  weekDays.forEach((d, i) => {
    const x = chartLeft + (chartWidth / 6) * i;
    const y = chartBottom - (d.total / max) * chartHeight;

    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });

  ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent');
  ctx.lineWidth = 3;
  ctx.stroke();

  weekDays.forEach((d, i) => {
    const x = chartLeft + (chartWidth / 6) * i;
    const y = chartBottom - (d.total / max) * chartHeight;

    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent');
    ctx.fill();

    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-secondary');
    ctx.font = '12px Manrope, sans-serif';
    ctx.fillText(d.label, x - 12, height - 10);
  });
}


function setText(id, value){
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

function dateKey(date){
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}

function parseDateKey(value){
  if (!value) return null;
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
}

function addDays(date, days){
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function startOfMonth(date){
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function getDashboardDateRange(){
  const today = new Date();
  let start = startOfMonth(today);
  let end = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  if (dashboardRange === 'last3') start = new Date(today.getFullYear(), today.getMonth() - 2, 1);
  if (dashboardRange === 'last6') start = new Date(today.getFullYear(), today.getMonth() - 5, 1);
  if (dashboardRange === 'last12') start = new Date(today.getFullYear(), today.getMonth() - 11, 1);

  if (dashboardRange === 'all') {
    const dated = records.map(r => parseDateKey(r.date)).filter(Boolean).sort((a,b) => a - b);
    start = dated[0] || start;
    end = dated[dated.length - 1] || end;
  }

  if (dashboardRange === 'custom') {
    start = parseDateKey(document.getElementById('dashboardStartDate')?.value) || start;
    end = parseDateKey(document.getElementById('dashboardEndDate')?.value) || end;
  }

  return { start, end };
}

function isWithinRange(record, range){
  const d = parseDateKey(record.date);
  if (!d) return false;
  return d >= range.start && d <= range.end;
}

function getDashboardRecords(){
  const range = getDashboardDateRange();

  return records.filter(r =>
    isWithinRange(r, range) &&
    recordUsesEnabledAccount(r) &&
    (r.type !== 'expense' || dashboardEnabledCategories.has(r.category || 'Others')) &&
    (r.type !== 'income' || dashboardEnabledCategories.has('Income'))
  );
}

function getDashboardExpenses(){
  return getDashboardRecords().filter(r => r.type === 'expense');
}

function setDashboardRange(range){
  dashboardRange = range;

  document.querySelectorAll('[data-range]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.range === dashboardRange);
  });

  renderDashboard();
}

function toggleAllDashboardCategories(){
  if (dashboardEnabledCategories.size === categories.length) {
    dashboardEnabledCategories = new Set();
  } else {
    dashboardEnabledCategories = new Set(categories.map(c => c.name));
  }
  renderDashboard();
}

function toggleDashboardCategory(name){
  if (dashboardEnabledCategories.has(name)) {
    dashboardEnabledCategories.delete(name);
  } else {
    dashboardEnabledCategories.add(name);
  }
  renderDashboard();
}

function toggleDashboardCategoryCollapse(name){
  if (dashboardCollapsedCategories.has(name)) {
    dashboardCollapsedCategories.delete(name);
  } else {
    dashboardCollapsedCategories.add(name);
  }
  renderDashboard();
}

function renderDashboard(){
  renderDashboardAccounts();
  renderDashboardCategories();
  renderDashboardKpis();
  renderDashboardHeatmap();
  renderDashboardCashFlowChart();
  renderDashboardSpendChart();
  renderDashboardSpendingMixChart();

  document.querySelectorAll('[data-range]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.range === dashboardRange);
  });

  document.querySelectorAll('[data-cashflow-mode]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.cashflowMode === dashboardCashFlowMode);
  });

  document.querySelectorAll('[data-spend-mode]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.spendMode === dashboardSpendMode);
  });
}

function renderDashboardAccounts(){
  const wrap = document.getElementById('dashboardAccountsGrid');
  if (!wrap) return;

  const totalBalance = accounts.reduce((sum, account) => sum + accountBalance(account.id), 0);
  const totalBalanceElement = document.getElementById('dashboardTotalBalance');
  if (totalBalanceElement) totalBalanceElement.textContent = money(totalBalance);

if (!accounts.length) {
  wrap.innerHTML = `
    <button class="add-account-card" type="button" onclick="openAccountModal()">
      <span>Add account</span>
      <span class="add-account-plus">${window.WorthItIcons.render("plus")}</span>
    </button>
  `;
  return;
}

  wrap.innerHTML = accounts.map(account => {
    const preset = getAccountPreset(account);
    const usesLightText = preset?.textColor === '#FFFFFF';
    const presetClass = preset ? ' is-preset' : '';
    const eyeUsesLightIcon = !preset || usesLightText;
    const presetStyle = preset
      ? ` style="--account-card-color:${preset.color};--account-card-text:${preset.textColor}"`
      : '';
    const isEnabled = accountIsEnabled(account.id);
    const toggleLabel = `${isEnabled ? 'Hide' : 'Show'} ${account.name}`;

    return `
<div class="dashboard-account-card${presetClass} ${isEnabled ? 'active' : ''}"${presetStyle} role="button" tabindex="0" onclick="openAccountPage(${spendItHandlerArg(account.id)})" onkeydown="if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openAccountPage(${spendItHandlerArg(account.id)}); }">
      <div class="dashboard-account-top">
        <div>
          <div class="dashboard-account-name">
            <span class="account-dot" style="background:${safeSpendItAccountColor(account.color)}"></span>
            ${escapeHtml(account.name)}
          </div>
          <div class="dashboard-account-type">${escapeHtml(formatAccountType(account.type))}</div>
        </div>
        <button class="btn account-toggle-btn${eyeUsesLightIcon ? ' light-icon' : ''}" type="button" title="${escapeHtml(toggleLabel)}" aria-label="${escapeHtml(toggleLabel)}" onclick="event.stopPropagation(); toggleAccountForReports(${spendItHandlerArg(account.id)})">
          <img src="../earnit/assets/${isEnabled ? 'eye_open.png' : 'eye_closed.png'}" alt="" class="account-eye-icon">
        </button>
      </div>
      <div class="dashboard-account-balance">${money(accountBalance(account.id))}</div>
    </div>
  `;
  }).join('') + `
  <button class="add-account-card" type="button" onclick="openAccountModal()">
    <span>Add account</span>
    <span class="add-account-plus">${window.WorthItIcons.render("plus")}</span>
  </button>
`;
}

function renderDashboardCategories(){
  const wrap = document.getElementById('dashboardCategoryList');
  if (!wrap) return;

  const search = (document.getElementById('dashboardCategorySearch')?.value || '').toLowerCase().trim();

  const filtered = categories.filter(cat => {
    const haystack = `${cat.name} ${cat.subs.join(' ')}`.toLowerCase();
    return !search || haystack.includes(search);
  });

  wrap.innerHTML = filtered.map(cat => {
    const enabled = dashboardEnabledCategories.has(cat.name);
return `
  <div class="dashboard-category-item">
    <button class="dashboard-category-main" type="button" onclick="toggleDashboardCategory('${escapeAttr(cat.name)}')">
      <span class="dashboard-category-check ${enabled ? '' : 'off'}">${window.WorthItIcons.render("check")}</span>
      <span class="dashboard-category-name">${escapeHtml(cat.name)}</span>
      <span>${window.renderWorthItCategoryIcon(cat.name,false)}</span>
    </button>
  </div>
`;
  }).join('');
}

function renderDashboardKpis(){
  const range = getDashboardDateRange();
  const list = getDashboardRecords();
  const income = list.filter(r => r.type === 'income').reduce((s,r) => s + Number(r.amount || 0), 0);
  const expense = list.filter(r => r.type === 'expense').reduce((s,r) => s + Number(r.amount || 0), 0);
  const savingsRate = income ? ((income - expense) / income) * 100 : 0;
  const days = Math.max(1, Math.round((range.end - range.start) / 86400000) + 1);
  const avgDailySpend = expense / days;

  const essentialCategories = new Set(['Food & Drinks', 'Housing', 'Transportation', 'Vehicle', 'Communication, PC', 'Financial expenses']);
  const essential = list
    .filter(r => r.type === 'expense' && essentialCategories.has(r.category))
    .reduce((s,r) => s + Number(r.amount || 0), 0);
  const essentialPercent = expense ? (essential / expense) * 100 : 0;

  setText('kpiSavingsRate', `${savingsRate.toFixed(1)}%`);
  setText('kpiAvgDailySpend', money(avgDailySpend));
  setText('kpiEssentialSpend', `${essentialPercent.toFixed(1)}%`);
  setText('kpiSavingsHint', income ? (savingsRate >= 20 ? 'Great! Exceeding the 20% rule' : 'Below the 20% savings goal') : 'No income in this range');
  setText('kpiAvgDailyHint', `Based on ${money(expense)} spend over ${days} days`);
  setText('kpiEssentialHint', `${money(essential)} of ${money(expense)} total expenses`);
}
function renderDashboardHeatmap(){
  const wrap = document.getElementById('expenseHeatmap');
  if (!wrap) return;

  const range = getDashboardDateRange();
  const totals = {};

  getDashboardExpenses().forEach(r => {
    totals[r.date] = (totals[r.date] || 0) + Number(r.amount || 0);
  });

  const values = Object.values(totals);
  const max = Math.max(...values, 1);
  const total = values.reduce((s,v) => s + v, 0);
  setText('heatmapRangeTotal', `Total range spend: ${money(total)}`);

  const months = {};
  let d = new Date(range.start);
  const end = new Date(range.end);

  while (d <= end) {
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,'0')}`;
    if (!months[monthKey]) {
      months[monthKey] = {
        label: d.toLocaleDateString('en-US', { month:'short', year:'numeric' }),
        cells: []
      };
    }

    const key = dateKey(d);
    const amount = totals[key] || 0;
    const level = amount <= 0 ? 0 : Math.min(4, Math.ceil((amount / max) * 4));
    const displayDate = parseDateKey(key).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
    const displayAmount = money(amount);

    months[monthKey].cells.push(`
      <span 
        class="heatmap-cell expense-activity-tile level-${level}"
        tabindex="0"
        data-date="${escapeHtml(displayDate)}"
        data-amount="${escapeHtml(displayAmount)}"
        aria-label="${escapeHtml(`${displayDate}, ${displayAmount}`)}">
      </span>
    `);

    d = addDays(d, 1);
  }

  wrap.innerHTML = `
    <div class="heatmap-grid">
      ${Object.values(months).map(month => `
        <div class="heatmap-month-row">
          <div class="heatmap-month-label">${month.label}</div>
          ${month.cells.join('')}
        </div>
      `).join('')}
    </div>
  `;

  attachExpenseActivityTileDetails(wrap);
}

function getExpenseActivityTooltip(){
  let tooltip = document.getElementById('expenseActivityTooltip');

  if (!tooltip) {
    tooltip = document.createElement('div');
    tooltip.id = 'expenseActivityTooltip';
    tooltip.className = 'expense-activity-tooltip';
    tooltip.setAttribute('aria-hidden', 'true');
    document.body.appendChild(tooltip);
  }

  return tooltip;
}

function showExpenseActivityTooltip(tile, left, top){
  const tooltip = getExpenseActivityTooltip();
  tooltip.innerHTML = `<strong>${escapeHtml(tile.dataset.date)}</strong><span>${escapeHtml(tile.dataset.amount)}</span>`;
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
  tooltip.style.opacity = '1';
  tooltip.setAttribute('aria-hidden', 'false');
}

function hideExpenseActivityTooltip(){
  const tooltip = document.getElementById('expenseActivityTooltip');
  if (!tooltip) return;

  tooltip.style.opacity = '0';
  tooltip.setAttribute('aria-hidden', 'true');
}

function attachExpenseActivityTileDetails(wrap){
  wrap.querySelectorAll('.heatmap-cell').forEach(tile => {
    tile.addEventListener('mouseenter', event => {
      showExpenseActivityTooltip(tile, event.clientX, event.clientY);
    });

    tile.addEventListener('mousemove', event => {
      showExpenseActivityTooltip(tile, event.clientX, event.clientY);
    });

    tile.addEventListener('mouseleave', hideExpenseActivityTooltip);

    tile.addEventListener('focus', () => {
      const rect = tile.getBoundingClientRect();
      showExpenseActivityTooltip(tile, rect.left + rect.width / 2, rect.top);
    });

    tile.addEventListener('blur', hideExpenseActivityTooltip);
  });
}

function groupRecordsByMode(list, mode){
  const map = {};

  list.forEach(r => {
    const d = parseDateKey(r.date);
    if (!d) return;

    let key = r.date;
    let label = d.toLocaleDateString('en-PH', { month:'short', day:'numeric' });

    if (mode === 'weekly') {
      const monday = addDays(d, d.getDay() === 0 ? -6 : 1 - d.getDay());
      key = dateKey(monday);
      label = monday.toLocaleDateString('en-PH', { month:'short', day:'numeric' });
    }

    if (mode === 'monthly') {
      key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,'0')}`;
      label = d.toLocaleDateString('en-PH', { month:'short', year:'2-digit' });
    }

    if (!map[key]) map[key] = { key, label, income:0, expense:0, categories:{} };

    if (r.type === 'income') map[key].income += Number(r.amount || 0);
    if (r.type === 'expense') {
      const amount = Number(r.amount || 0);
      map[key].expense += amount;
      map[key].categories[r.category] = (map[key].categories[r.category] || 0) + amount;
    }
  });

  return Object.values(map).sort((a,b) => a.key.localeCompare(b.key));
}

function renderDashboardCashFlowChart(){
  const canvas = document.getElementById('dashboardCashFlowChart');
  if (!canvas) return;

  hideCashFlowTooltip();

  const list = groupRecordsByMode(getDashboardRecords(), dashboardCashFlowMode);
  const income = list.reduce((s,d) => s + d.income, 0);
  const expense = list.reduce((s,d) => s + d.expense, 0);

  setText('cashMoneyIn', money(income));
  setText('cashMoneyOut', money(expense));
  setText('cashWhatsLeft', money(income - expense));

  const setup = setupCashFlowCanvas(canvas);
  if (!setup) return;
  const { ctx, width, height } = setup;
  clearCashFlowCanvas(ctx, width, height);

  if (!list.length) {
    drawEmptyChart(ctx, 'No cash flow data yet.');
    return;
  }

  const styles = getComputedStyle(document.documentElement);
  drawCashFlowChart(ctx, width, height, list, [
    { key:'income', label:'Income', color:styles.getPropertyValue('--blue').trim() || '#9fcdf5' },
    { key:'expense', label:'Expense', color:styles.getPropertyValue('--danger').trim() || '#ff7b7b' }
  ]);
}

function renderDashboardSpendChart(){
  const canvas = document.getElementById('dashboardSpendChart');
  if (!canvas) return;

  const list = groupRecordsByMode(getDashboardRecords(), dashboardSpendMode);
  const max = Math.max(...list.map(d => d.expense), 0);
  const avg = list.length ? list.reduce((s,d) => s + d.expense, 0) / list.length : 0;

  setText('spendPeak', money(max));
  setText('spendAverage', money(avg));

  const { ctx, width, height } = setupCanvas(canvas);
  clearCanvas(canvas);

  if (!list.length) {
    drawEmptyChart(ctx, 'No spend data yet.');
    return;
  }

  drawStackedSpendChart(ctx, width, height, list);
}

function renderDashboardSpendingMixChart(){
  const canvas = document.getElementById('dashboardSpendingMixChart');
  const listWrap = document.getElementById('spendingMixList');
  if (!canvas || !listWrap) return;

  const totals = {};
  getDashboardExpenses().forEach(r => {
    totals[r.category] = (totals[r.category] || 0) + Number(r.amount || 0);
  });

  const data = Object.entries(totals)
    .map(([name, total]) => ({ name, total, cat: categories.find(c => c.name === name) || categories[categories.length - 1] }))
    .filter(item => item.total > 0)
    .sort((a,b) => b.total - a.total);

  const total = data.reduce((s,item) => s + item.total, 0);
  setText('spendingMixTotal', `Total spend: ${money(total)}`);

  const { ctx, width, height } = setupCanvas(canvas);
  clearCanvas(canvas);

  if (!data.length) {
    drawEmptyChart(ctx, 'No expense mix yet.');
    listWrap.innerHTML = '<div class="empty">No category expenses yet.</div>';
    return;
  }

  drawDonut(ctx, width, height, data, total);

  listWrap.innerHTML = data.slice(0, 8).map(item => {
    const percent = total ? (item.total / total) * 100 : 0;
    return `
      <div class="mix-row" title="${escapeHtml(item.name)} · ${money(item.total)} · ${percent.toFixed(1)}%">
        <div>
          <div class="mix-name"><span class="mix-dot" style="background:${item.cat.color}"></span>${escapeHtml(item.name)}</div>
          <div class="mix-bar"><div class="mix-bar-fill" style="width:${percent}%; background:${item.cat.color}"></div></div>
        </div>
        <div class="mix-percent">${percent.toFixed(0)}%</div>
      </div>
    `;
  }).join('');
}

function drawEmptyChart(ctx, text){
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-secondary');
  ctx.font = '14px Manrope, sans-serif';
  ctx.fillText(text, 20, 40);
}

function drawChartGrid(ctx, width, height, left, right, top, bottom){
  ctx.strokeStyle = 'rgba(244,240,232,.07)';
  ctx.lineWidth = 1;

  for (let i = 0; i <= 4; i++) {
    const y = top + ((bottom - top) / 4) * i;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
  }
}
function roundUpTo5k(value){
  return Math.max(5000, Math.ceil((Number(value) || 0) / 5000) * 5000);
}

function drawYAxisLabels(ctx, left, top, bottom, max){
  const labelColor = getComputedStyle(document.documentElement).getPropertyValue('--text-secondary');
  const roundedMax = roundUpTo5k(max);

  ctx.fillStyle = labelColor;
  ctx.font = '11px Manrope, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  const steps = 4;

  for (let i = 0; i <= steps; i++) {
    const value = roundedMax - (roundedMax / steps) * i;
    const y = top + ((bottom - top) / steps) * i;

    ctx.fillText(compactMoney(value), left - 8, y);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  return roundedMax;
}
function getCanvasTooltip(){
  let tooltip = document.getElementById('canvasTooltip');

  if (!tooltip) {
    tooltip = document.createElement('div');
    tooltip.id = 'canvasTooltip';
    tooltip.className = 'canvas-tooltip';
    document.body.appendChild(tooltip);
  }

  return tooltip;
}

function attachCanvasHover(canvas, points){
  const tooltip = getCanvasTooltip();

  canvas.onmousemove = function(event){
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    const hit = points.find(point => {
      if (point.kind === 'arc') {
        const dx = x - point.cx;
        const dy = y - point.cy;
        const distance = Math.sqrt(dx * dx + dy * dy);
        let angle = Math.atan2(dy, dx);
        if (angle < -Math.PI / 2) angle += Math.PI * 2;

        return distance <= point.radius &&
               distance >= (point.inner || 0) &&
               angle >= point.start &&
               angle <= point.end;
      }

      return x >= point.x - point.w / 2 &&
             x <= point.x + point.w / 2 &&
             y >= point.y - point.h / 2 &&
             y <= point.y + point.h / 2;
    });

    if (hit) {
      tooltip.textContent = hit.title;
      tooltip.style.left = event.clientX + 'px';
      tooltip.style.top = event.clientY + 'px';
      tooltip.style.opacity = '1';
    } else {
      tooltip.style.opacity = '0';
    }
  };

  canvas.onmouseleave = function(){
    tooltip.style.opacity = '0';
  };
}

function getCashFlowTooltip(){
  let tooltip = document.getElementById('cashFlowTooltip');

  if (!tooltip) {
    tooltip = document.createElement('div');
    tooltip.id = 'cashFlowTooltip';
    tooltip.className = 'cash-flow-tooltip';
    tooltip.setAttribute('aria-hidden', 'true');
    document.body.appendChild(tooltip);
  }

  return tooltip;
}

function hideCashFlowTooltip(){
  const tooltip = document.getElementById('cashFlowTooltip');
  if (!tooltip) return;

  tooltip.style.opacity = '0';
  tooltip.setAttribute('aria-hidden', 'true');
}

function formatCashFlowBucket(key, fallback){
  const monthlyMatch = String(key || '').match(/^(\d{4})-(\d{2})$/);
  if (monthlyMatch) {
    return new Date(Number(monthlyMatch[1]), Number(monthlyMatch[2]) - 1, 1)
      .toLocaleDateString('en-PH', { month:'long', year:'numeric' });
  }

  const date = parseDateKey(key);
  if (date) {
    return date.toLocaleDateString('en-PH', { month:'long', day:'numeric', year:'numeric' });
  }

  return fallback;
}

function colorWithAlpha(color, alpha){
  const hex = String(color || '').trim().replace('#', '');
  const normalized = hex.length === 3
    ? hex.split('').map(value => value + value).join('')
    : hex;

  if (/^[0-9a-f]{6}$/i.test(normalized)) {
    const value = Number.parseInt(normalized, 16);
    const red = (value >> 16) & 255;
    const green = (value >> 8) & 255;
    const blue = value & 255;
    return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
  }

  return color;
}

function traceSmoothLine(ctx, points){
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);

  for (let index = 1; index < points.length; index++) {
    const previous = points[index - 1];
    const current = points[index];
    const controlOffset = (current.x - previous.x) * .32;

    ctx.bezierCurveTo(
      previous.x + controlOffset,
      previous.y,
      current.x - controlOffset,
      current.y,
      current.x,
      current.y
    );
  }
}

function formatCashFlowAxisAmount(value){
  const amount = Number(value) || 0;

  if (amount >= 1000000) {
    const millions = amount / 1000000;
    return `₱${Number.isInteger(millions) ? millions : millions.toFixed(1)}M`;
  }

  if (amount >= 1000) {
    const thousands = amount / 1000;
    return `₱${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}K`;
  }

  return `₱${Math.round(amount)}`;
}

function drawCashFlowYAxisLabels(ctx, left, top, bottom, max){
  const roundedMax = roundUpTo5k(max);
  const steps = 4;

  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-secondary');
  ctx.font = '600 11px Manrope, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  for (let index = 0; index <= steps; index++) {
    const value = roundedMax - (roundedMax / steps) * index;
    const y = top + ((bottom - top) / steps) * index;
    ctx.fillText(formatCashFlowAxisAmount(value), left - 10, y);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function drawCashFlowGrid(ctx, left, right, top, bottom){
  ctx.strokeStyle = 'rgba(244,240,232,.10)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);

  for (let index = 0; index <= 4; index++) {
    const y = top + ((bottom - top) / 4) * index;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
  }

  ctx.setLineDash([]);
}

function showCashFlowTooltip(canvas, event, data, lines, activeIndex, activeX){
  const tooltip = getCashFlowTooltip();
  const activeBucket = data[activeIndex];
  const card = canvas.closest('.dashboard-chart-card') || canvas;
  const cardRect = card.getBoundingClientRect();

  tooltip.innerHTML = `
    <strong>${escapeHtml(formatCashFlowBucket(activeBucket.key, activeBucket.label))}</strong>
    ${lines.map(line => `
      <div class="cash-flow-tooltip-row">
        <span class="cash-flow-tooltip-dot" style="background:${line.color}"></span>
        <span>${escapeHtml(line.label)}</span>
        <b>${money(activeBucket[line.key])}</b>
      </div>
    `).join('')}
  `;
  tooltip.style.opacity = '1';
  tooltip.setAttribute('aria-hidden', 'false');

  const canvasRect = canvas.getBoundingClientRect();
  const padding = 10;
  const tooltipWidth = tooltip.offsetWidth;
  const tooltipHeight = tooltip.offsetHeight;
  const anchorX = canvasRect.left + activeX;
  let left = anchorX + 14;
  let top = event.clientY + 14;

  if (left + tooltipWidth > cardRect.right - padding) left = anchorX - tooltipWidth - 14;
  left = Math.max(cardRect.left + padding, Math.min(left, cardRect.right - tooltipWidth - padding));
  top = Math.max(cardRect.top + padding, Math.min(top, cardRect.bottom - tooltipHeight - padding));

  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
}

function attachCashFlowHover(canvas, ctx, width, height, data, lines, layout, activeIndex){
  canvas.onmousemove = function(event){
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;

    if (x < layout.left || x > layout.right) {
      canvas.style.cursor = 'default';
      hideCashFlowTooltip();
      if (activeIndex !== -1) drawCashFlowChart(ctx, width, height, data, lines, -1);
      return;
    }

    canvas.style.cursor = 'crosshair';
    const ratio = (x - layout.left) / Math.max(1, layout.right - layout.left);
    const nextIndex = Math.max(0, Math.min(data.length - 1, Math.round(ratio * (data.length - 1))));

    if (nextIndex !== activeIndex) drawCashFlowChart(ctx, width, height, data, lines, nextIndex);
    showCashFlowTooltip(canvas, event, data, lines, nextIndex, layout.xPositions[nextIndex]);
  };

  canvas.onmouseleave = function(){
    canvas.style.cursor = 'default';
    hideCashFlowTooltip();
    if (activeIndex !== -1) drawCashFlowChart(ctx, width, height, data, lines, -1);
  };
}

function drawCashFlowChart(ctx, width, height, data, lines, activeIndex = -1){
  const canvas = ctx.canvas;
  const left = 66;
  const right = width - 38;
  const top = 32;
  const bottom = height - 54;
  const max = roundUpTo5k(Math.max(...data.flatMap(d => lines.map(line => d[line.key])), 1));
  const xPositions = data.map((_, index) => left + ((right - left) / Math.max(1, data.length - 1)) * index);
  const series = lines.map(line => ({
    ...line,
    points: data.map((bucket, index) => ({
      x: xPositions[index],
      y: bottom - (bucket[line.key] / max) * (bottom - top)
    }))
  }));

  clearCashFlowCanvas(ctx, width, height);
  drawCashFlowGrid(ctx, left, right, top, bottom);
  drawCashFlowYAxisLabels(ctx, left, top, bottom, max);

  series.forEach(line => {
    const gradient = ctx.createLinearGradient(0, top, 0, bottom);
    gradient.addColorStop(0, colorWithAlpha(line.color, .50));
    gradient.addColorStop(1, colorWithAlpha(line.color, 0));

    traceSmoothLine(ctx, line.points);
    ctx.lineTo(line.points[line.points.length - 1].x, bottom);
    ctx.lineTo(line.points[0].x, bottom);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();

    traceSmoothLine(ctx, line.points);
    ctx.strokeStyle = line.color;
    ctx.lineWidth = 3.5;
    ctx.stroke();

    if (line.points.length === 1) {
      ctx.beginPath();
      ctx.arc(line.points[0].x, line.points[0].y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = line.color;
      ctx.fill();
    }
  });

  if (activeIndex >= 0) {
    const activeX = xPositions[activeIndex];
    ctx.strokeStyle = 'rgba(244,240,232,.38)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(activeX, top);
    ctx.lineTo(activeX, bottom);
    ctx.stroke();
    ctx.setLineDash([]);

    series.forEach(line => {
      const point = line.points[activeIndex];
      ctx.beginPath();
      ctx.arc(point.x, point.y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = line.color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(244,240,232,.86)';
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  }

  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-secondary');
  ctx.font = '600 11px Manrope, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  const maxLabels = Math.max(2, Math.floor((right - left) / 56));
  const labelStep = Math.max(1, Math.ceil((data.length - 1) / Math.max(1, maxLabels - 1)));

  data.forEach((bucket, index) => {
    const isEnd = index === 0 || index === data.length - 1;
    if (!isEnd && index % labelStep !== 0) return;
    ctx.fillText(bucket.label, xPositions[index], bottom + 14);
  });

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  attachCashFlowHover(canvas, ctx, width, height, data, lines, {
    left,
    right,
    xPositions
  }, activeIndex);
}

function drawLineChart(ctx, width, height, data, lines){
  const canvas = ctx.canvas;
  const left = 56;
  const right = width - 22;
  const top = 22;
  const bottom = height - 44;
  const max = roundUpTo5k(Math.max(...data.flatMap(d => lines.map(line => d[line.key])), 1));
  const hoverPoints = [];

  drawChartGrid(ctx, width, height, left, right, top, bottom);
  drawYAxisLabels(ctx, left, top, bottom, max);

  lines.forEach(line => {
    ctx.beginPath();

    data.forEach((d, i) => {
      const x = left + ((right - left) / Math.max(1, data.length - 1)) * i;
      const y = bottom - (d[line.key] / max) * (bottom - top);

      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });

    ctx.strokeStyle = line.color;
    ctx.lineWidth = 3;
    ctx.stroke();

    data.forEach((d, i) => {
      const x = left + ((right - left) / Math.max(1, data.length - 1)) * i;
      const y = bottom - (d[line.key] / max) * (bottom - top);

      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = line.color;
      ctx.fill();

      hoverPoints.push({
        x,
        y,
        w: 18,
        h: 18,
        title: `${line.key === 'income' ? 'Income' : 'Expense'} · ${d.label} · ${money(d[line.key])}`
      });
    });
  });

  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-secondary');
  ctx.font = '12px Manrope, sans-serif';

  data.forEach((d, i) => {
    if (data.length > 12 && i % Math.ceil(data.length / 8) !== 0) return;
    const x = left + ((right - left) / Math.max(1, data.length - 1)) * i;
    ctx.fillText(d.label, x - 18, height - 14);
  });

  attachCanvasHover(canvas, hoverPoints);
}
function drawStackedSpendChart(ctx, width, height, data){
  const canvas = ctx.canvas;
  const left = 56;
  const right = width - 20;
  const top = 22;
  const bottom = height - 44;
  const max = roundUpTo5k(Math.max(...data.map(d => d.expense), 1));
  const barGap = 5;
  const barWidth = Math.max(8, ((right - left) / data.length) - barGap);
  const hoverPoints = [];

  drawChartGrid(ctx, width, height, left, right, top, bottom);
  drawYAxisLabels(ctx, left, top, bottom, max);

  data.forEach((d, i) => {
    const x = left + ((right - left) / data.length) * i;
    let y = bottom;

    Object.entries(d.categories).forEach(([categoryName, amount]) => {
      if (!dashboardEnabledCategories.has(categoryName)) return;

      const cat = categories.find(c => c.name === categoryName) || categories[categories.length - 1];
      const h = (amount / max) * (bottom - top);

      y -= h;

      ctx.fillStyle = cat.color;
      ctx.fillRect(x, y, barWidth, h);

      hoverPoints.push({
        x: x + barWidth / 2,
        y: y + h / 2,
        w: barWidth,
        h: Math.max(h, 10),
        title: `${categoryName} · ${d.label} · ${money(amount)}`
      });
    });
  });

  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-secondary');
  ctx.font = '12px Manrope, sans-serif';

  data.forEach((d, i) => {
    if (data.length > 14 && i % Math.ceil(data.length / 8) !== 0) return;
    const x = left + ((right - left) / data.length) * i;
    ctx.fillText(d.label, x - 10, height - 14);
  });

  attachCanvasHover(canvas, hoverPoints);
}

function drawDonut(ctx, width, height, data, total){
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(width, height) / 3;
  const inner = radius * .58;
  let start = -Math.PI / 2;

  data.forEach(item => {
    const slice = (item.total / total) * Math.PI * 2;

    ctx.beginPath();
    ctx.arc(cx, cy, radius, start, start + slice);
    ctx.arc(cx, cy, inner, start + slice, start, true);
    ctx.closePath();
    ctx.fillStyle = item.cat.color;
    ctx.fill();

    start += slice;
  });

  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-secondary');
  ctx.font = '12px Manrope, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('total spend', cx, cy - 6);
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text');
  ctx.font = '700 14px Manrope, sans-serif';
  ctx.fillText(money(total), cx, cy + 14);
  ctx.textAlign = 'left';
}

function escapeAttr(value){
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
}

function renderCategories(){
  document.getElementById('categoryGrid').innerHTML = categories.map(c => `<div class="category-card">
    <div class="category-icon" style="background:${c.color}">${window.renderWorthItCategoryIcon(c.name)}</div>
    <div><div class="category-name">${c.name}</div><div class="category-sub">${c.subs.join(' · ')}</div></div>
  </div>`).join('');
}

function syncSelectedCategory(){
  updateCategoryPickerButton();
}

let pickerCategory = null;

function categoryValueParts(){
  const [category, subcategory = ''] = recordCategory.value.split('|');
  return { category, subcategory };
}

function updateCategoryPickerButton(){
  const { category, subcategory } = categoryValueParts();
  const cat = categories.find(c => c.name === category) || categories[categories.length - 1];

  categoryPickerIcon.innerHTML = window.renderWorthItCategoryIcon(category);
  categoryPickerIcon.style.background = cat.color;
  categoryPickerText.textContent = subcategory || category;
}

function getCategoryDropdown(){
  const dropdown = document.getElementById('categoryPickerDropdown');
  if (dropdown && dropdown.parentElement !== document.body) document.body.append(dropdown);
  return dropdown;
}

function positionCategoryDropdown(){
  const btn = document.querySelector('.category-picker-btn');
  const dropdown = getCategoryDropdown();
  if (!btn || !dropdown || !dropdown.classList.contains('open')) return;

  const rect = btn.getBoundingClientRect();
  const gap = 8;
  const sidePadding = 16;
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const shellBottom = document.getElementById('worthitShell')?.getBoundingClientRect().bottom || 0;
  const topBoundary = Math.max(shellBottom + sidePadding, sidePadding);
  const bottomBoundary = viewportHeight - sidePadding;
  const availableBelow = bottomBoundary - rect.bottom - gap;
  const availableAbove = rect.top - topBoundary - gap;

  dropdown.style.maxHeight = 'none';
  const preferredHeight = Math.min(dropdown.scrollHeight, 420);
  const openAbove = availableBelow < preferredHeight && availableAbove > availableBelow;
  const availableHeight = Math.max(0, openAbove ? availableAbove : availableBelow);
  const maxHeight = Math.min(420, availableHeight);
  const visibleHeight = Math.min(dropdown.scrollHeight, maxHeight);
  const width = Math.min(rect.width, viewportWidth - sidePadding * 2);
  const left = Math.min(Math.max(sidePadding, rect.left), viewportWidth - sidePadding - width);

  dropdown.style.left = `${left}px`;
  dropdown.style.width = `${width}px`;
  dropdown.style.maxHeight = `${maxHeight}px`;
  dropdown.style.top = openAbove
    ? `${rect.top - gap - visibleHeight}px`
    : `${rect.bottom + gap}px`;
  dropdown.classList.toggle('open-above', openAbove);
}

function openCategoryPicker(){
  const dropdown = getCategoryDropdown();
  if (!dropdown) return;

  const willOpen = !dropdown.classList.contains('open');
  renderCategoryPickerAll();
  dropdown.classList.toggle('open', willOpen);

  if (willOpen) {
    dropdown.scrollTop = 0;
    positionCategoryDropdown();
  }
}

function closeCategoryPicker(){
  document.getElementById('categoryPickerDropdown')?.classList.remove('open', 'open-above');
}

function renderCategoryPickerAll(){
  const dropdown = getCategoryDropdown();
  if (!dropdown) return;

  dropdown.innerHTML = `
    <div class="picker-section-title">All Categories</div>
    ${categories.map(cat => `
      <button class="picker-row" type="button" onclick="renderCategoryPickerSubs('${cat.name}')">
        <span class="picker-circle" style="background:${cat.color}">${window.renderWorthItCategoryIcon(cat.name)}</span>
        <span>${cat.name}</span>
      </button>
    `).join('')}
  `;
}
function renderCategoryPickerSubs(categoryName){
  const cat = categories.find(c => c.name === categoryName);
  if (!cat) return;

  const dropdown = getCategoryDropdown();
  if (!dropdown) return;

  dropdown.innerHTML = `
    <div class="picker-section-title picker-title-row">
      <button class="picker-back-btn" type="button" onclick="renderCategoryPickerAll()" aria-label="Back">${window.WorthItIcons.render("arrow-left")}</button>
      <span>General</span>
    </div>

    <button class="picker-row" type="button" onclick="chooseCategory('${cat.name}', '')">
      <span class="picker-circle" style="background:${cat.color}">${window.renderWorthItCategoryIcon(cat.name)}</span>
      <span>${cat.name}</span>
    </button>

    <div class="picker-section-title">Subcategories</div>
    ${cat.subs.map(sub => `
      <button class="picker-row" type="button" onclick="chooseCategory('${cat.name}', '${sub}')">
        <span class="picker-circle" style="background:${cat.color}">${window.renderWorthItCategoryIcon(cat.name)}</span>
        <span>${sub}</span>
      </button>
    `).join('')}
  `;
  positionCategoryDropdown();
  dropdown.scrollTop = 0;
}

function chooseCategory(category, subcategory = ''){
  recordCategory.value = `${category}|${subcategory}`;
  updateCategoryPickerButton();
  closeCategoryPicker();
}

// Wallet does not load shared.js. Keep event arguments self-contained here.
function spendItHandlerArg(value){
  return escapeHtml(JSON.stringify(String(value)));
}

function safeSpendItAccountColor(value){
  const color = String(value || '').trim();
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color) ? color : '#24e384';
}

function accountColor(account){
  return safeSpendItAccountColor(account?.color);
}

function formatAccountType(type){
  const value = String(type || '');
  return value.trim().toLowerCase() === 'savings account' ? 'Savings' : value;
}

function accountOptionTextColor(color){
  const hex = String(color || '').replace('#', '');

  if (!/^[0-9a-f]{6}$/i.test(hex)) return '#f4f0e8';

  const red = parseInt(hex.slice(0, 2), 16);
  const green = parseInt(hex.slice(2, 4), 16);
  const blue = parseInt(hex.slice(4, 6), 16);
  const brightness = (red * 299 + green * 587 + blue * 114) / 1000;

  return brightness >= 155 ? '#061313' : '#FFFFFF';
}

function closeAccountPickers(exceptId = ''){
  document.querySelectorAll('.account-picker.open').forEach(picker => {
    if (picker.id !== exceptId) picker.classList.remove('open');
  });
}

function renderAccountPicker(pickerId, selectId, options = {}){
  const picker = document.getElementById(pickerId);
  const select = document.getElementById(selectId);

  if (!picker || !select) return;

  const availableAccounts = accounts.filter(account => account.id !== options.excludeAccountId);
  const selected = availableAccounts.find(account => account.id === select.value) || (options.allowEmpty ? null : availableAccounts[0]);

  if (!selected) {
    select.value = '';
  } else {
    select.value = selected.id;
  }

  const selectedColor = selected ? accountColor(selected) : '';
  const selectedTextColor = selected ? accountOptionTextColor(selectedColor) : '';
  const selectedStyle = selected
    ? ` style="background:${selectedColor};color:${selectedTextColor}"`
    : '';
  const selectedMarkup = selected
    ? `
      <span>${escapeHtml(selected.name)} · ${escapeHtml(formatAccountType(selected.type))}</span>`
    : `<span class="account-picker-placeholder">${escapeHtml(options.placeholder || 'Select account')}</span>`;

  picker.innerHTML = `
    <button class="account-picker-trigger${selected ? ' selected' : ''}" type="button" aria-expanded="false"${selectedStyle}${availableAccounts.length ? '' : ' disabled'}>
      ${selectedMarkup}
      <span class="account-picker-chevron" aria-hidden="true">${window.WorthItIcons.render("chevron-down")}</span>
    </button>
    <div class="account-picker-menu" role="listbox" aria-label="Choose account">
      ${availableAccounts.length ? availableAccounts.map(account => {
        const color = accountColor(account);
        const textColor = accountOptionTextColor(color);
        const selectedClass = account.id === selected?.id ? ' selected' : '';

        return `<button class="account-picker-option${selectedClass}" type="button" role="option" aria-selected="${account.id === selected?.id}" data-account-id="${escapeHtml(account.id)}" style="background:${color};color:${textColor}">
          <span>${escapeHtml(account.name)}</span>
          <small>${escapeHtml(formatAccountType(account.type))}</small>
        </button>`;
      }).join('') : `<div class="account-picker-empty">${escapeHtml(options.emptyMessage || 'No accounts available.')}</div>`}
    </div>
  `;

  const trigger = picker.querySelector('.account-picker-trigger');
  trigger?.addEventListener('click', () => {
    const willOpen = !picker.classList.contains('open');
    closeAccountPickers(pickerId);
    picker.classList.toggle('open', willOpen);
    trigger.setAttribute('aria-expanded', String(willOpen));
  });

  picker.querySelectorAll('[data-account-id]').forEach(option => {
    option.addEventListener('click', () => {
      select.value = option.dataset.accountId;
      picker.classList.remove('open');
      if (options.onSelect) {
        options.onSelect(option.dataset.accountId);
      } else {
        renderAccountPicker(pickerId, selectId, options);
      }
    });
  });
}

function renderTransferAccountPickers(){
  const fromSelect = document.getElementById('recordFromAccount');
  const toSelect = document.getElementById('recordToAccount');
  if (!fromSelect || !toSelect) return;

  const fromAccount = accounts.find(account => account.id === fromSelect.value) || accounts[0];
  fromSelect.value = fromAccount?.id || '';

  if (toSelect.value === fromSelect.value) {
    toSelect.value = '';
  }

  renderAccountPicker('recordFromAccountPicker', 'recordFromAccount', {
    onSelect: () => {
      if (toSelect.value === fromSelect.value) {
        toSelect.value = '';
      }
      renderTransferAccountPickers();
    }
  });

  renderAccountPicker('recordToAccountPicker', 'recordToAccount', {
    allowEmpty: true,
    excludeAccountId: fromSelect.value,
    placeholder: 'Select destination account',
    emptyMessage: 'Add another account to transfer money.',
    onSelect: () => renderTransferAccountPickers()
  });
}

function populateAccountSelects(){
  const accountOptions = accounts
    .map(a => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)} · ${escapeHtml(formatAccountType(a.type))}</option>`)
    .join('');

  ['recordAccount','recordFromAccount'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = accountOptions;
  });

  const toSelect = document.getElementById('recordToAccount');
  if (toSelect) {
    toSelect.innerHTML = `<option value="">Select destination account</option>${accountOptions}`;
  }

  if (selectedAccountId && document.getElementById('recordAccount')) {
    document.getElementById('recordAccount').value = selectedAccountId;
  }

  renderAccountPicker('recordAccountPicker', 'recordAccount');
  renderTransferAccountPickers();
}

function findBankPreset(name){
  return BANK_PRESETS.find(preset => preset.name === name) || null;
}

function isBankPresetAccountType(type){
  return BANK_PRESET_ACCOUNT_TYPES.has(String(type || '').toLowerCase());
}

function getAccountPreset(account){
  const preset = findBankPreset(account?.name);

  return preset && isBankPresetAccountType(account.type) &&
    String(account.color || '').toUpperCase() === preset.color
    ? preset
    : null;
}

function setSelectedBankPreset(name){
  const preset = findBankPreset(name);
  selectedBankPresetName = preset?.name || '';

  if (preset) {
    accountName.value = preset.name;
    accountColor.value = preset.color;
  }

  renderAccountPresetPicker();
}

function renderAccountPresetPicker(){
  const field = document.getElementById('accountPresetField');
  const options = document.getElementById('accountPresetOptions');
  const hint = document.getElementById('accountPresetHint');
  const typeSupportsPresets = isBankPresetAccountType(accountType.value);
  const preset = findBankPreset(selectedBankPresetName);

  field.hidden = !typeSupportsPresets;

  if (!typeSupportsPresets) {
    selectedBankPresetName = '';
    accountName.disabled = false;
    accountColor.disabled = false;
    return;
  }

  options.innerHTML = BANK_PRESETS.map(item => `
    <button class="account-preset-option${item.name === selectedBankPresetName ? ' selected' : ''}" type="button" data-preset-name="${item.name}" style="background:${item.color};color:${item.textColor}">
      ${item.name}
    </button>
  `).join('');

  options.querySelectorAll('[data-preset-name]').forEach(button => {
    button.addEventListener('click', () => {
      setSelectedBankPreset(
        button.dataset.presetName === selectedBankPresetName
          ? ''
          : button.dataset.presetName
      );
    });
  });

  accountName.disabled = Boolean(preset);
  accountColor.disabled = Boolean(preset);
  hint.textContent = preset
    ? `${preset.name} uses its fixed preset name and color. Click it again to use custom details.`
    : 'Choose a preset to apply its fixed name and color.';
}

function openAccountModal(){
  editingAccountId = null;
  setAccountDeleteVisibility(false);
  selectedBankPresetName = '';
  document.getElementById('accountForm').reset();
  document.getElementById('accountColor').value = '#24e384';
  renderAccountPresetPicker();
  document.getElementById('accountModalTitle').textContent = 'Create account';
  document.getElementById('accountSubmitBtn').textContent = 'Create Account';
  document.getElementById('accountModalBackdrop').classList.add('open');
  setTimeout(() => document.getElementById('accountName').focus(),0);
}

function closeAccountModal(){
  editingAccountId = null;
  selectedBankPresetName = '';
  setAccountDeleteVisibility(false);
  document.getElementById('accountModalBackdrop').classList.remove('open');
  document.getElementById('accountForm').reset();
  document.getElementById('accountColor').value = '#24e384';
  accountName.disabled = false;
  accountColor.disabled = false;
  renderAccountPresetPicker();
}

function openBalanceChoiceModal(){
  document.getElementById('balanceChoiceModalBackdrop').classList.add('open');
}

function closeBalanceChoiceModal(){
  document.getElementById('balanceChoiceModalBackdrop').classList.remove('open');
}

let balanceAdjustMode = 'record';

function openBalanceAdjustModal(mode = 'record'){
  balanceAdjustMode = mode;

  const selected = accounts.find(a => a.id === selectedAccountId);
  if (!selected) return;

  document.getElementById('adjustBalanceTitle').textContent =
    mode === 'initial' ? 'Change initial balance' : 'Adjust balance';

  document.getElementById('adjustBalanceInput').value =
    mode === 'initial'
      ? Number(selected.initial || 0).toFixed(2)
      : accountBalance(selected.id).toFixed(2);

  document.getElementById('balanceAdjustModalBackdrop').classList.add('open');

  setTimeout(() => {
    adjustBalanceInput.focus();
    adjustBalanceInput.select();
  }, 0);
}

function closeBalanceAdjustModal(){
  document.getElementById('balanceAdjustModalBackdrop').classList.remove('open');
}

function adjustByRecord(){
  openBalanceAdjustModal('record');
}

function changeInitialBalance(){
  openBalanceAdjustModal('initial');
}

function insertAdjustedBalance(){
  const selected = accounts.find(a => a.id === selectedAccountId);
  if (!selected) return;

  const wantedBalance = parseSpendItNumber(adjustBalanceInput.value);
  if (!Number.isFinite(wantedBalance)) {
    return window.WorthItModal.notice('Enter a finite balance.');
  }

  if (balanceAdjustMode === 'initial') {
    selected.initial = wantedBalance;
    saveAccounts();
  } else {
    const currentBalance = accountBalance(selected.id);
    const difference = wantedBalance - currentBalance;
    if (!Number.isFinite(difference)) {
      return window.WorthItModal.notice('Balance adjustment must be a finite amount.');
    }

    if (difference !== 0) {
      records.unshift({
        id: uid('rec'),
        createdAt: Date.now(),
        type: difference > 0 ? 'income' : 'expense',
        amount: Math.abs(difference),
        accountId: selected.id,
        category: 'Others',
        description: 'Balance adjustment',
        date: nowDate(),
        time: nowTime()
      });

      saveRecords();
    }
  }

  closeBalanceAdjustModal();
  render();
}

function editAccount(id){
  const account = accounts.find(a => a.id === id);
  if (!account) return;

  editingAccountId = id;
  accountName.value = account.name;
  accountType.value = account.type;
  accountInitial.value = account.initial;
  accountColor.value = account.color;
  selectedBankPresetName = getAccountPreset(account)?.name || '';
  renderAccountPresetPicker();

  document.getElementById('accountModalTitle').textContent = 'Edit account';
  document.getElementById('accountSubmitBtn').textContent = 'Update Account';
  setAccountDeleteVisibility(true);
  document.getElementById('accountModalBackdrop').classList.add('open');
}
document.getElementById('accountForm').addEventListener('submit', e => {
  e.preventDefault();
const accountData = {
  name: accountName.value.trim(),
  type: accountType.value,
  initial: parseSpendItNumber(accountInitial.value),
  color: accountColor.value
};

if (!Number.isFinite(accountData.initial)) {
  return window.WorthItModal.notice('Enter a finite initial balance.');
}

const selectedPreset = findBankPreset(selectedBankPresetName);

if (selectedPreset) {
  accountData.name = selectedPreset.name;
  accountData.color = selectedPreset.color;
}

if (!accountData.name) return;

if (editingAccountId) {
  accounts = accounts.map(a => a.id === editingAccountId ? { ...a, ...accountData } : a);
} else {
  const account = { id: uid('acct'), ...accountData };
  accounts.push(account);
  selectedAccountId = account.id;
}

saveAccounts();
closeAccountModal();
render();
});

accountType.addEventListener('change', () => {
  renderAccountPresetPicker();
});

document.addEventListener('click', event => {
  if (!event.target.closest('.account-picker')) {
    closeAccountPickers();
  }
});

function toggleQuick(force){
  if (!accounts.length) { openAccountModal(); return; }
  const open = typeof force === 'boolean' ? force : !document.getElementById('quickMenu').classList.contains('open');
  document.getElementById('quickMenu').classList.toggle('open', open);
  document.getElementById('quickOverlay').classList.toggle('open', open);
  document.getElementById('quickAddBtn').classList.toggle('open', open);
}
function openRecordModal(){
  editingRecordId = null;
  toggleQuick(false);
  resetAmountCalculator();
  setRecordType('expense');
  updateAmountPreview();
  recordDate.value = nowDate();
  recordTime.value = nowTime();
  recordDescription.value = '';
  if (document.getElementById('recordNotes')) recordNotes.value = '';
  if (document.getElementById('recordTransferFee')) recordTransferFee.value = '';
  updateRecordModalViewport();
  updateRecordModalPresentation();
  document.getElementById('recordModalBackdrop').classList.add('open');
}

function closeRecordModal(){
  editingRecordId = null;
  closeCategoryPicker();
  document.getElementById('recordModalBackdrop').classList.remove('open');
}

function updateRecordModalPresentation(){
  const isEditing = Boolean(editingRecordId);
  document.getElementById('recordModalTitle').textContent = isEditing ? 'EDIT ENTRY' : 'ADD ENTRY';
  document.getElementById('recordSubmitButton').textContent = isEditing
    ? 'Save Changes'
    : recordType === 'transfer'
      ? 'Save Transfer'
      : 'Save Entry';
  document.getElementById('recordModalDeleteButton').hidden = !isEditing;
}

function updateRecordModalViewport(){
  // A full-height sidebar does not reserve space above the entry modal.
  const shellHeight = document.body.classList.contains('worthit-has-sidebar')
    ? 0
    : document.getElementById('worthitShell')?.getBoundingClientRect().height || 0;
  document.getElementById('recordModalBackdrop')
    ?.style.setProperty('--record-modal-shell-height', `${Math.ceil(shellHeight)}px`);
}

window.addEventListener('resize', () => {
  if (document.getElementById('recordModalBackdrop')?.classList.contains('open')) {
    updateRecordModalViewport();
  }

  positionCategoryDropdown();
});

document.querySelector('.record-modal-body')?.addEventListener('scroll', positionCategoryDropdown);

function setRecordType(type){
  recordType = type;

  document.getElementById('incomeTypeBtn').classList.toggle('active', type === 'income');
  document.getElementById('expenseTypeBtn').classList.toggle('active', type === 'expense');
  document.getElementById('transferTypeBtn').classList.toggle('active', type === 'transfer');

  document.getElementById('recordForm').classList.toggle('transfer-mode', type === 'transfer');
  if (type === 'transfer') closeCategoryPicker();
if (type === 'income') {
  recordCategory.value = 'Income|';
updateCategoryPickerButton();
}

  if (type === 'transfer') {
    if (!editingRecordId) {
      recordFromAccount.value = recordAccount.value || selectedAccountId || accounts[0]?.id || '';
      recordToAccount.value = '';
      if (document.getElementById('recordTransferFee')) recordTransferFee.value = '';
    }
    renderTransferAccountPickers();
  }

  updateRecordModalPresentation();
  updateAmountPreview();
}

function parseSpendItNumber(value){
  const text = String(value ?? '').trim();
  if (!text) return 0;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return NaN;
  return Number(text);
}

function resetAmountCalculator(){
  calculatorAccumulator = null;
  calculatorCurrentInput = '';
  calculatorPendingOperator = '';
  calculatorWaitingForOperand = false;
  calculatorJustCalculated = false;
  calculatorError = '';
}

function setAmountCalculatorValue(value){
  resetAmountCalculator();
  calculatorCurrentInput = String(parseSpendItNumber(value));
}

function formatCalculatorValue(value){
  if (!Number.isFinite(value)) return '';
  return String(Number(value.toFixed(2)));
}

function setCalculatorError(message){
  calculatorError = `${message} Press AC to clear and try again.`;
  updateAmountPreview();
  return NaN;
}

function calculatePendingOperation(left, operator, right){
  if (!Number.isFinite(left) || !Number.isFinite(right)) {
    return setCalculatorError('Enter a finite amount.');
  }
  if (operator === '/' && right === 0) {
    return setCalculatorError('Cannot divide by zero.');
  }
  let result = right;
  if (operator === '+') result = left + right;
  if (operator === '-') result = left - right;
  if (operator === '*') result = left * right;
  if (operator === '/') result = left / right;
  if (!Number.isFinite(result)) {
    return setCalculatorError('Calculation result is too large or invalid.');
  }
  return result;
}

function calculatorOperatorSymbol(operator){
  if (operator === '*') return 'x';
  if (operator === '/') return '/';
  return operator;
}

function currentCalculatorValue(){
  if (calculatorCurrentInput) {
    return parseSpendItNumber(calculatorCurrentInput);
  }

  return calculatorAccumulator ?? 0;
}

function updateAmountPreview(){
  if (!calculatorError && !Number.isFinite(currentCalculatorValue())) {
    calculatorError = 'Enter a finite amount. Press AC to clear and try again.';
  }
  if (calculatorError) {
    recordAmount.value = '';
    amountPreview.textContent = 'Error';
    calculatorStatus.textContent = calculatorError;
    return;
  }
  let prefix = '+';

  if (recordType === 'expense') prefix = '-';
  if (recordType === 'transfer') prefix = window.WorthItIcons.render('arrows-left-right');

  const currentValue = calculatorCurrentInput || (calculatorWaitingForOperand ? '' : formatCalculatorValue(currentCalculatorValue()));
  const amountValue = currentValue || formatCalculatorValue(currentCalculatorValue());
  const status = calculatorPendingOperator && calculatorAccumulator !== null
    ? `${formatCalculatorValue(calculatorAccumulator)} ${calculatorOperatorSymbol(calculatorPendingOperator)}`
    : '';

  recordAmount.value = amountValue;
  amountPreview.innerHTML = `<span class="amount-prefix">${prefix}</span>${currentValue || '0'}`;
  calculatorStatus.textContent = status;
}

function calculateAmount(){
  updateAmountPreview();
  if (calculatorError) return false;
  if (calculatorPendingOperator && calculatorAccumulator !== null) {
    if (!calculatorWaitingForOperand && calculatorCurrentInput !== '') {
      const result = calculatePendingOperation(
        calculatorAccumulator,
        calculatorPendingOperator,
        currentCalculatorValue()
      );
      if (calculatorError) return false;
      calculatorCurrentInput = formatCalculatorValue(result);
    } else {
      calculatorCurrentInput = formatCalculatorValue(calculatorAccumulator);
    }

    calculatorAccumulator = null;
    calculatorPendingOperator = '';
    calculatorWaitingForOperand = false;
  }

  calculatorJustCalculated = true;
  updateAmountPreview();
  return !calculatorError;
}

function buildNumpad(){
  const keys = ['7','8','9','4','5','6','1','2','3','.','0','⌫'];
  document.getElementById('numpad').innerHTML = keys
    .map(k => `<button type="button" onclick="pressNum('${k}')" aria-label="${k === '\u232b' ? 'Backspace' : k}">${k === "\u232b" ? window.WorthItIcons.render("delete") : k}</button>`)
    .join('');
}

function pressNum(key){
  if (calculatorError) return;
  if (key === '⌫') {
    if (!calculatorWaitingForOperand) {
      calculatorCurrentInput = calculatorCurrentInput.slice(0, -1);
    }
    calculatorJustCalculated = false;
    updateAmountPreview();
    return;
  }

  if (['+', '-', '*', '/'].includes(key)) {
    if (calculatorWaitingForOperand && calculatorAccumulator !== null) {
      calculatorPendingOperator = key;
      updateAmountPreview();
      return;
    }

    if (calculatorCurrentInput === '' && calculatorAccumulator === null) {
      return;
    }

    const currentValue = currentCalculatorValue();

    if (calculatorPendingOperator && calculatorAccumulator !== null) {
      calculatorAccumulator = calculatePendingOperation(
        calculatorAccumulator,
        calculatorPendingOperator,
        currentValue
      );
      if (calculatorError) return;
    } else {
      calculatorAccumulator = currentValue;
    }

    calculatorPendingOperator = key;
    calculatorCurrentInput = '';
    calculatorWaitingForOperand = true;
    calculatorJustCalculated = false;
    updateAmountPreview();
    return;
  }

  if (calculatorWaitingForOperand || calculatorJustCalculated) {
    calculatorCurrentInput = '';
    calculatorWaitingForOperand = false;
    calculatorJustCalculated = false;
  }

  if (key === '.') {
    if (calculatorCurrentInput.includes('.')) return;
    calculatorCurrentInput += calculatorCurrentInput ? '.' : '0.';
  } else if (calculatorCurrentInput === '0') {
    calculatorCurrentInput = key;
  } else {
    calculatorCurrentInput += key;
  }

  updateAmountPreview();
}

function clearNum(){
  resetAmountCalculator();
  updateAmountPreview();
}

document.getElementById('recordForm').addEventListener('submit', e => {
  e.preventDefault();

  if (!calculateAmount()) {
    return window.WorthItModal.notice(calculatorError);
  }

  const amount = parseSpendItNumber(recordAmount.value);

  if (!Number.isFinite(amount)) {
    return window.WorthItModal.notice('Enter a finite amount greater than 0.');
  }

  if (amount <= 0) {
    return window.WorthItModal.notice(
      'Amount must be greater than 0.'
    );
  }

  if (!amount) {
    return window.WorthItModal.notice('Enter an amount first.');
  }

  if (recordType === 'transfer') {
    const fromId = recordFromAccount.value;
    const toId = recordToAccount.value;

    if (!fromId) {
      return window.WorthItModal.notice('Select a source account.');
    }

    if (!toId) {
      return window.WorthItModal.notice('Select destination account.');
    }

    if (fromId === toId) {
      return window.WorthItModal.notice('Choose two different accounts.');
    }

    const fee = readTransferFee();
    if (fee === null) return;

    const existingRecord = editingRecordId
      ? records.find(record => record.id === editingRecordId)
      : null;
    const existingTransfer = existingRecord?.type === 'transfer' ? existingRecord : null;
    const transferId = existingRecord?.id || uid('rec');
    const existingFee = existingTransfer ? getLinkedTransferFee(existingTransfer) : null;
    const transferData = {
      type: 'transfer',
      amount,
      fromId,
      toId,
      category: 'Transfer',
      description: recordDescription.value.trim() || recordNotes.value.trim(),
      date: recordDate.value,
      time: recordTime.value
    };
    const transfer = existingRecord
      ? { ...existingRecord, ...transferData, updatedAt: Date.now() }
      : { id: transferId, createdAt: Date.now(), ...transferData };

    if (fee > 0) {
      const feeId = existingFee?.id || uid('rec');
      transfer.transferFeeRecordId = feeId;

      const feeData = {
        type: 'expense',
        amount: fee,
        accountId: fromId,
        category: 'Financial expenses',
        subcategory: 'Charges, Fees',
        description: transferFeeDescription(fromId, toId),
        date: recordDate.value,
        time: recordTime.value,
        source: 'transfer-fee',
        transferRecordId: transferId
      };

      if (existingFee) {
        records = records.map(record => {
          if (record.id === existingTransfer.id) return transfer;
          if (record.id === existingFee.id) return { ...record, ...feeData, updatedAt: Date.now() };
          return record;
        });
      } else {
        records = records.filter(record => record.id !== transferId);
        records.unshift({ id: feeId, createdAt: Date.now(), ...feeData });
        records.unshift(transfer);
      }
    } else {
      delete transfer.transferFeeRecordId;
      records = records.filter(record => record.id !== existingFee?.id && record.id !== transferId);
      records.unshift(transfer);
    }
  } else {
    const recordData = {
      type: recordType,
      amount,
      accountId: recordAccount.value,
      category: recordCategory.value.split('|')[0],
      subcategory: recordCategory.value.split('|')[1] || '',
      description: recordDescription.value.trim() || recordNotes.value.trim(),
      date: recordDate.value,
      time: recordTime.value
    };

    if (editingRecordId) {
      const existingRecord = records.find(record => record.id === editingRecordId);
      const linkedFee = existingRecord?.type === 'transfer' ? getLinkedTransferFee(existingRecord) : null;

      records = records.filter(record => record.id !== linkedFee?.id).map(record => {
        if (record.id !== editingRecordId) return record;
        const { fromId, toId, transferFeeRecordId, ...normalRecord } = record;
        return { ...normalRecord, ...recordData, updatedAt: Date.now() };
      });
    } else {
      records.unshift({
        id: uid('rec'),
        createdAt: Date.now(),
        ...recordData
      });
    }
  }

  saveRecords();
  closeRecordModal();
  render();
});
function editRecord(id){
  const record = records.find(r => r.id === id);
  if (!record || record.type === 'transfer') return;

  if (record.source === 'transfer-fee') {
    return window.WorthItModal.notice(
      'This transfer fee is managed by its transfer. Edit the transfer instead.'
    );
  }

  if (record.source === 'earnit') {
    return window.WorthItModal.notice(
      'This income record is linked to Income. Edit it from Income instead.'
    );
  }

  editingRecordId = id;
  setAmountCalculatorValue(record.amount);

  setRecordType(record.type);
  updateAmountPreview();

  document.getElementById('recordAccount').value = record.accountId;
  renderAccountPicker('recordAccountPicker', 'recordAccount');
  document.getElementById('recordCategory').value = `${record.category}|${record.subcategory || ''}`;
  updateCategoryPickerButton();
  document.getElementById('recordDescription').value = record.description || '';
  document.getElementById('recordNotes').value = record.notes || '';
  document.getElementById('recordDate').value = record.date || nowDate();
  document.getElementById('recordTime').value = record.time || nowTime();

  syncSelectedCategory();

  updateRecordModalViewport();
  updateRecordModalPresentation();
  document.getElementById('recordModalBackdrop').classList.add('open');
}

function deleteRecord(id, afterDelete){
  const record = records.find(r => r.id === id);
  if (!record) return;

  if (record.source === 'transfer-fee') {
    return window.WorthItModal.notice(
      'This transfer fee is managed by its transfer. Delete the transfer instead.'
    );
  }

  if (record.source === 'earnit') {
    return window.WorthItModal.notice(
      'This income record is linked to Income. Delete it from Income instead.'
    );
  }

  openDeleteModal(
    'Delete this record?',
    'This record will be permanently removed.',
    () => {
      const linkedFee = record.type === 'transfer' ? getLinkedTransferFee(record) : null;
      records = records.filter(r => r.id !== id && r.id !== linkedFee?.id);
      saveRecords();
      render();
      afterDelete?.();
    }
  );
}

function deleteEditingRecord(){
  if (!editingRecordId) return;
  deleteRecord(editingRecordId, closeRecordModal);
}

function editTransfer(id){
  const transfer = records.find(r => r.id === id && r.type === 'transfer');
  if (!transfer) return;
  const fee = getLinkedTransferFee(transfer);

  editingRecordId = id;
  setAmountCalculatorValue(transfer.amount);

  setRecordType('transfer');
  updateAmountPreview();

  document.getElementById('recordFromAccount').value = transfer.fromId;
  document.getElementById('recordToAccount').value = transfer.toId;
  renderTransferAccountPickers();
  document.getElementById('recordTransferFee').value = fee ? String(fee.amount) : '';
  document.getElementById('recordDescription').value = transfer.description || '';
  document.getElementById('recordNotes').value = transfer.notes || '';
  document.getElementById('recordDate').value = transfer.date || nowDate();
  document.getElementById('recordTime').value = transfer.time || nowTime();

  updateRecordModalViewport();
  updateRecordModalPresentation();
  document.getElementById('recordModalBackdrop').classList.add('open');
}

function escapeHtml(value){ return String(value || '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

if (!accounts.length) {
  accounts = [
    { id: uid('acct'), name:'Cash Wallet', type:'cash', initial:0, color:'#24e384' },
    { id: uid('acct'), name:'Savings', type:'savings account', initial:0, color:'#12c2a3' }
  ];
  selectedAccountId = accounts[0].id;
  saveAccounts();
}
buildNumpad();
setPage(currentPageId);
render();
