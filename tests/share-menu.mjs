// Share this document and Join shared document live in the top bar Share menu.
export async function shareAction(page, name, options = {}) {
  const trigger = page.locator('.share-menu .header-menu-trigger');
  if (await trigger.getAttribute('aria-expanded', options) !== 'true') await trigger.click(options);
  await page.locator('.share-menu .header-menu-popover').getByRole('button', { name }).click(options);
}
