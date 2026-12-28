import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  Type,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FruitTypeResponse, UnitResponse, VarietyResponse } from '@api/models';
import { AuthService } from '@core/auth/auth.service';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { LanguageService } from '@core/i18n/language.service';
import { SettlementState } from '@core/i18n/models/language.model';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslatePipe,
  TranslateService,
} from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { of } from 'rxjs';
import { FruitTypeDialog } from './crops/components/fruit-type-dialog/fruit-type-dialog';
import { VarietyDialog } from './crops/varieties/components/variety-dialog/variety-dialog';
import { CatalogsService } from './services/catalogs.service';
import { Units } from './units/units';

declare const require: (id: 'fs') => { readFileSync: (path: string, encoding: string) => string };

const viCatalog: Record<string, string> = JSON.parse(
  require('fs').readFileSync('public/i18n/vi.json', 'utf8'),
);
const original = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'First record',
  description: 'First description',
  status: 'Active',
  rowVersion: 'AAAAAAAAAAE=',
  fruitTypeId: '33333333-3333-4333-8333-333333333333',
  fruitTypeName: 'Parent fruit',
  code: 'FIRST',
} satisfies FruitTypeResponse & VarietyResponse & UnitResponse;
const second = {
  ...original,
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Second record',
  status: 'Inactive',
} satisfies FruitTypeResponse & VarietyResponse & UnitResponse;
const latest = {
  ...second,
  id: original.id,
  name: 'Server edit',
  description: 'Server description',
  rowVersion: 'AAAAAAAAAAI=',
};
const CONFLICT = 'Common.ConcurrencyConflict';
const COMPARE = 'Load latest version to compare';
const SERVER_VERSION = 'Latest server version';

/**
 * Exposes settlement of a pending read to exercise ordering across UI sessions.
 * @template T
 * @returns {{promise: Promise<T>, resolve: (value: T) => void, reject: (reason: unknown) => void}} Deferred read controls.
 */
function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
} {
  let resolve: (value: T) => void = () => {
    throw new Error('Uninitialized deferred read');
  };
  let reject: (reason: unknown) => void = () => {
    throw new Error('Uninitialized deferred read');
  };
  const promise = new Promise<T>((complete, fail) => {
    resolve = complete;
    reject = fail;
  });
  return { promise, resolve, reject };
}

@Component({
  imports: [FruitTypeDialog, VarietyDialog, Button, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-fruit-type-dialog #fruitType />
    <app-variety-dialog #variety />
    @let editor = level() === 'fruitTypes' ? fruitType : variety;
    @if (canWrite()) {
      @if (level() === 'fruitTypes') {
        <p-button
          icon="pi pi-plus"
          [label]="'Add fruit type' | translate"
          (onClick)="fruitType.create()"
        />
      } @else {
        <p-button
          icon="pi pi-plus"
          [label]="'Add variety' | translate"
          (onClick)="variety.create(parent)"
        />
      }
    }
    <table>
      <tbody>
        @for (row of rows; track row.id) {
          <tr>
            <th scope="row">{{ row.name }}</th>
            <td>
              <p-button [label]="'View' | translate" (onClick)="editor.open(row.id)" />
              @if (canWrite()) {
                <p-button [label]="'Edit' | translate" (onClick)="editor.open(row.id, true)" />
                <p-button
                  [label]="(row.status === 'Active' ? 'Stop using' : 'Resume use') | translate"
                  (onClick)="editor.statusDialog(row.id)"
                />
              }
            </td>
          </tr>
        }
      </tbody>
    </table>
  `,
})
class DialogComparisonHost {
  private readonly auth = inject(AuthService);
  readonly level = input.required<'fruitTypes' | 'varieties'>();
  protected readonly rows = [original, second];
  protected readonly parent = { id: original.fruitTypeId, name: original.fruitTypeName };
  protected readonly canWrite = computed(() => this.auth.role() === 'CooperativeRepresentative');
}

const pages: readonly {
  label: string;
  page: Type<unknown>;
  method: string;
  dialog?: 'fruitTypes' | 'varieties';
  createMethod: string;
  createLabel: string;
  duplicateCode: string;
}[] = [
  {
    label: 'units page',
    page: Units,
    method: 'units',
    createMethod: 'unitsCreateByName',
    createLabel: 'Add unit of measure',
    duplicateCode: 'Unit.NameAlreadyExists',
  },
  {
    label: 'fruit type dialog',
    page: DialogComparisonHost,
    method: 'fruitTypes',
    dialog: 'fruitTypes',
    createMethod: 'fruitTypesCreate',
    createLabel: 'Add fruit type',
    duplicateCode: 'FruitType.NameAlreadyExists',
  },
  {
    label: 'variety dialog',
    page: DialogComparisonHost,
    method: 'varieties',
    dialog: 'varieties',
    createMethod: 'varietiesCreate',
    createLabel: 'Add variety',
    duplicateCode: 'Variety.NameAlreadyExists',
  },
];

/**
 * Returns a mocked transport response with optional ProblemDetails metadata.
 * @param status - Actual response status.
 * @param errorCode - Optional domain code from the response body.
 * @returns {HttpErrorResponse} The test response.
 */
function httpFailure(status: number, errorCode?: string): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    error: { status: 409, errorCode, traceId: 'fixture-trace' },
  });
}

/**
 * Finds a native button by its translated accessible name within the supplied view.
 * @param label - English key resolved against the real Vietnamese catalog.
 * @param root - View to search, defaulting to the test document.
 * @returns {HTMLButtonElement | undefined} Matching button.
 */
function button(label: string, root: ParentNode = document): HTMLButtonElement | undefined {
  return Array.from(root.querySelectorAll('button')).find(
    (candidate) =>
      (candidate.getAttribute('aria-label') ?? candidate.textContent?.trim()) ===
      (viCatalog[label] ?? label),
  );
}

/**
 * Looks up a dialog containing the target control.
 * @param label - English key identifying a button inside the dialog.
 * @returns {Element} Dialog that currently contains the action.
 */
function dialogWith(label: string): Element {
  const dialog = button(label)?.closest('.p-dialog');
  if (!dialog) throw new Error('Missing dialog action: ' + label);
  return dialog;
}

/**
 * Edits the visible form without bypassing form bindings.
 * @param id - ID of the bound form field.
 * @param value - New editable text value.
 */
function enter(id: string, value: string): void {
  const input = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    `[id$="edit-${id}"]`,
  );
  if (!input) throw new Error('Missing visible catalog field: ' + id);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe.each(pages)(
  '$label comparison and catalog labels',
  ({ page, method, dialog, createMethod, createLabel, duplicateCode }) => {
    let fixture: ComponentFixture<unknown>;
    const role = signal('CooperativeRepresentative');
    const list = vi.fn();
    const read = vi.fn();
    const update = vi.fn();
    const create = vi.fn();
    const changeStatus = vi.fn();

    beforeEach(async () => {
      vi.resetAllMocks();
      role.set('CooperativeRepresentative');
      list.mockResolvedValue({
        items:
          page === Units
            ? [original, second].map(({ id, name, description, status, rowVersion }) => ({
                id,
                name,
                description,
                status,
                rowVersion,
              }))
            : [original, second],
        metadata: {
          pageNumber: 1,
          pageSize: 25,
          totalCount: 2,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      });
      read.mockImplementation(({ id }: { id: string }) =>
        Promise.resolve(id === original.id ? original : second),
      );
      update.mockResolvedValue(undefined);
      create.mockResolvedValue({ id: original.id });
      changeStatus.mockResolvedValue(undefined);
      await TestBed.configureTestingModule({
        imports: [page],
        providers: [
          provideRouter([]),
          provideTranslateService({
            missingTranslationHandler: {
              provide: MissingTranslationHandler,
              useClass: AppMissingTranslationHandler,
            },
          }),
          {
            provide: AuthService,
            useValue: { role, sessionState: signal('authenticated'), sessionEpoch: signal(1) },
          },
          MessageService,
          {
            provide: LanguageService,
            useValue: {
              /** @returns The settlement of the Vietnamese dictionary loaded by the fixture. */
              waitForSettlement: () =>
                of<SettlementState>({ status: 'target-success', lang: 'vi', requestId: 1 }),
            },
          },
          {
            provide: CatalogsService,
            useValue: {
              fruitTypesGetPaged: list,
              [page === Units ? 'unitsGetNameOptions' : method + 'GetPaged']: list,
              [method + 'GetById']: read,
              [method + 'Update']: update,
              [createMethod]: create,
              [method + 'UpdateStatus']: changeStatus,
            },
          },
        ],
      }).compileComponents();
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('vi', viCatalog);
      translate.use('vi');
      fixture = TestBed.createComponent(page);
      if (dialog) {
        fixture.componentRef.setInput('level', dialog);
      } else {
        expect(list).toHaveBeenCalled();
        await list.mock.results[0]?.value;
      }
      fixture.detectChanges();
      await fixture.whenStable();
    });

    /**
     * Activates a visible native button and awaits Angular rendering.
     * @param label - English i18n key of the button.
     * @param root - Optional subtree for a repeated action.
     * @returns {Promise<void>} Completion of fixture synchronization.
     */
    async function click(label: string, root?: ParentNode): Promise<void> {
      const target = button(label, root);
      if (!target || target.disabled) throw new Error('Action unavailable: ' + label);
      target.click();
      await fixture.whenStable();
    }

    /**
     * Dismisses the editor via the built-in dialog header action.
     * @returns {Promise<void>} Completion of fixture synchronization.
     */
    async function closeEditor(): Promise<void> {
      const close = document.querySelector<HTMLButtonElement>('.p-dialog-close-button');
      if (!close || close.disabled) throw new Error('Editor close action unavailable');
      close.click();
      await fixture.whenStable();
    }

    /**
     * Verifies the compare interaction has no UI in the current mode.
     */
    function expectNoComparison(): void {
      expect(button(COMPARE)).toBeUndefined();
      expect(document.body.textContent).not.toContain(viCatalog[SERVER_VERSION]);
    }

    /**
     * Opens an edit, supplies a draft, and triggers one version collision.
     * @returns {Promise<void>} Completion of the failed submission.
     */
    async function editWithConflict(): Promise<void> {
      update.mockRejectedValueOnce(httpFailure(409, CONFLICT));
      await click('Edit');
      enter('name', 'Local edit');
      enter('description', 'Local description');
      await click('Save changes');
    }

    it('hides comparison in view, create, a fresh edit and after a successful update', async () => {
      await click('View');
      expectNoComparison();
      expect(document.querySelector('[id$="edit-name"]')?.hasAttribute('readonly')).toBe(true);
      await closeEditor();
      expect(button(createLabel)?.querySelectorAll('.pi')).toHaveLength(1);
      expect(button(createLabel)?.querySelector('.pi-plus')).toBeInstanceOf(HTMLElement);
      await click(createLabel);
      expectNoComparison();
      const createSubmit = button('Save changes', dialogWith('Save changes'));
      expect(createSubmit?.type).toBe('submit');
      expect(createSubmit?.querySelectorAll('.pi')).toHaveLength(1);
      expect(createSubmit?.querySelector('.pi-plus')).toBeInstanceOf(HTMLElement);
      await closeEditor();
      await click('Edit');
      expectNoComparison();
      const editSubmit = button('Save changes', dialogWith('Save changes'));
      expect(editSubmit?.type).toBe('submit');
      expect(editSubmit?.querySelectorAll('.pi')).toHaveLength(0);
      await click('Save changes');
      expect(update).toHaveBeenCalledTimes(1);
      expectNoComparison();
    });

    it.each([
      [409, undefined],
      [409, 'duplicate'],
      [400, CONFLICT],
      [404, CONFLICT],
      [500, CONFLICT],
    ])('does not open comparison for status %i and code %s', async (status, code) => {
      const toast = vi.spyOn(TestBed.inject(MessageService), 'add');
      update.mockRejectedValueOnce(
        httpFailure(status, code === 'duplicate' ? duplicateCode : code),
      );
      await click('Edit');
      const before = read.mock.calls.length;
      enter('name', 'Rejected draft');
      await click('Save changes');
      expectNoComparison();
      expect(read).toHaveBeenCalledTimes(before);
      expect(document.querySelector<HTMLInputElement>('[id$="edit-name"]')?.value).toBe(
        'Rejected draft',
      );
      expect(button('Save changes')?.disabled).toBe(false);
      if (status === 409 && code === undefined) {
        expect(toast).toHaveBeenCalledExactlyOnceWith({
          severity: 'error',
          summary: viCatalog['Data conflict.'],
        });
        expect(dialogWith('Save changes').textContent).not.toContain('fixture-trace');
      }
    });

    it.each([
      ['Keep my draft with this version', 'Local edit', 'Local description'],
      ['Use server values', 'Server edit', 'Server description'],
    ])(
      'uses a fresh token after choosing %s and saves only on command',
      async (choice, name, description) => {
        await editWithConflict();
        expect(button(COMPARE)).toBeDefined();
        expect(button('Save changes')?.disabled).toBe(true);
        expect(document.body.textContent).not.toContain('fixture-trace');
        expect(document.body.textContent).toContain('Mục danh mục đã thay đổi.');
        expect(read).toHaveBeenCalledTimes(1);

        read.mockRejectedValueOnce(new HandledHttpError({ status: 500, traceId: 'read-trace' }));
        await click(COMPARE);
        expect(button(COMPARE)).toBeDefined();
        expect(document.body.textContent).not.toContain('read-trace');
        expect(document.querySelector<HTMLInputElement>('[id$="edit-name"]')?.value).toBe(
          'Local edit',
        );
        expect(document.body.textContent).not.toContain(viCatalog[SERVER_VERSION]);

        read.mockResolvedValueOnce({ ...latest, id: second.id });
        await click(COMPARE);
        expect(button(COMPARE)).toBeDefined();
        expect(document.body.textContent).not.toContain(viCatalog[SERVER_VERSION]);

        read.mockResolvedValueOnce(latest);
        await click(COMPARE);
        expect(read).toHaveBeenCalledTimes(4);
        expect(read).toHaveBeenLastCalledWith({ id: original.id });
        expect(document.body.textContent).toContain(viCatalog[SERVER_VERSION]);
        expect(document.body.textContent).toContain('Mô tả: Server description');
        expect(document.body.textContent).toContain('Ngừng sử dụng');
        expect(document.querySelector<HTMLInputElement>('[id$="edit-name"]')?.value).toBe(
          'Local edit',
        );
        expect(update).toHaveBeenCalledTimes(1);

        await click(choice);
        expectNoComparison();
        expect(document.querySelector<HTMLInputElement>('[id$="edit-name"]')?.value).toBe(name);
        expect(document.querySelector<HTMLTextAreaElement>('[id$="edit-description"]')?.value).toBe(
          description,
        );
        expect(update).toHaveBeenCalledTimes(1);
        update.mockRejectedValueOnce(httpFailure(409, CONFLICT));
        await click('Save changes');
        expect(update).toHaveBeenNthCalledWith(2, {
          id: original.id,
          body: { name, description, rowVersion: latest.rowVersion },
        });
        expect(button(COMPARE)).toBeDefined();
        expect(document.body.textContent).not.toContain(viCatalog[SERVER_VERSION]);
      },
    );

    it.each([
      { outcome: 'late success', reopened: original },
      { outcome: 'late error', reopened: second },
    ])(
      'isolates $outcome from a conflict in a later edit of $reopened.name',
      async ({ outcome, reopened }) => {
        await editWithConflict();
        const pending = deferred<typeof latest>();
        read.mockReturnValueOnce(pending.promise);
        const compare = button(COMPARE);
        expect(compare).toBeDefined();
        compare?.click();
        compare?.click();
        await fixture.whenStable();
        expect(read).toHaveBeenCalledTimes(2);

        await closeEditor();
        const targetRow = Array.from(document.querySelectorAll('tr')).find((row) =>
          row.textContent?.includes(reopened.name),
        );
        if (!targetRow) throw new Error('Reopened catalog row unavailable');
        await click('Edit', targetRow);
        expectNoComparison();
        enter('name', 'New session draft');
        update.mockRejectedValueOnce(httpFailure(409, CONFLICT));
        await click('Save changes');
        expect(button(COMPARE)).toBeDefined();

        if (outcome === 'late success') pending.resolve(latest);
        else pending.reject(new HandledHttpError({ status: 500, traceId: 'stale-read-trace' }));
        await pending.promise.catch(() => undefined);
        await fixture.whenStable();

        expect(document.querySelector<HTMLInputElement>('[id$="edit-name"]')?.value).toBe(
          'New session draft',
        );
        expect(button(COMPARE)).toBeDefined();
        expect(document.body.textContent).not.toContain(viCatalog[SERVER_VERSION]);
        expect(document.body.textContent).not.toContain('stale-read-trace');
      },
    );

    it('retries detail reads independently before and after a successful PUT', async () => {
      read.mockRejectedValueOnce(httpFailure(409, CONFLICT));
      await click('Edit');
      expectNoComparison();
      await click('Reload record');
      read.mockRejectedValueOnce(new HandledHttpError({ status: 500, traceId: 'refresh-error' }));
      await click('Save changes');
      expect(document.body.textContent).not.toContain('refresh-error');
      expectNoComparison();
      await click('Reload record');
      expect(read).toHaveBeenCalledTimes(4);
      expect(update).toHaveBeenCalledTimes(1);
      expect(button('Save changes')?.disabled).toBe(false);
    });

    it('lets a status conflict reload its snapshot without offering edit comparison', async () => {
      await editWithConflict();
      const pending = deferred<typeof latest>();
      read.mockReturnValueOnce(pending.promise);
      button(COMPARE)?.click();
      await fixture.whenStable();
      await click('Stop using');
      pending.resolve(latest);
      await pending.promise;
      await fixture.whenStable();
      expectNoComparison();

      changeStatus.mockRejectedValueOnce(httpFailure(409, CONFLICT));
      await click('Stop using', dialogWith('Cancel'));
      expectNoComparison();
      expect(changeStatus).toHaveBeenCalledOnce();

      read.mockResolvedValueOnce({ ...original, rowVersion: latest.rowVersion });
      await click('Reload record', dialogWith('Cancel'));
      await click('Stop using', dialogWith('Cancel'));
      expect(changeStatus).toHaveBeenNthCalledWith(2, {
        id: original.id,
        body: { isActive: false, rowVersion: latest.rowVersion },
      });
      expect(update).toHaveBeenCalledOnce();
    });

    if (page === Units) {
      it('localizes the unit of measure action and the create, edit and view dialog titles', async () => {
        expect(button('Add unit of measure')?.textContent?.trim()).toBe('Thêm đơn vị tính');

        await click('Add unit of measure');
        expect(document.querySelector('.p-dialog-title')?.textContent?.trim()).toBe(
          'Thêm đơn vị tính',
        );
        await closeEditor();

        await click('View');
        expect(document.querySelector('.p-dialog-title')?.textContent?.trim()).toBe(
          'Chi tiết đơn vị tính',
        );
        expect(document.body.textContent).not.toContain(original.code);
        await closeEditor();

        await click('Edit');
        expect(document.querySelector('.p-dialog-title')?.textContent?.trim()).toBe(
          'Chỉnh sửa đơn vị tính',
        );
        expect(document.body.textContent).not.toContain(original.code);

        const translate = TestBed.inject(TranslateService);
        translate.setTranslation('en', {});
        translate.use('en');
        await fixture.whenStable();
        expect(document.querySelector('.p-dialog-title')?.textContent?.trim()).toBe(
          'Edit unit of measure',
        );
        expect(
          Array.from(document.querySelectorAll('button'), (item) => item.textContent?.trim()),
        ).toContain('Add unit of measure');
      });
    }

    if (dialog === 'varieties') {
      it('shows the selected parent read-only and submits its ID', async () => {
        await click(createLabel);
        const parent = document.querySelector<HTMLInputElement>('#variety-dialog-parent');
        expect(parent?.value).toBe(original.fruitTypeName);
        expect(parent?.readOnly).toBe(true);
        enter('name', 'New variety');
        await click('Save changes');
        expect(create).toHaveBeenCalledExactlyOnceWith({
          body: { name: 'New variety', description: null, fruitTypeId: original.fruitTypeId },
        });
        expect(list).not.toHaveBeenCalled();
      });
    }

    it('shows contextual Vietnamese and English labels and keeps owner access read-only', async () => {
      const translate = TestBed.inject(TranslateService);
      if (!dialog) {
        expect(document.querySelector('label[for="catalog-search"]')?.textContent?.trim()).toBe(
          viCatalog['Search by name'],
        );
        expect(
          document.querySelector('[role="combobox"][aria-label]')?.getAttribute('aria-label'),
        ).toBe(viCatalog['Input product']);
        const table = document.querySelector('app-table');
        const headings = Array.from(table?.querySelectorAll('thead th') ?? [], (heading) =>
          heading.textContent?.trim(),
        );
        expect(headings).toHaveLength(4);
        expect(headings.slice(1)).toEqual([
          viCatalog['Name'],
          viCatalog['Materials'],
          viCatalog['Actions'],
        ]);
        expect(headings).not.toContain(viCatalog['Code']);
        expect(table?.textContent).toContain(original.name);
        expect(table?.querySelector('tbody tr')?.children).toHaveLength(4);
        expect(table?.textContent).not.toContain('Đang sử dụng');
        expect(table?.textContent).not.toContain('Ngừng sử dụng');
        expect(button('Stop using')).toBeDefined();
      }
      expect(translate.instant('Description')).toBe('Mô tả vấn đề');
      expect(translate.instant('Active')).toBe('Đang theo dõi');

      role.set('OrchardOwner');
      await fixture.whenStable();
      expect(button('Edit')).toBeUndefined();
      expect(button(createLabel)).toBeUndefined();
      expect(button('Stop using')).toBeUndefined();
      await click('View');
      expectNoComparison();
      expect(document.body.textContent).toContain('Đang sử dụng');
      expect(document.querySelector('label[for$="edit-description"]')?.textContent?.trim()).toBe(
        'Mô tả',
      );
      expect(document.querySelector('[id$="edit-description"]')?.getAttribute('placeholder')).toBe(
        'Mô tả',
      );

      translate.setTranslation('en', {});
      translate.use('en');
      await fixture.whenStable();
      expect(document.body.textContent).toContain('Currently in use');
      if (!dialog) {
        expect(document.querySelector('app-table')?.textContent).not.toContain('No longer in use');
        expect(document.querySelector('label[for="catalog-search"]')?.textContent?.trim()).toBe(
          'Search by name',
        );
      }
      expect(document.querySelector('label[for$="edit-description"]')?.textContent?.trim()).toBe(
        'Catalog description',
      );
    });
  },
);
