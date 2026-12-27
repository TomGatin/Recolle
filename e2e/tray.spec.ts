import { expect, test } from '@playwright/test';
import { createPuzzle, drag, pieceCentre, topPiece, waitForGame } from './helpers';

const trayCount = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as any).recolle.board.tray.length as number);

test('pieces go in La boîte and come back out', async ({ page }) => {
  await createPuzzle(page);
  const slot = (await page.locator('.tray-slot').boundingBox())!;
  const id = await topPiece(page);

  // Table → La boîte.
  await drag(page, await pieceCentre(page, id), { x: slot.x + 40, y: slot.y + 40 });
  await expect(page.locator('.tray-count')).toHaveText('1 pièce');
  expect(await page.evaluate((id) => (window as any).recolle.board.inTray(id), id)).toBe(true);

  // It is saved: leave and come back.
  await page.getByRole('button', { name: 'Retour' }).click();
  await page.evaluate(() => delete (window as any).recolle);
  await page.locator('.card .open').click();
  await waitForGame(page);
  await expect(page.locator('.tray-count')).toHaveText('1 pièce');

  // La boîte → table: pull the piece out across La boîte, towards the table.
  const stage = (await page.locator('.stage').boundingBox())!;
  const from = { x: slot.x + 40, y: slot.y + 40 };
  const landscape = slot.height > slot.width;
  const to = landscape ? { x: stage.x + stage.width / 2, y: from.y } : { x: from.x, y: stage.y + stage.height / 2 };
  await drag(page, from, to);
  await expect(page.locator('.tray-count')).toHaveText('vide');
});

test('Tout ranger and Bords sort the loose pieces', async ({ page }) => {
  await createPuzzle(page);
  await page.getByRole('button', { name: 'Tout ranger' }).click();
  expect(await trayCount(page)).toBe(12);
  await expect(page.locator('.tray-count')).toHaveText('12 pièces');

  await page.getByRole('button', { name: 'Bords' }).click();
  // A 4 × 3 puzzle has 10 edge pieces and 2 inner ones.
  expect(await page.evaluate(() => (window as any).recolle.view.trayShown.length)).toBe(10);
  await page.getByRole('button', { name: 'Bords' }).click();
  expect(await page.evaluate(() => (window as any).recolle.view.trayShown.length)).toBe(12);
});

test('two fingers can drag two pieces at once', async ({ page }) => {
  await createPuzzle(page);
  const [a, b] = await page.evaluate(() => {
    const { view } = (window as any).recolle;
    return view.pieceLayer.children.map((c: unknown) => view.spriteId.get(c)).reverse().slice(0, 2);
  });
  const pa = await pieceCentre(page, a);
  const pb = await pieceCentre(page, b);
  const before = await page.evaluate(([a, b]) => {
    const { board } = (window as any).recolle;
    return [board.x(a), board.x(b)];
  }, [a, b]);

  // Two touch pointers, interleaved, like two hands.
  await page.evaluate(([pa, pb]) => {
    const canvas = (window as any).recolle.view.app.canvas as HTMLCanvasElement;
    const fire = (type: string, id: number, x: number, y: number) =>
      canvas.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
    fire('pointerdown', 11, pa.x, pa.y);
    fire('pointerdown', 12, pb.x, pb.y);
    for (let k = 1; k <= 5; k++) {
      fire('pointermove', 11, pa.x + 6 * k, pa.y);
      fire('pointermove', 12, pb.x - 6 * k, pb.y);
    }
    fire('pointerup', 11, pa.x + 30, pa.y);
    fire('pointerup', 12, pb.x - 30, pb.y);
  }, [pa, pb]);

  const after = await page.evaluate(([a, b]) => {
    const { board } = (window as any).recolle;
    return [board.x(a), board.x(b)];
  }, [a, b]);
  expect(after[0]).toBeGreaterThan(before[0]);
  expect(after[1]).toBeLessThan(before[1]);
});

test('with rotation on, a tap turns a piece', async ({ page }) => {
  await createPuzzle(page, { rotation: true });
  const id = await topPiece(page);
  const rot = () => page.evaluate((id) => (window as any).recolle.board.rot(id) as number, id);
  const before = await rot();
  const p = await pieceCentre(page, id);
  await page.mouse.click(p.x, p.y);
  expect(await rot()).toBe((before + 1) % 4);
});

test('a piece leaves La boîte on a slanted move, or when held', async ({ page }) => {
  await createPuzzle(page, { pieces: 100 });
  await page.getByRole('button', { name: 'Tout ranger' }).click();
  const all = await trayCount(page);
  expect(all).toBeGreaterThan(90);
  const slot = (await page.locator('.tray-slot').boundingBox())!;
  const from = { x: slot.x + slot.width / 2 + 20, y: slot.y + slot.height / 2 };
  const column = slot.height > slot.width;

  // Along La boîte: it scrolls, nothing comes out.
  await drag(page, from, column ? { x: from.x + 5, y: from.y - 100 } : { x: from.x - 100, y: from.y + 5 });
  expect(await trayCount(page)).toBe(all);

  // Slanted, a little more along than across: the piece comes out.
  await drag(page, from, column ? { x: from.x - 260, y: from.y - 330 } : { x: from.x - 130, y: from.y - 110 });
  expect(await trayCount(page)).toBe(all - 1);

  // Held still, then moved along: it comes out too.
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await expect.poll(() => trayCount(page)).toBe(all - 2);
  await page.mouse.up();
  // Let go inside La boîte: it goes back in.
  expect(await trayCount(page)).toBe(all - 1);
});
