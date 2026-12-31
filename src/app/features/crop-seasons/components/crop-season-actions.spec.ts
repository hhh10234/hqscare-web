import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CropSeasonDetailResponse } from '@api/models';
import { AuthService } from '@core/auth/auth.service';
import { CropSeasonOrchardState } from '@core/crop-seasons/models/crop-season.model';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { provideTranslateService } from '@ngx-translate/core';
import { CropSeasonService } from '../services/crop-season.service';
import { CropSeasonActions } from './crop-season-actions';

const season: CropSeasonDetailResponse = {
  id: '11111111-1111-4111-8111-111111111111',
  memberOrchardId: 'orch-1',
  zoneName: 'Zone Alpha',
  varietyName: 'Ri6 Durian',
  baselineLifecycleId: '22222222-2222-4222-8222-222222222222',
  seasonName: 'Winter-Spring 2026',
  startDate: '2026-11-01',
  endDate: '2027-02-28',
  status: 'Active',
  hasCarePlan: true,
  canEditSetup: false,
  rowVersion: 'rv-initial',
  stages: [],
};

describe('CropSeasonActions rename', () => {
  const service = {
    orchardState: signal<CropSeasonOrchardState>('ready'),
    orchardId: signal('orch-1'),
    saving: signal(false),
    getById: vi.fn(),
    rename: vi.fn(),
  };
  const toast = { show: vi.fn() };

  beforeEach(() => {
    vi.resetAllMocks();
    service.getById.mockResolvedValue({ ok: true, value: season });
    service.rename.mockResolvedValue({ ok: true, value: undefined });
    TestBed.configureTestingModule({
      imports: [CropSeasonActions],
      providers: [
        provideTranslateService({ lang: 'en' }),
        { provide: CropSeasonService, useValue: service },
        { provide: ModalActionToastService, useValue: toast },
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: signal(1),
            sessionState: signal('authenticated'),
            currentRole: signal('CooperativeRepresentative'),
          },
        },
      ],
    });
  });

  it('blocks technical actions for orchard owners even with a valid active season', async () => {
    TestBed.overrideProvider(AuthService, {
      useValue: {
        sessionEpoch: signal(1),
        sessionState: signal('authenticated'),
        currentRole: signal('OrchardOwner'),
      },
    });
    const actions = TestBed.createComponent(CropSeasonActions).componentInstance;
    expect(actions.eligible(season)).toBe(false);
    await actions.open(season, 'edit', season, null, () => true);
    expect(actions['season']()).toBeNull();
  });

  it('renames an active season with a care plan using only the display name and original version', async () => {
    const fixture = TestBed.createComponent(CropSeasonActions);
    const actions = fixture.componentInstance;
    const changed = vi.fn();
    actions.changed.subscribe(changed);
    await actions.open(season, 'edit', season, null, () => true);
    await fixture.whenStable();
    expect(document.body.textContent).toContain('Only the name can be changed.');
    expect(actions['name'].value).toBe('Winter-Spring 2026');

    actions['name'].setValue('  Updated season  ');
    await actions['save']();
    await fixture.whenStable();
    expect(service.rename).toHaveBeenCalledExactlyOnceWith(
      season.id,
      { seasonName: 'Updated season', rowVersion: 'rv-initial' },
      expect.any(Function),
    );
    expect(changed).toHaveBeenCalledTimes(1);
    expect(actions['season']()).toBeNull();
  });

  it('keeps the rename action unavailable on a closed season', async () => {
    const closed: CropSeasonDetailResponse = { ...season, status: 'Closed' };
    const actions = TestBed.createComponent(CropSeasonActions).componentInstance;
    expect(actions.eligible(closed)).toBe(false);
    await actions.open(closed, 'edit', closed, null, () => true);
    expect(service.getById).not.toHaveBeenCalled();
    expect(actions['season']()).toBeNull();
    await actions['save']();
    expect(service.rename).not.toHaveBeenCalled();
  });
});
