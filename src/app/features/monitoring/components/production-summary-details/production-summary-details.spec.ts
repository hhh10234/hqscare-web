import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NormalizedProductionSummary } from '@app/features/monitoring/models/production-summary.model';
import { ProductionSummaryDetails } from './production-summary-details';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

describe('ProductionSummaryDetails', () => {
  let fixture: ComponentFixture<ProductionSummaryDetails>;
  let component: ProductionSummaryDetails;

  const mockDraftSummary: NormalizedProductionSummary = {
    cropSeasonId: 'season-1',
    seasonName: 'Spring 2026',
    orchardId: 'orchard-1',
    orchardName: 'Grand Orchard',
    zoneId: 'zone-1',
    zoneName: 'Zone Alpha',
    totalYield: 30000,
    isPublished: false,
    publicationDate: null,
    publishedAt: null,
    harvestRecordsCount: 15,
    grades: [],
  };

  const mockPublishedSummary: NormalizedProductionSummary = {
    ...mockDraftSummary,
    isPublished: true,
    publicationDate: '2026-11-20',
    publishedAt: '2026-11-20T10:00:00Z',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProductionSummaryDetails],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ProductionSummaryDetails);
    component = fixture.componentInstance;
  });

  it('renders metadata and Draft tag for unpublished preview', () => {
    fixture.componentRef.setInput('summary', mockDraftSummary);
    fixture.componentRef.setInput('isOwner', true);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.textContent).toContain('Spring 2026');
    expect(compiled.textContent).toContain('Grand Orchard');
    expect(compiled.textContent).toContain('Zone Alpha');
    expect(compiled.querySelector('.data-draft-tag')).toBeTruthy();
    expect(compiled.querySelector('.data-draft-notice')).toBeTruthy();
  });

  it('renders Published tag and publication date when summary is published', () => {
    fixture.componentRef.setInput('summary', mockPublishedSummary);
    fixture.componentRef.setInput('isOwner', true);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('.data-published-tag')).toBeTruthy();
    expect(compiled.textContent).toContain('Published to Cooperative');
    expect(compiled.textContent).toContain('2026-11-20');
  });

  it('renders Publish button for OrchardOwner on draft summary and opens modal dialog', () => {
    fixture.componentRef.setInput('summary', mockDraftSummary);
    fixture.componentRef.setInput('isOwner', true);
    fixture.detectChanges();

    const publishBtn = fixture.nativeElement.querySelector('.data-publish-button');
    expect(publishBtn).toBeTruthy();

    publishBtn.click();
    fixture.detectChanges();

    expect(component.isConfirmDialogOpen()).toBe(true);
  });

  it('hides Publish button when user is not OrchardOwner or summary is already published', () => {
    fixture.componentRef.setInput('summary', mockDraftSummary);
    fixture.componentRef.setInput('isOwner', false);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.data-publish-button')).toBeFalsy();

    fixture.componentRef.setInput('summary', mockPublishedSummary);
    fixture.componentRef.setInput('isOwner', true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.data-publish-button')).toBeFalsy();
  });

  it('emits publishTriggered with cropSeasonId on confirming modal publication', () => {
    fixture.componentRef.setInput('summary', mockDraftSummary);
    fixture.componentRef.setInput('isOwner', true);
    fixture.detectChanges();

    const emitSpy = vi.spyOn(component.publishTriggered, 'emit');

    component.openPublishDialog();
    expect(component.isConfirmDialogOpen()).toBe(true);

    component.confirmPublish();
    expect(component.isConfirmDialogOpen()).toBe(false);
    expect(emitSpy).toHaveBeenCalledWith('season-1');
  });

  it('displays publish success banner when publishSuccess is true', () => {
    fixture.componentRef.setInput('summary', mockPublishedSummary);
    fixture.componentRef.setInput('publishSuccess', true);
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector('.data-publish-success-banner');
    expect(banner).toBeTruthy();
    expect(banner.textContent).toContain('Production summary published successfully.');
  });
});
