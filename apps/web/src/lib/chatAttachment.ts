import { t, language } from './locale';

export const acceptedTextFiles = '.txt,.md,.csv,.json,.pdf,.docx';
export interface TextAttachment {
  name: string;
  text: string;
}

async function pdfText(bytes: ArrayBuffer) {
  const [pdf, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdf.getDocument({ data: bytes });
  try {
    const doc = await task.promise;
    const pages = [];
    for (let index = 1; index <= doc.numPages; index++) {
      const page = await doc.getPage(index);
      const content = await page.getTextContent();
      pages.push(content.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('').trim());
      page.cleanup();
    }
    return pages.join('\n\n');
  } finally { await task.destroy(); }
}

export async function readTextAttachment(file: File): Promise<TextAttachment> {
  const en = language === 'en';
  if (!acceptedTextFiles.split(',').some(ext => file.name.toLowerCase().endsWith(ext))) {
    throw new Error(en ? 'Choose a PDF, DOCX, TXT, MD, CSV or JSON file.' : '请选择 PDF、DOCX、TXT、MD、CSV 或 JSON 文件。');
  }
  const bytes = await file.arrayBuffer();
  let text: string;
  try {
    if (/\.pdf$/i.test(file.name)) text = await pdfText(bytes);
    else if (/\.docx$/i.test(file.name)) {
      const { extractRawText } = await import('mammoth');
      text = (await extractRawText({ arrayBuffer: bytes })).value;
    } else text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error(t('无法读取文件，请重新选择。'));
  }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) {
    throw new Error(t('请使用 UTF-8 编码的纯文本文件。'));
  }
  if (!text.trim()) throw new Error(en ? 'No readable text. Scans need OCR.' : '没有提取到正文，扫描件请先进行文字识别。');
  const name = file.name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '');
  return { name, text };
}
