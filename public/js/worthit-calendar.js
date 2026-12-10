/* Shared WorthIt calendar. Dates stay local YYYY-MM-DD strings; no storage writes. */
(() => {
  function key(date) {
    return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  }
  function parse(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null
    const [y, m, d] = value.split('-').map(Number)
    const date = new Date(0)
    date.setFullYear(y, m - 1, d)
    date.setHours(0, 0, 0, 0)
    return key(date) === value ? date : null
  }
  function dateAt(year, month, day) {
    const date = new Date(0)
    date.setFullYear(year, month, day)
    date.setHours(0, 0, 0, 0)
    return date
  }
  const today = () => key(new Date())
  function render(container, options = {}) {
    const month = options.month || parse(options.selected) || new Date()
    const y = month.getFullYear(), m = month.getMonth()
    container.classList.add('worthit-calendar')
    container.replaceChildren()
    function button(text, label, action) {
      const el = document.createElement('button')
      el.type = 'button'
      if (label === 'Previous month' || label === 'Next month') el.innerHTML = window.WorthItIcons.render(label === 'Previous month' ? 'chevron-left' : 'chevron-right')
      else el.textContent = text
      el.setAttribute('aria-label', label)
      el.addEventListener('click', action)
      return el
    }
    const header = document.createElement('div')
    header.className = 'worthit-calendar__header'
    const heading = document.createElement('strong')
    heading.textContent = month.toLocaleDateString('en-PH', {month: 'long', year: 'numeric'})
    heading.setAttribute('aria-live', 'polite')
    const navigate = direction => {
      const next = dateAt(y, m + direction, 1)
      if (options.onMonthChange) options.onMonthChange(next)
      else render(container, {...options, month: next})
    }
    const jump = document.createElement('div')
    jump.className = 'worthit-calendar__jump'
    const monthSelect = document.createElement('select')
    monthSelect.setAttribute('aria-label', 'Calendar month')
    for (let index = 0; index < 12; index++) {
      const option = document.createElement('option')
      option.value = String(index)
      option.textContent = new Date(2024, index, 1).toLocaleDateString('en-PH', {month:'long'})
      monthSelect.append(option)
    }
    monthSelect.value = String(m)
    const yearInput = document.createElement('input')
    yearInput.type = 'number'
    yearInput.min = '1'
    yearInput.max = '9999'
    yearInput.value = String(y)
    yearInput.setAttribute('aria-label', 'Calendar year')
    function jumpToMonth() {
      const year = Number(yearInput.value)
      if (!Number.isInteger(year) || year < 1 || year > 9999) { yearInput.value = String(y); return }
      const target = new Date(0)
      target.setFullYear(year, Number(monthSelect.value), 1)
      target.setHours(0, 0, 0, 0)
      if (options.onMonthChange) options.onMonthChange(target)
      else render(container, {...options, month:target})
    }
    monthSelect.addEventListener('change', jumpToMonth)
    yearInput.addEventListener('change', jumpToMonth)
    jump.append(monthSelect, yearInput)
    const prev = button('\u2039', 'Previous month', () => navigate(-1))
    const next = button('\u203a', 'Next month', () => navigate(1))
    const min = parse(options.min), max = parse(options.max)
    prev.disabled = !!min && dateAt(y, m, 0) < min
    next.disabled = !!max && dateAt(y, m + 1, 1) > max
    header.append(prev, jump, next)
    header.setAttribute('aria-label', heading.textContent)
    const weekdays = document.createElement('div')
    weekdays.className = 'worthit-calendar__weekdays'
    for (const name of ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']) {
      const day = document.createElement('span'); day.textContent = name; weekdays.append(day)
    }
    const grid = document.createElement('div')
    grid.className = 'worthit-calendar__days'
    grid.setAttribute('aria-label', heading.textContent)
    for (let i = 0; i < dateAt(y, m, 1).getDay(); i++) grid.append(document.createElement('span'))
    for (let d = 1; d <= dateAt(y, m + 1, 0).getDate(); d++) {
      const date = dateAt(y, m, d), value = key(date)
      const day = button(String(d), date.toLocaleDateString('en-PH', {weekday:'long', day:'numeric', month:'long', year:'numeric'}), () => options.onSelect?.(value))
      day.className = 'worthit-calendar__day'
      day.dataset.date = value
      day.disabled = !!((options.min && value < options.min) || (options.max && value > options.max))
      day.setAttribute('aria-pressed', String(value === options.selected))
      if (value === today()) day.setAttribute('aria-current', 'date')
      grid.append(day)
    }
    container.append(header, weekdays, grid)
    grid.addEventListener('keydown', event => {
      const offsets = {ArrowLeft:-1, ArrowRight:1, ArrowUp:-7, ArrowDown:7}
      if (!(event.key in offsets) || !event.target.dataset.date) return
      event.preventDefault()
      const target = parse(event.target.dataset.date)
      target.setDate(target.getDate() + offsets[event.key])
      const value = key(target)
      if ((options.min && value < options.min) || (options.max && value > options.max)) return
      if (target.getMonth() !== m) {
        render(container, {...options, month: new Date(target.getFullYear(), target.getMonth(), 1)})
      }
      container.querySelector(`[data-date="${value}"]`)?.focus()
    })
  }
  let active = null
  function open(input, trigger) {
    active?.()
    const overlay = document.createElement('div')
    overlay.className = 'worthit-calendar-overlay'
    const panel = document.createElement('div')
    panel.className = 'worthit-calendar-panel'
    panel.setAttribute('role', 'dialog')
    panel.setAttribute('aria-modal', 'true')
    panel.setAttribute('aria-label', 'Choose date')
    const title = document.createElement('h2')
    title.textContent = input.labels?.[0]?.textContent.trim() || input.getAttribute('aria-label') || 'Choose date'
    const calendar = document.createElement('div')
    const actions = document.createElement('div')
    actions.className = 'worthit-calendar__actions'
    const oldOverflow = document.body.style.overflow
    const background = [...document.body.children].map(el => [el, el.inert])
    function close() {
      overlay.remove()
      background.forEach(([el, inert]) => { el.inert = inert })
      document.body.style.overflow = oldOverflow
      document.removeEventListener('keydown', onKey, true)
      active = null
      if (trigger.isConnected) trigger.focus({preventScroll:true})
    }
    function commit(value) {
      input.value = value
      close()
      input.dispatchEvent(new Event('input', {bubbles:true}))
      input.dispatchEvent(new Event('change', {bubbles:true}))
    }
    function action(text, callback) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.addEventListener('click',callback); actions.append(b); return b
    }
    action('Cancel',close)
    if (!input.required) action('Clear',()=>commit(''))
    const todayButton = action('Today',()=>commit(today()))
    todayButton.disabled = !!((input.min && today() < input.min) || (input.max && today() > input.max))
    function onKey(event) {
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); close(); return }
      if (event.key !== 'Tab') return
      const items = [...panel.querySelectorAll('button:not(:disabled), select, input')]
      const first = items[0], last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {event.preventDefault();last.focus()}
      else if (!event.shiftKey && document.activeElement === last) {event.preventDefault();first.focus()}
    }
    panel.append(title, calendar, actions)
    overlay.append(panel)
    document.body.append(overlay)
    overlay.addEventListener('click',event=>{if(event.target===overlay)close()})
    // Never lock the page unless a styled, usable calendar is ready.
    try {
      render(calendar,{selected:input.value,min:input.min,max:input.max,onSelect:commit})
      if (getComputedStyle(overlay).position !== 'fixed') throw new Error('Calendar styles unavailable')
    } catch (error) {
      overlay.remove()
      trigger.focus({preventScroll:true})
      console.error('WorthIt calendar could not open:', error)
      void window.WorthItModal?.notice('The calendar could not load. Please refresh the page and try again.')
      return
    }
    background.forEach(([el]) => { el.inert = true })
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown',onKey,true)
    active = close
    ;(calendar.querySelector('[aria-pressed="true"]:not(:disabled)') || calendar.querySelector('button:not(:disabled)')).focus({preventScroll:true})
  }
  const enhanced = new Map()
  function enhance() {
    // If CSS fails to load, leave the original native date inputs usable.
    if (getComputedStyle(document.documentElement).getPropertyValue('--worthit-calendar-ready').trim() !== '1') return
    document.querySelectorAll('input[type="date"]').forEach(input => {
      if (enhanced.has(input)) return
      const trigger = document.createElement('button')
      trigger.type = 'button'
      trigger.className = 'worthit-date-trigger'
      trigger.setAttribute('aria-haspopup','dialog')
      input.classList.add('worthit-date-source')
      input.tabIndex = -1
      input.after(trigger)
      const refresh = () => {
        const text = parse(input.value)?.toLocaleDateString('en-PH',{month:'short',day:'numeric',year:'numeric'}) || 'Choose date'
        if (trigger.dataset.dateLabel !== text) {
          trigger.innerHTML = window.WorthItIcons.render('calendar-days',18)
          trigger.append(document.createTextNode(text))
          trigger.dataset.dateLabel = text
        }
        const label = input.labels?.[0]?.textContent.trim() || input.getAttribute('aria-label') || input.id || 'Date'
        trigger.setAttribute('aria-label',`${label}: ${text}`)
        const disabled = input.disabled || input.readOnly
        if (trigger.disabled !== disabled) trigger.disabled = disabled
      }
      // Existing apps prefill dates programmatically; keep the button in sync.
      const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')
      Object.defineProperty(input,'value',{configurable:true,get(){return descriptor.get.call(this)},set(value){descriptor.set.call(this,value);refresh()}})
      trigger.addEventListener('click',()=>open(input,trigger))
      input.addEventListener('click',event=>{event.preventDefault();if(!active)open(input,trigger)})
      input.addEventListener('focus',()=>{if(!active)open(input,trigger)})
      input.addEventListener('invalid',event=>{event.preventDefault();trigger.focus();open(input,trigger)})
      input.addEventListener('change',refresh)
      input.addEventListener('input',refresh)
      input.form?.addEventListener('reset',()=>setTimeout(refresh,0))
      enhanced.set(input,refresh)
      refresh()
    })
    for (const [input,refresh] of enhanced) {
      if (!input.isConnected) enhanced.delete(input)
      else refresh()
    }
  }
  window.WorthItCalendar = {render, today, parse, key}
  function initialize() {
    enhance()
    document.addEventListener('load', enhance, true)
    new MutationObserver(enhance).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['min','max','disabled','readonly']})
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded',initialize)
  else initialize()
})()
