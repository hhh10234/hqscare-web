import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { PhiEvidenceDetailDto, PhiEvidenceRevisionDto } from '@api/models';
import { AuthService } from '@core/auth/auth.service';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { providePrimeNG } from 'primeng/config';
import { Select } from 'primeng/select';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import { onTestFinished } from 'vitest';
import { PhiEvidenceService } from '../services/phi-evidence.service';
import { PhiEvidence } from './phi-evidence';

const seasonId = '11111111-1111-4111-8111-111111111111';
const evidenceId = '22222222-2222-4222-8222-222222222222';
const zoneId = '33333333-3333-4333-8333-333333333333';
const lotId = '44444444-4444-4444-8444-444444444444';
const revision: PhiEvidenceRevisionDto = {
  id: '55555555-5555-4555-8555-555555555555',
  version: 1,
  status: 'Pending',
  date: '2026-11-10',
  endDate: '2026-11-15',
  reason: 'Field record',
  sourceReference: 'Field log 14',
  sourceContent: 'Recorded check',
  registrationCode: null,
  registrationVersion: null,
  applicationMethod: null,
  applicationUse: null,
  labelEvidenceRevisionId: null,
  dose: null,
  doseUnit: null,
  minimumDose: null,
  maximumDose: null,
  preHarvestIntervalDays: null,
  reEntryIntervalHours: null,
  reviewReason: null,
  reviewedAt: null,
  reviewedBy: null,
  submittedAt: '2026-11-15T03:00:00Z',
  submittedBy: 'owner',
};
const detail: PhiEvidenceDetailDto = {
  evidence: {
    id: evidenceId,
    cropSeasonId: seasonId,
    zoneId,
    varietyId: zoneId,
    currentStatus: 'Pending',
    currentVersion: 1,
    kind: 'NonUse',
    deliveryLotId: null,
    inputProductId: null,
    taskResourceId: null,
  },
  rowVersion: 'AAAAAAAAB9E=',
  revisions: [revision],
};

describe('PhiEvidence', () => {
  const api = {
    lot: vi.fn(),
    list: vi.fn(),
    detail: vi.fn(),
    submit: vi.fn(),
    correct: vi.fn(),
    review: vi.fn(),
  };
  const role = signal('OrchardOwner');
  const params = new BehaviorSubject(convertToParamMap({ id: seasonId }));
  const query = new BehaviorSubject(convertToParamMap({}));

  /**
   * Selects a labeled option through the real PrimeNG combobox keyboard controls.
   * @param fixture - Mounted evidence page.
   * @param id - Combobox DOM ID.
   * @param label - Visible option label.
   * @returns {Promise<void>} Resolves after selection and its overlay lifecycle.
   */
  async function chooseOption(
    fixture: ComponentFixture<PhiEvidence>,
    id: string,
    label: string,
  ): Promise<void> {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
      onTestFinished(() => {
        Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      });
    }
    const root: HTMLElement = fixture.nativeElement;
    const combobox = root.querySelector<HTMLElement>(`#${id}[role="combobox"]`);
    const select = fixture.debugElement
      .queryAll(By.directive(Select))
      .map((element) => element.injector.get(Select))
      .find((instance) => instance.inputId === id);
    if (!combobox || !select) {
      throw new Error(`PrimeNG combobox ${id} was not rendered`);
    }
    expect(combobox.getAttribute('aria-labelledby')).toBe(`${id}-label`);

    const shown = firstValueFrom(select.onShow);
    combobox.focus();
    combobox.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Home', code: 'Home', bubbles: true, cancelable: true }),
    );
    await shown;
    await fixture.whenStable();

    const listboxId = combobox.getAttribute('aria-controls');
    const listbox = listboxId ? root.ownerDocument.getElementById(listboxId) : null;
    expect(listbox?.getAttribute('role')).toBe('listbox');
    const options = Array.from(listbox?.querySelectorAll('[role="option"]') ?? []);
    const index = options.findIndex((option) => option.getAttribute('aria-label') === label);
    expect(index).toBeGreaterThanOrEqual(0);
    for (let step = 0; step < index; step++) {
      combobox.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          code: 'ArrowDown',
          bubbles: true,
          cancelable: true,
        }),
      );
    }
    await fixture.whenStable();
    expect(combobox.getAttribute('aria-activedescendant')).toBe(options[index].id);

    // Let the widget finish closing before a later selection reopens the same combobox.
    const hidden = firstValueFrom(select.onHide);
    combobox.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        bubbles: true,
        cancelable: true,
      }),
    );
    await hidden;
    await fixture.whenStable();
  }

  beforeEach(() => {
    vi.resetAllMocks();
    role.set('OrchardOwner');
    params.next(convertToParamMap({ id: seasonId }));
    query.next(convertToParamMap({}));
    api.list.mockResolvedValue({ items: [detail.evidence], metadata: { hasNextPage: true } });
    api.detail.mockResolvedValue(detail);
    api.lot.mockResolvedValue({ id: lotId, cropSeasonId: seasonId, lotCode: 'LOT-01' });
    api.submit.mockResolvedValue({ id: evidenceId });
    api.correct.mockResolvedValue({ id: evidenceId });
    api.review.mockResolvedValue({ id: evidenceId });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideTranslateService(),
        providePrimeNG({ overlayOptions: { motionOptions: { disabled: true } } }),
        { provide: ActivatedRoute, useValue: { paramMap: params, queryParamMap: query } },
        { provide: AuthService, useValue: { sessionEpoch: signal(1), currentRole: role } },
        { provide: PhiEvidenceService, useValue: api },
      ],
    });
  });

  it('switches the evidence kind and shows REI hours only when REI applies', async () => {
    const translate = TestBed.inject(TranslateService);
    await firstValueFrom(translate.use('en'));
    const fixture = TestBed.createComponent(PhiEvidence);
    await fixture.whenStable();
    const page = fixture.componentInstance;
    page['edit']('submit');
    await fixture.whenStable();

    await chooseOption(fixture, 'phi-evidence-kind', 'Pesticide label evidence');
    expect(page['kind']()).toBe('LabelBasis');
    const root: HTMLElement = fixture.nativeElement;
    const kindCombobox = root.querySelector('#phi-evidence-kind');
    const reiCombobox = root.querySelector('#phi-evidence-rei');
    expect(reiCombobox?.textContent?.trim()).toBe('Choose a value');
    const reiApplies = page['form'].controls.reEntryApplies;
    expect(reiApplies.value).toBeNull();
    expect(root.querySelector('[formControlName="reEntryIntervalHours"]')).toBeNull();

    await chooseOption(fixture, 'phi-evidence-rei', 'Yes');
    expect(reiApplies.value).toBe(true);
    expect(reiCombobox?.textContent?.trim()).toBe('Yes');
    expect(root.querySelector('[formControlName="reEntryIntervalHours"]')).toBeTruthy();

    translate.setTranslation('vi', {
      'Pesticide label evidence': 'Căn cứ nhãn thuốc bảo vệ thực vật',
      'Choose a value': 'Chọn một giá trị',
      Yes: 'Có',
      No: 'Không',
    });
    await firstValueFrom(translate.use('vi'));
    await fixture.whenStable();
    expect(kindCombobox?.textContent?.trim()).toBe('Căn cứ nhãn thuốc bảo vệ thực vật');
    expect(reiCombobox?.textContent?.trim()).toBe('Có');

    await chooseOption(fixture, 'phi-evidence-rei', 'Không');
    expect(reiApplies.value).toBe(false);
    expect(reiCombobox?.textContent?.trim()).toBe('Không');
    expect(root.querySelector('[formControlName="reEntryIntervalHours"]')).toBeNull();
    await chooseOption(fixture, 'phi-evidence-rei', 'Chọn một giá trị');
    expect(reiApplies.value).toBeNull();
    expect(reiCombobox?.textContent?.trim()).toBe('Chọn một giá trị');
    expect(root.querySelector('[formControlName="reEntryIntervalHours"]')).toBeNull();
  });

  it('prefills a legacy lot submission and requests the saved detail', async () => {
    query.next(convertToParamMap({ lotId }));
    const fixture = TestBed.createComponent(PhiEvidence);
    await fixture.whenStable();
    const page = fixture.componentInstance;
    page['edit']('submit');
    page['form'].patchValue({
      date: '2026-11-10',
      reason: 'A reason',
      sourceReference: 'A source',
      sourceContent: 'A record',
    });
    await page['save']();
    expect(api.submit).toHaveBeenCalledWith(
      seasonId,
      {
        kind: 'HarvestSubstitute',
        deliveryLotId: lotId,
        inputProductId: null,
        taskResourceId: null,
        content: {
          date: '2026-11-10',
          endDate: null,
          reason: 'A reason',
          sourceReference: 'A source',
          sourceContent: 'A record',
        },
      },
      expect.any(Function),
    );
    expect(api.detail).toHaveBeenCalledWith(seasonId, evidenceId, expect.any(Function));
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(api.lot).toHaveBeenCalledTimes(2);
    expect(api.review).not.toHaveBeenCalled();
  });

  it('refreshes a stale correction token while keeping the edited content', async () => {
    const fixture = TestBed.createComponent(PhiEvidence);
    await fixture.whenStable();
    const page = fixture.componentInstance;
    await page['open'](evidenceId);
    page['edit']('correct');
    page['form'].controls.reason.setValue('Updated notes');
    api.correct.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 409, error: { errorCode: 'Common.ConcurrencyConflict' } }),
    );
    api.detail.mockResolvedValueOnce({ ...detail, rowVersion: 'AAAAAAAAB9I=' });
    await page['save']();
    expect(api.correct).toHaveBeenCalledWith(
      seasonId,
      evidenceId,
      {
        rowVersion: detail.rowVersion,
        content: expect.objectContaining({ reason: 'Updated notes' }),
      },
      expect.any(Function),
    );
    expect(api.correct).toHaveBeenCalledTimes(1);
    expect(page['form'].controls.reason.value).toBe('Updated notes');
    expect(page['selected']()?.rowVersion).toBe('AAAAAAAAB9I=');
    expect(page['mutationError']()?.conflict).toBe(true);
  });

  it('keeps an unspecified entry interval unset until the owner chooses and sends a numeric zero intact', async () => {
    const label = {
      ...revision,
      registrationCode: 'REG-12',
      registrationVersion: '2026',
      applicationUse: 'Fruit',
      applicationMethod: 'Spray',
      minimumDose: 1,
      maximumDose: 2,
      doseUnit: 'ml',
      preHarvestIntervalDays: 0,
      reEntryIntervalHours: null,
    };
    api.detail.mockResolvedValue({
      ...detail,
      evidence: { ...detail.evidence, kind: 'LabelBasis' },
      revisions: [label],
    });
    const fixture = TestBed.createComponent(PhiEvidence);
    await fixture.whenStable();
    const page = fixture.componentInstance;
    await page['open'](evidenceId);
    page['edit']('correct');
    expect(page['form'].controls.reEntryApplies.value).toBeNull();
    await page['save']();
    expect(api.correct).not.toHaveBeenCalled();
    page['form'].patchValue({ reEntryApplies: true, reEntryIntervalHours: 0 });
    await page['save']();
    expect(api.correct).toHaveBeenCalledWith(
      seasonId,
      evidenceId,
      {
        rowVersion: detail.rowVersion,
        content: expect.objectContaining({
          preHarvestIntervalDays: 0,
          reEntryApplies: true,
          reEntryIntervalHours: 0,
        }),
      },
      expect.any(Function),
    );
  });

  it.each([
    { kind: 'Coverage', fields: { endDate: '2026-11-15' }, expected: { endDate: '2026-11-15' } },
    { kind: 'NonUse', fields: { endDate: '2026-11-15' }, expected: { endDate: '2026-11-15' } },
    {
      kind: 'PlannedHarvest',
      fields: { date: '2099-11-10' },
      expected: { date: '2099-11-10', endDate: null },
    },
    {
      kind: 'NonPesticideMaterial',
      fields: { taskResourceId: lotId },
      expected: { date: '2026-11-10' },
    },
    {
      kind: 'Application',
      fields: {
        taskResourceId: lotId,
        inputProductId: zoneId,
        labelEvidenceRevisionId: revision.id,
        dose: 1.25,
        doseUnit: 'ml',
        applicationUse: 'Fruit',
        applicationMethod: 'Spray',
      },
      expected: {
        labelEvidenceRevisionId: revision.id,
        dose: 1.25,
        doseUnit: 'ml',
        applicationUse: 'Fruit',
        applicationMethod: 'Spray',
      },
    },
    {
      kind: 'Application',
      fields: { inputProductId: zoneId },
      expected: {
        labelEvidenceRevisionId: null,
        dose: null,
        doseUnit: null,
        applicationUse: null,
        applicationMethod: null,
      },
    },
    {
      kind: 'LabelBasis',
      fields: {
        inputProductId: zoneId,
        registrationCode: 'REG-12',
        registrationVersion: '2026',
        applicationUse: 'Fruit',
        applicationMethod: 'Spray',
        doseUnit: 'ml',
        minimumDose: 1,
        maximumDose: 2,
        preHarvestIntervalDays: 0,
        reEntryApplies: false,
      },
      expected: { preHarvestIntervalDays: 0, reEntryApplies: false, reEntryIntervalHours: null },
    },
  ])('serializes only relevant fields for $kind', async ({ kind, fields, expected }) => {
    const fixture = TestBed.createComponent(PhiEvidence);
    await fixture.whenStable();
    const page = fixture.componentInstance;
    page['edit']('submit');
    page['changeKind'](kind);
    page['form'].patchValue({
      date: '2026-11-10',
      reason: 'A reason',
      sourceReference: 'A source',
      sourceContent: 'A record',
      ...fields,
    });
    await page['save']();
    expect(api.submit).toHaveBeenCalledWith(
      seasonId,
      expect.objectContaining({ kind, content: expect.objectContaining(expected) }),
      expect.any(Function),
    );
  });

  it.each([
    { kind: 'Coverage', fields: { endDate: '2026-11-09' } },
    { kind: 'NonUse', fields: { endDate: '2099-11-15' } },
    { kind: 'PlannedHarvest', fields: { date: '0001-01-01' } },
    { kind: 'PlannedHarvest', fields: { date: 'invalid' } },
    { kind: 'Application', fields: { date: '2099-11-10', inputProductId: zoneId } },
    { kind: 'Application', fields: { inputProductId: 'invalid' } },
    { kind: 'Application', fields: { inputProductId: zoneId, labelEvidenceRevisionId: 'invalid' } },
    { kind: 'Application', fields: { inputProductId: zoneId, dose: 0 } },
    { kind: 'Application', fields: { inputProductId: zoneId, dose: 0.00001 } },
    { kind: 'NonPesticideMaterial', fields: { taskResourceId: 'invalid' } },
    { kind: 'HarvestSubstitute', fields: { deliveryLotId: '' } },
    { kind: 'PlannedHarvest', fields: { sourceContent: '' } },
    { kind: 'PlannedHarvest', fields: { sourceReference: 'x'.repeat(301) } },
    { kind: 'PlannedHarvest', fields: { reason: 'x'.repeat(501) } },
    {
      kind: 'LabelBasis',
      fields: {
        inputProductId: zoneId,
        registrationCode: 'REG-12',
        registrationVersion: '2026',
        applicationUse: 'Fruit',
        applicationMethod: 'Spray',
        doseUnit: 'ml',
        minimumDose: 2,
        maximumDose: 1,
        preHarvestIntervalDays: 0,
        reEntryApplies: false,
      },
    },
  ])('keeps invalid $kind evidence in the editor', async ({ kind, fields }) => {
    const fixture = TestBed.createComponent(PhiEvidence);
    await fixture.whenStable();
    const page = fixture.componentInstance;
    page['edit']('submit');
    page['changeKind'](kind);
    page['form'].patchValue({
      date: '2026-11-10',
      reason: 'A reason',
      sourceReference: 'A source',
      sourceContent: 'A record',
      ...fields,
    });
    await page['save']();
    expect(page['mutationError']()?.key).toBe(
      'Complete the required evidence fields and check their values.',
    );
    expect(api.submit).not.toHaveBeenCalled();
    page['cancel']();
    expect(page['mode']()).toBeNull();
  });

  it('keeps the review reason and refreshes the revision after a stale review', async () => {
    role.set('CooperativeRepresentative');
    const fixture = TestBed.createComponent(PhiEvidence);
    await fixture.whenStable();
    const page = fixture.componentInstance;
    await page['open'](evidenceId);
    page['review'].setValue({ verified: true, reason: 'Checked log' });
    api.review.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 409, error: { errorCode: 'Common.ConcurrencyConflict' } }),
    );
    api.detail.mockResolvedValueOnce({
      ...detail,
      evidence: { ...detail.evidence, currentVersion: 2 },
    });
    await page['save']();
    expect(api.review).toHaveBeenCalledTimes(1);
    expect(page['review'].getRawValue()).toEqual({ reason: 'Checked log', verified: null });
    expect(page['selected']()?.evidence.currentVersion).toBe(2);
  });

  it('paginates evidence and reviews the displayed revision as the cooperative', async () => {
    role.set('CooperativeRepresentative');
    const fixture = TestBed.createComponent(PhiEvidence);
    await fixture.whenStable();
    const page = fixture.componentInstance;
    page['changePage'](1);
    await fixture.whenStable();
    expect(api.list).toHaveBeenLastCalledWith(seasonId, 2, expect.any(Function));
    await page['open'](evidenceId);
    page['edit']('correct');
    expect(page['mode']()).toBeNull();
    page['review'].controls.reason.setValue(' Insufficient records ');
    await fixture.whenStable();
    await chooseOption(fixture, 'phi-evidence-decision', 'Verify evidence');
    expect(page['review'].controls.verified.value).toBe(true);
    await chooseOption(fixture, 'phi-evidence-decision', 'Choose a decision');
    expect(page['review'].controls.verified.value).toBeNull();
    await chooseOption(fixture, 'phi-evidence-decision', 'Reject');
    await page['save']();
    expect(api.review).toHaveBeenCalledWith(
      seasonId,
      evidenceId,
      { version: 1, verified: false, reason: 'Insufficient records' },
      expect.any(Function),
    );
    expect(api.correct).not.toHaveBeenCalled();
    expect(api.detail).toHaveBeenCalledTimes(2);
  });
});
