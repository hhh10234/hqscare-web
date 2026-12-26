import { By } from '@angular/platform-browser';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { MessageService } from 'primeng/api';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { Select } from 'primeng/select';
import { firstValueFrom, of } from 'rxjs';
import { VarietyLifecycleService } from '@core/variety-lifecycles/services/variety-lifecycle.service';
import { VarietyLifecycleExceptions } from './variety-lifecycle-exceptions';

const ADJUSTMENT_ID = '11111111-1111-4111-8111-111111111111';

/**
 * Selects an item through the rendered PrimeNG combobox and checks its label association.
 * @param fixture - Rendered test fixture.
 * @param id - Combobox input ID.
 * @param label - Localized option label.
 * @param unavailableLabel - Option that must be absent from the rendered list, if specified.
 * @returns {Promise<void>} Resolves after the option is selected and its overlay has closed.
 */
async function chooseOption(
  fixture: ComponentFixture<unknown>,
  id: string,
  label: string,
  unavailableLabel?: string,
): Promise<void> {
  const root: HTMLElement = fixture.nativeElement;
  const combobox = root.querySelector<HTMLElement>('[role="combobox"]#' + id);
  const fieldLabel = root.querySelector<HTMLLabelElement>('label[for="' + id + '"]');
  expect(combobox).toBeTruthy();
  expect(fieldLabel?.id).toBe(id + '-label');
  expect(combobox?.getAttribute('aria-labelledby')).toBe(fieldLabel?.id);
  const select = fixture.debugElement
    .queryAll(By.directive(Select))
    .map((element) => element.injector.get(Select))
    .find((instance) => instance.inputId === id);
  const overlay = select?.overlayViewChild;
  if (!combobox || !overlay) throw new Error(`PrimeNG combobox ${id} has no overlay`);

  expect(combobox.getAttribute('aria-expanded'), id + ' dropdown state').toBe('false');
  const entered = firstValueFrom(overlay.onAfterEnter);
  combobox.focus();
  combobox.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true }),
  );
  await entered;
  await fixture.whenStable();
  const option = await vi.waitFor(() => {
    expect(combobox.getAttribute('aria-expanded'), id + ' dropdown state').toBe('true');
    const listboxId = combobox.getAttribute('aria-controls');
    const listbox = listboxId ? document.getElementById(listboxId) : null;
    const options = Array.from(listbox?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
    const optionLabels = options.map((item) => item.getAttribute('aria-label'));
    expect(optionLabels, id + ' option names').toContain(label);
    if (unavailableLabel !== undefined) {
      expect(optionLabels, id + ' option names').not.toContain(unavailableLabel);
    }
    return options.find((item) => item.getAttribute('aria-label') === label);
  });
  const left = firstValueFrom(overlay.onAfterLeave);
  option?.click();
  await left;
  await fixture.whenStable();
  expect(combobox.textContent?.trim()).toBe(label);
}

describe('VarietyLifecycleExceptions', () => {
  beforeEach(() => {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
      onTestFinished(() => {
        Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      });
    }
  });

  it('loads a deep link before any default request and keeps unapplied changes out of paging', async () => {
    const orchardId = '33333333-3333-4333-8333-333333333333';
    const getExceptions = vi.fn().mockResolvedValue({ items: [], metadata: { totalCount: 100 } });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'exceptions', component: VarietyLifecycleExceptions }]),
        provideTranslateService(),
        {
          provide: AuthService,
          useValue: { sessionEpoch: signal(1), currentRole: signal('CooperativeRepresentative') },
        },
        {
          provide: VarietyLifecycleService,
          useValue: {
            getExceptions,
            reloadVarieties: vi.fn().mockResolvedValue(undefined),
            loadProtocolOrchards: vi
              .fn()
              .mockResolvedValue([{ id: orchardId, orchardName: 'Linked orchard' }]),
            varieties: signal({ options: [], failed: false }),
          },
        },
      ],
    });
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl(
      `/exceptions?ApprovalStatus=All&MemberOrchardId=${orchardId}&VarietyId=invalid&PageNumber=2&PageSize=25&Other=keep#queue`,
      VarietyLifecycleExceptions,
    );
    expect(getExceptions).toHaveBeenCalledExactlyOnceWith(
      {
        approvalStatus: undefined,
        memberOrchardId: orchardId,
        varietyId: undefined,
        pageNumber: 2,
        pageSize: 25,
      },
      expect.any(Function),
    );
    await vi.waitFor(() => {
      expect(
        harness.routeNativeElement?.querySelector('#exception-orchard')?.textContent,
      ).toContain('Linked orchard');
    });

    const filter = harness.fixture.debugElement
      .query(By.directive(AppFilterComponent))
      .injector.get(AppFilterComponent);
    filter.form.controls['approvalStatus']?.setValue('Rejected');
    component['changePage']({ pageIndex: 2, pageSize: 25, first: 50 });
    const router = TestBed.inject(Router);
    await vi.waitFor(() =>
      expect(router.parseUrl(router.url).queryParamMap.get('PageNumber')).toBe('3'),
    );
    expect(router.parseUrl(router.url).fragment).toBe('queue');
    expect(router.parseUrl(router.url).queryParamMap.get('Other')).toBe('keep');
    expect(getExceptions).toHaveBeenLastCalledWith(
      {
        approvalStatus: undefined,
        memberOrchardId: orchardId,
        varietyId: undefined,
        pageNumber: 3,
        pageSize: 25,
      },
      expect.any(Function),
    );
    expect(filter.form.controls['approvalStatus']?.value).toBeNull();
  });

  it('does not request a cooperative exception queue in an owner session', async () => {
    const getExceptions = vi.fn();
    const loadProtocolOrchards = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'exceptions', component: VarietyLifecycleExceptions }]),
        provideTranslateService(),
        {
          provide: AuthService,
          useValue: { sessionEpoch: signal(1), currentRole: signal('OrchardOwner') },
        },
        {
          provide: VarietyLifecycleService,
          useValue: {
            getExceptions,
            loadProtocolOrchards,
            varieties: signal({ options: [], failed: false }),
          },
        },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(
      '/exceptions?ApprovalStatus=All&PageSize=25',
      VarietyLifecycleExceptions,
    );
    expect(getExceptions).not.toHaveBeenCalled();
    expect(loadProtocolOrchards).not.toHaveBeenCalled();
  });

  it.each(['Approve', 'Reject', 'Conflict', 'PhiBlocked'] as const)(
    'submits %s for the pending row and refreshes the filtered queue',
    async (decision) => {
      const item = {
        adjustmentId: ADJUSTMENT_ID,
        approvalStatus: 'PendingExceptionReview' as const,
        baselineRuleSnapshot: 'Every seven days',
        adjustedRule: 'Every ten days',
        seasonRowVersion: 'AAAAAAAAB9E=',
        phiDecision: { canSubmit: true, canApprove: decision !== 'PhiBlocked', reasonCodes: [] },
      };
      const getExceptions = vi
        .fn()
        .mockResolvedValue({ items: [item], metadata: { totalCount: 1 } });
      const reviewException = vi.fn().mockResolvedValue({});
      const reviewDecision =
        decision === 'Conflict' ? 'Approve' : decision === 'PhiBlocked' ? 'Reject' : decision;
      if (decision === 'Conflict') {
        reviewException.mockRejectedValueOnce(
          new HttpErrorResponse({
            status: 409,
            error: { errorCode: 'VarietyLifecycle.ExceptionAlreadyReviewed', status: 409 },
          }),
        );
        getExceptions
          .mockResolvedValueOnce({ items: [item], metadata: { totalCount: 1 } })
          .mockResolvedValueOnce({ items: [], metadata: { totalCount: 0 } });
      }
      await TestBed.configureTestingModule({
        imports: [VarietyLifecycleExceptions],
        providers: [
          provideRouter([]),
          provideTranslateService(),
          {
            provide: AuthService,
            useValue: { sessionEpoch: signal(1), currentRole: signal('CooperativeRepresentative') },
          },
          {
            provide: VarietyLifecycleService,
            useValue: {
              getExceptions,
              reviewException,
              loadProtocolOrchards: vi.fn().mockResolvedValue([]),
              reloadVarieties: vi.fn().mockResolvedValue(undefined),
              varieties: signal({ options: [], failed: false }),
            },
          },
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(VarietyLifecycleExceptions);
      await fixture.whenStable();

      expect(fixture.nativeElement.textContent).toContain('Every seven days');
      expect(fixture.nativeElement.textContent).toContain('Every ten days');
      const component = fixture.componentInstance;
      const root: HTMLElement = fixture.nativeElement;
      const reviewAction = root.querySelector<HTMLButtonElement>('app-table tbody button');
      expect(reviewAction?.getAttribute('aria-label')).toContain('Review exception');
      expect(reviewAction?.textContent?.trim()).toBe('');
      expect(reviewAction?.classList.contains('p-button-outlined')).toBe(true);
      expect(reviewAction?.querySelector('.pi-check-square')).toBeTruthy();
      reviewAction?.dispatchEvent(new MouseEvent('mouseenter'));
      await vi.waitFor(() =>
        expect(document.querySelector('[role="tooltip"]')?.textContent?.trim()).toBe(
          'Review exception',
        ),
      );
      reviewAction?.dispatchEvent(new MouseEvent('mouseleave'));
      await vi.waitFor(() => expect(document.querySelector('[role="tooltip"]')).toBeNull());
      reviewAction?.click();
      await fixture.whenStable();
      const decisionSelect = root.querySelector<HTMLElement>('#exception-decision');
      expect(decisionSelect?.textContent?.trim()).toBe('Choose a decision');
      expect(decisionSelect?.getAttribute('aria-required')).toBe('true');
      if (decision === 'PhiBlocked') {
        component['form'].setValue({
          decision: 'Approve',
          reviewDecisionNote: 'A reason',
          reviewerCredentialRef: 'A credential',
        });
        await component['submitReview']();
        expect(reviewException).not.toHaveBeenCalled();
        component['form'].controls.decision.reset();
        await fixture.whenStable();
      }
      await chooseOption(
        fixture,
        'exception-decision',
        reviewDecision,
        decision === 'PhiBlocked' ? 'Approve' : undefined,
      );
      await chooseOption(fixture, 'exception-decision', 'Choose a decision');
      expect(component['form'].controls.decision.value).toBeNull();
      await chooseOption(fixture, 'exception-decision', reviewDecision);
      component['form'].patchValue({
        reviewDecisionNote: ' Decision note ',
        reviewerCredentialRef: ' Credential reference ',
      });
      await component['submitReview']();

      expect(reviewException).toHaveBeenCalledWith(
        {
          adjustmentId: ADJUSTMENT_ID,
          body: {
            decision: reviewDecision,
            rowVersion: item.seasonRowVersion,
            reviewDecisionNote: 'Decision note',
            reviewerCredentialRef: 'Credential reference',
          },
        },
        expect.any(Function),
      );
      if (decision === 'Conflict') {
        expect(component['reviewError']()?.key).toContain('already been reviewed');
        expect(component['review']()?.approvalStatus).toBeUndefined();
        expect(component['form'].controls.reviewDecisionNote.value).toBe(' Decision note ');
      }
      expect(getExceptions).toHaveBeenCalledTimes(2);
      expect(getExceptions).toHaveBeenLastCalledWith(
        expect.objectContaining({
          pageNumber: 1,
          pageSize: 12,
          approvalStatus: 'PendingExceptionReview',
        }),
        expect.any(Function),
      );
    },
  );
  it.each([undefined, 'trace-exception-date'])(
    'shows the saved-occurrence rejection with optional trace %s and refreshes the pending item',
    async (traceId) => {
      const item = {
        adjustmentId: ADJUSTMENT_ID,
        approvalStatus: 'PendingExceptionReview' as const,
        seasonRowVersion: 'old-season-token',
        phiDecision: { canSubmit: true, canApprove: true, reasonCodes: [] },
      };
      const getExceptions = vi
        .fn()
        .mockResolvedValueOnce({ items: [item], metadata: { totalCount: 1 } })
        .mockResolvedValueOnce({
          items: [{ ...item, seasonRowVersion: 'fresh-season-token' }],
          metadata: { totalCount: 1 },
        });
      const reviewException = vi.fn().mockRejectedValue(
        new HttpErrorResponse({
          status: 409,
          error: {
            status: 409,
            errorCode: 'CropSeason.CarePlanOccurrenceDateOutOfRange',
            traceId,
            detail: 'Raw server detail',
          },
        }),
      );
      const toast = vi.fn();
      await TestBed.configureTestingModule({
        imports: [VarietyLifecycleExceptions],
        providers: [
          provideRouter([]),
          provideTranslateService(),
          { provide: MessageService, useValue: { add: toast } },
          {
            provide: LanguageService,
            useValue: {
              waitForSettlement: () => of({ status: 'target-success', lang: 'en', requestId: 1 }),
            },
          },
          {
            provide: AuthService,
            useValue: { sessionEpoch: signal(1), currentRole: signal('CooperativeRepresentative') },
          },
          {
            provide: VarietyLifecycleService,
            useValue: {
              getExceptions,
              reviewException,
              loadProtocolOrchards: vi.fn().mockResolvedValue([]),
              reloadVarieties: vi.fn().mockResolvedValue(undefined),
              varieties: signal({ options: [], failed: false }),
            },
          },
        ],
      }).compileComponents();
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('en', { 'Trace ID: {{traceId}}': 'Trace ID: {{traceId}}' });
      await firstValueFrom(translate.use('en'));
      const fixture = TestBed.createComponent(VarietyLifecycleExceptions);
      await fixture.whenStable();
      const component = fixture.componentInstance;
      component['openReview'](item);
      component['form'].setValue({
        decision: 'Approve',
        reviewDecisionNote: 'Decision note',
        reviewerCredentialRef: 'Credential reference',
      });

      await component['submitReview']();
      await fixture.whenStable();
      const view: HTMLElement = fixture.nativeElement;

      expect(reviewException).toHaveBeenCalledWith(
        {
          adjustmentId: ADJUSTMENT_ID,
          body: {
            decision: 'Approve',
            rowVersion: 'old-season-token',
            reviewDecisionNote: 'Decision note',
            reviewerCredentialRef: 'Credential reference',
          },
        },
        expect.any(Function),
      );
      const summary =
        'The saved care plan occurrence prevents this adjustment because the resulting date is outside the supported calendar.';
      expect(view.textContent).not.toContain(summary);
      expect(view.textContent).not.toContain('Raw server detail');
      expect(view.textContent).not.toContain('Trace ID');
      expect(toast).toHaveBeenCalledExactlyOnceWith({
        severity: 'error',
        summary,
      });
      expect(component['reviewError']()?.conflict).toBe(false);
      expect(component['review']()).toMatchObject({
        approvalStatus: 'PendingExceptionReview',
        seasonRowVersion: 'fresh-season-token',
      });
      expect(component['reviewNotice']()).toEqual([]);
      expect(component['form'].controls.reviewDecisionNote.value).toBe('Decision note');
      expect(component['form'].controls.decision.value).toBeNull();
      expect(getExceptions).toHaveBeenCalledTimes(2);
    },
  );

  it('keeps filters across pages, recovers from an emptied page, and exposes failed reads', async () => {
    const getExceptions = vi.fn().mockRejectedValueOnce(new Error('Private queue detail'));
    getExceptions.mockResolvedValue({ items: [], metadata: { totalCount: 0 } });
    const reviewException = vi.fn();
    const filters = {
      varietyId: '22222222-2222-4222-8222-222222222222',
      memberOrchardId: '33333333-3333-4333-8333-333333333333',
    };
    const loadProtocolOrchards = vi
      .fn()
      .mockRejectedValueOnce(new Error('Lookup unavailable'))
      .mockResolvedValue([{ id: filters.memberOrchardId, orchardName: 'Member orchard' }]);
    const varieties = signal<{ options: { id: string; label: string }[]; failed: boolean }>({
      options: [],
      failed: false,
    });
    await TestBed.configureTestingModule({
      imports: [VarietyLifecycleExceptions],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        {
          provide: AuthService,
          useValue: { sessionEpoch: signal(1), currentRole: signal('CooperativeRepresentative') },
        },
        {
          provide: VarietyLifecycleService,
          useValue: {
            getExceptions,
            reviewException,
            loadProtocolOrchards,
            reloadVarieties: vi.fn().mockResolvedValue(undefined),
            varieties,
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(VarietyLifecycleExceptions);
    await fixture.whenStable();
    const component = fixture.componentInstance;
    expect(fixture.nativeElement.textContent).toContain('The request could not be completed.');
    expect(fixture.nativeElement.textContent).not.toContain('Private queue detail');
    expect(component['lookupError']()).toBe(true);

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', { Rejected: 'Đã từ chối', 'All statuses': 'Tất cả trạng thái' });
    await firstValueFrom(translate.use('vi'));
    varieties.set({ options: [{ id: filters.varietyId, label: 'Local variety' }], failed: false });
    await component['loadLookups']();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    await chooseOption(fixture, 'exception-approval-status', 'Đã từ chối');
    await chooseOption(fixture, 'exception-variety', 'Local variety');
    await chooseOption(fixture, 'exception-orchard', 'Member orchard');
    root.querySelector<HTMLButtonElement>('main app-filter button[type="submit"]')?.click();
    await fixture.whenStable();
    expect(root.querySelector('app-table tbody')?.textContent).toContain(
      'No matching protocol exceptions.',
    );
    expect(getExceptions).toHaveBeenLastCalledWith(
      { ...filters, approvalStatus: 'Rejected', pageNumber: 1, pageSize: 12 },
      expect.any(Function),
    );

    component['changePage']({ pageIndex: 1, pageSize: 25, first: 25 });
    await fixture.whenStable();
    expect(getExceptions).toHaveBeenLastCalledWith(
      { ...filters, approvalStatus: 'Rejected', pageNumber: 1, pageSize: 25 },
      expect.any(Function),
    );

    getExceptions.mockResolvedValueOnce({
      items: [
        {
          adjustmentId: ADJUSTMENT_ID,
          approvalStatus: 'Rejected',
          orchardName: 'Member orchard',
          ownerFullName: 'Orchard owner',
          seasonName: 'Summer crop',
          varietyName: 'Local variety',
          baselineRuleSnapshot: JSON.stringify({
            careActionId: ADJUSTMENT_ID,
            baselineMilestone: 'First flowering',
          }),
          originalRule: 'Original rule',
          reviewDecisionNote: 'Decision note',
          reviewerCredentialRef: 'Credential reference',
        },
      ],
      metadata: { totalCount: 26 },
    });
    component['changePage']({ pageIndex: 1, pageSize: 25, first: 25 });
    await fixture.whenStable();
    expect(getExceptions).toHaveBeenNthCalledWith(
      4,
      { ...filters, approvalStatus: 'Rejected', pageNumber: 2, pageSize: 25 },
      expect.any(Function),
    );
    const ordinal = root.querySelector('app-table tbody .app-table-ordinal');
    expect(ordinal?.textContent?.trim()).toBe('26');
    const exceptionRow = ordinal?.closest('tr');
    const rule = exceptionRow?.querySelector('app-protocol-rule');
    expect(rule?.textContent).toContain('First flowering');
    expect(rule?.textContent).toContain('Original rule');
    expect(rule?.textContent).not.toContain('careActionId');
    for (const value of [
      'Member orchard',
      'Orchard owner',
      'Summer crop',
      'Local variety',
      'Original rule',
      'Decision note',
      'Credential reference',
    ]) {
      expect(exceptionRow?.textContent).toContain(value);
    }
    expect(exceptionRow?.querySelector('button')).toBeNull();

    await component['load']();
    await fixture.whenStable();
    expect(getExceptions).toHaveBeenLastCalledWith(
      { ...filters, approvalStatus: 'Rejected', pageNumber: 1, pageSize: 25 },
      expect.any(Function),
    );

    await chooseOption(fixture, 'exception-approval-status', 'Tất cả trạng thái');
    await chooseOption(fixture, 'exception-variety', 'All varieties');
    await chooseOption(fixture, 'exception-orchard', 'All orchards');
    root.querySelector<HTMLButtonElement>('main app-filter button[type="submit"]')?.click();
    await fixture.whenStable();
    expect(getExceptions).toHaveBeenLastCalledWith(
      {
        varietyId: undefined,
        memberOrchardId: undefined,
        approvalStatus: undefined,
        pageNumber: 1,
        pageSize: 25,
      },
      expect.any(Function),
    );

    component['openReview']({ adjustmentId: ADJUSTMENT_ID, approvalStatus: 'Rejected' });
    await component['submitReview']();
    expect(reviewException).not.toHaveBeenCalled();
    component['openReview']({
      adjustmentId: ADJUSTMENT_ID,
      approvalStatus: 'PendingExceptionReview',
    });
    await component['submitReview']();
    expect(reviewException).not.toHaveBeenCalled();
    component['closeReview']();
    expect(component['review']()).toBeNull();
  });
});
