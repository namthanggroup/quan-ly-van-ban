import React, { useState, useEffect } from 'react';
import { Upload, Sparkles, CheckCircle2, Trash2, Stamp } from 'lucide-react';

function trimCanvasToInk(sourceCanvas, padding = 4) {
  if (!sourceCanvas || !sourceCanvas.width || !sourceCanvas.height) return '';
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const ctx = sourceCanvas.getContext('2d');
  const { data } = ctx.getImageData(0, 0, w, h);

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const a = data[idx + 3];
      const brightness = (data[idx] * 299 + data[idx + 1] * 587 + data[idx + 2] * 114) / 1000;
      if (a > 15 && brightness < 246) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return sourceCanvas.toDataURL('image/png');
  }

  const x0 = Math.max(0, minX - padding);
  const y0 = Math.max(0, minY - padding);
  const x1 = Math.min(w - 1, maxX + padding);
  const y1 = Math.min(h - 1, maxY + padding);
  const cw = x1 - x0 + 1;
  const ch = y1 - y0 + 1;

  const trimmed = document.createElement('canvas');
  trimmed.width = cw;
  trimmed.height = ch;
  trimmed.getContext('2d').drawImage(sourceCanvas, x0, y0, cw, ch, 0, 0, cw, ch);
  return trimmed.toDataURL('image/png');
}

export default function SealStudio({ initialUrl = '', onChange }) {
  const [previewUrl, setPreviewUrl] = useState(initialUrl || '');
  const [rawImageObj, setRawImageObj] = useState(null);
  const [removeWhiteBg, setRemoveWhiteBg] = useState(true);

  useEffect(() => {
    setPreviewUrl(initialUrl || '');
    setRawImageObj(null);
  }, [initialUrl]);

  useEffect(() => {
    if (!rawImageObj) return;
    const offscreen = document.createElement('canvas');
    const maxDim = 640;
    const scale =
      Math.max(rawImageObj.width, rawImageObj.height) > maxDim
        ? maxDim / Math.max(rawImageObj.width, rawImageObj.height)
        : 1;
    offscreen.width = Math.max(1, Math.round(rawImageObj.width * scale));
    offscreen.height = Math.max(1, Math.round(rawImageObj.height * scale));
    const ctx = offscreen.getContext('2d');
    ctx.drawImage(rawImageObj, 0, 0, offscreen.width, offscreen.height);

    if (removeWhiteBg) {
      const imgData = ctx.getImageData(0, 0, offscreen.width, offscreen.height);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        const brightness = (r * 299 + g * 587 + b * 114) / 1000;
        // Preserve red stamp ink (high R relative to G/B) even on lighter scan pixels
        const redness = r - Math.max(g, b);
        if (brightness > 236 && redness < 22) {
          d[i + 3] = 0;
        } else if (brightness > 205 && redness < 35) {
          const factor = Math.max(0, Math.min(1, (238 - brightness) / 33));
          d[i + 3] = Math.round(d[i + 3] * factor);
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }

    const dataUrl = trimCanvasToInk(offscreen, 4);
    setPreviewUrl(dataUrl);
    if (onChange) onChange(dataUrl);
  }, [rawImageObj, removeWhiteBg, onChange]);

  const handleFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => setRawImageObj(img);
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  };

  const handleClear = () => {
    setRawImageObj(null);
    setPreviewUrl('');
    if (onChange) onChange('__REMOVE__');
  };

  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
          <Stamp className="w-4 h-4 text-[#DC2626]" />
          <span>Mẫu Mộc tròn pháp nhân của Công ty / Chi nhánh</span>
        </div>

        {previewUrl && (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#2E7D32]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Đã có mẫu mộc tròn</span>
            </span>
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-white hover:bg-[#FEE2E2] px-2 py-0.5 text-[11px] font-semibold text-[#B91C1C] cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Xóa mộc</span>
            </button>
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-12 items-center">
        <div className="sm:col-span-7 space-y-2">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#FECACA] bg-white px-4 py-4 text-center transition hover:border-[#DC2626] hover:bg-[#FEF2F2]/40">
            <Upload className="mb-1.5 h-5 w-5 text-[#DC2626]" />
            <span className="text-xs font-semibold text-[#0F172A]">
              {previewUrl ? 'Tải ảnh Mộc tròn khác lên thay thế' : 'Chọn tệp hình Mộc tròn (PNG, JPG, WEBP)'}
            </span>
            <span className="mt-0.5 text-[11px] text-[#64748B]">
              Hỗ trợ ảnh mộc đỏ nền trong suốt hoặc ảnh scan dấu mộc trên giấy trắng
            </span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileSelect}
              className="hidden"
            />
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] font-medium text-[#1F2937]">
            <input
              type="checkbox"
              checked={removeWhiteBg}
              onChange={(e) => setRemoveWhiteBg(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2E7D32]"
            />
            <Sparkles className="h-3.5 w-3.5 text-[#2E7D32] shrink-0" />
            <span>Tự động tách nền trắng sang trong suốt (đóng đè lên chữ ký không che nét ký)</span>
          </label>
        </div>

        <div className="sm:col-span-5">
          <div className="flex h-32 flex-col items-center justify-center rounded-lg border border-dashed border-[#CBD5E1] bg-white sig-checkerboard p-2">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Mộc tròn công ty"
                className="h-24 w-24 object-contain"
              />
            ) : (
              <span className="text-[11px] text-[#94A3B8] text-center px-2">
                Chưa khai báo mẫu Mộc tròn cho đơn vị này
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
