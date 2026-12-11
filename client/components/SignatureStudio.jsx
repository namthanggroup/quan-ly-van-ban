import React, { useRef, useState, useEffect } from 'react';
import { Upload, PenTool, Eraser, Sparkles, CheckCircle2 } from 'lucide-react';

/**
 * Tightly crops transparent / blank space around visible signature strokes
 * so the signature sits centered and fills its placement box cleanly.
 */
function trimCanvasToInk(sourceCanvas, padding = 6) {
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
      if (a > 15 && brightness < 245) {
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
  const tCtx = trimmed.getContext('2d');
  tCtx.drawImage(sourceCanvas, x0, y0, cw, ch, 0, 0, cw, ch);
  return trimmed.toDataURL('image/png');
}

export default function SignatureStudio({ initialUrl = '', onChange }) {
  const [tab, setTab] = useState('upload'); // 'upload' | 'draw'
  const [previewUrl, setPreviewUrl] = useState(initialUrl);
  const [rawImageObj, setRawImageObj] = useState(null);
  const [removeWhiteBg, setRemoveWhiteBg] = useState(true);
  const [inkColor, setInkColor] = useState('#0e34a0');
  const [isDrawing, setIsDrawing] = useState(false);

  const canvasRef = useRef(null);
  const lastPosRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (initialUrl && !previewUrl) {
      setPreviewUrl(initialUrl);
    }
  }, [initialUrl, previewUrl]);

  useEffect(() => {
    if (!rawImageObj) return;
    const offscreen = document.createElement('canvas');
    const maxW = 600;
    const scale = rawImageObj.width > maxW ? maxW / rawImageObj.width : 1;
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
        if (brightness > 232) {
          d[i + 3] = 0;
        } else if (brightness > 200) {
          const factor = (232 - brightness) / 32;
          d[i + 3] = Math.round(d[i + 3] * factor);
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }

    const dataUrl = trimCanvasToInk(offscreen, 6);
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

  const getCanvasPoint = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches?.[0] || e.changedTouches?.[0];
    const clientX = touch ? touch.clientX : e.clientX;
    const clientY = touch ? touch.clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const startDraw = (e) => {
    if (e.cancelable) e.preventDefault();
    if (e.pointerId != null && e.currentTarget?.setPointerCapture) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore pointer capture error
      }
    }
    const pt = getCanvasPoint(e);
    lastPosRef.current = pt;
    setIsDrawing(true);
  };

  const moveDraw = (e) => {
    if (!isDrawing) return;
    if (e.cancelable) e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const pt = getCanvasPoint(e);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPosRef.current.x, lastPosRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPosRef.current = pt;
  };

  const endDraw = (e) => {
    if (!isDrawing) return;
    if (e?.pointerId != null && e.currentTarget?.releasePointerCapture) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    setIsDrawing(false);
    const canvas = canvasRef.current;
    if (canvas) {
      const dataUrl = trimCanvasToInk(canvas, 6);
      setPreviewUrl(dataUrl);
      if (onChange) onChange(dataUrl);
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setPreviewUrl('');
    if (onChange) onChange('');
  };

  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('upload')}
            className={`h-8 inline-flex items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition cursor-pointer ${
              tab === 'upload'
                ? 'bg-[#8BC34A] text-[#0F1F0E] border border-[#7CB342] shadow-2xs'
                : 'bg-white text-[#475569] border border-[#CBD5E1] hover:bg-[#F1F5F9]'
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            Tải ảnh chữ ký lên
          </button>
          <button
            type="button"
            onClick={() => setTab('draw')}
            className={`h-8 inline-flex items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition cursor-pointer ${
              tab === 'draw'
                ? 'bg-[#8BC34A] text-[#0F1F0E] border border-[#7CB342] shadow-2xs'
                : 'bg-white text-[#475569] border border-[#CBD5E1] hover:bg-[#F1F5F9]'
            }`}
          >
            <PenTool className="h-3.5 w-3.5" />
            Ký tay trực tiếp
          </button>
        </div>

        {previewUrl && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#2E7D32]">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Đã có mẫu chữ ký số
          </span>
        )}
      </div>

      {tab === 'upload' ? (
        <div className="mt-3 space-y-3">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#C5E1A5] bg-white px-4 py-5 text-center transition hover:border-[#8BC34A] hover:bg-[#F1F8E9]/40">
            <Upload className="mb-1.5 h-6 w-6 text-[#2E7D32]" />
            <span className="text-sm font-semibold text-[#0F172A]">
              Chọn tệp hình chữ ký (PNG, JPG, WEBP)
            </span>
            <span className="mt-0.5 text-xs text-[#64748B]">
              Hỗ trợ ảnh chụp chữ ký trên giấy trắng hoặc ảnh nền trong suốt
            </span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileSelect}
              className="hidden"
            />
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#1F2937]">
            <input
              type="checkbox"
              checked={removeWhiteBg}
              onChange={(e) => setRemoveWhiteBg(e.target.checked)}
              className="h-4 w-4 rounded border-[#CBD5E1] accent-[#2E7D32]"
            />
            <Sparkles className="h-3.5 w-3.5 text-[#2E7D32]" />
            Tự động lọc tách nền trắng sang trong suốt khi chèn lên văn bản PDF
          </label>
        </div>
      ) : (
        <div className="mt-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[#475569]">
              <span>Màu mực ký:</span>
              {[
                { color: '#0e34a0', label: 'Xanh bút ký' },
                { color: '#b91c1c', label: 'Đỏ' },
                { color: '#0f172a', label: 'Đen' },
              ].map((item) => (
                <button
                  key={item.color}
                  type="button"
                  onClick={() => setInkColor(item.color)}
                  className={`flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    inkColor === item.color
                      ? 'border-[#8BC34A] bg-[#F1F8E9] text-[#0F1F0E] font-semibold'
                      : 'border-[#CBD5E1] bg-white text-[#475569]'
                  }`}
                >
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  {item.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={clearCanvas}
              className="h-8 inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
            >
              <Eraser className="h-3.5 w-3.5" />
              Xóa ký lại
            </button>
          </div>

          <div className="overflow-hidden rounded-lg border border-[#CBD5E1] sig-checkerboard touch-none">
            <canvas
              ref={canvasRef}
              width={560}
              height={200}
              onPointerDown={startDraw}
              onPointerMove={moveDraw}
              onPointerUp={endDraw}
              onPointerCancel={endDraw}
              className="h-44 sm:h-36 w-full cursor-crosshair touch-none select-none"
            />
          </div>
        </div>
      )}

      {previewUrl && (
        <div className="mt-3 rounded-lg border border-[#E2E8F0] bg-white p-2.5">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Xem trước chữ ký hiển thị trên văn bản:
          </p>
          <div className="flex h-24 items-center justify-center rounded-md border border-dashed border-[#CBD5E1] sig-checkerboard p-2">
            <img
              src={previewUrl}
              alt="Signature Preview"
              className="max-h-20 max-w-full object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
