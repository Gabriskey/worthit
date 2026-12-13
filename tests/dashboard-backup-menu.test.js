const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')

// Run the real modal wiring with synthetic DOM/auth only; cloud access is forbidden.
function fixture({ signedIn = false } = {}) {
  const nodes = new Map(), listeners = new Map(), windowListeners = new Map()
  let auth, focused
  const node = () => ({
    hidden: true, value: '', textContent: '', checked: false, dataset: {},
    classList: { toggle() {} },
    addEventListener(event, fn) { this[event] = fn },
    setAttribute() {}, replaceChildren() { this.textContent = '' },
    getClientRects() { return [1] }, closest() { return null },
    focus() { focused = this }
  })
  const html = fs.readFileSync('public/index.html', 'utf8')
  for (const [, id] of html.matchAll(/id="([^"]+)"/g)) nodes.set(id, node())
  const accountButton = node(), toggle = node(), choice = node(), mode = node()
  mode.value = 'add'
  const modal = nodes.get('worthitBackupModal')
  modal.querySelectorAll = selector => selector.includes('backup-area') ? [choice] : [mode]
  const document = {
    readyState: 'loading', body: {}, activeElement: null,
    getElementById: id => nodes.get(id),
    querySelector: selector => selector.includes('account-button') ? accountButton : toggle,
    addEventListener: (event, fn) => listeners.set(event, fn)
  }
  document.activeElement = document.body
  const window = {
    location: { hash: '#backup-restore', pathname: '/', search: '' },
    history: { replaceState() { window.location.hash = '' } },
    addEventListener(event, fn) {
      if (!windowListeners.has(event)) windowListeners.set(event, [])
      windowListeners.get(event).push(fn)
    }
  }
  const forbidden = () => assert.fail('Opening/closing the modal must not access financial data')
  const context = vm.createContext({
    document, window, console,
    localStorage: { getItem: forbidden, setItem: forbidden, removeItem: forbidden },
    loadUserAppState: forbidden, runUserStorageRestoreTransaction: forbidden,
    watchAuthState(callback) { auth = callback; if (signedIn) callback({ uid: 'A' }) }
  })
  const source = fs.readFileSync('public/js/worthit-backup.js', 'utf8')
    .replace(/^import[\s\S]*?from "[^\"]+"\r?\n/gm, '')
  vm.runInContext(source, context)
  listeners.get('DOMContentLoaded')()
  return { nodes, modal, window, windowListeners, context, auth: user => auth(user),
    focused: () => focused, choice, accountButton, toggle, document }
}

test('Backup navigation waits for auth, opens once, consumes the URL flag and restores focus', () => {
  const f = fixture()
  assert.equal(f.modal.hidden, true)
  f.auth({ uid: 'A' })
  assert.equal(f.modal.hidden, false)
  assert.equal(f.window.location.hash, '')
  assert.equal(f.focused(), f.choice)
  f.nodes.get('closeWorthItBackupModal').click()
  assert.equal(f.modal.hidden, true)
  assert.equal(f.focused(), f.accountButton)
  vm.runInContext('initializeWorthItBackup()', f.context)
  assert.equal(f.windowListeners.get('hashchange').length, 1)
  f.window.location.hash = '#backup-restore'
  f.windowListeners.get('hashchange')[0]()
  assert.equal(f.modal.hidden, false)
})

test('Backup navigation works when auth resolves before initialization and clears previews on sign-out', () => {
  const f = fixture({ signedIn: true })
  assert.equal(f.modal.hidden, false)
  for (const id of ['worthitRestoreChoices', 'worthitRestorePreviewResults', 'worthitRestoreInfo'])
    f.nodes.get(id).textContent = 'Private synthetic preview'
  f.nodes.get('worthitRestoreFile').value = 'synthetic-backup.json'
  f.auth(null)
  assert.equal(f.modal.hidden, true)
  assert.equal(f.nodes.get('worthitRestoreFile').value, '')
  for (const id of ['worthitRestoreChoices', 'worthitRestorePreviewResults', 'worthitRestoreInfo'])
    assert.equal(f.nodes.get(id).textContent, '')
  f.window.location.hash = '#backup-restore'
  f.windowListeners.get('hashchange')[0]()
  assert.equal(f.modal.hidden, true)
})

test('Changing users closes the old preview and mobile focus returns outside the inert sidebar', () => {
  const f = fixture({ signedIn: true })
  f.accountButton.closest = () => ({ inert: true })
  f.auth({ uid: 'B' })
  assert.equal(f.modal.hidden, true)
  assert.equal(f.focused(), f.toggle)
  assert.equal(f.nodes.get('confirmWorthItReplaceRestore').disabled, true)
})
