import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { certificateDates } from './certificateDates';

GlobalWorkerOptions.workerSrc = workerUrl;

export async function openCertificatePdf(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('Certificate unavailable');
  const data = await response.arrayBuffer();
  signal.throwIfAborted();
  const task = getDocument({ data });
  const close = () => { void task.destroy(); };
  signal.addEventListener('abort', close, { once: true });
  try {
    return await task.promise;
  } catch (error) {
    if (!signal.aborted) close();
    throw error;
  } finally {
    signal.removeEventListener('abort', close);
  }
}

export async function renderCertificatePreview(url: string, canvas: HTMLCanvasElement, signal: AbortSignal) {
  const pdf = await openCertificatePdf(url, signal);
  try {
    const page = await pdf.getPage(1);
    signal.throwIfAborted();
    const { width, height } = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(960 / width, 600 / height) });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

export async function readPdfDates(file: File) {
  const task = getDocument({ data: await file.arrayBuffer() });
  try {
    const pdf = await task.promise;
    const pages: string[] = [];
    for (let i = 1; i <= Math.min(4, pdf.numPages); i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      pages.push(content.items.map(item => 'str' in item ? item.str : '').join(' '));
    }
    return certificateDates(pages.join(' '));
  } finally {
    await task.destroy();
  }
}
