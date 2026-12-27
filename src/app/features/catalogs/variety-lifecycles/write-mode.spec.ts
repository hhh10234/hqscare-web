import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { VarietyLifecycleService } from '@core/variety-lifecycles/services/variety-lifecycle.service';
import { provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { VarietyLifecycleCreate } from './components/variety-lifecycle-create';
import { VarietyLifecycleDetail } from './detail/variety-lifecycle-detail';

describe('Lifecycle write mode after a conflict', () => {
  const varietyId = '11111111-1111-4111-8111-111111111111';
  const id = '22222222-2222-4222-8222-222222222222';
  const getWriteMode = vi.fn();
  const write = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 23, 10));
    getWriteMode
      .mockReset()
      .mockResolvedValue({ orchardScopesEnabled: false, legacyPublicationLocked: false });
    write.mockReset().mockResolvedValue({
      ok: false,
      error: {
        kind: 'conflict',
        messageKey: 'Conflict',
        rootFieldErrors: {},
        nodeErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    TestBed.configureTestingModule({
      imports: [VarietyLifecycleCreate, VarietyLifecycleDetail],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        MessageService,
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
            currentRole: signal('CooperativeRepresentative'),
          },
        },
        {
          provide: VarietyLifecycleService,
          useValue: {
            orchardId: signal(id),
            orchardState: signal('ready'),
            saving: signal(false),
            varieties: signal({
              loaded: true,
              loading: false,
              failed: false,
              truncated: false,
              options: [{ id: varietyId, name: 'Fruit', label: 'Fruit' }],
            }),
            ensureVarieties: vi.fn(),
            ensureOrchardReady: vi.fn().mockResolvedValue(id),
            loadProtocolProducts: vi.fn().mockResolvedValue([]),
            loadProtocolOrchards: vi.fn().mockResolvedValue([]),
            getVersions: vi.fn().mockResolvedValue({ ok: true, value: [] }),
            getById: vi.fn().mockResolvedValue({
              ok: true,
              value: {
                id,
                varietyId,
                status: 'Draft',
                rowVersion: 'abc',
                orchardScopesEnabled: false,
                effectiveDate: '2026-12-23',
                stages: [],
              },
            }),
            getWriteMode,
            create: write,
            update: write,
          },
        },
      ],
    });
  });
  afterEach(() => vi.useRealTimers());
  it('ignores an out-of-order capability response and a result after leaving the editor', async () => {
    const fixture = TestBed.createComponent(VarietyLifecycleDetail);
    fixture.componentRef.setInput('embeddedModal', true);
    fixture.componentRef.setInput('lifecycleIdInput', id);
    await fixture.whenStable();
    const host = fixture.componentInstance;
    await host['refreshWriteMode']();
    expect(getWriteMode).not.toHaveBeenCalled();
    host['enterEdit']();
    await fixture.whenStable();
    let complete!: (result: unknown) => void;
    getWriteMode.mockReturnValueOnce(
      new Promise((resolve) => {
        complete = resolve;
      }),
    );
    const stale = host['refreshWriteMode']();
    getWriteMode.mockResolvedValueOnce({
      orchardScopesEnabled: false,
      legacyPublicationLocked: true,
    });
    await host['refreshWriteMode']();
    complete({ orchardScopesEnabled: false, legacyPublicationLocked: false });
    await stale;
    expect(host['writeBlocked']()).toBe(true);
    getWriteMode.mockReturnValueOnce(
      new Promise((resolve) => {
        complete = resolve;
      }),
    );
    const pending = host['refreshWriteMode']();
    host['cancelEdit']();
    complete({ orchardScopesEnabled: false, legacyPublicationLocked: false });
    await pending;
    expect(host['editMode']()).toBe(false);
    expect(write).not.toHaveBeenCalled();
  });
  for (const edit of [false, true]) {
    it(
      'refreshes capabilities without discarding ' + (edit ? 'an edited version' : 'a new draft'),
      async () => {
        const fixture = edit
          ? TestBed.createComponent(VarietyLifecycleDetail)
          : TestBed.createComponent(VarietyLifecycleCreate);
        if (edit) {
          fixture.componentRef.setInput('embeddedModal', true);
          fixture.componentRef.setInput('lifecycleIdInput', id);
        } else fixture.componentRef.setInput('prefillVarietyId', varietyId);
        await fixture.whenStable();
        const host = fixture.componentInstance;
        if (host instanceof VarietyLifecycleDetail) host['enterEdit']();
        await fixture.whenStable();
        const form = host instanceof VarietyLifecycleDetail ? host['editForm'] : host['form'];
        form.controls.metadata.patchValue({
          protocolCode: 'VG-001',
          protocolName: 'Retain',
          publishImmediately: false,
        });
        form.controls.effectiveDate.setValue(new Date(2026, 11, 23));
        const root: HTMLElement = fixture.nativeElement;
        Array.from(
          root.querySelectorAll<HTMLButtonElement>('app-variety-lifecycle-tree-editor button'),
        )
          .find((b) => b.textContent?.trim() === 'Add growth stage')
          ?.click();
        const stage = form.controls.stages.at(0);
        stage.controls.stageName.setValue('Early');
        stage.controls.seasonalStages.at(0).controls.stageName.setValue('Flower');
        getWriteMode
          .mockClear()
          .mockResolvedValue({ orchardScopesEnabled: true, legacyPublicationLocked: false });
        if (host instanceof VarietyLifecycleDetail) await host['submitUpdate']();
        else await host['submit']();
        expect(write).toHaveBeenCalledTimes(1);
        expect(getWriteMode).toHaveBeenCalledWith(varietyId, expect.any(Function));
        expect(form.controls.metadata.controls.protocolName.value).toBe('Retain');
        expect(stage.controls.stageName.value).toBe('Early');
        if (host instanceof VarietyLifecycleDetail) {
          await host['submitUpdate']();
          expect(write).toHaveBeenCalledTimes(1);
          getWriteMode.mockRejectedValueOnce(new Error('offline'));
          await host['refreshWriteMode']();
          expect(host['writeBlocked']()).toBe(true);
          getWriteMode.mockResolvedValueOnce({
            orchardScopesEnabled: false,
            legacyPublicationLocked: true,
          });
          await host['refreshWriteMode']();
          expect(host['writeBlocked']()).toBe(true);
          getWriteMode.mockResolvedValueOnce({
            orchardScopesEnabled: false,
            legacyPublicationLocked: false,
          });
          await host['refreshWriteMode']();
          expect(host['writeBlocked']()).toBe(false);
          expect(write).toHaveBeenCalledTimes(1);
        } else expect(host['scopedMode']()).toBe(true);
      },
    );
  }
});
