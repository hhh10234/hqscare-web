import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SeasonWorkspace } from '@api/models/season-workspace';
import { AuthService } from '@core/auth/auth.service';
import { provideTranslateService } from '@ngx-translate/core';
import { SeasonOperations } from './season-operations';
import { SeasonOperationsService } from './season-operations.service';

describe('Recall branches', () => {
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

  it('discards a pending contact history if the account changes during the request', async () => {
    const fixture = TestBed.createComponent(SeasonOperations);
    fixture.componentRef.setInput('seasonId', id);
    const panel = fixture.componentInstance;
    let complete!: (value: unknown) => void;
    operations.mockReturnValueOnce(
      new Promise((resolve) => {
        complete = resolve;
      }),
    );
    const pending = panel.refresh();
    epoch.set(3);
    complete({
      ...data,
      isCooperative: true,
      history: [{ kind: 'contact', reference: 'BUYER-SYNTHETIC' }],
    });
    await pending;
    fixture.detectChanges();
    expect(panel.workspace()).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('BUYER-SYNTHETIC');
  });
  it('keeps one contact per delivery and independent branch balances after reload', async () => {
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
    const parts = [
      { DeliveryId: id, NodeId: 'a', Kilograms: 4 },
      { DeliveryId: id, NodeId: 'b', Kilograms: 6 },
    ];
    const w: SeasonWorkspace = {
      ...data,
      isCooperative: true,
      history: [
        { ...row, kind: 'recall', id: 'case', outcome: JSON.stringify({ Parts: parts }) },
        { ...row, kind: 'contact', id: 'c', parentId: 'case', subjectId: id, outcome: 'OK' },
        {
          ...row,
          kind: 'receive',
          id: 'r',
          parentId: 'case',
          subjectId: id,
          destinationId: 'a',
          kilograms: 4,
          outcome: '0 kg',
        },
      ],
    };
    operations.mockResolvedValue(w);
    await panel.refresh();
    expect(panel.balances().map((b) => [b.contacted, b.remaining])).toEqual([
      [true, 0],
      [true, 6],
    ]);
    panel.choose('close');
    expect(panel.options('@recall', w)).toEqual([]);
    panel.choose('receive');
    panel.select('@recall', 'case');
    expect(panel.options('lot', w)?.map((o) => o.id)).toEqual([id + '/b']);
    const form = document.createElement('form');
    for (const [name, value] of Object.entries({
      parent: 'case',
      lot: id + '/b',
      reference: 'R2',
      weight: '6',
    })) {
      const input = document.createElement('input');
      input.name = name;
      input.value = value;
      form.append(input);
    }
    recordOperation.mockRejectedValueOnce(new HttpErrorResponse({ status: 409 }));
    operations.mockResolvedValue({
      ...w,
      history: [
        ...w.history,
        {
          ...row,
          kind: 'receive',
          id: 'concurrent',
          parentId: 'case',
          subjectId: id,
          destinationId: 'b',
          kilograms: 2,
          outcome: '4 kg',
        },
      ],
    });
    await panel.save(form, w);
    expect(recordOperation).toHaveBeenCalledTimes(1);
    expect(recordOperation.mock.calls[0]?.[1]).toMatchObject({
      subjectId: id,
      destinationId: 'b',
      kilograms: 6,
    });
    expect(panel.balances().map((b) => b.remaining)).toEqual([0, 4]);
    expect(panel.message()).toBe('conflict');
    operations.mockResolvedValueOnce({
      ...w,
      history: [
        { ...row, id: 'propose', kind: 'propose', subjectId: 'protocol' },
        { ...row, id: 'approval', kind: 'approve', parentId: 'propose' },
        {
          ...row,
          id: 'invalid',
          kind: 'recall',
          outcome: JSON.stringify({
            Parts: [
              null,
              42,
              {},
              { DeliveryId: 1, Kilograms: 4 },
              { DeliveryId: id, Kilograms: '4' },
            ],
          }),
        },
      ],
    });
    await panel.refresh();
    expect(panel.balances()).toEqual([]);
    panel.choose('execute');
    panel.select('@approve', 'approval');
    expect(panel.comparisonTarget()).toBe('protocol');
    epoch.set(3);
    expect(panel.workspace()).toBeNull();
  });
});
