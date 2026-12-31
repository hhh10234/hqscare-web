import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SeasonWorkspace } from '@api/models/season-workspace';
import { AuthService } from '@core/auth/auth.service';
import { provideTranslateService } from '@ngx-translate/core';
import { SeasonOperations } from './season-operations';
import { SeasonOperationsService } from './season-operations.service';

describe('SeasonOperations', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const epoch = signal(2);
  const data: SeasonWorkspace = {
    season: 'A',
    revision: 'v1',
    isCooperative: false,
    history: [],
    trace: [],
    investigations: [],
    dueActions: [],
    otherSources: [],
    verifiedCount: 0,
    mandatoryCount: 0,
    actions: [],
    grades: [],
    reviewers: [],
    harvests: [],
    tasks: [],
    products: [],
    deliveries: [],
    protocols: [],
    onHold: false,
    currentProtocol: 'v1',
    revenue: 0,
  };
  const operations = vi.fn();
  const recordOperation = vi.fn();
  beforeEach(() => {
    epoch.set(2);
    operations.mockReset().mockResolvedValue(data);
    recordOperation.mockReset();
    TestBed.configureTestingModule({
      imports: [SeasonOperations],
      providers: [
        provideTranslateService(),
        { provide: AuthService, useValue: { sessionEpoch: epoch } },
        { provide: SeasonOperationsService, useValue: { operations, recordOperation } },
      ],
    });
  });

  it('keeps sales private and ignores stale session responses', async () => {
    const fixture = TestBed.createComponent(SeasonOperations);
    fixture.componentRef.setInput('seasonId', id);
    const panel = fixture.componentInstance;
    await panel.refresh();
    expect(panel.actions().map((a) => a.id)).toEqual([
      'receipt',
      'feedback',
      'reschedule',
      'sale',
      'propose',
      'execute',
    ]);
    operations.mockResolvedValue({ ...data, isCooperative: true, revenue: null });
    await panel.refresh();
    expect(panel.actions().map((a) => a.id)).not.toContain('sale');
    expect(panel.actions().map((a) => a.id)).toContain('recall');
    const loading = panel.refresh();
    epoch.set(3);
    await loading;
    expect(panel.workspace()).toBeNull();
  });

  it('keeps history visible after closure and prevents replacing unsaved plans', async () => {
    const fixture = TestBed.createComponent(SeasonOperations);
    fixture.componentRef.setInput('seasonId', id);
    const panel = fixture.componentInstance;
    await panel.refresh();
    fixture.componentRef.setInput('planBusy', true);
    expect(panel.actions().map((a) => a.id)).toEqual([
      'receipt',
      'feedback',
      'reschedule',
      'sale',
      'propose',
    ]);
    panel.choose('sale');
    fixture.componentRef.setInput('readOnly', true);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('form')).toBeNull();
    expect(element.querySelector('select')).toBeNull();
    expect(element.textContent).toContain('Decision history');
    expect(panel.workspace()).toBe(data);
  });

  it('retries a sale with the same request id and clears the form on success', async () => {
    const fixture = TestBed.createComponent(SeasonOperations);
    fixture.componentRef.setInput('seasonId', id);
    const panel = fixture.componentInstance;
    await panel.refresh();
    panel.choose('sale');
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const form = element.querySelector('form');
    if (!form) throw new Error('Missing sale form');
    for (const [name, value] of Object.entries({
      source: 'Retail',
      date: '2026-12-20',
      amount: '30000',
      reference: 'receipt',
    })) {
      const control = form.elements.namedItem(name);
      if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement)
        control.value = value;
    }
    recordOperation.mockRejectedValueOnce(new Error('Transport')).mockResolvedValueOnce({});
    await panel.save(form, data);
    expect(panel.message()).toBe('fail');
    await panel.save(form, data);
    expect(recordOperation.mock.calls[0]?.[1]).toEqual(recordOperation.mock.calls[1]?.[1]);
    expect(recordOperation.mock.calls[1]?.[1]).toMatchObject({
      amount: 30000,
      code: 'Retail',
      reference: 'receipt',
    });
    expect(panel.kind()).toBe('');
  });

  it('reconciles partial returns against the affected branch and filters investigation choices', async () => {
    const fixture = TestBed.createComponent(SeasonOperations);
    fixture.componentRef.setInput('seasonId', id);
    const panel = fixture.componentInstance;
    const row = {
      canHandle: true,
      canVerify: true,
      groupCode: null,
      destinationId: null,
      detail: null,
      from: null,
      through: null,
      kilograms: null,
      recordedAt: '2026-12-23',
      reference: 'Case 1',
      scope: null,
      code: null,
      version: null,
      severity: null,
      required: false,
      parentId: null,
      subjectId: null,
    };
    const w: SeasonWorkspace = {
      ...data,
      isCooperative: true,
      revenue: null,
      trace: [
        { id, caption: 'Lot A', availableKg: 3, held: true, phiStatus: 'Compliant', sources: [id] },
      ],
      investigations: [{ alertId: 'alert', lotId: id, lotCode: 'Lot A', completed: false }],
      history: [
        {
          ...row,
          kind: 'receive',
          id: 'r',
          parentId: 'case',
          subjectId: id,
          kilograms: 6,
          outcome: '1 kg',
        },
        { ...row, kind: 'recall', id: 'case', outcome: JSON.stringify({ [id]: 7 }) },
        { ...row, kind: 'alert', id: 'alert', outcome: '{"Delivered":{}}' },
      ],
    };
    operations.mockResolvedValue(w);
    await panel.refresh();
    expect(panel.balances()[0]).toMatchObject({ kg: 7, returned: 6, remaining: 1 });
    panel.choose('close');
    expect(panel.options('@recall', w)).toEqual([]);
    panel.choose('release');
    expect(panel.options('@alert', w)).toEqual([]);
    panel.choose('move');
    expect(panel.options('origin', w)).toEqual([]);
    panel.choose('investigate');
    panel.select('@alert', 'alert');
    expect(panel.options('lot', w)).toEqual([{ id, caption: 'Lot A' }]);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Lot A');
  });

  it('can record missing contact after the last receipt and reconciles old alerts before release', async () => {
    const fixture = TestBed.createComponent(SeasonOperations);
    fixture.componentRef.setInput('seasonId', id);
    const panel = fixture.componentInstance;
    const base = {
      canHandle: true,
      canVerify: true,
      groupCode: null,
      destinationId: null,
      detail: null,
      from: null,
      through: null,
      kilograms: null,
      recordedAt: '2026-12-23',
      reference: 'Fixture',
      scope: null,
      code: null,
      version: null,
      severity: null,
      required: false,
      parentId: null,
      subjectId: null,
      outcome: '{}',
    };
    const w: SeasonWorkspace = {
      ...data,
      isCooperative: true,
      revenue: null,
      history: [
        { ...base, kind: 'alert', id: 'legacy', canVerify: false },
        { ...base, kind: 'receive', id: 'r', parentId: 'case', subjectId: id, kilograms: 7 },
        { ...base, kind: 'recall', id: 'case', outcome: JSON.stringify({ [id]: 7 }) },
      ],
    };
    operations.mockResolvedValue(w);
    await panel.refresh();
    panel.choose('close');
    expect(panel.options('@recall', w)).toEqual([]);
    panel.choose('contact');
    panel.select('@recall', 'case');
    expect(panel.options('lot', w)?.[0]?.id).toBe(id);
    panel.choose('reconcile');
    expect(panel.options('@alert', w)?.[0]?.id).toBe('legacy');
    panel.choose('investigate');
    expect(panel.options('@alert', w)).toEqual([]);
    w.history = [
      { ...base, kind: 'contact', id: 'c', parentId: 'case', subjectId: id },
      ...w.history,
    ];
    operations.mockResolvedValue({ ...w });
    await panel.refresh();
    panel.choose('close');
    expect(panel.options('@recall', w)?.[0]?.id).toBe('case');
  });

  it('requires a source decision for a partial transfer from a mixture', async () => {
    const fixture = TestBed.createComponent(SeasonOperations);
    fixture.componentRef.setInput('seasonId', id);
    const panel = fixture.componentInstance;
    const w: SeasonWorkspace = {
      ...data,
      isCooperative: true,
      revenue: null,
      otherSources: [{ id: 'B', caption: 'Orchard B' }],
      trace: [
        {
          id,
          caption: 'Lot A',
          availableKg: 3,
          held: false,
          phiStatus: 'Compliant',
          sources: [id],
        },
        {
          id: 'M',
          caption: 'Blend',
          availableKg: 10,
          held: false,
          phiStatus: 'Compliant',
          sources: [id, 'B'],
        },
      ],
    };
    operations.mockResolvedValue(w);
    await panel.refresh();
    panel.choose('move');
    panel.select('origin', 'M');
    expect(panel.fields()).toContain('portion');
    expect(panel.options('portion', w)?.map((o) => o.caption)).toEqual(['Lot A', 'Orchard B']);
    panel.select('origin', id);
    expect(panel.fields()).not.toContain('portion');
  });

  it('sends an auditable clause manifest and refuses invalid requirement flags', async () => {
    const fixture = TestBed.createComponent(SeasonOperations);
    fixture.componentRef.setInput('seasonId', id);
    const panel = fixture.componentInstance;
    const workspace: SeasonWorkspace = {
      ...data,
      isCooperative: true,
      revenue: null,
      reviewers: [{ id: 'reviewer-id', caption: 'Independent reviewer' }],
    };
    operations.mockResolvedValue(workspace);
    recordOperation.mockResolvedValue({});
    await panel.refresh();
    panel.choose('register');
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const form = element.querySelector('form');
    if (!form) throw new Error('Catalog form missing');
    for (const [name, value] of Object.entries({
      version: 'fixture',
      reviewer: 'reviewer-id',
      applicability: 'variety',
      date: '2026-12-23',
      reference: 'Fixture document',
    })) {
      const control = form.elements.namedItem(name);
      if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement)
        control.value = value;
    }
    const clauses = form.querySelector('textarea');
    if (!clauses) throw new Error('Clause editor missing');
    clauses.value = 'A | 2 | One';
    await panel.save(form, workspace);
    expect(recordOperation).not.toHaveBeenCalled();
    clauses.value = 'A | 1 | One\nB | 0 | Two';
    await panel.save(form, workspace);
    expect(recordOperation.mock.calls[0]?.[1]).toMatchObject({
      kind: 'register',
      version: 'fixture',
      scope: 'variety',
      assignedVerifierId: 'reviewer-id',
      clauses: [
        { code: 'A', mandatory: true, clause: 'One' },
        { code: 'B', mandatory: false, clause: 'Two' },
      ],
    });
  });

  it('discards the previous orchard when the route changes', async () => {
    const fixture = TestBed.createComponent(SeasonOperations);
    fixture.componentRef.setInput('seasonId', id);
    await fixture.componentInstance.refresh();
    fixture.componentRef.setInput('seasonId', '22222222-2222-4222-8222-222222222222');
    expect(fixture.componentInstance.workspace()).toBeNull();
  });

  it.each([
    ['Compliant', false, true],
    ['Violation', false, false],
    ['InsufficientEvidence', false, false],
    ['Compliant', true, false],
    ['Violation', true, false],
  ] as const)(
    'FE-01/02/03/06 filters source and target with %s, hold %s',
    async (phiStatus, held, permitted) => {
      const fixture = TestBed.createComponent(SeasonOperations);
      fixture.componentRef.setInput('seasonId', id);
      const panel = fixture.componentInstance;
      const w: SeasonWorkspace = {
        ...data,
        isCooperative: true,
        trace: [{ id, caption: 'Blend', availableKg: 7, sources: ['A', 'B'], held, phiStatus }],
      };
      operations.mockResolvedValue(w);
      await panel.refresh();
      panel.choose('move');
      await fixture.whenStable();
      const element: HTMLElement = fixture.nativeElement;
      expect(element.textContent).toContain(panel.copy[phiStatus]);
      expect(element.textContent?.includes('Delivery blocked')).toBe(held);
      for (const field of ['origin', 'destination'])
        expect(panel.options(field, w)?.some((o) => o.id === id)).toBe(permitted);
      expect(element.querySelector<HTMLButtonElement>('button[type=submit]')?.disabled).toBe(true);
      panel.choose('recall');
      expect(panel.options('origin', w)?.[0]?.id).toBe(id);
    },
  );

  it.each([0, 400, 401, 403, 404, 409])(
    'FE-04/05/12/13/14 handles HTTP %s without automatic resubmission',
    async (status) => {
      const fixture = TestBed.createComponent(SeasonOperations);
      fixture.componentRef.setInput('seasonId', id);
      const panel = fixture.componentInstance;
      const node = {
        id,
        caption: 'Source',
        held: false,
        availableKg: 7,
        phiStatus: 'Compliant' as const,
        sources: [id],
      };
      const w = { ...data, isCooperative: true, trace: [node] };
      operations
        .mockResolvedValueOnce(w)
        .mockResolvedValue({ ...w, trace: [{ ...node, phiStatus: 'Violation' }] });
      recordOperation.mockRejectedValueOnce(new HttpErrorResponse({ status }));
      await panel.refresh();
      panel.choose('move');
      await fixture.whenStable();
      const element: HTMLElement = fixture.nativeElement;
      const form = element.querySelector('form');
      if (!form) throw new Error('Missing transfer form');
      for (const [key, value] of Object.entries({ reference: 'Source', origin: id, weight: '7' })) {
        const field = form.elements.namedItem(key);
        if (field instanceof HTMLSelectElement || field instanceof HTMLInputElement)
          field.value = value;
      }
      panel.select('origin', id);
      await Promise.all([panel.save(form, w), panel.save(form, w)]);
      expect(recordOperation).toHaveBeenCalledTimes(1);
      expect(panel.message()).not.toBe('done');
      expect(panel.busy()).toBe(false);
      if (status === 409) {
        expect(operations).toHaveBeenCalledTimes(2);
        expect(panel.workspace()?.trace[0]?.phiStatus).toBe('Violation');
        expect(panel.message()).toBe('traceConflict');
        await fixture.whenStable();
        expect(element.querySelector('[role=alert]')).toBe(document.activeElement);
      }
      if ([401, 403, 404].includes(status)) expect(panel.workspace()).toBeNull();
    },
  );

  it('FE-07/08/09/10/15/16/18 renders server eligibility on reload and clears cross-season records', async () => {
    const fixture = TestBed.createComponent(SeasonOperations);
    fixture.componentRef.setInput('seasonId', id);
    const panel = fixture.componentInstance;
    const row = {
      id,
      kind: 'assess',
      reference: 'Test',
      recordedAt: '2026-12-23',
      outcome: '{"MayClaim":true}',
      currentMayClaim: true,
    };
    const grant = {
      ...row,
      id: 'grant',
      kind: 'certificate',
      outcome: '{}',
      certificateStatus: 'Active',
    };
    operations.mockResolvedValue({ ...data, isCooperative: true, history: [row, grant] });
    await panel.refresh();
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Claim permitted · Yes');
    for (const certificateStatus of ['Restricted', 'Expired', 'Pending']) {
      operations.mockResolvedValue({
        ...data,
        isCooperative: true,
        history: [
          { ...row, currentMayClaim: false },
          { ...grant, certificateStatus },
        ],
      });
      await panel.refresh();
      await fixture.whenStable();
      expect(el.textContent).toContain(panel.copy[certificateStatus]);
      expect(el.textContent).toContain('Claim permitted · No');
      expect(el.textContent).not.toContain('Claim permitted · Yes');
    }
    fixture.componentRef.setInput('seasonId', 'another');
    await fixture.whenStable();
    expect(panel.workspace()).toBeNull();
    expect(el.textContent).not.toContain('Claim permitted');
  });
  it('rejects a stale destination, then clears evidence when conflict recovery fails', async () => {
    const fixture = TestBed.createComponent(SeasonOperations);
    fixture.componentRef.setInput('seasonId', id);
    const panel = fixture.componentInstance;
    const source = {
      id,
      caption: 'Source',
      held: false,
      availableKg: 7,
      phiStatus: 'Compliant' as const,
      sources: [id],
    };
    const w = {
      ...data,
      isCooperative: true,
      deliveries: [{ id, caption: 'Source' }],
      trace: [source, { ...source, id: 'unsafe', phiStatus: 'Violation' as const }],
    };
    operations.mockResolvedValueOnce(w).mockRejectedValueOnce(new Error('offline'));
    await Promise.all([panel.refresh(), panel.refresh()]);
    expect(operations).toHaveBeenCalledTimes(1);
    expect(operations.mock.calls[0]?.[1]()).toBe(true);
    panel.choose('move');
    const form = document.createElement('form');
    form.innerHTML =
      '<input name="origin"><input name="destination" value="unsafe"><input name="reference" value="Transfer"><input name="weight" value="1">';
    const origin = form.querySelector('input');
    if (!origin) throw new Error('Missing source input');
    origin.value = id;
    await panel.save(form, w);
    expect(panel.message()).toBe('traceConflict');
    expect(recordOperation).not.toHaveBeenCalled();
    form.querySelector('[name=destination]')?.remove();
    recordOperation.mockRejectedValueOnce(new HttpErrorResponse({ status: 409 }));
    await panel.save(form, w);
    expect(recordOperation.mock.calls[0]?.[2]()).toBe(true);
    expect(panel.message()).toBe('refreshFailed');
    expect(panel.workspace()).toBeNull();
    expect(panel.reports()).toEqual([]);
    expect(panel.balances()).toEqual([]);
    expect(panel.portions()).toEqual([]);
    fixture.componentRef.setInput('seasonId', 'other');
    expect(recordOperation.mock.calls[0]?.[2]()).toBe(false);
  });

  it('keeps group evidence, review permissions and safety investigation options separate', async () => {
    const fixture = TestBed.createComponent(SeasonOperations);
    fixture.componentRef.setInput('seasonId', id);
    const panel = fixture.componentInstance;
    const base = {
      canHandle: true,
      canVerify: true,
      groupCode: null,
      destinationId: null,
      detail: null,
      from: null,
      through: null,
      kilograms: null,
      recordedAt: '2026-12-23',
      reference: 'Basis',
      scope: null,
      code: null,
      version: null,
      severity: null,
      required: false,
      parentId: null,
      subjectId: null,
      outcome: '{}',
      id,
      kind: 'certificate',
    };
    const catalog = {
      ...base,
      kind: 'register',
      id: 'catalog',
      outcome: JSON.stringify({ Clauses: [null, { Code: 'A', Clause: 'Trace', Mandatory: true }] }),
    };
    const finding = { ...base, kind: 'finding', id: 'finding' };
    const w: SeasonWorkspace = {
      ...data,
      isCooperative: true,
      history: [
        base,
        catalog,
        finding,
        {
          ...base,
          kind: 'audit',
          id: 'audit',
          outcome: JSON.stringify([{}, { Site: 'a', Name: 'A' }]),
        },
        { ...base, kind: 'enroll', id: 'member', canHandle: false },
        { ...finding, id: 'hidden', canVerify: false, canHandle: false },
        { ...base, kind: 'authorize', id: 'signature', parentId: 'catalog' },
        { ...base, kind: 'verify', id: 'verified', parentId: 'finding' },
      ],
    };
    operations.mockResolvedValue(w);
    await panel.refresh();
    panel.choose('alert');
    panel.select('scope', 'product');
    expect(panel.fields()).toContain('product');
    expect(panel.options('product', w)).toEqual(w.products);
    panel.select('scope', 'lot');
    expect(panel.fields()).toContain('lot');
    expect(panel.options('lot', w)).toEqual(w.deliveries);
    panel.choose('register');
    panel.select('applicability', 'group');
    expect(panel.fields()).toContain('groupCode');
    expect(panel.clausesOf(catalog)).toEqual([{ code: 'A', clause: 'Trace', mandatory: true }]);
    expect(panel.clausesOf({ ...catalog, outcome: '{}' })).toEqual([]);
    panel.choose('authorize');
    expect(panel.options('@register', w)).toEqual([]);
    panel.choose('confirm');
    expect(panel.options('@certificate', w)?.map((x) => x.id)).toEqual(['member']);
    panel.choose('inspect');
    expect(panel.options('site', w)).toEqual([]);
    panel.select('@audit', id);
    expect(panel.options('site', w)).toEqual([]);
    panel.select('@audit', 'audit');
    expect(panel.options('site', w)).toEqual([{ id: 'a', caption: 'A' }]);
    for (const action of ['verify', 'correct']) {
      panel.choose(action);
      expect(panel.options('@finding', w)).toEqual([]);
    }
    panel.choose('reopen');
    expect(panel.options('@finding', w)?.map((x) => x.id)).toEqual(['finding']);
    expect(panel.metrics(base)).toEqual([]);
    expect(panel.metrics({ ...base, kind: 'assess', outcome: 'null' })).toEqual([]);
    expect(
      panel
        .metrics({
          ...base,
          kind: 'coverage',
          outcome: '{"RequiredSites":2,"Flag":true,"Other":false}',
        })
        .map((x) => x.value),
    ).toEqual(['2', 'Yes', 'No']);
  });

  it('scopes due dates and mappings to the active protocol and clears them on a new selection', async () => {
    const fixture = TestBed.createComponent(SeasonOperations);
    fixture.componentRef.setInput('seasonId', id);
    const panel = fixture.componentInstance;
    expect(panel.maps()).toEqual([]);
    expect(panel.due()).toEqual([]);
    expect(panel.currentActions()).toEqual([]);
    const action = { id: 'apply', caption: 'Treatment', protocolId: 'new' };
    const w = {
      ...data,
      protocols: [{ id: 'new', caption: 'Replacement' }],
      actions: [action, { ...action, id: 'existing', protocolId: 'old' }],
      dueActions: [action],
      tasks: [
        { id: 'check', caption: 'Check', status: 'Scheduled', canCancel: true, needsMapping: true },
      ],
    };
    operations.mockResolvedValue(w);
    await panel.refresh();
    panel.choose('propose');
    panel.select('protocol', 'new');
    expect(panel.options('protocol', w)).toEqual(w.protocols);
    expect(panel.currentActions().map((x) => x.id)).toEqual(['existing']);
    expect(panel.comparisonTarget()).toBe('new');
    expect(panel.maps()).toEqual([action]);
    expect(panel.due()).toEqual([action]);
    panel.mapTask('check', 'cancel');
    expect(panel.selections()).toEqual({ check: 'cancel' });
    expect(panel.reports()[0]?.value).toBe('0 / 1');
    const form = document.createElement('form');
    form.innerHTML =
      '<input name="reference" value="Plan"><input name="protocol" value="new"><input name="check" value="cancel"><input name="whycheck" value="Obsolete"><input name="due-apply" value="2026-12-24">';
    await panel.save(form, w);
    expect(recordOperation.mock.calls[0]?.[1]).toMatchObject({
      dates: [{ actionId: 'apply', dueDate: '2026-12-24' }],
      choices: [{ taskId: 'check', targetActionId: null, cancellationReason: 'Obsolete' }],
    });
    expect(panel.selections()).toEqual({});
  });
});
