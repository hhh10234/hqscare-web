import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@core/auth/auth.service';
import { TokenStorageService } from '@core/auth/token-storage.service';
import {
  WORKER_PORTAL_BEARER_TOKEN,
  WORKER_PORTAL_REQUIRED_SCHEME,
} from '@core/constants/http-context.constants';
import { LanguageService } from '@core/i18n/language.service';
import { ThemeService } from '@core/theme/theme.service';
import { environment } from '@env/environment';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { appConfig } from '@app/app.config';
import { WorkerPortalAuthIsolationError } from './utils/http-url.util';

describe('Worker Portal full appConfig interceptor chain', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let tokenStorage: TokenStorageService;
  let authServiceMock: {
    currentEpoch: number;
    bootstrap: ReturnType<typeof vi.fn>;
    refreshToken: ReturnType<typeof vi.fn>;
    logout: ReturnType<typeof vi.fn>;
  };
  let messageServiceMock: {
    add: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    authServiceMock = {
      currentEpoch: 7,
      bootstrap: vi.fn().mockResolvedValue(undefined),
      refreshToken: vi.fn(),
      logout: vi.fn().mockResolvedValue(undefined),
    };
    messageServiceMock = {
      add: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        provideHttpClientTesting(),
        { provide: AuthService, useValue: authServiceMock },
        { provide: MessageService, useValue: messageServiceMock },
        {
          provide: LanguageService,
          useValue: {
            init: vi.fn(),
            currentLang: () => 'vi',
            settlementState: () => ({ status: 'settled' }),
            waitForActiveSettlement$: () => of({ status: 'settled' }),
          },
        },
        {
          provide: ThemeService,
          useValue: { init: vi.fn() },
        },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
    tokenStorage = TestBed.inject(TokenStorageService);
    tokenStorage.setSharedEpoch(7);
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.clear();
  });

  it('sends ZERO Authorization header on bootstrap and keeps User authenticated after Worker 401 across error -> refresh -> bearer', () => {
    tokenStorage.setAccessToken('owner-user-access-token');

    const bootstrapUrl = `${environment.apiBaseUrl}/api/worker-portal/bootstrap`;
    const bootstrapCtx = new HttpContext().set(WORKER_PORTAL_REQUIRED_SCHEME, 'bootstrap');
    http
      .post(bootstrapUrl, { invitationToken: 'raw-token' }, { context: bootstrapCtx })
      .subscribe();

    const reqBootstrap = httpTesting.expectOne(bootstrapUrl);
    expect(reqBootstrap.request.headers.has('Authorization')).toBe(false);
    reqBootstrap.flush({
      accessToken: 'join-jwt',
      tokenType: 'Bearer',
      expiresAt: '2026-11-28T00:00:00Z',
      admissionReceiptId: 'rec-1',
    });

    const taskDetailUrl = `${environment.apiBaseUrl}/api/worker-portal/tasks/task-1`;
    const taskCtx = new HttpContext()
      .set(WORKER_PORTAL_REQUIRED_SCHEME, 'WorkerTask')
      .set(WORKER_PORTAL_BEARER_TOKEN, 'worker-task-jwt');
    let caughtError: unknown = null;

    http.get(taskDetailUrl, { context: taskCtx }).subscribe({
      error: (err: unknown) => {
        caughtError = err;
      },
    });

    const reqTask = httpTesting.expectOne(taskDetailUrl);
    expect(reqTask.request.headers.get('Authorization')).toBe('Bearer worker-task-jwt');
    reqTask.flush(
      { errorCode: 'WorkerPortal.CredentialRejected', status: 401 },
      { status: 401, statusText: 'Unauthorized' },
    );

    expect(caughtError).toBeInstanceOf(HttpErrorResponse);
    expect(authServiceMock.refreshToken).not.toHaveBeenCalled();
    expect(authServiceMock.logout).not.toHaveBeenCalled();
    expect(messageServiceMock.add).not.toHaveBeenCalled();
    expect(tokenStorage.accessToken()).toBe('owner-user-access-token');
  });

  it('blocks scheme-mismatched Worker Portal call before network dispatch in real interceptor stack', () => {
    tokenStorage.setAccessToken('owner-user-access-token');
    const url = `${environment.apiBaseUrl}/api/worker-portal/tasks/task-1`;
    const wrongSchemeCtx = new HttpContext()
      .set(WORKER_PORTAL_REQUIRED_SCHEME, 'WorkerJoin')
      .set(WORKER_PORTAL_BEARER_TOKEN, 'worker-join-jwt');

    let caughtError: unknown = null;
    http.get(url, { context: wrongSchemeCtx }).subscribe({
      error: (err: unknown) => {
        caughtError = err;
      },
    });

    httpTesting.expectNone(url);
    expect(caughtError).toBeInstanceOf(WorkerPortalAuthIsolationError);
    expect(messageServiceMock.add).not.toHaveBeenCalled();
  });
});
