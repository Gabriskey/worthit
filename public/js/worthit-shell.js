/* ========================================
   WORTHIT SHARED APP SHELL
   Global navigation, subnavigation and theme
   ======================================== */

(() => {
  const THEME_KEY = "worthit-theme"
const APP_CONFIG = {
  home: {
    name: "Dashboard",
    pages: []
  },

  earnit: {
    name: "Income",
    pages: []
  },

  spendit: {
    name: "Wallet",
    pages: []
  },

  planit: {
    name: "Planner",
    pages: []
  },

  wishlist: {
    name: "Wishlist",
    pages: []
  },

  saveit: {
    name: "Savings",
    pages: []
  },

  ownit: {
    name: "Net Worth",
    pages: []
  }
}

  const MAIN_NAV = [
    {
      key: "home",
      label: "Dashboard",
      path: "index.html"
    },
    {
      key: "earnit",
      label: "Income",
      path: "earnit/index.html"
    },
    {
      key: "spendit",
      label: "Wallet",
      path: "spendit/index.html"
    },
    {
      key: "wishlist",
      label: "Wishlist",
      path: "wishlist.html"
    },
    {
      key: "planit",
      label: "Planner",
      path: "planner.html"
    },
    {
      key: "saveit",
      label: "Savings",
      path: "savings.html"
    },
    {
      key: "ownit",
      label: "Net Worth",
      path: "networth.html"
    }
  ]

  const ICONS = {
    home: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    earnit: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
    spendit: '<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 8h15M16 11h5v6h-5a3 3 0 0 1 0-6Z"/>',
    wishlist: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>',
    planit: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18m-14 4h3m4 0h3m-10 3h3"/>',
    saveit: '<path d="M12 3 3 7v3h18V7ZM5 10v8m7-8v8m7-8v8M3 21h18M2 18h20"/>',
    ownit: '<path d="M3 3v18h18M7 15l5-5 4 3 5-7m-5 0h5v5"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
    moon: '<path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z"/>',
  }
  function icon(name) {
    return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + '</svg>'
  }

  function normalizeRootPath(value) {
    const root = String(value || "").trim()

    if (!root) return ""

    return root.endsWith("/")
      ? root
      : `${root}/`
  }

  function getStoredTheme() {
    const storedTheme = localStorage.getItem(THEME_KEY)

    if (storedTheme === "light" || storedTheme === "dark") {
      return storedTheme
    }

    const htmlTheme =
      document.documentElement.getAttribute("data-theme")

    if (htmlTheme === "light") {
      return "light"
    }

    if (document.body?.classList.contains("light-mode")) {
      return "light"
    }

    return "dark"
  }

  function updateThemeButtons(theme) {
    document
      .querySelectorAll("[data-worthit-theme-toggle]")
      .forEach(button => {
        button.innerHTML = icon(theme === "dark" ? "sun" : "moon") + '<span>Appearance</span>'

        button.setAttribute(
          "aria-label",
          theme === "dark"
            ? "Switch to light mode"
            : "Switch to dark mode"
        )

        button.setAttribute(
          "title",
          theme === "dark"
            ? "Switch to light mode"
            : "Switch to dark mode"
        )
      })
  }

  function applyWorthItTheme(theme, save = true) {
    const nextTheme = theme === "light"
      ? "light"
      : "dark"

    document.documentElement.setAttribute(
      "data-theme",
      nextTheme
    )

    document.body?.classList.toggle(
      "light-mode",
      nextTheme === "light"
    )

    if (save) {
      localStorage.setItem(THEME_KEY, nextTheme)
    }

    updateThemeButtons(nextTheme)

    window.dispatchEvent(
      new CustomEvent("worthit:themechange", {
        detail: {
          theme: nextTheme
        }
      })
    )
  }

  function toggleWorthItTheme() {
    const currentTheme = getStoredTheme()

    applyWorthItTheme(
      currentTheme === "dark"
        ? "light"
        : "dark"
    )
  }

  function buildMainNavigation(activeApp, rootPath) {
    return MAIN_NAV.map((item, index) => {
      const activeClass =
        item.key === activeApp
          ? " active"
          : ""

      const divider =
        index === 0
          ? ""
          : `<span class="worthit-shell__divider">|</span>`

      return `
        ${divider}

        <a
          class="worthit-shell__link${activeClass}" ${item.key === activeApp ? 'aria-current="page"' : ""}
          href="${rootPath}${item.path}"
        >
          ${icon(item.key)}<span>${item.label}</span>
        </a>
      `
    }).join("")
  }

  function buildSubNavigation(appConfig) {
    return appConfig.pages.map((page, index) => {
      const activeClass =
        index === 0
          ? " active"
          : ""

      return `
        <button
          class="worthit-shell__sub-link${activeClass}"
          type="button"
          data-page="${page.pageId}"
          data-worthit-sub-page="${page.pageId}"
        >
          ${page.label}
        </button>
      `
    }).join("")
  }

  function updateSubNavigation(pageId) {
    document
      .querySelectorAll("[data-worthit-sub-page]")
      .forEach(button => {
        button.classList.toggle(
          "active",
          button.dataset.worthitSubPage === pageId
        )
      })
  }

  function activatePageFallback(pageId) {
    document
      .querySelectorAll(".page")
      .forEach(page => {
        page.classList.toggle(
          "active",
          page.id === pageId
        )
      })
  }

  function openAppPage(pageId) {
    updateSubNavigation(pageId)

    if (typeof window.setPage === "function") {
      window.setPage(pageId)
      return
    }

    activatePageFallback(pageId)
  }

  function getCurrentPageId(appConfig) {
    const activePage =
      document.querySelector(".page.active")

    if (activePage?.id) {
      return activePage.id
    }

    return appConfig.pages[0]?.pageId || ""
  }

  function initializeSidebar(shell) {
    document.body.classList.add('worthit-has-sidebar')
    const panel = shell.querySelector('.worthit-sidebar')
    const toggle = shell.querySelector('.worthit-sidebar-toggle')
    const close = shell.querySelector('.worthit-sidebar-close')
    const backdrop = shell.querySelector('.worthit-sidebar-backdrop')
    const mobile = matchMedia('(max-width: 900px)')
    let open = !mobile.matches, background = [], overflow = ''
    function unlock() {
      background.forEach(([el, inert]) => { el.inert = inert })
      if (background.length) document.body.style.overflow = overflow
      background = []
    }
    function update(next, focus = true) {
      unlock()
      open = next
      shell.classList.toggle('worthit-sidebar-open', open)
      document.body.classList.toggle('worthit-sidebar-collapsed', !open || mobile.matches)
      toggle.setAttribute('aria-expanded', String(open))
      close.setAttribute('aria-expanded', String(open))
      panel.inert = !open
      if (open && mobile.matches) {
        panel.setAttribute('role', 'dialog')
        panel.setAttribute('aria-modal', 'true')
        overflow = document.body.style.overflow
        background = [...document.body.children].filter(el => el !== shell && !['SCRIPT','STYLE'].includes(el.tagName)).map(el => [el, el.inert])
        background.forEach(([el]) => { el.inert = true })
        document.body.style.overflow = 'hidden'
      } else {
        panel.removeAttribute('role')
        panel.removeAttribute('aria-modal')
      }
      if (focus) requestAnimationFrame(() => (open ? close : toggle).focus({preventScroll:true}))
    }
    toggle.addEventListener('click', () => update(!open))
    close.addEventListener('click', () => update(false))
    backdrop.addEventListener('click', () => update(false))
    panel.addEventListener('click', event => {
      if (!mobile.matches) return
      const account = event.target.closest('[data-worthit-account-button]')
      if (event.target.closest('a, .worthit-shell__account-menu button') ||
          (account && account.textContent.trim() === 'Sign in')) update(false)
    }, true)
    document.addEventListener('keydown', event => {
      if (!open || (!mobile.matches && !shell.contains(document.activeElement))) return
      if (event.key === 'Escape') { event.preventDefault(); update(false); return }
      if (event.key !== 'Tab' || !mobile.matches) return
      const targets = [...panel.querySelectorAll('a[href], button, input, select')].filter(el => !el.disabled && el.getClientRects().length)
      const first = targets[0], last = targets[targets.length - 1]
      if (event.shiftKey && document.activeElement === first) {event.preventDefault();last.focus()}
      else if (!event.shiftKey && document.activeElement === last) {event.preventDefault();first.focus()}
    })
    mobile.addEventListener('change', () => update(!mobile.matches, false))
    update(open, false)
  }

  function initializeWorthItShell() {
    const shell =
      document.getElementById("worthitShell")

    if (!shell) return

    const activeApp =
      String(shell.dataset.app || "")
        .trim()
        .toLowerCase()

    const appConfig = APP_CONFIG[activeApp]

    if (!appConfig) {
      console.error(
        `Unknown WorthIt app: ${activeApp}`
      )

      return
    }

    const rootPath = normalizeRootPath(
      shell.dataset.root
    )

    const hasSubNavigation =
  Array.isArray(appConfig.pages) &&
  appConfig.pages.length > 0

    shell.classList.add("worthit-shell")

    

    shell.innerHTML = `
      <button class="worthit-sidebar-toggle" type="button" aria-label="Open navigation" aria-controls="worthitSidebar" aria-expanded="false">${icon('menu')}</button>
      <div class="worthit-sidebar-backdrop"></div>
      <aside id="worthitSidebar" class="worthit-sidebar" aria-label="WorthIt navigation">
        <div class="worthit-sidebar__brand-row">
          <a class="worthit-shell__brand" href="${rootPath}index.html"><img class="worthit-shell__brand-logo" src="/assets/worthit_favicon.png?v=20261210-branding-1" alt="" width="30" height="30"><span>WORTHIT</span></a>
          <button class="worthit-sidebar-close" type="button" aria-label="Hide navigation" aria-controls="worthitSidebar">${icon('menu')}</button>
        </div>
        <div class="worthit-sidebar__eyebrow">YOUR FINANCIAL SPACE</div>
        <nav class="worthit-shell__nav" aria-label="WorthIt applications">${buildMainNavigation(activeApp, rootPath)}</nav>
        <footer class="worthit-sidebar__footer">
          <button class="worthit-shell__theme" type="button" data-worthit-theme-toggle aria-label="Toggle theme">${icon('sun')}</button>
        </footer>
      </aside>
    `

    initializeSidebar(shell)
    const theme = getStoredTheme()
    applyWorthItTheme(theme, false)

    shell
      .querySelector("[data-worthit-theme-toggle]")
      ?.addEventListener(
        "click",
        toggleWorthItTheme
      )

    shell
      .querySelectorAll("[data-worthit-sub-page]")
      .forEach(button => {
        button.addEventListener("click", () => {
          openAppPage(
            button.dataset.worthitSubPage
          )
        })
      })
if (hasSubNavigation) {
  updateSubNavigation(
    getCurrentPageId(appConfig)
  )
}
  }

  window.applyWorthItTheme = applyWorthItTheme
  window.updateWorthItSubNavigation =
    updateSubNavigation

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      initializeWorthItShell
    )
  } else {
    initializeWorthItShell()
  }
})()
