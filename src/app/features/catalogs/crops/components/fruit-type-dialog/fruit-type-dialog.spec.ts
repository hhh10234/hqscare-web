import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { FruitTypeResponse as FruitTypeDto } from '@api/models';
import { CatalogsService } from '@app/features/catalogs/components/catalog-dialog-support';
import { FruitTypeDialog } from './fruit-type-dialog';
class DialogHarness extends FruitTypeDialog {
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
const row = {
  id,
  name: 'Name',
  description: null,
  status: 'Active',
  rowVersion: 'AAAAAAAAAAE=',
} satisfies FruitTypeDto;
describe('FruitTypeDialog write contract', () => {
  const role = signal<string | null>('CooperativeRepresentative');
  const service = {
    fruitTypesGetById: vi.fn(),
    fruitTypesCreate: vi.fn(),
    fruitTypesUpdate: vi.fn(),
    fruitTypesUpdateStatus: vi.fn(),
  };
  beforeEach(() => {
    vi.resetAllMocks();
    role.set('CooperativeRepresentative');
    service.fruitTypesGetById.mockResolvedValue(row);
    service.fruitTypesCreate.mockResolvedValue({ id });
    service.fruitTypesUpdate.mockResolvedValue(undefined);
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
    dialog.create();
    dialog.form.patchValue({ name: ' Name ', description: ' ' });
    await dialog.save();
    expect(service.fruitTypesCreate).toHaveBeenCalledWith({
      body: { name: 'Name', description: null },
    });
    expect(service.fruitTypesGetById).toHaveBeenCalledWith({ id });
    expect(written).toHaveBeenCalledExactlyOnceWith(id);
  });
  it('keeps immutable fields out of updates', async () => {
    const dialog = TestBed.runInInjectionContext(() => new DialogHarness()).testing;
    await dialog.open(id, true);
    expect(dialog.form.contains('code')).toBe(false);
    dialog.form.controls.name.setValue('Updated');
    await dialog.save();
    expect(service.fruitTypesUpdate).toHaveBeenCalledWith({
      id,
      body: { name: 'Updated', description: null, rowVersion: row.rowVersion },
    });
  });
  it('prevents owners from creating through direct handler calls', async () => {
    role.set('OrchardOwner');
    const dialog = TestBed.runInInjectionContext(() => new DialogHarness()).testing;
    expect(dialog.canWrite()).toBe(false);
    dialog.create();
    await dialog.save();
    expect(service.fruitTypesCreate).not.toHaveBeenCalled();
  });
  it('requires a current version to update fields or confirm a transition', async () => {
    service.fruitTypesGetById.mockResolvedValue({ ...row, rowVersion: '' });
    const dialog = TestBed.runInInjectionContext(() => new DialogHarness()).testing;
    await dialog.open(id, true);
    dialog.form.controls.name.setValue('Local draft');
    await dialog.save();
    await dialog.statusDialog(id);
    await dialog.changeStatus();
    expect(service.fruitTypesUpdate).not.toHaveBeenCalled();
    expect(service.fruitTypesUpdateStatus).not.toHaveBeenCalled();
  });

  it('prevents an owner from changing records through direct edit or status calls', async () => {
    role.set('OrchardOwner');
    const dialog = TestBed.runInInjectionContext(() => new DialogHarness()).testing;
    await dialog.open(id, true);
    await dialog.save();
    await dialog.statusDialog(id);
    await dialog.changeStatus();
    expect(service.fruitTypesGetById).not.toHaveBeenCalled();
    expect(service.fruitTypesUpdate).not.toHaveBeenCalled();
    expect(service.fruitTypesUpdateStatus).not.toHaveBeenCalled();
  });

  it('blocks duplicate saves and emits only after the write has succeeded', async () => {
    const write = vi.fn();
    const pending = new Promise<void>((resolve) => write.mockImplementation(resolve));
    service.fruitTypesUpdate.mockReturnValue(pending);
    const dialog = TestBed.runInInjectionContext(() => new DialogHarness()).testing;
    const written = vi.fn();
    dialog.changed.subscribe(written);
    await dialog.open(id, true);
    dialog.form.controls.name.setValue('New name');
    const first = dialog.save();
    await dialog.save();
    expect(service.fruitTypesUpdate).toHaveBeenCalledOnce();
    expect(written).not.toHaveBeenCalled();
    write();
    await first;
    expect(written).toHaveBeenCalledExactlyOnceWith(id);
  });
});
