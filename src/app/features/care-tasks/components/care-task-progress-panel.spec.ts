import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PaginatedListOfCareTaskProgressUpdateResponse as ProgressPage } from '@api/models/paginated-list-of-care-task-progress-update-response';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { CareTaskService } from '../services/care-task.service';
import { CareTaskProgressPanel } from './care-task-progress-panel';

const first: ProgressPage = {
  items: [
    {
      id: 'hidden-first',
      workerName: 'An',
      note: 'Checked row B',
      issueFlag: 'ToolIssue',
      updateTime: '2026-12-20T20:30:00+02:00',
    },
    {
      id: 'hidden-second',
      workerName: null,
      note: 'Checked row A',
      issueFlag: 'MaterialShortage',
      updateTime: '2026-12-20T18:30:00Z',
    },
  ],
  metadata: {
    pageNumber: 1,
    pageSize: 12,
    totalCount: 13,
    totalPages: 2,
    hasPreviousPage: false,
    hasNextPage: true,
  },
};

describe('CareTaskProgressPanel', () => {
  let fixture: ComponentFixture<CareTaskProgressPanel>;
  let host: HTMLElement;
  const getProgressUpdates = vi.fn();

  beforeEach(() => {
    getProgressUpdates.mockReset();
    TestBed.configureTestingModule({
      imports: [CareTaskProgressPanel],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        { provide: CareTaskService, useValue: { getProgressUpdates } },
      ],
    });
    fixture = TestBed.createComponent(CareTaskProgressPanel);
    host = fixture.nativeElement;
    fixture.componentRef.setInput('taskId', 'one');
    fixture.componentRef.setInput('rowVersion', 'v1');
  });

  it('keeps server order, displays Vietnam time and retries only the failed page', async () => {
    getProgressUpdates
      .mockResolvedValueOnce({ ok: true, value: first })
      .mockResolvedValueOnce({ ok: false, error: { kind: 'error', messageKey: 'private' } })
      .mockResolvedValueOnce({
        ok: true,
        value: {
          items: [{ ...first.items[0], issueFlag: 'None' }],
          metadata: { ...first.metadata, pageNumber: 2, hasNextPage: false, hasPreviousPage: true },
        },
      });
    fixture.detectChanges();
    expect(host.textContent).toContain('Loading progress updates…');
    await vi.waitFor(() => expect(host.querySelectorAll('article')).toHaveLength(2));
    expect(getProgressUpdates).toHaveBeenCalledWith('one', 1, expect.any(Function));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelectorAll('article')).toHaveLength(2);
    });
    const entries = host.querySelectorAll('article');
    expect(entries[0].textContent).toContain('An');
    expect(entries[0].textContent).toContain('Checked row B');
    expect(entries[0].textContent).toContain('21/12/2026 01:30');
    expect(entries[0].textContent).toContain('Tool issue');
    expect(entries[1].textContent).toContain('Worker name unavailable');
    expect(entries[1].textContent).toContain('Material shortage');
    expect(entries[1].textContent).toContain('Checked row A');
    expect(host.textContent).not.toContain('hidden-');
    expect(host.textContent).toContain('Page 1 of 2');
    const buttons = host.querySelectorAll('button');
    expect(buttons[0].disabled).toBe(true);
    buttons[1].click();
    await vi.waitFor(() => expect(host.textContent).toContain('Could not load progress updates.'));
    expect(host.textContent).not.toContain('private');
    host.querySelector('button')?.click();
    await vi.waitFor(() => expect(host.textContent).toContain('No issue reported'));
    expect(getProgressUpdates.mock.calls.map((call) => call[1])).toEqual([1, 2, 2]);
    expect(host.querySelectorAll('button')[1].disabled).toBe(true);
  });

  it('rejects a late page for the same task and reloads on version change', async () => {
    let finish: (value: unknown) => void = () => undefined;
    const late = new Promise((resolve) => {
      finish = resolve;
    });
    getProgressUpdates
      .mockReturnValueOnce(late)
      .mockResolvedValueOnce({ ok: false, error: { kind: 'error' } })
      .mockResolvedValueOnce({ ok: true, value: first });
    fixture.detectChanges();
    await fixture.componentInstance.load(2);
    finish({ ok: true, value: first });
    await late;
    fixture.detectChanges();
    expect(host.textContent).toContain('Could not load progress updates.');
    expect(host.querySelector('article')).toBeNull();
    fixture.componentRef.setInput('rowVersion', 'v2');
    fixture.detectChanges();
    await vi.waitFor(() => expect(host.querySelectorAll('article')).toHaveLength(2));
    expect(getProgressUpdates).toHaveBeenLastCalledWith('one', 1, expect.any(Function));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelectorAll('article')).toHaveLength(2);
    });
  });

  it('ignores an older page and a previous task after switching to an empty log', async () => {
    let finish: (value: unknown) => void = () => undefined;
    const late = new Promise((resolve) => {
      finish = resolve;
    });
    getProgressUpdates
      .mockReturnValueOnce(late)
      .mockReturnValueOnce(late)
      .mockResolvedValueOnce({
        ok: true,
        value: {
          items: [],
          metadata: { ...first.metadata, totalCount: 0, totalPages: 0, hasNextPage: false },
        },
      });
    fixture.detectChanges();
    const oldPage = fixture.componentInstance.load(2);
    fixture.componentRef.setInput('taskId', 'two');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(getProgressUpdates).toHaveBeenLastCalledWith('two', 1, expect.any(Function));
    finish({ ok: true, value: first });
    await oldPage;
    await fixture.whenStable();
    expect(host.textContent).toContain('No progress updates recorded yet.');
    expect(host.querySelector('article')).toBeNull();
  });
});
