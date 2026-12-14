import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { giftPayload, isPdf, makeGiftPdf } from './pdf';

// A real 1200×900 photo, so PDF tools can decode the page.
const JPEG = new Uint8Array(readFileSync(new URL('../../e2e/fixtures/photo.jpg', import.meta.url)));
const PAYLOAD = Uint8Array.from({ length: 3000 }, (_, i) => (i * 37) % 256);

const has = (tool: string) => {
  try {
    execFileSync('which', [tool]);
    return true;
  } catch {
    return false;
  }
};

describe('gift PDF', () => {
  const pdf = makeGiftPdf(JPEG, 1200, 900, PAYLOAD);

  it('is a PDF whose cross-reference table points at each object', () => {
    expect(isPdf(pdf)).toBe(true);
    const text = new TextDecoder('latin1').decode(pdf);
    const xref = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(xref, xref + 4)).toBe('xref');
    const rows = text.slice(xref).split('\n').slice(3, 10);
    rows.forEach((row, i) => expect(text.slice(Number(row.slice(0, 10)), Number(row.slice(0, 10)) + 7)).toBe(`${i + 1} 0 obj`));
  });

  it('gives back the attached puzzle, byte for byte', async () => {
    expect(await giftPayload(pdf)).toEqual(PAYLOAD);
  });

  it('still finds it when an app re-saved it with a compressed stream', async () => {
    const z = deflateSync(PAYLOAD);
    const text =
      '%PDF-1.7\n7 0 obj\n<< /Type /EmbeddedFile /Filter /FlateDecode /Length ' + z.length + ' >>\nstream\n';
    const head = new TextEncoder().encode(text);
    const resaved = new Uint8Array([...head, ...z, ...new TextEncoder().encode('\nendstream\nendobj\n')]);
    expect(await giftPayload(resaved)).toEqual(PAYLOAD);
  });

  it('finds nothing in an ordinary PDF or file', async () => {
    expect(await giftPayload(new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<< >>\nendobj\n'))).toBeUndefined();
    expect(await giftPayload(PAYLOAD)).toBeUndefined();
  });

  it.runIf(has('qpdf'))('passes qpdf, which lists the attachment', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gift-'));
    const file = join(dir, 'gift.pdf');
    writeFileSync(file, pdf);
    expect(execFileSync('qpdf', ['--check', file]).toString()).toMatch(/No syntax or stream encoding errors/);
    expect(execFileSync('qpdf', ['--list-attachments', file]).toString()).toMatch(/recolle-gift\.png/);
    const out = join(dir, 'out.bin');
    writeFileSync(out, execFileSync('qpdf', ['--show-attachment=recolle-gift.png', file]));
    expect(new Uint8Array(readFileSync(out))).toEqual(PAYLOAD);
  });
});
