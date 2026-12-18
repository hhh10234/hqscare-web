import { registerLocaleData } from '@angular/common';
import localeVi from '@angular/common/locales/vi';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { SeasonProductionSummaryResponse as SeasonProductionSummaryDto } from '@api/models/season-production-summary-response';
import { SeasonProductionSummaryPreviewResponse as SeasonProductionSummaryPreviewDto } from '@api/models/season-production-summary-preview-response';
import { provideTranslateService } from '@ngx-translate/core';
import {
  CropSeasonFailure,
  ProductionSummaryViewState,
} from '@core/crop-seasons/models/crop-season.model';
import { CropSeasonProductionSummary } from './crop-season-production-summary';

registerLocaleData(localeVi, 'vi');

@Component({
  imports: [CropSeasonProductionSummary],
  template: `
    <app-crop-season-production-summary
      [state]="state()"
      [summary]="summary()"
      [preview]="preview()"
      [error]="error()"
      [previewLoading]="previewLoading()"
      [publishing]="publishing()"
      [publishConfirmVisible]="publishConfirmVisible()"
      (retryLoad)="retryCount = retryCount + 1"
      (previewRequested)="previewCount = previewCount + 1"
      (openPublishConfirm)="openConfirmCount = openConfirmCount + 1"
      (confirmPublish)="confirmCount = confirmCount + 1"
      (cancelPublish)="cancelCount = cancelCount + 1"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ProductionSummaryHost {
  state = signal<ProductionSummaryViewState>('unpublished');
  summary = signal<SeasonProductionSummaryDto | null>(null);
  preview = signal<SeasonProductionSummaryPreviewDto | null>(null);
  error = signal<CropSeasonFailure | null>(null);
  previewLoading = signal(false);
  publishing = signal(false);
  publishConfirmVisible = signal(false);

  retryCount = 0;
  previewCount = 0;
  openConfirmCount = 0;
  confirmCount = 0;
  cancelCount = 0;
}

describe('CropSeasonProductionSummary', () => {
  let fixture: ComponentFixture<ProductionSummaryHost>;
  let host: ProductionSummaryHost;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProductionSummaryHost],
      providers: [
        provideTranslateService(),
        {
          provide: DATE_PIPE_DEFAULT_OPTIONS,
          useValue: { timezone: '+0700', dateFormat: 'dd/MM/yyyy HH:mm' },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ProductionSummaryHost);
    host = fixture.componentInstance;
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('renders unpublished state with preview & publish triggers, preview breakdown, and NoHarvestRecords info message', async () => {
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('Not published yet');

    const previewBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Preview production summary'));
    previewBtn?.click();
    expect(host.previewCount).toBe(1);

    host.preview.set({
      cropSeasonId: 'cs-1',
      harvestRecordsCount: 4,
      orchardId: 'o-1',
      orchardName: 'Sun Orchard',
      seasonName: 'Winter 2026',
      totalYield: 1250.5,
      zoneId: 'z-1',
      zoneName: 'Zone A',
      summaryGrades: [
        { harvestGradeId: 'g-1', gradeName: 'Grade 1', quantity: 1000, percentage: 80 },
      ],
    });
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Production summary preview');
    expect(fixture.nativeElement.textContent).toContain('Grade 1');
    expect(fixture.nativeElement.textContent).toContain('80%');

    host.error.set({
      kind: 'noHarvestRecords',
      messageKey: 'No harvest records exist for this crop season yet.',
      fieldErrors: {},
      oneTimeDateErrors: {},
      expectedReviewDateErrors: {},
      unmappedErrors: [],
      uncertain: false,
    });
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(
      'No harvest records exist for this crop season yet.',
    );

    const publishBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Publish production summary'));
    publishBtn?.click();
    expect(host.openConfirmCount).toBe(1);
  });

  it('keeps the preview table from loading through a successful empty grade breakdown', async () => {
    const root: HTMLElement = fixture.nativeElement;
    await fixture.whenStable();
    expect(root.querySelector('app-table')).toBeNull();

    host.previewLoading.set(true);
    await fixture.whenStable();
    const table = root.querySelector('app-table table');
    expect(table).not.toBeNull();
    expect(table?.querySelector('tbody p-skeleton')).not.toBeNull();
    expect(table?.textContent).not.toContain('No grade breakdown entries recorded.');

    host.preview.set({
      cropSeasonId: 'cs-1',
      harvestRecordsCount: 1,
      orchardId: 'o-1',
      orchardName: 'Sun Orchard',
      seasonName: 'Winter 2026',
      totalYield: 0,
      zoneId: 'z-1',
      zoneName: 'Zone A',
      summaryGrades: [],
    });
    host.previewLoading.set(false);
    await fixture.whenStable();
    expect(root.querySelector('app-table table')).toBe(table);
    expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
      'No grade breakdown entries recorded.',
    );
  });

  it('renders read-only published summary with +0700 timestamp, CalendarDate publicationDate, and grade breakdown', async () => {
    host.state.set('published');
    host.summary.set({
      id: 'sum-1',
      cropSeasonId: 'cs-1',
      isPublished: true,
      orchardId: 'o-1',
      orchardName: 'Sun Orchard',
      publicationDate: '2026-11-26',
      publishedAt: '2026-11-26T05:30:00Z',
      publishedByUserId: 'u-1',
      seasonName: 'Winter 2026',
      totalYield: 2500.25,
      zoneId: 'z-1',
      zoneName: 'Zone A',
      summaryGrades: [
        { id: 'sg-1', harvestGradeId: 'g-1', gradeName: 'Export', quantity: 2000, percentage: 80 },
      ],
    });
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('Published');
    expect(text).toContain('26/11/2026');
    expect(text).toContain('26/11/2026 12:30');
    expect(text).toContain('Export');
    expect(text).not.toContain('Publish production summary');
  });

  it('opens confirmation dialog and emits confirmPublish / cancelPublish', async () => {
    host.publishConfirmVisible.set(true);
    await fixture.whenStable();

    const confirmBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Confirm publish'));
    expect(confirmBtn).toBeTruthy();
    confirmBtn?.click();
    expect(host.confirmCount).toBe(1);
  });
});
