import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Download,
  ExternalLink,
  Move,
  FileText,
  Maximize2,
} from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export default function PdfSignatureCanvas({
  pdfUrl,
  interactive = false,
  overlayMode = 'signature',
  signatureImage = '',
  signerName = '',
  signerTitle = '',
  placement,
  onPlacementChange,
  docNumberStamp = null,
  onDocNumberStampChange = null,
}) {
  const isSealMode = overlayMode === 'seal';
  const cleanFilePath = String(pdfUrl || '').split('?')[0].split('#')[0].toLowerCase();
  const officeExtMatch = cleanFilePath.match(/\.(docx|doc|pptx|ppt|xlsx|xls)$/);
  const officeExt = officeExtMatch ? officeExtMatch[1].toUpperCase() : '';
  const isOfficeAttachment = Boolean(officeExt);
  const officeTypeLabel =
    officeExt === 'DOCX' || officeExt === 'DOC'
      ? `Tệp Microsoft Word (.${officeExt})`
      : officeExt === 'PPTX' || officeExt === 'PPT'
        ? `Tệp trình chiếu PowerPoint (.${officeExt})`
        : officeExt === 'XLSX' || officeExt === 'XLS'
          ? `Tệp bảng tính Excel (.${officeExt})`
          : `Tệp tài liệu (.${officeExt})`;

  const [pdfDoc, setPdfDoc] = useState(null);
  const [numPages, setNumPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [scale, setScale] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 0.6 : 1.15
  );
  const [autoFit, setAutoFit] = useState(true);
  const [pageBaseWidth, setPageBaseWidth] = useState(595.28);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [renderError, setRenderError] = useState('');
  const [displaySigUrl, setDisplaySigUrl] = useState('');

  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const viewportWrapRef = useRef(null);
  const dragStateRef = useRef(null);

  // Auto-crop blank/transparent borders from signatureImage so ink sits centered & snug
  useEffect(() => {
    if (!signatureImage) {
      setDisplaySigUrl('');
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          setDisplaySigUrl(signatureImage);
          return;
        }
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const ctx = off.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const { data } = ctx.getImageData(0, 0, w, h);
        let minX = w, minY = h, maxX = -1, maxY = -1;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            const a = data[idx + 3];
            const br = (data[idx] * 299 + data[idx + 1] * 587 + data[idx + 2] * 114) / 1000;
            if (a > 15 && br < 245) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX >= minX && maxY >= minY) {
          const pad = 4;
          const x0 = Math.max(0, minX - pad);
          const y0 = Math.max(0, minY - pad);
          const cw = Math.min(w - 1, maxX + pad) - x0 + 1;
          const ch = Math.min(h - 1, maxY + pad) - y0 + 1;
          const out = document.createElement('canvas');
          out.width = cw;
          out.height = ch;
          out.getContext('2d').drawImage(off, x0, y0, cw, ch, 0, 0, cw, ch);
          setDisplaySigUrl(out.toDataURL('image/png'));
          return;
        }
      } catch {}
      setDisplaySigUrl(signatureImage);
    };
    img.onerror = () => {
      if (!cancelled) setDisplaySigUrl(signatureImage);
    };
    const sep = signatureImage.startsWith('data:')
      ? ''
      : (signatureImage.includes('?') ? '&' : '?') + 'crop=1';
    img.src = signatureImage + sep;
    return () => {
      cancelled = true;
    };
  }, [signatureImage]);

  useEffect(() => {
    if (!pdfUrl) return;
    if (isOfficeAttachment) {
      setPdfDoc(null);
      setLoadingPdf(false);
      setRenderError('');
      return;
    }
    let cancelled = false;
    setLoadingPdf(true);
    setRenderError('');

    const loadingTask = pdfjsLib.getDocument(pdfUrl);
    loadingTask.promise
      .then((loaded) => {
        if (cancelled) return;
        setPdfDoc(loaded);
        setNumPages(loaded.numPages);
        const targetPage = Math.min(Math.max(placement?.page || 1, 1), loaded.numPages);
        setCurrentPage(targetPage);
      })
      .catch((err) => {
        console.error('PDF load error:', err);
        if (!cancelled) setRenderError('Không thể hiển thị trực tiếp PDF, vui lòng mở tab mới.');
      })
      .finally(() => {
        if (!cancelled) setLoadingPdf(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pdfUrl]);

  const fitToContainerWidth = useCallback(
    (baseW = pageBaseWidth) => {
      const wrap = viewportWrapRef.current;
      if (!wrap || !baseW) return;
      const isSmallScreen = typeof window !== 'undefined' && window.innerWidth < 640;
      const pad = isSmallScreen ? 14 : 32;
      const availW = Math.max(240, wrap.clientWidth - pad);
      const maxScale = isSmallScreen ? 1.05 : 1.18;
      const nextScale = Math.min(Math.max(Number((availW / baseW).toFixed(3)), 0.36), maxScale);
      setScale(nextScale);
    },
    [pageBaseWidth]
  );

  useEffect(() => {
    if (!autoFit) return;
    const onResize = () => fitToContainerWidth();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [autoFit, fitToContainerWidth]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let renderTask = null;
    let cancelled = false;

    pdfDoc.getPage(currentPage).then((page) => {
      if (cancelled || !canvasRef.current) return;
      const baseViewport = page.getViewport({ scale: 1 });
      if (Math.abs(baseViewport.width - pageBaseWidth) > 0.5) {
        setPageBaseWidth(baseViewport.width);
      }

      let effectiveScale = scale;
      if (autoFit && viewportWrapRef.current) {
        const isSmallScreen = typeof window !== 'undefined' && window.innerWidth < 640;
        const pad = isSmallScreen ? 14 : 32;
        const availW = Math.max(240, viewportWrapRef.current.clientWidth - pad);
        const maxScale = isSmallScreen ? 1.05 : 1.18;
        const fitted = Math.min(
          Math.max(Number((availW / baseViewport.width).toFixed(3)), 0.36),
          maxScale
        );
        if (Math.abs(fitted - scale) > 0.015) {
          setScale(fitted);
          effectiveScale = fitted;
        }
      }

      const viewport = page.getViewport({ scale: effectiveScale });
      const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2.5);
      const canvas = canvasRef.current;
      const context = canvas.getContext('2d');
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      setCanvasSize({ width: viewport.width, height: viewport.height });

      const transform = dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null;
      renderTask = page.render({ canvasContext: context, viewport, transform });
      renderTask.promise.catch(() => {});
    });

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {}
      }
    };
  }, [pdfDoc, currentPage, scale, autoFit, pageBaseWidth]);

  const changePage = (newPage) => {
    const p = Math.min(Math.max(newPage, 1), numPages);
    setCurrentPage(p);
    if (interactive && onPlacementChange && placement) {
      onPlacementChange({ ...placement, page: p });
    }
  };

  const startDrag = (e, mode) => {
    if (mode !== 'move-num' && !interactive) return;
    if (mode === 'move-num' && !onDocNumberStampChange) return;
    e.preventDefault();
    e.stopPropagation();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    dragStateRef.current = {
      mode,
      startX: clientX,
      startY: clientY,
      initPlacement: { ...(placement || {}) },
      initStamp: { ...(docNumberStamp || {}) },
    };
  };

  const handleWindowMove = useCallback(
    (e) => {
      const st = dragStateRef.current;
      if (!st || !canvasSize.width || !canvasSize.height) return;
      if (e.cancelable) e.preventDefault();
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      const dxPct = (clientX - st.startX) / canvasSize.width;
      const dyPct = (clientY - st.startY) / canvasSize.height;

      if (st.mode === 'move-sig' && onPlacementChange) {
        const w = st.initPlacement.wPct || 0.12;
        const h = st.initPlacement.hPct || 0.052;
        const nextX = Math.min(Math.max((st.initPlacement.xPct || 0) + dxPct, 0), 1 - w);
        const nextY = Math.min(Math.max((st.initPlacement.yPct || 0) + dyPct, 0), 1 - h);
        onPlacementChange({
          ...st.initPlacement,
          page: currentPage,
          xPct: Number(nextX.toFixed(4)),
          yPct: Number(nextY.toFixed(4)),
        });
      } else if (st.mode === 'resize-sig' && onPlacementChange) {
        const nextW = Math.min(Math.max((st.initPlacement.wPct || 0.12) + dxPct, 0.03), 0.40);
        const nextH = Math.min(Math.max((st.initPlacement.hPct || 0.052) + dyPct, 0.018), 0.25);
        const clampedX = Math.min(st.initPlacement.xPct || 0, 1 - nextW);
        const clampedY = Math.min(st.initPlacement.yPct || 0, 1 - nextH);
        onPlacementChange({
          ...st.initPlacement,
          page: currentPage,
          xPct: Number(Math.max(0, clampedX).toFixed(4)),
          yPct: Number(Math.max(0, clampedY).toFixed(4)),
          wPct: Number(nextW.toFixed(4)),
          hPct: Number(nextH.toFixed(4)),
        });
      } else if (st.mode === 'move-num' && onDocNumberStampChange) {
        const nextX = Math.min(Math.max((st.initStamp.xPct || 0.08) + dxPct, 0.01), 0.85);
        const nextY = Math.min(Math.max((st.initStamp.yPct || 0.115) + dyPct, 0.01), 0.95);
        onDocNumberStampChange({
          ...st.initStamp,
          xPct: Number(nextX.toFixed(4)),
          yPct: Number(nextY.toFixed(4)),
        });
      }
    },
    [canvasSize, currentPage, onPlacementChange, onDocNumberStampChange]
  );

  const stopDrag = useCallback(() => {
    dragStateRef.current = null;
  }, []);

  useEffect(() => {
    window.addEventListener('mousemove', handleWindowMove);
    window.addEventListener('mouseup', stopDrag);
    window.addEventListener('touchmove', handleWindowMove, { passive: false });
    window.addEventListener('touchend', stopDrag);
    return () => {
      window.removeEventListener('mousemove', handleWindowMove);
      window.removeEventListener('mouseup', stopDrag);
      window.removeEventListener('touchmove', handleWindowMove);
      window.removeEventListener('touchend', stopDrag);
    };
  }, [handleWindowMove, stopDrag]);

  const applyPreset = (xPct, yPct = 0.66) => {
    if (!onPlacementChange) return;
    const w = placement?.wPct || 0.12;
    const h = placement?.hPct || 0.052;
    onPlacementChange({
      ...(placement || {}),
      page: currentPage,
      xPct: Math.min(Math.max(xPct, 0), 1 - w),
      yPct: Math.min(Math.max(yPct, 0), 1 - h),
      wPct: w,
      hPct: h,
    });
  };

  const applySizePreset = (wPct, hPct) => {
    if (!onPlacementChange) return;
    const curX = placement?.xPct ?? 0.3;
    const curY = placement?.yPct ?? 0.66;
    onPlacementChange({
      ...(placement || {}),
      page: currentPage,
      xPct: Number(Math.min(Math.max(curX, 0), 1 - wPct).toFixed(4)),
      yPct: Number(Math.min(Math.max(curY, 0), 1 - hPct).toFixed(4)),
      wPct,
      hPct,
    });
  };

  if (!pdfUrl) {
    return (
      <div className="flex h-96 flex-col items-center justify-center rounded-lg border border-[#E2E8F0] bg-white p-6 text-center text-[#64748B]">
        <FileText className="w-10 h-10 text-[#CBD5E1] mb-2" />
        <p className="text-sm font-semibold text-[#0F172A]">Chưa có tệp PDF để hiển thị</p>
        <p className="mt-1 text-xs text-[#64748B]">
          Tải tệp PDF lên hoặc bấm &ldquo;Cập nhật Xem trước PDF&rdquo; để đặt vị trí chữ ký trực quan.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-white shadow-2xs">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-2.5 sm:px-4 py-2">
        {isOfficeAttachment ? (
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1F2937]">
            <FileText className="h-4 w-4 text-[#2E7D32]" />
            <span>{officeTypeLabel}</span>
          </div>
        ) : (
          <div className="flex items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => changePage(currentPage - 1)}
              className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#1F2937] hover:bg-[#F1F5F9] disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-1.5 sm:px-2 text-xs font-mono font-semibold text-[#0F172A] whitespace-nowrap">
              {currentPage}/{numPages}
            </span>
            <button
              type="button"
              disabled={currentPage >= numPages}
              onClick={() => changePage(currentPage + 1)}
              className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#1F2937] hover:bg-[#F1F5F9] disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            <div className="mx-1 h-4 w-px bg-[#CBD5E1]" />

            <button
              type="button"
              onClick={() => {
                setAutoFit(false);
                setScale((s) => Math.max(0.38, Number((s - 0.12).toFixed(2))));
              }}
              className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#1F2937] hover:bg-[#F1F5F9] cursor-pointer"
              title="Thu nhỏ"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="text-[11px] sm:text-xs font-mono font-semibold text-[#475569] min-w-[38px] text-center">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => {
                setAutoFit(false);
                setScale((s) => Math.min(2.2, Number((s + 0.12).toFixed(2))));
              }}
              className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#1F2937] hover:bg-[#F1F5F9] cursor-pointer"
              title="Phóng to"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setAutoFit(true);
                fitToContainerWidth();
              }}
              title="Tự co vừa khít chiều ngang màn hình"
              className={`h-8 px-2 inline-flex items-center gap-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                autoFit
                  ? 'border-[#8BC34A] bg-[#F1F8E9] text-[#2E7D32]'
                  : 'border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F1F5F9]'
              }`}
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span className="hidden xs:inline sm:inline">Vừa khung</span>
            </button>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          {!isOfficeAttachment && (
            <a
              href={pdfUrl}
              target="_blank"
              rel="noreferrer"
              className="h-8 inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 sm:px-2.5 text-xs font-medium text-[#1F2937] hover:bg-[#F1F5F9]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Mở tab mới</span>
            </a>
          )}
          <a
            href={pdfUrl}
            download
            className="h-8 inline-flex items-center gap-1 rounded-md bg-[#8BC34A] hover:bg-[#7CB342] border border-[#7CB342] px-2.5 sm:px-3 text-xs font-semibold text-[#0F1F0E]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{isOfficeAttachment ? `Tải .${officeExt}` : 'Tải PDF'}</span>
          </a>
        </div>
      </div>

      {/* Quick Signature / Round Seal Placement Bar */}
      {interactive && placement && (
        <div
          className={`flex flex-wrap items-center justify-between gap-1.5 border-b px-2.5 sm:px-4 py-2 text-xs ${
            isSealMode
              ? 'border-[#FECACA] bg-[#FEF2F2]'
              : 'border-[#C5E1A5] bg-[#F1F8E9]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
            <span className="inline-flex items-center gap-1 font-semibold text-[#0F1F0E]">
              <Move className={`h-3.5 w-3.5 ${isSealMode ? 'text-[#DC2626]' : 'text-[#2E7D32]'}`} />
              <span>{isSealMode ? 'Đặt Mộc tròn:' : 'Đặt nhanh:'}</span>
            </span>
            {[
              { label: 'Trái', x: 0.12 },
              { label: 'Giữa', x: 0.42 },
              { label: 'Phải', x: 0.66 },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => applyPreset(p.x, placement?.yPct ?? 0.65)}
                className={`rounded-md border bg-white px-2 py-0.5 font-semibold cursor-pointer ${
                  isSealMode
                    ? 'border-[#FECACA] text-[#B91C1C] hover:bg-[#FEE2E2]/60'
                    : 'border-[#C5E1A5] text-[#2E7D32] hover:bg-[#DCEDC8]/60'
                }`}
              >
                {p.label}
              </button>
            ))}

            <span
              className={`mx-0.5 sm:mx-1 h-3.5 w-px ${
                isSealMode ? 'bg-[#FECACA]' : 'bg-[#C5E1A5]'
              }`}
            />
            <span className="font-semibold text-[#0F1F0E]">Cỡ:</span>
            {(isSealMode
              ? [
                  { label: 'Nhỏ', w: 0.135, h: 0.096 },
                  { label: 'Chuẩn 37mm', w: 0.165, h: 0.118 },
                  { label: 'Lớn', w: 0.20, h: 0.142 },
                ]
              : [
                  { label: 'Nhỏ', w: 0.085, h: 0.038 },
                  { label: 'Vừa', w: 0.12, h: 0.052 },
                  { label: 'Lớn', w: 0.16, h: 0.068 },
                ]
            ).map((sz) => (
              <button
                key={sz.label}
                type="button"
                onClick={() => applySizePreset(sz.w, sz.h)}
                className={`rounded-md border bg-white px-2 py-0.5 font-semibold text-[#0F1F0E] cursor-pointer ${
                  isSealMode
                    ? 'border-[#FECACA] hover:bg-[#FEE2E2]/60'
                    : 'border-[#C5E1A5] hover:bg-[#DCEDC8]/60'
                }`}
              >
                {sz.label}
              </button>
            ))}
          </div>

          <span className="text-[11px] text-[#475569] hidden sm:inline">
            {isSealMode
              ? 'Kéo Mộc tròn đóng trùm 1/3 bên trái chữ ký lãnh đạo • Kéo ô góc dưới phải để chỉnh cỡ'
              : 'Chạm kéo chữ ký để di chuyển • Kéo ô vuông góc dưới phải để chỉnh cỡ'}
          </span>
        </div>
      )}

      {/* Canvas Viewport */}
      <div
        ref={viewportWrapRef}
        className="max-h-[75vh] sm:max-h-[78vh] overflow-auto bg-[#E2E8F0]/70 p-1.5 sm:p-4"
      >
        {loadingPdf && (
          <div className="py-12 text-center text-sm font-medium text-[#475569]">
            Đang tải trang văn bản PDF...
          </div>
        )}

        {isOfficeAttachment ? (
          <div className="mx-auto my-6 max-w-lg rounded-lg border border-[#E2E8F0] bg-white p-6 sm:p-8 text-center shadow-2xs space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-[#C5E1A5] bg-[#F1F8E9] text-[#2E7D32]">
              <FileText className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <span className="inline-block rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#1F2937]">
                ĐỊNH DẠNG GỐC .{officeExt}
              </span>
              <h4 className="text-sm sm:text-base font-bold text-[#0F172A]">{officeTypeLabel}</h4>
              <p className="text-xs text-[#475569] leading-relaxed">
                Tài liệu này được đồng bộ nguyên bản ở định dạng Office gốc để giữ nguyên biểu mẫu / slide trình chiếu. Vui lòng tải tệp về máy để mở xem chi tiết.
              </p>
            </div>
            <div className="pt-2">
              <a
                href={pdfUrl}
                download
                className="h-9 inline-flex items-center justify-center gap-1.5 rounded-md bg-[#8BC34A] hover:bg-[#7CB342] border border-[#7CB342] px-4 text-xs font-semibold text-[#0F1F0E]"
              >
                <Download className="h-4 w-4" />
                <span>Tải tệp văn bản gốc (.{officeExt})</span>
              </a>
            </div>
          </div>
        ) : renderError ? (
          <div className="mx-auto max-w-lg rounded-lg bg-white p-6 text-center border border-[#E2E8F0]">
            <p className="text-sm text-[#DC2626]">{renderError}</p>
            <iframe src={pdfUrl} title="PDF Fallback" className="mt-4 h-[600px] w-full border" />
          </div>
        ) : (
          <div
            ref={containerRef}
            className="relative mx-auto shadow-lg border border-[#CBD5E1]"
            style={{
              width: canvasSize.width ? `${canvasSize.width}px` : 'fit-content',
              height: canvasSize.height ? `${canvasSize.height}px` : 'auto',
            }}
          >
            <canvas ref={canvasRef} className="block bg-white" />

            {/* Optional Auto-DocNumber Stamp on Page 1 */}
            {docNumberStamp?.enabled &&
              currentPage === 1 &&
              canvasSize.width > 0 && (
                <div
                  onMouseDown={(e) => startDrag(e, 'move-num')}
                  onTouchStart={(e) => startDrag(e, 'move-num')}
                  style={{
                    left: `${(docNumberStamp.xPct ?? 0.08) * 100}%`,
                    top: `${(docNumberStamp.yPct ?? 0.115) * 100}%`,
                    fontSize: `${Math.max(9, Math.round((canvasSize.width / 595) * 11))}px`,
                  }}
                  className="absolute z-20 cursor-move touch-none select-none rounded border-2 border-dashed border-[#2E7D32] bg-[#F1F8E9]/95 px-1.5 py-0.5 font-mono font-bold text-[#0F1F0E] shadow-sm leading-none"
                  title="Kéo thả mã số văn bản vào vị trí trên trang 1"
                >
                  {docNumberStamp.docNumber || '...'}
                </div>
              )}

            {/* Interactive Draggable Signature / Round Seal Overlay */}
            {interactive &&
              placement &&
              (placement.page || 1) === currentPage &&
              canvasSize.width > 0 && (
                <div
                  onMouseDown={(e) => startDrag(e, 'move-sig')}
                  onTouchStart={(e) => startDrag(e, 'move-sig')}
                  style={{
                    left: `${(placement.xPct ?? 0.10) * 100}%`,
                    top: `${(placement.yPct ?? 0.65) * 100}%`,
                    width: `${(placement.wPct ?? 0.12) * 100}%`,
                    height: `${(placement.hPct ?? 0.052) * 100}%`,
                  }}
                  className={`group absolute z-30 flex cursor-move touch-none select-none flex-col items-center justify-center rounded border border-dashed ${
                    isSealMode
                      ? 'border-[#DC2626] bg-[#FEF2F2]/15'
                      : 'border-[#2E7D32] bg-[#F1F8E9]/20'
                  }`}
                  title={
                    isSealMode
                      ? 'Chạm kéo để di chuyển vị trí đóng Mộc tròn công ty'
                      : 'Chạm kéo để di chuyển vị trí chữ ký'
                  }
                >
                  <div className="flex h-full w-full items-center justify-center overflow-hidden">
                    {displaySigUrl || signatureImage ? (
                      <img
                        src={displaySigUrl || signatureImage}
                        alt={isSealMode ? 'Mộc tròn công ty' : 'Chữ ký'}
                        className={`pointer-events-none h-full w-full object-contain ${
                          isSealMode ? 'opacity-90' : ''
                        }`}
                      />
                    ) : (
                      <span className="text-[10px] font-semibold text-[#DC2626] text-center leading-tight px-1">
                        {isSealMode ? 'Chưa khai báo Mộc tròn' : 'Chưa có chữ ký'}
                      </span>
                    )}
                  </div>

                  {/* Enlarged touch hit-target for easy thumb/finger resizing on mobile */}
                  <div
                    onMouseDown={(e) => startDrag(e, 'resize-sig')}
                    onTouchStart={(e) => startDrag(e, 'resize-sig')}
                    className="absolute -bottom-3 -right-3 h-7 w-7 flex items-center justify-center cursor-nwse-resize touch-none"
                    title={
                      isSealMode
                        ? 'Kéo góc để chỉnh kích thước Mộc tròn'
                        : 'Kéo góc để thu nhỏ / phóng to chữ ký'
                    }
                  >
                    <span
                      className={`h-3.5 w-3.5 rounded-xs border border-white shadow ${
                        isSealMode ? 'bg-[#DC2626]' : 'bg-[#2E7D32]'
                      }`}
                    />
                  </div>
                </div>
              )}
          </div>
        )}
      </div>
    </div>
  );
}
