import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { PaginatedListOfCareTaskProgressUpdateResponse as ProgressPage } from '@api/models/paginated-list-of-care-task-progress-update-response';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { CareTaskService } from '../services/care-task.service';

@Component({
  selector: 'app-care-task-progress-panel',
  imports: [Button, DatePipe, Message, TranslatePipe],
  templateUrl: './care-task-progress-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
})
export class CareTaskProgressPanel {
  readonly taskId = input.required<string>();
  readonly rowVersion = input.required<string>();

  private readonly service = inject(CareTaskService);
  private readonly destroyRef = inject(DestroyRef);
  private request = 0;

  protected readonly pageLabel = 'Page {{page}} of {{total}}';
  protected readonly page = signal<ProgressPage | null>(null);
  protected readonly failedPage = signal<number | null>(null);

  constructor() {
    effect(() => {
      this.taskId();
      this.rowVersion();
      untracked(() => void this.load(1));
    });
  }

  /**
   * Replaces the visible page only while this request owns the current task version.
   * @param pageNumber - One-based page to load or retry.
   * @returns {Promise<void>} Resolves after handling the current result or ignoring a stale one.
   */
  async load(pageNumber: number): Promise<void> {
    const id = this.taskId();
    const version = this.rowVersion();
    const request = ++this.request;
    const owns = (): boolean =>
      !this.destroyRef.destroyed &&
      request === this.request &&
      id === this.taskId() &&
      version === this.rowVersion();

    this.page.set(null);
    this.failedPage.set(null);
    const result = await this.service.getProgressUpdates(id, pageNumber, owns);
    if (!owns()) return;
    if (result.ok) {
      this.page.set(result.value);
    } else if (result.error.kind !== 'discarded') {
      this.failedPage.set(pageNumber);
    }
  }
}
