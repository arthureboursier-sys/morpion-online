const { test, expect } = require('@playwright/test');

test.setTimeout(30000);

test('two players find match and play a quick game', async ({ browser }) => {
  const port = process.env.PORT || '3000';
  const url = `http://localhost:${port}/?test=1`;

  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();

  await pageA.goto(url);
  await pageB.goto(url);

  // Join as Alice and Bob
  await pageA.fill('#pseudo', 'Alice');
  await pageA.click('button:has-text("Jouer en ligne")');

  await pageB.fill('#pseudo', 'Bob');
  await pageB.click('button:has-text("Jouer en ligne")');

  // Wait for matchmaking and board render
  await pageA.waitForSelector('#playerInfo', { timeout: 7000 });
  await pageB.waitForSelector('#playerInfo', { timeout: 7000 });
  await pageA.waitForSelector('.cell', { timeout: 7000 });
  await pageB.waitForSelector('.cell', { timeout: 7000 });

  // Play a deterministic short sequence that leads to a win for the starter (Alice)
  await pageA.locator('.cell').nth(0).click();
  await pageB.waitForTimeout(150);
  await pageB.locator('.cell').nth(4).click();
  await pageA.waitForTimeout(150);
  await pageA.locator('.cell').nth(1).click();
  await pageB.waitForTimeout(150);
  await pageB.locator('.cell').nth(8).click();
  await pageA.waitForTimeout(150);
  await pageA.locator('.cell').nth(2).click();

  // Expect message indicating Alice won
  await expect(pageA.locator('#message')).toHaveText(/gagn|gagnes|Tu gagnes|Tu gagnes/i, { timeout: 7000 });

  await contextA.close();
  await contextB.close();
});
