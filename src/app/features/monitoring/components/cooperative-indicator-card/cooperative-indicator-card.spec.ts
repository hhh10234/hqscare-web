import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { CooperativeIndicatorCard } from './cooperative-indicator-card';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

describe('CooperativeIndicatorCard', () => {
  let fixture: ComponentFixture<CooperativeIndicatorCard>;
  let component: CooperativeIndicatorCard;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CooperativeIndicatorCard],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CooperativeIndicatorCard);
    component = fixture.componentInstance;
  });

  it('renders title and authoritative count correctly', () => {
    fixture.componentRef.setInput('indicatorType', 'ActiveCampaigns');
    fixture.componentRef.setInput('count', 12);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('h3')?.textContent?.trim()).toBe('Active Campaigns');
    expect(compiled.querySelector('.data-count')?.textContent?.trim()).toBe('12');
  });

  it('emits selectCard event on click', () => {
    fixture.componentRef.setInput('indicatorType', 'OutputContracts');
    let emitted = false;
    component.selectCard.subscribe(() => {
      emitted = true;
    });

    const button = fixture.nativeElement.querySelector('button');
    button.click();
    expect(emitted).toBe(true);
  });

  it('renders skeleton when loading is true', () => {
    fixture.componentRef.setInput('indicatorType', 'PublishedSummaries');
    fixture.componentRef.setInput('loading', true);
    fixture.detectChanges();

    const skeleton = fixture.nativeElement.querySelector('p-skeleton');
    expect(skeleton).toBeTruthy();
  });
});
