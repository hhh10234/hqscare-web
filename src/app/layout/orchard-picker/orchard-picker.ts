import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { OwnedOrchardResponse } from '@api/models/owned-orchard-response';
import { AuthService } from '@core/auth/auth.service';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';

/** Session-scoped, paginated orchard selection for the owner application shell. */
@Component({
  selector: 'app-orchard-picker',
  imports: [FormsModule, TranslatePipe, Button, Dialog, InputText, Message],
  templateUrl: './orchard-picker.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrchardPicker {
  protected readonly context = inject(OrchardContextService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly open = signal(false);
  protected readonly search = signal('');
  protected readonly page = signal(1);
  protected readonly totalPages = signal(0);
  protected readonly items = signal<readonly OwnedOrchardResponse[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly locked = computed(
    () => this.context.hasPendingWrites() || this.context.switching(),
  );
  private generation = 0;
  private destroyed = false;

  constructor() {
    effect(() => {
      this.auth.sessionEpoch();
      this.auth.currentRole();
      this.auth.sessionState();
      untracked(() => this.close());
    });
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      ++this.generation;
    });
  }

  /** Opens the paginated selector without changing the active orchard. */
  protected show(): void {
    if (this.locked()) {
      return;
    }
    this.search.set('');
    this.open.set(true);
    void this.load(1);
  }

  /** Discards only the picker search; the current orchard and its drafts remain untouched. */
  protected close(): void {
    ++this.generation;
    this.open.set(false);
    this.items.set([]);
    this.loading.set(false);
    this.error.set(null);
  }

  /**
   * Applies X/Escape visibility events without selecting an orchard.
   * @param visible - Requested dialog visibility.
   */
  protected onVisibilityChange(visible: boolean): void {
    if (!visible) {
      this.close();
    }
  }

  /**
   * Fetches a single server-filtered page and ignores stale session/search completions.
   * @param pageNumber - One-based requested page.
   * @returns {Promise<void>} Resolves after the active page request settles.
   */
  protected async load(pageNumber: number): Promise<void> {
    if (!this.open()) {
      return;
    }
    const generation = ++this.generation;
    const epoch = this.auth.sessionEpoch();
    this.loading.set(true);
    this.error.set(null);
    try {
      const response = await this.context.getOwnedOrchardsPage(pageNumber, this.search());
      if (!this.isCurrent(generation, epoch)) {
        return;
      }
      this.items.set(response.items ?? []);
      this.page.set(pageNumber);
      this.totalPages.set(response.metadata?.totalPages ?? 0);
    } catch {
      if (this.isCurrent(generation, epoch)) {
        this.items.set([]);
        this.error.set('Unable to load your orchards. Please try again.');
      }
    } finally {
      if (this.isCurrent(generation, epoch)) {
        this.loading.set(false);
      }
    }
  }

  /**
   * Requests guarded selection; a rejected discard confirmation keeps the dialog and orchard A.
   * @param orchard - Owned list item selected by the user.
   * @returns {Promise<void>} Resolves after selection or rejection.
   */
  protected async choose(orchard: OwnedOrchardResponse): Promise<void> {
    if (!orchard.id || this.locked() || this.loading()) {
      return;
    }
    const epoch = this.auth.sessionEpoch();
    try {
      const changed = await this.context.selectOrchard(orchard.id);
      if (this.destroyed || this.auth.sessionEpoch() !== epoch) {
        return;
      }
      if (changed) {
        this.close();
      } else if (this.context.isError()) {
        this.error.set('Unable to switch orchards. Please try again.');
      }
    } catch {
      if (!this.destroyed && this.auth.sessionEpoch() === epoch) {
        this.error.set('Unable to switch orchards. Please try again.');
      }
    }
  }

  /**
   * Validates the request's session and picker lifetime before applying its result.
   * @param generation - Captured page request generation.
   * @param epoch - Captured authenticated session epoch.
   * @returns {boolean} Whether the request still belongs to the open selector.
   */
  private isCurrent(generation: number, epoch: number): boolean {
    return (
      !this.destroyed &&
      this.open() &&
      generation === this.generation &&
      this.auth.sessionEpoch() === epoch &&
      this.auth.currentRole() === 'OrchardOwner' &&
      this.auth.sessionState() === 'authenticated'
    );
  }
}
