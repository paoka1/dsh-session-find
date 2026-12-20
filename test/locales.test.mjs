import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { en, zh } from '../src/client/locales.js'

const placeholders = value => [...value.matchAll(/\{([A-Za-z0-9_]+)\}/gu)].map(match => match[1]).sort()

test('runtime dictionaries have the same keys, text, and placeholders', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort())
  for (const key of Object.keys(en)) {
    assert.equal(typeof en[key], 'string')
    assert.equal(typeof zh[key], 'string')
    assert.ok(en[key].length > 0, `${key} must have English copy`)
    assert.ok(zh[key].length > 0, `${key} must have Chinese copy`)
    assert.deepEqual(placeholders(en[key]), placeholders(zh[key]), `${key} placeholders differ`)
  }
})

test('plugin display metadata is present in both locales', () => {
  const files = ['locale/en.json', 'locale/zh.json']
  const metadata = files.map(file => JSON.parse(fs.readFileSync(file, 'utf8')).meta)
  for (const meta of metadata) {
    assert.equal(typeof meta.title, 'string')
    assert.ok(meta.title.length > 0)
    assert.equal(typeof meta.description, 'string')
    assert.ok(meta.description.length > 0)
    assert.equal(meta.detail, undefined)
  }
})

test('global search source references only dictionary keys present in both locales', () => {
  const files = ['src/client/global-panel.js', 'src/client/index.js']
  const keys = new Set(['channel.text', 'channel.tool', 'scope.channel.text', 'scope.channel.tool'])
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8')
    for (const match of source.matchAll(/\bt\(\s*['"]([^'"]+)['"]\s*\)/gu)) {
      keys.add(match[1])
    }
  }
  for (const key of [...keys].sort()) {
    assert.ok(typeof en[key] === 'string' && en[key].length > 0, `missing English key ${key}`)
    assert.ok(typeof zh[key] === 'string' && zh[key].length > 0, `missing Chinese key ${key}`)
  }
})
