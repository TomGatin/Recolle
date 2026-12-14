/**
 * The gift as a PDF: one page showing the card, with the puzzle attached to
 * it as an embedded file. Messaging apps (WhatsApp, Teams…) send a PDF as a
 * document, untouched, while they recompress pictures and lose what a
 * picture hides. Written by hand: the format needs only a few objects.
 */

const enc = new TextEncoder();

/** Name of the attached file that carries the puzzle. */
export const ATTACHMENT = 'recolle-gift.png';

/**
 * A one-page PDF: the JPEG fills the page (A4 wide, the picture's shape),
 * and the payload rides along as an attached file.
 */
export function makeGiftPdf(jpeg: Uint8Array, width: number, height: number, payload: Uint8Array): Uint8Array {
  const W = 595;
  const H = Math.round((W * height) / width);
  const parts: Uint8Array[] = [];
  let size = 0;
  const offsets: number[] = [];
  const put = (b: Uint8Array | string) => {
    const bytes = typeof b === 'string' ? enc.encode(b) : b;
    parts.push(bytes);
    size += bytes.length;
  };
  const obj = (n: number, dict: string, stream?: Uint8Array) => {
    offsets[n] = size;
    put(`${n} 0 obj\n${dict}\n`);
    if (stream) {
      put('stream\n');
      put(stream);
      put('\nendstream\n');
    }
    put('endobj\n');
  };
  const content = enc.encode(`q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`);

  // The binary comment tells tools the file holds binary data.
  put('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n');
  obj(
    1,
    `<< /Type /Catalog /Pages 2 0 R /Names << /EmbeddedFiles << /Names [(${ATTACHMENT}) 6 0 R] >> >> >>`,
  );
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  obj(
    4,
    `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`,
    jpeg,
  );
  obj(5, `<< /Length ${content.length} >>`, content);
  obj(6, `<< /Type /Filespec /F (${ATTACHMENT}) /UF (${ATTACHMENT}) /EF << /F 7 0 R >> /Desc (Puzzle Recolle) >>`);
  obj(7, `<< /Type /EmbeddedFile /Subtype /image#2Fpng /Length ${payload.length} >>`, payload);

  const xref = size;
  const count = offsets.length;
  let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let n = 1; n < count; n++) table += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  put(table);
  put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export function isPdf(bytes: Uint8Array): boolean {
  return bytes.length > 8 && new TextDecoder('latin1').decode(bytes.subarray(0, 5)) === '%PDF-';
}

/**
 * The attached file of a gift PDF, or nothing. Reads the PDF as Recolle
 * writes it; if an app re-saved it with compressed streams, they are inflated.
 */
export async function giftPayload(bytes: Uint8Array): Promise<Uint8Array | undefined> {
  if (!isPdf(bytes)) return undefined;
  // latin1 keeps one character per byte, so text positions are byte positions.
  const text = new TextDecoder('latin1').decode(bytes);
  for (let at = text.indexOf('/EmbeddedFile'); at >= 0; at = text.indexOf('/EmbeddedFile', at + 1)) {
    // Skip "/EmbeddedFiles" (the catalog's name tree).
    if (text[at + 13] === 's') continue;
    const start = text.lastIndexOf('<<', at);
    const streamAt = text.indexOf('stream', at);
    if (start < 0 || streamAt < 0) continue;
    const dict = text.slice(start, streamAt);
    const length = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict);
    if (!length) continue;
    let from = streamAt + 6;
    if (text[from] === '\r') from++;
    if (text[from] === '\n') from++;
    const data = bytes.subarray(from, from + Number(length[1]));
    if (!/\/FlateDecode/.test(dict)) return data;
    try {
      const inflated = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'));
      return new Uint8Array(await new Response(inflated).arrayBuffer());
    } catch {
      return undefined;
    }
  }
  return undefined;
}
