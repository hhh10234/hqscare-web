import { DatePipe, Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormsModule,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  DeliveryLotDetailDto,
  PhiEvidenceDetailDto,
  PhiEvidenceInput,
  PhiEvidenceItemDto,
  PhiEvidenceKind,
} from '@api/models';
import { PhiAssessment } from '@core/components/phi-assessment/phi-assessment';
import { AuthService } from '@core/auth/auth.service';
import { featureError, FeatureError } from '@core/http/utils/form-error.util';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  CALENDAR_DATE_REGEX,
  formatLocalDate,
  isValidCalendarDateString,
  parseLocalDate,
} from '@shared/utils/calendar-date.util';
import { formatCalendarDateDisplay } from '../utils/variety-lifecycle.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { combineLatest, map, startWith, switchMap } from 'rxjs';
import { PhiEvidenceLookupSet, PhiEvidenceService } from '../services/phi-evidence.service';

const KINDS: Record<PhiEvidenceKind, string> = {
  Application: 'Pesticide application',
  Coverage: 'Application history coverage',
  NonUse: 'Pesticide non-use',
  HarvestSubstitute: 'Harvest evidence for a legacy lot',
  PlannedHarvest: 'Planned harvest',
  LabelBasis: 'Pesticide label evidence',
  NonPesticideMaterial: 'Non-pesticide material',
};

@Component({
  selector: 'app-phi-evidence',
  imports: [
    Button,
    DatePicker,
    DatePipe,
    FormsModule,
    InputText,
    Message,
    PhiAssessment,
    ReactiveFormsModule,
    RouterLink,
    Select,
    Tag,
    Textarea,
    TranslatePipe,
  ],
  templateUrl: './phi-evidence.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhiEvidence implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(PhiEvidenceService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly location = inject(Location);
  private readonly translate = inject(TranslateService);
  private readonly epoch = this.auth.sessionEpoch();
  private readonly role = this.auth.currentRole();
  private routeGeneration = 0;
  private listGeneration = 0;
  private detailGeneration = 0;

  protected readonly isOwner = this.role === 'OrchardOwner';
  protected readonly isRepresentative = this.role === 'CooperativeRepresentative';
  private readonly kinds = Object.keys(KINDS).filter(this.isKind);
  protected readonly kindOptions = toSignal(
    this.translate.onTranslationRefresh.pipe(
      startWith(undefined),
      switchMap(() => this.translate.get(this.kinds.map((kind) => KINDS[kind]))),
      map((translations: Record<string, unknown>) =>
        this.kinds.map((value) => {
          const key = KINDS[value];
          const label = translations[key];
          return { value, label: typeof label === 'string' ? label : key };
        }),
      ),
    ),
    { initialValue: [] },
  );
  protected readonly kindLabel = KINDS;
  protected readonly registry = ROUTES_REGISTRY;
  protected readonly id = signal<string | null>(null);
  protected readonly lotId = signal<string | null>(null);
  protected readonly relatedLot = signal<DeliveryLotDetailDto | null>(null);
  protected readonly lotError = signal<FeatureError | null>(null);
  protected readonly page = signal(1);
  protected readonly more = signal(false);
  protected readonly rows = signal<PhiEvidenceItemDto[]>([]);
  protected readonly selected = signal<PhiEvidenceDetailDto | null>(null);
  protected readonly latest = computed(() =>
    this.selected()?.revisions.find(
      (revision) => revision.version === this.selected()?.evidence.currentVersion,
    ),
  );
  protected readonly loading = signal(false);
  protected readonly detailLoading = signal(false);
  protected readonly saving = signal(false);
  protected readonly loadError = signal<FeatureError | null>(null);
  protected readonly detailError = signal<FeatureError | null>(null);
  protected readonly mutationError = signal<FeatureError | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly mode = signal<'submit' | 'correct' | null>(null);
  protected readonly kind = signal<PhiEvidenceKind>('NonUse');
  protected readonly showManualIds = signal(false);
  protected readonly lookupSet = signal<PhiEvidenceLookupSet>({
    products: [],
    lots: [],
    labelRevisions: [],
    taskResources: [],
  });
  protected readonly form = this.fb.group({
    deliveryLotId: '',
    inputProductId: '',
    taskResourceId: '',
    date: '',
    endDate: '',
    sourceReference: '',
    sourceContent: '',
    reason: '',
    labelEvidenceRevisionId: '',
    registrationCode: '',
    registrationVersion: '',
    applicationUse: '',
    applicationMethod: '',
    doseUnit: '',
    dose: new FormControl<number | null>(null),
    minimumDose: new FormControl<number | null>(null),
    maximumDose: new FormControl<number | null>(null),
    preHarvestIntervalDays: new FormControl<number | null>(null),
    reEntryApplies: new FormControl<boolean | null>(null),
    reEntryIntervalHours: new FormControl<number | null>(null),
  });
  protected readonly review = this.fb.group({
    verified: new FormControl<boolean | null>(null),
    reason: this.fb.control('', [Validators.required, Validators.maxLength(500)]),
  });
  protected readonly reEntryApplies = toSignal(this.form.controls.reEntryApplies.valueChanges, {
    initialValue: this.form.controls.reEntryApplies.value,
  });
  protected readonly draftDate = toSignal(this.form.controls.date.valueChanges, {
    initialValue: this.form.controls.date.value,
  });
  protected readonly draftEndDate = toSignal(this.form.controls.endDate.valueChanges, {
    initialValue: this.form.controls.endDate.value,
  });
  protected readonly draftProductId = toSignal(this.form.controls.inputProductId.valueChanges, {
    initialValue: this.form.controls.inputProductId.value,
  });

  protected readonly productOptions = computed(() =>
    this.lookupSet().products.map((product) => {
      const details: string[] = [];
      if (product.registrationCode) {
        details.push(product.registrationCode);
      }
      if (product.preHarvestIntervalDays !== null) {
        details.push(`PHI ${product.preHarvestIntervalDays}d`);
      }
      return {
        value: product.id,
        label: details.length
          ? `${product.productName} (${details.join(' · ')})`
          : product.productName,
      };
    }),
  );

  protected readonly lotOptions = computed(() =>
    this.lookupSet().lots.map((lot) => ({
      value: lot.id,
      label: `${lot.lotCode} (${formatCalendarDateDisplay(lot.deliveryDate)})`,
    })),
  );

  protected readonly labelRevisionOptions = computed(() => {
    const selectedProductId = this.draftProductId().trim();
    const revisions = this.lookupSet().labelRevisions;
    const filtered =
      selectedProductId && revisions.some((rev) => rev.inputProductId === selectedProductId)
        ? revisions.filter((rev) => rev.inputProductId === selectedProductId)
        : revisions;
    const productNames = new Map(this.lookupSet().products.map((p) => [p.id, p.productName]));
    return filtered.map((rev) => {
      const productName = rev.inputProductId
        ? (productNames.get(rev.inputProductId) ?? rev.registrationCode ?? rev.id.slice(0, 8))
        : (rev.registrationCode ?? rev.id.slice(0, 8));
      const parts = [productName, `v${rev.version}`];
      if (rev.registrationVersion) {
        parts.push(rev.registrationVersion);
      }
      if (rev.preHarvestIntervalDays !== null) {
        parts.push(`PHI ${rev.preHarvestIntervalDays}d`);
      }
      return { value: rev.id, label: parts.join(' · ') };
    });
  });

  protected readonly taskResourceOptions = computed(() => {
    const productNames = new Map(this.lookupSet().products.map((p) => [p.id, p.productName]));
    return this.lookupSet().taskResources.map((res) => {
      const name = res.inputProductId
        ? (productNames.get(res.inputProductId) ?? res.id.slice(0, 8))
        : res.id.slice(0, 8);
      const dateStr = res.actualApplicationDate
        ? formatCalendarDateDisplay(res.actualApplicationDate)
        : '';
      const label = [name, dateStr, res.sourceReference ?? ''].filter(Boolean).join(' · ');
      return { value: res.id, label: label || res.id };
    });
  });

  ngOnInit(): void {
    combineLatest([this.route.paramMap, this.route.queryParamMap])
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe(([params, query]) => {
        this.routeGeneration++;
        const id = params.get('id');
        const lotId = query.get('lotId');
        this.id.set(isValidUuid(id) ? id : null);
        this.lotId.set(isValidUuid(lotId) ? lotId : null);
        this.page.set(1);
        this.rows.set([]);
        this.selected.set(null);
        this.relatedLot.set(null);
        this.lotError.set(null);
        this.mode.set(null);
        this.showManualIds.set(false);
        this.saving.set(false);
        this.detailLoading.set(false);
        this.notice.set(null);
        this.mutationError.set(null);
        this.detailError.set(null);
        void this.load();
        if (id && isValidUuid(id)) {
          void this.loadLookups(id);
        }
        if (isValidUuid(lotId)) void this.refreshLot(lotId);
      });
  }

  private async loadLookups(cropSeasonId: string): Promise<void> {
    if (typeof this.api.lookups !== 'function') {
      return;
    }
    const route = this.routeGeneration;
    const owns = (): boolean => this.owns(route);
    if (!owns()) {
      return;
    }
    try {
      const lookups = await this.api.lookups(cropSeasonId, owns);
      if (owns()) {
        this.lookupSet.set(lookups);
      }
    } catch {
      // Lookups are optional enhancements over manual UUID fallback.
    }
  }

  protected toggleManualIds(): void {
    this.showManualIds.update((open) => !open);
  }

  protected calendarDateValue(isoDate: string): Date | null {
    return parseLocalDate(isoDate);
  }

  protected onCalendarDatePicked(controlName: 'date' | 'endDate', picked: Date | null): void {
    const formatted =
      picked instanceof Date && !Number.isNaN(picked.getTime())
        ? (formatLocalDate(picked) ?? '')
        : '';
    this.form.controls[controlName].setValue(formatted);
    this.form.controls[controlName].markAsDirty();
  }

  protected onCalendarDateInput(controlName: 'date' | 'endDate', event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) {
      return;
    }
    const raw = event.target.value.trim();
    if (!raw) {
      this.form.controls[controlName].setValue('');
      return;
    }
    const dmy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);
    const iso = dmy ? `${dmy[3]}-${dmy[2]}-${dmy[1]}` : CALENDAR_DATE_REGEX.test(raw) ? raw : '';
    if (iso && isValidCalendarDateString(iso)) {
      this.form.controls[controlName].setValue(iso);
      this.form.controls[controlName].markAsDirty();
    }
  }

  protected formatDisplayDate(isoDate: string | null | undefined): string {
    return formatCalendarDateDisplay(isoDate);
  }

  protected displayActor(actor: string | null | undefined): string | null {
    const trimmed = actor?.trim();
    if (!trimmed || isValidUuid(trimmed)) {
      return null;
    }
    return trimmed;
  }

  protected resolveLotName(lotId: string | null | undefined): string {
    if (!lotId) {
      return '—';
    }
    const found = this.lookupSet().lots.find((lot) => lot.id === lotId);
    return found ? `${found.lotCode} (${formatCalendarDateDisplay(found.deliveryDate)})` : lotId;
  }

  protected resolveProductName(productId: string | null | undefined): string {
    if (!productId) {
      return '—';
    }
    const found = this.lookupSet().products.find((product) => product.id === productId);
    return found
      ? found.registrationCode
        ? `${found.productName} (${found.registrationCode})`
        : found.productName
      : productId;
  }

  protected resolveTaskResourceName(taskResourceId: string | null | undefined): string {
    if (!taskResourceId) {
      return '—';
    }
    const found = this.taskResourceOptions().find((opt) => opt.value === taskResourceId);
    return found?.label ?? taskResourceId;
  }

  protected resolveLabelRevisionName(revisionId: string | null | undefined): string {
    if (!revisionId) {
      return '—';
    }
    const found = this.labelRevisionOptions().find((opt) => opt.value === revisionId);
    return found?.label ?? revisionId;
  }

  /**
   * Narrows a value to a supported evidence kind.
   * @param value - Candidate kind.
   * @returns {boolean} Whether the candidate is supported.
   */
  private isKind(value: string): value is PhiEvidenceKind {
    return Object.prototype.hasOwnProperty.call(KINDS, value);
  }

  /**
   * Checks whether the request still belongs to this role and season.
   * @param generation - Captured route generation.
   * @returns {boolean} Whether the request may affect the page.
   */
  private owns(generation: number): boolean {
    return (
      !this.destroy.destroyed &&
      generation === this.routeGeneration &&
      this.auth.sessionEpoch() === this.epoch &&
      this.auth.currentRole() === this.role &&
      (this.isOwner || this.isRepresentative)
    );
  }

  /**
   * Moves one page in the evidence history.
   * @param delta - Signed one-page movement.
   */
  protected changePage(delta: number): void {
    if (this.loading() || this.page() + delta < 1 || (delta > 0 && !this.more())) return;
    this.page.update((page) => page + delta);
    void this.load();
  }

  /**
   * Loads the visible evidence page for the current season.
   * @returns {Promise<void>} Completion of the current list read.
   */
  protected async load(): Promise<void> {
    const cropSeasonId = this.id();
    const route = this.routeGeneration;
    const request = ++this.listGeneration;
    /** @returns {boolean} Whether the list response is still current. */
    const owns = (): boolean => this.owns(route) && request === this.listGeneration;
    if (!cropSeasonId || !owns()) return;
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const result = await this.api.list(cropSeasonId, this.page(), owns);
      if (!owns()) return;
      this.rows.set(result.items);
      this.more.set(result.metadata.hasNextPage);
    } catch (error: unknown) {
      if (owns()) this.loadError.set(featureError(error));
    } finally {
      if (owns()) this.loading.set(false);
    }
  }

  /**
   * Opens an evidence record and resets the decision for the requested revision.
   * @param evidenceId - Selected evidence record.
   * @returns {Promise<void>} Completion of the current detail read.
   */
  protected async open(evidenceId: string): Promise<void> {
    this.selected.set(null);
    this.mode.set(null);
    this.notice.set(null);
    this.mutationError.set(null);
    this.review.reset();
    await this.refreshDetail(evidenceId);
  }

  /**
   * Fetches the latest detail while discarding results from superseded selections.
   * @param evidenceId - Requested evidence record.
   * @returns {Promise<void>} Completion of the current detail read.
   */
  private async refreshDetail(evidenceId: string): Promise<void> {
    const cropSeasonId = this.id();
    const route = this.routeGeneration;
    const request = ++this.detailGeneration;
    /** @returns {boolean} Whether the detail response is still current. */
    const owns = (): boolean => this.owns(route) && request === this.detailGeneration;
    if (!cropSeasonId || !owns()) return;
    this.detailLoading.set(true);
    this.detailError.set(null);
    try {
      const detail = await this.api.detail(cropSeasonId, evidenceId, owns);
      if (owns()) this.selected.set(detail);
    } catch (error: unknown) {
      if (owns()) this.detailError.set(featureError(error));
    } finally {
      if (owns()) this.detailLoading.set(false);
    }
  }

  /**
   * Reads the assessment of a lot affected by the current evidence scope.
   * @param lotId - Lot linked from its detail or the evidence document.
   * @returns {Promise<void>} Completion of the assessment read.
   */
  private async refreshLot(lotId: string): Promise<void> {
    const route = this.routeGeneration;
    /** @returns {boolean} Whether the returned lot still belongs to this page. */
    const owns = (): boolean => this.owns(route);
    const seasonId = this.id();
    if (!owns() || !seasonId) return;
    this.lotError.set(null);
    this.relatedLot.set(null);
    try {
      const result = await this.api.lot(lotId, owns);
      if (owns() && result.cropSeasonId === seasonId) this.relatedLot.set(result);
    } catch (error: unknown) {
      if (owns()) this.lotError.set(featureError(error));
    }
  }

  /**
   * Starts a new submission or initializes the owner draft from the active revision.
   * @param mode - Owner form operation.
   */
  protected edit(mode: 'submit' | 'correct'): void {
    if (!this.isOwner || this.saving() || this.detailLoading()) return;
    this.mutationError.set(null);
    this.notice.set(null);
    this.form.reset();
    const detail = this.selected();
    const revision = this.latest();
    if (mode === 'correct') {
      if (!detail || !revision) return;
      this.kind.set(detail.evidence.kind);
      const { reEntryIntervalHours, ...fields } = revision;
      this.form.patchValue({
        ...fields,
        endDate: revision.endDate ?? '',
        registrationCode: revision.registrationCode ?? '',
        registrationVersion: revision.registrationVersion ?? '',
        applicationUse: revision.applicationUse ?? '',
        applicationMethod: revision.applicationMethod ?? '',
        doseUnit: revision.doseUnit ?? '',
        labelEvidenceRevisionId: revision.labelEvidenceRevisionId ?? '',
        reEntryIntervalHours,
        reEntryApplies:
          detail.evidence.kind === 'LabelBasis' && reEntryIntervalHours !== null ? true : null,
      });
    } else {
      this.kind.set(this.lotId() ? 'HarvestSubstitute' : 'NonUse');
      this.form.controls.deliveryLotId.setValue(this.lotId() ?? '');
    }
    this.mode.set(mode);
  }

  /**
   * Changes the draft evidence type.
   * @param value - Selected type.
   */
  protected changeKind(value: unknown): void {
    if (this.mode() === 'submit' && typeof value === 'string' && this.isKind(value)) {
      this.kind.set(value);
    }
  }

  /**
   * Closes the editable draft.
   */
  protected cancel(): void {
    if (!this.saving()) this.mode.set(null);
  }

  /**
   * Returns to the source page for a lot link.
   */
  protected back(): void {
    this.location.back();
  }

  /**
   * Submits an owner draft or records the cooperative's decision on the current version.
   * @returns {Promise<void>} Completion of the mutation and read-back.
   */
  protected async save(): Promise<void> {
    const cropSeasonId = this.id();
    const route = this.routeGeneration;
    const selected = this.selected();
    const mode = this.mode();
    /** @returns {boolean} Whether the mutation still owns this season's page. */
    const owns = (): boolean => this.owns(route);
    if (!cropSeasonId || !owns() || this.saving() || this.detailLoading()) return;
    const raw = this.form.getRawValue();
    const decision = this.review.getRawValue();
    const kind = this.kind();
    const token = selected?.rowVersion;
    if (mode && (!this.isOwner || (mode === 'correct' && !token))) return;
    if (
      !mode &&
      (!this.isRepresentative ||
        !selected ||
        selected.evidence.currentStatus !== 'Pending' ||
        decision.verified === null ||
        !decision.reason.trim() ||
        this.review.invalid)
    )
      return;
    const content = mode ? this.content() : null;
    if (mode && !content) {
      this.mutationError.set({
        key: 'Complete the required evidence fields and check their values.',
        fields: {},
        conflict: false,
      });
      return;
    }
    this.saving.set(true);
    this.notice.set(null);
    this.mutationError.set(null);
    try {
      const mutation =
        mode === 'submit'
          ? await this.api.submit(
              cropSeasonId,
              {
                kind,
                content,
                deliveryLotId: kind === 'HarvestSubstitute' ? raw.deliveryLotId.trim() : null,
                inputProductId:
                  kind === 'Application' || kind === 'LabelBasis' || kind === 'NonPesticideMaterial'
                    ? raw.inputProductId.trim() || null
                    : null,
                taskResourceId:
                  kind === 'Application' || kind === 'NonPesticideMaterial'
                    ? raw.taskResourceId.trim() || null
                    : null,
              },
              owns,
            )
          : mode === 'correct' && selected
            ? await this.api.correct(
                cropSeasonId,
                selected.evidence.id,
                { content, rowVersion: token ?? null },
                owns,
              )
            : selected &&
              (await this.api.review(
                cropSeasonId,
                selected.evidence.id,
                {
                  version: selected.evidence.currentVersion,
                  verified: decision.verified,
                  reason: decision.reason.trim(),
                },
                owns,
              ));
      if (!owns()) return;
      this.mode.set(null);
      this.review.reset();
      this.notice.set('PHI evidence saved.');
      this.selected.set(null);
      const evidenceId = mutation?.id ?? selected?.evidence.id;
      const lotId = this.lotId() ?? selected?.evidence.deliveryLotId;
      await Promise.all([
        this.load(),
        this.loadLookups(cropSeasonId),
        evidenceId ? this.refreshDetail(evidenceId) : undefined,
        lotId ? this.refreshLot(lotId) : undefined,
      ]);
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = featureError(error);
      this.mutationError.set(failure);
      if (failure?.conflict && selected) {
        this.selected.set(null);
        this.review.controls.verified.reset();
        await Promise.all([this.load(), this.refreshDetail(selected.evidence.id)]);
      }
    } finally {
      if (owns()) this.saving.set(false);
    }
  }

  /**
   * Validates and serializes evidence fields according to the selected kind.
   * @returns {PhiEvidenceInput | null} Wire content, or null when the draft is invalid.
   */
  private content(): PhiEvidenceInput | null {
    const raw = this.form.getRawValue();
    const { date, endDate, reason, sourceReference, sourceContent } = raw;
    const kind = this.kind();
    const submitting = this.mode() === 'submit';
    const range = kind === 'Coverage' || kind === 'NonUse';
    const label = kind === 'LabelBasis';
    const application = kind === 'Application';
    const material = kind === 'NonPesticideMaterial';
    const today = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    if (
      !isValidCalendarDateString(date) ||
      date === '0001-01-01' ||
      (!label && kind !== 'PlannedHarvest' && date > today) ||
      ((range || (label && endDate)) &&
        (!isValidCalendarDateString(endDate) || endDate < date || (range && endDate > today))) ||
      !reason.trim() ||
      reason.trim().length > 500 ||
      !sourceReference.trim() ||
      sourceReference.trim().length > 300 ||
      !sourceContent.trim() ||
      sourceContent.trim().length > 8000
    )
      return null;
    if (
      submitting &&
      ((kind === 'HarvestSubstitute' && !isValidUuid(raw.deliveryLotId.trim())) ||
        ((label || application || (material && raw.inputProductId.trim())) &&
          !isValidUuid(raw.inputProductId.trim())) ||
        ((material || (application && raw.taskResourceId.trim())) &&
          !isValidUuid(raw.taskResourceId.trim())))
    )
      return null;
    const content: PhiEvidenceInput = {
      date,
      endDate: range || label ? endDate || null : null,
      reason: reason.trim(),
      sourceReference: sourceReference.trim(),
      sourceContent: sourceContent.trim(),
    };
    if (label) {
      const {
        minimumDose,
        maximumDose,
        preHarvestIntervalDays,
        reEntryApplies,
        reEntryIntervalHours,
      } = raw;
      if (
        !raw.registrationCode.trim() ||
        !raw.registrationVersion.trim() ||
        !raw.applicationUse.trim() ||
        !raw.applicationMethod.trim() ||
        !raw.doseUnit.trim() ||
        minimumDose === null ||
        maximumDose === null ||
        !validDose(minimumDose) ||
        !validDose(maximumDose) ||
        minimumDose > maximumDose ||
        !validInterval(preHarvestIntervalDays) ||
        reEntryApplies === null ||
        (reEntryApplies && !validInterval(reEntryIntervalHours))
      )
        return null;
      return {
        ...content,
        registrationCode: raw.registrationCode.trim(),
        registrationVersion: raw.registrationVersion.trim(),
        applicationUse: raw.applicationUse.trim(),
        applicationMethod: raw.applicationMethod.trim(),
        doseUnit: raw.doseUnit.trim(),
        minimumDose,
        maximumDose,
        preHarvestIntervalDays,
        reEntryApplies,
        reEntryIntervalHours: reEntryApplies ? reEntryIntervalHours : null,
      };
    }
    if (!application) return content;
    const revisionId = raw.labelEvidenceRevisionId.trim();
    if ((revisionId && !isValidUuid(revisionId)) || (raw.dose !== null && !validDose(raw.dose)))
      return null;
    return {
      ...content,
      labelEvidenceRevisionId: revisionId || null,
      dose: raw.dose,
      doseUnit: raw.doseUnit.trim() || null,
      applicationUse: raw.applicationUse.trim() || null,
      applicationMethod: raw.applicationMethod.trim() || null,
    };
  }
}

/**
 * Checks that the value matches the evidence dose scale and supported range.
 * @param value - Entered dose.
 * @returns {boolean} Whether the dose can be serialized.
 */
function validDose(value: number): boolean {
  return value > 0 && value <= 99999999.9999 && /^\d+(\.\d{1,4})?$/.test(String(value));
}

/**
 * Checks an interval without treating a missing value as zero.
 * @param value - Entered number of days or hours.
 * @returns {boolean} Whether the value is a valid interval.
 */
function validInterval(value: number | null): boolean {
  return value !== null && Number.isInteger(value) && value >= 0 && value <= 3650;
}
