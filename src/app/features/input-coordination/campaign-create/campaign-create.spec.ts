import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Router, provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { InputCampaignsService } from '../services/input-campaigns.service';
import { CampaignCreate } from './campaign-create';
import { CampaignDraftRow } from '../models/coordination-ui.model';
import { provideTranslateService } from '@ngx-translate/core';

class Harness extends CampaignCreate {
  readonly t = {
    form: this.form,
    rows: this.rows,
    mode: this.mode,
    state: this.state,
    failure: this.failure,
    review: this.review,
    picker: this.picker,
    confirmMode: this.confirmMode,
    discardVisible: this.discardVisible,
    locked: this.locked,
    valid: this.sessionValid,
    createdUrl: this.createdUrl,
    add: this.addRow.bind(this),
    remove: this.removeRow.bind(this),
    edit: this.editNumber.bind(this),
    open: this.openPicker.bind(this),
    select: this.selectReference.bind(this),
    changeMode: this.changeMode.bind(this),
    acceptMode: this.acceptMode.bind(this),
    prepare: this.prepareReview.bind(this),
    submit: this.submit.bind(this),
    discard: this.discard.bind(this),
    numberError: this.numberError.bind(this),
    owns: this.ownsPicker,
  };
}
const id = '11111111-1111-4111-8111-111111111111';
const row: CampaignDraftRow = {
  key: 'stable',
  product: {
    id,
    productName: 'NPK',
    category: 'Fertilizer',
    purchasePackage: 'Bag',
    rowVersion: '+/8AAQIDBAU=',
    brand: null,
    manufacturer: null,
    activeIngredient: null,
    status: 'Active',
  },
  unit: {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Kilogram',
    code: 'KG',
    description: null,
    rowVersion: 'v',
    status: 'Active',
  },
  price: '0',
  offered: '5,25',
};
/** @returns {{promise: Promise<void>; resolve: () => void}} Controlled write settlement. */
function deferred() {
  /** Resolves the pending test operation when its controlled response is released. */
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
describe('CampaignCreate reviewed commands and memory draft', () => {
  const service = {
    create: vi.fn<InputCampaignsService['create']>(),
    detail: vi.fn<InputCampaignsService['detail']>(),
  };
  const epoch = signal(1),
    role = signal<string | null>('CooperativeRepresentative');
  let page: Harness;
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('matchMedia', (media: string): MediaQueryList => ({
      media,
      matches: false,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    }));
    epoch.set(1);
    role.set('CooperativeRepresentative');
    service.create.mockResolvedValue({ id });
    service.detail.mockResolvedValue({
      id,
      campaignCode: 'CMP-001',
      campaignName: 'Round',
      mode: 'DemandCollection',
      registrationStartDate: null,
      registrationDeadline: '2026-11-13',
      expectedDeliveryDate: null,
      serverBusinessDate: '2026-11-12',
      storedStatus: 'Draft',
      effectiveStatus: 'Draft',
      supplierArrangement: 'Supplier',
      deliveryWindowNote: null,
      notes: null,
      version: 'version',
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { sessionState: signal('authenticated'), sessionEpoch: epoch, role },
        },
        { provide: LanguageService, useValue: { currentLang: signal('vi') } },
        { provide: InputCampaignsService, useValue: service },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    page = TestBed.runInInjectionContext(() => new Harness());
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });
  /** Builds a valid local draft using generated reference records. */
  function validDraft(): void {
    page.t.form.setValue({
      campaignName: ' Round ',
      supplierArrangement: ' Supplier ',
      registrationDeadline: new Date(2026, 10, 13),
      deliveryWindowNote: '',
      notes: '',
    });
    page.t.form.markAsDirty();
    page.t.rows.set([row]);
  }
  it('requires review, creates once, and never publishes implicitly', async () => {
    await page.t.submit();
    expect(service.create).not.toHaveBeenCalled();
    validDraft();
    page.t.prepare();
    expect(page.t.review()?.body.items?.[0]?.estimatedUnitPrice).toBe(0);
    await page.t.submit();
    expect(service.create).toHaveBeenCalledTimes(1);
    expect(service.detail).toHaveBeenCalledWith(id, expect.any(Function));
    expect(page.t.state()).toBe('synchronized');
    expect(page.hasUnsavedChanges()).toBe(false);
    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/input-campaigns/' + id);
  });
  it('freezes pending payload and rejects duplicate submission', async () => {
    validDraft();
    page.t.prepare();
    const wait = deferred();
    service.create.mockImplementation(async () => {
      await wait.promise;
      return { id };
    });
    const pending = page.t.submit();
    await page.t.submit();
    page.t.add();
    page.t.remove('stable');
    expect(page.t.rows()).toHaveLength(1);
    expect(service.create).toHaveBeenCalledTimes(1);
    expect(page.t.locked()).toBe(true);
    wait.resolve();
    await pending;
  });
  it('keeps successful write distinct from a failed refresh and never resends it', async () => {
    validDraft();
    page.t.prepare();
    service.detail.mockRejectedValue(new Error('Offline'));
    await page.t.submit();
    expect(page.t.state()).toBe('saved-awaiting-refresh');
    expect(page.t.createdUrl()).toContain(id);
    await page.t.submit();
    expect(service.create).toHaveBeenCalledTimes(1);
  });
  it.each([0, 500])('blocks automatic retry for unknown outcome %s', async (status) => {
    validDraft();
    page.t.prepare();
    service.create.mockRejectedValue(new HttpErrorResponse({ status }));
    await page.t.submit();
    expect(page.t.state()).toBe('outcome-unknown');
    expect(page.hasUnsavedChanges()).toBe(true);
    await page.t.submit();
    expect(service.create).toHaveBeenCalledTimes(1);
  });
  it('maps validation errors using submitted row order and enables correction', async () => {
    validDraft();
    page.t.prepare();
    service.create.mockRejectedValue(
      new HttpErrorResponse({
        status: 400,
        error: {
          validationErrors: [{ field: 'items[0].estimatedUnitPrice', code: 'Unknown.Future' }],
        },
      }),
    );
    await page.t.submit();
    expect(page.t.failure()?.rows['stable']?.['estimatedUnitPrice']).toBeDefined();
    expect(page.t.form.enabled).toBe(true);
    expect(page.t.numberError(row, 'price')).toBeDefined();
  });
  it('rejects invalid references, duplicate products and missing fields before creating', () => {
    page.t.prepare();
    expect(page.t.review()).toBeNull();
    validDraft();
    page.t.rows.set([row, { ...row, key: 'second' }]);
    page.t.prepare();
    expect(page.t.review()).toBeNull();
    expect(page.t.failure()).not.toBeNull();
  });
  it('requires confirmation before dropping offered quantities', () => {
    validDraft();
    page.t.changeMode('QuantityLimitedOffer');
    page.t.changeMode('DemandCollection');
    expect(page.t.mode()).toBe('QuantityLimitedOffer');
    expect(page.t.confirmMode()).toBe('DemandCollection');
    page.t.acceptMode();
    expect(page.t.mode()).toBe('DemandCollection');
    expect(page.t.rows()[0]?.offered).toBe('');
    page.t.changeMode('unknown');
    expect(page.t.mode()).toBe('DemandCollection');
  });
  it('adds stable rows, updates raw text, chooses references and invalidates review on edits', () => {
    validDraft();
    page.t.prepare();
    page.t.add();
    expect(page.t.rows()).toHaveLength(2);
    expect(page.t.review()).toBeNull();
    page.t.remove('stable');
    const next = page.t.rows()[0];
    if (!next) throw new Error('Missing row');
    page.t.open(next.key, 'product');
    if (!row.product) throw new Error('Missing product');
    page.t.select({ kind: 'product', value: row.product });
    expect(page.t.rows()[0]?.product).toEqual(row.product);
    page.t.open(next.key, 'unit');
    if (!row.unit) throw new Error('Missing unit');
    page.t.select({ kind: 'unit', value: row.unit });
    const input = document.createElement('input');
    input.value = '1,25';
    const event = new Event('input');
    Object.defineProperty(event, 'target', { value: input });
    page.t.edit(next.key, 'price', event);
    expect(page.t.rows()[0]?.price).toBe('1,25');
    expect(page.t.numberError({ ...row, price: 'invalid' }, 'price')).toBe(
      'Enter a decimal without grouping separators.',
    );
    page.t.prepare();
    expect(page.t.review()).not.toBeNull();
  });
  it('resolves translated discard confirmation and native beforeunload only for a dirty draft', async () => {
    expect(page.hasUnsavedChanges()).toBe(false);
    validDraft();
    expect(page.hasUnsavedChanges()).toBe(true);
    const pending = page.confirmDiscardChanges();
    expect(page.t.discardVisible()).toBe(true);
    page.t.discard(false);
    expect(await pending).toBe(false);
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
  it('suppresses late result, navigation and future writes after session changes', async () => {
    validDraft();
    page.t.prepare();
    const wait = deferred();
    service.create.mockImplementation(async () => {
      await wait.promise;
      return { id };
    });
    const pending = page.t.submit();
    epoch.set(2);
    expect(page.t.valid()).toBe(false);
    expect(page.hasUnsavedChanges()).toBe(false);
    wait.resolve();
    await pending;
    expect(service.detail).not.toHaveBeenCalled();
    expect(TestBed.inject(Router).navigateByUrl).not.toHaveBeenCalled();
  });
  it('renders the actual reactive form and one keyboard-accessible back link', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [CampaignCreate],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        {
          provide: AuthService,
          useValue: {
            sessionState: signal('authenticated'),
            sessionEpoch: signal(1),
            role: signal('CooperativeRepresentative'),
          },
        },
        { provide: LanguageService, useValue: { currentLang: signal('en') } },
        { provide: InputCampaignsService, useValue: service },
      ],
    });
    const fixture = TestBed.createComponent(CampaignCreate);
    await fixture.whenStable();
    const link = fixture.nativeElement.querySelector('a');
    expect(link?.getAttribute('href')).toBe('/input-campaigns');
    expect(link?.tabIndex).toBe(0);
    expect(link?.querySelector('button, [tabindex]')).toBeNull();
    expect(fixture.nativeElement.querySelector('#round-name')).not.toBeNull();
  });
});
