import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { LifecycleStageResponse as LifecycleStageDto } from '@api/models/lifecycle-stage-response';
import { VarietyLifecycleTreeView } from './variety-lifecycle-tree-view';

describe('VarietyLifecycleTreeView', () => {
  let fixture: ComponentFixture<VarietyLifecycleTreeView>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [VarietyLifecycleTreeView],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(VarietyLifecycleTreeView);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders empty state key when stages list is empty', async () => {
    fixture.componentRef.setInput('stages', []);
    fixture.componentRef.setInput('emptyMessageKey', 'No growth stages defined in this version.');
    await fixture.whenStable();

    const text = (fixture.nativeElement.textContent ?? '').trim();
    expect(text).toContain('No growth stages defined in this version.');
    expect(fixture.nativeElement.querySelector('button, input, select, textarea')).toBeNull();
  });

  it('renders sorted growth stages, seasonal stages, and Recurring vs OneTime care actions in read-only mode', async () => {
    const stages: LifecycleStageDto[] = [
      {
        id: 'gs-late',
        stageOrder: 10,
        stageName: 'Harvest stage',
        technicalGuidance: null,
        seasonalStages: [
          {
            id: 'ss-late',
            stageOrder: 1,
            stageName: 'Peak harvest',
            careActions: [
              {
                id: 'ca-onetime',
                careType: 'Pre-harvest inspection',
                recurrence: 'OneTime',
                cycleIntervalDays: null,
                milestone: '7 days before harvest',
                defaultInputProductId: null,
                defaultQuantity: null,
                instructions: 'Record brix level',
              },
            ],
          },
        ],
      },
      {
        id: 'gs-early',
        stageOrder: 2,
        stageName: 'Vegetative growth',
        technicalGuidance: 'Keep root zone moist',
        seasonalStages: [
          {
            id: 'ss-early-2',
            stageOrder: 3,
            stageName: 'Canopy expansion',
            careActions: [],
          },
          {
            id: 'ss-early-1',
            stageOrder: 1,
            stageName: 'Root establishment',
            careActions: [
              {
                id: 'ca-recurring',
                careType: 'Drip irrigation',
                recurrence: 'Recurring',
                cycleIntervalDays: 5,
                milestone: null,
                defaultInputProductId: 'product-1',
                defaultInputProductName: 'Humic Acid',
                defaultQuantity: 1.25,
                instructions: 'Apply early morning',
              },
            ],
          },
        ],
      },
    ];

    fixture.componentRef.setInput('stages', stages);
    await fixture.whenStable();

    const growthHeadings = Array.from(fixture.nativeElement.querySelectorAll('h3'), (el) =>
      el instanceof HTMLElement ? el.textContent?.trim() : '',
    );
    expect(growthHeadings).toEqual(['Vegetative growth', 'Harvest stage']);

    const seasonalHeadings = Array.from(fixture.nativeElement.querySelectorAll('h4'), (el) =>
      el instanceof HTMLElement ? el.textContent?.trim() : '',
    );
    expect(seasonalHeadings).toEqual(['Root establishment', 'Canopy expansion', 'Peak harvest']);

    const fullText = fixture.nativeElement.textContent ?? '';
    expect(fullText).toContain('Keep root zone moist');
    expect(fullText).toContain('Every 5 days');
    expect(fullText).toContain('Humic Acid');
    expect(fullText).toContain('Default quantity: 1.25');
    expect(fullText).toContain('Milestone: 7 days before harvest');
    expect(fixture.nativeElement.querySelector('input, select, textarea')).toBeNull();
  });
});
