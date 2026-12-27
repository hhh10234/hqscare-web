import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CropSeasonDetailResponse } from '@api/models/crop-season-detail-response';
import { AuthService } from '@core/auth/auth.service';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { provideTranslateService } from '@ngx-translate/core';
import { CropSeasonService } from '../services/crop-season.service';
import { CropSeasonActions } from './crop-season-actions';

const season: CropSeasonDetailResponse = {
  id: '11111111-1111-4111-8111-111111111111',
  memberOrchardId: '22222222-2222-4222-8222-222222222222',
  status: 'Active',
  seasonName: 'Winter-Spring 2026',
  startDate: '2026-11-01',
  rowVersion: 'AQIDBAUGBwg=',
  canEditSetup: false,
  hasCarePlan: true,
};

describe('CropSeasonActions', () => {
  let fixture: ComponentFixture<CropSeasonActions>;
  let getById: ReturnType<typeof vi.fn>;
  let rename: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    getById = vi.fn().mockResolvedValue({ ok: true, value: season });
    rename = vi.fn().mockResolvedValue({ ok: true });
    await TestBed.configureTestingModule({
      imports: [CropSeasonActions],
      providers: [
        provideTranslateService(),
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: signal(1),
            sessionState: signal('authenticated'),
            currentRole: signal('OrchardOwner'),
          },
        },
        { provide: ModalActionToastService, useValue: { show: vi.fn() } },
        {
          provide: CropSeasonService,
          useValue: {
            getById,
            rename,
            orchardId: signal(season.memberOrchardId),
            orchardState: signal('ready'),
            saving: signal(false),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(CropSeasonActions);
  });

  it('renames a locked active season using its original row version and refreshes the list', async () => {
    const actions = fixture.componentInstance;
    const changed = vi.fn();
    actions.changed.subscribe(changed);

    await actions.open(season, 'edit', season, null, () => true);
    expect(actions['mode']()).toBe('rename');
    expect(actions['name'].value).toBe(season.seasonName);
    actions['name'].setValue('  Updated season  ');
    await actions['save']();

    expect(rename).toHaveBeenCalledExactlyOnceWith(
      season.id,
      { seasonName: 'Updated season', rowVersion: season.rowVersion },
      expect.any(Function),
    );
    expect(changed).toHaveBeenCalledTimes(1);
    expect(actions['visible']()).toBe(false);
  });

  it('does not open a rename action for a closed season', async () => {
    const actions = fixture.componentInstance;
    const closed = { ...season, status: 'Closed' } satisfies CropSeasonDetailResponse;
    await actions.open(closed, 'edit', closed, null, () => true);

    expect(actions['visible']()).toBe(false);
    expect(getById).not.toHaveBeenCalled();
    expect(rename).not.toHaveBeenCalled();
  });
});
