import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import {
  PhiAssessmentResponse as PhiAssessmentDto,
  PhiAssessmentStatus,
  PhiReasonCode,
} from '@api/models';
import { isValidCalendarDateString } from '@shared/utils/calendar-date.util';
import { Tag } from 'primeng/tag';

export const PHI_STATUS_LABELS: Record<PhiAssessmentStatus, string> = {
  Compliant: 'PHI compliant',
  Violation: 'PHI violation',
  InsufficientEvidence: 'Insufficient PHI evidence',
};

const PHI_REASON_LABELS: Record<PhiReasonCode, string> = {
  HarvestBeforeSafeDate: 'Harvest occurred before the earliest safe date.',
  MissingHarvestEvidence: 'Harvest evidence is missing.',
  MissingApplicationDate: 'The application date is missing.',
  MissingLabelBasis: 'The applicable label evidence is missing.',
  IncompleteApplicationHistory: 'Application history is incomplete.',
  ConflictingNonUseEvidence: 'Non-use evidence conflicts with application evidence.',
  UnverifiedApplicationEvidence: 'Application evidence has not been verified.',
  ConflictingHarvestEvidence: 'Harvest evidence conflicts.',
  ConflictingLabelBasis: 'Applicable label evidence conflicts.',
};

@Component({
  selector: 'app-phi-assessment',
  imports: [DatePipe, Tag, TranslatePipe],
  templateUrl: './phi-assessment.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhiAssessment {
  readonly assessment = input<PhiAssessmentDto | null | undefined>();
  readonly legacyWarning = input(false);
  readonly legacyDetails = input<string | null | undefined>();
  readonly compact = input(false);
  protected readonly status = computed(() => this.assessment()?.status ?? 'InsufficientEvidence');
  protected readonly statuses = PHI_STATUS_LABELS;
  protected readonly reasons = PHI_REASON_LABELS;
  protected readonly earliestDateWarningKey = 'PHI warning: earliest safe harvest date {{date}}';
  protected readonly showLegacyTag = computed<boolean>(() => {
    if (!this.legacyWarning()) {
      return false;
    }
    return !this.assessment() || this.status() === 'Compliant';
  });
  protected readonly localizedLegacyEarliestDate = computed<string | null>(() => {
    const raw = this.legacyDetails()?.trim() ?? '';
    if (!raw || !this.legacyWarning()) {
      return null;
    }
    const assessment = this.assessment();
    const match = /\bearliest safe harvest date\b.*?(\d{4}-\d{2}-\d{2})/i.exec(raw);
    if (!match?.[1] || assessment?.earliestSafeHarvestDate) {
      return null;
    }
    if (!isValidCalendarDateString(match[1])) {
      return match[1];
    }
    const [year, month, day] = match[1].split('-');
    return `${day}/${month}/${year}`;
  });
  protected readonly visibleLegacyDetails = computed<string | null>(() => {
    const raw = this.legacyDetails()?.trim() ?? '';
    if (!raw || !this.legacyWarning()) {
      return null;
    }
    if (this.localizedLegacyEarliestDate()) {
      return null;
    }
    if (/\bpre-?harvest interval evidence is incomplete\b/i.test(raw)) {
      return null;
    }
    const assessment = this.assessment();
    const hasReasons = (assessment?.reasonCodes?.length ?? 0) > 0;
    if (hasReasons && /\b(?:earliest safe harvest date|pre-?harvest interval|phi)\b/i.test(raw)) {
      return null;
    }
    return raw;
  });
}
