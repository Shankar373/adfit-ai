// Local production-build browser smoke test using a synthetic offline fixture.
// Start the app with empty GROQ_API_KEY, local temporary database, and run this script.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
const base=process.env.SMOKE_BASE_URL || 'http://localhost:3000';
const out=process.env.SMOKE_OUTPUT_DIR || 'smoke-output';
await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true, ...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH}: {})});
async function context() {
  const c=await browser.newContext({viewport:{width:1366,height:900},acceptDownloads:true});
  await c.route('**/*',route=> {
    const url=route.request().url();
    return url.startsWith(base+'/') || url===base || url.startsWith('data:') ? route.continue() : route.abort();
  });
  return c;
}
try {
  const a=await context(), p=await a.newPage();
  await p.goto(base+'/analyze');
  await p.getByLabel('Landing Page URL', {exact:true}).fill('http://example.com');
  await p.getByRole('button',{name:'Run Fit Analysis'}).click();
  await p.getByRole('alert').getByText('Paste ad copy or upload an ad screenshot', {exact:false}).waitFor();
  await p.getByLabel('Ad copy (text)').fill('Test advertising claim');
  await p.getByRole('button',{name:'Run Fit Analysis'}).click();
  await p.getByRole('alert').getByText('Enter a valid HTTPS page URL', {exact:false}).waitFor();
  await p.locator('#file-upload').setInputFiles({name:'test.txt',mimeType:'text/plain',buffer:Buffer.from('not an image')});
  await p.getByText('Choose a PNG, JPG or WebP image up to 2 MB.').waitFor();
  await p.getByRole('button',{name:'Load synthetic offline sample'}).click();
  await p.getByRole('button',{name:'Run Fit Analysis'}).click();
  await p.waitForURL('**/report/*',{timeout:25000});
  await p.getByText('AdFit Fit Report').waitFor();
  assert.ok((await p.locator('body').innerText()).includes('Demo'));
  await p.screenshot({path:path.join(out,'01_report.png'),fullPage:true});
  const reportUrl=p.url();
  const b=await context(), p2=await b.newPage();
  await p2.goto(reportUrl);
  await p2.getByText('Report not found',{exact:true}).waitFor();
  await p.setViewportSize({width:390,height:844});
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth),true);
  await p.getByRole('button',{name:'Toggle assistant'}).click();
  assert.equal(await p.getByRole('button',{name:'Toggle assistant'}).getAttribute('aria-expanded'),'false');
  await p.screenshot({path:path.join(out,'03_mobile_report.png'),fullPage:true});
  await p.setViewportSize({width:1366,height:900});
  const downloadPromise=p.waitForEvent('download',{timeout:15000});
  await p.getByRole('button',{name:/PDF/}).click();
  const download=await downloadPromise;
  const save=path.join(out,'sample-report.pdf'); await download.saveAs(save);
  assert.equal((await fs.readFile(save)).subarray(0,4).toString(),'%PDF');
  await p.goto(base+'/dashboard');
  await p.getByText('https://example.com/adfit-demo',{exact:false}).first().waitFor();
  await p.screenshot({path:path.join(out,'02_dashboard.png'),fullPage:true});
  console.log('PASS: required input, HTTPS validation, invalid upload, offline UI analysis, mobile report, assistant toggle, PDF, private report isolation, dashboard.');
} finally { await browser.close(); }
