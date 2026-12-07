import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { VarietyLifecycleService } from '../services/variety-lifecycle.service';
import { VarietyLifecycleExceptions } from './variety-lifecycle-exceptions';

const ADJUSTMENT_ID = '11111111-1111-4111-8111-111111111111';

/**
 * Selects an item through the rendered PrimeNG combobox and checks its label association.
 * @param fixture - Rendered test fixture.
 * @param id - Combobox input ID.
 * @param label - Localized option label.
 */
async function chooseOption(
  fixture: ComponentFixture<unknown>,
  id: string,
  label: string,
): Promise<void> {
  const root: HTMLElement = fixture.nativeElement;
  const combobox = root.querySelector<HTMLElement>('[role="combobox"]#' + id);
  const fieldLabel = root.querySelector<HTMLLabelElement>('label[for="' + id + '"]');
  expect(combobox).toBeTruthy();
  expect(fieldLabel?.id).toBe(id + '-label');
  expect(combobox?.getAttribute('aria-labelledby')).toBe(fieldLabel?.id);
  if (combobox?.getAttribute('aria-expanded') !== 'true') {
    combobox?.click();
    await fixture.whenStable();
  }
  const listboxId = combobox?.getAttribute('aria-controls');
  const listbox = listboxId ? document.getElementById(listboxId) : null;
  const option = listbox?.querySelector<HTMLElement>('[role="option"][aria-label="' + label + '"]');
  expect(option).toBeTruthy();
  option?.click();
  await fixture.whenStable();
  expect(combobox?.textContent?.trim()).toBe(label);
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
      root.querySelector<HTMLButtonElement>('article button')?.click();
      await fixture.whenStable();
      const decisionSelect = root.querySelector<HTMLElement>('#exception-decision');
      expect(decisionSelect?.textContent?.trim()).toBe('Choose a decision');
      expect(decisionSelect?.getAttribute('aria-required')).toBe('true');
      if (decision === 'PhiBlocked') {
        decisionSelect?.click();
        await fixture.whenStable();
        const listboxId = decisionSelect?.getAttribute('aria-controls');
        const listbox = listboxId ? document.getElementById(listboxId) : null;
        expect(listbox?.querySelector('[role="option"][aria-label="Reject"]')).toBeTruthy();
        expect(listbox?.querySelector('[role="option"][aria-label="Approve"]')).toBeNull();
        component['form'].setValue({
          decision: 'Approve',
          reviewDecisionNote: 'A reason',
          reviewerCredentialRef: 'A credential',
        });
        await component['submitReview']();
        expect(reviewException).not.toHaveBeenCalled();
      }
      await chooseOption(fixture, 'exception-decision', reviewDecision);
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
    root.querySelector<HTMLButtonElement>('main form button[type="submit"]')?.click();
    await fixture.whenStable();
    expect(getExceptions).toHaveBeenLastCalledWith(
      { ...filters, approvalStatus: 'Rejected', pageNumber: 1, pageSize: 12 },
      expect.any(Function),
    );

    component['changePage']({ pageIndex: 1, pageSize: 25, first: 25 });
    await fixture.whenStable();
    expect(getExceptions).toHaveBeenNthCalledWith(
      3,
      { ...filters, approvalStatus: 'Rejected', pageNumber: 2, pageSize: 25 },
      expect.any(Function),
    );
    expect(getExceptions).toHaveBeenLastCalledWith(
      { ...filters, approvalStatus: 'Rejected', pageNumber: 1, pageSize: 25 },
      expect.any(Function),
    );

    await chooseOption(fixture, 'exception-approval-status', 'Tất cả trạng thái');
    await chooseOption(fixture, 'exception-variety', 'All varieties');
    await chooseOption(fixture, 'exception-orchard', 'All orchards');
    root.querySelector<HTMLButtonElement>('main form button[type="submit"]')?.click();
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
