const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
// Load the real pure renderer and canonical mapping, without browser hydration.
module.exports = function installIcons(context) {
  const read = name => fs.readFileSync(path.join(__dirname,'../../public/js',name),'utf8')
  const source = read('worthit-icons.js')
  const code = source.slice(0,source.indexOf('  function initialize()')) + '})()'
  if (!vm.isContext(context)) vm.createContext(context)
  vm.runInContext(code,context)
  vm.runInContext(read('spendit-categories.js'),context)
}
