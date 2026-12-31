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
  readonly prefillLifecycleId = input<string | null>(null);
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
  const extend = vi.fn();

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
            extend,
            getVersions: vi.fn().mockResolvedValue({ ok: true, value: [] }),
            acknowledgeAdoption,
          },
        },
        { provide: LOAD_CROP_SEASON_CREATE, useValue: async () => FixtureSeasonCreate },
        { provide: LOAD_PHI_EVIDENCE, useValue: async () => FixturePhiEvidence },
      ],
    });
  });

  it('keeps opening and supplemental assignment unavailable to an owner', async () => {
    const fixture = TestBed.createComponent(VarietyLifecycleDetail);
    fixture.componentRef.setInput('embeddedModal', true);
    fixture.componentRef.setInput('lifecycleIdInput', versionId);
    await fixture.whenStable();
    const host = fixture.componentInstance;
    host['openCreateSeasonModal'](varietyId);
    await host['extend']('list');
    expect(host['createSeasonModalOpen']()).toBe(false);
    expect(extend).not.toHaveBeenCalled();
  });

  it('shows per-orchard decisions under a single migration warning and prevents confirmation', async () => {
    getById.mockResolvedValueOnce({
      ok: true,
      value: {
        id: versionId,
        varietyId,
        status: 'Published',
        version: 2,
        adoptions: [
          {
            id: orchardId,
            memberOrchardId: orchardId,
            orchardName: 'Orchard A',
            assignedAt: '2026-12-28T00:00:00Z',
            adoptionStatus: 'PendingAcknowledgment',
            activeSeasons: [{ seasonId, seasonName: 'Winter 2027', version: 1 }],
          },
        ],
      },
    });
    TestBed.overrideProvider(AuthService, {
      useValue: {
        currentRole: signal('CooperativeRepresentative'),
        sessionEpoch: signal(1),
        sessionState: signal('authenticated'),
      },
    });
    const fixture = TestBed.createComponent(VarietyLifecycleDetail);
    fixture.componentRef.setInput('embeddedModal', true);
    fixture.componentRef.setInput('lifecycleIdInput', versionId);
    await fixture.whenStable();
    const host = fixture.componentInstance;
    const options = ['Existing', 'OtherVersion', 'Assign', 'Prepare'].map((decision, i) => ({
      orchard: { id: String(i), name: decision, ownerName: 'Grower' },
      decision,
      currentVersion: [2, 1, null, null][i],
      hasPlants: i !== 3,
    }));
    const data = { blockedReason: 'Migration', today: '2026-12-30', impactToken: 'token', options };
    extend.mockResolvedValueOnce(data).mockResolvedValueOnce({ ...data, options: [options[2]] });
    await host['extend']('list');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).toContain('Awaiting orchard owner');
    expect(element.textContent).toMatch(/Winter 2027\s*·\s*V1/);
    expect(element.textContent).toContain('Not used in a season');
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Grant Migration');
    const boxes = Array.from(
      element.querySelectorAll<HTMLInputElement>('fieldset label input[type=checkbox]'),
    );
    expect(boxes.slice(-4).map((box) => box.disabled)).toEqual([true, true, false, false]);
    expect(element.textContent).toMatch(/Grant Existing\s+V2/);
    host['toggleGrant']('2');
    await host['extend']('preview');
    await host['extend']('confirm');
    expect(extend).toHaveBeenCalledTimes(2);
  });

  it('invalidates the preview after a selection change and confirms the selected version only', async () => {
    TestBed.overrideProvider(AuthService, {
      useValue: {
        currentRole: signal('CooperativeRepresentative'),
        sessionEpoch: signal(1),
        sessionState: signal('authenticated'),
      },
    });
    const fixture = TestBed.createComponent(VarietyLifecycleDetail);
    fixture.componentRef.setInput('embeddedModal', true);
    fixture.componentRef.setInput('lifecycleIdInput', versionId);
    await fixture.whenStable();
    const host = fixture.componentInstance;
    const orchard = {
      id: orchardId,
      name: 'C',
      active: true,
      ownerId: seasonId,
      ownerName: 'Grower',
    };
    const candidate = {
      orchard,
      decision: 'Prepare',
      currentVersion: null,
      hasPlants: false,
      assignedAt: null,
      validTo: null,
    };
    extend.mockResolvedValue({ today: '2026-11-15', impactToken: 'preview', options: [candidate] });
    await host['extend']('list');
    expect(host['candidates']()).toEqual([candidate]);
    host['toggleGrant'](orchardId);
    await host['extend']('preview');
    host['toggleGrant'](orchardId);
    await host['extend']('confirm');
    expect(extend).toHaveBeenCalledTimes(2);
    host['toggleGrant'](orchardId);
    await host['extend']('preview');
    await host['extend']('confirm');
    expect(extend).toHaveBeenLastCalledWith({
      lifecycleId: versionId,
      orchardIds: [orchardId],
      reason: null,
      impactToken: 'preview',
    });
    expect(host['grants']()).toBeNull();
  });

  it('passes the season and PHI modal context to the lazy children and closes on completion', async () => {
    const role = signal('CooperativeRepresentative');
    TestBed.overrideProvider(AuthService, {
      useValue: {
        currentRole: role,
        sessionEpoch: signal(1),
        sessionState: signal('authenticated'),
      },
    });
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
    expect(season.prefillLifecycleId()).toBe(versionId);
    season.completed.emit({ id: seasonId });
    await fixture.whenStable();
    expect(host['createSeasonModalOpen']()).toBe(false);
    expect(getById).toHaveBeenCalledTimes(2);

    role.set('OrchardOwner');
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
