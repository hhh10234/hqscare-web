import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { VarietyResponse as VarietyDto } from '@api/models';
import { CatalogsService } from '@app/features/catalogs/components/catalog-dialog-support';
import { VarietyDialog } from './variety-dialog';
class DialogHarness extends VarietyDialog {
  readonly testing = {
    form: this.form,
    create: this.create.bind(this),
    save: this.save.bind(this),
    open: this.open.bind(this),
    canWrite: this.canWrite,
    changed: this.changed,
    changeStatus: this.changeStatus.bind(this),
    statusDialog: this.statusDialog.bind(this),
  };
}
const id = '11111111-1111-4111-8111-111111111111';
const parent = { id: '22222222-2222-4222-8222-222222222222', name: 'Fruit' };
const row = {
  id,
  name: 'Name',
  description: null,
  status: 'Active',
  rowVersion: 'AAAAAAAAAAE=',
  fruitTypeId: parent.id,
  fruitTypeName: parent.name,
} satisfies VarietyDto;
describe('VarietyDialog write contract', () => {
  const role = signal<string | null>('CooperativeRepresentative');
  const service = {
    varietiesGetById: vi.fn(),
    varietiesCreate: vi.fn(),
    varietiesUpdate: vi.fn(),
    varietiesUpdateStatus: vi.fn(),
  };
  beforeEach(() => {
    vi.resetAllMocks();
    role.set('CooperativeRepresentative');
    service.varietiesGetById.mockResolvedValue(row);
    service.varietiesCreate.mockResolvedValue({ id });
    service.varietiesUpdate.mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        { provide: CatalogsService, useValue: service },
        {
          provide: AuthService,
          useValue: { role, sessionState: signal('authenticated'), sessionEpoch: signal(1) },
        },
      ],
    });
  });
  it('creates normalized fields and reloads the returned ID', async () => {
    const dialog = TestBed.runInInjectionContext(() => new DialogHarness()).testing;
    const written = vi.fn();
    dialog.changed.subscribe(written);
    dialog.create(parent);
    expect(dialog.form.controls.fruitTypeId.disabled).toBe(true);
    dialog.form.patchValue({ name: ' Name ', description: ' ', fruitTypeId: id });
    await dialog.save();
    expect(service.varietiesCreate).toHaveBeenCalledWith({
      body: { name: 'Name', description: null, fruitTypeId: parent.id },
    });
    expect(service.varietiesGetById).toHaveBeenCalledWith({ id });
    expect(written).toHaveBeenCalledExactlyOnceWith(parent.id);
  });
  it('keeps immutable fields out of updates', async () => {
    const dialog = TestBed.runInInjectionContext(() => new DialogHarness()).testing;
    await dialog.open(id, true);
    expect(dialog.form.contains('code')).toBe(false);
    expect(dialog.form.controls.fruitTypeId.disabled).toBe(true);
    dialog.form.controls.name.setValue('Updated');
    await dialog.save();
    expect(service.varietiesUpdate).toHaveBeenCalledWith({
      id,
      body: { name: 'Updated', description: null, rowVersion: row.rowVersion },
    });
  });
  it('prevents owners from creating through direct handler calls', async () => {
    role.set('OrchardOwner');
    const dialog = TestBed.runInInjectionContext(() => new DialogHarness()).testing;
    expect(dialog.canWrite()).toBe(false);
    dialog.create(parent);
    await dialog.save();
    expect(service.varietiesCreate).not.toHaveBeenCalled();
  });
  it('requires a current version to update fields or confirm a transition', async () => {
    service.varietiesGetById.mockResolvedValue({ ...row, rowVersion: '' });
    const dialog = TestBed.runInInjectionContext(() => new DialogHarness()).testing;
    await dialog.open(id, true);
    dialog.form.controls.name.setValue('Local draft');
    await dialog.save();
    await dialog.statusDialog(id);
    await dialog.changeStatus();
    expect(service.varietiesUpdate).not.toHaveBeenCalled();
    expect(service.varietiesUpdateStatus).not.toHaveBeenCalled();
  });

  it('prevents an owner from changing records through direct edit or status calls', async () => {
    role.set('OrchardOwner');
    const dialog = TestBed.runInInjectionContext(() => new DialogHarness()).testing;
    await dialog.open(id, true);
    await dialog.save();
    await dialog.statusDialog(id);
    await dialog.changeStatus();
    expect(service.varietiesGetById).not.toHaveBeenCalled();
    expect(service.varietiesUpdate).not.toHaveBeenCalled();
    expect(service.varietiesUpdateStatus).not.toHaveBeenCalled();
  });

  it('blocks duplicate saves and emits only after the write has succeeded', async () => {
    const write = vi.fn();
    const pending = new Promise<void>((resolve) => write.mockImplementation(resolve));
    service.varietiesUpdate.mockReturnValue(pending);
    const dialog = TestBed.runInInjectionContext(() => new DialogHarness()).testing;
    const written = vi.fn();
    dialog.changed.subscribe(written);
    await dialog.open(id, true);
    dialog.form.controls.name.setValue('New name');
    const first = dialog.save();
    await dialog.save();
    expect(service.varietiesUpdate).toHaveBeenCalledOnce();
    expect(written).not.toHaveBeenCalled();
    write();
    await first;
    expect(written).toHaveBeenCalledExactlyOnceWith(parent.id);
  });
});
