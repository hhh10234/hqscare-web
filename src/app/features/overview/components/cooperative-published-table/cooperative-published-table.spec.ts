import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PublishedSeasonSummaryResponse as PublishedSeasonSummaryDto } from '@api/models/published-season-summary-response';
import { UnpublishedOrchardSummaryResponse as UnpublishedOrchardSummaryDto } from '@api/models/unpublished-orchard-summary-response';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { CooperativePublishedTable } from './cooperative-published-table';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

describe('CooperativePublishedTable', () => {
  let fixture: ComponentFixture<CooperativePublishedTable>;
  let component: CooperativePublishedTable;

  const mockPublished: PublishedSeasonSummaryDto = {
    summaryId: 'pub-1',
    cropSeasonId: 'season-1',
    seasonName: 'Durian Season 2026',
    orchardName: 'Green Valley Orchard',
    totalYieldKg: 25000,
    publicationDate: '2026-11-10',
    publishedAt: '2026-11-10T14:30:00Z',
  };

  const mockUnpublished: UnpublishedOrchardSummaryDto = {
    orchardId: 'orchard-2',
    orchardName: 'Sunny Hill Orchard',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CooperativePublishedTable],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CooperativePublishedTable);
    component = fixture.componentInstance;
  });

  it('describes no publication at all, not missing publication in the current season', async () => {
    fixture.componentRef.setInput('unpublishedOrchards', [mockUnpublished]);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain(
      'Active member orchards with no published season summary yet.',
    );
    expect(root.textContent).toContain('No published summaries');
    expect(root.textContent).not.toContain('current seasonal reports');
    fixture.componentRef.setInput('unpublishedOrchards', []);
    await fixture.whenStable();
    expect(root.querySelector('.data-unpublished-empty')?.textContent).toContain(
      'No active member orchards without a published summary were found.',
    );
  });

  it('renders published summary rows and unpublished orchard cards', () => {
    fixture.componentRef.setInput('publishedSummaries', [mockPublished]);
    fixture.componentRef.setInput('unpublishedOrchards', [mockUnpublished]);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('.data-summary-row')).toBeTruthy();
    expect(compiled.textContent).toContain('Durian Season 2026');
    expect(compiled.textContent).toContain('25.000');
    expect(compiled.textContent).toContain('10/11/2026');
    expect(compiled.textContent).not.toContain('2026-11-10');
    expect(compiled.textContent).toContain('Sunny Hill Orchard');
    expect(compiled.textContent).not.toContain('ORC-002');
  });

  it('emits selectSummary when View Details is clicked', () => {
    fixture.componentRef.setInput('publishedSummaries', [mockPublished]);
    fixture.detectChanges();

    let selected: PublishedSeasonSummaryDto | null = null;
    component.selectSummary.subscribe((sum) => {
      selected = sum;
    });

    const root: HTMLElement = fixture.nativeElement;
    const button = root.querySelector<HTMLButtonElement>('tbody button[aria-label="View Details"]');
    expect(button?.querySelector('.p-button-icon.pi-eye')).not.toBeNull();
    expect(button?.textContent?.trim()).toBe('');
    button?.click();
    expect(selected).toEqual(mockPublished);
  });

  it('emits viewAllSummaries when View All Summaries button is clicked', () => {
    let triggered = false;
    component.viewAllSummaries.subscribe(() => {
      triggered = true;
    });

    const button = fixture.nativeElement.querySelector('.data-view-all-summaries-btn');
    button.click();
    expect(triggered).toBe(true);
  });

  it('emits viewAllUnpublished when View All Unpublished button is clicked', () => {
    let triggered = false;
    component.viewAllUnpublished.subscribe(() => {
      triggered = true;
    });

    const button = fixture.nativeElement.querySelector('.data-view-all-unpublished-btn');
    button.click();
    expect(triggered).toBe(true);
  });
});
