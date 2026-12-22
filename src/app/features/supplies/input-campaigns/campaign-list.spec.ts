import { of } from 'rxjs';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { LanguageService } from '@core/i18n/language.service';
import { AuthService } from '@core/auth/auth.service';
import { InputCampaignsService } from './services/input-campaigns.service';
import { CampaignList } from './campaign-list';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
class Harness extends CampaignList {
  readonly t = {
    query: this.query,
    rows: this.rows,
    metadata: this.metadata,
    invalid: this.invalidQuery,
    loading: this.loading,
    failure: this.failure,
    load: this.load.bind(this),
    filter: this.filter.bind(this),
    reset: this.reset.bind(this),
    paginate: this.paginate.bind(this),
    valid: this.sessionValid,
  };
}
const row = {
  id: '11111111-1111-4111-8111-111111111111',
  campaignName: 'Round',
  campaignCode: 'IC-' + 'A'.repeat(32),
  registrationStartDate: null,
  expectedDeliveryDate: null,
  mode: 'DemandCollection',
  effectiveStatus: 'Open',
  storedStatus: 'Open',
  registrationDeadline: '2026-11-12',
  version: 'opaque',
} satisfies Awaited<ReturnType<InputCampaignsService['list']>>['items'][number];
const response = {
  items: [row],
  metadata: {
    pageNumber: 1,
    pageSize: 25,
    totalCount: 72,
    totalPages: 3,
    hasNextPage: true,
    hasPreviousPage: false,
  },
};
describe('CampaignList server paging and request ownership', () => {
  const query = new BehaviorSubject(convertToParamMap({}));
  const epoch = signal(1);
  const service = { list: vi.fn<InputCampaignsService['list']>(), create: vi.fn() };
  beforeEach(() => {
    query.next(convertToParamMap({}));
    epoch.set(1);
    vi.resetAllMocks();
    service.list.mockResolvedValue(response);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideTranslateService(),
        {
          provide: LanguageService,
          useValue: {
            currentLang: signal('en'),
            waitForSettlement: () => of({ status: 'target-success', lang: 'en', requestId: 1 }),
          },
        },
        { provide: ActivatedRoute, useValue: { queryParamMap: query } },
        {
          provide: AuthService,
          useValue: {
            sessionState: signal('authenticated'),
            sessionEpoch: epoch,
            role: signal('CooperativeRepresentative'),
          },
        },
        { provide: InputCampaignsService, useValue: service },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(async (_commands, extras) => {
      query.next(convertToParamMap(extras?.queryParams ?? {}));
      return true;
    });
  });
  it('loads server totals and restores filter URL values', async () => {
    query.next(
      convertToParamMap({ PageNumber: '2', PageSize: '12', SearchTerm: ' NPK ', Status: 'Open' }),
    );
    const v = TestBed.runInInjectionContext(() => new Harness()).t;
    await service.list.mock.results[0]?.value;
    expect(v.query().pageNumber).toBe(2);
    expect(v.metadata()?.totalCount).toBe(72);
    expect(v.rows()).toEqual([row]);
    expect(service.list).toHaveBeenCalledWith(
      { pageNumber: 2, pageSize: 12, searchTerm: 'NPK', status: 'Open' },
      expect.any(Function),
    );
  });
  it('rejects invalid URLs and resets explicitly', async () => {
    query.next(convertToParamMap({ PageNumber: '0' }));
    const v = TestBed.runInInjectionContext(() => new Harness()).t;
    expect(v.invalid()).toBe(true);
    expect(service.list).not.toHaveBeenCalled();
    await v.reset();
    expect(v.invalid()).toBe(false);
    expect(service.list).toHaveBeenCalledTimes(1);
  });
  it('filters from page one, reloads identical state and validates pagination', async () => {
    const v = TestBed.runInInjectionContext(() => new Harness()).t;
    await v.load();
    const values = { searchTerm: ' NPK ', status: 'Open', mode: 'DemandCollection' };
    await v.filter({ values, sort: null });
    expect(v.query()).toMatchObject({
      searchTerm: 'NPK',
      status: 'Open',
      mode: 'DemandCollection',
    });
    await v.filter({ values, sort: null });
    await v.paginate({ pageIndex: 2, pageSize: 25, first: 50 });
    expect(v.query().pageNumber).toBe(3);
    await v.paginate({ pageIndex: 2, pageSize: 12, first: 24 });
    expect(v.query().pageNumber).toBe(1);
    const calls = service.list.mock.calls.length;
    await v.paginate({ pageIndex: -1, pageSize: 25, first: -25 });
    await v.paginate({ pageIndex: 1, pageSize: 20, first: 20 });
    expect(service.list).toHaveBeenCalledTimes(calls);
    await v.filter({ values: { searchTerm: 'x'.repeat(101) }, sort: null });
    expect(service.list).toHaveBeenCalledTimes(calls);
  });
  it('keeps failed reads separate from an empty successful page', async () => {
    service.list.mockRejectedValue(new HttpErrorResponse({ status: 500 }));
    const v = TestBed.runInInjectionContext(() => new Harness()).t;
    await service.list.mock.results[0]?.value.catch(() => undefined);
    expect(v.failure()).not.toBeNull();
    expect(v.rows()).toEqual([]);
    expect(v.loading()).toBe(false);
    service.list.mockResolvedValue({ ...response, items: [] });
    await v.load();
    expect(v.failure()).toBeNull();
  });
  it('keeps diagnostics internal and can retry a failed campaign read', async () => {
    service.list.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 500,
        error: {
          errorCode: 'Unknown.PrivateCampaignCode',
          traceId: 'fixture-private-campaign-trace',
          detail: 'fixture-private-campaign-detail',
        },
      }),
    );
    const fixture = TestBed.createComponent(CampaignList);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('p-message')?.textContent).toContain(
      'The request could not be completed. Review your entries and try again.',
    );
    expect(root.outerHTML).not.toContain('fixture-private-campaign');
    expect(root.outerHTML).not.toContain('Unknown.PrivateCampaignCode');
    const retry = [...root.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Retry',
    );
    expect(retry).toBeDefined();
    retry?.click();
    await fixture.whenStable();
    expect(service.list).toHaveBeenCalledTimes(2);
    expect(root.querySelector('p-message')).toBeNull();
    expect(root.textContent).toContain(row.campaignCode);
  });
  it('drops late results and ownership after epoch changes', async () => {
    /** Resolves the pending test operation when its controlled response is released. */
    let resolve: (value: typeof response) => void = () => undefined;
    service.list.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    const v = TestBed.runInInjectionContext(() => new Harness()).t;
    epoch.set(2);
    expect(service.list.mock.calls[0]?.[1]()).toBe(false);
    resolve(response);
    await service.list.mock.results[0]?.value;
    expect(v.valid()).toBe(false);
    expect(v.rows()).toEqual([]);
  });
  it('renders a native detail link and create button without nested tab stops', async () => {
    const fixture = TestBed.createComponent(CampaignList);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).toContain(row.campaignCode);
    const table = element.querySelector('table[aria-label="Input purchase rounds"]');
    expect(table?.querySelector('tbody td:not(.app-table-ordinal)')?.textContent).toContain(
      row.campaignCode,
    );
    const code = table?.querySelector('tbody app-table-text.font-mono span.truncate');
    expect(code?.textContent).toBe(row.campaignCode);
    expect(code?.classList.contains('max-w-[min(20rem,70vw)]')).toBe(true);
    const rowHeaders = table?.querySelectorAll('tbody th[scope="row"]');
    expect(rowHeaders).toHaveLength(1);
    expect(rowHeaders?.[0]?.textContent?.trim()).toBe(row.campaignName);
    const name = rowHeaders?.[0]?.querySelector('app-table-text.font-medium span.truncate');
    expect(name?.classList.contains('max-w-[min(30rem,72vw)]')).toBe(true);
    expect(table?.querySelector('tbody p-tag')?.closest('td.whitespace-nowrap')).not.toBeNull();
    expect(element.textContent?.match(/No information available\./g)).toHaveLength(2);
    expect(element.querySelector('label[for="campaign-search"]')?.textContent).toContain(
      'Round name or code',
    );
    const createBtn = Array.from(element.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Create purchase round'),
    );
    expect(createBtn).toBeDefined();
    expect(createBtn?.tabIndex).toBe(0);
    expect(createBtn?.type).toBe('button');
    expect(createBtn?.closest('app-filter form')).not.toBeNull();
    const detail = table?.querySelector<HTMLAnchorElement>(
      'tbody a[href][aria-label="View details"]',
    );
    expect(detail?.getAttribute('href')).toContain(row.id);
    expect(detail?.querySelector('.pi-eye')).not.toBeNull();
    expect(detail?.tabIndex).toBe(0);
    expect(detail?.closest('td.whitespace-nowrap')).not.toBeNull();
    expect(detail?.querySelector('button,[tabindex]')).toBeNull();
    epoch.set(2);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('section')).toBeNull();
  });
  it('preserves campaign code search and renders explicit campaign dates', async () => {
    query.next(
      convertToParamMap({ PageNumber: '2', PageSize: '12', SearchTerm: row.campaignCode }),
    );
    service.list.mockResolvedValue({
      ...response,
      items: [{ ...row, registrationStartDate: '2026-11-01', expectedDeliveryDate: '2026-12-25' }],
      metadata: { ...response.metadata, pageNumber: 2, pageSize: 12 },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', {
      'Input purchase rounds': 'Đợt mua vật tư',
      'No information available.': 'Chưa có thông tin',
    });
    await firstValueFrom(translate.use('vi'));
    const fixture = TestBed.createComponent(CampaignList);
    await fixture.whenStable();
    expect(service.list).toHaveBeenCalledWith(
      expect.objectContaining({ pageNumber: 2, pageSize: 12, searchTerm: row.campaignCode }),
      expect.any(Function),
    );
    const element: HTMLElement = fixture.nativeElement;
    const table = element.querySelector('table[aria-label="Đợt mua vật tư"]');
    expect(table?.querySelector('tbody .app-table-ordinal')?.textContent?.trim()).toBe('13');
    expect(table?.querySelector('tbody th[scope="row"]')?.textContent?.trim()).toBe(
      row.campaignName,
    );
    expect(element.textContent).toContain('01/11/2026');
    expect(element.textContent).toContain('25/12/2026');
    expect(element.textContent).not.toContain('Chưa có thông tin');
  });

  it('forwards the typed purchase round draft and discards it with one Cancel confirmation', async () => {
    const fixture = TestBed.createComponent(CampaignList);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const trigger = [...root.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Create purchase round',
    );
    if (!trigger) throw new Error('Missing purchase round action');
    trigger.click();
    await fixture.whenStable();
    const name = root.querySelector<HTMLInputElement>(
      'app-campaign-create input[formcontrolname="campaignName"]',
    );
    if (!name) throw new Error('Missing purchase round input');
    name.value = 'Draft purchase round';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    const decision = fixture.componentInstance.confirmDiscardChanges();
    await vi.waitFor(() => {
      const stay = [...document.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === 'Stay on page',
      );
      if (!stay) throw new Error('Missing purchase round guard confirmation');
      stay.click();
    });
    expect(await decision).toBe(false);
    expect(name.value).toBe('Draft purchase round');
    const cancel = [...root.querySelectorAll<HTMLButtonElement>('app-campaign-create button')].find(
      (button) => button.textContent?.trim() === 'Cancel',
    );
    if (!cancel) throw new Error('Missing purchase round cancel button');
    cancel.click();
    await vi.waitFor(() => {
      const discard = [...document.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === 'Discard and leave',
      );
      if (!discard) throw new Error('Missing purchase round discard action');
      discard.click();
    });
    await vi.waitFor(() => expect(root.querySelector('app-campaign-create')).toBeNull());
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    expect(service.create).not.toHaveBeenCalled();
  });

  it('names the mounted dialog after its visible header and sends header close through draft protection', async () => {
    const fixture = TestBed.createComponent(CampaignList);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const open = [...root.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Create purchase round',
    );
    if (!open) throw new Error('Missing purchase round action');
    open.click();
    await fixture.whenStable();
    const dialog = [...root.querySelectorAll('[role="dialog"]')].find((candidate) =>
      candidate.querySelector('app-campaign-create'),
    );
    const titleId = dialog?.getAttribute('aria-labelledby');
    expect(titleId).toBeTruthy();
    const title = titleId ? document.getElementById(titleId) : null;
    expect(title?.textContent?.trim()).toBe('Create purchase round');
    expect(title?.closest('[role="dialog"]')).toBe(dialog);
    expect(dialog?.getAttribute('aria-modal')).toBe('true');

    const name = dialog?.querySelector<HTMLInputElement>('#round-name');
    const close = dialog?.querySelector<HTMLButtonElement>('button[aria-label="Close"]');
    if (!name || !close) throw new Error('Missing dialog input or header close');
    name.value = 'Protected draft';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    close.click();
    await vi.waitFor(() => {
      const stayButtons = [...document.querySelectorAll('button')].filter(
        (button) => button.textContent?.trim() === 'Stay on page',
      );
      expect(stayButtons).toHaveLength(1);
      stayButtons[0]?.click();
    });
    await fixture.whenStable();
    expect(name.value).toBe('Protected draft');
    expect(root.querySelector('app-campaign-create')).not.toBeNull();
    expect(service.create).not.toHaveBeenCalled();
  });
});
