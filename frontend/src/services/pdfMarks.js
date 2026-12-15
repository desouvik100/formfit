import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

export async function markPdf(bytes, { text, signature, corner = 'right' }) {
  const doc = await PDFDocument.load(bytes);
  const pages = doc.getPages();
  if (!pages.length) throw new Error('This PDF has no pages.');
  if (signature) {
    const page = pages[pages.length - 1];
    if (page.getRotation().angle % 360) throw new Error('Choose a PDF with an upright last page.');
    const stamp = await doc.embedJpg(new Uint8Array(signature));
    const { x, y, width, height } = page.getCropBox();
    const fit = stamp.scaleToFit(width * 0.25, height * 0.12);
    page.drawImage(stamp, {
      ...fit,
      x: x + (corner === 'left' ? width * 0.06 : width * 0.94 - fit.width),
      y: y + height * 0.06,
    });
  } else {
    if (!/^[ -~]{1,60}$/.test(text || '') || !text.trim())
      throw new Error('Use 1–60 English letters, numbers or punctuation.');
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    for (const page of pages) {
      const { x, y, width, height } = page.getCropBox();
      const size = Math.min(56, (width * 0.8) / font.widthOfTextAtSize(text, 1), height * 0.12);
      const length = font.widthOfTextAtSize(text, size);
      const angle = Math.min(Math.PI / 6, Math.atan(height / width) * 0.7);
      page.drawText(text, {
        font,
        size,
        x: x + (width - length * Math.cos(angle)) / 2,
        y: y + (height - length * Math.sin(angle) - size) / 2,
        rotate: degrees((angle * 180) / Math.PI),
        opacity: 0.25,
        color: rgb(0.18, 0.18, 0.28),
      });
    }
  }
  return doc.save();
}
