import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideTranslateService, TranslatePipe } from '@ngx-translate/core';
import { IncompleteListError } from '@core/http/utils/http-error.util';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import { SupplyOrderHint } from '@app/features/supplies/supply-capacity/supply-order-hint';
import { ContractLookups } from '../models/contract-lookups.model';
import { OutputContractsService } from '../services/output-contracts.service';
import { ContractCreate } from './contract-create';

@Component({
  selector: 'app-contract-create-harness',
  templateUrl: './contract-create.html',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    DatePicker,
    Dialog,
    ModalFocus,
    InputText,
    Message,
    Select,
    SupplyOrderHint,
    Textarea,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ContractCreateHarness extends ContractCreate {
  readonly testing = {
    form: this.form,
    lookupsFailed: this.lookupsFailed,
    add: this.addItem.bind(this),
    remove: this.removeItem.bind(this),
    save: this.save.bind(this),
    retry: this.loadLookups.bind(this),
    varieties: this.varietiesFor.bind(this),
    documents: this.documents,
    upload: this.upload.bind(this),
    removeDocument: this.removeDocument.bind(this),
  };
}

const catalogs: ContractLookups = {
  units: [
    { id: 'unit', label: 'kg', active: true },
    { id: 'tonne', label: 'Tonne', shortLabel: 'TAN', active: true },
  ],
  fruitTypes: [
    { id: 'fruit-a', label: 'Mango', active: true },
    { id: 'fruit-b', label: 'Orange', active: true },
  ],
  varieties: [
    { id: 'variety-a', label: 'Mango A', active: true, parentId: 'fruit-a' },
    { id: 'variety-b', label: 'Orange B', active: true, parentId: 'fruit-b' },
  ],
  orchards: [],
};

/**
 * Prepares an editable draft with two complete contract items.
 * @param page - Harness controls for the active contract.
 * @returns The controls for the first and second rows.
 */
function prepareDraft(page: ContractCreateHarness['testing']) {
  page.add();
  page.form.patchValue({
    contractCode: 'TEST-CONTRACT',
    buyerName: 'Fixture buyer',
    signingDate: new Date(2026, 11, 12),
    expiryDate: new Date(2026, 11, 31),
  });
  const items = page.form.controls.items;
  for (const item of items.controls) {
    item.patchValue({
      fruitTypeId: 'fruit-a',
      unitId: 'unit',
      qualityCriteria: 'Fixture criteria',
      requiredQuantity: '12',
      agreedUnitPrice: '0',
      deliveryDeadline: new Date(2026, 11, 25),
    });
  }
  return { first: items.at(0), second: items.at(1) };
}

describe('ContractCreate dependent varieties', () => {
  const service = {
    lookups: vi.fn<OutputContractsService['lookups']>(),
    createContract: vi.fn().mockResolvedValue({ id: 'created-contract' }),
    uploadCommercialDocument: vi.fn<OutputContractsService['uploadCommercialDocument']>(),
    supplyCapacity: vi.fn<OutputContractsService['supplyCapacity']>(),
  };
  const toast = { show: vi.fn() };

  beforeEach(() => {
    service.lookups.mockReset().mockResolvedValue(catalogs);
    service.createContract.mockClear();
    service.uploadCommercialDocument.mockReset();
    service.supplyCapacity.mockReset().mockResolvedValue({
      overdueKg: 0,
      hasUnconvertible: false,
      months: [],
      orchards: [],
      orchardsWithoutEstimate: [],
      byDeadline: { deliverBy: '2026-12-25', availableLowKg: 3000, availableHighKg: 26000 },
    });
    toast.show.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: OutputContractsService, useValue: service },
        { provide: ModalActionToastService, useValue: toast },
      ],
    });
  });

  it('shows an indexed Common error, notifies once for unmapped paths, and clears only edited controls', async () => {
    const fixture = TestBed.createComponent(ContractCreateHarness);
    const page = fixture.componentInstance.testing;
    const { second } = prepareDraft(page);
    service.createContract.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 400,
        error: {
          traceId: 'fixture-private-contract-trace',
          detail: 'fixture-private-contract-detail',
          validationErrors: [
            { field: 'items[1].requiredQuantity', code: 'Common.InvalidInputType' },
            { field: 'buyerName', code: 'Common.InvalidInput' },
            { field: 'items[7].requiredQuantity', code: 'Common.InvalidInputType' },
          ],
        },
      }),
    );
    await page.save();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('fieldset legend')?.textContent).toContain('Contract terms');
    expect(root.querySelector('#qty-0-server-error')).toBeNull();
    expect(root.querySelector('#qty-1-server-error')?.textContent?.trim()).toBeTruthy();
    expect(root.querySelector('#qty-1')?.getAttribute('aria-describedby')).toBe(
      'qty-1-server-error',
    );
    expect(root.querySelector('#buyer-name-server-error')?.textContent?.trim()).toBeTruthy();
    expect(toast.show).toHaveBeenCalledTimes(1);
    expect(root.outerHTML).not.toContain('fixture-private-contract');
    expect(JSON.stringify(toast.show.mock.calls)).not.toContain('fixture-private-contract');

    second.controls.requiredQuantity.setValue('');
    await fixture.whenStable();
    expect(second.controls.requiredQuantity.hasError('required')).toBe(true);
    expect(root.querySelector('#qty-1-server-error')).toBeNull();
    expect(root.querySelector('#buyer-name-server-error')).not.toBeNull();
  });

  it('drops a late validation response after edit and notifies once on a current conflict', async () => {
    const fixture = TestBed.createComponent(ContractCreateHarness);
    const page = fixture.componentInstance.testing;
    const { second } = prepareDraft(page);
    let rejectSave: (reason: unknown) => void = () => undefined;
    service.createContract.mockReturnValueOnce(new Promise((_, reject) => (rejectSave = reject)));
    const pending = page.save();
    second.controls.requiredQuantity.setValue('24');
    rejectSave(
      new HttpErrorResponse({
        status: 400,
        error: {
          validationErrors: [{ field: 'items[1].requiredQuantity', code: 'Common.InvalidInput' }],
        },
      }),
    );
    await pending;
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('#qty-1-server-error')).toBeNull();
    expect(toast.show).not.toHaveBeenCalled();

    service.createContract.mockRejectedValueOnce(new HttpErrorResponse({ status: 409 }));
    await page.save();
    expect(toast.show).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ key: 'Data conflict.', owns: expect.any(Function) }),
    );
    expect(second.controls.requiredQuantity.value).toBe('24');
    expect(service.createContract).toHaveBeenCalledTimes(2);
  });

  it('opens varieties per row, closes an active overlay and resets only the changed row', async () => {
    const fixture = TestBed.createComponent(ContractCreateHarness);
    const page = fixture.componentInstance.testing;
    page.add();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const rows = page.form.controls.items.controls;
    const [first, second] = rows;
    if (!first || !second) throw new Error('Expected two contract rows');
    expect(
      [...root.querySelectorAll('[id^="contract-variety-fields-"]')].every((node) =>
        node.hasAttribute('inert'),
      ),
    ).toBe(true);
    first.patchValue({
      fruitTypeId: 'fruit-a',
      varietyId: 'variety-a',
      requiredQuantity: '12',
      agreedUnitPrice: '100',
    });
    second.patchValue({
      fruitTypeId: 'fruit-b',
      varietyId: 'variety-b',
      requiredQuantity: '25',
      agreedUnitPrice: '200',
    });
    await fixture.whenStable();
    const group = root.querySelector('#contract-variety-fields-0');
    expect(group?.hasAttribute('inert')).toBe(false);
    expect(group?.classList.contains('duration-200')).toBe(true);
    expect(group?.classList.contains('motion-reduce:transition-none')).toBe(true);
    expect(page.varieties(first).map((option) => option.id)).toEqual(['variety-a']);
    const picker = fixture.debugElement
      .queryAll(By.directive(Select))
      .map((node) => node.injector.get(Select))
      .find((select) => select.inputId === 'variety-0');
    if (!picker) throw new Error('Variety select missing');
    picker.show();
    await fixture.whenStable();
    expect(picker.overlayVisible).toBe(true);
    first.controls.varietyId.markAsTouched();
    first.controls.varietyId.markAsDirty();
    first.controls.fruitTypeId.setValue(null);
    await fixture.whenStable();
    expect(picker.overlayVisible).toBe(false);
    expect(document.activeElement?.id).toBe('fruit-0');
    expect(group?.hasAttribute('inert')).toBe(true);
    expect(first.controls.varietyId.value).toBeNull();
    expect(first.controls.varietyId.touched).toBe(false);
    expect(first.controls.varietyId.pristine).toBe(true);
    expect(first.controls.requiredQuantity.value).toBe('12');
    expect(first.controls.agreedUnitPrice.value).toBe('100');
    expect(second.controls.varietyId.value).toBe('variety-b');
    first.controls.fruitTypeId.setValue('fruit-b');
    await fixture.whenStable();
    expect(first.controls.varietyId.value).toBeNull();
    expect(page.varieties(first).map((option) => option.id)).toEqual(['variety-b']);
    page.remove(0);
    await fixture.whenStable();
    expect(root.querySelector('#contract-variety-fields-1')).not.toBeNull();
    page.add();
    await fixture.whenStable();
    const ids = [...root.querySelectorAll('[id]')].map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(root.querySelector('label[for="variety-1"]')).not.toBeNull();
  });

  it('blocks incomplete rows and submits independent quantities and optional varieties for two rows', async () => {
    const fixture = TestBed.createComponent(ContractCreateHarness);
    fixture.componentRef.setInput('embeddedModal', true);
    const created = vi.fn();
    fixture.componentInstance.created.subscribe(created);
    const page = fixture.componentInstance.testing;
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const submit = root.querySelector<HTMLButtonElement>('form button[type="submit"]');
    expect(submit?.textContent?.trim()).toBe('Create contract');
    expect(submit?.querySelectorAll('.pi')).toHaveLength(1);
    expect(submit?.querySelector('.pi-plus')).toBeInstanceOf(HTMLElement);
    expect(submit?.disabled).toBe(false);
    await page.save();
    expect(service.createContract).not.toHaveBeenCalled();
    page.form.patchValue({
      contractCode: ' CT ',
      buyerName: ' Buyer ',
      signingDate: new Date(2026, 11, 12),
      expiryDate: new Date(2026, 11, 31),
    });
    const first = page.form.controls.items.at(0);
    first.patchValue({
      requiredQuantity: '12.5',
      agreedUnitPrice: '0',
      unitId: 'unit',
      qualityCriteria: ' Grade A ',
      deliveryDeadline: new Date(2026, 11, 25),
    });
    await page.save();
    expect(service.createContract).not.toHaveBeenCalled();
    first.controls.fruitTypeId.setValue('fruit-a');
    first.controls.varietyId.setValue('variety-a');
    first.controls.fruitTypeId.setValue('fruit-b');
    page.add();
    const second = page.form.controls.items.at(1);
    second.patchValue({
      fruitTypeId: 'fruit-a',
      varietyId: 'variety-a',
      unitId: 'unit',
      qualityCriteria: 'Grade B',
      requiredQuantity: '25',
      agreedUnitPrice: '1500.5',
      deliveryDeadline: new Date(2026, 11, 26),
    });
    await page.save();
    expect(service.createContract).toHaveBeenCalledTimes(1);
    expect(created).toHaveBeenCalledExactlyOnceWith('created-contract');
    expect(service.createContract).toHaveBeenCalledWith({
      body: expect.objectContaining({
        items: [
          expect.objectContaining({
            fruitTypeId: 'fruit-b',
            varietyId: null,
            requiredQuantity: 12.5,
            agreedUnitPrice: 0,
          }),
          expect.objectContaining({
            fruitTypeId: 'fruit-a',
            varietyId: 'variety-a',
            requiredQuantity: 25,
            agreedUnitPrice: 1500.5,
          }),
        ],
      }),
    });
  });

  it('refuses a signing date after today and an item due after the contract expires', async () => {
    const fixture = TestBed.createComponent(ContractCreateHarness);
    const page = fixture.componentInstance.testing;
    const { second } = prepareDraft(page);
    const tomorrow = new Date(Date.now() + 86_400_000);
    page.form.controls.signingDate.setValue(tomorrow);
    page.form.controls.expiryDate.setValue(new Date(2099, 0, 1));
    await page.save();
    expect(page.form.controls.signingDate.hasError('future')).toBe(true);
    page.form.controls.signingDate.setValue(new Date(2026, 11, 12));
    second.controls.deliveryDeadline.setValue(new Date(2099, 0, 2));
    await page.save();
    await fixture.whenStable();
    expect(page.form.hasError('deadlineAfterExpiry')).toBe(true);
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).toContain(
      'The delivery deadline cannot be after the contract expires.',
    );
    expect(service.createContract).not.toHaveBeenCalled();
    second.controls.deliveryDeadline.setValue(new Date(2099, 0, 1));
    await page.save();
    expect(service.createContract).toHaveBeenCalledTimes(1);
  });

  it('tells whether the orchards can supply an item once it is filled in', async () => {
    const fixture = TestBed.createComponent(ContractCreateHarness);
    await fixture.whenStable();
    const { second } = prepareDraft(fixture.componentInstance.testing);
    second.patchValue({ unitId: 'tonne', requiredQuantity: '5' });
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(fixture.nativeElement.textContent).toContain('Think it over');
    });
    expect(service.supplyCapacity).toHaveBeenLastCalledWith(
      expect.objectContaining({ fruitTypeId: second.controls.fruitTypeId.value }),
    );
  });

  it('takes three decimals for a tonne and two for other units, whichever is filled in first', async () => {
    const fixture = TestBed.createComponent(ContractCreateHarness);
    await fixture.whenStable();
    const page = fixture.componentInstance.testing;
    const { second } = prepareDraft(page);
    const { requiredQuantity, unitId } = second.controls;
    requiredQuantity.setValue('1.234');
    expect(requiredQuantity.invalid).toBe(true);
    unitId.setValue('tonne');
    expect(requiredQuantity.valid).toBe(true);
    unitId.setValue('unit');
    expect(requiredQuantity.invalid).toBe(true);
  });

  it('keeps the attached files fixed while the contract is being saved', async () => {
    const receipt = {
      id: 'upload',
      originalFileName: 'contract.pdf',
      contentType: 'application/pdf',
      fileSize: 1024,
      purpose: 'Commercial',
      rowVersion: 'version',
      status: 'Staged',
      expiresAt: '2099-01-01T00:00:00Z',
      targetContractId: null,
    } as const;
    /** Finishes the pending create request. */
    let finish: (value: { id: string }) => void = () => undefined;
    service.createContract.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const fixture = TestBed.createComponent(ContractCreateHarness);
    const page = fixture.componentInstance.testing;
    prepareDraft(page);
    page.documents.set([receipt]);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const picker = root.querySelector<HTMLInputElement>('#contract-docs-input');
    const remove = root.querySelector<HTMLButtonElement>('[aria-label="Remove document"]');
    expect(picker?.disabled).toBe(false);
    expect(remove?.disabled).toBe(false);

    const saved = page.save();
    await fixture.whenStable();
    expect(service.createContract).toHaveBeenCalledTimes(1);
    expect(picker?.disabled).toBe(true);
    expect(remove?.disabled).toBe(true);
    page.removeDocument('upload');
    const input = document.createElement('input');
    input.type = 'file';
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'late.pdf')] });
    const change = new Event('change');
    input.dispatchEvent(change);
    await page.upload(change);
    expect(page.documents()).toEqual([receipt]);
    expect(service.uploadCommercialDocument).not.toHaveBeenCalled();

    finish({ id: 'created-contract' });
    await saved;
  });

  it('preserves a prefilled row through a failed catalog lookup and retry', async () => {
    service.lookups.mockRejectedValueOnce(new Error('Catalog unavailable'));
    const fixture = TestBed.createComponent(ContractCreateHarness);
    const page = fixture.componentInstance.testing;
    page.form.controls.items.at(0).patchValue({ fruitTypeId: 'fruit-a', varietyId: 'variety-a' });
    await fixture.whenStable();
    expect(page.lookupsFailed()).toBe(true);
    expect(page.form.controls.items.at(0).controls.varietyId.value).toBe('variety-a');
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('#contract-variety-fields-0')?.hasAttribute('inert')).toBe(false);
    expect(root.textContent).toContain('Catalogs could not be loaded. Item pickers may be empty.');
    await page.retry();
    await fixture.whenStable();
    expect(page.lookupsFailed()).toBe(false);
    expect(page.form.controls.items.at(0).controls.varietyId.value).toBe('variety-a');
    expect(page.varieties(page.form.controls.items.at(0))).toEqual([catalogs.varieties[0]]);
  });

  it('explains a catalog that is too long instead of suggesting a retry', async () => {
    service.lookups.mockRejectedValue(new IncompleteListError());
    const fixture = TestBed.createComponent(ContractCreateHarness);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain(
      'The list is too long to load completely. Contact the system administrator.',
    );
    expect(root.textContent).not.toContain('Catalogs could not be loaded.');
    expect(
      Array.from(root.querySelectorAll('button'), (button) => button.textContent?.trim()),
    ).not.toContain('Retry');
  });

  it('ignores a failed older catalog request after the latest retry succeeds', async () => {
    /**
     * Rejects the superseded catalog read after the current read settles.
     * @param reason - Controlled failure of the old request.
     */
    let rejectOld: (reason: Error) => void = () => undefined;
    service.lookups.mockReturnValueOnce(
      new Promise<ContractLookups>((_resolve, reject) => {
        rejectOld = reject;
      }),
    );
    const fixture = TestBed.createComponent(ContractCreateHarness);
    const page = fixture.componentInstance.testing;
    await page.retry();
    await fixture.whenStable();
    rejectOld(new Error('Older catalogs unavailable'));
    await fixture.whenStable();
    expect(page.lookupsFailed()).toBe(false);
    const item = page.form.controls.items.at(0);
    item.controls.fruitTypeId.setValue('fruit-a');
    expect(page.varieties(item)).toEqual([catalogs.varieties[0]]);
  });
});
