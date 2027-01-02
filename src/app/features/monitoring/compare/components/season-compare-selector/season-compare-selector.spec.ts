import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { SeasonOption, ZoneOption } from '@core/monitoring/models/season-compare.model';
import { SeasonCompareSelector } from './season-compare-selector';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  /** Keep missing English text keys visible in template regression tests. */
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

describe('SeasonCompareSelector', () => {
  let fixture: ComponentFixture<SeasonCompareSelector>;
  let component: SeasonCompareSelector;

  const mockZones: readonly ZoneOption[] = [
    { id: 'zone-1', name: 'Zone North' },
    { id: 'zone-2', name: 'Zone South' },
  ];

  const mockSeasons: readonly SeasonOption[] = [
    {
      id: 's-1',
      name: 'Season 2024',
      status: 'Completed',
      startDate: '2024-01-01',
      endDate: '2024-06-30',
      variety: 'Ri6',
    },
    {
      id: 's-2',
      name: 'Season 2025',
      status: 'Completed',
      startDate: '2025-01-01',
      endDate: '2025-06-30',
      variety: 'Ri6',
    },
    {
      id: 's-3',
      name: 'Season 2026',
      status: 'Active',
      startDate: '2026-01-01',
      endDate: null,
      variety: 'Ri6',
    },
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SeasonCompareSelector],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SeasonCompareSelector);
    component = fixture.componentInstance;
  });

  it('labels the actual combobox and each native season checkbox', () => {
    fixture.componentRef.setInput('seasons', mockSeasons);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const combo = root.querySelector('[role="combobox"]');
    expect(combo?.id).toBe('zone-select');
    expect(root.querySelector('label[for="zone-select"]')?.textContent).toContain(
      'Comparison orchard zone',
    );
    expect(root.querySelector('#season-s-1')?.getAttribute('aria-label')).toBe('Season 2024');
  });

  it.each([0, 1, 20, 21])('preserves the comparison selection boundary at %i seasons', (count) => {
    fixture.componentRef.setInput('selectedZoneId', 'zone-1');
    fixture.componentRef.setInput(
      'selectedSeasonIds',
      Array.from({ length: count }, (_, i) => `s-${i}`),
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.data-compare-button').disabled).toBe(
      count < 2 || count > 20,
    );
  });

  it('disables comparison while loading and distinguishes loading from empty and unselected zones', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Choose a zone to see its seasons.');
    fixture.componentRef.setInput('selectedZoneId', 'zone-1');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'No seasons in this zone yet. Choose another zone if available.',
    );
    fixture.componentRef.setInput('loading', true);
    fixture.componentRef.setInput('selectedSeasonIds', ['s-1', 's-2']);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.data-empty-seasons')).toBeNull();
    expect(fixture.nativeElement.querySelector('.data-loading-seasons')?.textContent).toContain(
      'Loading seasons for comparison...',
    );
    expect(fixture.nativeElement.querySelector('.data-compare-button').disabled).toBe(true);
  });

  it('uses contextual status keys without displaying unknown wire values', () => {
    fixture.componentRef.setInput('seasons', [
      ...mockSeasons,
      { ...mockSeasons[0], id: 'closed', status: 'Closed' },
      { ...mockSeasons[0], id: 'unknown', status: 'FutureStatus' },
    ]);
    fixture.detectChanges();
    const tags = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('p-tag')).map(
      (tag) => tag.textContent,
    );
    expect(tags).toEqual([
      'Comparison season closed',
      'Comparison season closed',
      'Comparison season active',
      'Comparison season closed',
      'Comparison season status unknown',
    ]);
  });

  it('renders available zones and selected zone', () => {
    fixture.componentRef.setInput('zones', mockZones);
    fixture.componentRef.setInput('selectedZoneId', 'zone-1');
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('.data-zone-select')).toBeTruthy();
  });

  it('emits zoneChange when user selects another zone', () => {
    let emitted = '';
    component.zoneChange.subscribe((id) => (emitted = id));

    component.onZoneSelect('zone-2');
    expect(emitted).toBe('zone-2');
  });

  it('renders seasons list and shows selection count', () => {
    fixture.componentRef.setInput('seasons', mockSeasons);
    fixture.componentRef.setInput('selectedSeasonIds', ['s-1', 's-2']);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.textContent).toContain('Season 2024');
    expect(compiled.textContent).toContain('Season 2025');
    expect(compiled.textContent).toContain('Season 2026');

    const countEl = compiled.querySelector('.data-selection-count');
    expect(countEl?.textContent).toContain('Selected {{count}} of 20 comparison seasons');
  });

  it('disables compare button when fewer than 2 seasons are selected', () => {
    fixture.componentRef.setInput('seasons', mockSeasons);
    fixture.componentRef.setInput('selectedSeasonIds', ['s-1']);
    fixture.detectChanges();

    const btn = fixture.nativeElement.querySelector('.data-compare-button');
    expect(btn.disabled).toBe(true);
  });

  it('enables compare button when 2 or more seasons (up to 20) are selected', () => {
    fixture.componentRef.setInput('selectedZoneId', 'zone-1');
    fixture.componentRef.setInput('seasons', mockSeasons);
    fixture.componentRef.setInput('selectedSeasonIds', ['s-1', 's-2']);
    fixture.detectChanges();

    const btn = fixture.nativeElement.querySelector('.data-compare-button');
    expect(btn.disabled).toBe(false);
  });

  it('emits compare event when compare button is clicked', () => {
    let clicked = false;
    component.compare.subscribe(() => (clicked = true));

    fixture.componentRef.setInput('selectedZoneId', 'zone-1');
    fixture.componentRef.setInput('selectedSeasonIds', ['s-1', 's-2']);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.data-compare-button').click();
    expect(clicked).toBe(true);
  });

  it('emits seasonToggle when season is clicked', () => {
    let toggled = '';
    component.seasonToggle.subscribe((id) => (toggled = id));

    fixture.componentRef.setInput('selectedZoneId', 'zone-1');
    component.onSeasonToggle('s-2');
    expect(toggled).toBe('s-2');
  });

  it('shows B1 warning when fewer than 2 seasons are available in the zone', () => {
    fixture.componentRef.setInput('seasons', [mockSeasons[0]]);
    fixture.detectChanges();

    const warn = fixture.nativeElement.querySelector('.data-b1-warning');
    expect(warn).toBeTruthy();
    expect(warn.textContent).toContain(
      'This zone needs at least 2 seasons for comparison. Choose another zone if available.',
    );
  });

  it('renders map picker button and emits zoneChange when picking a zone from map', () => {
    fixture.componentRef.setInput('zones', mockZones);
    fixture.componentRef.setInput('selectedZoneId', 'zone-1');
    fixture.detectChanges();

    const mapBtn = fixture.nativeElement.querySelector(
      '[data-testid="season-compare-zone-map-btn"]',
    );
    expect(mapBtn).not.toBeNull();

    let emitted = '';
    component.zoneChange.subscribe((id) => (emitted = id));

    component.onZonePickedFromMap('zone-2');
    expect(emitted).toBe('zone-2');
  });

  it('collapses season selection until a zone exists and distinguishes loading from empty', async () => {
    fixture.componentRef.setInput('selectedSeasonIds', ['s-1', 's-2']);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('#season-compare-fields')?.hasAttribute('inert')).toBe(true);
    const btn = root.querySelector<HTMLButtonElement>('.data-compare-button');
    expect(btn?.disabled).toBe(true);
    fixture.componentRef.setInput('selectedZoneId', 'zone-1');
    fixture.componentRef.setInput('loading', true);
    await fixture.whenStable();
    expect(root.querySelector('#season-compare-fields')?.hasAttribute('inert')).toBe(false);
    expect(root.querySelector('[role="status"]')).not.toBeNull();
    expect(root.querySelector('.data-empty-seasons')).toBeNull();
    fixture.componentRef.setInput('loading', false);
    await fixture.whenStable();
    expect(root.querySelector('.data-empty-seasons')).not.toBeNull();
    fixture.componentRef.setInput('selectedZoneId', null);
    await fixture.whenStable();
    expect(root.querySelector('#season-compare-fields')?.hasAttribute('inert')).toBe(true);
  });

  it('blocks handler comparison without a current zone, during loading and beyond twenty seasons', () => {
    const compareSpy = vi.fn();
    const toggleSpy = vi.fn();
    component.compare.subscribe(compareSpy);
    component.seasonToggle.subscribe(toggleSpy);
    fixture.componentRef.setInput('selectedSeasonIds', ['s-1', 's-2']);
    component.onCompare();
    component.onSeasonToggle('s-1');
    expect(compareSpy).not.toHaveBeenCalled();
    expect(toggleSpy).not.toHaveBeenCalled();
    fixture.componentRef.setInput('selectedZoneId', 'zone-1');
    fixture.componentRef.setInput('loading', true);
    component.onCompare();
    fixture.componentRef.setInput('loading', false);
    fixture.componentRef.setInput(
      'selectedSeasonIds',
      Array.from({ length: 21 }, (_, i) => 's-' + i),
    );
    component.onCompare();
    expect(compareSpy).not.toHaveBeenCalled();
    fixture.componentRef.setInput('selectedSeasonIds', ['s-1', 's-2']);
    component.onCompare();
    expect(compareSpy).toHaveBeenCalledTimes(1);
  });
});
