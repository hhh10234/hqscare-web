import { injectWorkerPageNavigation } from '../utils/worker-page-query.util';
import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { SelectButton } from 'primeng/selectbutton';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import {
  resolveWorkerPortalLabelKey,
  WORKER_PORTAL_DEFAULT_PAGE_SIZE,
  WORKER_PORTAL_ISSUE_FLAG_KEYS,
  WORKER_PORTAL_ISSUE_FLAGS,
  WORKER_PORTAL_NOTE_MAX_LENGTH,
  WorkerIssueFlagValue,
} from '../constants/worker-portal.constants';
import { WorkerPortalFacadeService } from '../services/worker-portal-facade.service';

interface IssueFlagSelectOption {
  value: WorkerIssueFlagValue;
  label: string;
}

/**
 * Worker progress update form and paginated history panel (`UC-060`, `FE-WP-011`).
 * Preserves form draft text on `409 ConcurrencyConflict` and blocks blind auto-retry on `CommitUnknown`.
 */
@Component({
  selector: 'app-worker-progress-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppFormLabelComponent,
    AppPaginationComponent,
    Button,
    DatePipe,
    FormsModule,
    Message,
    SelectButton,
    Skeleton,
    Tag,
    Textarea,
    TranslatePipe,
  ],
  templateUrl: './worker-progress-panel.html',
})
export class WorkerProgressPanel {
  private readonly navigatePage = injectWorkerPageNavigation();
  protected readonly facade = inject(WorkerPortalFacadeService);
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  protected readonly defaultPageSize = WORKER_PORTAL_DEFAULT_PAGE_SIZE;
  protected readonly noteMaxLength = WORKER_PORTAL_NOTE_MAX_LENGTH;
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';

  protected readonly noteValue = signal<string>('');
  protected readonly issueFlagValue = signal<WorkerIssueFlagValue>('None');
  protected readonly clientNoteError = signal<string | null>(null);
  private readonly localeTick = signal<number>(0);

  /** Localized `SelectButton` options matching `CreateWorkerProgressUpdateRequestDto.issueFlag`. */
  protected readonly issueFlagOptions = computed<IssueFlagSelectOption[]>(() => {
    this.localeTick();
    return WORKER_PORTAL_ISSUE_FLAGS.map((flag) => {
      const key = WORKER_PORTAL_ISSUE_FLAG_KEYS[flag];
      return {
        value: flag,
        label: this.translate ? this.translate.instant(key) : key,
      };
    });
  });

  /** Indicates whether task status is strictly `InProgress` and accepts progress writes. */
  protected readonly isWritable = computed<boolean>(
    () => this.facade.taskDetail()?.status === 'InProgress',
  );

  /** Resolved field error for progress note combining client validation and backend `validationErrors`. */
  protected readonly activeNoteError = computed<string | null>(
    () => this.clientNoteError() ?? this.facade.progressError()?.fieldErrors.note ?? null,
  );

  /** Resolved field error for issue flag from backend `validationErrors`. */
  protected readonly activeIssueFlagError = computed<string | null>(
    () => this.facade.progressError()?.fieldErrors.issueFlag ?? null,
  );

  constructor() {
    const langSub = this.translate?.onLangChange.subscribe(() => {
      this.localeTick.update((v) => v + 1);
    });
    const transSub = this.translate?.onTranslationChange.subscribe(() => {
      this.localeTick.update((v) => v + 1);
    });
    this.destroyRef.onDestroy(() => {
      langSub?.unsubscribe();
      transSub?.unsubscribe();
    });
  }

  /**
   * Resolves semantic translation key for a recorded progress issue flag.
   *
   * @param {string} flag - Backend `issueFlag` value.
   * @returns {string} Semantic translation key.
   */
  protected resolveIssueFlagKey(flag: string): string {
    return resolveWorkerPortalLabelKey(
      WORKER_PORTAL_ISSUE_FLAG_KEYS,
      flag,
      'WorkerPortal.IssueFlag.None',
    );
  }

  /**
   * Resolves PrimeNG tag severity for a progress update issue flag.
   *
   * @param {string} flag - Backend `issueFlag` value.
   * @returns {'secondary' | 'warn' | 'danger'} Tag severity token.
   */
  protected resolveIssueFlagSeverity(flag: string): 'secondary' | 'warn' | 'danger' {
    if (flag === 'MaterialShortage') {
      return 'warn';
    }
    if (flag === 'ToolIssue') {
      return 'danger';
    }
    return 'secondary';
  }

  /**
   * Validates non-whitespace progress note (`<= 1000` chars) and submits update; preserves draft on conflict/error.
   *
   * @returns {Promise<void>}
   */
  protected async onSubmitProgress(): Promise<void> {
    const trimmed = this.noteValue().trim();
    if (trimmed.length === 0) {
      this.clientNoteError.set('Progress note is required.');
      return;
    }
    if (trimmed.length > WORKER_PORTAL_NOTE_MAX_LENGTH) {
      this.clientNoteError.set('Progress note must not exceed 1000 characters.');
      return;
    }
    this.clientNoteError.set(null);

    const saved = await this.facade.submitProgressUpdate(trimmed, this.issueFlagValue());
    if (saved) {
      this.noteValue.set('');
      this.issueFlagValue.set('None');
    }
  }

  /**
   * Updates draft note and clears client validation error.
   *
   * @param {string} value - Textarea input string.
   * @returns {void}
   */
  protected onNoteChange(value: string): void {
    this.noteValue.set(value);
    this.clientNoteError.set(null);
  }

  /**
   * Reloads latest `WorkerTaskDetailDto` and `rowVersion` while preserving the worker's draft note.
   *
   * @returns {Promise<void>}
   */
  protected async onReloadLatestVersion(): Promise<void> {
    await this.facade.refreshTaskDetail();
  }

  /**
   * Verifies progress updates and task state after an ambiguous `CommitUnknown` response.
   *
   * @returns {Promise<void>}
   */
  protected async onVerifyCommitUnknown(): Promise<void> {
    await this.facade.verifyAfterProgressCommitUnknown();
  }

  /**
   * Handles pagination change on the progress updates list.
   *
   * @param {PageChangeEvent} event - Pagination change event.
   * @returns {Promise<void>}
   */
  protected async onProgressPageChange(event: PageChangeEvent): Promise<void> {
    if (!this.navigatePage('Progress', event)) {
      await this.facade.loadProgressUpdatesPage(event.pageIndex + 1);
    }
  }
}
