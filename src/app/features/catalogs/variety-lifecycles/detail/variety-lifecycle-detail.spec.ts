import { Component, input, output, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { CreateCropSeasonResponse } from '@api/models/create-crop-season-response';
import { AuthService } from '@core/auth/auth.service';
import {
  LOAD_CROP_SEASON_CREATE,
  LOAD_PHI_EVIDENCE,
} from '@core/crop-seasons/embedded/season-feature-loaders';
import { LanguageService } from '@core/i18n/language.service';
import { VarietyLifecycleService } from '@core/variety-lifecycles/services/variety-lifecycle.service';
import { provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { VarietyLifecycleDetail } from './variety-lifecycle-detail';

const versionId = '11111111-1111-4111-8111-111111111111';
const varietyId = '22222222-2222-4222-8222-222222222222';
const orchardId = '33333333-3333-4333-8333-333333333333';
const seasonId = '44444444-4444-4444-8444-444444444444';

@Component({ selector: 'app-fixture-season-create', template: '' })
class FixtureSeasonCreate {
  readonly embeddedModal = input(false);
  readonly prefillVarietyId = input<string | null>(null);
  readonly completed = output<CreateCropSeasonResponse>();
  readonly cancelled = output<void>();

  /** @returns {boolean} Whether the fixture has draft edits. */
  hasUnsavedChanges(): boolean {
    return false;
  }

  /** @returns {boolean} Whether the fixture accepts discarding the draft. */
  confirmDiscardChanges(): boolean {
    return true;
  }
}

@Component({ selector: 'app-fixture-phi-evidence', template: '' })
class FixturePhiEvidence {
  readonly embeddedModal = input(false);
  readonly seasonIdInput = input<string | null>(null);
  readonly closed = output<void>();
}

describe('VarietyLifecycleDetail modal results', () => {
  const toast = vi.fn();
  const acknowledgeAdoption = vi.fn();
  const getById = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    getById.mockResolvedValue({
      ok: true,
      value: {
        id: versionId,
        varietyId,
        status: 'Published',
        isCurrent: true,
        canSelectForNewSeason: true,
        currentOrchardAdoptionStatus: 'PendingAcknowledgment',
      },
    });
    TestBed.configureTestingModule({
      imports: [VarietyLifecycleDetail],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: MessageService, useValue: { add: toast } },
        {
          provide: LanguageService,
          useValue: {
            waitForSettlement: () => of({ status: 'target-success', lang: 'en', requestId: 1 }),
          },
        },
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: signal(1),
            sessionState: signal('authenticated'),
            currentRole: signal('OrchardOwner'),
          },
        },
        {
          provide: VarietyLifecycleService,
          useValue: {
            orchardId: signal(orchardId),
            ensureOrchardReady: vi.fn().mockResolvedValue(orchardId),
            getById,
            getVersions: vi.fn().mockResolvedValue({ ok: true, value: [] }),
            acknowledgeAdoption,
          },
        },
        { provide: LOAD_CROP_SEASON_CREATE, useValue: async () => FixtureSeasonCreate },
        { provide: LOAD_PHI_EVIDENCE, useValue: async () => FixturePhiEvidence },
      ],
    });
  });

  it('passes the season and PHI modal context to the lazy children and closes on completion', async () => {
    const fixture = TestBed.createComponent(VarietyLifecycleDetail);
    fixture.componentRef.setInput('embeddedModal', true);
    fixture.componentRef.setInput('lifecycleIdInput', versionId);
    await fixture.whenStable();
    const host = fixture.componentInstance;

    host['openCreateSeasonModal'](varietyId);
    await fixture.whenStable();
    const season = fixture.debugElement
      .query(By.directive(FixtureSeasonCreate))
      .injector.get(FixtureSeasonCreate);
    expect(season.embeddedModal()).toBe(true);
    expect(season.prefillVarietyId()).toBe(varietyId);
    season.completed.emit({ id: seasonId });
    await fixture.whenStable();
    expect(host['createSeasonModalOpen']()).toBe(false);
    expect(getById).toHaveBeenCalledTimes(2);

    host['phiModalSeasonId'].set(seasonId);
    await fixture.whenStable();
    const evidence = fixture.debugElement
      .query(By.directive(FixturePhiEvidence))
      .injector.get(FixturePhiEvidence);
    expect(evidence.embeddedModal()).toBe(true);
    expect(evidence.seasonIdInput()).toBe(seasonId);
    evidence.closed.emit();
    await fixture.whenStable();
    expect(host['phiModalSeasonId']()).toBeNull();
    expect(toast).not.toHaveBeenCalled();
  });

  it('publishes one embedded acknowledgment failure with its trace in the root service', async () => {
    const summary = 'The request could not be completed. Please try again.';
    acknowledgeAdoption.mockResolvedValue({
      ok: false,
      error: {
        kind: 'error',
        messageKey: summary,
        traceId: 'fixture-adoption',
        rootFieldErrors: {},
        nodeErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    const fixture = TestBed.createComponent(VarietyLifecycleDetail);
    fixture.componentRef.setInput('embeddedModal', true);
    fixture.componentRef.setInput('lifecycleIdInput', versionId);
    await fixture.whenStable();

    await fixture.componentInstance['acknowledgeAdoption']();
    expect(acknowledgeAdoption).toHaveBeenCalledExactlyOnceWith(versionId, expect.any(Function));
    expect(fixture.componentInstance['adoptionError']()).toBeNull();
    expect(toast).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary,
    });
  });
});
