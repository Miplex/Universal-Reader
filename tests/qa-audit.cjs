/**
 * Optional diagnostics, not part of the default suite. Start vite preview.
 * Set AXE_SOURCE to the absolute path of a locally installed axe.min.js.
 * This script uses only self-authored fixtures and a fresh temporary profile.
 */
const { chromium } = require('@playwright/test')
const path = require('node:path')
const fs = require('node:fs/promises')
async function main() {
  if (!process.env.AXE_SOURCE) throw Error('Point AXE_SOURCE at a local copy of axe.min.js.')
  const source = await fs.readFile(process.env.AXE_SOURCE, 'utf8')
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined})
  try {
    const page = await browser.newPage({ viewport: {width: 390, height:844}, reducedMotion:'reduce' })
    await page.goto('http://127.0.0.1:4173/')
    await page.evaluate(source)
    const check = async name => {
      await page.evaluate(() => document.fonts.ready)
      const result = await page.evaluate(async () => {
        const data = await window.axe.run(document, { runOnly: {type:'tag', values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']} })
        const problems = data.violations.map(v=>({rule:v.id,impact:v.impact,count:v.nodes.length,examples:v.nodes.slice(0,2).map(n=>[n.target,n.failureSummary])}))
        return { axe: data.testEngine.version, issues: problems, incomplete: data.incomplete.map(r => r.id), passed: data.passes.length, spill:document.documentElement.scrollWidth-window.innerWidth }
      })
      console.log(JSON.stringify({name, ...result}))
    }
    const pick=id=>page.getByTestId(id)
    const route=id=>page.locator('nav a[href="#'+id+'"]').click()
    await page.locator('.ur-lib-empty').waitFor()
    await check('empty')
    await pick('import-files').setInputFiles(['island.epub','harbor.txt','lab-notes.pdf'].map(f=>path.resolve('fixtures',f)))
    await pick('book-card').nth(2).waitFor()
    await check('shelf')
    const open=title=>pick('book-card').filter({hasText:title}).getByTestId('book-open').click()
    await open('Island mornings')
    await page.getByText('East shore').waitFor()
    await check('epub')
    await pick('reader-appearance').click()
    await page.locator('[data-pref=size]').waitFor()
    await check('reader settings')
    await pick('reader-panel-close').click()
    await pick('reader-close').click()
    await open('Field guide')
    await page.locator('.textLayer span').first().waitFor()
    await check('original PDF')
    await pick('reader-adaptive').click()
    await page.locator('article h2').first().waitFor()
    await check('adaptive PDF')
    await pick('reader-close').click()
    await route('settings')
    await page.locator('[data-mode-choice=dark]').click()
    await pick('app-language').selectOption('ar')
    await page.locator('html[dir=rtl]').waitFor()
    await check('Arabic dark settings')
    await route('library')
    await pick('book-card').nth(2).waitFor()
    await check('Arabic library')
    await page.setViewportSize({width:1366,height:768})
    await check('Arabic desktop')
  } finally {
    await browser.close()
  }
}
main().catch(error => {console.error(error); process.exitCode=1})
