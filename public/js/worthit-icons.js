/* Universal presentation-only icons. Paths and all SVG attributes are allowlisted. */
(() => {
  const paths = Object.freeze({
  "layout-grid": "<rect x=\"3\" y=\"3\" width=\"7\" height=\"7\" rx=\"1\"/><rect x=\"14\" y=\"3\" width=\"7\" height=\"7\" rx=\"1\"/><rect x=\"3\" y=\"14\" width=\"7\" height=\"7\" rx=\"1\"/><rect x=\"14\" y=\"14\" width=\"7\" height=\"7\" rx=\"1\"/>",
  "list": "<path d=\"M8 5h13M8 12h13M8 19h13M3 5h.01M3 12h.01M3 19h.01\"/>",
  "eye": "<path d=\"M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
  "eye-off": "<path d=\"m3 3 18 18M10.6 5.1C17.8 4 22 12 22 12a19 19 0 0 1-3.2 3.9M6.1 6.1A18 18 0 0 0 2 12s3.5 7 10 7a11 11 0 0 0 5-1.2M10 10a3 3 0 0 0 4 4\"/>",
  "landmark": "<path d=\"m3 9 9-6 9 6H3Zm1 12h16M6 10v8m6-8v8m6-8v8M3 18h18\"/>",
  "building-2": "<path d=\"M4 21V3h10v18M14 9h6v12M2 21h20M8 7h2M8 11h2M8 15h2M17 13v1m0 3v1\"/>",
  "smartphone": "<rect x=\"6\" y=\"2\" width=\"12\" height=\"20\" rx=\"2\"/><path d=\"M10 5h4m-3 14h2\"/>",
  "globe": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><ellipse cx=\"12\" cy=\"12\" rx=\"4\" ry=\"9\"/><path d=\"M3 12h18\"/>",
  "credit-card": "<rect x=\"2\" y=\"4\" width=\"20\" height=\"16\" rx=\"2\"/><path d=\"M2 9h20M6 15h3\"/>",
  "piggy-bank": "<path d=\"M5 8 4 4l5 2c7-3 12 2 11 7l2 1v4h-3l-1 3h-3l-1-2H9l-1 2H5l-1-4c-3-1-3-4-1-5M10 8h4\"/><circle cx=\"17\" cy=\"11\" r=\".5\"/>",
  "database": "<ellipse cx=\"12\" cy=\"5\" rx=\"8\" ry=\"3\"/><path d=\"M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0\"/>",
  "search": "<circle cx=\"10.5\" cy=\"10.5\" r=\"6.5\"/><path d=\"m16 16 5 5\"/>",
  "filter": "<path d=\"M3 4h18l-7 8v8l-4-2v-6Z\"/>",
  "layout-dashboard": "<rect x=\"3\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"14\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"3\" y=\"14\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"14\" y=\"14\" width=\"7\" height=\"7\" rx=\"1.5\"/>",
  "banknote": "<rect x=\"2\" y=\"5\" width=\"20\" height=\"14\" rx=\"2\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M6 12h.01M18 12h.01\"/>",
  "wallet": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"15\" rx=\"3\"/><path d=\"M3 8h15M16 11h5v6h-5a3 3 0 0 1 0-6Z\"/>",
  "heart": "<path d=\"M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z\"/>",
  "calendar-days": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"3\"/><path d=\"M7 3v4m10-4v4M3 11h18m-14 4h3m4 0h3m-10 3h3\"/>",
  "target": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"12\" cy=\"12\" r=\"5\"/><circle cx=\"12\" cy=\"12\" r=\"1\"/>",
  "chart-line": "<path d=\"M3 3v18h18M7 15l5-5 4 3 5-7m-5 0h5v5\"/>",
  "menu": "<path d=\"M4 6h16M4 12h16M4 18h16\"/>",
  "sun": "<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5\"/>",
  "moon": "<path d=\"M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z\"/>",
  "utensils": "<path d=\"M4 3v5a3 3 0 0 0 6 0V3M7 3v18M20 3c-4 3-5 8-1 9h1M20 3v18\"/>",
  "shopping-bag": "<path d=\"M4 7h16l1 14H3ZM8 8V6a4 4 0 0 1 8 0v2\"/>",
  "house": "<path d=\"m3 10 9-7 9 7M5 9v12h14V9M9 21v-8h6v8\"/>",
  "bus": "<rect x=\"4\" y=\"3\" width=\"16\" height=\"17\" rx=\"3\"/><path d=\"M4 11h16M12 3v8M7 20v2m10-2v2M7 16h.01M17 16h.01\"/>",
  "car-front": "<path d=\"m5 4-3 8v7h20v-7l-3-8ZM2 12h20M5 19v3m14-3v3M6 16h.01M18 16h.01\"/>",
  "ticket": "<path d=\"M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4ZM15 5v3m0 3v2m0 3v3\"/>",
  "laptop": "<rect x=\"4\" y=\"3\" width=\"16\" height=\"13\" rx=\"2\"/><path d=\"m4 16-2 5h20l-2-5\"/>",
  "receipt-text": "<path d=\"M5 3 7 5l2-2 3 2 3-2 2 2 2-2v19l-2-2-2 2-3-2-3 2-2-2-2 2ZM9 9h6m-6 4h6m-6 4h3\"/>",
  "trending-up": "<path d=\"m3 17 6-6 4 4 8-10m-6 0h6v6\"/>",
  "ellipsis": "<circle cx=\"5\" cy=\"12\" r=\"1\"/><circle cx=\"12\" cy=\"12\" r=\"1\"/><circle cx=\"19\" cy=\"12\" r=\"1\"/>",
  "pencil": "<path d=\"m15 4 5 5M4 16 16 4a3.5 3.5 0 0 1 5 5L9 21H3Z\"/>",
  "trash-2": "<path d=\"M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7\"/>",
  "plus": "<path d=\"M12 4v16M4 12h16\"/>",
  "x": "<path d=\"m6 6 12 12M6 18 18 6\"/>",
  "unlink": "<path d=\"m4 4 16 16M10 7l3-3a5 5 0 0 1 7 7l-3 3M14 17l-3 3a5 5 0 0 1-7-7l3-3\"/>",
  "clipboard-list": "<rect x=\"5\" y=\"5\" width=\"14\" height=\"17\" rx=\"2\"/><rect x=\"9\" y=\"2\" width=\"6\" height=\"5\" rx=\"1\"/><path d=\"M9 12h6m-6 5h6\"/>",
  "repeat": "<path d=\"m17 2 4 4-4 4M3 11V8a2 2 0 0 1 2-2h16M7 22l-4-4 4-4m14-1v3a2 2 0 0 1-2 2H3\"/>",
  "chevron-down": "<path d=\"m6 9 6 6 6-6\"/>",
  "chevron-up": "<path d=\"m6 15 6-6 6 6\"/>",
  "chevron-left": "<path d=\"m15 6-6 6 6 6\"/>",
  "chevron-right": "<path d=\"m9 6 6 6-6 6\"/>",
  "arrow-left": "<path d=\"M20 12H4m6-6-6 6 6 6\"/>",
  "arrow-right": "<path d=\"M4 12h16m-6-6 6 6-6 6\"/>",
  "check": "<path d=\"m4 12 5 5L20 6\"/>",
  "check-circle": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"m8 12 3 3 5-6\"/>",
  "circle-x": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"m9 9 6 6m-6 0 6-6\"/>",
  "circle-alert": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v6m0 4h.01\"/>",
  "arrows-left-right": "<path d=\"M3 7h18m-5-5 5 5-5 5M21 17H3m5-5-5 5 5 5\"/>",
  "delete": "<path d=\"m9 4-7 8 7 8h13V4ZM12 8l6 8m-6 0 6-8\"/>",
  "folder-heart": "<path d=\"M3 7V4h7l2 3h9v14H3ZM12 12c-3-3-6 1 0 5 6-4 3-8 0-5Z\"/>"
})
  const sizes = new Set([16,18,20,24,28,30,32,40])
  function render(key, size = 20) {
    const name = typeof key === 'string' && Object.prototype.hasOwnProperty.call(paths,key) ? key : 'ellipsis'
    const pixels = sizes.has(size) ? size : 20
    return '<svg class="worthit-icon" viewBox="0 0 24 24" width="'+pixels+'" height="'+pixels+'" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+paths[name]+'</svg>'
  }
  function mount(element, key, size = 20) { element.innerHTML = render(key,size) }
  function hydrate() {
    document.querySelectorAll('[data-worthit-icon]:not([data-worthit-icon-ready])').forEach(element => {
      mount(element,element.dataset.worthitIcon,Number(element.dataset.iconSize || 20))
      element.setAttribute('data-worthit-icon-ready','')
    })
  }
  window.WorthItIcons = Object.freeze({render,mount,keys:Object.freeze(Object.keys(paths))})
  function initialize() {
    hydrate()
    new MutationObserver(hydrate).observe(document.body,{childList:true,subtree:true})
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',initialize)
  else initialize()
})()
