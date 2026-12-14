import { expect, test } from '@playwright/test';
import { createPuzzle, waitForGame } from './helpers';

test('a cutting worker that stops answering does not hang the game', async ({ page }) => {
  test.setTimeout(90_000);
  // A worker that never answers, as when the system kills it for memory.
  await page.addInitScript(() => {
    (window as any).Worker = class {
      onmessage = null;
      onerror = null;
      postMessage() {}
      terminate() {}
    };
  });
  // After 20 s of silence the pieces are cut on the page instead.
  await createPuzzle(page, { timeout: 40_000 });
  expect(await page.evaluate(() => (window as any).recolle.board.pieceCount)).toBe(12);
});

test('a puzzle that cannot be prepared says so, with a way to try again', async ({ page }) => {
  await createPuzzle(page);
  await page.getByRole('button', { name: 'Retour' }).click();
  // Nothing can be drawn any more: neither in a worker nor on the page.
  await page.evaluate(() => {
    delete (window as any).recolle;
    (window as any).OffscreenCanvas = undefined;
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type === '2d') throw new Error('No memory for this picture');
      return (real as any).call(this, type, ...rest);
    } as typeof real;
  });
  await page.locator('.card .open').click();
  await expect(page.getByText("Ce puzzle n'a pas pu être préparé sur cet appareil.")).toBeVisible();
  await expect(page.getByText('Détail : No memory for this picture')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Réessayer' })).toBeVisible();
  await page.getByRole('button', { name: 'Retour' }).last().click();
  await expect(page.locator('.card')).toHaveCount(1);
});
