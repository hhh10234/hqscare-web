import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CareTaskCreatedResponse as CareTaskCreatedResponseDto } from '@api/models/care-task-created-response';
import { FindingDetailResponse as FindingDetailDto } from '@api/models/finding-detail-response';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { InspectionFindingResult } from '@app/features/orchard-management/models/inspection-finding.model';
import {
  InventoryItemLookupOption,
  LookupCollectionState,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { FindingService } from '../services/finding.service';
import { FindingCorrectiveTaskPanel } from './finding-corrective-task-panel';

describe('FindingCorrectiveTaskPanel', () => {
  const findingId = '11111111-1111-4111-8111-111111111111';
  const taskId = '22222222-2222-4222-8222-222222222222';
  const itemId = '33333333-3333-4333-8333-333333333333';

  let fixture: ComponentFixture<FindingCorrectiveTaskPanel>;
  let saving: ReturnType<typeof signal<boolean>>;
  let inventoryItems: ReturnType<typeof signal<LookupCollectionState<InventoryItemLookupOption>>>;
  let createCorrectiveTaskSpy: ReturnType<typeof vi.fn>;

  async function mountPanel(
    detail: FindingDetailDto = {
      id: findingId,
      status: 'OpenMonitoring',
      rowVersion: 'rv-find-1',
      isCorrectiveTaskListTruncated: true,
      totalCorrectiveTaskCount: 5,
      linkedCorrectiveTasks: [
        {
          taskId: '99999999-9999-4999-8999-999999999999',
          chosenTreatment: 'Initial pruning',
          executionDate: '2026-11-28',
          status: 'Scheduled',
        },
      ],
    },
  ): Promise<void> {
    saving = signal(false);
    inventoryItems = signal<LookupCollectionState<InventoryItemLookupOption>>({
      options: [
        {
          id: itemId,
          name: 'Copper Fungicide',
          stockUnitName: 'L',
          label: 'Copper Fungicide (L)',
          retired: false,
        },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });

    createCorrectiveTaskSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        id: taskId,
        findingId,
        chosenTreatment: 'Apply copper spray',
        updatedFindingRowVersion: 'rv-find-2',
        shortageWarnings: [{ inventoryItemId: itemId, shortageQuantity: 2.5 }],
      },
    } satisfies InspectionFindingResult<CareTaskCreatedResponseDto>);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FindingCorrectiveTaskPanel],
      providers: [
        provideRouter([]),
        MessageService,
        provideTranslateService({
          fallbackLang: 'en',
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: FindingService,
          useValue: {
            saving,
            inventoryItems,
            ensureInventoryItems: vi.fn().mockResolvedValue(undefined),
            reloadInventoryItems: vi.fn().mockResolvedValue(undefined),
            createCorrectiveTask: createCorrectiveTaskSpy,
          },
        },
      ],
    });

    fixture = TestBed.createComponent(FindingCorrectiveTaskPanel);
    fixture.componentRef.setInput('detail', detail);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => {
    try {
      fixture?.destroy();
    } finally {
      vi.useRealTimers();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    }
  });

  it('creates corrective task via CareTaskPlannedResourcesEditor, emits updatedFindingRowVersion, renders shortageWarnings and care-task link', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-27T01:00:00.000Z'));

    await mountPanel();

    const el = fixture.debugElement.nativeElement;
    if (!(el instanceof HTMLElement)) {
      throw new Error('Expected HTMLElement host');
    }
    expect(el.textContent).toContain('Showing 1 of 5 corrective care tasks');

    const comp = fixture.componentInstance;
    const emittedVersions: string[] = [];
    comp.correctiveTaskCreated.subscribe((rv) => emittedVersions.push(rv));

    comp.openForm();
    fixture.detectChanges();

    // Past execution date blocked
    comp.form.patchValue({
      executionDate: new Date(2026, 10, 26),
      chosenTreatment: 'Apply copper spray',
    });
    await comp.onSubmit();
    expect(createCorrectiveTaskSpy).not.toHaveBeenCalled();
    expect(comp.getFieldErrorKey('executionDate')).toBe(
      'Execution date cannot be earlier than today.',
    );

    // Valid date + planned resource submits and displays shortageWarnings + link
    comp.form.patchValue({
      executionDate: new Date(2026, 10, 27),
      chosenTreatment: '  Apply copper spray  ',
      workInstructions: 'Spray at dawn',
    });
    const addBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Add resource'),
    );
    addBtn?.click();
    fixture.detectChanges();

    comp.plannedResourcesArray.at(0)?.patchValue({
      inventoryItemId: itemId,
      plannedQuantity: 5,
    });

    await comp.onSubmit();
    fixture.detectChanges();

    expect(createCorrectiveTaskSpy).toHaveBeenCalledTimes(1);
    expect(createCorrectiveTaskSpy.mock.calls[0]?.[1]).toEqual({
      executionDate: '2026-11-27',
      chosenTreatment: 'Apply copper spray',
      workInstructions: 'Spray at dawn',
      notes: null,
      findingRowVersion: 'rv-find-1',
      plannedResources: [{ inventoryItemId: itemId, plannedQuantity: 5 }],
    });
    expect(emittedVersions).toEqual(['rv-find-2']);

    expect(el.textContent).toContain('Copper Fungicide');
    expect(el.textContent).toContain('Shortage: 2.5 L');
    expect(el.querySelector(`a[href="/care-tasks/${taskId}"]`)).not.toBeNull();
  });

  it('hides creation form when finding status is Resolved', async () => {
    await mountPanel({
      id: findingId,
      status: 'Resolved',
      rowVersion: 'rv-done',
      linkedCorrectiveTasks: [],
    });

    const host = fixture.debugElement.nativeElement;
    if (!(host instanceof HTMLElement)) {
      throw new Error('Expected HTMLElement host');
    }
    const createBtns = Array.from(host.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes('Create corrective care task'),
    );
    expect(createBtns).toHaveLength(0);
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
  });
});
