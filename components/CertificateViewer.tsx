import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Dialog as Primitive } from '@base-ui/react/dialog';
import { ChevronLeft, ChevronRight, Download, Loader2, Minus, Plus, X } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { DialogClose, DialogOverlay, DialogPortal, DialogTitle } from './ui/dialog';

interface ViewerProps {
  url: string;
  pdf: boolean;
  title: string;
  filename?: string | null;
  onDismiss: () => void;
}

const control = 'grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/15 disabled:opacity-40 focus-visible:outline-white';

export function CertificateViewer(props: ViewerProps) {
  return (
    <DialogPortal>
      <DialogOverlay className="bg-black/85" />
      <Primitive.Popup className="fixed inset-0 z-50 flex flex-col gap-3 text-white outline-none [padding:calc(.5rem+env(safe-area-inset-top))_max(.5rem,env(safe-area-inset-right))_calc(1rem+env(safe-area-inset-bottom))_max(.5rem,env(safe-area-inset-left))]">
        <ViewerBody {...props} />
      </Primitive.Popup>
    </DialogPortal>
  );
}

function ViewerBody({ url, pdf, title, filename, onDismiss }: ViewerProps) {
  const [document, setDocument] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [ratio, setRatio] = useState(0);
  const [failed, setFailed] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const area = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pdf) return;
    const controller = new AbortController();
    let loaded: PDFDocumentProxy | undefined;
    import('../lib/pdfCertificate')
      .then(({ openCertificatePdf }) => openCertificatePdf(url, controller.signal))
      .then(result => {
        if (controller.signal.aborted) return result.loadingTask.destroy();
        loaded = result;
        setDocument(result);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => {
      controller.abort();
      void loaded?.loadingTask.destroy();
    };
  }, [url, pdf]);

  useEffect(() => {
    if (!document) return;
    let active = true;
    let cancel: (() => void) | undefined;
    setRatio(0);
    setFailed(false);
    document.getPage(page).then(async sheet => {
      const target = canvas.current;
      if (!active || !target) return;
      const { width, height } = sheet.getViewport({ scale: 1 });
      const viewport = sheet.getViewport({ scale: 2560 / Math.max(width, height) });
      target.width = Math.ceil(viewport.width);
      target.height = Math.ceil(viewport.height);
      const render = sheet.render({ canvas: target, viewport });
      cancel = () => render.cancel();
      await render.promise;
      if (active) setRatio(width / height);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; cancel?.(); };
  }, [document, page]);

  useLayoutEffect(() => {
    const pane = area.current;
    if (pane && ratio) pane.scrollTo((pane.scrollWidth - pane.clientWidth) / 2, (pane.scrollHeight - pane.clientHeight) / 2);
  }, [ratio, zoom]);

  const size = { width: `min(${zoom}cqw, ${zoom * ratio}cqh)` };
  const paper = 'm-auto h-auto max-w-none shrink-0 shadow-xl';
  return <>
    <div className="flex items-center gap-2 px-1">
      <DialogClose aria-label="Close preview" className={control}><X /></DialogClose>
      <DialogTitle className="min-w-0 flex-1 truncate text-base font-medium">{title}</DialogTitle>
      <a href={url} download={filename || true} aria-label="Download certificate" className={control}><Download className="size-5" /></a>
    </div>
    <div ref={area} className="flex min-h-0 flex-1 overflow-auto overscroll-contain [container-type:size]"
      onClick={event => { if (event.target === event.currentTarget) onDismiss(); }}>
      {failed ? <p role="alert" className="m-auto">Preview unavailable</p> : <>
        {!ratio && <Loader2 role="status" aria-label="Loading preview" className="absolute inset-0 m-auto motion-safe:animate-spin" />}
        {pdf ? <canvas ref={canvas} role="img" aria-label={title} className={paper} style={size} /> :
          <img src={url} alt={title} className={paper} style={size} onError={() => setFailed(true)}
            onLoad={({ currentTarget }) => setRatio(currentTarget.naturalWidth / currentTarget.naturalHeight)} />}
      </>}
    </div>
    <div className="flex flex-wrap items-center justify-center gap-2 text-sm tabular-nums">
      {document && document.numPages > 1 && <div className="flex items-center rounded-full bg-zinc-800">
        <button aria-label="Previous page" className={control} disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft /></button>
        <span aria-live="polite">{page} / {document.numPages}</span>
        <button aria-label="Next page" className={control} disabled={page === document.numPages} onClick={() => setPage(page + 1)}><ChevronRight /></button>
      </div>}
      <div className="flex items-center rounded-full bg-zinc-800">
        <button className={control} disabled={!ratio || zoom <= 50} aria-label="Zoom out" onClick={() => setZoom(zoom - 25)}><Minus className="size-5" /></button>
        <button className="h-11 min-w-12" aria-label="Fit to screen" onClick={() => setZoom(100)}>{zoom}%</button>
        <button className={control} disabled={!ratio || zoom >= 300} aria-label="Zoom in" onClick={() => setZoom(zoom + 25)}><Plus className="size-5" /></button>
      </div>
    </div>
  </>;
}
