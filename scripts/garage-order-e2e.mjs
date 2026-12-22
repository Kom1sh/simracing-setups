import { chromium } from 'playwright-core'
import { withSession } from './session.mjs'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'

const url = 'http://127.0.0.1:5198/ru/app/'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await browser.newContext({ viewport: {width: 1440, height: 900}, reducedMotion:'reduce' })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', e => errors.push(e.message))
page.setDefaultTimeout(5000)
mkdirSync('.qa/garage', {recursive:true})
const group = id => page.locator('#car-'+id)
const field = name => page.getByLabel(name, {exact:true})
const labels = async () => (await page.locator('.garage-settings .param__label').allTextContents()).map(s=>s.trim())
const show = async (id, name, mobile) => {
  if (mobile) await page.locator('.group-picker').selectOption(id)
  else await page.locator('.subnav__link span:first-child').filter({hasText:new RegExp('^'+name+'$')}).click()
  await group(id).waitFor()
}
const shot = async name => {
  await page.waitForTimeout(100)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth - innerWidth),0)
  await page.screenshot({path:'.qa/garage/'+name+'.png',fullPage:true})
}
try {
  const email = await withSession(ctx,url)
  await page.goto(url)
  await page.locator('.garage-action').waitFor()
  // Previously saved v2 garage values, including the obsolete fuel amount.
  await page.evaluate(email=>{
    const key='simracing-setups:draft:v1:'+email+':threads'
    const list=JSON.parse(localStorage.getItem(key))
    Object.assign(list[0].setup,{fuel:5,arbFrontArm:'P3',arbRearArm:'P4',arbRearPreload:-31,lf_hs_rebound_slope_clicks:5})
    localStorage.setItem(key,JSON.stringify(list))
  },email)
  await page.reload()
  await page.locator('.garage-action').click()
  const corners = {lf:'Left Front',rf:'Right Front',lr:'Left Rear',rr:'Right Rear'}
  for(const mobile of [false,true]) {
    const device = mobile?'mobile':'desktop'
    if (mobile) await page.setViewportSize({width:390,height:844})
    await show('arb','Front ARB',mobile)
    assert.deepEqual(await labels(),['Diameter','ARB Arm','Link Slack','Attach'])
    assert.equal(await field('ARB Arm').inputValue(),'P3')
    await shot(device+'-front')
    await show('rear','Rear',mobile)
    assert.deepEqual(await labels(),['Diff Preload','Diameter','ARB Arm','ARB Preload','Attach'])
    assert.equal(await field('ARB Arm').inputValue(),'P4')
    assert.equal(await page.locator('.param-section').innerText(),'Rear ARB')
    await shot(device+'-rear')
    for (const [id,name] of Object.entries(corners)) {
      await show(id,name,mobile)
      const ordered=['Shock Collar Offset','Spring Rate','LS Compression','HS Compression','HS Comp Slope',
        'LS Rebound','HS Rebound','HS Reb Slope','Camber',...(id.endsWith('f')?['Caster']:[]),'Toe-In']
      assert.deepEqual(await labels(),ordered.map(s=>id.toUpperCase()+' · '+s))
      if (id==='lf') assert.equal(await field('LF · HS Reb Slope').inputValue(),'5')
    }
    await shot(device+'-rr')
  }
  const search=page.locator('.param-finder input')
  await search.fill('Fuel')
  assert.deepEqual(await labels(),[])
  await search.fill('ARB Arm')
  assert.deepEqual(await labels(),['Front ARB · ARB Arm','Rear ARB · ARB Arm'])
  await field('Rear ARB · ARB Arm').selectOption('P5')
  await page.locator('.garage-views button').nth(1).click()
  const edits = await page.locator('.edits').innerText()
  assert.match(edits,/Rear ARB · ARB Arm/)
  assert.match(edits,/Front ARB · ARB Arm/)
  assert.doesNotMatch(edits,/Fuel/)
  await page.locator('.fuel-inputs input').first().fill('1:00')
  await page.locator('.fuel-inputs input').last().fill('3')
  await page.locator('.fuel-plan').waitFor()
  assert.equal(await page.locator('.fuel-plan button').count(),0)
  assert.equal(await page.locator('.checks').count(),0)
  const response = page.waitForResponse(r=>r.url().endsWith('/setups') && r.request().method()==='POST')
  await page.locator('.summary__actions .button--primary').click()
  const saved=(await (await response).json()).setup.data.setup
  assert(!('fuel' in saved))
  assert.equal(saved.arbFrontArm,'P3')
  assert.equal(saved.arbRearArm,'P5')
  assert.equal(saved.arbRearPreload,-31)
  await page.getByRole('radio',{name:'GT3',exact:true}).click()
  await page.locator('#tab-car').click()
  await search.fill('Fuel')
  assert((await labels()).includes('Fuel'))
  assert.deepEqual(errors,[])
  console.log('All 4 corners and both ARBs on desktop/mobile, search, old setup, save, fuel plan and GT3 passed')
} finally { await browser.close() }
