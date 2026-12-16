#!/usr/bin/env node
/**
 * Zero-dependency bundler for this plugin's small client source tree.
 *
 * It intentionally supports a deliberately restricted ESM subset:
 * - single-line or multi-line `import` declarations from React or relative files;
 * - named exports declared as `export function|const|let|var|class`;
 * - named re-export lists such as `export { a, b as c }`.
 *
 * It rejects default exports, circular imports, and unknown bare imports instead
 * of guessing. That keeps the generated `client.js` reviewable and keeps the
 * runtime plugin free of build-time dependencies.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ENTRY = path.join(ROOT, 'src/client/index.js')
const OUTPUT = path.join(ROOT, 'client.js')
const PACKAGE = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const CHECK = process.argv.includes('--check')
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/

function fail(message) {
  throw new Error(`build-client: ${message}`)
}

/**
 * Split import declarations from the executable module body.
 * @param source - ESM module source.
 * @param file - file name used in diagnostics.
 * @returns imports and the remaining body.
 */
function parseImports(source, file) {
  const lines = source.replace(/\r\n?/gu, '\n').split('\n')
  const imports = []
  const body = []
  let index = 0
  while (index < lines.length) {
    const line = lines[index]
    if (!/^import\s/u.test(line)) {
      body.push(line)
      index += 1
      continue
    }
    let statement = line
    while (!/\bfrom\s+['"][^'"]+['"];?\s*$/u.test(statement)) {
      index += 1
      if (index >= lines.length) fail(`${file}: unterminated import declaration`)
      statement += `\n${lines[index]}`
    }
    const match = /^import\s+(.+?)\s+from\s+['"]([^'"]+)['"];?\s*$/su.exec(statement)
    if (match === null) fail(`${file}: unsupported import syntax: ${statement.split('\n')[0]}`)
    imports.push({ clause: match[1].trim(), specifier: match[2], statement })
    index += 1
  }
  return { imports, code: body.join('\n') }
}

/**
 * Read a supported import clause without guessing at namespace or destructured default forms.
 * @param clause - text between `import` and `from`.
 * @param file - file name used in diagnostics.
 * @returns default and named binding metadata.
 */
function parseClause(clause, file) {
  let rest = clause
  let defaultBinding = null
  if (!rest.startsWith('{')) {
    const comma = rest.indexOf(',')
    const head = comma === -1 ? rest : rest.slice(0, comma).trim()
    if (!IDENTIFIER.test(head)) fail(`${file}: unsupported default import binding "${head}"`)
    defaultBinding = head
    if (comma === -1) return { defaultBinding, named: [] }
    rest = rest.slice(comma + 1).trim()
  }
  if (!rest.startsWith('{') || !rest.endsWith('}')) {
    fail(`${file}: unsupported import clause: ${clause}`)
  }
  const named = rest.slice(1, -1).split(',').map(part => part.trim()).filter(Boolean).map((part) => {
    const pieces = part.split(/\s+as\s+/u)
    const imported = pieces[0]?.trim()
    const local = pieces[1]?.trim() ?? imported
    if (!IDENTIFIER.test(imported ?? '') || !IDENTIFIER.test(local ?? '')) {
      fail(`${file}: unsupported named import binding "${part}"`)
    }
    return { imported, local }
  })
  return { defaultBinding, named }
}

/**
 * Remove supported exports from a module body and list what it returns.
 * @param code - module body after imports were removed.
 * @param file - file name used in diagnostics.
 * @returns rewritten code and exported bindings.
 */
function parseExports(code, file) {
  const exports = []
  const lines = code.split('\n')
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    const declaration = /^export\s+(async\s+function|function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/u.exec(line)
    if (declaration !== null) {
      const local = declaration[2]
      exports.push({ exported: local, local })
      lines[index] = line.slice('export '.length)
      continue
    }
    const list = /^export\s+\{([^}]*)\}\s*;?\s*$/u.exec(line)
    if (list !== null) {
      const bindings = list[1].split(',').map(part => part.trim()).filter(Boolean)
      for (const binding of bindings) {
        const pieces = binding.split(/\s+as\s+/u)
        const local = pieces[0]?.trim()
        const exported = pieces[1]?.trim() ?? local
        if (!IDENTIFIER.test(local ?? '') || !IDENTIFIER.test(exported ?? '')) {
          fail(`${file}: unsupported export binding "${binding}"`)
        }
        exports.push({ exported, local })
      }
      lines[index] = ''
      continue
    }
    if (/^export\s+default\b/u.test(line)) fail(`${file}: default exports are not supported`)
    if (/^export\s+/u.test(line)) fail(`${file}: unsupported export syntax: ${line.trim()}`)
    if (/^import\s+/u.test(line)) fail(`${file}: imports must be declared before other statements`)
  }
  return { code: lines.join('\n'), exports }
}

const modules = []
const byFile = new Map()

/**
 * Load one module after its dependencies, producing a deterministic module order.
 * @param file - absolute module path.
 * @param stack - active resolution stack used to report cycles.
 * @returns the module record, including its emitted index.
 */
function loadModule(file, stack = []) {
  const existing = byFile.get(file)
  if (existing !== undefined) return existing
  if (stack.includes(file)) {
    fail(`circular import: ${[...stack, file].map(item => path.relative(ROOT, item)).join(' -> ')}`)
  }
  if (!fs.existsSync(file)) fail(`missing module: ${path.relative(ROOT, file)}`)
  const source = fs.readFileSync(file, 'utf8')
  const { imports, code: body } = parseImports(source, path.relative(ROOT, file))
  const dependencies = []
  const prefixes = []

  for (const entry of imports) {
    const parsed = parseClause(entry.clause, path.relative(ROOT, file))
    if (entry.specifier === 'react') {
      if (parsed.defaultBinding !== null) prefixes.push(`const ${parsed.defaultBinding} = __reactDefault;`)
      if (parsed.named.length > 0) {
        prefixes.push(`const { ${parsed.named.map(binding => binding.imported === binding.local ? binding.local : `${binding.imported}: ${binding.local}`).join(', ')} } = __react;`)
      }
      continue
    }
    if (!entry.specifier.startsWith('.')) {
      fail(`${path.relative(ROOT, file)}: unsupported bare import "${entry.specifier}"`)
    }
    if (parsed.defaultBinding !== null) {
      fail(`${path.relative(ROOT, file)}: default imports of local modules are not supported`)
    }
    const dependencyFile = path.resolve(path.dirname(file), entry.specifier)
    if (!dependencyFile.startsWith(`${ROOT}${path.sep}`)) {
      fail(`${path.relative(ROOT, file)}: import escapes the package: ${entry.specifier}`)
    }
    const dependency = loadModule(dependencyFile, [...stack, file])
    dependencies.push(dependency)
    for (const binding of parsed.named) {
      if (!dependency.exports.some(item => item.exported === binding.imported)) {
        fail(`${path.relative(ROOT, file)}: "${binding.imported}" is not exported by ${path.relative(ROOT, dependencyFile)}`)
      }
    }
    if (parsed.named.length > 0) {
      prefixes.push(`const { ${parsed.named.map(binding => binding.imported === binding.local ? binding.local : `${binding.imported}: ${binding.local}`).join(', ')} } = __m${dependency.index};`)
    }
  }

  const parsedExports = parseExports(body, path.relative(ROOT, file))
  const record = {
    file,
    index: modules.length,
    dependencies,
    prefixes,
    code: parsedExports.code,
    exports: parsedExports.exports,
  }
  modules.push(record)
  byFile.set(file, record)
  return record
}

const entry = loadModule(ENTRY)

function renderModule(record) {
  const returned = record.exports.length === 0
    ? '{}'
    : `{ ${record.exports.map(item => item.exported === item.local ? item.local : `${item.exported}: ${item.local}`).join(', ')} }`
  return `const __m${record.index} = (() => {
${record.prefixes.map(line => `  ${line}`).join('\n')}
${record.code.replace(/\s+$/u, '')}
  return ${returned}
})()`
}

const output = `/* Generated by scripts/build-client.mjs from src/client/index.js. Do not edit directly. */
window.__ModuleLoader__.load({
  id: ${JSON.stringify(PACKAGE.name)},
  factory(require) {
    'use strict'
    const __react = require('react')
    const __reactDefault = __react?.default ?? __react
${modules.map(renderModule).join('\n')}
    return __m${entry.index}
  },
})
`

if (CHECK) {
  const current = fs.existsSync(OUTPUT) ? fs.readFileSync(OUTPUT, 'utf8') : ''
  if (current.replace(/\r\n?/gu, '\n') !== output) {
    console.error('client.js is stale. Run "npm run build" and commit the result.')
    process.exitCode = 1
  } else {
    console.log('client.js is up to date.')
  }
} else {
  fs.writeFileSync(OUTPUT, output, 'utf8')
  console.log(`Wrote ${path.relative(ROOT, OUTPUT)} (${output.length} bytes, ${modules.length} modules).`)
}
