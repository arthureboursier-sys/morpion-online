const puppeteer = require('puppeteer');

(async ()=>{
  const url = process.env.URL || 'http://localhost:3003';
  console.log('Launching puppeteer...');
  const browser = await puppeteer.launch({ headless: true, args:['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage'], defaultViewport: {width:1280,height:800}, protocolTimeout: 300000, slowMo: 30 });
  const pageA = await browser.newPage();
  const pageB = await browser.newPage();
  // increase timeouts for slow CI / machines
  pageA.setDefaultTimeout(60000);
  pageB.setDefaultTimeout(60000);
  pageA.setDefaultNavigationTimeout(60000);
  pageB.setDefaultNavigationTimeout(60000);
  console.log('Navigating pages...');
  await pageA.goto(url + '?test=1', { waitUntil: 'networkidle2', timeout: 120000 });
  await pageB.goto(url + '?test=1', { waitUntil: 'networkidle2', timeout: 120000 });

  try{
    console.log('Filling pseudos and joining...');
    // fill pseudos
    await pageA.type('#pseudo', 'Alice');
    await pageB.type('#pseudo', 'Bob');
    await pageA.click('button[onclick="joinGame()"]');
    await pageB.click('button[onclick="joinGame()"]');

  // wait for playersInfo to appear
  console.log('Waiting for #playerInfo');
  await pageA.waitForSelector('#playerInfo', { timeout: 120000 });

  // play a scripted game: A(0),B(1),A(4),B(2),A(8) -> A wins
  const playMove = async (page, idx) => {
    // click nth cell using page.click on nth-child selector to avoid evaluate timeouts
    const sel = `#board .cell:nth-child(${idx+1})`;
    try{
      await page.waitForSelector(sel, { timeout: 10000 });
      await page.click(sel);
    }catch(e){ console.warn('click failed', e); }
  };

  // wait a bit then start moves
  console.log('Starting moves');
  await pageA.waitForTimeout(800);
  await playMove(pageA, 0);
  await pageA.waitForTimeout(200);
  await playMove(pageB, 1);
  await pageA.waitForTimeout(200);
  await playMove(pageA, 4);
  await pageA.waitForTimeout(200);
  await playMove(pageB, 2);
  await pageA.waitForTimeout(200);
  await playMove(pageA, 8);

  // give server time to emit gameOver
  await pageA.waitForTimeout(1200);

  // capture results
  const msgA = await pageA.$eval('#message', el => el.innerText);
  const msgB = await pageB.$eval('#message', el => el.innerText);
  console.log('Client A message:', msgA);
  console.log('Client B message:', msgB);

  // screenshot for inspection
  await pageA.screenshot({ path: 'tests/smoke-A.png' });
  await pageB.screenshot({ path: 'tests/smoke-B.png' });

    await browser.close();
    process.exit(0);
  }catch(err){
    console.error('Puppeteer test failed:', err);
    try{ await browser.close(); }catch(e){}
    process.exit(1);
  }
})();