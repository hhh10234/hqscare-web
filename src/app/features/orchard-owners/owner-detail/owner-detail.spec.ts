import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { OrchardOwnerDto } from '@api/models';
import { OrchardOwnersService } from '../services/orchard-owners.service';
import { OwnerDetail } from './owner-detail';

class DetailHarness extends OwnerDetail {
  readonly testing = {
    form: this.form,
    reason: this.reason,
    identityVerified: this.identityVerified,
    item: this.item,
    error: this.error,
    actionError: this.actionError,
    notice: this.notice,
    action: this.action,
    temporaryPassword: this.temporaryPassword,
    isLocked: this.isLocked,
    load: this.load.bind(this),
    save: this.save.bind(this),
    open: this.open.bind(this),
    confirm: this.confirm.bind(this),
    fieldError: this.fieldError.bind(this),
  };
}

const owner = {
  id: '11111111-1111-4111-8111-111111111111',
  username: 'owner01',
  fullName: 'Nguyen Van A',
  email: 'a@example.com',
  phoneNumber: '0912345678',
  role: 'OrchardOwner',
  isActive: true,
  effectiveStatus: 'Active',
  orchardId: '22222222-2222-4222-8222-222222222222',
  orchardName: 'Vuon A',
  orchardAddress: 'Xa A',
  createdAt: '2026-11-01T00:00:00Z',
  rowVersion: 'AAAAAAAAAAE=',
} satisfies OrchardOwnerDto;

/**
 * Builds a ProblemDetails HTTP error like the generated client throws.
 * @param status - HTTP status.
 * @param errorCode - Backend error code.
 * @returns {HttpErrorResponse} Error response.
 */
function problem(status: number, errorCode: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { status, errorCode, traceId: 't-1' } });
}

describe('OwnerDetail (UC-007/008/009)', () => {
  const service = {
    get: vi.fn(),
    update: vi.fn(),
    setStatus: vi.fn(),
    unlock: vi.fn(),
    resetAccess: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    service.get.mockResolvedValue(owner);
    service.update.mockResolvedValue(undefined);
    service.setStatus.mockResolvedValue(undefined);
    service.unlock.mockResolvedValue(undefined);
    service.resetAccess.mockResolvedValue({ temporaryPassword: 'Tmp-Pass#1' });
    TestBed.configureTestingModule({
      providers: [
        { provide: OrchardOwnersService, useValue: service },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ id: owner.id })),
            queryParamMap: of(convertToParamMap({})),
          },
        },
      ],
    });
  });

  /**
   * Creates the harness and waits for the initial load.
   * @returns {Promise<DetailHarness['testing']>} Exposed protected members.
   */
  async function create(): Promise<DetailHarness['testing']> {
    const view = TestBed.runInInjectionContext(() => new DetailHarness()).testing;
    await view.load();
    return view;
  }

  it('saves trimmed contact fields with the read version and reloads', async () => {
    const view = await create();
    const reads = service.get.mock.calls.length;
    view.form.controls.fullName.setValue(' Nguyen Van B ');
    view.form.controls.fullName.markAsDirty();
    await view.save();
    expect(service.update).toHaveBeenCalledWith({
      id: owner.id,
      body: {
        fullName: 'Nguyen Van B',
        email: 'a@example.com',
        phoneNumber: '0912345678',
        rowVersion: owner.rowVersion,
      },
    });
    expect(view.notice()).toBe('Owner information saved.');
    expect(service.get).toHaveBeenCalledTimes(reads + 1);
  });

  it('does not send an update when nothing changed', async () => {
    const view = await create();
    await view.save();
    expect(service.update).not.toHaveBeenCalled();
    expect(view.notice()).toBe('No changes to save.');
  });

  it('shows a duplicate phone error on the phone field', async () => {
    service.update.mockRejectedValue(problem(409, 'User.PhoneNumberAlreadyExists'));
    const view = await create();
    view.form.controls.phoneNumber.setValue('0999999999');
    view.form.controls.phoneNumber.markAsDirty();
    await view.save();
    expect(view.fieldError('phoneNumber')).toBe('This phone number is already in use.');
  });

  it('marks a stale version as a conflict', async () => {
    service.update.mockRejectedValue(problem(409, 'Common.ConcurrencyConflict'));
    const view = await create();
    view.form.controls.fullName.setValue('Changed');
    view.form.controls.fullName.markAsDirty();
    await view.save();
    expect(view.error()?.conflict).toBe(true);
  });

  it('requires a reason to deactivate and sends isActive false with the version', async () => {
    const view = await create();
    view.open('deactivate');
    view.reason.setValue('   ');
    await view.confirm();
    expect(service.setStatus).not.toHaveBeenCalled();
    view.reason.setValue(' Left the cooperative ');
    await view.confirm();
    expect(service.setStatus).toHaveBeenCalledWith({
      id: owner.id,
      body: { isActive: false, rowVersion: owner.rowVersion, reason: 'Left the cooperative' },
    });
    expect(view.action()).toBeNull();
    expect(view.notice()).toBe('Account deactivated.');
  });

  it('requires a reason to activate and sends the trimmed reason', async () => {
    service.get.mockResolvedValue({ ...owner, isActive: false, effectiveStatus: 'Inactive' });
    const view = await create();
    view.open('activate');
    await view.confirm();
    expect(service.setStatus).not.toHaveBeenCalled();
    view.reason.setValue('   ');
    await view.confirm();
    expect(service.setStatus).not.toHaveBeenCalled();
    view.reason.setValue(' Audit passed ');
    await view.confirm();
    expect(service.setStatus).toHaveBeenCalledWith({
      id: owner.id,
      body: { isActive: true, rowVersion: owner.rowVersion, reason: 'Audit passed' },
    });
  });

  it('unlocks a locked account with a reason', async () => {
    service.get.mockResolvedValue({ ...owner, effectiveStatus: 'Locked' });
    const view = await create();
    expect(view.isLocked()).toBe(true);
    view.open('unlock');
    view.reason.setValue('Owner called the cooperative');
    await view.confirm();
    expect(service.unlock).toHaveBeenCalledWith({
      id: owner.id,
      body: { reason: 'Owner called the cooperative' },
    });
  });

  it('requires identity confirmation, then shows the temporary password once', async () => {
    const view = await create();
    view.open('reset');
    view.reason.setValue('Forgot password');
    await view.confirm();
    expect(service.resetAccess).not.toHaveBeenCalled();
    view.identityVerified.setValue(true);
    await view.confirm();
    expect(service.resetAccess).toHaveBeenCalledWith({
      id: owner.id,
      body: { identityVerified: true, reason: 'Forgot password', rowVersion: owner.rowVersion },
    });
    expect(view.temporaryPassword()).toBe('Tmp-Pass#1');
    expect(view.action()).toBe('reset');
    view.open('unlock');
    expect(view.temporaryPassword()).toBeNull();
  });

  it('closes the dialog and reloads when the state already changed on the server', async () => {
    service.setStatus.mockRejectedValue(problem(409, 'User.StatusAlreadySet'));
    const view = await create();
    const reads = service.get.mock.calls.length;
    view.open('deactivate');
    view.reason.setValue('Reason');
    await view.confirm();
    expect(view.action()).toBeNull();
    expect(view.notice()).toBe('The account state has already changed. The latest data is shown.');
    expect(service.get).toHaveBeenCalledTimes(reads + 1);
  });

  it('keeps the dialog open with an error for other failures', async () => {
    service.unlock.mockRejectedValue(problem(400, 'User.Reason.TooLong'));
    service.get.mockResolvedValue({ ...owner, effectiveStatus: 'Locked' });
    const view = await create();
    view.open('unlock');
    view.reason.setValue('x');
    await view.confirm();
    expect(view.action()).toBe('unlock');
    expect(view.actionError()?.key).toBe('This value is too long.');
  });

  it('rejects an invalid route ID without calling the API', async () => {
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: {
        paramMap: of(convertToParamMap({ id: 'not-an-id' })),
        queryParamMap: of(convertToParamMap({})),
      },
    });
    const view = TestBed.runInInjectionContext(() => new DetailHarness()).testing;
    await view.load();
    expect(service.get).not.toHaveBeenCalled();
    expect(view.error()?.key).toBe('Enter a valid record ID.');
  });
});
