import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { provideMissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { PlantOpenTasksConfirmation } from '../models/plant.model';
import { PlantOpenTasksDialog } from './plant-open-tasks-dialog';

describe('PlantOpenTasksDialog', () => {
  const sampleConfirmation: PlantOpenTasksConfirmation = {
    openTaskCount: 2,
    openTasksVersion: 'tasks-ver-42',
    openTasks: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        taskType: 'RoutineCare',
        targetScope: 'Plant',
        status: 'Scheduled',
        executionDate: '2026-12-01',
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        taskType: 'Corrective',
        targetScope: 'SpecificPlants',
        status: 'InProgress',
        executionDate: '2026-12-03',
      },
    ],
  };

  let fixture: ComponentFixture<PlantOpenTasksDialog>;
  let component: PlantOpenTasksDialog;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PlantOpenTasksDialog],
      providers: [
        provideRouter([]),
        provideTranslateService({
          missingTranslationHandler: provideMissingTranslationHandler(AppMissingTranslationHandler),
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PlantOpenTasksDialog);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders open tasks with direct links to care task detail routes and contextual copy', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('mode', 'replace');
    fixture.componentRef.setInput('confirmation', sampleConfirmation);
    fixture.detectChanges();
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('01/12/2026');
    expect(text).toContain('03/12/2026');
    expect(text).toContain('Confirm plant replacement');
    expect(text).toContain(
      'There are 2 open care tasks referencing the current active plant. Confirming will proceed with replacing this plant at its position.',
    );
    expect(text).not.toMatch(/There are[^\n]*\n\s+open care tasks/);

    const root: unknown = fixture.nativeElement;
    const links =
      root instanceof HTMLElement
        ? Array.from(
            root.querySelectorAll<HTMLAnchorElement>('tbody a[href][aria-label="View details"]'),
          )
        : [];
    for (const link of links) {
      expect(link.tabIndex).toBe(0);
      expect(
        Array.from(
          link.closest('tr')?.querySelectorAll<HTMLElement>('a, button, [tabindex]') ?? [],
        ).filter((control) => control.tabIndex >= 0),
      ).toEqual([link]);
    }
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/care-tasks/11111111-1111-4111-8111-111111111111',
      '/care-tasks/22222222-2222-4222-8222-222222222222',
    ]);
  });

  it('keeps the confirmation action available without a table when the task list is empty', async () => {
    const confirmSpy = vi.fn();
    component.confirm.subscribe(confirmSpy);
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('confirmation', {
      ...sampleConfirmation,
      openTaskCount: 0,
      openTasks: [],
    });
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('app-table')).toBeNull();
    const confirmButton = Array.from(root.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Confirm status change',
    );
    expect(confirmButton?.disabled).toBe(false);
    confirmButton?.click();
    expect(confirmSpy).toHaveBeenCalledWith('tasks-ver-42');
  });

  it('emits openTasksVersion on confirm and ignores close or confirm while saving', async () => {
    const confirmSpy = vi.fn();
    const cancelSpy = vi.fn();
    component.confirm.subscribe(confirmSpy);
    component.dismiss.subscribe(cancelSpy);

    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('saving', false);
    fixture.componentRef.setInput('confirmation', sampleConfirmation);
    fixture.detectChanges();
    await fixture.whenStable();

    component.onConfirmClick();
    expect(confirmSpy).toHaveBeenCalledWith('tasks-ver-42');

    component.onCancelClick();
    expect(cancelSpy).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('saving', true);
    fixture.detectChanges();
    component.onConfirmClick();
    component.onVisibleChange(false);
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
  });
});
