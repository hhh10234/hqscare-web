import {
  ComponentRef,
  DestroyRef,
  Directive,
  inject,
  input,
  OnChanges,
  OnInit,
  output,
  PendingTasks,
  ViewContainerRef,
} from '@angular/core';
import { LOAD_PHI_EVIDENCE, PhiEvidencePanel } from './season-feature-loaders';

/** Mounts the shared evidence component in the caller’s dialog. */
@Directive({ selector: 'ng-container[appEmbeddedPhiEvidence]' })
export class EmbeddedPhiEvidence implements OnChanges, OnInit {
  private readonly load = inject(LOAD_PHI_EVIDENCE);
  private readonly view = inject(ViewContainerRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly pendingTasks = inject(PendingTasks);
  private component: ComponentRef<PhiEvidencePanel> | undefined;

  readonly embeddedModal = input(false);
  readonly seasonIdInput = input<string | null>(null);
  readonly closed = output<void>();

  ngOnChanges(): void {
    this.syncInputs();
  }

  ngOnInit(): void {
    this.pendingTasks.run(async () => {
      const component = await this.load();
      if (this.destroyRef.destroyed) return;
      const panel = this.view.createComponent(component);
      panel.instance.closed.subscribe(() => this.closed.emit());
      this.component = panel;
      this.syncInputs();
    });
  }

  /** Passes the latest host inputs to the mounted evidence panel. */
  private syncInputs(): void {
    this.component?.setInput(
      'embeddedModal' satisfies keyof PhiEvidencePanel,
      this.embeddedModal(),
    );
    this.component?.setInput(
      'seasonIdInput' satisfies keyof PhiEvidencePanel,
      this.seasonIdInput(),
    );
  }
}
