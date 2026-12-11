import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { trimPngBuffer } from './pngTrim.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BUNDLED_FONTS_DIR = path.join(__dirname, 'fonts');

function findSystemFont(candidates) {
  const searchDirs = [
    BUNDLED_FONTS_DIR,
    process.env.WINDIR ? path.join(process.env.WINDIR, 'Fonts') : 'C:\\Windows\\Fonts',
    '/usr/share/fonts/truetype/msttcorefonts',
    '/usr/share/fonts/truetype/liberation',
    '/usr/share/fonts/truetype/dejavu',
    '/usr/share/fonts/liberation',
    '/usr/share/fonts/dejavu',
  ];
  for (const dir of searchDirs) {
    for (const name of candidates) {
      const full = path.join(dir, name);
      if (fs.existsSync(full)) {
        return fs.readFileSync(full);
      }
    }
  }
  return null;
}

const regularFontBytes = findSystemFont([
  'times.ttf',
  'arial.ttf',
  'segoeui.ttf',
  'LiberationSerif-Regular.ttf',
  'DejaVuSans.ttf',
]);
const boldFontBytes = findSystemFont([
  'timesbd.ttf',
  'arialbd.ttf',
  'segoeuib.ttf',
  'LiberationSerif-Bold.ttf',
  'DejaVuSans-Bold.ttf',
]);
const italicFontBytes = findSystemFont([
  'timesi.ttf',
  'ariali.ttf',
  'segoeuii.ttf',
  'LiberationSerif-Italic.ttf',
  'DejaVuSans-Oblique.ttf',
]);

async function loadFonts(pdfDoc) {
  pdfDoc.registerFontkit(fontkit);
  const regular = regularFontBytes
    ? await pdfDoc.embedFont(regularFontBytes, { subset: true })
    : await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = boldFontBytes
    ? await pdfDoc.embedFont(boldFontBytes, { subset: true })
    : regular;
  const italic = italicFontBytes
    ? await pdfDoc.embedFont(italicFontBytes, { subset: true })
    : regular;
  return { regular, bold, italic };
}

function wrapText(text, font, fontSize, maxWidth) {
  const paragraphs = String(text || '').split(/\r?\n/);
  const lines = [];
  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let currentLine = '';
    for (const word of words) {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      const width = font.widthOfTextAtSize(testLine, fontSize);
      if (width <= maxWidth || !currentLine) {
        currentLine = testLine;
      } else {
        lines.push(currentLine);
        currentLine = word;
      }
    }
    if (currentLine) lines.push(currentLine);
  }
  return lines;
}

/**
 * Stamps a user's signature image + signer metadata onto an existing PDF.
 * Coordinates use top-left percentages (0..1) relative to page dimensions.
 */
export async function stampSignatureOnPdf({
  inputPdfPath,
  outputPdfPath,
  signatureImagePath,
  signerName,
  signerTitle,
  signedAtText,
  placement = {},
  docNumberStamp = null,
  publishStamp = null,
  skipSignature = false,
  isSeal = false,
}) {
  const existingPdfBytes = fs.readFileSync(inputPdfPath);
  const pdfDoc = await PDFDocument.load(existingPdfBytes);

  const pages = pdfDoc.getPages();
  const totalPages = pages.length;
  const pageIndex = Math.min(
    Math.max((Number(placement.page) || totalPages) - 1, 0),
    totalPages - 1
  );
  const page = pages[pageIndex];
  const { width: pageWidth, height: pageHeight } = page.getSize();

  // Optional: Stamp auto-generated doc_number onto Page 1 ONLY if requested (with subset font)
  if (docNumberStamp && docNumberStamp.enabled && docNumberStamp.docNumber) {
    const firstPage = pages[0];
    const fpSize = firstPage.getSize();
    const dxPct = Number(docNumberStamp.xPct ?? 0.08);
    const dyPct = Number(docNumberStamp.yPct ?? 0.115);
    const text = String(docNumberStamp.docNumber);
    const isAsciiOnly = /^[\x20-\x7E]+$/.test(text);
    let stampFont;
    if (isAsciiOnly) {
      stampFont = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
    } else if (boldFontBytes) {
      pdfDoc.registerFontkit(fontkit);
      stampFont = await pdfDoc.embedFont(boldFontBytes, { subset: true });
    } else {
      stampFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    }
    const pdfX = dxPct * fpSize.width;
    const pdfY = fpSize.height - dyPct * fpSize.height - 11;
    firstPage.drawText(text, {
      x: pdfX,
      y: pdfY,
      size: 11,
      font: stampFont,
      color: rgb(0.08, 0.15, 0.45),
    });
  }

  const wPct = Math.min(Math.max(Number(placement.wPct ?? 0.12), 0.025), 0.6);
  const hPct = Math.min(Math.max(Number(placement.hPct ?? 0.052), 0.018), 0.4);
  const xPct = Math.min(Math.max(Number(placement.xPct ?? 0.62), 0.0), 1 - wPct);
  const yPct = Math.min(Math.max(Number(placement.yPct ?? 0.72), 0.0), 1 - hPct);

  const boxW = wPct * pageWidth;
  const boxH = hPct * pageHeight;
  const boxX = xPct * pageWidth;
  const boxY = pageHeight - (yPct + hPct) * pageHeight;

  // Embed signature image only (no name, no title, no timestamp, no seal)
  if (!skipSignature && signatureImagePath && fs.existsSync(signatureImagePath)) {
    const rawSigBytes = fs.readFileSync(signatureImagePath);
    const ext = path.extname(signatureImagePath).toLowerCase();
    let embeddedImg;
    if (ext === '.jpg' || ext === '.jpeg') {
      embeddedImg = await pdfDoc.embedJpg(rawSigBytes);
    } else {
      const cleanPngBytes = trimPngBuffer(rawSigBytes, 4);
      embeddedImg = await pdfDoc.embedPng(cleanPngBytes);
    }

    const imgDims = embeddedImg.scale(1);
    const scale = Math.min(boxW / imgDims.width, boxH / imgDims.height);
    const drawW = imgDims.width * scale;
    const drawH = imgDims.height * scale;
    const drawX = boxX + (boxW - drawW) / 2;
    const drawY = boxY + (boxH - drawH) / 2;

    page.drawImage(embeddedImg, {
      x: drawX,
      y: drawY,
      width: drawW,
      height: drawH,
      opacity: isSeal ? 0.9 : 1,
    });
  }

  const outBytes = await pdfDoc.save();
  fs.writeFileSync(outputPdfPath, outBytes);
  return outputPdfPath;
}

/**
 * Generates a clean, formal Vietnamese administrative A4 PDF document
 * following Nam Thắng Group standard layout.
 */
export async function generateOfficialPdf({
  outputPdfPath,
  companyName,
  docNumber,
  docTypeName,
  locationDateText,
  title,
  content,
  recipients = [
    'Như trên;',
    'Ban Giám đốc / HĐQT (để báo cáo);',
    'Các phòng ban liên quan (để thực hiện);',
    'Lưu: VT, HCNS.',
  ],
  includeChairmanSlot = false,
}) {
  const pdfDoc = await PDFDocument.create();
  const { regular, bold, italic } = await loadFonts(pdfDoc);

  const pageWidth = 595.28; // A4 width pt
  const pageHeight = 841.89; // A4 height pt
  const marginX = 52;
  const contentWidth = pageWidth - marginX * 2;

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - 48;

  // Header Left: Company & Group
  const groupText = 'TẬP ĐOÀN NAM THẮNG GROUP';
  const leftColWidth = 235;
  const groupW = regular.widthOfTextAtSize(groupText, 9.5);
  page.drawText(groupText, {
    x: marginX + Math.max(0, (leftColWidth - groupW) / 2),
    y: cursorY,
    size: 9.5,
    font: regular,
    color: rgb(0.15, 0.15, 0.15),
  });

  // Header Right: Quốc hiệu Tiêu ngữ
  const qh = 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM';
  const tn = 'Độc lập - Tự do - Hạnh phúc';
  const rightColX = 305;
  const rightColW = pageWidth - rightColX - marginX + 10;
  const qhW = bold.widthOfTextAtSize(qh, 10.5);
  page.drawText(qh, {
    x: rightColX + Math.max(0, (rightColW - qhW) / 2),
    y: cursorY,
    size: 10.5,
    font: bold,
    color: rgb(0, 0, 0),
  });

  // Company Name (may wrap to 2 lines)
  const compLines = wrapText(companyName.toUpperCase(), bold, 10, leftColWidth);
  let leftY = cursorY - 14;
  for (const cl of compLines) {
    const clW = bold.widthOfTextAtSize(cl, 10);
    page.drawText(cl, {
      x: marginX + Math.max(0, (leftColWidth - clW) / 2),
      y: leftY,
      size: 10,
      font: bold,
      color: rgb(0.05, 0.12, 0.35),
    });
    leftY -= 13;
  }
  // Underline under company name
  page.drawLine({
    start: { x: marginX + 65, y: leftY + 8 },
    end: { x: marginX + leftColWidth - 65, y: leftY + 8 },
    thickness: 0.75,
    color: rgb(0.2, 0.2, 0.2),
  });

  // Tiêu ngữ
  const tnW = bold.widthOfTextAtSize(tn, 10.5);
  page.drawText(tn, {
    x: rightColX + Math.max(0, (rightColW - tnW) / 2),
    y: cursorY - 15,
    size: 10.5,
    font: bold,
    color: rgb(0, 0, 0),
  });
  page.drawLine({
    start: { x: rightColX + 52, y: cursorY - 20 },
    end: { x: rightColX + rightColW - 52, y: cursorY - 20 },
    thickness: 0.85,
    color: rgb(0, 0, 0),
  });

  cursorY = Math.min(leftY, cursorY - 26) - 10;

  // Số hiệu & Ngày tháng
  const soText = `Số: ${docNumber}`;
  const soW = regular.widthOfTextAtSize(soText, 10.5);
  page.drawText(soText, {
    x: marginX + Math.max(0, (leftColWidth - soW) / 2),
    y: cursorY,
    size: 10.5,
    font: regular,
    color: rgb(0.08, 0.15, 0.42),
  });

  const now = new Date();
  const dateLabel =
    locationDateText ||
    `Ngày ${String(now.getDate()).padStart(2, '0')} tháng ${String(now.getMonth() + 1).padStart(2, '0')} năm ${now.getFullYear()}`;
  const dateW = italic.widthOfTextAtSize(dateLabel, 10.5);
  page.drawText(dateLabel, {
    x: rightColX + Math.max(0, (rightColW - dateW) / 2),
    y: cursorY,
    size: 10.5,
    font: italic,
    color: rgb(0.15, 0.15, 0.15),
  });

  cursorY -= 34;

  // Tên loại văn bản & Trích yếu
  const upperType = (docTypeName || 'VĂN BẢN').toUpperCase();
  const typeW = bold.widthOfTextAtSize(upperType, 14);
  page.drawText(upperType, {
    x: (pageWidth - typeW) / 2,
    y: cursorY,
    size: 14,
    font: bold,
    color: rgb(0, 0, 0),
  });
  cursorY -= 18;

  const titleLines = wrapText(title, bold, 11.5, contentWidth - 40);
  for (const tl of titleLines) {
    const tlW = bold.widthOfTextAtSize(tl, 11.5);
    page.drawText(tl, {
      x: (pageWidth - tlW) / 2,
      y: cursorY,
      size: 11.5,
      font: bold,
      color: rgb(0.1, 0.1, 0.1),
    });
    cursorY -= 15;
  }

  page.drawLine({
    start: { x: pageWidth / 2 - 55, y: cursorY + 6 },
    end: { x: pageWidth / 2 + 55, y: cursorY + 6 },
    thickness: 0.7,
    color: rgb(0.3, 0.3, 0.3),
  });

  cursorY -= 22;

  // Nội dung chính
  const bodyLines = wrapText(content, regular, 11.5, contentWidth);
  for (const line of bodyLines) {
    if (cursorY < 230) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      cursorY = pageHeight - 56;
    }
    if (!line) {
      cursorY -= 8;
      continue;
    }
    const isHeading = /^(Điều\s+\d+|I+\.|[0-9]+\.\s+[A-ZĐÁÀẢÃẠĂẮẰẲẴẶÂẤẦẨẪẬÉÈẺẼẸÊẾỀỂỄỆ])/.test(line.trim());
    page.drawText(line, {
      x: marginX,
      y: cursorY,
      size: 11.5,
      font: isHeading ? bold : regular,
      color: rgb(0.05, 0.05, 0.05),
    });
    cursorY -= 17;
  }

  cursorY -= 18;
  if (cursorY < 210) {
    page = pdfDoc.addPage([pageWidth, pageHeight]);
    cursorY = pageHeight - 70;
  }

  // Nơi nhận (góc trái)
  page.drawText('Nơi nhận:', {
    x: marginX,
    y: cursorY,
    size: 9.5,
    font: bold,
    color: rgb(0, 0, 0),
  });
  let rcY = cursorY - 13;
  for (const r of recipients) {
    page.drawText(`- ${r}`, {
      x: marginX + 4,
      y: rcY,
      size: 8.8,
      font: italic,
      color: rgb(0.2, 0.2, 0.2),
    });
    rcY -= 11.5;
  }

  // Khung chữ ký các cấp ở phần chân văn bản
  const sigTopY = cursorY - 82;
  const cols = includeChairmanSlot
    ? [
        { label: 'NGƯỜI LẬP VĂN BẢN', x: 52, w: 115 },
        { label: 'TRƯỞNG PHÒNG / BỘ PHẬN', x: 178, w: 130 },
        { label: 'GIÁM ĐỐC CHI NHÁNH', x: 318, w: 115 },
        { label: 'CHỦ TỊCH TẬP ĐOÀN', x: 440, w: 110 },
      ]
    : [
        { label: 'NGƯỜI LẬP VĂN BẢN', x: 58, w: 135 },
        { label: 'TRƯỞNG PHÒNG / BỘ PHẬN', x: 220, w: 155 },
        { label: 'BAN GIÁM ĐỐC / LÃNH ĐẠO', x: 398, w: 145 },
      ];

  for (const col of cols) {
    const lw = bold.widthOfTextAtSize(col.label, 8.5);
    page.drawText(col.label, {
      x: col.x + Math.max(0, (col.w - lw) / 2),
      y: sigTopY,
      size: 8.5,
      font: bold,
      color: rgb(0.12, 0.16, 0.28),
    });
    const sub = '(Ký, ghi rõ họ tên)';
    const sw = italic.widthOfTextAtSize(sub, 7.8);
    page.drawText(sub, {
      x: col.x + Math.max(0, (col.w - sw) / 2),
      y: sigTopY - 11,
      size: 7.8,
      font: italic,
      color: rgb(0.4, 0.4, 0.4),
    });
  }

  const bytes = await pdfDoc.save();
  fs.writeFileSync(outputPdfPath, bytes);
  return outputPdfPath;
}
