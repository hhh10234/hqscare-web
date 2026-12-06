import { AuthService } from '@core/auth/auth.service';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { dirtyNavigationGuard, HasUnsavedChanges } from './dirty-navigation.guard';

describe('dirtyNavigationGuard', () => {
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { sessionState: () => 'authenticated' } }],
    });
    router = TestBed.inject(Router);
    vi.restoreAllMocks();
  });

  const getDummyRoute = (): ActivatedRouteSnapshot => new ActivatedRouteSnapshot();
  const getDummyState = (): RouterStateSnapshot => router.routerState.snapshot;

  it('should allow navigation when component does not implement HasUnsavedChanges', () => {
    const invalidComponent = { someOtherMethod: () => true };
    const result = TestBed.runInInjectionContext(() =>
      dirtyNavigationGuard(invalidComponent, getDummyRoute(), getDummyState(), getDummyState()),
    );
    expect(result).toBe(true);
  });

  it('should allow navigation immediately when component is pristine (hasUnsavedChanges returns false)', () => {
    const pristineComponent: HasUnsavedChanges = {
      hasUnsavedChanges: () => false,
    };

    const confirmSpy = vi.spyOn(window, 'confirm');
    const result = TestBed.runInInjectionContext(() =>
      dirtyNavigationGuard(pristineComponent, getDummyRoute(), getDummyState(), getDummyState()),
    );

    expect(result).toBe(true);
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('should invoke confirmDiscardChanges when component provides it and component is dirty', async () => {
    const dirtyComponentWithCustomConfirm: HasUnsavedChanges = {
      hasUnsavedChanges: () => true,
      confirmDiscardChanges: vi.fn().mockResolvedValue(true),
    };

    const result = await TestBed.runInInjectionContext(() =>
      dirtyNavigationGuard(
        dirtyComponentWithCustomConfirm,
        getDummyRoute(),
        getDummyState(),
        getDummyState(),
      ),
    );

    expect(dirtyComponentWithCustomConfirm.confirmDiscardChanges).toHaveBeenCalled();
    expect(result).toBe(true);
  });

  it('should block navigation when custom confirmDiscardChanges resolves to false', async () => {
    const dirtyComponentCancelled: HasUnsavedChanges = {
      hasUnsavedChanges: () => true,
      confirmDiscardChanges: vi.fn().mockResolvedValue(false),
    };

    const result = await TestBed.runInInjectionContext(() =>
      dirtyNavigationGuard(
        dirtyComponentCancelled,
        getDummyRoute(),
        getDummyState(),
        getDummyState(),
      ),
    );

    expect(dirtyComponentCancelled.confirmDiscardChanges).toHaveBeenCalled();
    expect(result).toBe(false);
  });

  it('should fallback to window.confirm when confirmDiscardChanges is omitted and allow if confirmed', () => {
    const dirtyComponentDefaultConfirm: HasUnsavedChanges = {
      hasUnsavedChanges: () => true,
    };

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const result = TestBed.runInInjectionContext(() =>
      dirtyNavigationGuard(
        dirtyComponentDefaultConfirm,
        getDummyRoute(),
        getDummyState(),
        getDummyState(),
      ),
    );

    expect(confirmSpy).toHaveBeenCalled();
    expect(result).toBe(true);
  });

  it('should fallback to window.confirm when confirmDiscardChanges is omitted and block if cancelled', () => {
    const dirtyComponentDefaultConfirm: HasUnsavedChanges = {
      hasUnsavedChanges: () => true,
    };

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const result = TestBed.runInInjectionContext(() =>
      dirtyNavigationGuard(
        dirtyComponentDefaultConfirm,
        getDummyRoute(),
        getDummyState(),
        getDummyState(),
      ),
    );

    expect(confirmSpy).toHaveBeenCalled();
    expect(result).toBe(false);
  });
});
