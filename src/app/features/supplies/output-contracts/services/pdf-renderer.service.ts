import { DOCUMENT, inject, Injectable } from '@angular/core';

/** An opened PDF file. */
export interface OpenPdf {
  readonly pages: number;
  /**
   * Draws one page.
   * @param page - Page number, from 1.
   * @param width - Width of the drawn page in CSS pixels.
   * @returns {Promise<HTMLCanvasElement>} New canvas with the page.
   */
  renderPage(page: number, width: number): Promise<HTMLCanvasElement>;
  /**
   * Releases the file and its worker.
   * @returns {void}
   */
  close(): void;
}

/** Draws PDF files with PDF.js; the library and its worker load only when a PDF is opened. */
@Injectable({ providedIn: 'root' })
export class PdfRenderer {
  private readonly document = inject(DOCUMENT);

  /**
   * Opens a PDF file.
   * @param file - File content.
   * @returns {Promise<OpenPdf>} The opened file; rejects when it is damaged or needs a password.
   */
  async open(file: Blob): Promise<OpenPdf> {
    // The legacy build also runs in browsers a few years old.
    const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const assets = new URL('pdfjs/', this.document.baseURI).href;
    GlobalWorkerOptions.workerSrc = `${assets}pdf.worker.min.mjs`;
    const task = getDocument({
      data: await file.arrayBuffer(),
      cMapUrl: `${assets}cmaps/`,
      iccUrl: `${assets}iccs/`,
      standardFontDataUrl: `${assets}standard_fonts/`,
      wasmUrl: `${assets}wasm/`,
    });
    const pdf = await task.promise;
    return {
      pages: pdf.numPages,
      renderPage: async (number, width) => {
        const page = await pdf.getPage(number);
        const ratio = this.document.defaultView?.devicePixelRatio ?? 1;
        const scale = width / page.getViewport({ scale: 1 }).width;
        const viewport = page.getViewport({ scale: scale * ratio });
        const canvas = this.document.createElement('canvas');
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${width}px`;
        await page.render({ canvas, viewport }).promise;
        return canvas;
      },
      close: () => void task.destroy(),
    };
  }
}
