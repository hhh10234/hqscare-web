import { of } from 'rxjs';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { CampaignItemResponse as CampaignItemDto } from '@api/models/campaign-item-response';
import { InputDemandResponse as InputDemandDto } from '@api/models/input-demand-response';
import { LanguageService } from '@core/i18n/language.service';
import { InputCampaignsService } from '@app/features/supplies/input-campaigns/services/input-campaigns.service';
import { InputDemandsService } from '@app/features/supplies/input-campaigns/services/input-demands.service';
import { CoordinationReferencesService } from '@app/features/supplies/input-campaigns/services/coordination-references.service';
import { CampaignDemandEditor } from './campaign-demand-editor';
@Component({
  selector: 'app-demand-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Harness extends CampaignDemandEditor {
  readonly t = {
    form: this.form,
    state: this.state,
    ready: this.ready,
    campaign: this.campaign,
    orchard: this.orchard,
    snapshot: this.snapshot,
    latest: this.latest,
    latestLoaded: this.latestLoaded,
    failure: this.failure,
    blocked: this.blocked,
    quantityError: this.quantityError,
    eligible: this.eligible,
    load: this.loadInitial.bind(this),
    submit: this.submit.bind(this),
    refresh: this.refreshAfterSave.bind(this),
    compare: this.compareLatest.bind(this),
    accept: this.acceptLatest.bind(this),
    choose: this.chooseAction.bind(this),
    requestClose: this.requestClose.bind(this),
    close: this.close.bind(this),
    closeConfirm: this.closeConfirm,
  };
}
const campaign = {
  id: 'campaign',
  campaignName: 'Round',
  campaignCode: 'IC-' + 'A'.repeat(32),
  registrationStartDate: null,
  expectedDeliveryDate: null,
  mode: 'QuantityLimitedOffer',
  storedStatus: 'Open',
  effectiveStatus: 'Open',
  registrationDeadline: '2026-11-12',
  serverBusinessDate: '2026-11-12',
  supplierArrangement: 'Supplier',
  notes: null,
  deliveryWindowNote: null,
  version: 'campaign-version',
} satisfies Awaited<ReturnType<InputCampaignsService['detail']>>;
const orchard = {
  orchardId: 'orchard',
  orchardName: 'Orchard',
  status: 'Active',
  hasBoundary: false,
  boundary: null,
  positions: [],
  rows: [],
  zones: [],
  truncatedLayers: [],
} satisfies Awaited<ReturnType<CoordinationReferencesService['owner']>>;
const item = {
  id: 'item',
  productName: 'NPK',
  inputProductId: 'p',
  unitId: 'u',
  unitCode: 'KG',
  unitName: 'Kilogram',
  estimatedUnitPrice: 0,
  offeredQuantity: 10,
  purchasedQuantity: null,
  unitPrice: null,
  supplierReference: null,
  expectedDeliveryDate: null,
} satisfies CampaignItemDto;
const demand: InputDemandDto = {
  id: 'demand',
  campaignItemId: 'item',
  targetOrchardId: 'orchard',
  requestedQuantity: 1.25,
  allocatedQuantity: null,
  version: 'demand-version',
  orchardName: 'Orchard',
  registrationDate: '2026-11-12',
};
describe('CampaignDemandEditor command lifecycle', () => {
  const campaigns = { detail: vi.fn<InputCampaignsService['detail']>() };
  const references = { owner: vi.fn<CoordinationReferencesService['owner']>() };
  const demands = {
    find: vi.fn<InputDemandsService['find']>(),
    register: vi.fn<InputDemandsService['register']>(),
    update: vi.fn<InputDemandsService['update']>(),
    withdraw: vi.fn<InputDemandsService['withdraw']>(),
  };
  const owned = signal(true);
  let fixture: ComponentFixture<Harness>;
  beforeEach(() => {
    vi.resetAllMocks();
    owned.set(true);
    campaigns.detail.mockResolvedValue(campaign);
    references.owner.mockResolvedValue(orchard);
    demands.find.mockResolvedValue(demand);
    demands.register.mockResolvedValue({ id: 'demand' });
    demands.update.mockResolvedValue(undefined);
    demands.withdraw.mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      imports: [Harness],
      providers: [
        {
          provide: LanguageService,
          useValue: {
            currentLang: signal('vi'),
            waitForSettlement: () => of({ status: 'target-success', lang: 'vi', requestId: 1 }),
          },
        },
        { provide: InputCampaignsService, useValue: campaigns },
        { provide: InputDemandsService, useValue: demands },
        { provide: CoordinationReferencesService, useValue: references },
      ],
    });
    fixture = TestBed.createComponent(Harness);
    fixture.componentRef.setInput('campaignId', 'campaign');
    fixture.componentRef.setInput('item', item);
    fixture.componentRef.setInput('owner', () => owned());
  });
  it('loads fresh campaign, owner without boundary and exact demand before enabling commands', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    expect(v.ready()).toBe(true);
    expect(v.eligible()).toBe(true);
    expect(v.form.controls.quantity.value).toBe('1,25');
    expect(demands.find).toHaveBeenCalledWith('campaign', 'item', 'orchard', expect.any(Function));
  });
  it('does not submit an existing demand until the owner explicitly chooses an action', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    v.form.setValue({ quantity: '2', reason: 'Reviewed change' });
    await v.submit();
    expect(demands.register).not.toHaveBeenCalled();
    expect(demands.update).not.toHaveBeenCalled();
    expect(demands.withdraw).not.toHaveBeenCalled();
    expect(v.state()).toBe('idle');
    expect(v.failure()).toBeNull();
    expect(v.form.getRawValue()).toEqual({ quantity: '2', reason: 'Reviewed change' });
    v.choose(false);
    await v.submit();
    expect(demands.update).toHaveBeenCalledOnce();
  });
  it.each(['register', 'restore', 'update', 'withdraw'])(
    'blocks %s before the fresh server registration start',
    async (action) => {
      if (action === 'register' || action === 'restore') demands.find.mockResolvedValue(null);
      await fixture.whenStable();
      const v = fixture.componentInstance.t;
      v.form.setValue({ quantity: '2', reason: 'Reviewed change' });
      if (action === 'update' || action === 'withdraw') v.choose(action === 'withdraw');
      v.campaign.set({ ...campaign, registrationStartDate: '2026-11-13' });
      expect(v.eligible()).toBe(false);
      expect(v.blocked()).toBe(true);
      await v.submit();
      expect(demands.register).not.toHaveBeenCalled();
      expect(demands.update).not.toHaveBeenCalled();
      expect(demands.withdraw).not.toHaveBeenCalled();
    },
  );
  it('preserves the draft on RegistrationNotStarted and refreshes context through explicit comparison', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    v.choose(false);
    v.form.setValue({ quantity: '2', reason: 'Reviewed change' });
    demands.update.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 400,
        error: { errorCode: 'InputCampaign.RegistrationNotStarted' },
      }),
    );
    await v.submit();
    expect(v.failure()?.key).toBe('Registration for this round has not started yet.');
    campaigns.detail.mockResolvedValue({ ...campaign, registrationStartDate: '2026-11-13' });
    await v.compare();
    expect(v.eligible()).toBe(false);
    expect(v.form.getRawValue()).toEqual({ quantity: '2', reason: 'Reviewed change' });
    await v.submit();
    expect(demands.update).toHaveBeenCalledTimes(1);
  });
  it('updates with the demand token and trimmed reason, then reloads reads', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    v.choose(false);
    v.form.setValue({ quantity: '2,5', reason: ' Changed ' });
    await v.submit();
    expect(demands.update).toHaveBeenCalledWith(
      'campaign',
      'demand',
      { expectedVersion: 'demand-version', reason: 'Changed', requestedQuantity: 2.5 },
      expect.any(Function),
    );
    expect(v.state()).toBe('synchronized');
    expect(demands.register).not.toHaveBeenCalled();
  });
  it('registers a verified absent demand without a version field', async () => {
    demands.find.mockResolvedValue(null);
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    v.form.controls.quantity.setValue('0,0001');
    await v.submit();
    expect(demands.register).toHaveBeenCalledWith(
      'campaign',
      { campaignItemId: 'item', targetOrchardId: 'orchard', requestedQuantity: 0.0001 },
      expect.any(Function),
    );
  });
  it('withdraws through its dedicated command and can register a withdrawn pair again', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    v.choose(true);
    v.form.controls.reason.setValue(' No longer needed ');
    demands.find.mockResolvedValue(null);
    await v.submit();
    expect(demands.withdraw).toHaveBeenCalledWith(
      'campaign',
      'demand',
      { expectedVersion: 'demand-version', reason: 'No longer needed' },
      expect.any(Function),
    );
    expect(v.snapshot()).toBeNull();
    v.form.controls.quantity.setValue('2');
    await v.submit();
    expect(demands.register).toHaveBeenCalledTimes(1);
  });
  it.each(['', '0', '0,00001', '9007199254740993'])(
    'rejects quantity %s before dispatch',
    async (quantity) => {
      await fixture.whenStable();
      const v = fixture.componentInstance.t;
      v.choose(false);
      v.form.setValue({ quantity, reason: 'Reason' });
      await v.submit();
      expect(demands.update).not.toHaveBeenCalled();
      expect(v.failure()).not.toBeNull();
    },
  );
  it('requires a reason for edits and blocks inactive orchards', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    v.choose(false);
    await v.submit();
    expect(demands.update).not.toHaveBeenCalled();
    expect(v.failure()?.key).toContain('reason');
    v.orchard.set({ ...orchard, status: 'Inactive' });
    v.form.controls.reason.setValue('Reason');
    await v.submit();
    expect(v.blocked()).toBe(true);
    expect(demands.update).not.toHaveBeenCalled();
  });
  it('keeps draft and original version on conflict and uses a new token only after explicit acceptance', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    v.choose(false);
    v.form.setValue({ quantity: '3', reason: 'Reason' });
    v.form.markAsDirty();
    demands.update.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 409, error: { errorCode: 'Common.ConcurrencyConflict' } }),
    );
    await v.submit();
    expect(v.state()).toBe('conflict');
    expect(v.snapshot()?.version).toBe('demand-version');
    demands.find.mockResolvedValue({ ...demand, version: 'new-version', requestedQuantity: 2 });
    await v.compare();
    expect(v.snapshot()?.version).toBe('demand-version');
    expect(v.latest()?.version).toBe('new-version');
    expect(v.form.controls.quantity.value).toBe('3');
    expect(demands.update).toHaveBeenCalledTimes(1);
    v.accept();
    await v.submit();
    expect(demands.update).toHaveBeenCalledTimes(1);
    v.choose(false);
    await v.submit();
    expect(demands.update).toHaveBeenLastCalledWith(
      'campaign',
      'demand',
      { expectedVersion: 'new-version', reason: 'Reason', requestedQuantity: 3 },
      expect.any(Function),
    );
  });
  it('does not replace a disappeared demand with an unrelated token', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    v.choose(false);
    v.form.setValue({ quantity: '3', reason: 'Reason' });
    demands.update.mockRejectedValue(new HttpErrorResponse({ status: 409 }));
    await v.submit();
    demands.find.mockResolvedValue(null);
    await v.compare();
    expect(v.latestLoaded()).toBe(true);
    expect(v.latest()).toBeNull();
    expect(v.snapshot()?.id).toBe('demand');
    v.accept();
    expect(v.snapshot()).toBeNull();
    expect(demands.register).not.toHaveBeenCalled();
  });
  it('never resends a saved write after a refresh failure', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    v.choose(false);
    v.form.setValue({ quantity: '3', reason: 'Reason' });
    demands.find.mockRejectedValueOnce(new Error('Offline'));
    await v.submit();
    expect(v.state()).toBe('saved-awaiting-refresh');
    await v.submit();
    expect(demands.update).toHaveBeenCalledTimes(1);
    demands.find.mockResolvedValue(demand);
    await v.refresh();
    expect(v.state()).toBe('synchronized');
  });
  it('blocks repeated writes when outcome is unknown and reconciles by reads only', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    v.choose(false);
    v.form.setValue({ quantity: '3', reason: 'Reason' });
    demands.update.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    await v.submit();
    expect(v.state()).toBe('outcome-unknown');
    await v.submit();
    expect(demands.update).toHaveBeenCalledTimes(1);
    await v.compare();
    expect(v.latestLoaded()).toBe(true);
    expect(demands.update).toHaveBeenCalledTimes(1);
  });
  it('does not infer absence from failed initial lookup', async () => {
    demands.find.mockRejectedValue(new Error('Offline'));
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    expect(v.ready()).toBe(false);
    await v.submit();
    expect(demands.register).not.toHaveBeenCalled();
    demands.find.mockResolvedValue(null);
    await v.load();
    expect(v.ready()).toBe(true);
  });
  it('protects a dirty draft on close and suppresses late session results', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    v.form.markAsDirty();
    v.requestClose();
    expect(v.closeConfirm()).toBe(true);
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    v.close();
    expect(closed).toHaveBeenCalledOnce();
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    await v.submit();
    expect(demands.update).not.toHaveBeenCalled();
  });
  it('suppresses old-session results while a write is pending', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    v.choose(false);
    v.form.setValue({ quantity: '3', reason: 'Reason' });
    /** Resolves the pending test operation when its controlled response is released. */
    let resolve: () => void = () => undefined;
    demands.update.mockReturnValue(
      new Promise<void>((r) => {
        resolve = r;
      }),
    );
    const pending = v.submit();
    expect(fixture.componentInstance.isSaving()).toBe(true);
    await v.submit();
    expect(demands.update).toHaveBeenCalledTimes(1);
    owned.set(false);
    resolve();
    await pending;
    expect(demands.find).toHaveBeenCalledTimes(1);
  });
  it('rechecks command notification ownership before and after read settlement', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    v.choose(false);
    expect(v.quantityError()).toBeNull();
    v.failure.set({
      key: 'Invalid',
      fields: { requestedQuantity: 'Invalid quantity' },
      rows: {},
      conflict: false,
      uncertain: false,
    });
    expect(v.quantityError()).toBe('Invalid quantity');
    v.form.setValue({ quantity: '3', reason: 'Reason' });
    await v.submit();
    expect(demands.update).toHaveBeenCalledOnce();
    for (const call of campaigns.detail.mock.calls) expect(call[1]()).toBe(true);
    for (const call of demands.find.mock.calls) expect(call[3]()).toBe(true);
    await v.compare();
    for (const call of references.owner.mock.calls) expect(call[0]()).toBe(true);
    owned.set(false);
    for (const call of campaigns.detail.mock.calls) expect(call[1]()).toBe(false);
    for (const call of demands.find.mock.calls) expect(call[3]()).toBe(false);
  });
  it('treats an already submitted 400 as a reconciliation flow without auto PUT', async () => {
    demands.find.mockResolvedValue(null);
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    v.form.controls.quantity.setValue('2');
    demands.register.mockRejectedValue(
      new HttpErrorResponse({
        status: 400,
        error: { errorCode: 'InputDemand.DemandAlreadySubmitted' },
      }),
    );
    await v.submit();
    expect(v.state()).toBe('conflict');
    expect(demands.update).not.toHaveBeenCalled();
  });
  it('keeps comparison errors and changed owner context from enabling another write', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    v.state.set('conflict');
    references.owner.mockResolvedValue({ ...orchard, orchardId: 'other' });
    await v.compare();
    expect(v.latestLoaded()).toBe(false);
    expect(v.blocked()).toBe(true);
    references.owner.mockRejectedValue(new Error('Offline'));
    await v.compare();
    expect(v.failure()).not.toBeNull();
  });
  it('invalidates ownership when the input record changes and closes a clean editor immediately', async () => {
    await fixture.whenStable();
    const v = fixture.componentInstance.t;
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    v.requestClose();
    expect(closed).toHaveBeenCalledOnce();
    fixture.componentRef.setInput('item', { ...item, id: 'another' });
    await fixture.whenStable();
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    await v.load();
    expect(demands.find).toHaveBeenCalledTimes(1);
  });
});
