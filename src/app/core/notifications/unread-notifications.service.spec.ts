import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Api } from '@api/api';
import { AuthService } from '@core/auth/auth.service';
import { UnreadNotificationsService } from './unread-notifications.service';

@Component({ template: '' })
class Page {}

describe('UnreadNotificationsService', () => {
  const invoke = vi.fn();
  const sessionState = signal('authenticated');
  const sessionEpoch = signal(1);
  const currentRole = signal<string | null>('OrchardOwner');

  beforeEach(() => {
    invoke.mockReset().mockResolvedValue({ items: [], metadata: { totalCount: 3 } });
    sessionState.set('authenticated');
    sessionEpoch.set(1);
    currentRole.set('OrchardOwner');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: Page }]),
        { provide: Api, useValue: { invoke } },
        { provide: AuthService, useValue: { sessionState, sessionEpoch, currentRole } },
      ],
    });
  });

  /**
   * Opens an address and waits for the count that follows.
   * @param url - Address to open.
   * @returns {Promise<number>} The count the menu shows.
   */
  async function open(url: string): Promise<number> {
    await TestBed.inject(Router).navigateByUrl(url);
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
    return TestBed.inject(UnreadNotificationsService).count();
  }

  it('asks again on another page, not when only the filters in the address change', async () => {
    TestBed.inject(UnreadNotificationsService);
    expect(await open('/supplies')).toBe(3);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke.mock.calls[0][1]).toEqual({ pageNumber: 1, pageSize: 1, isRead: false });
    await open('/supplies?PageNumber=2');
    expect(invoke).toHaveBeenCalledTimes(1);
    invoke.mockResolvedValue({ items: [], metadata: { totalCount: 5 } });
    expect(await open('/harvests')).toBe(5);
  });

  it('shows nothing and asks nothing while signed out', async () => {
    sessionState.set('anonymous');
    currentRole.set(null);
    TestBed.inject(UnreadNotificationsService);
    expect(await open('/login')).toBe(0);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('forgets the count of the previous account', async () => {
    TestBed.inject(UnreadNotificationsService);
    await open('/supplies');
    invoke.mockReturnValue(new Promise(() => undefined));
    sessionEpoch.set(2);
    expect(TestBed.inject(UnreadNotificationsService).count()).toBe(0);
  });

  it('keeps the last count when the server does not answer', async () => {
    TestBed.inject(UnreadNotificationsService);
    await open('/supplies');
    invoke.mockRejectedValue(new Error('offline'));
    expect(await open('/harvests')).toBe(3);
  });

  it('takes the count the inbox has just read', () => {
    const service = TestBed.inject(UnreadNotificationsService);
    service.show(7);
    expect(service.count()).toBe(7);
  });
});
