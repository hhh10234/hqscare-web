import { DatePipe, DecimalPipe, registerLocaleData } from '@angular/common';
import viLocale from '@angular/common/locales/vi';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Button, ButtonDirective } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Textarea } from 'primeng/textarea';
import { DatePicker } from 'primeng/datepicker';
import { Select } from 'primeng/select';
import { Message } from 'primeng/message';
import { Dialog } from 'primeng/dialog';
import { CoordinationReferencePicker } from '../components/coordination-reference-picker/coordination-reference-picker';
import { By } from '@angular/platform-browser';
import { TestBed } from '@angular/core/testing';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { Router, provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { InputCampaignsService } from '../services/input-campaigns.service';
import { CampaignCreate } from './campaign-create';
import { CampaignDraftRow } from '../models/coordination-ui.model';
import { provideTranslateService } from '@ngx-translate/core';

registerLocaleData(viLocale);
@Component({
  selector: 'app-create-harness',
  templateUrl: './campaign-create.html',
  imports: [
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    InputText,
    Textarea,
    DatePicker,
    Select,
    Message,
    Dialog,
    CoordinationReferencePicker,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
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
    dateError: this.dateErrorKey.bind(this),
    closeReview: this.closeReview.bind(this),
    today: this.today,
    earliestDeadline: this.earliestDeadline,
    earliestDelivery: this.earliestDelivery,
    latestStart: this.latestStart,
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
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 12, 9));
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
      campaignName: 'Round',
      campaignCode: 'IC-' + 'A'.repeat(32),
      registrationStartDate: null,
      expectedDeliveryDate: null,
      mode: 'DemandCollection',
      registrationDeadline: '2026-11-13',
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
        provideTranslateService(),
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
    vi.useRealTimers();
  });
  /** Builds a valid local draft using generated reference records. */
  function validDraft(): void {
    page.t.form.setValue({
      campaignName: ' Round ',
      supplierArrangement: ' Supplier ',
      registrationDeadline: new Date(2026, 10, 13),
      registrationStartDate: new Date(2026, 10, 12),
      expectedDeliveryDate: null,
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
    expect(page.t.review()?.body.registrationStartDate).toBe('2026-11-12');
    expect(page.t.review()?.body.expectedDeliveryDate).toBeNull();
    await page.t.submit();
    expect(service.create).toHaveBeenCalledTimes(1);
    expect(service.detail).toHaveBeenCalledWith(id, expect.any(Function));
    expect(page.t.state()).toBe('synchronized');
    expect(page.hasUnsavedChanges()).toBe(false);
    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/input-campaigns/' + id);
  });
  it('validates date fields after interaction and requires delivery on or after the deadline', () => {
    expect(page.t.dateError('registrationStartDate')).toBeNull();
    page.t.form.controls.registrationStartDate.markAsDirty();
    expect(page.t.dateError('registrationStartDate')).toBe(
      'Choose a valid registration start date.',
    );
    validDraft();
    page.t.form.controls.registrationStartDate.setValue(new Date(2026, 10, 14));
    page.t.prepare();
    expect(page.t.form.hasError('invalidPeriod')).toBe(true);
    expect(page.t.dateError('registrationStartDate')).toBe(
      'Registration must start on or before its deadline.',
    );
    expect(page.t.review()).toBeNull();
    page.t.form.controls.registrationStartDate.setValue(new Date(2026, 10, 13));
    page.t.form.controls.expectedDeliveryDate.setValue(new Date(2026, 9, 20));
    page.t.prepare();
    expect(page.t.review()).toBeNull();
    expect(page.t.dateError('expectedDeliveryDate')).toBe('Choose today or a future date.');
    page.t.form.controls.expectedDeliveryDate.setValue(new Date(2026, 11, 25));
    expect(page.t.review()).toBeNull();
    page.t.prepare();
    expect(page.t.review()?.body.expectedDeliveryDate).toBe('2026-12-25');
    page.t.form.controls.expectedDeliveryDate.setValue(new Date(Number.NaN));
    page.t.prepare();
    expect(page.t.review()).toBeNull();
    expect(page.t.dateError('expectedDeliveryDate')).toBe('Choose a valid expected delivery date.');
    page.t.form.controls.expectedDeliveryDate.setValue(null);
    page.t.form.controls.registrationDeadline.setValue(new Date(Number.NaN));
    page.t.prepare();
    expect(page.t.dateError('registrationDeadline')).toBe('Choose a valid registration deadline.');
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
    expect(page.t.review()).toBeNull();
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
    const element: HTMLElement = fixture.nativeElement;
    const start = element.querySelector('#round-start');
    const delivery = element.querySelector('#round-expected-delivery');
    expect(start).toBeInstanceOf(HTMLInputElement);
    expect(delivery).toBeInstanceOf(HTMLInputElement);
    expect(start?.getAttribute('aria-describedby')).toBeNull();
    expect(element.querySelector('label[for="round-start"]')?.textContent).toContain(
      'Registration start date',
    );
    if (!(start instanceof HTMLInputElement)) throw new Error('Start input not rendered');
    start.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
    expect(start.getAttribute('aria-invalid')).toBe('true');
    expect(start.getAttribute('aria-describedby')).toBe('round-start-error');
    expect(element.querySelector('#round-start-error')?.textContent).toContain(
      'Choose a valid registration start date.',
    );
  });
  it('blocks past dates and delivery before deadline, including hand-entered values', () => {
    validDraft();
    page.t.form.controls.registrationStartDate.setValue(new Date(2026, 10, 11));
    page.t.prepare();
    expect(page.t.review()).toBeNull();
    expect(page.t.dateError('registrationStartDate')).toBe('Choose today or a future date.');
    validDraft();
    page.t.form.controls.expectedDeliveryDate.setValue(new Date(2026, 10, 12));
    page.t.prepare();
    expect(page.t.review()).toBeNull();
    expect(page.t.dateError('expectedDeliveryDate')).toBe(
      'Expected delivery must be on or after the registration deadline.',
    );
    page.t.form.controls.registrationDeadline.setValue(new Date(2026, 10, 11));
    page.t.prepare();
    expect(page.t.dateError('registrationDeadline')).toBe('Choose today or a future date.');
  });
  it('rechecks the date before writing when a review remains open across midnight', async () => {
    validDraft();
    page.t.prepare();
    expect(page.t.review()).not.toBeNull();
    vi.setSystemTime(new Date(2026, 10, 13, 1));
    await page.t.submit();
    expect(service.create).not.toHaveBeenCalled();
    expect(page.t.review()).toBeNull();
    expect(page.t.dateError('registrationStartDate')).toBe('Choose today or a future date.');
  });
  it('opens a modal review with every material, closes back to editing and keeps pending review locked', async () => {
    const fixture = TestBed.createComponent(Harness);
    page = fixture.componentInstance;
    validDraft();
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const reviewButton = element.querySelector('button[type=submit]');
    if (!(reviewButton instanceof HTMLButtonElement)) throw new Error('Review trigger missing');
    reviewButton.click();
    await fixture.whenStable();
    const modal = element.querySelector('[role="dialog"]');
    expect(modal).not.toBeNull();
    expect(modal?.getAttribute('aria-modal')).toBe('true');
    const dialog = fixture.debugElement
      .queryAll(By.directive(Dialog))
      .map((node) => node.injector.get(Dialog))
      .find((value) => value.header === 'Review before creating');
    expect(dialog?.modal).toBe(true);
    expect(modal?.textContent).toContain('NPK');
    expect(modal?.textContent).toContain('Kilogram');
    expect(element.querySelector('form [role="dialog"]')).toBeNull();
    expect(element.textContent).not.toContain(
      'Prices are estimates in VND. Creating a draft does not publish it.',
    );
    expect(service.create).not.toHaveBeenCalled();
    const back = [...(modal?.querySelectorAll('button') ?? [])].find((button) =>
      button.textContent?.includes('Back to editing'),
    );
    if (!(back instanceof HTMLButtonElement)) throw new Error('Back to editing trigger missing');
    back.click();
    await fixture.whenStable();
    expect(page.t.review()).toBeNull();
    expect(page.t.form.controls.campaignName.value).toBe(' Round ');
    page.t.prepare();
    const wait = deferred();
    service.create.mockImplementation(async () => {
      await wait.promise;
      return { id };
    });
    const pending = page.t.submit();
    page.t.closeReview();
    expect(page.t.review()).not.toBeNull();
    wait.resolve();
    await pending;
  });
  it('binds all picker floors and updates dependent bounds immediately', async () => {
    const fixture = TestBed.createComponent(Harness);
    page = fixture.componentInstance;
    validDraft();
    await fixture.whenStable();
    const pickers = fixture.debugElement.queryAll(By.directive(DatePicker));
    const start: DatePicker | undefined = pickers[0]?.injector.get(DatePicker);
    const deadline: DatePicker | undefined = pickers[1]?.injector.get(DatePicker);
    const delivery: DatePicker | undefined = pickers[2]?.injector.get(DatePicker);
    expect(start?.minDate).toEqual(new Date(2026, 10, 12));
    expect(start?.maxDate).toEqual(new Date(2026, 10, 13));
    expect(deadline?.minDate).toEqual(new Date(2026, 10, 12));
    expect(delivery?.minDate).toEqual(new Date(2026, 10, 13));
    page.t.form.controls.registrationStartDate.setValue(new Date(2026, 10, 15));
    page.t.form.controls.registrationDeadline.setValue(new Date(2026, 10, 17));
    await fixture.whenStable();
    expect(deadline?.minDate).toEqual(new Date(2026, 10, 15));
    expect(delivery?.minDate).toEqual(new Date(2026, 10, 17));
  });
});
