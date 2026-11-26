import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { expect } from 'vitest';
import type { NotificationError } from '@app/features/monitoring/models/notification-error.model';
import type { DetailState } from '@app/features/monitoring/models/notification-open.model';
import type { ResolvedSafeBranch } from '@app/features/monitoring/utils/notification-safe-branch.util';
import { NotificationDetailDrawer } from '../notification-detail-drawer';

export interface FsModule {
  readFileSync: (path: string, encoding: string) => string;
}

export interface PathModule {
  resolve: (...paths: string[]) => string;
}

export interface NodeRequire {
  (id: 'fs'): FsModule;
  (id: 'path'): PathModule;
}

export interface ObserveCallRecord {
  target: Node;
  options?: MutationObserverInit;
  isEffectiveVisible: boolean;
  hasValidOwnedRefs: boolean;
  currentOverlayState: 'closed' | 'open' | 'closing';
  cachedContainerRef: HTMLElement | null;
  cachedMaskRef: HTMLElement | null;
}

declare const require: NodeRequire;
declare const process: { cwd: () => string };

const fs = require('fs');
const path = require('path');

/**
 * Parses a JSON translation catalog from a repository-relative path into key-value pairs.
 *
 * @param relPath - Relative file path to the JSON catalog.
 * @returns Flattened key-value translation map.
 */
export function parseI18nCatalog(relPath: string): Record<string, string> {
  const fullPath = path.resolve(process.cwd(), relPath);
  const content = fs.readFileSync(fullPath, 'utf8');
  const parsed: unknown = JSON.parse(content);
  const result: Record<string, string> = {};
  if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string') {
        result[k] = v;
      }
    }
  }
  return result;
}

export const viCatalog = parseI18nCatalog('public/i18n/vi.json');
export const enCatalog = parseI18nCatalog('public/i18n/en.json');

export class TestMissingTranslationHandler implements MissingTranslationHandler {
  /**
   * Handles missing translation keys with optional interpolation parameter substitution.
   *
   * @param params - Missing translation context parameters.
   * @returns The interpolated or verbatim translation string.
   */
  handle(params: MissingTranslationHandlerParams): string {
    let result = params.key;
    if (params.interpolateParams) {
      for (const [k, v] of Object.entries(params.interpolateParams)) {
        result = result.replace(new RegExp(`{{\\s*${k}\\s*}}`, 'g'), String(v));
      }
    }
    return result;
  }
}

@Component({
  standalone: true,
  imports: [NotificationDetailDrawer],
  template: `
    <app-notification-detail-drawer
      [selectedId]="selectedId()"
      [detailState]="detailState()"
      [safeDetail]="safeDetail()"
      [openError]="openError()"
      [openLoading]="openLoading()"
      [closeCycle]="closeCycle()"
      (closeRequest)="onCloseRequest()"
      (retryRequest)="onRetryRequest()"
      (teardownComplete)="onTeardownComplete($event)"
    />
  `,
})
export class TestHostComponent {
  readonly selectedId = signal<string | null>(null);
  readonly detailState = signal<DetailState>('idle');
  readonly safeDetail = signal<ResolvedSafeBranch | null>(null);
  readonly openError = signal<NotificationError | null>(null);
  readonly openLoading = signal<boolean>(false);
  readonly closeCycle = signal<number>(0);

  closeRequestEmitted = false;
  retryRequestEmitted = false;
  lastTeardownCycle: number | null = null;
  teardownCallCount = 0;

  /**
   * Records receipt of a close request emitted by the drawer component under test.
   */
  onCloseRequest(): void {
    this.closeRequestEmitted = true;
  }

  /**
   * Records receipt of a retry request emitted by the drawer component under test.
   */
  onRetryRequest(): void {
    this.retryRequestEmitted = true;
  }

  /**
   * Records receipt of teardown completion event with associated close cycle sequence.
   *
   * @param event - Teardown event containing the armed close cycle.
   */
  onTeardownComplete(event: { closeCycle: number }): void {
    this.lastTeardownCycle = event.closeCycle;
    this.teardownCallCount++;
  }
}

export interface DrawerTestContext {
  fixture: ComponentFixture<TestHostComponent>;
  host: TestHostComponent;
  getDrawerInstance: () => NotificationDetailDrawer;
}

/**
 * Initializes and configures the TestHostComponent and NotificationDetailDrawer test environment.
 *
 * @returns Configured DrawerTestContext fixture and accessor.
 */
export async function setupDrawerTestContext(): Promise<DrawerTestContext> {
  await TestBed.configureTestingModule({
    imports: [TestHostComponent],
    providers: [
      provideTranslateService({
        missingTranslationHandler: {
          provide: MissingTranslationHandler,
          useClass: TestMissingTranslationHandler,
        },
      }),
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(TestHostComponent);
  const host = fixture.componentInstance;
  document.body.appendChild(fixture.nativeElement);

  const translateService = TestBed.inject(TranslateService);
  translateService.setTranslation('vi', viCatalog, true);
  translateService.setTranslation('en', enCatalog, true);
  translateService.use('en');

  fixture.detectChanges();

  function getDrawerInstance(): NotificationDetailDrawer {
    const drawerDebug = fixture.debugElement.query(By.directive(NotificationDetailDrawer));
    expect(drawerDebug).toBeTruthy();
    const instance = drawerDebug.componentInstance;
    expect(instance instanceof NotificationDetailDrawer).toBe(true);
    if (!(instance instanceof NotificationDetailDrawer)) {
      throw new Error('NotificationDetailDrawer instance expected');
    }
    return instance;
  }

  return { fixture, host, getDrawerInstance };
}

/**
 * Tears down DOM residue and resets TestBed after each test execution.
 *
 * @param ctx - Active test context to tear down.
 */
export function teardownDrawerTestContext(ctx: DrawerTestContext): void {
  ctx.fixture.nativeElement.remove();
  const stray = document.body.querySelectorAll(
    '[class*="app-notif-detail-drawer-container-"], [style*="--app-notif-detail-mask-id"]',
  );
  stray.forEach((el) => el.remove());
  TestBed.resetTestingModule();
}
