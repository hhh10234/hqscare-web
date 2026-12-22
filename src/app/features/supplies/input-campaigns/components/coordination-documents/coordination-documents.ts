import {
  injectListRouteQuery,
  readListPageIndex,
  readSingleListParam,
} from '@core/routing/utils/list-route-query';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnChanges,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { CoordinationDocumentResponse as CoordinationDocumentDto } from '@api/models/coordination-document-response';
import { PaginationMetadata } from '@api/models/pagination-metadata';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { CoordinationDocumentsService } from '@app/features/supplies/input-campaigns/services/coordination-documents.service';
import { CoordinationFilesService } from '@app/features/supplies/input-campaigns/services/coordination-files.service';
import {
  coordinationFileError,
  validCoordinationTarget,
} from '@app/features/supplies/input-campaigns/utils/coordination-file.util';
import { validCoordinationPage } from '@app/features/supplies/input-campaigns/utils/coordination-page.util';
import { coordinationFailure } from '@app/features/supplies/input-campaigns/utils/coordination-error.util';
import { CoordinationFailure } from '@app/features/supplies/input-campaigns/models/coordination-ui.model';

interface UploadRow {
  readonly key: number;
  readonly file: File;
  readonly state: 'queued' | 'uploading' | 'uploaded' | 'failed' | 'unknown';
  readonly localError: string | null;
  readonly failure: CoordinationFailure | null;
}

@Component({
  selector: 'app-coordination-documents',
  imports: [DecimalPipe, TranslatePipe, Button, Message, AppPaginationComponent],
  templateUrl: './coordination-documents.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoordinationDocuments implements OnChanges {
  readonly targetType = input.required<CoordinationDocumentDto['targetType']>();
  readonly targetId = input.required<CoordinationDocumentDto['targetId']>();
  readonly owner = input.required<() => boolean>();
  private readonly listRoute = injectListRouteQuery();
  private readonly service = inject(CoordinationDocumentsService);
  private readonly files = inject(CoordinationFilesService);
  private readonly auth = inject(AuthService);
  protected readonly language = inject(LanguageService);
  private readonly epoch = this.auth.sessionEpoch();
  private generation = 0;
  private readSequence = 0;
  private nextKey = 0;
  private destroyed = false;
  protected readonly rows = signal<readonly CoordinationDocumentDto[]>([]);
  protected readonly metadata = signal<PaginationMetadata | null>(null);
  protected readonly page = signal(1);
  protected readonly size = signal<PageSize>(25);
  protected readonly loading = signal(false);
  protected readonly uploading = signal(false);
  protected readonly downloading = signal<readonly string[]>([]);
  protected readonly queue = signal<readonly UploadRow[]>([]);
  protected readonly failure = signal<CoordinationFailure | null>(null);
  protected readonly downloadFailure = signal<CoordinationFailure | null>(null);
  protected readonly active = computed(() => {
    if (
      this.auth.sessionState() !== 'authenticated' ||
      this.auth.sessionEpoch() !== this.epoch ||
      !validCoordinationTarget(this.targetType())
    )
      return false;
    const role = this.auth.role();
    try {
      return (
        this.owner()() &&
        (role === 'CooperativeRepresentative' ||
          (role === 'OrchardOwner' && this.targetType() === 'InputHandover'))
      );
    } catch {
      return false;
    }
  });
  protected readonly canWrite = computed(
    () => this.active() && this.auth.role() === 'CooperativeRepresentative',
  );
  protected readonly sectionId = computed(
    () => `coordination-documents-${this.targetType()}-${this.targetId()}`,
  );
  protected readonly hasUnknownUpload = computed(() =>
    this.queue().some((entry) => entry.state === 'unknown'),
  );
  protected readonly canUpload = computed(
    () =>
      this.canWrite() && !this.uploading() && this.queue().some((row) => row.state === 'queued'),
  );

  constructor() {
    this.listRoute.watch((params) => {
      const requestedSize = Number(readSingleListParam(params, 'DocumentPageSize'));
      const size = isValidPageSize(requestedSize) ? requestedSize : 25;
      const page = readListPageIndex(readSingleListParam(params, 'DocumentPageNumber'), size) + 1;
      if (page === this.page() && size === this.size()) return;
      this.page.set(page);
      this.size.set(size);
      if (this.generation > 0) void this.load();
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      ++this.generation;
    });
  }

  ngOnChanges(): void {
    ++this.generation;
    this.rows.set([]);
    this.metadata.set(null);
    this.queue.set([]);
    this.failure.set(null);
    this.downloadFailure.set(null);
    this.downloading.set([]);
    this.uploading.set(false);
    this.loading.set(false);
    if (this.active()) void this.load();
  }

  /** @returns {() => boolean} Ownership bound to the current target, mounted session and generation. */
  private ownership(): () => boolean {
    const generation = this.generation,
      type = this.targetType(),
      id = this.targetId();
    return () =>
      !this.destroyed &&
      generation === this.generation &&
      type === this.targetType() &&
      id === this.targetId() &&
      this.active();
  }

  /** @returns {Promise<void>} Resolves after one metadata page loads, without converting failures to empty data. */
  protected async load(): Promise<void> {
    if (!this.active()) return;
    const owned = this.ownership(),
      sequence = ++this.readSequence,
      page = this.page(),
      size = this.size();
    /** @returns {boolean} Whether this is still the latest page read for the same target. */
    const owns = () => owned() && sequence === this.readSequence;
    this.loading.set(true);
    this.failure.set(null);
    try {
      const result = await this.service.list(this.targetType(), this.targetId(), page, size, owns);
      if (!owns()) return;
      if (
        !validCoordinationPage(result, page, size) ||
        result.items.some(
          (row) => row.targetType !== this.targetType() || row.targetId !== this.targetId(),
        )
      )
        throw new Error('Invalid document metadata page.');
      this.rows.set(result.items);
      this.metadata.set(result.metadata);
    } catch (error: unknown) {
      if (owns()) this.failure.set(coordinationFailure(error));
    } finally {
      if (owns()) this.loading.set(false);
    }
  }

  /**
   * Changes metadata pagination without changing the document target.
   * @param event - Shared zero-based pagination event.
   */
  protected paginate(event: PageChangeEvent): void {
    if (
      this.uploading() ||
      !this.active() ||
      (event.pageSize !== 12 && event.pageSize !== 25 && event.pageSize !== 50) ||
      !Number.isSafeInteger(event.pageIndex) ||
      event.pageIndex < 0 ||
      event.pageIndex > Math.floor(2_147_483_647 / event.pageSize)
    )
      return;
    this.listRoute.update({
      DocumentPageNumber: event.pageSize === this.size() ? event.pageIndex + 1 : 1,
      DocumentPageSize: event.pageSize,
    });
  }

  /**
   * Keeps selected files in memory for explicit upload without reading them in bulk.
   * @param event - Native file-picker change event.
   */
  protected choose(event: Event): void {
    if (!this.canWrite() || this.uploading() || !(event.target instanceof HTMLInputElement)) return;
    const files = Array.from(event.target.files ?? []);
    this.queue.set(
      files.map((file) => {
        const localError = coordinationFileError(file);
        return {
          key: ++this.nextKey,
          file,
          localError,
          failure: null,
          state: localError ? 'failed' : 'queued',
        };
      }),
    );
    event.target.value = '';
  }

  /**
   * Updates one local file result without changing the order of another pending file.
   * @param key - Stable local file key.
   * @param changes - Result fields to replace.
   */
  private update(key: number, changes: Partial<UploadRow>): void {
    this.queue.update((rows) =>
      rows.map((row) => (row.key === key ? { ...row, ...changes } : row)),
    );
  }

  /** @returns {Promise<void>} Resolves after each selected file has its own upload result and metadata is refreshed. */
  protected async uploadSelected(): Promise<void> {
    if (!this.canUpload()) return;
    const owns = this.ownership(),
      type = this.targetType(),
      id = this.targetId();
    const selected = this.queue().filter((row) => row.state === 'queued');
    this.uploading.set(true);
    try {
      for (const row of selected) {
        if (!owns() || !this.canWrite()) return;
        this.update(row.key, { state: 'uploading' });
        const body = await this.files.encode(row.file).catch(() => null);
        if (!owns()) return;
        if (!body) {
          this.update(row.key, { state: 'failed', localError: 'The file could not be read.' });
          continue;
        }
        try {
          await this.service.upload(type, id, body, owns);
          if (owns()) this.update(row.key, { state: 'uploaded' });
        } catch (error: unknown) {
          if (!owns()) return;
          const failure = coordinationFailure(error);
          this.update(row.key, { state: failure?.uncertain ? 'unknown' : 'failed', failure });
        }
      }
      if (owns()) {
        this.page.set(1);
        await this.load();
      }
    } finally {
      if (owns()) this.uploading.set(false);
    }
  }

  /**
   * Retries one definite upload rejection without recreating its campaign or receipt.
   * @param key - Stable local file key.
   * @returns {Promise<void>} Resolves after the explicitly requested upload.
   */
  protected async retry(key: number): Promise<void> {
    const row = this.queue().find((row) => row.key === key);
    if (!row || row.state !== 'failed' || row.localError || !this.canWrite() || this.uploading())
      return;
    this.update(key, { state: 'queued', failure: null });
    await this.uploadSelected();
  }

  /**
   * Downloads one metadata record only while it belongs to the current target and session.
   * @param document - Current-page generated metadata.
   * @returns {Promise<void>} Resolves after native download activation or a safe error presentation.
   */
  protected async download(document: CoordinationDocumentDto): Promise<void> {
    if (
      !this.active() ||
      !this.rows().includes(document) ||
      this.downloading().includes(document.id)
    )
      return;
    const owns = this.ownership();
    this.downloading.update((ids) => [...ids, document.id]);
    this.downloadFailure.set(null);
    try {
      const response = await this.service.download(document, owns);
      if (owns()) this.files.download(response, document.contentType, document.fileName, owns);
    } catch (error: unknown) {
      if (owns()) this.downloadFailure.set(coordinationFailure(error));
    } finally {
      if (owns()) this.downloading.update((ids) => ids.filter((id) => id !== document.id));
    }
  }
}
