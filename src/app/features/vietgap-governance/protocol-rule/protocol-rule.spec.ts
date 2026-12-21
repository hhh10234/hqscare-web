import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { firstValueFrom } from 'rxjs';
import { ProtocolRule } from './protocol-rule';

describe('ProtocolRule', () => {
  let fixture: ComponentFixture<ProtocolRule>;
  let translate: TranslateService;
  let root: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [ProtocolRule],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
      ],
    });
    translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', {
      'One-time': 'Một lần',
      'Expected on {{date}}': 'Dự kiến {{date}}',
      Recommended: 'Khuyến nghị',
      'Tolerance: {{days}} days': 'Dung sai: {{days}} ngày',
      'Every {{days}} days': 'Mỗi {{days}} ngày',
      'Before adjustment': 'Trước điều chỉnh',
    });
    translate.setTranslation('en', {});
    await firstValueFrom(translate.use('vi'));
    fixture = TestBed.createComponent(ProtocolRule);
    root = fixture.nativeElement;
  });

  /** Returns the values used by the shared cells for both labels and tooltips.
   * @returns Text supplied to the shared table component.
   */
  function labels(): string[] {
    return fixture.debugElement
      .queryAll(By.directive(AppTableTextComponent))
      .map((cell) => cell.injector.get(AppTableTextComponent).value());
  }

  it('decodes the one-time rule, keeps zero tolerance and omits the duplicate window', async () => {
    fixture.componentRef.setInput(
      'snapshot',
      '{"careActionId":"11111111-1111-4111-8111-111111111111","recurrence":"OneTime","baselineMilestone":"Khi ra n\\u1ee5","expectedDate":"2026-12-23","dueWindowStart":"2026-12-23","dueWindowEnd":"2026-12-23","allowedToleranceDays":0,"enforcementLevel":"Recommended"}',
    );
    await fixture.whenStable();
    expect(labels()).toEqual([
      'Một lần · Dự kiến 23/12/2026 · Khi ra nụ',
      'Khuyến nghị · Dung sai: 0 ngày',
    ]);
    await firstValueFrom(translate.use('en'));
    await fixture.whenStable();
    expect(labels()).toEqual([
      'One-time · Expected on 23/12/2026 · Khi ra nụ',
      'Recommended · Tolerance: 0 days',
    ]);
  });

  it('formats a recurring rule, constraints and previous instructions separately', async () => {
    await firstValueFrom(translate.use('en'));
    fixture.componentRef.setInput(
      'snapshot',
      JSON.stringify({
        recurrence: 'Recurring',
        baselineCycleIntervalDays: 7,
        enforcementLevel: 'Mandatory',
        expectedDate: '2028-02-29',
        dueWindowStart: '2028-02-27',
        dueWindowEnd: '2028-03-02',
        vietGapCriterionCode: '5.1',
        preHarvestCutoffDays: 14,
      }),
    );
    fixture.componentRef.setInput('previous', 'Check leaves first');
    fixture.componentRef.setInput('showPrevious', true);
    await fixture.whenStable();
    expect(labels()).toEqual([
      'Every 7 days · Expected on 29/02/2028',
      'Mandatory · Due window: 27/02/2028 – 02/03/2028 · VietGAP criterion 5.1 · Cutoff: 14 days before harvest',
      'Check leaves first',
    ]);
    expect(root.textContent).toContain('Before adjustment');
  });

  it('ignores invalid dates, typed fields and private identifiers', async () => {
    await firstValueFrom(translate.use('en'));
    fixture.componentRef.setInput(
      'snapshot',
      JSON.stringify({
        recurrence: 'Recurring',
        baselineCycleIntervalDays: 0,
        enforcementLevel: 'Unknown',
        baselineMilestone: '11111111-1111-4111-8111-111111111111',
        allowedToleranceDays: -1,
        vietGapCriterionCode: { id: 123 },
        preHarvestCutoffDays: '0',
        expectedDate: '2026-02-29',
        dueWindowStart: '2026-12-25',
        dueWindowEnd: '2026-12-23',
      }),
    );
    await fixture.whenStable();
    expect(labels()).toEqual(['Recurring']);
    fixture.componentRef.setInput(
      'snapshot',
      JSON.stringify({
        enforcementLevel: 'Advisory',
        dueWindowStart: '2026-12-25',
        dueWindowEnd: '2026-12-25',
      }),
    );
    await fixture.whenStable();
    expect(labels()).toEqual(['Advisory · Due window: 25/12/2026']);
  });

  it('preserves legacy prose without repeating it and localizes generated timing only', async () => {
    fixture.componentRef.setInput('showPrevious', true);
    fixture.componentRef.setInput('snapshot', '  Keep soil moist  ');
    fixture.componentRef.setInput('previous', 'Keep soil moist');
    await fixture.whenStable();
    expect(labels()).toEqual(['Keep soil moist']);
    expect(root.textContent).not.toContain('Trước điều chỉnh');
    fixture.componentRef.setInput('snapshot', 'Tưới: every 3 day(s) (khi khô)');
    fixture.componentRef.setInput('previous', 'Bón: one-time (ra nụ) - lượng nhỏ');
    await fixture.whenStable();
    expect(labels()).toEqual(['Tưới: Mỗi 3 ngày (khi khô)', 'Bón: Một lần (ra nụ) - lượng nhỏ']);
    fixture.componentRef.setInput('snapshot', '[Đợt 1] Kiểm tra lá non');
    fixture.componentRef.setInput('previous', '11111111111141118111111111111111');
    await fixture.whenStable();
    expect(labels()).toEqual(['[Đợt 1] Kiểm tra lá non']);
  });

  it.each([
    undefined,
    null,
    '',
    '{invalid',
    '{}',
    '["bad"]',
    'null',
    '\\u0041',
    '11111111-1111-4111-8111-111111111111',
  ])('falls back safely and labels a previous rule when the snapshot is %s', async (value) => {
    fixture.componentRef.setInput('snapshot', value);
    fixture.componentRef.setInput('previous', '{"careActionId":"private"}');
    await fixture.whenStable();
    expect(root.textContent?.trim()).toBe('—');
    expect(labels()).toEqual([]);
    fixture.componentRef.setInput('previous', 'Tưới buổi sáng');
    await fixture.whenStable();
    expect(root.textContent).toContain('Trước điều chỉnh');
    expect(labels()).toEqual(['Tưới buổi sáng']);
  });
});
