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
        button.textContent = theme === "dark"
          ? "☀️"
          : "🌙"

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
          ${item.label}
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

  function initializeMobileNavigation(shell) {
    const inner = shell.querySelector('.worthit-shell__inner')
    const nav = shell.querySelector('.worthit-shell__nav')
    const theme = shell.querySelector('[data-worthit-theme-toggle]')
    const navHome = document.createComment('navigation position')
    const controlsHome = document.createComment('account controls position')
    nav.before(navHome)
    theme.before(controlsHome)
    const toggle = document.createElement('button')
    toggle.type = 'button'
    toggle.className = 'worthit-shell__menu-toggle'
    toggle.setAttribute('aria-label', 'Open navigation')
    toggle.setAttribute('aria-controls', 'worthitMobileDrawer')
    toggle.setAttribute('aria-expanded', 'false')
    toggle.textContent = '\u2630'
    const backdrop = document.createElement('div')
    backdrop.className = 'worthit-shell__drawer-backdrop'
    const drawer = document.createElement('div')
    drawer.id = 'worthitMobileDrawer'
    drawer.className = 'worthit-shell__drawer'
    drawer.setAttribute('role', 'dialog')
    drawer.setAttribute('aria-modal', 'true')
    drawer.setAttribute('aria-label', 'WorthIt navigation')
    drawer.inert = true
    drawer.innerHTML = '<button type="button" class="worthit-shell__drawer-close" aria-label="Close navigation">&times;</button><h2>WorthIt</h2>'
    inner.append(toggle, backdrop, drawer)
    const close = drawer.querySelector('button')
    const mobile = matchMedia('(max-width: 700px)')
    let open = false, overflow = '', background = []
    function setOpen(next, restoreFocus = true) {
      if (next === open) return
      open = next
      shell.classList.toggle('worthit-shell--menu-open', open)
      toggle.setAttribute('aria-expanded', String(open))
      drawer.inert = !open
      if (open) {
        overflow = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        background = [...document.body.children].filter(el => el !== shell && !['SCRIPT', 'STYLE'].includes(el.tagName)).map(el => [el, el.inert])
        background.forEach(([el]) => { el.inert = true })
        shell.querySelector('.worthit-shell__main').inert = true
        toggle.inert = true
        requestAnimationFrame(() => { if (open) close.focus() })
      } else {
        document.body.style.overflow = overflow
        background.forEach(([el, inert]) => { el.inert = inert })
        shell.querySelector('.worthit-shell__main').inert = false
        toggle.inert = false
        if (restoreFocus) toggle.focus()
      }
    }
    function arrange() {
      const controls = shell.querySelector('.worthit-shell__actions') || theme
      if (mobile.matches) {
        if (nav.parentNode !== drawer) drawer.append(nav)
        if (controls.parentNode !== drawer) drawer.append(controls)
      } else {
        setOpen(false, false)
        navHome.after(nav)
        controlsHome.after(controls)
      }
    }
    toggle.addEventListener('click', () => setOpen(true))
    close.addEventListener('click', () => setOpen(false))
    backdrop.addEventListener('click', () => setOpen(false))
    nav.addEventListener('click', event => { if (event.target.closest('a')) setOpen(false) })
    // Restore the page before account actions open an external dialog or sign out.
    drawer.addEventListener('click', event => {
      const accountButton = event.target.closest('[data-worthit-account-button]')
      if (event.target.closest('.worthit-shell__account-menu button') ||
          (accountButton && accountButton.textContent.trim() === 'Sign in')) setOpen(false)
    }, true)
    document.addEventListener('keydown', event => {
      if (!open) return
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false) }
      if (event.key !== 'Tab') return
      const targets = [...drawer.querySelectorAll('a[href], button, input, select, [tabindex="0"]')].filter(el => !el.disabled && el.getClientRects().length)
      const first = targets[0], last = targets[targets.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    })
    mobile.addEventListener('change', arrange)
    // Auth attaches the original account controls after shell initialization.
    new MutationObserver(() => {
      const controls = shell.querySelector('.worthit-shell__actions')
      if (controls && mobile.matches && controls.parentNode !== drawer) drawer.append(controls)
    }).observe(shell, {childList: true, subtree: true})
    arrange()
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
      <div class="worthit-shell__top">
        <div class="worthit-shell__inner">
          <div class="worthit-shell__main">
            <a
              class="worthit-shell__brand"
              href="${rootPath}index.html"
            >
              💸 WORTHIT
            </a>

            <nav
              class="worthit-shell__nav"
              aria-label="WorthIt applications"
            >
              ${buildMainNavigation(
                activeApp,
                rootPath
              )}
            </nav>
          </div>

          <button
            class="worthit-shell__theme"
            type="button"
            data-worthit-theme-toggle
            aria-label="Toggle theme"
          >
            ☀️
          </button>
        </div>
      </div>

${hasSubNavigation
  ? `
    <div class="worthit-shell__subnav">
      <div class="worthit-shell__subnav-inner">
        <div class="worthit-shell__app-name">
          ${appConfig.name}
        </div>

        <nav
          class="worthit-shell__subnav-links"
          aria-label="${appConfig.name} pages"
        >
          ${buildSubNavigation(appConfig)}
        </nav>
      </div>
    </div>
  `
  : ""
}
    `

    initializeMobileNavigation(shell)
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
