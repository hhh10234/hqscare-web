import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  model,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { featureError } from '@core/http/utils/form-error.util';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import {
  OpenPdf,
  PdfRenderer,
} from '@app/features/supplies/output-contracts/services/pdf-renderer.service';
import {
  formatFileSize,
  saveBlob,
  viewableType,
} from '@app/features/supplies/output-contracts/utils/file-download.util';

/** Contract attachment shown in the viewer. */
export interface ViewedFile {
  readonly attachmentId: string;
  readonly fileName: string;
  /** Translation key of the document kind. */
  readonly kind: string;
  readonly size?: number;
  readonly uploadedAt?: string;
}

/** Shown for a damaged or password-protected file. */
const CANNOT_SHOW_KEY = 'This file cannot be shown here. Download it to open it on your computer.';

/** Zoom steps in percent; 100 fits the page to the dialog. */
const ZOOMS = [50, 75, 100, 125, 150, 200] as const;

/** Width of an A4 page on screen; wider dialogs do not enlarge the page. */
const PAGE_WIDTH = 794;

/** Shows a PDF or picture attached to a contract without leaving the page. */
@Component({
  selector: 'app-document-viewer-dialog',
  imports: [TranslatePipe, DatePipe, Button, Dialog, Message, ModalFocus, Tag],
  templateUrl: './document-viewer-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentViewerDialog {
  private readonly service = inject(OutputContractsService);
  private readonly renderer = inject(PdfRenderer);
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private readonly sheet = viewChild<ElementRef<HTMLElement>>('sheet');
  private readonly content = signal<Blob | null>(null);
  private readonly naturalWidth = signal<number | null>(null);
  private pdf: OpenPdf | null = null;
  private loadTicket = 0;
  private drawTicket = 0;
  readonly contractId = input.required<string>();
  /** File shown; null keeps the dialog closed. */
  readonly file = model<ViewedFile | null>(null);

  protected readonly zooms = ZOOMS;
  protected readonly size = formatFileSize;
  protected readonly loading = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly imageUrl = signal<string | null>(null);
  protected readonly pages = signal(0);
  protected readonly page = signal(1);
  protected readonly zoom = signal<number>(100);
  protected readonly ready = computed(() => this.pages() > 0 || this.naturalWidth() !== null);
  protected readonly downloadable = computed(() => this.content() !== null);
  protected readonly imageWidth = computed(() => {
    const width = this.naturalWidth();
    return width === null ? null : (Math.min(width, this.fitWidth()) * this.zoom()) / 100;
  });

  constructor() {
    effect(() => {
      const file = this.file();
      untracked(() => {
        this.reset();
        if (file) void this.load(file);
      });
    });
    inject(DestroyRef).onDestroy(() => this.reset());
  }

  /**
   * Closes the viewer.
   * @param visible - Visibility requested by the dialog.
   * @returns {void}
   */
  protected close(visible: boolean): void {
    if (!visible) this.file.set(null);
  }

  /**
   * Shows another page from its top.
   * @param page - Page number, from 1.
   * @returns {void}
   */
  protected goTo(page: number): void {
    this.page.set(page);
    this.scroller()?.nativeElement.scrollTo?.({ top: 0 });
    void this.draw();
  }

  /**
   * Moves to the next larger or smaller zoom step.
   * @param step - 1 to zoom in, -1 to zoom out.
   * @returns {void}
   */
  protected changeZoom(step: 1 | -1): void {
    const next = ZOOMS[ZOOMS.findIndex((zoom) => zoom === this.zoom()) + step];
    if (next === undefined) return;
    this.zoom.set(next);
    void this.draw();
  }

  /**
   * Remembers the picture size so that small pictures are not enlarged at 100 percent.
   * @param event - Load event of the picture.
   * @returns {void}
   */
  protected onImageLoad(event: Event): void {
    if (event.target instanceof HTMLImageElement) this.naturalWidth.set(event.target.naturalWidth);
  }

  /**
   * Explains a picture the browser cannot decode; it can still be downloaded.
   * @returns {void}
   */
  protected onImageError(): void {
    this.releaseImage();
    this.errorKey.set(CANNOT_SHOW_KEY);
  }

  /**
   * Saves the loaded file under its original name.
   * @returns {void}
   */
  protected download(): void {
    const content = this.content();
    const file = this.file();
    if (content && file) saveBlob(content, file.fileName);
  }

  /**
   * Reads the file and shows its first page or the picture.
   * @param file - File to show.
   * @returns {Promise<void>} Completion of the first drawing.
   */
  private async load(file: ViewedFile): Promise<void> {
    const ticket = ++this.loadTicket;
    this.loading.set(true);
    try {
      const bytes = await this.service.downloadAttachment({
        id: this.contractId(),
        attachmentId: file.attachmentId,
      });
      if (ticket !== this.loadTicket) return;
      // The type comes from the checked extension, never from the response.
      const type = viewableType(file.fileName);
      const content = new Blob([bytes], { type });
      this.content.set(content);
      if (type === 'application/pdf') await this.openPdf(content, ticket);
      else this.imageUrl.set(URL.createObjectURL(content));
    } catch (error: unknown) {
      if (ticket === this.loadTicket)
        this.errorKey.set(this.content() ? CANNOT_SHOW_KEY : requestErrorKey(error));
    } finally {
      if (ticket === this.loadTicket) this.loading.set(false);
    }
  }

  /**
   * Opens the PDF and draws its first page.
   * @param content - PDF content.
   * @param ticket - Load this file belongs to.
   * @returns {Promise<void>} Completion of the first drawing.
   */
  private async openPdf(content: Blob, ticket: number): Promise<void> {
    const pdf = await this.renderer.open(content);
    if (ticket !== this.loadTicket) {
      pdf.close();
      return;
    }
    this.pdf = pdf;
    this.pages.set(pdf.pages);
    await this.draw();
  }

  /**
   * Draws the current page at the current zoom; a newer drawing wins.
   * @returns {Promise<void>} Completion of the drawing.
   */
  private async draw(): Promise<void> {
    const pdf = this.pdf;
    if (!pdf) return;
    const ticket = ++this.drawTicket;
    try {
      const canvas = await pdf.renderPage(
        this.page(),
        Math.round((this.fitWidth() * this.zoom()) / 100),
      );
      if (ticket === this.drawTicket) this.sheet()?.nativeElement.replaceChildren(canvas);
    } catch {
      if (ticket === this.drawTicket) this.errorKey.set(CANNOT_SHOW_KEY);
    }
  }

  /**
   * Measures the page width that fits the dialog.
   * @returns {number} Width in CSS pixels.
   */
  private fitWidth(): number {
    const element = this.scroller()?.nativeElement;
    if (!element) return PAGE_WIDTH;
    const style = getComputedStyle(element);
    const room =
      element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return room > 0 ? Math.min(room, PAGE_WIDTH) : PAGE_WIDTH;
  }

  /**
   * Releases the previous file and returns to the initial view.
   * @returns {void}
   */
  private reset(): void {
    this.loadTicket++;
    this.drawTicket++;
    this.pdf?.close();
    this.pdf = null;
    this.releaseImage();
    this.sheet()?.nativeElement.replaceChildren();
    this.content.set(null);
    this.loading.set(false);
    this.errorKey.set(null);
    this.pages.set(0);
    this.page.set(1);
    this.zoom.set(100);
  }

  /**
   * Releases the object URL of the picture.
   * @returns {void}
   */
  private releaseImage(): void {
    const url = this.imageUrl();
    if (url) URL.revokeObjectURL(url);
    this.imageUrl.set(null);
    this.naturalWidth.set(null);
  }
}

/**
 * Explains why a file could not be read from the server.
 * @param error - Failure of the request.
 * @returns {string} Translation key.
 */
function requestErrorKey(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status === 404)
    return 'This file is no longer available.';
  return featureError(error)?.key ?? 'The request could not be completed. Please try again.';
}
