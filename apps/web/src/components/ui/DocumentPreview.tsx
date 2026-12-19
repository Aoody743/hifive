import { useEffect, useRef, useState } from 'react';
import { ArrowLeft02Icon, ArrowRight02Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { PDFDocumentProxy, RenderTask, TextLayer } from 'pdfjs-dist';
import type { DocumentFormat, NoteDocument } from '@/lib/chatNote';
import { documentBlob } from '@/lib/documentExport';
import { useLanguage } from '@/lib/locale';
import { PlatformSelect } from './PlatformSelect';
import './document-preview.css';

function PreviewState({ retry, loading }: { retry: () => void; loading: boolean }) {
  const en = useLanguage() === 'en';
  return <div className="document-preview-state" role={loading ? 'status' : 'alert'}>
    <p>{loading ? en ? 'Preparing preview…' : '正在生成预览…'
      : en ? 'Could not open this file.' : '文件预览失败。'}</p>
    {!loading && <button type="button" className="note-button" onClick={retry}>
      <HugeiconsIcon icon={RefreshIcon} size={17} aria-hidden />{en ? 'Retry' : '重试'}
    </button>}
  </div>;
}

function PdfPreview({ file, onRetry }: { file: Blob; onRetry?: () => void }) {
  const en = useLanguage() === 'en';
  const container = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [pageNumber, setPageNumber] = useState(1);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState('fit');
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const element = container.current!;
    const observer = new ResizeObserver(() => setWidth(Math.floor(element.clientWidth)));
    observer.observe(element);
    setWidth(Math.floor(element.clientWidth));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let stopped = false;
    let destroy: (() => void) | undefined;
    setPdf(undefined);
    setPageNumber(1);
    setLoading(true);
    setFailed(false);
    void (async () => {
      const [renderer, worker, bytes] = await Promise.all([
        import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url'), file.arrayBuffer(),
      ]);
      if (stopped) return;
      renderer.GlobalWorkerOptions.workerSrc = worker.default;
      const task = renderer.getDocument({ data: new Uint8Array(bytes), enableXfa: false });
      destroy = () => { void task.destroy(); };
      const document = await task.promise;
      if (!stopped) setPdf(document);
    })().catch(() => { if (!stopped) { setFailed(true); setLoading(false); } });
    return () => { stopped = true; destroy?.(); };
  }, [file, attempt]);

  useEffect(() => {
    if (!pdf || !width) return;
    let stopped = false;
    let render: RenderTask | undefined;
    let text: TextLayer | undefined;
    setLoading(true);
    setFailed(false);
    void (async () => {
      const [page, { TextLayer }] = await Promise.all([pdf.getPage(pageNumber), import('pdfjs-dist')]);
      if (stopped) return;
      const natural = page.getViewport({ scale: 1 });
      const scale = zoom === 'fit' ? Math.max(0.1, (width - 24) / natural.width) : Number(zoom) / 100;
      const viewport = page.getViewport({ scale });
      const resolution = Math.min(window.devicePixelRatio || 1, 2);
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width * resolution);
      canvas.height = Math.ceil(viewport.height * resolution);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      canvas.setAttribute('aria-hidden', 'true');
      const content = document.createElement('div');
      content.className = 'document-text-layer';
      content.style.setProperty('--total-scale-factor', String(scale * page.userUnit));
      content.style.setProperty('--scale-round-x', '1px');
      content.style.setProperty('--scale-round-y', '1px');
      const element = sheet.current!;
      element.style.width = `${viewport.width}px`;
      element.style.height = `${viewport.height}px`;
      element.replaceChildren(canvas, content);
      render = page.render({
        canvas, viewport, transform: resolution === 1 ? undefined : [resolution, 0, 0, resolution, 0, 0],
      });
      text = new TextLayer({ textContentSource: page.streamTextContent(), container: content, viewport });
      await Promise.all([render.promise, text.render()]);
      if (!stopped) setLoading(false);
    })().catch(() => { if (!stopped) { setFailed(true); setLoading(false); } });
    return () => { stopped = true; render?.cancel(); text?.cancel(); };
  }, [pdf, pageNumber, width, zoom]);

  const previous = en ? 'Previous page' : '上一页';
  const next = en ? 'Next page' : '下一页';
  return <div className="document-pdf-preview" ref={container}>
    <nav className="document-preview-toolbar" aria-label={en ? 'PDF pages' : 'PDF 分页'}>
      <button type="button" className="shell-icon" aria-label={previous} title={previous}
        disabled={!pdf || pageNumber <= 1} onClick={() => setPageNumber(current => current - 1)}>
        <HugeiconsIcon icon={ArrowLeft02Icon} size={18} aria-hidden />
      </button>
      <span className="document-page-count" aria-live="polite">{pageNumber} / {pdf?.numPages ?? '…'}</span>
      <button type="button" className="shell-icon" aria-label={next} title={next}
        disabled={!pdf || pageNumber >= pdf.numPages} onClick={() => setPageNumber(current => current + 1)}>
        <HugeiconsIcon icon={ArrowRight02Icon} size={18} aria-hidden />
      </button>
      <div className="document-preview-zoom">
        <PlatformSelect label={en ? 'Zoom' : '缩放'} value={zoom} change={setZoom}
          options={[{ value: 'fit', label: en ? 'Fit width' : '适合宽度' },
            ...[75, 100, 125, 150, 200].map(value => ({ value: String(value), label: `${value}%` }))]} />
      </div>
    </nav>
    {failed ? <PreviewState loading={false} retry={onRetry ?? (() => setAttempt(value => value + 1))} /> : <>
      {loading && <p className="document-preview-progress" role="status">{en ? 'Loading page…' : '正在加载页面…'}</p>}
      <div className="document-pdf-pages" tabIndex={0} aria-label={en ? `Page ${pageNumber}` : `第 ${pageNumber} 页`}
        aria-busy={loading || undefined}>
        <div className="document-pdf-sheet" ref={sheet} />
      </div>
    </>}
  </div>;
}

function DocxPreview({ file, onRetry }: { file: Blob; onRetry?: () => void }) {
  const en = useLanguage() === 'en';
  const host = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let stopped = false;
    const element = host.current!;
    const root = element.shadowRoot ?? element.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      :host { display:block; color-scheme:light; color:#17212b; background:#fff; }
      .document-docx-wrapper { padding:18px !important; background:#fff !important; }
      .document-docx-wrapper > section.document-docx {
        box-sizing:border-box; width:100% !important; min-height:0 !important;
        margin:0 0 20px !important; padding:12px !important; box-shadow:none !important;
      }
      section.document-docx article { overflow-wrap:anywhere; }
      section.document-docx table { max-width:100%; table-layout:fixed; }
      section.document-docx td { overflow-wrap:anywhere; }
      section.document-docx img, section.document-docx svg { max-width:100%; height:auto; }
      section.document-docx a { color:#1669bd; }
      @media (max-width:480px) {
        .document-docx-wrapper { padding:8px !important; }
        .document-docx-wrapper > section.document-docx { padding:4px !important; }
      }`;
    const styles = document.createElement('div');
    const content = document.createElement('div');
    root.replaceChildren(styles, content, style);
    setLoading(true);
    setFailed(false);
    void import('docx-preview').then(async ({ renderAsync }) => {
      if (stopped) return;
      await renderAsync(file, content, styles, {
        className: 'document-docx', ignoreWidth: true, ignoreHeight: true, ignoreFonts: true,
        renderAltChunks: false, useBase64URL: true, breakPages: true,
      });
      if (stopped) return;
      content.querySelectorAll('a').forEach(link => {
        const href = link.getAttribute('href') ?? '';
        if (!/^https?:\/\//i.test(href)) link.removeAttribute('href');
        link.setAttribute('target', '_blank');
        link.setAttribute('rel', 'noopener noreferrer nofollow');
      });
      setLoading(false);
    }).catch(() => { if (!stopped) { setFailed(true); setLoading(false); } });
    return () => { stopped = true; };
  }, [file, attempt]);
  return <div className="document-docx-preview" aria-busy={loading || undefined}>
    {loading && <p className="document-preview-progress" role="status">{en ? 'Loading document…' : '正在加载文档…'}</p>}
    {failed && <PreviewState loading={false} retry={onRetry ?? (() => setAttempt(value => value + 1))} />}
    <div ref={host} hidden={failed || loading} className="document-docx-host" tabIndex={0}
      role="document" aria-label={en ? 'Word document' : 'Word 文档'} />
  </div>;
}

export function DocumentPreview({ note, format }: { note: NoteDocument; format: DocumentFormat }) {
  const [file, setFile] = useState<Blob>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let stopped = false;
    setFile(undefined);
    setFailed(false);
    void documentBlob({ title: note.title, body: note.body }, format).then(blob => {
      if (!stopped) setFile(blob);
    }).catch(() => { if (!stopped) setFailed(true); });
    return () => { stopped = true; };
  }, [note.title, note.body, format, attempt]);
  if (!file || failed) return <PreviewState loading={!failed} retry={() => setAttempt(value => value + 1)} />;
  return <BinaryDocumentPreview file={file} format={format === 'pdf' ? 'pdf' : 'docx'} />;
}

export function BinaryDocumentPreview({ file, format, onRetry }: { file: Blob; format: 'pdf' | 'docx'; onRetry?: () => void }) {
  return format === 'pdf' ? <PdfPreview file={file} onRetry={onRetry} /> : <DocxPreview file={file} onRetry={onRetry} />;
}
