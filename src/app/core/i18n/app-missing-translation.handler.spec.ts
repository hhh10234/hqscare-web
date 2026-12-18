import { TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandlerParams,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppMissingTranslationHandler } from './app-missing-translation.handler';

describe('AppMissingTranslationHandler', () => {
  let handler: AppMissingTranslationHandler;
  let translateService: TranslateService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideTranslateService()],
    });

    handler = TestBed.inject(AppMissingTranslationHandler);
    translateService = TestBed.inject(TranslateService);
  });

  it('interpolates parameters for English-text keys using real TranslateParser', () => {
    const params: MissingTranslationHandlerParams = {
      key: 'Showing {{from}} to {{to}} of {{total}} items',
      interpolateParams: { from: 1, to: 10, total: 100 },
      translateService,
    };

    const result = handler.handle(params);
    expect(result).toBe('Showing 1 to 10 of 100 items');
  });

  it('returns single-word English keys unchanged', () => {
    const params: MissingTranslationHandlerParams = {
      key: 'Home',
      translateService,
    };

    const result = handler.handle(params);
    expect(result).toBe('Home');
  });

  it('preserves sentences with periods', () => {
    const params: MissingTranslationHandlerParams = {
      key: 'This field is required.',
      translateService,
    };

    const result = handler.handle(params);
    expect(result).toBe('This field is required.');
  });

  it('handles abbreviations with dots and parameter interpolation', () => {
    const params: MissingTranslationHandlerParams = {
      key: 'e.g. LO-2026 code for {{name}}.',
      interpolateParams: { name: 'Plot A' },
      translateService,
    };

    const result = handler.handle(params);
    expect(result).toBe('e.g. LO-2026 code for Plot A.');
  });

  it('returns empty string and logs console.warn for missing semantic HTML keys (html. prefix)', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    translateService.use('vi');
    const params: MissingTranslationHandlerParams = {
      key: 'html.legalNotice.terms',
      translateService,
    };

    const result = handler.handle(params);
    expect(result).toBe('');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Missing semantic HTML translation for key "html.legalNotice.terms"'),
    );
    warnSpy.mockRestore();
  });

  it('returns interpolated English text and logs console.warn when key is missing in Vietnamese locale', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    translateService.use('vi');
    const params: MissingTranslationHandlerParams = {
      key: 'User {{name}} was not found.',
      interpolateParams: { name: 'Admin' },
      translateService,
    };

    const result = handler.handle(params);
    expect(result).toBe('User Admin was not found.');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        'Missing Vietnamese translation for key "User {{name}} was not found."',
      ),
    );
    warnSpy.mockRestore();
  });

  it('does NOT log console.warn for English text keys missing in en locale (catalog en.json={})', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    translateService.use('en');
    const params: MissingTranslationHandlerParams = {
      key: 'User {{name}} was not found.',
      interpolateParams: { name: 'Admin' },
      translateService,
    };

    const result = handler.handle(params);
    expect(result).toBe('User Admin was not found.');
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});
