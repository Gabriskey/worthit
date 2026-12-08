const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")

function fixture() {
  const listeners = new Map()
  const classes = () => {
    const values = new Set()
    return { add: value => values.add(value), remove: value => values.delete(value), contains: value => values.has(value) }
  }
  const node = (id = "", tagName = "DIV") => ({ id, tagName, inert: false, classList: classes(),
    setAttribute() {}, removeAttribute() {}, focus() {}, listeners: new Map(),
    addEventListener(type, callback) { this.listeners.set(type, callback) }
  })
  const shell = node("worthitShell"), form = node("form"), dialog = node("worthitUniversalDialog"), preblocked = node("already-inert")
  preblocked.inert = true
  shell.dataset = { app: "spendit" }
  let screen, confirm = false, reloads = 0
  const children = [shell, form, dialog, preblocked]
  const document = {
    readyState: "loading", documentElement: { classList: classes() },
    addEventListener() {}, getElementById: () => shell,
    body: { children, appendChild(value) { children.push(value); screen = value } },
    querySelector: () => screen,
    createElement(tag) {
      const result = node("", tag.toUpperCase())
      if (tag === "div") {
        result.dataset = {}
        const text = { textContent: "Loading WorthIt..." }
        result.querySelector = selector => selector === "button" ? result.button : selector === ".worthit-cloud-loading__text" ? text : {
          appendChild(button) {
            result.button = button
            button.remove = () => { result.button = null }
          }
        }
      }
      return result
    }
  }
  const window = {
    addEventListener: (type, callback) => listeners.set(type, callback),
    location: { reload: () => { reloads++ } },
    WorthItModal: { confirm: async () => confirm }
  }
  const context = vm.createContext({ document, window })
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../public/js/cloud-loading.js"), "utf8"), context)
  return { window, document, form, shell, dialog, preblocked, screen: () => screen,
    agree: () => { confirm = true }, reloads: () => reloads,
    emit: (type, event = {}) => listeners.get(type)(event) }
}

test("cloud failure blocks background forms but leaves Reload confirmation and sign-out usable", async () => {
  const f = fixture()
  f.window.failWorthItCloudLoading("Could not save")
  assert.equal(f.form.inert, true)
  assert.equal(f.dialog.inert, false)
  assert.equal(f.shell.inert, false)
  f.window.finishWorthItCloudLoading()
  assert.equal(f.screen().classList.contains("is-error"), true)
  await f.screen().button.listeners.get("click")()
  assert.equal(f.reloads(), 0)
  f.agree()
  await f.screen().button.listeners.get("click")()
  assert.equal(f.reloads(), 1)
})

test("starting a new account load resets the error screen and preserves prior inert state", () => {
  const f = fixture()
  f.window.failWorthItCloudLoading("Could not load")
  f.window.showWorthItCloudLoading()
  assert.equal(f.screen().classList.contains("is-error"), false)
  assert.equal(f.form.inert, false)
  assert.equal(f.preblocked.inert, true)
  assert.equal(f.document.documentElement.classList.contains("worthit-cloud-is-loading"), true)
})

test("leaving warns only while financial saves are pending", () => {
  const f = fixture()
  const leaving = () => {
    let warned = false
    f.emit("beforeunload", { preventDefault() { warned = true } })
    return warned
  }
  f.emit("worthit:cloud-saving", { detail: { financial: false } })
  assert.equal(leaving(), false)
  f.emit("worthit:cloud-saving", { detail: { financial: true } })
  assert.equal(leaving(), true)
  f.emit("worthit:cloud-saved", { detail: { financial: false } })
  assert.equal(leaving(), true)
  f.emit("worthit:cloud-error", { detail: { financial: true } })
  assert.equal(leaving(), false)
})
