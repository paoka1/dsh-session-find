import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

test('the global view uses only alias theme tokens and no literal colors', () => {
  const source = fs.readFileSync('src/client/global-styles.js', 'utf8')
  const variables = [...source.matchAll(/var\((--[a-zA-Z0-9-]+)\)/gu)].map(match => match[1])
  assert.ok(variables.length > 0)
  for (const variable of new Set(variables)) {
    assert.match(variable, /^--dsw-alias-/u, `unexpected style token ${variable}`)
  }
  assert.equal(source.match(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/iu), null)
})

test('client source imports only React and relative modules', () => {
  const files = []
  const walk = directory => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name)
      if (entry.isDirectory()) walk(file)
      else if (file.endsWith('.js')) files.push(file)
    }
  }
  walk('src/client')
  assert.ok(files.length > 0)
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8')
    for (const match of source.matchAll(/\bfrom\s+['"]([^'"]+)['"]/gu)) {
      const specifier = match[1]
      assert.ok(
        specifier === 'react' || specifier.startsWith('.'),
        `${file} imports a non-baseline module: ${specifier}`,
      )
    }
  }
})
