import { SEASON_FEATURE_PROVIDERS } from '@app/season-feature.composition';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  ParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { VarietyLifecycleDetailResponse as VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-response';
import { VarietyLifecycleVersionResponse as VarietyLifecycleVersionDto } from '@api/models/variety-lifecycle-version-response';
import { AuthService } from '@core/auth/auth.service';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { BehaviorSubject } from 'rxjs';
import { onTestFinished } from 'vitest';
import { CropSeasonOrchardState } from '@core/crop-seasons/models/crop-season.model';
import { InventoryOrchardState } from '@core/inventory/models/inventory-item.model';
import { CropSeasonService } from '@features/crop-seasons/services/crop-season.service';
import { VarietyLifecycleService } from '@core/variety-lifecycles/services/variety-lifecycle.service';
import { VarietyLifecycleDetail } from '@features/catalogs/variety-lifecycles/detail/variety-lifecycle-detail';

const CURRENT_ID = '11111111-1111-4111-8111-111111111111';
const HISTORICAL_ID = '22222222-2222-4222-8222-222222222222';
const NEXT_VERSION_ID = '33333333-3333-4333-8333-333333333333';
const CATALOG_PRODUCT_ID = '77777777-7777-4777-8777-777777777777';
const DESIGNATED_ORCHARD_ID = '88888888-8888-4888-8888-888888888888';

/**
 * Builds a complete VarietyLifecycleDetailDto fixture for current vs historical assertions.
 *
 * @param isCurrent - Whether this fixture represents the editable current version.
 * @returns {VarietyLifecycleDetailDto} Lifecycle detail DTO.
 */
function buildDetailFixture(isCurrent: boolean): VarietyLifecycleDetailDto {
  return {
    id: isCurrent ? CURRENT_ID : HISTORICAL_ID,
    varietyId: 'var-1',
    varietyName: 'Xoài Cát Hòa Lộc',
    fruitTypeName: 'Xoài',
    protocolName: 'Orchard care',
    status: isCurrent ? 'Published' : 'Superseded',
    version: isCurrent ? 2 : 1,
    isCurrent,
    effectiveDate: isCurrent ? '2026-11-20' : '2026-10-01',
    rowVersion: 'rv-current-token',
    stages: [
      {
        id: 'gs-1',
        stageOrder: 1,
        stageName: 'Flowering',
        technicalGuidance: 'Control humidity',
        seasonalStages: [
          {
            id: 'ss-1',
            stageOrder: 1,
            stageName: 'Pre-bloom',
            careActions: [
              {
                id: 'ca-1',
                careType: 'Foliar feed',
                recurrence: 'Recurring',
                cycleIntervalDays: 7,
                milestone: null,
                defaultInputProductId: CATALOG_PRODUCT_ID,
                defaultInputProductName: 'Legacy Boron',
                defaultQuantity: 1.5,
                instructions: 'Spray evenly',
              },
            ],
          },
        ],
      },
    ],
  };
}

describe('VarietyLifecycleDetail', () => {
  let fixture: ComponentFixture<VarietyLifecycleDetail>;
  let router: Router;
  let paramMap$: BehaviorSubject<ParamMap>;
  let role: ReturnType<typeof signal<'CooperativeRepresentative' | 'OrchardOwner'>>;
  let orchardState: ReturnType<typeof signal<InventoryOrchardState>>;
  let getByIdSpy: ReturnType<typeof vi.fn>;
  let getVersionsSpy: ReturnType<typeof vi.fn>;
  let updateSpy: ReturnType<typeof vi.fn>;
  let messageAddSpy: ReturnType<typeof vi.fn>;

  /**
   * Chooses an option from the rendered PrimeNG combobox.
   *
   * @param control - Combobox element.
   * @param label - Accessible option label.
   * @returns {Promise<void>} Resolves after the form reacts to the choice.
   */
  async function chooseOption(control: HTMLElement, label: string): Promise<void> {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
      onTestFinished(() => {
        Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      });
    }

    control.focus();
    control.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true }),
    );
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const option = root.querySelector<HTMLElement>(`[role="option"][aria-label="${label}"]`);
    if (!option) throw new Error(`Option "${label}" is missing`);
    option.click();
    if (control instanceof HTMLInputElement) {
      control.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
      );
    }
    await fixture.whenStable();
  }

  const versionsFixture: VarietyLifecycleVersionDto[] = [
    {
      id: CURRENT_ID,
      version: 2,
      isCurrent: true,
      effectiveDate: '2026-11-20',
      createdAt: '2026-11-20T03:00:00Z',
    },
    {
      id: HISTORICAL_ID,
      version: 1,
      isCurrent: false,
      effectiveDate: '2026-10-01',
      createdAt: '2026-10-01T01:00:00Z',
    },
  ];

  beforeEach(async () => {
    paramMap$ = new BehaviorSubject<ParamMap>(convertToParamMap({ id: CURRENT_ID }));
    role = signal<'CooperativeRepresentative' | 'OrchardOwner'>('CooperativeRepresentative');
    orchardState = signal<InventoryOrchardState>('ready');
    getByIdSpy = vi.fn().mockImplementation(async (id: string) => ({
      ok: true,
      value: buildDetailFixture(id === CURRENT_ID),
    }));
    getVersionsSpy = vi.fn().mockResolvedValue({ ok: true, value: versionsFixture });
    updateSpy = vi.fn();
    messageAddSpy = vi.fn();

    await TestBed.configureTestingModule({
      imports: [VarietyLifecycleDetail],
      providers: [
        ...SEASON_FEATURE_PROVIDERS,
        provideRouter([]),
        provideTranslateService(),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: paramMap$.asObservable() },
        },
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: signal(1),
            sessionState: signal('authenticated'),
            currentRole: role,
          },
        },
        {
          provide: MessageService,
          useValue: { add: messageAddSpy },
        },
        {
          provide: CropSeasonService,
          useValue: {
            orchardState: signal<CropSeasonOrchardState>('idle'),
            technical: signal(true),
            choices: signal(null),
            recipient: signal(null),
            ensureOrchardReady: vi.fn().mockResolvedValue(null),
          },
        },
        {
          provide: VarietyLifecycleService,
          useValue: {
            orchardState,
            orchardId: signal('orch-1'),
            loadProtocolProducts: vi.fn().mockResolvedValue([]),
            loadProtocolOrchards: vi
              .fn()
              .mockResolvedValue([{ id: DESIGNATED_ORCHARD_ID, orchardName: 'Vườn A' }]),
            ensureOrchardReady: vi.fn().mockResolvedValue('orch-1'),
            getById: getByIdSpy,
            getVersions: getVersionsSpy,
            update: updateSpy,
          },
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(VarietyLifecycleDetail);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('uses the compact dialog header when opening the season form from an adopted protocol', async () => {
    await fixture.whenStable();
    role.set('CooperativeRepresentative');
    getByIdSpy.mockResolvedValue({
      ok: true,
      value: {
        ...buildDetailFixture(true),
        canSelectForNewSeason: true,
        currentOrchardAdoptionStatus: 'Adopted',
      },
    });
    paramMap$.next(convertToParamMap({ id: CURRENT_ID }));
    await fixture.whenStable();

    const host: HTMLElement = fixture.nativeElement;
    const create = await vi.waitFor(() => {
      const button = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((item) =>
        item.textContent.includes('Create crop season'),
      );
      expect(button).toBeDefined();
      return button;
    });
    create?.click();
    await fixture.whenStable();

    const dialog = host.querySelector('[role="dialog"]');
    const header = dialog?.querySelector('.p-dialog-header');
    expect(header?.textContent).toContain('Create crop season');
    expect(header?.classList.contains('pt-2')).toBe(true);
    expect(header?.classList.contains('pb-0')).toBe(true);
    expect(dialog?.querySelector('app-crop-season-create')).toBeTruthy();

    const close = header?.querySelector<HTMLButtonElement>('button[aria-label="Close"]');
    expect(close).toBeTruthy();
    close?.click();
    await fixture.whenStable();
    expect(host.querySelector('app-crop-season-create')).toBeNull();
  });

  it('keeps a draft editable before publication and uses the same ID when the draft is published', async () => {
    const draft: VarietyLifecycleDetailDto = {
      ...buildDetailFixture(false),
      id: CURRENT_ID,
      status: 'Draft',
      effectiveDate: '2026-11-20',
    };
    await fixture.whenStable();
    const component = fixture.componentInstance;
    getByIdSpy.mockResolvedValueOnce({ ok: true, value: draft });
    component['onRetryLoad']();
    await fixture.whenStable();
    expect(component['isCurrentVersion']()).toBe(false);

    component['enterEdit']();
    expect(component['editMode']()).toBe(true);
    const metadata = component['editForm'].controls.metadata;
    expect(metadata.controls.publishImmediately.value).toBe(false);
    metadata.patchValue({
      publishImmediately: true,
      approverTechnicalTitle: 'Agronomist',
      approverCredentialRef: 'AUTH-2026',
    });
    updateSpy.mockResolvedValueOnce({
      ok: true,
      value: { ...draft, isCurrent: true, status: 'Published', standardCode: 'TCVN 11892-1:2026' },
    });
    await component['submitUpdate']();
    await fixture.whenStable();

    expect(updateSpy).toHaveBeenCalledWith(
      CURRENT_ID,
      expect.objectContaining({
        publishImmediately: true,
        standardCode: 'TCVN 11892-1:2026',
        rowVersion: draft.rowVersion,
      }),
      expect.anything(),
      expect.any(Function),
    );
    expect(component['detail']()?.status).toBe('Published');
    expect(component['editMode']()).toBe(false);
  });

  it('updates draft publication controls immediately on native checkbox changes and keeps approval input', async () => {
    const draft: VarietyLifecycleDetailDto = {
      ...buildDetailFixture(false),
      id: CURRENT_ID,
      status: 'Draft',
    };
    await fixture.whenStable();
    getByIdSpy.mockResolvedValueOnce({ ok: true, value: draft });
    paramMap$.next(convertToParamMap({ id: CURRENT_ID }));
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    [...root.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === 'Edit protocol draft')
      ?.click();
    await fixture.whenStable();

    const toggle = root.querySelector<HTMLInputElement>('[formControlName="publishImmediately"]');
    const submit = root.querySelector<HTMLButtonElement>(
      'button[type="submit"][form="protocol-update-form"]',
    );
    const help = root.querySelector('#edit-publish-help');
    const approvalTitle = '[formControlName="approverTechnicalTitle"]';
    if (!toggle || !submit || !help) throw new Error('Draft publication controls are missing');

    expect(submit.textContent?.trim()).toBe('Save draft');
    expect(help.textContent).toContain('continue editing this draft later');
    expect(root.querySelector('#edit-approval-fields')?.hasAttribute('inert')).toBe(true);

    toggle.focus();
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change', { bubbles: true }));
    await fixture.whenStable();

    expect(toggle.checked).toBe(true);
    expect(document.activeElement).toBe(toggle);
    expect(submit.textContent?.trim()).toBe('Publish protocol');
    expect(help.textContent).toContain('technical approval details below');
    const title = root.querySelector<HTMLInputElement>(approvalTitle);
    if (!title) throw new Error('Approval title control is missing');
    expect(title.closest('#edit-approval-fields')?.hasAttribute('inert')).toBe(false);
    title.value = 'Agronomist';
    title.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();

    toggle.checked = false;
    toggle.dispatchEvent(new Event('change', { bubbles: true }));
    await fixture.whenStable();

    expect(toggle.checked).toBe(false);
    expect(document.activeElement).toBe(toggle);
    expect(submit.textContent?.trim()).toBe('Save draft');
    expect(help.textContent).toContain('continue editing this draft later');
    expect(root.querySelector('#edit-approval-fields')?.hasAttribute('inert')).toBe(true);

    toggle.checked = true;
    toggle.dispatchEvent(new Event('change', { bubbles: true }));
    await fixture.whenStable();

    expect(root.querySelector<HTMLInputElement>(approvalTitle)?.value).toBe('Agronomist');
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('renders publication and scope updates from the current metadata form without DOM listener notifications', async () => {
    const draft: VarietyLifecycleDetailDto = {
      ...buildDetailFixture(false),
      id: CURRENT_ID,
      status: 'Draft',
    };
    await fixture.whenStable();
    getByIdSpy.mockResolvedValueOnce({ ok: true, value: draft });
    paramMap$.next(convertToParamMap({ id: CURRENT_ID }));
    await fixture.whenStable();

    fixture.componentInstance['enterEdit']();
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const metadata = fixture.componentInstance['editForm'].controls.metadata;
    const submit = root.querySelector('button[type="submit"][form="protocol-update-form"]');
    expect(submit?.textContent?.trim()).toBe('Save draft');
    expect(root.querySelector('#edit-designated-orchards-fields')?.hasAttribute('inert')).toBe(
      true,
    );

    metadata.patchValue({ publishImmediately: true, scopeType: 'DesignatedOrchards' });
    await fixture.whenStable();

    expect(submit?.textContent?.trim()).toBe('Publish protocol');
    expect(root.querySelector('[formControlName="approverTechnicalTitle"]')).not.toBeNull();
    expect(root.querySelector('#edit-designated-orchards-fields')?.hasAttribute('inert')).toBe(
      false,
    );
  });

  it('saves a designated orchard draft after turning off publication with blank approval fields', async () => {
    const draft: VarietyLifecycleDetailDto = {
      ...buildDetailFixture(false),
      id: CURRENT_ID,
      status: 'Draft',
      scopeType: 'AllVarietyOrchards',
    };
    await fixture.whenStable();
    getByIdSpy.mockResolvedValueOnce({ ok: true, value: draft });
    paramMap$.next(convertToParamMap({ id: CURRENT_ID }));
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    [...root.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === 'Edit protocol draft')
      ?.click();
    await fixture.whenStable();

    const toggle = root.querySelector<HTMLInputElement>('[formControlName="publishImmediately"]');
    const scope = root.querySelector<HTMLElement>('#edit-scope-type[role="combobox"]');
    const summary = root.querySelector<HTMLInputElement>('#edit-change-summary');
    const submit = root.querySelector<HTMLButtonElement>(
      'button[type="submit"][form="protocol-update-form"]',
    );
    if (!toggle || !scope || !summary || !submit) throw new Error('Draft controls are missing');

    toggle.click();
    await fixture.whenStable();
    const title = root.querySelector<HTMLInputElement>(
      '[formControlName="approverTechnicalTitle"]',
    );
    const credential = root.querySelector<HTMLInputElement>(
      '[formControlName="approverCredentialRef"]',
    );
    const approval = root.querySelector('#edit-approval-fields');
    if (!approval || !title || !credential) throw new Error('Approval controls are missing');
    expect(approval.hasAttribute('inert')).toBe(false);
    expect(title.value).toBe('');
    expect(credential.value).toBe('');
    expect(title.getAttribute('aria-required')).toBe('true');
    expect(credential.getAttribute('aria-required')).toBe('true');
    expect(submit.textContent?.trim()).toBe('Publish protocol');
    submit.click();
    await fixture.whenStable();
    expect(updateSpy).not.toHaveBeenCalled();
    expect(title.getAttribute('aria-invalid')).toBe('true');
    expect(credential.getAttribute('aria-invalid')).toBe('true');
    expect(title.getAttribute('aria-describedby')).toBe('edit-approval-title-error');
    expect(credential.getAttribute('aria-describedby')).toBe('edit-approval-credential-error');
    expect(root.querySelector('#edit-approval-title-error')).not.toBeNull();
    expect(root.querySelector('#edit-approval-credential-error')).not.toBeNull();

    await expect
      .poll(() => title.checkVisibility?.({ visibilityProperty: true }) ?? true)
      .toBe(true);
    title.focus();
    expect(document.activeElement).toBe(title);
    toggle.click();
    await fixture.whenStable();
    await expect.poll(() => document.activeElement).toBe(toggle);
    expect(approval.hasAttribute('inert')).toBe(true);
    for (const input of [title, credential]) {
      expect(input.isConnected).toBe(true);
      expect(approval.contains(input)).toBe(true);
      expect(input.hasAttribute('aria-required')).toBe(false);
      expect(input.hasAttribute('aria-invalid')).toBe(false);
      expect(input.hasAttribute('aria-describedby')).toBe(false);
    }
    expect(root.querySelector('#edit-approval-title-error')).toBeNull();
    expect(root.querySelector('#edit-approval-credential-error')).toBeNull();
    expect(root.querySelector('#edit-validation-summary')).toBeNull();

    await chooseOption(scope, 'DesignatedOrchards');

    const orchards = root.querySelector<HTMLInputElement>('#edit-designated-orchards');
    if (!orchards) throw new Error('Designated orchard control is missing');
    await chooseOption(orchards, 'Vườn A');
    summary.value = 'Field notes';
    summary.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();

    expect(approval.hasAttribute('inert')).toBe(true);
    expect(submit.textContent?.trim()).toBe('Save draft');
    updateSpy.mockResolvedValueOnce({ ok: true, value: { ...draft, rowVersion: 'new-token' } });
    submit.click();
    await fixture.whenStable();

    expect(updateSpy).toHaveBeenCalledExactlyOnceWith(
      CURRENT_ID,
      expect.objectContaining({
        approverTechnicalTitle: null,
        approverCredentialRef: null,
        changeSummary: 'Field notes',
        designatedOrchardIds: [DESIGNATED_ORCHARD_ID],
        publishImmediately: false,
        scopeType: 'DesignatedOrchards',
        rowVersion: draft.rowVersion,
      }),
      expect.anything(),
      expect.any(Function),
    );
  });

  it('updates designated orchard visibility immediately when the draft scope changes', async () => {
    const draft: VarietyLifecycleDetailDto = {
      ...buildDetailFixture(false),
      id: CURRENT_ID,
      status: 'Draft',
      scopeType: 'AllVarietyOrchards',
    };
    await fixture.whenStable();
    getByIdSpy.mockResolvedValueOnce({ ok: true, value: draft });
    paramMap$.next(convertToParamMap({ id: CURRENT_ID }));
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    [...root.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === 'Edit protocol draft')
      ?.click();
    await fixture.whenStable();

    const scope = root.querySelector<HTMLElement>('#edit-scope-type[role="combobox"]');
    if (!scope) throw new Error('Orchard scope control is missing');
    expect(scope.getAttribute('aria-labelledby')).toBe('edit-scope-type-label');
    expect(root.querySelector('#edit-designated-orchards-fields')?.hasAttribute('inert')).toBe(
      true,
    );

    await chooseOption(scope, 'DesignatedOrchards');

    expect(document.activeElement).toBe(scope);
    expect(root.querySelector('#edit-designated-orchards-fields')?.hasAttribute('inert')).toBe(
      false,
    );

    const orchardIds =
      fixture.componentInstance['editForm'].controls.metadata.controls.designatedOrchardIds;
    orchardIds.setValue([DESIGNATED_ORCHARD_ID]);
    orchardIds.markAsTouched();
    await chooseOption(scope, 'AllVarietyOrchards');
    expect(orchardIds.value).toEqual([]);
    expect(orchardIds.touched).toBe(false);

    expect(document.activeElement).toBe(scope);
    expect(root.querySelector('#edit-designated-orchards-fields')?.hasAttribute('inert')).toBe(
      true,
    );
  });

  it('explains a blocked draft save, focuses the missing orchard and keeps edits through server rejection and retry', async () => {
    const draft: VarietyLifecycleDetailDto = {
      ...buildDetailFixture(false),
      id: CURRENT_ID,
      status: 'Draft',
      scopeType: 'DesignatedOrchards',
    };
    await fixture.whenStable();
    getVersionsSpy.mockResolvedValueOnce({ ok: true, value: [draft] });
    getByIdSpy.mockResolvedValueOnce({ ok: true, value: draft });
    paramMap$.next(convertToParamMap({ id: CURRENT_ID }));
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('aside p-tag')?.textContent?.trim()).toBe('Draft');
    const edit = [...root.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Edit protocol draft',
    );
    expect(edit).toBeDefined();
    edit?.click();
    await fixture.whenStable();

    const reason = root.querySelector<HTMLTextAreaElement>('#edit-reason');
    const orchards = root.querySelector<HTMLInputElement>('#edit-designated-orchards');
    const save = root.querySelector<HTMLButtonElement>(
      'button[type="submit"][form="protocol-update-form"]',
    );
    expect(reason).not.toBeNull();
    expect(orchards).not.toBeNull();
    expect(save?.textContent?.trim()).toBe('Save draft');
    expect(root.querySelector('#edit-orchards-error')).toBeNull();
    if (!reason || !orchards || !save) throw new Error('Draft controls are missing');

    await expect
      .poll(() => orchards.checkVisibility?.({ visibilityProperty: true }) ?? true)
      .toBe(true);
    reason.value = 'Field notes';
    reason.dispatchEvent(new Event('input', { bubbles: true }));
    save.click();
    await fixture.whenStable();

    expect(updateSpy).not.toHaveBeenCalled();
    expect(root.querySelector('#edit-validation-summary')?.textContent).toContain(
      'Changes were not saved.',
    );
    expect(root.querySelector('#edit-orchards-error')?.textContent).toContain(
      'Select at least one member orchard.',
    );
    expect(orchards.getAttribute('aria-describedby')).toContain('edit-orchards-error');
    expect(orchards.getAttribute('aria-invalid')).toBe('true');
    expect(orchards.getAttribute('aria-labelledby')).toBe('edit-designated-orchards-label');
    expect(orchards.getAttribute('aria-required')).toBe('true');
    await expect.poll(() => document.activeElement).toBe(orchards);
    expect(reason.value).toBe('Field notes');

    await chooseOption(orchards, 'Vườn A');
    expect(root.querySelector('#edit-orchards-error')).toBeNull();
    expect(orchards.getAttribute('aria-invalid')).toBeNull();
    expect(document.activeElement).toBe(orchards);

    updateSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'validation',
        messageKey: 'Review the submitted update.',
        rootFieldErrors: { reason: 'Review the update reason.' },
        nodeErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    save.click();
    await fixture.whenStable();

    expect(updateSpy).toHaveBeenCalledWith(
      CURRENT_ID,
      expect.objectContaining({
        designatedOrchardIds: [DESIGNATED_ORCHARD_ID],
        publishImmediately: false,
        reason: 'Field notes',
        rowVersion: draft.rowVersion,
      }),
      expect.anything(),
      expect.any(Function),
    );
    expect(root.querySelector('#edit-reason-error')?.textContent).toContain(
      'Review the update reason.',
    );
    expect(document.activeElement).toBe(reason);
    expect(reason.value).toBe('Field notes');
    expect(orchards.closest('p-multiselect')?.textContent).toContain('Vườn A');

    updateSpy.mockResolvedValueOnce({ ok: true, value: { ...draft, rowVersion: 'new-token' } });
    save.click();
    await fixture.whenStable();
    expect(root.querySelector('form')).toBeNull();
    expect(root.textContent).toContain('The protocol draft has been saved.');
    expect(messageAddSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: 'Protocol draft saved',
      }),
    );
  });

  it('rejects malformed :id without invoking backend APIs', async () => {
    await fixture.whenStable();
    getByIdSpy.mockClear();
    getVersionsSpy.mockClear();

    paramMap$.next(convertToParamMap({ id: 'not-a-uuid' }));
    await fixture.whenStable();

    expect(getByIdSpy).not.toHaveBeenCalled();
    expect(getVersionsSpy).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Invalid lifecycle template ID');
  });

  it('enforces strict read-only inspection on historical versions (isCurrent === false) with no Edit/Save DOM and current shortcut', async () => {
    paramMap$.next(convertToParamMap({ id: HISTORICAL_ID }));
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('This is a historical lifecycle version and is strictly read-only.');

    const goCurrentLink: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
      `a[href="/vietgap-governance/variety-lifecycles/${CURRENT_ID}"]`,
    );
    expect(goCurrentLink).toBeTruthy();

    const editButtons = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).filter(
      (b) =>
        b.textContent?.includes('Edit template') ||
        b.textContent?.includes('Publish new version') ||
        b.textContent?.includes('Add growth stage'),
    );
    expect(editButtons).toHaveLength(0);
    expect(fixture.nativeElement.querySelector('form')).toBeNull();

    const comp = fixture.componentInstance;
    comp['enterEdit']();
    await comp['submitUpdate']();
    expect(comp['editMode']()).toBe(false);
    expect(updateSpy).not.toHaveBeenCalled();
    expect(comp.hasUnsavedChanges()).toBe(false);
  });

  it('allows entering edit on current version, preserves the catalog product, validates effectiveDate >= current, and navigates to new version ID on PUT success', async () => {
    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await fixture.whenStable();

    const editBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Edit template'));
    expect(editBtn).toBeTruthy();

    editBtn?.click();
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    expect(comp['editMode']()).toBe(true);

    comp['editForm'].controls.effectiveDate.setValue(new Date(2026, 10, 10));
    comp['editForm'].controls.effectiveDate.markAsTouched();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('#edit-effectiveDate-error')?.textContent).toContain(
      'New version effective date must be on or after the current version effective date.',
    );

    comp['editForm'].controls.metadata.patchValue({
      approverTechnicalTitle: 'Agronomist',
      approverCredentialRef: 'AUTH-2026',
    });
    comp['editForm'].controls.effectiveDate.setValue(new Date(2026, 10, 28));
    comp['editForm'].markAsDirty();
    expect(comp.hasUnsavedChanges()).toBe(true);

    const root: HTMLElement = fixture.nativeElement;
    const saveBtn = root.querySelector<HTMLButtonElement>(
      'button[type="submit"][form="protocol-update-form"]',
    );
    expect(saveBtn?.textContent?.trim()).toBe('Publish new version');
    expect(root.querySelector('#edit-change-summary-help')?.textContent).toContain(
      'Enter a change summary or update reason before publishing a new version.',
    );
    updateSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'validation',
        errorCode: API_ERROR_CODES.VarietyLifecycle_ChangeSummaryRequired,
        messageKey: 'Review the submitted update.',
        rootFieldErrors: {},
        nodeErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    saveBtn?.click();
    await fixture.whenStable();
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(root.querySelector('#edit-change-summary-error')?.textContent).toContain(
      'Enter a change summary or update reason before publishing a new version.',
    );
    expect(document.activeElement).toBe(root.querySelector('#edit-change-summary'));

    const reason = root.querySelector<HTMLTextAreaElement>('#edit-reason');
    if (!reason) throw new Error('Update reason control is missing');
    reason.value = 'Adjusted seasonal bloom cycle';
    reason.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(root.querySelector('#edit-change-summary-error')).toBeNull();

    updateSpy.mockResolvedValueOnce({
      ok: true,
      value: {
        ...buildDetailFixture(true),
        id: NEXT_VERSION_ID,
        version: 3,
        effectiveDate: '2026-11-28',
      },
    });

    saveBtn?.click();
    await fixture.whenStable();

    expect(updateSpy).toHaveBeenCalledTimes(2);
    const reqBody = updateSpy.mock.calls[1]?.[1];
    expect(reqBody.effectiveDate).toBe('2026-11-28');
    expect(reqBody.rowVersion).toBe('rv-current-token');
    expect(reqBody.reason).toBe('Adjusted seasonal bloom cycle');
    expect(reqBody.stages?.[0]?.seasonalStages?.[0]?.careActions?.[0]?.defaultInputProductId).toBe(
      CATALOG_PRODUCT_ID,
    );
    expect(messageAddSpy).toHaveBeenCalledTimes(1);
    expect(comp.hasUnsavedChanges()).toBe(false);
    expect(navSpy).toHaveBeenCalledWith(
      `/vietgap-governance/variety-lifecycles/${NEXT_VERSION_ID}`,
    );
  });

  it('handles 409 Common.ConcurrencyConflict with Reload vs Keep draft options', async () => {
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    comp['enterEdit']();
    comp['editForm'].controls.metadata.patchValue({
      approverTechnicalTitle: 'Agronomist',
      approverCredentialRef: 'AUTH-2026',
    });
    comp['editForm'].controls.reason.setValue('My pending change');
    comp['editForm'].markAsDirty();
    await fixture.whenStable();

    updateSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'conflict',
        messageKey:
          'This lifecycle template was updated by another session. Reload the latest version before saving.',
        traceId: 'trace-409',
        rootFieldErrors: {},
        nodeErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });

    await comp['submitUpdate']();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Reload latest version');
    expect(fixture.nativeElement.textContent).toContain('Keep draft');

    const keepBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Keep draft'));
    keepBtn?.click();
    await fixture.whenStable();

    expect(comp['editMode']()).toBe(true);
    expect(comp['editForm'].controls.reason.value).toBe('My pending change');

    getByIdSpy.mockClear();
    comp['reloadAfterConflict']();
    await fixture.whenStable();

    expect(comp['editMode']()).toBe(false);
    expect(getByIdSpy).toHaveBeenCalledWith(CURRENT_ID, expect.any(Function));
  });

  it('only uses a newer scoped draft token after discarding the local edits', async () => {
    await fixture.whenStable();
    const draft: VarietyLifecycleDetailDto = {
      ...buildDetailFixture(true),
      status: 'Draft',
      isCurrent: false,
      canRevise: true,
      orchardScopesEnabled: true,
    };
    getByIdSpy.mockResolvedValue({ ok: true, value: draft });
    const comp = fixture.componentInstance;
    comp['onRetryLoad']();
    await fixture.whenStable();
    comp['enterEdit']();
    await fixture.whenStable();
    expect(comp['editMode']()).toBe(true);
    expect(comp['editForm'].valid).toBe(true);
    comp['editForm'].controls.metadata.controls.protocolName.setValue('Local edits');
    comp['editForm'].markAsDirty();

    const conflict = {
      ok: false,
      error: {
        kind: 'conflict',
        errorCode: API_ERROR_CODES.Common_ConcurrencyConflict,
        messageKey: 'Reload the latest version before saving.',
        rootFieldErrors: {},
        nodeErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    };
    updateSpy.mockResolvedValue(conflict);
    await comp['submitUpdate']();
    expect(updateSpy).toHaveBeenLastCalledWith(
      CURRENT_ID,
      expect.objectContaining({ protocolName: 'Local edits', rowVersion: draft.rowVersion }),
      expect.anything(),
      expect.any(Function),
    );

    comp['keepDraftAfterConflict']();
    await comp['submitUpdate']();
    expect(updateSpy).toHaveBeenLastCalledWith(
      CURRENT_ID,
      expect.objectContaining({ protocolName: 'Local edits', rowVersion: draft.rowVersion }),
      expect.anything(),
      expect.any(Function),
    );

    getByIdSpy.mockClear().mockResolvedValue({
      ok: true,
      value: { ...draft, protocolName: 'Other tab edits', rowVersion: 'other-tab-token' },
    });
    const reloading = comp['reloadAfterConflict']();
    expect(comp['discardVisible']()).toBe(true);
    expect(getByIdSpy).not.toHaveBeenCalled();
    comp['resolveDiscard'](false);
    await reloading;
    expect(comp['editForm'].controls.metadata.controls.protocolName.value).toBe('Local edits');
    expect(getByIdSpy).not.toHaveBeenCalled();

    const confirmedReload = comp['reloadAfterConflict']();
    comp['resolveDiscard'](true);
    await confirmedReload;
    await fixture.whenStable();

    expect(updateSpy).toHaveBeenCalledTimes(2);
    comp['enterEdit']();
    await comp['submitUpdate']();
    expect(updateSpy).toHaveBeenLastCalledWith(
      CURRENT_ID,
      expect.objectContaining({ protocolName: 'Other tab edits', rowVersion: 'other-tab-token' }),
      expect.anything(),
      expect.any(Function),
    );
  });

  it.each([
    { serverStatus: 'Published', expectedView: 'ready' },
    { serverStatus: 'Deleted', expectedView: 'notFound' },
  ])(
    'keeps the scoped editor closed when the other tab leaves the draft $serverStatus',
    async ({ serverStatus, expectedView }) => {
      await fixture.whenStable();
      const draft: VarietyLifecycleDetailDto = {
        ...buildDetailFixture(true),
        status: 'Draft',
        isCurrent: false,
        canRevise: true,
        orchardScopesEnabled: true,
      };
      const comp = fixture.componentInstance;
      getByIdSpy.mockResolvedValueOnce({ ok: true, value: draft });
      comp['onRetryLoad']();
      await fixture.whenStable();
      comp['enterEdit']();
      comp['editForm'].markAsDirty();

      const latest =
        serverStatus === 'Published'
          ? { ok: true, value: { ...draft, status: 'Published', rowVersion: 'published-token' } }
          : {
              ok: false,
              error: {
                kind: 'notFound',
                messageKey: 'The draft no longer exists.',
                rootFieldErrors: {},
                nodeErrors: {},
                unmappedErrors: [],
                uncertain: false,
              },
            };
      getByIdSpy.mockResolvedValueOnce(latest);
      const reloading = comp['reloadAfterConflict']();
      comp['resolveDiscard'](true);
      await reloading;
      await fixture.whenStable();

      expect(comp['viewState']()).toBe(expectedView);
      expect(comp['editMode']()).toBe(false);
      expect(updateSpy).not.toHaveBeenCalled();
    },
  );

  it('locks edit mode and reloads detail when PUT returns 409 CannotUpdateHistoricalVersion', async () => {
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    comp['enterEdit']();
    comp['editForm'].controls.metadata.patchValue({
      approverTechnicalTitle: 'Agronomist',
      approverCredentialRef: 'AUTH-2026',
    });
    comp['editForm'].markAsDirty();
    await fixture.whenStable();

    updateSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'historicalReadOnly',
        messageKey: 'Historical lifecycle versions are read-only and cannot be updated.',
        traceId: 'trace-hist-lock',
        rootFieldErrors: {},
        nodeErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    getByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: buildDetailFixture(false),
    });

    await comp['submitUpdate']();
    await fixture.whenStable();

    expect(comp['editMode']()).toBe(false);
    expect(comp['isCurrentVersion']()).toBe(false);
    expect(comp.hasUnsavedChanges()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain(
      'Historical lifecycle versions are read-only and cannot be updated.',
    );
  });
});
