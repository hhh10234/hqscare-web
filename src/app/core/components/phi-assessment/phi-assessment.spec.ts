import { TestBed } from '@angular/core/testing';
import { PhiAssessmentResponse as PhiAssessmentDto } from '@api/models';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { PhiAssessment } from './phi-assessment';

const held: PhiAssessmentDto = {
  status: 'Violation',
  reasonCodes: ['HarvestBeforeSafeDate', 'MissingLabelBasis'],
  harvestDate: '2026-11-27',
  earliestSafeHarvestDate: null,
  permitsAcceptance: false,
  permitsDelivery: false,
  applications: [
    {
      actualApplicationDate: '2026-11-28',
      earliestSafeHarvestDate: '2026-11-28',
      careTaskId: null,
      taskResourceId: null,
      inputProductId: null,
      evidenceId: null,
      evidenceVersion: null,
      sourceReference: null,
      labelBasis: null,
      preHarvestIntervalDays: 0,
      reEntryIntervalHours: 0,
    },
  ],
};

describe('PhiAssessment', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideTranslateService()] }));

  it('keeps a legacy warning visible when the assessment and warning detail are absent', async () => {
    const fixture = TestBed.createComponent(PhiAssessment);
    fixture.componentRef.setInput('legacyWarning', true);
    fixture.componentRef.setInput('compact', true);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Insufficient PHI evidence');
    expect(fixture.nativeElement.textContent).toContain('VietGAP pre-harvest interval warning');
    expect(fixture.nativeElement.querySelectorAll('p-tag.p-tag-warn')).toHaveLength(2);
  });

  it('keeps legacy details and evaluated reasons visible in a compact list row', async () => {
    const fixture = TestBed.createComponent(PhiAssessment);
    fixture.componentRef.setInput('assessment', held);
    fixture.componentRef.setInput('legacyWarning', true);
    fixture.componentRef.setInput('legacyDetails', 'Recorded pesticide warning');
    fixture.componentRef.setInput('compact', true);
    await fixture.whenStable();
    const shown = fixture.nativeElement.textContent;
    expect(shown).toContain('Recorded pesticide warning');
    expect(shown).toContain('Harvest occurred before the earliest safe date.');
    expect(fixture.nativeElement.querySelectorAll('p-tag.p-tag-danger')).toHaveLength(1);
  });

  it('suppresses redundant English PHI details when structured reason codes are present', async () => {
    const translate = TestBed.inject(TranslateService);
    const earliestKey = 'PHI warning: earliest safe harvest date {{date}}';
    translate.setTranslation('en', { [earliestKey]: earliestKey }, true);
    await firstValueFrom(translate.use('en'));

    const fixture = TestBed.createComponent(PhiAssessment);
    fixture.componentRef.setInput('assessment', held);
    fixture.componentRef.setInput('legacyWarning', true);
    fixture.componentRef.setInput(
      'legacyDetails',
      'Harvest violates pre-harvest interval; earliest safe harvest date 2026-12-03',
    );
    fixture.componentRef.setInput('compact', true);
    await fixture.whenStable();
    const shown = fixture.nativeElement.textContent;
    expect(shown).not.toContain('earliest safe harvest date 2026-12-03');
    expect(shown).toContain('PHI warning: earliest safe harvest date 03/12/2026');

    fixture.componentRef.setInput(
      'legacyDetails',
      'The lot is held because its preharvest interval evidence is incomplete.',
    );
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).not.toContain(
      'preharvest interval evidence is incomplete',
    );
  });

  it('preserves a violation, independent known dates, and zero PHI and REI values', async () => {
    const fixture = TestBed.createComponent(PhiAssessment);
    fixture.componentRef.setInput('assessment', held);
    await fixture.whenStable();
    const shown = fixture.nativeElement.textContent;
    expect(shown).toContain('PHI violation');
    expect(shown).toContain('Actual harvest date · 27/11/2026');
    expect(shown).toContain('Actual application date · 28/11/2026');
    expect(shown).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(shown).toContain('PHI (days) · 0');
    expect(shown).toContain('REI (hours) · 0');
    expect(shown).toContain('The applicable label evidence is missing.');
    expect(shown).not.toContain('Verified pesticide non-use');
  });

  it('labels a compliant assessment with verified non-use separately', async () => {
    const fixture = TestBed.createComponent(PhiAssessment);
    fixture.componentRef.setInput('assessment', {
      ...held,
      status: 'Compliant',
      reasonCodes: [],
      permitsAcceptance: true,
      permitsDelivery: true,
      applications: [],
    } satisfies PhiAssessmentDto);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Verified pesticide non-use');
    expect(fixture.nativeElement.querySelector('p-tag.p-tag-warn, p-tag.p-tag-danger')).toBeNull();

    fixture.componentRef.setInput('legacyWarning', true);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('strong').textContent).toContain('PHI compliant');
    expect(fixture.nativeElement.querySelector('p-tag.p-tag-warn').textContent).toContain(
      'VietGAP pre-harvest interval warning',
    );
  });
});
