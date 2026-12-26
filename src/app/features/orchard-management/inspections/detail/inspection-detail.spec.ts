import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, ParamMap, provideRouter } from '@angular/router';
import { InspectionDetailResponse as InspectionDetailDto } from '@api/models/inspection-detail-response';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { FindingCreate } from '@app/features/orchard-management/findings/components/finding-create';
import {
  InspectionFindingOrchardState,
  InspectionFindingResult,
} from '@app/features/orchard-management/models/inspection-finding.model';
import { FindingService } from '@app/features/orchard-management/findings/services/finding.service';
import { InspectionService } from '../services/inspection.service';
import { InspectionDetail } from './inspection-detail';

describe('InspectionDetail', () => {
  const inspectionId = '11111111-1111-4111-8111-111111111111';
  const rowId = '22222222-2222-4222-8222-222222222222';
  const zoneId = '33333333-3333-4333-8333-333333333333';

  let fixture: ComponentFixture<InspectionDetail>;
  let paramMapSubject: BehaviorSubject<ParamMap>;
  let orchardState: ReturnType<typeof signal<InspectionFindingOrchardState>>;
  let getByIdSpy: ReturnType<typeof vi.fn>;
  let createFinding: ReturnType<typeof vi.fn>;
  let findingSaving: ReturnType<typeof signal<boolean>>;

  /**
   * Mounts the detail with the real finding form and synthetic service responses.
   * @param id - Inspection route or input identifier.
   * @param dto - Inspection loaded from the service.
   * @param embedded - Whether the inspection is hosted in a list modal.
   * @param hideReport - Whether the surrounding finding detail hides escalation.
   * @returns Completes after mounting and loading the inspection.
   */
  async function mountDetail(
    id: string,
    dto: InspectionDetailDto = {
      id: inspectionId,
      inspectionDate: '2026-11-26',
      createdAt: '2026-11-26T04:00:00Z',
      scope: 'Row',
      targetRowId: rowId,
      ancestorZoneName: 'Zone Alpha',
      ancestorRowName: 'Row 1',
      result: 'AbnormalityFound',
      notes: 'Leaf yellowing on 3 trees',
    },
    embedded = false,
    hideReport = false,
  ): Promise<void> {
    paramMapSubject = new BehaviorSubject<ParamMap>(convertToParamMap({ id }));
    orchardState = signal<InspectionFindingOrchardState>('ready');
    getByIdSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: dto,
    } satisfies InspectionFindingResult<InspectionDetailDto>);

    createFinding = vi.fn().mockResolvedValue({ ok: true, value: { id: 'finding-1' } });
    findingSaving = signal(false);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [InspectionDetail],
      providers: [
        provideRouter([]),
        provideTranslateService({
          fallbackLang: 'en',
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: paramMapSubject.asObservable() },
        },
        {
          provide: FindingService,
          useValue: {
            orchardState,
            orchardId: signal('orchard-1'),
            saving: findingSaving,
            zones: signal({ options: [{ id: zoneId, name: 'Zone Alpha', label: 'Zone Alpha' }] }),
            abnormalInspections: signal({ options: [] }),
            ensureOrchardReady: vi.fn().mockResolvedValue('orchard-1'),
            ensureZones: vi.fn().mockResolvedValue(undefined),
            ensureAbnormalInspections: vi.fn().mockResolvedValue(undefined),
            getInspectionById: getByIdSpy,
            findRowZoneId: vi.fn().mockResolvedValue(zoneId),
            loadPlantingRows: vi.fn().mockResolvedValue({
              ok: true,
              value: {
                options: [{ id: rowId, zoneId, name: 'Row 1', label: 'Row 1' }],
                truncated: false,
              },
            }),
            create: createFinding,
          },
        },
        {
          provide: InspectionService,
          useValue: {
            orchardState,
            orchardId: signal('orchard-1'),
            saving: signal(false),
            ensureOrchardReady: vi.fn().mockResolvedValue('orchard-1'),
            getById: getByIdSpy,
          },
        },
      ],
    });

    fixture = TestBed.createComponent(InspectionDetail);
    fixture.componentRef.setInput('embeddedModal', embedded);
    fixture.componentRef.setInput('inspectionIdInput', embedded ? id : null);
    fixture.componentRef.setInput('hideReportFindingCta', hideReport);
    fixture.detectChanges();
    for (let i = 0; i < 6; i++) {
      await Promise.resolve();
    }
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => {
    try {
      fixture?.destroy();
    } finally {
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    }
  });

  /**
   * Finds a rendered button by its visible accessible label.
   * @param label - English label used by the test catalog.
   * @returns The matching button, if visible in the fixture.
   */
  function button(label: string): HTMLButtonElement | undefined {
    const host: unknown = fixture.nativeElement;
    if (!(host instanceof HTMLElement)) throw new Error('Expected inspection detail host');
    return [...host.querySelectorAll('button')].find(
      (element) => element.textContent?.trim() === label,
    );
  }

  /**
   * Types into the rendered finding description so the normal input binding updates the draft.
   * @param value - Description entered by the user.
   * @returns The edited control.
   */
  function typeFindingDescription(value: string): HTMLTextAreaElement {
    const input = fixture.debugElement.query(By.css('#finding-create-description'))?.nativeElement;
    if (!(input instanceof HTMLTextAreaElement)) throw new Error('Expected finding description');
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return input;
  }

  it('opens the finding form in place and submits the inspection target from the actual prefill', async () => {
    await mountDetail(inspectionId);
    const host: unknown = fixture.nativeElement;
    if (!(host instanceof HTMLElement)) throw new Error('Expected inspection detail host');
    expect(host.textContent).toContain('26/11/2026');
    expect(host.textContent).toContain('Zone Alpha · Row 1');
    expect(host.textContent).toContain('Leaf yellowing on 3 trees');

    const trigger = button('Report abnormal finding');
    expect(trigger).toBeDefined();
    trigger?.click();
    await fixture.whenStable();

    const finding: unknown = fixture.debugElement.query(
      By.directive(FindingCreate),
    )?.componentInstance;
    expect(finding).toBeInstanceOf(FindingCreate);
    if (!(finding instanceof FindingCreate)) throw new Error('Expected the embedded finding form');
    expect(finding.form.getRawValue()).toMatchObject({
      inspectionResultId: inspectionId,
      affectedScope: 'Row',
      affectedZoneId: zoneId,
      affectedRowId: rowId,
      affectedPlantId: null,
    });
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    expect(createFinding).not.toHaveBeenCalled();

    typeFindingDescription('New lesions on the second row');
    await fixture.whenStable();
    const submit = host.querySelector<HTMLButtonElement>('app-finding-create button[type=submit]');
    expect(submit).not.toBeNull();
    submit?.click();
    await fixture.whenStable();

    expect(createFinding).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        inspectionResultId: inspectionId,
        affectedScope: 'Row',
        affectedRowId: rowId,
        affectedZoneId: null,
        description: 'New lesions on the second row',
      }),
      expect.any(Function),
    );
    expect(fixture.debugElement.query(By.directive(FindingCreate))).toBeNull();
    expect(fixture.componentInstance.inspectionId()).toBe(inspectionId);
  });

  it('keeps typed finding edits when navigation discard is rejected and cancels after one confirmation', async () => {
    await mountDetail(inspectionId);
    button('Report abnormal finding')?.click();
    await fixture.whenStable();
    const draft = typeFindingDescription('Unsaved field observation');
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);

    const navigation = fixture.componentInstance.confirmDiscardChanges();
    await fixture.whenStable();
    const keep = button('Stay on page');
    expect(keep).toBeDefined();
    if (!keep) throw new Error('Expected the discard confirmation');
    keep.click();
    await expect(navigation).resolves.toBe(false);
    expect(draft.isConnected).toBe(true);
    expect(draft.value).toBe('Unsaved field observation');

    const cancel = button('Cancel');
    expect(cancel).toBeDefined();
    cancel?.click();
    await fixture.whenStable();
    const discard = button('Discard and leave');
    expect(discard).toBeDefined();
    discard?.click();
    await fixture.whenStable();
    expect(fixture.debugElement.query(By.directive(FindingCreate))).toBeNull();
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    expect(createFinding).not.toHaveBeenCalled();
  });

  it('keeps the finding form open when a submission is in progress', async () => {
    await mountDetail(inspectionId);
    button('Report abnormal finding')?.click();
    await fixture.whenStable();
    findingSaving.set(true);
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    await expect(fixture.componentInstance.confirmDiscardChanges()).resolves.toBe(false);
    expect(button('Discard and leave')).toBeUndefined();
    expect(fixture.debugElement.query(By.directive(FindingCreate))).not.toBeNull();
  });

  it('hides escalation for a normal inspection and when the enclosing finding hides the action', async () => {
    await mountDetail(inspectionId, { id: inspectionId, scope: 'Zone', result: 'NoAbnormality' });
    expect(button('Report abnormal finding')).toBeUndefined();

    await mountDetail(inspectionId, undefined, true, true);
    expect(button('Report abnormal finding')).toBeUndefined();
  });

  it('delegates escalation to the list host when the inspection detail itself is embedded', async () => {
    await mountDetail(inspectionId, undefined, true);
    const reportFinding = vi.fn();
    fixture.componentInstance.reportFinding.subscribe(reportFinding);
    const trigger = button('Report abnormal finding');
    expect(trigger).toBeDefined();
    trigger?.click();
    await fixture.whenStable();

    expect(reportFinding).toHaveBeenCalledExactlyOnceWith({
      inspectionResultId: inspectionId,
      scope: 'Row',
      rowId,
    });
    expect(fixture.debugElement.query(By.directive(FindingCreate))).toBeNull();
  });

  it('renders invalidId state without querying backend for non-UUID route parameter', async () => {
    await mountDetail('not-a-uuid');
    expect(getByIdSpy).not.toHaveBeenCalled();
    expect(fixture.componentInstance.viewState()).toBe('invalidId');
  });
});
