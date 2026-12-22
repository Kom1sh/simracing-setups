// Take the landing-page dashboard previews from the local application.
import { chromium } from 'playwright-core'
import { withSession } from './session.mjs'

const browser = await chromium.launch({channel:'chrome',headless:true})
try {
  for (const lang of ['ru','en']) {
    const ctx = await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'})
    const url = 'http://127.0.0.1:5198/' + lang + '/app/'
    await withSession(ctx,url)
    const page = await ctx.newPage()
    page.setDefaultTimeout(5000)
    await page.goto(url)
    await page.locator('.garage-action').waitFor()
    await page.locator('.car-photo img.is-current').evaluate(img=>img.decode())
    await page.getByRole('radio',{name:lang === 'ru' ? 'Пит-стоп' : 'Pitstop'}).click()
    await page.getByRole('radio',{name:'Loose'}).click()
    await page.getByRole('radio',{name:lang === 'ru' ? 'Выход' : 'Exit'}).click()
    await page.locator('.ask__comment').fill(lang==='ru'?'При разгоне на выходе из поворота заднюю ось уводит к стене.':'The rear steps out towards the wall when I accelerate out of the corner.')
    await page.evaluate(async () => {await document.fonts.ready; window.scrollTo(0,0)})
    await page.screenshot({path:'public/img/dashboard-'+lang+'.jpg',quality:92})
    await ctx.close()
  }
} finally { await browser.close() }
