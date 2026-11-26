import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { LifecycleStageDto } from '@api/models/lifecycle-stage-dto';
import { TranslatePipe } from '@ngx-translate/core';
import { Accordion, AccordionContent, AccordionHeader, AccordionPanel } from 'primeng/accordion';
import { Tag } from 'primeng/tag';

/**
 * Read-only presentation tree rendering a variety lifecycle version's growth stages,
 * seasonal stages, and care actions without any edit or mutation controls.
 */
@Component({
  selector: 'app-variety-lifecycle-tree-view',
  imports: [TranslatePipe, Accordion, AccordionPanel, AccordionHeader, AccordionContent, Tag],
  templateUrl: './variety-lifecycle-tree-view.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VarietyLifecycleTreeView {
  /** Lifecycle growth stages to display in read-only order. */
  readonly stages = input<readonly LifecycleStageDto[]>([]);
  /** Localized message key displayed when no growth stages exist. */
  readonly emptyMessageKey = input<string>('No growth stages defined in this version.');

  protected readonly intervalDaysKey = 'Every {{days}} days';
  protected readonly milestoneKey = 'Milestone: {{milestone}}';
  protected readonly defaultQtyKey = 'Default quantity: {{quantity}}';
  protected readonly defaultQtyWithUnitKey = 'Default quantity: {{quantity}} {{unit}}';
  protected readonly seasonalCountKey = '{{count}} seasonal stages';

  /** Stages sorted ascending by stageOrder without mutating the source input array. */
  protected readonly sortedStages = computed<readonly LifecycleStageDto[]>(() =>
    [...this.stages()]
      .sort((a, b) => (a.stageOrder ?? 0) - (b.stageOrder ?? 0))
      .map((stage) => ({
        ...stage,
        seasonalStages: [...(stage.seasonalStages ?? [])].sort(
          (a, b) => (a.stageOrder ?? 0) - (b.stageOrder ?? 0),
        ),
      })),
  );

  /** Accordion panel keys expanded by default for immediate inspection. */
  protected readonly expandedPanelKeys = computed<string[]>(() =>
    this.sortedStages().map((stage, index) => this.stagePanelKey(index, stage)),
  );

  /**
   * Computes a deterministic Accordion panel identifier for a growth stage.
   *
   * @param index - Zero-based display index.
   * @param stage - Growth stage DTO.
   * @returns {string} Stable Accordion panel value.
   */
  protected stagePanelKey(index: number, stage: LifecycleStageDto): string {
    return stage.id ?? `stage-${stage.stageOrder ?? index}-${index}`;
  }
}
