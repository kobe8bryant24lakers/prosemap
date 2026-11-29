// Exercise the platform shortcut against a real browser clipboard on the loopback test origin.
export async function pasteClipboardPng(page, line, bytes) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(page.url()).origin });
  await page.bringToFront();
  await page.evaluate(async data => {
    const png = new Blob([new Uint8Array(data)], { type: 'image/png' });
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
  }, Array.from(bytes));
  await line.click();
  await page.keyboard.press('End');
  await page.keyboard.press('ControlOrMeta+v');
}
