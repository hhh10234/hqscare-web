import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NormalizedProductionSummary } from '@core/monitoring/models/production-summary.model';
import { ProductionSummaryDetails } from './production-summary-details';
import { firstValueFrom } from 'rxjs';

declare const require: (id: 'fs') => { readFileSync: (path: string, encoding: string) => string };

/** Loads the shipped Vietnamese catalog for actual template rendering.
 * @returns {Record<string, string>} Validated dictionary.
 */
function dictionary(): Record<string, string> {
  const raw: unknown = JSON.parse(require('fs').readFileSync('public/i18n/vi.json', 'utf8'));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid catalog');
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== 'string') throw new Error('Invalid translation');
    result[key] = value;
  }
  return result;
}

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
    const root: HTMLElement = fixture.nativeElement;
    const totalLabel = Array.from(root.querySelectorAll('span')).find(
      (element) => element.textContent?.trim() === 'Total harvested production',
    );
    expect(totalLabel?.classList.contains('dark:text-surface-300')).toBe(true);
    expect(compiled.querySelector('.data-draft-tag')).toBeTruthy();
    expect(compiled.querySelector('.data-draft-notice')?.textContent).toContain(
      'Your cooperative cannot view this report yet. Check the figures before publishing.',
    );
    expect(compiled.querySelector('.data-draft-tag')?.textContent).toContain(
      'Production report preview',
    );
    expect(compiled.querySelector('.data-publish-button')?.textContent).toContain(
      'Publish production report',
    );
  });

  it('renders Published tag and publication date when summary is published', () => {
    fixture.componentRef.setInput('summary', mockPublishedSummary);
    fixture.componentRef.setInput('isOwner', true);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('.data-published-tag')).toBeTruthy();
    expect(compiled.textContent).toContain('Production report shared with your cooperative');
    expect(compiled.querySelector('.data-published-tag')?.textContent).toContain(
      'Published production report',
    );
    expect(compiled.querySelector('.data-draft-notice')).toBeNull();
    expect(compiled.textContent).toContain('20/11/2026');
    expect(compiled.textContent).not.toContain('2026-11-20');
  });

  it('formats timestamp fallback in Vietnam and distinguishes missing counts from zero', () => {
    fixture.componentRef.setInput('summary', {
      ...mockPublishedSummary,
      publicationDate: null,
      publishedAt: '2026-11-20T20:00:00Z',
      harvestRecordsCount: null,
    });
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('21/11/2026');
    expect(root.textContent).toContain('Harvest count not provided');
    fixture.componentRef.setInput('summary', {
      ...mockPublishedSummary,
      publicationDate: null,
      publishedAt: null,
      harvestRecordsCount: 0,
    });
    fixture.detectChanges();
    expect(root.textContent).toContain('—');
    expect(root.textContent).not.toContain('Harvest count not provided');
    expect(root.textContent).toMatch(/Harvest Records Count\s+0/);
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

  it('explains publication and allows cancelling without publishing', async () => {
    fixture.componentRef.setInput('summary', mockDraftSummary);
    fixture.componentRef.setInput('isOwner', true);
    fixture.detectChanges();
    const emitSpy = vi.spyOn(component.publishTriggered, 'emit');
    fixture.nativeElement.querySelector('.data-publish-button').click();
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).toContain('Publish production report to your cooperative?');
    expect(element.textContent).toContain(
      'After publication, your cooperative can view this report. This action cannot be undone.',
    );
    const cancel = element.querySelector<HTMLButtonElement>('.data-cancel-publish-btn');
    if (!cancel) throw new Error('Missing cancel publication button');
    cancel.click();
    await fixture.whenStable();
    expect(component.isConfirmDialogOpen()).toBe(false);
    expect(emitSpy).not.toHaveBeenCalled();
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

  it('renders readable Vietnamese facts without losing names or missing versus zero harvest counts', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', dictionary());
    translate.setTranslation('en', {});
    await firstValueFrom(translate.use('vi'));
    const summary = {
      ...mockDraftSummary,
      seasonName: 'Mùa vụ tên dài do chủ vườn nhập cần giữ nguyên',
      orchardName: 'Vườn xoài tên đầy đủ không cắt ngắn',
      zoneName: 'Khu trồng tên dài không tự dịch',
      harvestRecordsCount: null,
    };
    fixture.componentRef.setInput('summary', summary);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const facts = root.querySelector('[data-summary-facts]');
    expect(facts?.classList.contains('grid-cols-1')).toBe(true);
    expect(facts?.classList.contains('sm:grid-cols-2')).toBe(true);
    expect(facts?.classList.contains('xl:grid-cols-4')).toBe(true);
    expect(root.querySelector('h3')?.textContent?.trim()).toBe(summary.seasonName);
    expect(root.querySelector('h3')?.classList.contains('wrap-anywhere')).toBe(true);
    expect(facts?.textContent).toContain(summary.orchardName);
    expect(facts?.textContent).toContain(summary.zoneName);
    expect(facts?.textContent).toContain('30.000 kg');
    expect(facts?.textContent).toContain('Chưa có thông tin');
    fixture.componentRef.setInput('summary', { ...summary, totalYield: 0, harvestRecordsCount: 0 });
    await fixture.whenStable();
    expect(facts?.textContent).toContain('0 kg');
    expect(facts?.textContent).not.toContain('Chưa có thông tin');
    expect(facts?.textContent).toMatch(/Số đợt thu hoạch\s+0/);
    await firstValueFrom(translate.use('en'));
    await fixture.whenStable();
    expect(facts?.textContent).toContain('Total harvested production');
    expect(root.querySelector('h3')?.textContent?.trim()).toBe(summary.seasonName);
  });

  it('keeps publication eligibility, cancellation and confirmation intact with readable controls', async () => {
    fixture.componentRef.setInput('summary', mockDraftSummary);
    fixture.componentRef.setInput('isOwner', true);
    fixture.componentRef.setInput('publishing', true);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const emit = vi.spyOn(component.publishTriggered, 'emit');
    const publish = root.querySelector<HTMLButtonElement>('.data-publish-button');
    expect(publish?.disabled).toBe(true);
    expect(publish?.classList.contains('min-h-14')).toBe(true);
    fixture.componentRef.setInput('publishing', false);
    fixture.componentRef.setInput('canPublish', false);
    await fixture.whenStable();
    expect(publish?.disabled).toBe(true);
    fixture.componentRef.setInput('canPublish', true);
    await fixture.whenStable();
    expect(publish?.disabled).toBe(false);
    publish?.click();
    await fixture.whenStable();
    expect(component.isConfirmDialogOpen()).toBe(true);
    const cancel = root.querySelector<HTMLButtonElement>('.data-cancel-publish-btn');
    expect(cancel).not.toBeNull();
    cancel?.click();
    await fixture.whenStable();
    expect(component.isConfirmDialogOpen()).toBe(false);
    expect(emit).not.toHaveBeenCalled();
    publish?.click();
    await fixture.whenStable();
    fixture.componentRef.setInput('canPublish', false);
    await fixture.whenStable();
    expect(root.querySelector<HTMLButtonElement>('.data-confirm-publish-btn')?.disabled).toBe(true);
    component.confirmPublish();
    expect(emit).not.toHaveBeenCalled();
    fixture.componentRef.setInput('canPublish', true);
    await fixture.whenStable();
    root.querySelector<HTMLButtonElement>('.data-confirm-publish-btn')?.click();
    await fixture.whenStable();
    expect(emit).toHaveBeenCalledExactlyOnceWith('season-1');
    fixture.componentRef.setInput('isOwner', false);
    await fixture.whenStable();
    expect(root.querySelector('.data-publish-button')).toBeNull();
    fixture.componentRef.setInput('isOwner', true);
    fixture.componentRef.setInput('summary', mockPublishedSummary);
    await fixture.whenStable();
    expect(root.querySelector('.data-publish-button')).toBeNull();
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
