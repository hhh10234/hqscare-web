import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { FruitTypeDto } from '@api/models';
import { CatalogsService } from '../services/catalogs.service';
import { FruitTypes } from './fruit-types';
class PageHarness extends FruitTypes {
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
} satisfies FruitTypeDto;
describe('FruitTypes page contract', () => {
  const role = signal<string | null>('CooperativeRepresentative');
  const service = {
    fruitTypesGetPaged: vi.fn(),
    fruitTypesGetById: vi.fn(),
    fruitTypesCreate: vi.fn(),
    fruitTypesUpdate: vi.fn(),
  };
  beforeEach(() => {
    vi.resetAllMocks();
    role.set('CooperativeRepresentative');
    service.fruitTypesGetPaged.mockResolvedValue({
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
    service.fruitTypesGetById.mockResolvedValue(row);
    service.fruitTypesCreate.mockResolvedValue({ id });
    service.fruitTypesUpdate.mockResolvedValue(undefined);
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
    page.form.patchValue({ code: ' A ', name: ' Name ', description: ' ' });
    await page.save();
    expect(service.fruitTypesCreate).toHaveBeenCalledWith({
      body: { code: 'A', name: 'Name', description: null },
    });
    expect(service.fruitTypesGetById).toHaveBeenCalledWith({ id });
  });
  it('keeps immutable fields out of updates', async () => {
    const page = TestBed.runInInjectionContext(() => new PageHarness()).testing;
    await page.open(id, true);
    expect(page.form.controls.code.disabled).toBe(true);
    page.form.controls.name.setValue('Updated');
    await page.save();
    expect(service.fruitTypesUpdate).toHaveBeenCalledWith({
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
    expect(service.fruitTypesCreate).not.toHaveBeenCalled();
  });
});
