import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { MemberOrchardDetailDto } from '@api/models';
import { OrchardDetail } from './orchard-detail';
import { MemberOrchardsService } from '../services/member-orchards.service';

class DetailHarness extends OrchardDetail {
  readonly testing = {
    form: this.form,
    reason: this.reason,
    item: this.item,
    latest: this.latest,
    versionReady: this.versionReady,
    error: this.error,
    notice: this.notice,
    saving: this.saving,
    confirmVisible: this.confirmVisible,
    load: this.load.bind(this),
    save: this.save.bind(this),
    confirm: this.confirmStatus.bind(this),
    change: this.changeStatus.bind(this),
    accept: this.acceptLatest.bind(this),
  };
}
const row = {
  id: '11111111-1111-4111-8111-111111111111',
  orchardCode: 'ORCH-1',
  orchardName: 'Name',
  address: 'Address',
  approximateArea: null,
  contactInformation: null,
  status: 'Active',
  rowVersion: 'AAAAAAAAAAE=',
} satisfies MemberOrchardDetailDto;

describe('Orchard information and status', () => {
  const service = { get: vi.fn(), update: vi.fn(), status: vi.fn() };
  beforeEach(() => {
    vi.resetAllMocks();
    service.get.mockResolvedValue(row);
    service.update.mockResolvedValue(undefined);
    service.status.mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        { provide: MemberOrchardsService, useValue: service },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: row.id })) } },
      ],
    });
  });
  it('loads detail, keeps code immutable and refreshes after an empty successful PUT', async () => {
    const view = TestBed.runInInjectionContext(() => new DetailHarness()).testing;
    await view.load();
    expect(view.form.controls.orchardCode.disabled).toBe(true);
    view.form.controls.orchardName.setValue(' Updated ');
    await view.save();
    expect(service.update).toHaveBeenCalledWith({
      id: row.id,
      body: {
        orchardName: 'Updated',
        address: 'Address',
        approximateArea: null,
        contactInformation: null,
        rowVersion: row.rowVersion,
      },
    });
    expect(view.notice()).toBe('Changes saved.');
    expect(view.versionReady()).toBe(true);
  });
  it('requires a nonblank reason when sending false, but no reason for reactivation', async () => {
    const view = TestBed.runInInjectionContext(() => new DetailHarness()).testing;
    await view.load();
    view.confirm();
    view.reason.setValue(' ');
    await view.change();
    expect(service.status).not.toHaveBeenCalled();
    view.reason.setValue(' Reason ');
    await view.change();
    expect(service.status).toHaveBeenCalledWith({
      id: row.id,
      body: { isActive: false, rowVersion: row.rowVersion, reason: 'Reason' },
    });
    service.get.mockResolvedValue({ ...row, status: 'Inactive', rowVersion: 'AAAAAAAAAAI=' });
    await view.load();
    view.confirm();
    await view.change();
    expect(service.status).toHaveBeenLastCalledWith({
      id: row.id,
      body: { isActive: true, rowVersion: 'AAAAAAAAAAI=' },
    });
  });
  it('keeps the edited draft on conflict until the user explicitly accepts a comparison', async () => {
    const view = TestBed.runInInjectionContext(() => new DetailHarness()).testing;
    await view.load();
    view.form.controls.orchardName.setValue('My draft');
    service.update.mockRejectedValue(
      new HttpErrorResponse({ status: 409, error: { errorCode: 'Common.ConcurrencyConflict' } }),
    );
    await view.save();
    await view.save();
    expect(service.update).toHaveBeenCalledTimes(1);
    expect(view.form.controls.orchardName.value).toBe('My draft');
    expect(view.versionReady()).toBe(false);
    service.get.mockResolvedValue({
      ...row,
      orchardName: 'Other user',
      rowVersion: 'AAAAAAAAAAI=',
    });
    await view.load(true);
    expect(view.latest()?.orchardName).toBe('Other user');
    expect(view.form.controls.orchardName.value).toBe('My draft');
    view.accept(true);
    expect(view.item()?.rowVersion).toBe('AAAAAAAAAAI=');
    expect(view.form.controls.orchardName.value).toBe('My draft');
  });
  it('retains the success notice but blocks further writes if reloading fails after save', async () => {
    const view = TestBed.runInInjectionContext(() => new DetailHarness()).testing;
    await view.load();
    service.get.mockRejectedValue(new HttpErrorResponse({ status: 404 }));
    await view.save();
    await view.save();
    expect(service.update).toHaveBeenCalledTimes(1);
    expect(view.notice()).toBe('Changes saved.');
    expect(view.versionReady()).toBe(false);
    expect(view.error()?.key).toBe('Requested resource not found.');
  });
});
