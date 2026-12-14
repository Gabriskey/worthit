/* Account classifications only: no financial behavior or persistence. */
;(function (root) {
  const options = Object.freeze([
    { value: 'general', label: 'General', icon: 'wallet' },
    { value: 'cash', label: 'Cash', icon: 'banknote' },
    { value: 'bank account', label: 'Bank Account', icon: 'landmark' },
    { value: 'digital bank', label: 'Digital Bank', icon: 'building-2' },
    { value: 'e-wallet', label: 'E-Wallet', icon: 'smartphone' },
    { value: 'multi-currency', label: 'Multi-Currency', icon: 'globe' },
    { value: 'credit card', label: 'Credit Card', icon: 'credit-card' },
    { value: 'savings account', label: 'Savings', icon: 'piggy-bank' },
    { value: 'investment', label: 'Investment', icon: 'trending-up' }
  ].map(Object.freeze))
  const key = value => String(value || '').trim().toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ')
  function find(value) {
    const normalized = key(value)
    return options.find(option => key(option.value) === normalized || key(option.label) === normalized)
  }
  function label(value) {
    return find(value)?.label || String(value || '').trim() || 'Account'
  }

  function populate(select) {
    const current = select.value
    select.replaceChildren(...options.map(item => {
      const option = select.ownerDocument.createElement('option')
      option.value = item.value
      option.textContent = item.label
      return option
    }))
    if (options.some(option => option.value === current)) select.value = current
  }

  function attach(select) {
    if (select.worthitAccountType) return select.worthitAccountType
    const doc = select.ownerDocument
    const trigger = doc.createElement('button')
    trigger.id = select.id + 'Trigger'
    trigger.type = 'button'
    trigger.className = 'account-type-trigger'
    trigger.setAttribute('role', 'combobox')
    trigger.setAttribute('aria-haspopup', 'listbox')
    trigger.setAttribute('aria-expanded', 'false')
    const fieldLabel = select.labels?.[0] || doc.getElementById?.(select.getAttribute?.('aria-labelledby'))
    if (fieldLabel) {
      fieldLabel.id ||= select.id + 'Label'
      fieldLabel.htmlFor = trigger.id
    }
    const labelId = fieldLabel?.id || 'accountTypeLabel'
    trigger.setAttribute('aria-labelledby', labelId)
    const text = doc.createElement('span'), chevron = doc.createElement('span')
    chevron.innerHTML = root.WorthItIcons.render('chevron-down', 16)
    trigger.append(text, chevron)
    const panel = doc.createElement('div')
    panel.id = select.id + 'Options'
    panel.className = 'account-type-options'
    panel.setAttribute('role', 'listbox')
    panel.setAttribute('aria-labelledby', labelId)
    panel.hidden = true
    trigger.setAttribute('aria-controls', panel.id)
    let active = 0
    const buttons = options.map((option, index) => {
      const button = doc.createElement('button')
      button.type = 'button'
      button.tabIndex = -1
      button.id = panel.id + index
      button.className = 'account-type-option'
      button.setAttribute('role', 'option')
      button.innerHTML = root.WorthItIcons.render(option.icon, 16)
      const caption = doc.createElement('span')
      caption.textContent = option.label
      button.append(caption)
      button.addEventListener('pointerdown', event => event.preventDefault())
      button.addEventListener('click', () => choose(index))
      panel.append(button)
      return button
    })
    select.after(trigger)
    doc.body.append(panel)
    select.hidden = true

    function highlight() {
      buttons.forEach((button, index) => button.classList.toggle('is-active', index === active))
      trigger.setAttribute('aria-activedescendant', buttons[active].id)
      buttons[active].scrollIntoView({ block: 'nearest' })
    }
    function sync() {
      text.textContent = label(select.value)
      const selected = find(select.value)
      buttons.forEach((button, index) => {
        const matches = options[index] === selected
        button.setAttribute('aria-selected', String(matches))
      })
      active = Math.max(0, options.indexOf(selected))
    }
    function close() {
      panel.hidden = true
      trigger.setAttribute('aria-expanded', 'false')
      trigger.removeAttribute('aria-activedescendant')
    }
    function position() {
      if (panel.hidden) return
      const rect = trigger.getBoundingClientRect(), gap = 6, edge = 8
      const width = Math.min(rect.width, root.innerWidth - edge * 2)
      panel.style.width = width + 'px'
      const below = root.innerHeight - rect.bottom - gap - edge
      const above = rect.top - gap - edge
      const desired = panel.scrollHeight
      const upward = below < desired && above > below
      const available = Math.max(40, upward ? above : below)
      panel.style.maxHeight = Math.min(available, root.innerHeight - edge * 2) + 'px'
      panel.style.left = Math.max(edge, Math.min(rect.left, root.innerWidth - width - edge)) + 'px'
      const height = panel.getBoundingClientRect().height
      panel.style.top = Math.max(edge, Math.min(upward ? rect.top - gap - height : rect.bottom + gap, root.innerHeight - height - edge)) + 'px'
    }
    function open() {
      sync()
      panel.hidden = false
      trigger.setAttribute('aria-expanded', 'true')
      position()
      highlight()
    }
    function choose(index) {
      select.value = options[index].value
      sync()
      close()
      select.dispatchEvent(new Event('change', { bubbles: true }))
      trigger.focus({ preventScroll: true })
    }
    trigger.addEventListener('click', () => panel.hidden ? open() : close())
    trigger.addEventListener('keydown', event => {
      if (event.key === 'Tab') { close(); return }
      if (event.key === 'Escape') { close(); event.stopPropagation(); return }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' '].includes(event.key)) return
      event.preventDefault()
      if (panel.hidden) { open(); return }
      if (event.key === 'Enter' || event.key === ' ') { choose(active); return }
      active = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
        : (active + (event.key === 'ArrowUp' ? -1 : 1) + options.length) % options.length
      highlight()
    })
    doc.addEventListener('pointerdown', event => {
      if (!trigger.contains(event.target) && !panel.contains(event.target)) close()
    })
    root.addEventListener('resize', position)
    root.addEventListener('scroll', position, true)
    select.addEventListener('change', sync)
    const api = {
      sync, close,
      setValue(value) {
        const raw = String(value ?? '')
        // Keep unknown/case-variant legacy values intact until explicitly reclassified.
        if (![...select.options].some(option => option.value === raw)) {
          const option = doc.createElement('option')
          option.value = raw
          option.textContent = label(raw)
          select.append(option)
        }
        select.value = raw
        sync()
      }
    }
    select.worthitAccountType = api
    select.form?.addEventListener('reset', () => {
      close()
      root.queueMicrotask(sync)
    })
    sync()
    return api
  }
  const api = Object.freeze({ options, find, label, populate, attach })
  root.WorthItAccountTypes = api
  root.document?.querySelectorAll('[data-worthit-account-types]').forEach(populate)
  root.document?.querySelectorAll('[data-worthit-account-type-dropdown]').forEach(attach)
  if (typeof module === 'object' && module.exports) module.exports = api
})(typeof window !== 'undefined' ? window : globalThis)
