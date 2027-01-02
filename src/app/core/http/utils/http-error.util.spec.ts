interface CatalogFileReader {
  readFileSync: (file: string, encoding: string) => string;
}
declare const require: (id: 'fs') => CatalogFileReader;
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ProblemDetails } from '@api/models/problem-details';
import { firstValueFrom } from 'rxjs';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { HttpTimeoutError, withTimeout } from '@core/utils/async-timeout.util';
import { API_ERROR_CODES, ROOT_ERROR_CODES } from '../api-error-codes';
import {
  BACKEND_ERROR_MESSAGES,
  PASSWORD_CHANGE_REQUIRED_DETAIL_SENTINEL,
  PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY,
} from '../constants/http-error.constants';
import {
  createSafeProblemFallback,
  extractProblemDetails,
  extractValidationErrors,
  HandledHttpError,
  isPasswordChangeRequiredProblem,
  isProblemDetails,
  parseRetryAfterHeader,
  resolveErrorMessage,
  translateValidationErrorMessage,
  ValidationErrors,
} from './http-error.util';
import { isTargetApiUrl } from './http-url.util';

describe('http-error.util', () => {
  describe('ValidationErrors & HandledHttpError classes', () => {
    it('ValidationErrors should instantiate properly as Error subclass with properties', () => {
      const vErrs = [{ field: 'email', code: 'User.Email.Required', message: 'Email is required' }];
      const err = new ValidationErrors(vErrs, {
        traceId: 'trace-test-1',
        errorCode: 'Common.ValidationFailed',
        detail: 'Invalid input',
      });

      expect(err).toBeInstanceOf(Error);
      expect(err).toBeInstanceOf(ValidationErrors);
      expect(err.name).toBe('ValidationErrors');
      expect(err.message).toBe('Validation failed');
      expect(err.validationErrors).toEqual(vErrs);
      expect(err.traceId).toBe('trace-test-1');
      expect(err.errorCode).toBe('Common.ValidationFailed');
      expect(err.detail).toBe('Invalid input');
    });

    it('HandledHttpError should instantiate properly as Error subclass with options', () => {
      const err = new HandledHttpError({
        status: 429,
        traceId: 'trace-429-test',
        retryAfter: 45,
        errorCode: 'Common.TooManyRequests',
        problem: { status: 429, traceId: 'trace-429-test' },
      });

      expect(err).toBeInstanceOf(Error);
      expect(err).toBeInstanceOf(HandledHttpError);
      expect(err.name).toBe('HandledHttpError');
      expect(err.status).toBe(429);
      expect(err.traceId).toBe('trace-429-test');
      expect(err.retryAfter).toBe(45);
      expect(err.errorCode).toBe('Common.TooManyRequests');
      expect(err.problem?.status).toBe(429);
      expect(err.message).toBe('HTTP error 429 handled globally');
    });
  });

  describe('createSafeProblemFallback', () => {
    it('should create sanitized ProblemDetails with status, title, traceId, and null detail', () => {
      const fallback = createSafeProblemFallback(500, 'Internal Server Error', 'trace-fb-500');
      expect(fallback).toEqual({
        status: 500,
        title: 'Internal Server Error',
        detail: null,
        traceId: 'trace-fb-500',
      });
    });

    it('should default title to "HTTP Error" when statusText is null or undefined', () => {
      const fallback = createSafeProblemFallback(404);
      expect(fallback.title).toBe('HTTP Error');
      expect(fallback.status).toBe(404);
      expect(fallback.detail).toBeNull();
      expect(fallback.traceId).toBeUndefined();
    });
  });

  describe('isProblemDetails (strict runtime type guard)', () => {
    it('should return true for valid ProblemDetails shapes', () => {
      expect(isProblemDetails({ errorCode: 'User.InvalidCredentials' })).toBe(true);
      expect(isProblemDetails({ status: 400, title: 'Bad Request' })).toBe(true);
      expect(isProblemDetails({ detail: 'Some detail' })).toBe(true);
      expect(isProblemDetails({ traceId: 'trace-valid-99' })).toBe(true);
      expect(
        isProblemDetails({
          validationErrors: [{ field: 'email', code: 'Required', message: 'Email required' }],
        }),
      ).toBe(true);
      expect(
        isProblemDetails({
          errors: { email: ['Email is invalid', 'Email required'] },
        }),
      ).toBe(true);
    });

    it('should return true for normalized objects containing undefined optional properties', () => {
      const normalized = {
        status: 400,
        title: 'Bad Request',
        detail: null,
        errorCode: undefined,
        traceId: undefined,
        type: null,
        instance: null,
      };
      expect(isProblemDetails(normalized)).toBe(true);
    });

    it('should return false for primitives, null, undefined, and Error instances', () => {
      expect(isProblemDetails(null)).toBe(false);
      expect(isProblemDetails(undefined)).toBe(false);
      expect(isProblemDetails('string-value')).toBe(false);
      expect(isProblemDetails(12345)).toBe(false);
      expect(isProblemDetails(true)).toBe(false);
      expect(isProblemDetails(new Error('not problem details'))).toBe(false);
      expect(isProblemDetails(new ValidationErrors([]))).toBe(false);
    });

    it('should return false for empty objects with no recognized RFC 9457 properties', () => {
      expect(isProblemDetails({})).toBe(false);
      expect(isProblemDetails({ foo: 'bar', randomProp: 123 })).toBe(false);
    });

    it('should return false for objects with malformed property types', () => {
      expect(isProblemDetails({ status: '400' })).toBe(false);
      expect(isProblemDetails({ errorCode: 123 })).toBe(false);
      expect(isProblemDetails({ traceId: ['not-string'] })).toBe(false);
      expect(isProblemDetails({ title: 123 })).toBe(false);
      expect(isProblemDetails({ detail: {} })).toBe(false);
      expect(isProblemDetails({ type: 999 })).toBe(false);
      expect(isProblemDetails({ instance: false })).toBe(false);
      expect(isProblemDetails({ validationErrors: 'not-an-array' })).toBe(false);
      expect(isProblemDetails({ validationErrors: [{ field: 123 }] })).toBe(false);
      expect(isProblemDetails({ validationErrors: [{ code: {} }] })).toBe(false);
      expect(isProblemDetails({ validationErrors: [{ message: 456 }] })).toBe(false);
      expect(isProblemDetails({ errors: 'not-an-object' })).toBe(false);
      expect(isProblemDetails({ errors: { email: 'not-an-array' } })).toBe(false);
      expect(isProblemDetails({ errors: { email: [123] } })).toBe(false);
    });

    it('should return false for mixed valid and invalid property shapes', () => {
      expect(
        isProblemDetails({
          errorCode: 'ValidCode',
          status: '400', // invalid type
        }),
      ).toBe(false);

      expect(
        isProblemDetails({
          traceId: 'trace-123',
          validationErrors: [{ field: 999 }], // invalid field type
        }),
      ).toBe(false);
    });
  });

  describe('ProblemDetails round-trip verification (§10.2)', () => {
    it('should round-trip HttpErrorResponse through extractProblemDetails into isProblemDetails and allow safe property access', () => {
      const rawHttpError = new HttpErrorResponse({
        status: 401,
        statusText: 'Unauthorized',
        error: {
          errorCode: 'User.InvalidCredentials',
          detail: 'Email or password incorrect',
          traceId: 'tr-roundtrip-1',
          status: 401,
        },
      });

      const extracted = extractProblemDetails(rawHttpError);
      expect(extracted).not.toBeNull();
      expect(isProblemDetails(extracted)).toBe(true);

      if (isProblemDetails(extracted)) {
        expect(extracted.errorCode).toBe('User.InvalidCredentials');
        expect(extracted.traceId).toBe('tr-roundtrip-1');
        expect(extracted.detail).toBe('Email or password incorrect');
        expect(extracted.status).toBe(401);
      }
    });

    it('should round-trip minimal body with only errorCode through extractProblemDetails without traceId', () => {
      const rawHttpError = new HttpErrorResponse({
        status: 401,
        statusText: 'Unauthorized',
        error: {
          errorCode: 'User.InvalidCredentials',
        },
      });

      const extracted = extractProblemDetails(rawHttpError);
      expect(extracted).not.toBeNull();
      expect(isProblemDetails(extracted)).toBe(true);

      if (isProblemDetails(extracted)) {
        expect(extracted.errorCode).toBe('User.InvalidCredentials');
        expect(extracted.traceId).toBeUndefined();
      }
    });

    it('should round-trip createSafeProblemFallback through isProblemDetails and allow safe property access', () => {
      const fallback = createSafeProblemFallback(500, 'Internal Server Error', 'tr-roundtrip-fb');
      expect(isProblemDetails(fallback)).toBe(true);

      if (isProblemDetails(fallback)) {
        expect(fallback.status).toBe(500);
        expect(fallback.title).toBe('Internal Server Error');
        expect(fallback.traceId).toBe('tr-roundtrip-fb');
        expect(fallback.detail).toBeNull();
      }
    });

    it('should round-trip createSafeProblemFallback with only status and title and undefined traceId', () => {
      const fallback = createSafeProblemFallback(500, 'Internal Server Error');
      expect(isProblemDetails(fallback)).toBe(true);

      if (isProblemDetails(fallback)) {
        expect(fallback.status).toBe(500);
        expect(fallback.title).toBe('Internal Server Error');
        expect(fallback.traceId).toBeUndefined();
        expect(fallback.detail).toBeNull();
      }
    });

    it('should round-trip HttpErrorResponse with JSON string error into isProblemDetails', () => {
      const rawHttpError = new HttpErrorResponse({
        status: 400,
        statusText: 'Bad Request',
        error: JSON.stringify({
          errorCode: 'Common.ValidationFailed',
          traceId: 'tr-json-str',
          title: 'Validation Failed',
        }),
      });

      const extracted = extractProblemDetails(rawHttpError);
      expect(extracted).not.toBeNull();
      expect(isProblemDetails(extracted)).toBe(true);
      if (isProblemDetails(extracted)) {
        expect(extracted.errorCode).toBe('Common.ValidationFailed');
        expect(extracted.traceId).toBe('tr-json-str');
      }
    });
  });

  describe('isTargetApiUrl (5 Origin Matrix Cases & Edge Cases)', () => {
    it('Case 1: Dev absolute API -> true (matches origin and /api/ prefix)', () => {
      const result = isTargetApiUrl(
        'https://localhost:54021/api/account/me',
        'https://localhost:54021',
        'http://localhost:4200',
      );
      expect(result).toBe(true);
    });

    it('Case 2: Dev relative URL to FE -> false (origin mismatch with separate API base)', () => {
      const result = isTargetApiUrl(
        '/api/account/me',
        'https://localhost:54021',
        'http://localhost:4200',
      );
      expect(result).toBe(false);
    });

    it('Case 3: Production same-origin (empty apiBaseUrl) -> true', () => {
      const result = isTargetApiUrl('/api/account/me', '', 'https://app.hqscare.com');
      expect(result).toBe(true);
    });

    it('Case 4: Asset or i18n URL -> false (does not match /api prefix)', () => {
      const r1 = isTargetApiUrl('/i18n/vi.json', '', 'https://app.hqscare.com');
      expect(r1).toBe(false);

      const r2 = isTargetApiUrl(
        'https://localhost:54021/assets/logo.png',
        'https://localhost:54021',
        'http://localhost:4200',
      );
      expect(r2).toBe(false);
    });

    it('Case 5: Fake host prefix attack -> false (origin does not match)', () => {
      const result = isTargetApiUrl(
        'https://localhost:54021.attacker.com/api/account/me',
        'https://localhost:54021',
        'http://localhost:4200',
      );
      expect(result).toBe(false);
    });

    it('should return false for malformed URLs safely without throwing', () => {
      expect(isTargetApiUrl('https://[invalid-url', '', 'http://localhost:4200')).toBe(false);
    });

    it('should handle exact /api pathname match and trailing slash', () => {
      expect(
        isTargetApiUrl(
          'https://localhost:54021/api',
          'https://localhost:54021',
          'http://localhost:4200',
        ),
      ).toBe(true);
      expect(
        isTargetApiUrl(
          'https://localhost:54021/api/',
          'https://localhost:54021',
          'http://localhost:4200',
        ),
      ).toBe(true);
      expect(
        isTargetApiUrl(
          'https://localhost:54021/apiv2',
          'https://localhost:54021',
          'http://localhost:4200',
        ),
      ).toBe(false);
    });
  });

  describe('parseRetryAfterHeader (0 <= seconds <= 300)', () => {
    it('should parse 0 seconds successfully', () => {
      expect(parseRetryAfterHeader('0')).toBe(0);
      expect(parseRetryAfterHeader(' 0 ')).toBe(0);
    });

    it('should parse valid seconds within range (0 to 300)', () => {
      expect(parseRetryAfterHeader('60')).toBe(60);
      expect(parseRetryAfterHeader('300')).toBe(300);
      expect(parseRetryAfterHeader('1')).toBe(1);
    });

    it('should return null for values exceeding 300 seconds', () => {
      expect(parseRetryAfterHeader('301')).toBeNull();
      expect(parseRetryAfterHeader('1000')).toBeNull();
    });

    it('should return null for negative values', () => {
      expect(parseRetryAfterHeader('-1')).toBeNull();
      expect(parseRetryAfterHeader('-60')).toBeNull();
    });

    it('should return null for malformed or non-numeric header values', () => {
      expect(parseRetryAfterHeader('abc')).toBeNull();
      expect(parseRetryAfterHeader('120s')).toBeNull();
      expect(parseRetryAfterHeader('12.5')).toBeNull();
      expect(parseRetryAfterHeader(null)).toBeNull();
      expect(parseRetryAfterHeader(undefined)).toBeNull();
      expect(parseRetryAfterHeader('')).toBeNull();
      expect(parseRetryAfterHeader('   ')).toBeNull();
    });
  });

  describe('extractProblemDetails', () => {
    it('should extract ProblemDetails from HttpErrorResponse error body', () => {
      const httpError = new HttpErrorResponse({
        error: {
          errorCode: 'Auth.Unauthorized',
          title: 'Unauthorized',
          detail: 'Token expired',
          status: 401,
          traceId: 'trace-123',
          validationErrors: [{ field: 'email', code: 'Required', message: 'Email required' }],
        },
        status: 401,
        statusText: 'Unauthorized',
      });

      const problem = extractProblemDetails(httpError);
      expect(problem).not.toBeNull();
      expect(problem?.errorCode).toBe('Auth.Unauthorized');
      expect(problem?.status).toBe(401);
      expect(problem?.traceId).toBe('trace-123');
      expect(problem?.validationErrors).toEqual([
        { field: 'email', code: 'Required', message: 'Email required' },
      ]);
    });

    it('should extract ProblemDetails from plain object candidate', () => {
      const candidate: ProblemDetails = {
        title: 'Bad Request',
        status: 400,
        errors: {
          email: ['Invalid format'],
        },
      };

      const problem = extractProblemDetails(candidate);
      expect(problem).not.toBeNull();
      expect(problem?.status).toBe(400);
      expect(problem?.errors).toEqual({
        email: ['Invalid format'],
      });
    });

    it('should return null for non-object or unparseable errors', () => {
      expect(extractProblemDetails(null)).toBeNull();
      expect(extractProblemDetails(undefined)).toBeNull();
      expect(extractProblemDetails('Some string error')).toBeNull();
      expect(extractProblemDetails(123)).toBeNull();

      const rawHttpError = new HttpErrorResponse({
        error: 'Plain text 500 server error',
        status: 500,
      });
      expect(extractProblemDetails(rawHttpError)).toBeNull();
    });
  });

  describe('extractValidationErrors', () => {
    it('should prioritize validationErrors array from problem details', () => {
      const problem: ProblemDetails = {
        validationErrors: [{ field: 'fullName', message: 'Name too short' }],
        errors: {
          fullName: ['Ignored fallback'],
        },
      };

      const errors = extractValidationErrors(problem);
      expect(errors).toEqual([{ field: 'fullName', message: 'Name too short' }]);
    });

    it('should map errors dictionary when validationErrors is missing', () => {
      const problem: ProblemDetails = {
        errors: {
          email: ['Email is invalid', 'Email already taken'],
          password: ['Password is too weak'],
        },
      };

      const errors = extractValidationErrors(problem);
      expect(errors).toHaveLength(3);
      expect(errors[0]).toEqual({ field: 'email', message: 'Email is invalid' });
      expect(errors[1]).toEqual({ field: 'email', message: 'Email already taken' });
      expect(errors[2]).toEqual({ field: 'password', message: 'Password is too weak' });
    });

    it('should return empty array if problem is null or has no errors', () => {
      expect(extractValidationErrors(null)).toEqual([]);
      expect(extractValidationErrors({})).toEqual([]);
    });
  });

  describe('withTimeout', () => {
    it('should resolve value when promise completes before timeout', async () => {
      const fastPromise = Promise.resolve('fast-result');
      const result = await withTimeout(fastPromise, 1000);
      expect(result).toBe('fast-result');
    });

    it('should reject with HttpTimeoutError when operation exceeds timeout', async () => {
      const slowPromise = new Promise<string>((resolve) => {
        setTimeout(() => resolve('slow-result'), 100);
      });

      await expect(withTimeout(slowPromise, 10)).rejects.toThrow(HttpTimeoutError);
    });

    it('should reject with original error if promise rejects before timeout', async () => {
      const rejectedPromise = Promise.reject(new Error('Custom operation failed'));
      await expect(withTimeout(rejectedPromise, 1000)).rejects.toThrow('Custom operation failed');
    });
  });

  describe('resolveErrorMessage & translateValidationErrorMessage', () => {
    let translate: TranslateService;

    const MOCK_TRANSLATIONS = {
      'Username or password is incorrect.': 'Tên đăng nhập hoặc mật khẩu không đúng.',
      'You do not have permission to perform this action.': 'Bạn không có quyền truy cập.',
      'Internal server error. Please try again later.': 'Lỗi máy chủ.',
      'Could not connect to server. Please check your network connection.':
        'Không thể kết nối máy chủ.',
      'An unexpected error occurred.': 'Lỗi không xác định.',
      'Submitted data is invalid.': 'Dữ liệu không hợp lệ.',
      'Failed to allocate a unique zone code. Please try saving again.':
        'Không thể cấp phát mã phân vùng duy nhất. Vui lòng thử lưu lại.',
      ' (Trace ID: {{traceId}})': ' (Mã vết: {{traceId}})',
      'Password is required.': 'Mật khẩu là bắt buộc.',
    };

    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [provideTranslateService()],
      });
      translate = TestBed.inject(TranslateService);
      translate.setTranslation('vi', MOCK_TRANSLATIONS);
      translate.use('vi');
    });

    afterEach(() => {
      TestBed.resetTestingModule();
    });

    describe('resolveErrorMessage', () => {
      it('should return translated message by problem.errorCode when dictionary has it', () => {
        const problem: ProblemDetails = { errorCode: 'User.InvalidCredentials' };
        expect(resolveErrorMessage(problem, 400, translate)).toBe(
          'Tên đăng nhập hoặc mật khẩu không đúng.',
        );
      });

      it('should return translated message for Zone.ZoneCodeAllocationFailed without rendering traceId', () => {
        const problem: ProblemDetails = {
          errorCode: 'Zone.ZoneCodeAllocationFailed',
          traceId: 'tr-alloc-1',
        };
        expect(resolveErrorMessage(problem, 409, translate)).toBe(
          'Không thể cấp phát mã phân vùng duy nhất. Vui lòng thử lưu lại.',
        );
      });

      it.each([
        ['This value is too long.', ['InputProduct.Category.TooLong', 'Variety.Name.TooLong']],
        [
          'Enter a positive quantity with at most four decimal places.',
          ['OutputCommitment.QuantityMustBePositive', 'InputDemand.RequestedQuantity.OutOfRange'],
        ],
        [
          'Enter a reason of at most 500 characters.',
          ['OutputContract.Reason.Required', 'DeliveryLot.Reason.TooLong'],
        ],
        [
          'Invalid list filters. Reset the filters and try again.',
          ['Common.PageNumber.OutOfRange', 'MemberOrchard.Status.InvalidValue'],
        ],
        [
          'Reload the record before saving again.',
          ['User.RowVersion.Required', 'Variety.RowVersion.InvalidFormat'],
        ],
        ['This name is already in use.', ['FruitType.NameAlreadyExists', 'Zone.NameAlreadyExists']],
        [
          'Enter a reason with at most 500 characters.',
          ['InputDemand.Reason.Required', 'InputCampaign.Reason.TooLong'],
        ],
        [
          'Enter a nonnegative quantity with at most four decimal places.',
          [
            'ContractAllocation.NegativeAllocatedQuantity',
            'InputDemand.AllocatedQuantity.OutOfRange',
          ],
        ],
        ['Requested resource not found.', ['FruitType.NotFound', 'Variety.NotFound']],
        [
          'This code is already in use.',
          ['FruitType.CodeAlreadyExists', 'Variety.CodeAlreadyExists'],
        ],
        [
          'Your account is not linked to any member orchard yet. Please contact the cooperative.',
          ['Dashboard.OrchardNotFound', 'MemberOrchard.NotFoundForOwner'],
        ],
        [
          'Choose both deadlines; the response deadline cannot be after the delivery deadline.',
          [
            'SupplyRequestItem.ResponseDeadlineExceedsDelivery',
            'SupplyRequestItem.ResponseDeadline.ExceedsDelivery',
          ],
        ],
        [
          'Complete the required evidence fields and check their values.',
          ['PhiEvidence.InvalidContent', 'PhiEvidence.Content.Invalid'],
        ],
        [
          'Nothing was changed. Edit at least one value before saving.',
          ['OrchardSupplyRequest.NoChanges', 'DeliveryLot.NoChanges'],
        ],
        [
          'Care task version token is invalid. Reload the latest data.',
          ['CareTask.RowVersion.Invalid', 'CareTask.RowVersion.InvalidFormat'],
        ],
        [
          'The reviewed version is invalid. Reload the current state.',
          [
            'InputDemand.ExpectedVersion.InvalidFormat',
            'InputCampaign.ExpectedVersion.InvalidFormat',
          ],
        ],
        [
          'An attached document changed or expired. Attach it again.',
          ['OutputContract.UploadRowVersions.InvalidValue', 'Attachment.UploadConflict'],
        ],
        [
          'The expiry date cannot be before the signing date.',
          ['OutputContract.ExpiryDatePrecedesSigning', 'OutputContract.ExpiryDate.PrecedesSigning'],
        ],
        [
          'Registration must start on or before its deadline.',
          [
            'InputCampaign.RegistrationStartDate.OutOfRange',
            'InputCampaign.InvalidRegistrationPeriod',
          ],
        ],
        [
          'Attach at least one final delivery receipt.',
          [
            'OutputContract.FinalHandoverDocumentRequired',
            'OutputContract.FinalUploadIds.Required',
          ],
        ],
        [
          'Select between one and 100 allocation rows.',
          ['InputCampaign.Allocations.OutOfRange', 'InputCampaign.Allocations.Required'],
        ],
        [
          'The total harvested quantity is too large.',
          [
            'HarvestRecord.EnteredQuantityExceedsAllowedRange',
            'HarvestRecord.NormalizedQuantityOverflow',
          ],
        ],
        [
          'Select each active demand only once.',
          ['InputCampaign.Allocations.Duplicate', 'InputCampaign.Allocations.InvalidValue'],
        ],
        [
          'Use at most 4 decimal places.',
          [
            'HarvestRecord.DiscardedQuantityScaleExceeded',
            'HarvestRecord.EnteredQuantityScaleExceeded',
          ],
        ],
      ] satisfies readonly (readonly [string, readonly string[]])[])(
        'preserves shared message resolution: %s',
        (message, codes) => {
          const localized = 'Thông báo kiểm thử';
          translate.setTranslation('vi', { [message]: localized }, true);
          for (const errorCode of codes) {
            expect(resolveErrorMessage({ errorCode }, 400, translate), errorCode).toBe(localized);
          }
        },
      );

      it('should fallback to HTTP status message when errorCode is missing in dictionary or undefined', () => {
        const problem: ProblemDetails = { errorCode: 'Unknown.ErrorCode' };
        expect(resolveErrorMessage(problem, 403, translate)).toBe('Bạn không có quyền truy cập.');
      });

      it('should fallback to network error message when status is 0', () => {
        expect(resolveErrorMessage(null, 0, translate)).toBe('Không thể kết nối máy chủ.');
      });

      it('should fallback to unexpected error message when status is unknown and errorCode is missing', () => {
        expect(resolveErrorMessage(null, 999, translate)).toBe('Lỗi không xác định.');
      });

      it('uses the safe default key when the unexpected-error translation resolves to null', () => {
        const instant = vi.spyOn(translate, 'instant').mockReturnValue(null);
        try {
          expect(
            resolveErrorMessage(
              { detail: 'RAW SERVER DETAIL', traceId: 'TRACE SENTINEL' },
              999,
              translate,
            ),
          ).toBe('An unexpected error occurred.');
          expect(instant).toHaveBeenCalledWith('An unexpected error occurred.');
        } finally {
          instant.mockRestore();
        }
      });

      it('omits diagnostic traceId from the translated message', () => {
        const problem: ProblemDetails = {
          errorCode: 'User.InvalidCredentials',
          traceId: 'tr-456',
        };
        expect(resolveErrorMessage(problem, 400, translate)).toBe(
          'Tên đăng nhập hoặc mật khẩu không đúng.',
        );
      });

      it('should return empty string when translate service is null or undefined', () => {
        expect(resolveErrorMessage(null, 500, null)).toBe('');
        expect(resolveErrorMessage(null, 500, undefined)).toBe('');
      });

      it('should safely handle Object prototype property names in errorCode (e.g. toString, constructor) without throwing TypeError', () => {
        const problem1: ProblemDetails = { errorCode: 'toString' };
        expect(() => resolveErrorMessage(problem1, 403, translate)).not.toThrow();
        expect(resolveErrorMessage(problem1, 403, translate)).toBe('Bạn không có quyền truy cập.');

        const problem2: ProblemDetails = { errorCode: 'constructor' };
        expect(() => resolveErrorMessage(problem2, 500, translate)).not.toThrow();
        expect(resolveErrorMessage(problem2, 500, translate)).toBe('Lỗi máy chủ.');

        const problem3: ProblemDetails = { errorCode: 'valueOf' };
        expect(resolveErrorMessage(problem3, 999, translate)).toBe('Lỗi không xác định.');
      });
    });

    describe('translateValidationErrorMessage', () => {
      it('should return translated message by validation error code', () => {
        expect(translateValidationErrorMessage({ code: 'User.Password.Required' }, translate)).toBe(
          'Mật khẩu là bắt buộc.',
        );
      });

      it('should fallback to Common.ValidationFailed when code is missing in mapping', () => {
        expect(translateValidationErrorMessage({ code: 'validation.UnknownCode' }, translate)).toBe(
          'Dữ liệu không hợp lệ.',
        );
      });

      it('should safely handle Object prototype property names in validation error code without throwing TypeError', () => {
        expect(() =>
          translateValidationErrorMessage({ code: 'constructor' }, translate),
        ).not.toThrow();
        expect(translateValidationErrorMessage({ code: 'constructor' }, translate)).toBe(
          'Dữ liệu không hợp lệ.',
        );

        expect(() =>
          translateValidationErrorMessage({ code: 'toString' }, translate),
        ).not.toThrow();
        expect(translateValidationErrorMessage({ code: 'toString' }, translate)).toBe(
          'Dữ liệu không hợp lệ.',
        );
      });

      it('should fallback to English text key when translate dictionary is empty', () => {
        const emptyTranslate = TestBed.inject(TranslateService);
        emptyTranslate.setTranslation('vi', {});
        emptyTranslate.use('vi');
        expect(translateValidationErrorMessage({ code: 'any' }, emptyTranslate)).toBe(
          'Submitted data is invalid.',
        );
      });

      it('should return empty string when translate service is null or undefined', () => {
        expect(translateValidationErrorMessage({ code: 'User.Password.Required' }, null)).toBe('');
      });
    });
  });
});

describe('Identifier validation with shipped translation catalogs', () => {
  it('uses actual Vietnamese keys and English fallback without falling back to cached Vietnamese', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
      ],
    });
    const translate = TestBed.inject(TranslateService);
    const viCatalog: unknown = JSON.parse(
      require('fs').readFileSync('public/i18n/vi.json', 'utf8'),
    );
    const enCatalog: unknown = JSON.parse(
      require('fs').readFileSync('public/i18n/en.json', 'utf8'),
    );
    if (
      !viCatalog ||
      typeof viCatalog !== 'object' ||
      Array.isArray(viCatalog) ||
      !enCatalog ||
      typeof enCatalog !== 'object' ||
      Array.isArray(enCatalog)
    )
      throw new Error('Invalid translation resource');
    const viText: Record<string, string> = {},
      enText: Record<string, string> = {};
    for (const [key, value] of Object.entries(viCatalog)) {
      if (typeof value === 'string') viText[key] = value;
    }
    for (const [key, value] of Object.entries(enCatalog)) {
      if (typeof value === 'string') enText[key] = value;
    }
    translate.setTranslation('vi', viText);
    translate.setTranslation('en', enText);
    await firstValueFrom(translate.use('vi'));
    expect(translate.instant('Username or email')).toBe('Tên đăng nhập hoặc email');
    expect(translate.instant('Enter username or email')).toBe('Nhập tên đăng nhập hoặc email');
    expect(
      translateValidationErrorMessage(
        { field: 'identifier', code: 'User.Identifier.Required' },
        translate,
      ),
    ).toBe('Vui lòng nhập tên đăng nhập hoặc email.');
    expect(
      translateValidationErrorMessage(
        { field: 'identifier', code: 'User.Identifier.TooShort' },
        translate,
      ),
    ).toBe('Tên đăng nhập hoặc email quá ngắn.');
    expect(
      translateValidationErrorMessage(
        { field: 'identifier', code: 'User.Identifier.TooLong' },
        translate,
      ),
    ).toBe('Tên đăng nhập hoặc email quá dài.');
    expect(
      translateValidationErrorMessage(
        { field: 'identifier', code: 'User.Identifier.InvalidFormat' },
        translate,
      ),
    ).toBe('Nhập tên đăng nhập hoặc địa chỉ email hợp lệ.');
    await firstValueFrom(translate.use('en'));
    expect(translate.instant('Username or email')).toBe('Username or email');
    expect(
      translateValidationErrorMessage(
        { field: 'identifier', code: 'User.Identifier.InvalidFormat' },
        translate,
      ),
    ).toBe('Enter a valid username or email address.');
    TestBed.resetTestingModule();
  });

  it('maps every non-400 OpenAPI root error code cleanly in BACKEND_ERROR_MESSAGES and vi.json', async () => {
    const openapiRaw: unknown = JSON.parse(
      require('fs').readFileSync('openapi/openapi.json', 'utf8'),
    );
    const viRaw: unknown = JSON.parse(require('fs').readFileSync('public/i18n/vi.json', 'utf8'));
    expect(openapiRaw && typeof openapiRaw === 'object' && !Array.isArray(openapiRaw)).toBe(true);
    expect(viRaw && typeof viRaw === 'object' && !Array.isArray(viRaw)).toBe(true);
    if (
      !openapiRaw ||
      typeof openapiRaw !== 'object' ||
      Array.isArray(openapiRaw) ||
      !viRaw ||
      typeof viRaw !== 'object' ||
      Array.isArray(viRaw)
    ) {
      throw new Error('Failed to parse OpenAPI schema or vi.json catalog');
    }

    const catalogRaw = Reflect.get(openapiRaw, 'x-error-catalog');
    const codesRaw =
      catalogRaw && typeof catalogRaw === 'object' ? Reflect.get(catalogRaw, 'codes') : null;
    expect(codesRaw && typeof codesRaw === 'object').toBe(true);
    if (!codesRaw || typeof codesRaw !== 'object') {
      throw new Error('Missing x-error-catalog.codes');
    }

    const rootSet = new Set<string>(Object.values(ROOT_ERROR_CODES));
    const missingNon400: string[] = [];
    for (const meta of Object.values(codesRaw)) {
      if (!meta || typeof meta !== 'object') continue;
      const code = Reflect.get(meta, 'code');
      const status = Reflect.get(meta, 'defaultHttpStatus');
      if (
        typeof code === 'string' &&
        rootSet.has(code) &&
        typeof status === 'number' &&
        status !== 400
      ) {
        const key = BACKEND_ERROR_MESSAGES[code];
        if (typeof key !== 'string' || key.length === 0) {
          missingNon400.push(code);
        }
      }
    }
    expect(missingNon400).toEqual([]);

    const missingViKeys: string[] = [];
    for (const [code, msgKey] of Object.entries(BACKEND_ERROR_MESSAGES)) {
      if (typeof msgKey !== 'string') {
        missingViKeys.push(`${code} -> undefined`);
        continue;
      }
      const translated = Reflect.get(viRaw, msgKey);
      if (typeof translated !== 'string' || translated.trim().length === 0) {
        missingViKeys.push(`${code} -> ${msgKey}`);
      }
    }
    expect(missingViKeys).toEqual([]);

    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
      ],
    });
    const translate = TestBed.inject(TranslateService);
    const viText: Record<string, string> = {};
    for (const [k, v] of Object.entries(viRaw)) {
      if (typeof v === 'string') viText[k] = v;
    }
    translate.setTranslation('vi', viText);
    await firstValueFrom(translate.use('vi'));

    const zoneDeleteKey = BACKEND_ERROR_MESSAGES[API_ERROR_CODES.Zone_CannotDeleteWithRows];
    expect(typeof zoneDeleteKey).toBe('string');
    if (typeof zoneDeleteKey === 'string') {
      expect(
        resolveErrorMessage(
          { errorCode: API_ERROR_CODES.Zone_CannotDeleteWithRows },
          409,
          translate,
        ),
      ).toBe(viText[zoneDeleteKey]);
    }

    const notFoundOwnerKey = BACKEND_ERROR_MESSAGES[API_ERROR_CODES.MemberOrchard_NotFoundForOwner];
    expect(typeof notFoundOwnerKey).toBe('string');
    if (typeof notFoundOwnerKey === 'string') {
      expect(
        resolveErrorMessage(
          { errorCode: API_ERROR_CODES.MemberOrchard_NotFoundForOwner },
          404,
          translate,
        ),
      ).toBe(viText[notFoundOwnerKey]);
    }

    const tempPwdProblem: ProblemDetails = {
      status: 403,
      errorCode: 'Auth.Forbidden',
      detail: PASSWORD_CHANGE_REQUIRED_DETAIL_SENTINEL,
    };
    const plainForbiddenProblem: ProblemDetails = {
      status: 403,
      errorCode: 'Auth.Forbidden',
      detail: 'Insufficient permissions.',
    };
    expect(isPasswordChangeRequiredProblem(tempPwdProblem, 403)).toBe(true);
    expect(isPasswordChangeRequiredProblem(plainForbiddenProblem, 403)).toBe(false);
    expect(resolveErrorMessage(tempPwdProblem, 403, translate)).toBe(
      viText[PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY],
    );
    const forbiddenKey = BACKEND_ERROR_MESSAGES['Auth.Forbidden'];
    expect(typeof forbiddenKey).toBe('string');
    if (typeof forbiddenKey === 'string') {
      expect(resolveErrorMessage(plainForbiddenProblem, 403, translate)).toBe(viText[forbiddenKey]);
    }
    TestBed.resetTestingModule();
  });
});
