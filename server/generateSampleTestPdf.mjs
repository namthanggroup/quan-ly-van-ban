import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

const winFonts = process.env.WINDIR ? path.join(process.env.WINDIR, 'Fonts') : 'C:\\Windows\\Fonts';
const regularBytes = fs.readFileSync(path.join(winFonts, 'times.ttf'));
const boldBytes = fs.readFileSync(path.join(winFonts, 'timesbd.ttf'));
const italicBytes = fs.readFileSync(path.join(winFonts, 'timesi.ttf'));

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

(async () => {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);

  const regular = await pdfDoc.embedFont(regularBytes, { subset: true });
  const bold = await pdfDoc.embedFont(boldBytes, { subset: true });
  const italic = await pdfDoc.embedFont(italicBytes, { subset: true });

  const pageWidth = 595.28; // A4
  const pageHeight = 841.89;
  const marginX = 48;
  const contentWidth = pageWidth - marginX * 2;

  const page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - 44;

  // Header Left
  const leftColW = 215;
  const orgTop = 'TẬP ĐOÀN NAM THẮNG';
  const orgTopW = bold.widthOfTextAtSize(orgTop, 11);
  page.drawText(orgTop, {
    x: marginX + (leftColW - orgTopW) / 2,
    y,
    size: 11,
    font: bold,
    color: rgb(0.05, 0.12, 0.35),
  });

  const orgSub = 'BAN ĐIỀU HÀNH & HÀNH CHÍNH';
  const orgSubW = regular.widthOfTextAtSize(orgSub, 9.5);
  page.drawText(orgSub, {
    x: marginX + (leftColW - orgSubW) / 2,
    y: y - 14,
    size: 9.5,
    font: regular,
    color: rgb(0.15, 0.15, 0.15),
  });

  page.drawLine({
    start: { x: marginX + 52, y: y - 19 },
    end: { x: marginX + leftColW - 52, y: y - 19 },
    thickness: 0.75,
    color: rgb(0.2, 0.2, 0.2),
  });

  // Header Right: Quốc hiệu - Tiêu ngữ
  const rightColX = 285;
  const rightColW = pageWidth - rightColX - marginX;
  const qh = 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM';
  const qhW = bold.widthOfTextAtSize(qh, 10.5);
  page.drawText(qh, {
    x: rightColX + (rightColW - qhW) / 2,
    y,
    size: 10.5,
    font: bold,
    color: rgb(0, 0, 0),
  });

  const tn = 'Độc lập - Tự do - Hạnh phúc';
  const tnW = bold.widthOfTextAtSize(tn, 10.5);
  page.drawText(tn, {
    x: rightColX + (rightColW - tnW) / 2,
    y: y - 14,
    size: 10.5,
    font: bold,
    color: rgb(0, 0, 0),
  });

  page.drawLine({
    start: { x: rightColX + 58, y: y - 19 },
    end: { x: rightColX + rightColW - 58, y: y - 19 },
    thickness: 0.85,
    color: rgb(0, 0, 0),
  });

  // Số hiệu (để trống phần mã để test kéo thả nhãn số tự động) & Ngày tháng
  y -= 36;
  page.drawText('Số:', {
    x: marginX + 26,
    y,
    size: 10.5,
    font: regular,
    color: rgb(0.1, 0.1, 0.1),
  });

  const dateStr = 'Rạch Giá, ngày 04 tháng 12 năm 2026';
  const dateW = italic.widthOfTextAtSize(dateStr, 10.5);
  page.drawText(dateStr, {
    x: rightColX + (rightColW - dateW) / 2,
    y,
    size: 10.5,
    font: italic,
    color: rgb(0.15, 0.15, 0.15),
  });

  // Document Title
  y -= 32;
  const docTitle = 'THÔNG BÁO';
  const dtW = bold.widthOfTextAtSize(docTitle, 15);
  page.drawText(docTitle, {
    x: (pageWidth - dtW) / 2,
    y,
    size: 15,
    font: bold,
    color: rgb(0, 0, 0),
  });

  y -= 17;
  const sub1 = 'V/v chính thức triển khai sử dụng Phần mềm Ban hành & Trình ký Văn bản số';
  const sub1W = bold.widthOfTextAtSize(sub1, 11);
  page.drawText(sub1, {
    x: (pageWidth - sub1W) / 2,
    y,
    size: 11,
    font: bold,
    color: rgb(0.1, 0.1, 0.1),
  });

  y -= 15;
  const sub2 = 'trên toàn Tập đoàn Nam Thắng kể từ ngày 10/12/2026';
  const sub2W = bold.widthOfTextAtSize(sub2, 11);
  page.drawText(sub2, {
    x: (pageWidth - sub2W) / 2,
    y,
    size: 11,
    font: bold,
    color: rgb(0.1, 0.1, 0.1),
  });

  page.drawLine({
    start: { x: pageWidth / 2 - 60, y: y - 6 },
    end: { x: pageWidth / 2 + 60, y: y - 6 },
    thickness: 0.7,
    color: rgb(0.3, 0.3, 0.3),
  });

  // Body Content
  y -= 24;
  const kg = 'Kính gửi: Toàn thể Ban Giám đốc, Trưởng các Phòng/Ban và Cán bộ Nhân viên Tập đoàn Nam Thắng.';
  page.drawText(kg, {
    x: marginX,
    y,
    size: 10.8,
    font: bold,
    color: rgb(0.05, 0.05, 0.05),
  });

  y -= 18;
  const paragraphs = [
    {
      boldHeading: false,
      text: 'Nhằm đẩy mạnh chuyển đổi số trong công tác điều hành, chuẩn hóa quy trình cấp số hiệu tự động và phê duyệt chữ ký điện tử đa công ty, Tập đoàn Nam Thắng thông báo triển khai áp dụng Hệ thống Ban hành & Trình ký Văn bản số (Nam Thắng eOffice) với các nội dung cụ thể như sau:',
    },
    {
      boldHeading: true,
      text: '1. Thời gian và phạm vi áp dụng chính thức:',
    },
    {
      boldHeading: false,
      text: '- Thời gian áp dụng: Bắt đầu từ ngày 10/12/2026 trên toàn Tập đoàn và các Công ty/Chi nhánh thành viên.\n- Toàn bộ Công văn, Thông báo, Quyết định, Tờ trình nội bộ thực hiện đăng tải, cấp số tự động và trình ký trực tuyến trên phần mềm thay cho luân chuyển bản giấy truyền thống.',
    },
    {
      boldHeading: true,
      text: '2. Quy trình ký duyệt và đầu mối chịu trách nhiệm triển khai:',
    },
    {
      boldHeading: false,
      text: '- Văn bản được bộ phận Nhân sự / Văn thư khởi tạo và chuyển ký tuần tự theo đúng cấp thẩm quyền từ thấp đến cao (Trưởng phòng -> Phó Giám đốc -> Giám đốc -> Chủ tịch Tập đoàn); hoàn tất đủ chữ ký hệ thống mới chính thức ban hành.\n- Phân công đầu mối phối hợp kiểm soát và phê duyệt vận hành gồm: Nhân viên Nhân sự (Mai Ngọc Tú Tú), Trưởng phòng CNTT (Mai Nhựt Trường), Kế toán trưởng (Phan Thị Huỳnh Nhung), Phó Giám đốc (Hoàng Thế Linh), Giám đốc (Vũ Thanh Tuấn) dưới sự chỉ đạo phê duyệt của Chủ tịch Tập đoàn (Trần Bá Thắng).',
    },
    {
      boldHeading: true,
      text: '3. Tổ chức thực hiện:',
    },
    {
      boldHeading: false,
      text: '- Phòng Công nghệ thông tin cấp tài khoản, hướng dẫn tạo mẫu chữ ký cá nhân và hỗ trợ kỹ thuật trước ngày 10/12/2026. Đề nghị các Đơn vị, Phòng/Ban nghiêm túc phối hợp thực hiện./.',
    },
  ];

  for (const block of paragraphs) {
    const fontToUse = block.boldHeading ? bold : regular;
    const lines = wrapText(block.text, fontToUse, 10.6, contentWidth);
    for (const ln of lines) {
      page.drawText(ln, {
        x: marginX,
        y,
        size: 10.6,
        font: fontToUse,
        color: rgb(0.06, 0.06, 0.06),
      });
      y -= 14.5;
    }
    y -= 3;
  }

  // 6-slot signature matrix (no border boxes, pre-filled signer names below blank signature space)
  const row1TopY = 290;
  const row2TopY = 152;
  const colW = 158;
  const cols = [
    marginX,
    marginX + 170,
    marginX + 340,
  ];

  const row1Slots = [
    { title: 'NHÂN VIÊN NHÂN SỰ', name: 'Mai Ngọc Tú Tú' },
    { title: 'TRƯỞNG PHÒNG CNTT', name: 'Mai Nhựt Trường' },
    { title: 'KẾ TOÁN TRƯỞNG', name: 'Phan Thị Huỳnh Nhung' },
  ];

  const row2Slots = [
    { title: 'PHÓ GIÁM ĐỐC', name: 'Hoàng Thế Linh' },
    { title: 'GIÁM ĐỐC', name: 'Vũ Thanh Tuấn' },
    { title: 'CHỦ TỊCH TẬP ĐOÀN', name: 'Trần Bá Thắng' },
  ];

  const drawSignatureRow = (slots, topY) => {
    slots.forEach((slot, idx) => {
      const cx = cols[idx];
      const tw = bold.widthOfTextAtSize(slot.title, 10);
      page.drawText(slot.title, {
        x: cx + (colW - tw) / 2,
        y: topY,
        size: 10,
        font: bold,
        color: rgb(0, 0, 0),
      });

      const nw = bold.widthOfTextAtSize(slot.name, 10.5);
      page.drawText(slot.name, {
        x: cx + (colW - nw) / 2,
        y: topY - 76,
        size: 10.5,
        font: bold,
        color: rgb(0, 0, 0),
      });
    });
  };

  drawSignatureRow(row1Slots, row1TopY);
  drawSignatureRow(row2Slots, row2TopY);

  const outPathNew = 'C:\\Users\\Admin\\Desktop\\App-NamThangoffice\\Thong_Bao_Trien_Khai_App_10_12_2026.pdf';
  const outPathOld = 'C:\\Users\\Admin\\Desktop\\App-NamThangoffice\\Thong_Bao_Su_Dung_App_10_12_2026.pdf';
  const pdfBytes = await pdfDoc.save();
  fs.writeFileSync(outPathNew, pdfBytes);
  try {
    fs.writeFileSync(outPathOld, pdfBytes);
  } catch {}
  console.log('Saved sample PDF to:', outPathNew);
})();
