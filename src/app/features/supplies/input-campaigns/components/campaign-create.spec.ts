import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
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
import { CoordinationReferencePicker } from './coordination-reference-picker/coordination-reference-picker';
import { By } from '@angular/platform-browser';
import { TestBed } from '@angular/core/testing';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '@core/auth/auth.service';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { LanguageService } from '@core/i18n/language.service';
import { InputCampaignsService } from '../services/input-campaigns.service';
import { InputProductsService } from '../services/input-products.service';
import { CoordinationReferencesService } from '../services/coordination-references.service';
import { CampaignCreate } from './campaign-create';
import { CampaignDraftRow } from '../models/coordination-ui.model';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';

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
    ModalFocus,
    CoordinationReferencePicker,
    AppFormLabelComponent,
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
    rowError: this.rowError.bind(this),
    touchRowField: this.touchRowField.bind(this),
    textError: this.textError.bind(this),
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
/**
 * Clicks the rendered native button matching the visible action name.
 * @param root - Scope of the expected action.
 * @param label - Current visible action text.
 * @returns {HTMLButtonElement} The button that received the click.
 */
function clickButton(root: HTMLElement, label: string): HTMLButtonElement {
  const button = [...root.querySelectorAll('button')].find(
    (candidate) => candidate.textContent?.trim() === label,
  );
  if (!button) throw new Error('Missing action: ' + label);
  button.click();
  return button;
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
    const emptyReferencePage = {
      items: [],
      metadata: {
        pageNumber: 1,
        pageSize: 25,
        totalCount: 0,
        totalPages: 0,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        MessageService,
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: AuthService,
          useValue: { sessionState: signal('authenticated'), sessionEpoch: epoch, role },
        },
        {
          provide: LanguageService,
          useValue: {
            currentLang: signal('vi'),
            waitForSettlement: () => of({ status: 'target-success', lang: 'vi', requestId: 1 }),
          },
        },
        { provide: InputCampaignsService, useValue: service },
        {
          provide: InputProductsService,
          useValue: {
            list: vi.fn<InputProductsService['list']>().mockResolvedValue(emptyReferencePage),
          },
        },
        {
          provide: CoordinationReferencesService,
          useValue: {
            units: vi
              .fn<CoordinationReferencesService['units']>()
              .mockResolvedValue(emptyReferencePage),
          },
        },
      ],
    });
    page = TestBed.runInInjectionContext(() => new Harness());
  });
  afterEach(() => {
    vi.restoreAllMocks();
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
  it('requires review, creates once, and emits the synchronized result to its host', async () => {
    const completed = vi.fn();
    page.completed.subscribe(completed);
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
    expect(completed).toHaveBeenCalledExactlyOnceWith({ id });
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
    const add = vi.spyOn(TestBed.inject(MessageService), 'add');
    validDraft();
    page.t.prepare();
    service.create.mockRejectedValue(new HttpErrorResponse({ status }));
    await page.t.submit();
    expect(page.t.state()).toBe('outcome-unknown');
    expect(page.hasUnsavedChanges()).toBe(true);
    expect(page.t.failure()?.modalPresented).toBeUndefined();
    expect(add).not.toHaveBeenCalled();
    await page.t.submit();
    expect(service.create).toHaveBeenCalledTimes(1);
  });
  it('toasts a rejected draft once and keeps its entries editable', async () => {
    const add = vi.spyOn(TestBed.inject(MessageService), 'add');
    validDraft();
    page.t.prepare();
    service.create.mockRejectedValue(
      new HttpErrorResponse({
        status: 400,
        error: {
          traceId: 'campaign-trace',
          validationErrors: [{ field: '', code: 'Unknown.Future' }],
        },
      }),
    );

    await page.t.submit();

    expect(add).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary: 'Submitted data is invalid.',
    });
    expect(page.t.failure()?.modalPresented).toBe(true);
    expect(page.t.form.enabled).toBe(true);
    expect(page.t.rows()).toHaveLength(1);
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
    expect(page.t.rowError('stable', 'price')?.key).toBe('Submitted data is invalid.');
  });
  it('rejects invalid references, duplicate products and missing fields before creating', () => {
    page.t.prepare();
    expect(page.t.review()).toBeNull();
    validDraft();
    page.t.rows.set([row, { ...row, key: 'second' }]);
    page.t.prepare();
    expect(page.t.review()).toBeNull();
    expect(page.t.rowError('second', 'product')?.number).toBe(1);
    expect(service.create).not.toHaveBeenCalled();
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
    input.value = 'invalid';
    page.t.edit(next.key, 'price', event);
    expect(page.t.rowError(next.key, 'price')?.key).toBe(
      'Use a comma for decimals, without grouping separators.',
    );
    input.value = '1,25';
    page.t.edit(next.key, 'price', event);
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
  it('suppresses late completion and future writes after session changes', async () => {
    const completed = vi.fn();
    page.completed.subscribe(completed);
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
    expect(completed).not.toHaveBeenCalled();
  });
  it('renders the reactive modal form and keyboard-accessible Cancel button', async () => {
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
        {
          provide: LanguageService,
          useValue: {
            currentLang: signal('en'),
            waitForSettlement: () => of({ status: 'target-success', lang: 'en', requestId: 1 }),
          },
        },
        { provide: InputCampaignsService, useValue: service },
      ],
    });
    const fixture = TestBed.createComponent(CampaignCreate);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const cancel = [...element.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Cancel',
    );
    expect(cancel?.type).toBe('button');
    expect(cancel?.tabIndex).toBe(0);
    expect(element.querySelector('a[href="/supplies/input-campaigns"]')).toBeNull();
    expect(element.querySelector('#round-name')).not.toBeNull();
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

  it('retains quantities when a mode change is cancelled and requires offers only in the active mode', () => {
    validDraft();
    page.t.rows.set([{ ...row, offered: '' }]);
    page.t.prepare();
    expect(page.t.review()?.body.items?.[0]?.offeredQuantity).toBeNull();
    page.t.changeMode('QuantityLimitedOffer');
    expect(page.t.rowError('stable', 'offered')).toBeNull();
    page.t.touchRowField('stable', 'offered');
    expect(page.t.rowError('stable', 'offered')).not.toBeNull();
    page.t.prepare();
    expect(page.t.review()).toBeNull();
    page.t.rows.set([row]);
    page.t.prepare();
    const review = page.t.review();
    expect(review?.body.items?.[0]?.offeredQuantity).toBe(5.25);
    page.t.changeMode('DemandCollection');
    page.t.confirmMode.set(null);
    expect(page.t.mode()).toBe('QuantityLimitedOffer');
    expect(page.t.rows()[0]?.offered).toBe('5,25');
    expect(page.t.rows()[0]?.price).toBe('0');
    expect(page.t.review()).toBe(review);
    page.t.changeMode('DemandCollection');
    page.t.acceptMode();
    page.t.prepare();
    expect(page.t.rowError('stable', 'offered')).toBeNull();
    expect(page.t.review()?.body.items?.[0]?.offeredQuantity).toBeNull();
    page.t.changeMode('QuantityLimitedOffer');
    expect(page.t.rowError('stable', 'offered')).toBeNull();
  });

  it('collapses offer fields with N7 motion, links errors and returns focus to mode on confirmation', async () => {
    const fixture = TestBed.createComponent(Harness);
    page = fixture.componentInstance;
    validDraft();
    page.t.rows.set([{ ...row, offered: '' }]);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const group = root.querySelector('#stable-offered-fields');
    const offer = root.querySelector('#stable-offered');
    if (!(offer instanceof HTMLInputElement)) throw new Error('Offered quantity input missing');
    expect(group?.hasAttribute('inert')).toBe(true);
    expect(group?.classList.contains('[&[inert]]:hidden')).toBe(true);
    expect(group?.classList.contains('duration-200')).toBe(true);
    expect(group?.classList.contains('motion-reduce:transition-none')).toBe(true);
    expect(offer.getAttribute('aria-required')).toBeNull();
    page.t.prepare();
    page.t.changeMode('QuantityLimitedOffer');
    await fixture.whenStable();
    expect(group?.hasAttribute('inert')).toBe(false);
    expect(offer.getAttribute('aria-describedby')).toBeNull();
    expect(offer.getAttribute('aria-required')).toBe('true');
    offer.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
    expect(offer.getAttribute('aria-invalid')).toBe('true');
    expect(offer.getAttribute('aria-describedby')).toBe('stable-offered-error');
    expect(root.querySelector('#stable-offered-error')).not.toBeNull();
    offer.value = '5';
    offer.dispatchEvent(new Event('input'));
    page.t.changeMode('DemandCollection');
    await fixture.whenStable();
    offer.focus();
    page.t.acceptMode();
    expect(document.activeElement?.id).toBe('round-type');
    await fixture.whenStable();
    expect(group?.hasAttribute('inert')).toBe(true);
    expect(offer.getAttribute('aria-invalid')).toBeNull();
    expect(offer.getAttribute('aria-describedby')).toBeNull();
    expect(root.querySelector('#stable-offered-error')).toBeNull();
  });

  it('validates trimmed name and supplier independently and clears native field descriptions', async () => {
    const fixture = TestBed.createComponent(Harness);
    page = fixture.componentInstance;
    validDraft();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const name = root.querySelector<HTMLInputElement>('#round-name');
    const supplier = root.querySelector<HTMLInputElement>('#round-supplier');
    if (!name || !supplier) throw new Error('Missing text controls');
    expect(name.getAttribute('aria-describedby')).toBeNull();
    expect(supplier.getAttribute('aria-describedby')).toBeNull();

    name.value = '   ';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    supplier.value = 'y'.repeat(251);
    supplier.dispatchEvent(new Event('input', { bubbles: true }));
    page.t.prepare();
    await fixture.whenStable();
    expect(name.hasAttribute('maxlength')).toBe(false);
    expect(supplier.hasAttribute('maxlength')).toBe(false);
    expect(document.activeElement).toBe(name);
    expect(name.labels?.[0]?.textContent?.trim()).toContain('Round name');
    expect(supplier.labels?.[0]?.textContent?.trim()).toContain('Supplier arrangement');
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(name.getAttribute('aria-describedby')).toBe('round-name-error');
    expect(root.querySelector('#round-name-error')?.textContent).toContain(
      'Please enter a round name.',
    );
    expect(supplier.getAttribute('aria-describedby')).toBe('round-supplier-error');
    expect(root.querySelector('#round-supplier-error')?.textContent).toContain(
      'at most 250 characters',
    );

    name.value = ' ' + 'x'.repeat(200) + ' ';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    supplier.value = ' ';
    supplier.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(name.getAttribute('aria-invalid')).toBeNull();
    expect(name.getAttribute('aria-describedby')).toBeNull();
    expect(root.querySelector('#round-name-error')).toBeNull();
    expect(root.querySelector('#round-supplier-error')?.textContent).toContain(
      'Please enter the supplier arrangement.',
    );

    name.value = 'x'.repeat(201);
    name.dispatchEvent(new Event('input', { bubbles: true }));
    supplier.value = ' ' + 'y'.repeat(250) + ' ';
    supplier.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(root.querySelector('#round-name-error')?.textContent).toContain(
      'at most 200 characters',
    );
    expect(supplier.getAttribute('aria-describedby')).toBeNull();
    expect(page.t.review()).toBeNull();
    expect(service.create).not.toHaveBeenCalled();
  });

  it('focuses the native date input before row errors and clears its description on correction', async () => {
    const fixture = TestBed.createComponent(Harness);
    page = fixture.componentInstance;
    validDraft();
    page.t.form.controls.registrationStartDate.setValue(null);
    page.t.rows.set([{ ...row, product: null }]);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const start = root.querySelector<HTMLInputElement>('input#round-start');
    const mode = root.querySelector('[role="combobox"]#round-type');
    expect(start?.labels?.[0]?.textContent?.trim()).toContain('Registration start date');
    expect(mode?.getAttribute('aria-labelledby')).toBe('round-type-label');
    expect(mode?.getAttribute('aria-required')).toBe('true');
    expect(root.querySelector('#round-type-label')?.textContent).toContain('Round type');
    expect(start?.getAttribute('aria-describedby')).toBeNull();
    clickButton(root, 'Review draft');
    await fixture.whenStable();
    expect(document.activeElement).toBe(start);
    expect(start?.getAttribute('aria-invalid')).toBe('true');
    expect(start?.getAttribute('aria-describedby')).toBe('round-start-error');
    expect(root.querySelector('#round-start-error')?.textContent).toContain(
      'Choose a valid registration start date.',
    );
    page.t.form.controls.registrationStartDate.setValue(new Date(2026, 10, 12));
    await fixture.whenStable();
    expect(start?.getAttribute('aria-invalid')).toBeNull();
    expect(start?.getAttribute('aria-describedby')).toBeNull();
    expect(root.querySelector('#round-start-error')).toBeNull();
    expect(root.querySelector('#stable-product-error')).not.toBeNull();
  });

  it('focuses the first missing reference and clears each linked error only when corrected', async () => {
    const fixture = TestBed.createComponent(Harness);
    page = fixture.componentInstance;
    validDraft();
    page.t.rows.set([{ ...row, product: null, unit: null, price: ' ' }]);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const product = root.querySelector<HTMLButtonElement>('button#stable-product');
    const unit = root.querySelector<HTMLButtonElement>('button#stable-unit');
    const price = root.querySelector<HTMLInputElement>('input#stable-price');
    if (!product || !unit || !price || !row.product || !row.unit)
      throw new Error('Missing row controls or references');
    expect(product.getAttribute('aria-labelledby')).toBe(
      'stable-product-label stable-product-value',
    );
    expect(unit.getAttribute('aria-labelledby')).toBe('stable-unit-label stable-unit-value');
    expect(unit.getAttribute('aria-describedby')).toBeNull();

    clickButton(root, 'Review draft');
    await fixture.whenStable();
    expect(document.activeElement).toBe(product);
    expect(product.getAttribute('aria-invalid')).toBe('true');
    expect(product.getAttribute('aria-describedby')).toBe('stable-product-error');
    expect(unit.getAttribute('aria-invalid')).toBe('true');
    expect(unit.getAttribute('aria-describedby')).toBe('stable-unit-error');
    expect(price.getAttribute('aria-describedby')).toBe('stable-price-error');
    expect(root.querySelector('#stable-product-error')?.textContent).toContain(
      'Please choose an input product.',
    );
    expect(root.querySelector('#stable-unit-error')?.textContent).toContain(
      'Please choose a unit of measure.',
    );
    expect(root.querySelector('#stable-price-error')?.textContent).toContain(
      'Please enter an estimated unit price.',
    );
    expect(root.textContent).not.toContain('Use a comma for decimals');
    expect(page.t.review()).toBeNull();

    page.t.open('stable', 'product');
    page.t.select({ kind: 'product', value: row.product });
    await fixture.whenStable();
    expect(product.getAttribute('aria-invalid')).toBeNull();
    expect(product.getAttribute('aria-describedby')).toBeNull();
    expect(unit.getAttribute('aria-describedby')).toBe('stable-unit-error');
    expect(price.getAttribute('aria-describedby')).toBe('stable-price-error');

    clickButton(root, 'Review draft');
    await fixture.whenStable();
    expect(document.activeElement).toBe(unit);
    page.t.open('stable', 'unit');
    page.t.select({ kind: 'unit', value: row.unit });
    price.value = '1.25';
    price.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(unit.getAttribute('aria-describedby')).toBeNull();
    expect(root.querySelector('#stable-price-error')?.textContent).toContain(
      'Use a comma for decimals',
    );
    price.value = '0';
    price.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(price.getAttribute('aria-describedby')).toBeNull();

    clickButton(root, 'Review draft');
    await fixture.whenStable();
    expect(page.t.review()?.body.items?.[0]?.estimatedUnitPrice).toBe(0);
    expect(service.create).not.toHaveBeenCalled();
  });

  it('places Add after the rows, reveals a clean new row and validates only interacted fields', async () => {
    const fixture = TestBed.createComponent(Harness);
    page = fixture.componentInstance;
    validDraft();
    page.t.rows.set([{ ...row, unit: null }]);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    clickButton(root, 'Review draft');
    await fixture.whenStable();
    expect(root.querySelector('#stable-unit-error')).not.toBeNull();

    const add = clickButton(root, 'Add material');
    await fixture.whenStable();
    const newRow = page.t.rows()[1];
    if (!newRow) throw new Error('Missing appended row');
    const product = root.querySelector<HTMLButtonElement>('#' + newRow.key + '-product');
    const price = root.querySelector<HTMLInputElement>('#' + newRow.key + '-price');
    const fieldset = product?.closest('fieldset');
    expect(document.activeElement).toBe(product);
    if (!fieldset || !price) throw new Error('Missing new row markup');
    expect(fieldset.querySelector('legend')?.textContent?.trim()).toBe('Material 2');
    expect(fieldset.querySelector('legend')?.classList.contains('sr-only')).toBe(false);
    expect(fieldset.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(fieldset.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0);
    expect(root.querySelector('#stable-unit-error')).not.toBeNull();

    price.focus();
    expect(document.activeElement).toBe(price);
    price.blur();
    await fixture.whenStable();
    expect(price.getAttribute('aria-invalid')).toBe('true');
    expect(fieldset.querySelectorAll('[aria-invalid="true"]')).toHaveLength(1);

    clickButton(root, 'Review draft');
    await fixture.whenStable();
    expect(fieldset.querySelectorAll('[aria-invalid="true"]')).toHaveLength(3);
    expect(service.create).not.toHaveBeenCalled();
  });

  it.each(['product', 'unit'] as const)(
    'validates %s after dismissing its picker',
    async (kind) => {
      const fixture = TestBed.createComponent(Harness);
      page = fixture.componentInstance;
      validDraft();
      // A unit can only be picked for an active product.
      page.t.rows.set([{ ...row, product: kind === 'product' ? null : row.product, unit: null }]);
      await fixture.whenStable();
      const root: HTMLElement = fixture.nativeElement;
      const trigger = root.querySelector<HTMLButtonElement>('button#stable-' + kind);
      if (!trigger) throw new Error('Missing reference trigger');

      trigger.focus();
      trigger.blur();
      await fixture.whenStable();
      expect(trigger.getAttribute('aria-invalid')).toBeNull();

      trigger.click();
      await fixture.whenStable();
      const picker = fixture.debugElement
        .query(By.directive(CoordinationReferencePicker))
        ?.injector.get(CoordinationReferencePicker);
      if (!picker) throw new Error('Missing reference picker');
      expect(picker.kind()).toBe(kind);
      expect(trigger.getAttribute('aria-invalid')).toBeNull();

      picker.closed.emit();
      await fixture.whenStable();
      const errorId = 'stable-' + kind + '-error';
      expect(trigger.getAttribute('aria-invalid')).toBe('true');
      expect(trigger.getAttribute('aria-describedby')).toBe(errorId);
      expect([...root.querySelectorAll('fieldset [aria-invalid="true"]')]).toEqual([trigger]);
      expect(root.querySelector('#' + errorId)).not.toBeNull();
    },
  );

  it('focuses Add for an empty material list and blocks rows beyond 100', async () => {
    const fixture = TestBed.createComponent(Harness);
    page = fixture.componentInstance;
    validDraft();
    page.t.remove('stable');
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    clickButton(root, 'Review draft');
    await fixture.whenStable();
    expect(document.activeElement?.textContent?.trim()).toBe('Add material');
    expect(document.activeElement?.getAttribute('aria-describedby')).toBe(
      'campaign-materials-required',
    );
    expect(page.t.review()).toBeNull();
    expect(service.create).not.toHaveBeenCalled();

    page.t.rows.set(
      Array.from({ length: 99 }, (_, index) => ({ ...row, key: 'existing-' + index })),
    );
    await fixture.whenStable();
    const add = clickButton(root, 'Add material');
    await fixture.whenStable();
    expect(page.t.rows()).toHaveLength(100);
    expect(add.disabled).toBe(true);
    add.click();
    expect(page.t.rows()).toHaveLength(100);
    expect([...root.querySelectorAll('legend')].at(-1)?.textContent?.trim()).toBe('Material 100');
  });

  it('recomputes duplicate numbers after deleting a middle row without moving other row errors', async () => {
    const fixture = TestBed.createComponent(Harness);
    page = fixture.componentInstance;
    validDraft();
    if (!row.product) throw new Error('Missing row reference');
    const other = { ...row.product, id: '55555555-5555-4555-8555-555555555555' };
    page.t.rows.set([
      row,
      { ...row, key: 'middle', product: { ...other, id: '66666666-6666-4666-8666-666666666666' } },
      { ...row, key: 'original', product: other },
      { ...row, key: 'duplicate', product: other, unit: null },
    ]);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    clickButton(root, 'Review draft');
    await fixture.whenStable();
    expect(root.querySelector('#duplicate-product-error')?.textContent).toContain('row 3');
    page.t.remove('middle');
    await fixture.whenStable();
    expect(root.querySelector('#duplicate-product-error')?.textContent).toContain('row 2');
    expect(root.querySelector('#duplicate-unit-error')).not.toBeNull();
    expect(root.querySelector('#original-product-error')).toBeNull();

    page.t.remove('original');
    await fixture.whenStable();
    expect(root.querySelector('#duplicate-product-error')).toBeNull();
    expect(root.querySelector('#duplicate-product')?.getAttribute('aria-describedby')).toBeNull();
    expect(root.querySelector('#duplicate-unit-error')).not.toBeNull();
  });

  it('focuses the missing offer when it is the only invalid field', async () => {
    const fixture = TestBed.createComponent(Harness);
    page = fixture.componentInstance;
    validDraft();
    page.t.changeMode('QuantityLimitedOffer');
    page.t.rows.set([{ ...row, offered: '' }]);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    clickButton(root, 'Review draft');
    await fixture.whenStable();
    expect(document.activeElement?.id).toBe('stable-offered');
    expect(document.activeElement?.getAttribute('aria-describedby')).toBe('stable-offered-error');
    expect(root.querySelector('#stable-offered-error')?.textContent).toContain(
      'Enter a positive quantity',
    );
    expect(page.t.review()).toBeNull();
    expect(service.create).not.toHaveBeenCalled();
  });

  it.each([
    { viewportTop: 96, errorBottom: 764, expectedScroll: 47 },
    { viewportTop: 643, errorBottom: 764, expectedScroll: 34 },
    { viewportTop: 643, errorBottom: 782, expectedScroll: 0 },
  ])(
    'reveals the missing offer using the available space (%j)',
    async ({ viewportTop, errorBottom, expectedScroll }) => {
      const fixture = TestBed.createComponent(Harness);
      page = fixture.componentInstance;
      fixture.componentRef.setInput('embeddedModal', true);
      validDraft();
      page.t.changeMode('QuantityLimitedOffer');
      page.t.rows.set([{ ...row, offered: '' }]);
      await fixture.whenStable();
      const root: HTMLElement = fixture.nativeElement;
      const body = root.querySelector<HTMLElement>('.app-dialog-body');
      const offer = root.querySelector<HTMLInputElement>('#stable-offered');
      if (!body || !offer) throw new Error('Draft scroll body or offered quantity input missing');

      const viewportBottom = 733;
      const initialScrollTop = 683;
      body.scrollTop = initialScrollTop;
      const originalBounds = Element.prototype.getBoundingClientRect;
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        if (this === body) return new DOMRect(13, viewportTop, 365, viewportBottom - viewportTop);
        const scrollDelta = body.scrollTop - initialScrollTop;
        if (this === offer) return new DOMRect(49, 680 - scrollDelta, 293, 37);
        if (this.id === 'stable-offered-error') {
          return new DOMRect(49, 728 - scrollDelta, 293, errorBottom - 728);
        }
        return originalBounds.call(this);
      });
      const focus = vi.spyOn(offer, 'focus');
      expect(offer.getBoundingClientRect().bottom).toBeLessThan(viewportBottom);
      const pageScroll = window.scrollY;

      clickButton(root, 'Review draft');
      await fixture.whenStable();

      const description = root.querySelector('#stable-offered-error');
      if (!description) throw new Error('Offered quantity error missing');
      expect(offer.getAttribute('aria-describedby')).toBe(description.id);
      expect(body.scrollTop).toBe(initialScrollTop + expectedScroll);
      expect(offer.getBoundingClientRect().top).toBeGreaterThanOrEqual(viewportTop);
      expect(offer.getBoundingClientRect().bottom).toBeLessThanOrEqual(viewportBottom);
      if (expectedScroll) {
        expect(description.getBoundingClientRect().top).toBeGreaterThanOrEqual(viewportTop);
        expect(description.getBoundingClientRect().bottom).toBeLessThanOrEqual(viewportBottom);
      }
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
      expect(document.activeElement).toBe(offer);
      expect(window.scrollY).toBe(pageScroll);
      expect(page.t.review()).toBeNull();
      expect(service.create).not.toHaveBeenCalled();
    },
  );

  it('preserves mapped server errors on unedited controls after editing a row field', async () => {
    validDraft();
    page.t.prepare();
    service.create.mockRejectedValue(
      new HttpErrorResponse({
        status: 400,
        error: {
          validationErrors: [
            { field: 'items[0].unitId', code: 'Unknown.Unit' },
            { field: 'items[0].estimatedUnitPrice', code: 'Unknown.Price' },
            { field: 'supplierArrangement', code: 'Unknown.Supplier' },
          ],
        },
      }),
    );
    await page.t.submit();
    expect(page.t.rowError('stable', 'unit')?.key).toBe('Submitted data is invalid.');
    expect(page.t.rowError('stable', 'price')?.key).toBe('Submitted data is invalid.');
    expect(page.t.textError('supplierArrangement')).toBe('Submitted data is invalid.');

    if (!row.unit) throw new Error('Missing unit');
    page.t.open('stable', 'unit');
    page.t.select({ kind: 'unit', value: row.unit });
    expect(page.t.rowError('stable', 'unit')).toBeNull();
    expect(page.t.rowError('stable', 'price')?.key).toBe('Submitted data is invalid.');
    expect(page.t.textError('supplierArrangement')).toBe('Submitted data is invalid.');
    page.t.form.controls.supplierArrangement.setValue('Replacement');
    expect(page.t.textError('supplierArrangement')).toBeNull();
    expect(page.t.rowError('stable', 'price')?.key).toBe('Submitted data is invalid.');
  });
});
