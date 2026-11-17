import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { VarietyDto } from '@api/models';
import { CatalogsService } from '../services/catalogs.service';
import { Varieties } from './varieties';
class PageHarness extends Varieties {
  readonly testing = {
    form: this.form,
    create: this.create.bind(this),
    save: this.save.bind(this),
    open: this.open.bind(this),
    canWrite: this.canWrite,
    selected: this.selected,
  };
}
const id = '11111111-1111-4111-8111-111111111111';
const row = {
  id,
  code: 'A',
  name: 'Name',
  description: null,
  status: 'Active',
  rowVersion: 'AAAAAAAAAAE=',
  fruitTypeId: id,
  fruitTypeName: 'Fruit',
} satisfies VarietyDto;
describe('Varieties page contract', () => {
  const role = signal<string | null>('CooperativeRepresentative');
  const service = {
    varietiesGetPaged: vi.fn(),
    varietiesGetById: vi.fn(),
    varietiesCreate: vi.fn(),
    varietiesUpdate: vi.fn(),
  };
  beforeEach(() => {
    vi.resetAllMocks();
    role.set('CooperativeRepresentative');
    service.varietiesGetPaged.mockResolvedValue({
      items: [],
      metadata: {
        pageNumber: 1,
        pageSize: 25,
        totalCount: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
    service.varietiesGetById.mockResolvedValue(row);
    service.varietiesCreate.mockResolvedValue({ id });
    service.varietiesUpdate.mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        { provide: CatalogsService, useValue: service },
        { provide: AuthService, useValue: { role, sessionState: signal('authenticated') } },
      ],
    });
  });
  it('creates normalized fields and reloads the returned ID', async () => {
    const page = TestBed.runInInjectionContext(() => new PageHarness()).testing;
    page.create();
    page.form.patchValue({ code: ' A ', name: ' Name ', description: ' ', fruitTypeId: id });
    await page.save();
    expect(service.varietiesCreate).toHaveBeenCalledWith({
      body: { code: 'A', name: 'Name', description: null, fruitTypeId: id },
    });
    expect(service.varietiesGetById).toHaveBeenCalledWith({ id });
  });
  it('keeps immutable fields out of updates', async () => {
    const page = TestBed.runInInjectionContext(() => new PageHarness()).testing;
    await page.open(id, true);
    expect(page.form.controls.code.disabled).toBe(true);
    expect(page.form.controls.fruitTypeId.disabled).toBe(true);
    page.form.controls.name.setValue('Updated');
    await page.save();
    expect(service.varietiesUpdate).toHaveBeenCalledWith({
      id,
      body: { name: 'Updated', description: null, rowVersion: row.rowVersion },
    });
  });
  it('prevents owners from creating through direct handler calls', async () => {
    role.set('OrchardOwner');
    const page = TestBed.runInInjectionContext(() => new PageHarness()).testing;
    expect(page.canWrite()).toBe(false);
    page.create();
    await page.save();
    expect(service.varietiesCreate).not.toHaveBeenCalled();
  });
});
