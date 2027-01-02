import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  OrchardOwnerResponse as OrchardOwnerDto,
  PaginatedListOfOrchardOwnerResponse as PaginatedListOfOrchardOwnerDto,
} from '@api/models';
import { AuthService } from '@core/auth/auth.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { OrchardEntry } from '@features/member-management/member-orchards/orchard-entry';
import { MemberOrchardsService } from '@features/member-management/member-orchards/services/member-orchards.service';
import { OrchardOwnersService } from '@features/member-management/orchard-owners/services/orchard-owners.service';
import { provideTranslateService } from '@ngx-translate/core';
import { MEMBER_ORCHARDS_APP_ROUTES } from './member-orchards.composition';

const ownerId = '22222222-2222-4222-8222-222222222222';
const owner: OrchardOwnerDto = {
  id: ownerId,
  username: 'owner_01',
  fullName: 'Example Owner',
  email: 'owner@example.com',
  emailVerified: true,
  phoneNumber: '0912345678',
  role: 'OrchardOwner',
  orchardId: null,
  orchardName: null,
  orchardAddress: null,
  isActive: true,
  effectiveStatus: 'Active',
  createdAt: '2026-11-24T00:00:00Z',
  rowVersion: 'version',
};
const available: PaginatedListOfOrchardOwnerDto = {
  items: [owner],
  metadata: {
    pageNumber: 1,
    pageSize: 20,
    totalCount: 1,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};

/**
 * Finds a button by its visible label within the given view.
 * @param root - Element containing the button.
 * @param label - Visible button text.
 * @returns {HTMLButtonElement} The matching button.
 */
function findButton(root: ParentNode, label: string): HTMLButtonElement {
  const button = [...root.querySelectorAll('button')].find(
    (candidate) => candidate.textContent?.trim() === label,
  );
  if (!button) throw new Error('Expected button ' + label);
  return button;
}

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class OtherPage {}

describe('Owner account creation within orchard registration', () => {
  const newId = '33333333-3333-4333-8333-333333333333';
  const newOwner = { ...owner, id: newId, username: 'owner_new', fullName: 'New Owner' };

  /**
   * Types a value into a native input wired to an Angular form.
   * @param root - Element containing the input.
   * @param id - Native input ID.
   * @param value - Text to enter.
   * @returns {HTMLInputElement} The edited input.
   */
  function enter(root: ParentNode, id: string, value: string): HTMLInputElement {
    const input = root.querySelector<HTMLInputElement>(id);
    if (!input) throw new Error('Expected native input ' + id);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return input;
  }

  it.each([true, false])(
    'opens OwnerCreate in place, preserves the orchard draft and uses the new owner only when eligible (%s)',
    async (eligible) => {
      const list = vi.fn<MemberOrchardsService['list']>().mockResolvedValue({
        items: [],
        metadata: { ...available.metadata, totalCount: 0, totalPages: 0 },
      });
      const owners = vi
        .fn<MemberOrchardsService['owners']>()
        .mockResolvedValueOnce(available)
        .mockResolvedValueOnce({
          metadata: { ...available.metadata, totalCount: 2 },
          items: [owner, { ...newOwner, isActive: eligible, orchardId: ownerId, orchardCount: 1 }],
        });
      const register = vi.fn<MemberOrchardsService['register']>().mockResolvedValue({
        address: 'Draft address',
        approximateArea: null,
        contactInformation: null,
        id: ownerId,
        orchardName: 'Garden draft',
        status: 'Active',
      });
      const create = vi
        .fn<OrchardOwnersService['create']>()
        .mockResolvedValue({ ...newOwner, orchardId: null });
      TestBed.configureTestingModule({
        providers: [
          provideRouter(MEMBER_ORCHARDS_APP_ROUTES),
          provideTranslateService({ lang: 'en' }),
          {
            provide: AuthService,
            useValue: {
              sessionState: () => 'authenticated',
              role: () => 'CooperativeRepresentative',
            },
          },
          { provide: MemberOrchardsService, useValue: { list, owners, register } },
          { provide: OrchardOwnersService, useValue: { create } },
        ],
      });
      const router = TestBed.inject(Router);
      const initialUrl = ROUTE_LINKS.orchards.router;
      const harness = await RouterTestingHarness.create(initialUrl);
      const root = harness.routeNativeElement;
      if (!root) throw new Error('Expected member orchards route');
      findButton(root, 'Register orchard').click();
      await vi.waitFor(() =>
        expect(root.querySelector('app-orchard-register form')).not.toBeNull(),
      );
      const form = root.querySelector('app-orchard-register form');
      if (!form) throw new Error('Expected registration form');
      const name = enter(form, '#orchardName', 'Garden draft');
      const address = enter(form, '#address', 'Draft address');
      const trigger = findButton(form, 'Create owner account');
      trigger.click();
      await vi.waitFor(() =>
        expect(document.querySelector('app-owner-create #owner-username')).not.toBeNull(),
      );
      const ownerForm = document.querySelector('app-owner-create form');
      if (!ownerForm) throw new Error('Expected embedded owner account form');
      expect(ownerForm.parentElement?.classList.contains('app-dialog-shell')).toBe(true);
      expect(form.hasAttribute('inert')).toBe(true);
      expect(router.url).toBe(initialUrl);
      expect(create).not.toHaveBeenCalled();
      expect(register).not.toHaveBeenCalled();
      const username = enter(ownerForm, '#owner-username', 'owner_new');
      username.focus();
      username.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await vi.waitFor(() => expect(ownerForm.hasAttribute('inert')).toBe(true));
      const discardDialog = [...document.querySelectorAll('[role="dialog"]')].find((dialog) =>
        dialog.textContent?.includes('Your draft is stored only on this page.'),
      );
      if (!discardDialog) throw new Error('Expected the nested discard prompt');
      findButton(discardDialog, 'Stay on page').click();
      await vi.waitFor(() => {
        expect(ownerForm.hasAttribute('inert')).toBe(false);
        expect(document.activeElement).toBe(username);
      });
      expect(username.value).toBe('owner_new');
      expect(form.hasAttribute('inert')).toBe(true);

      enter(ownerForm, '#owner-full-name', 'New Owner');
      enter(ownerForm, '#owner-email', 'new@example.test');
      enter(ownerForm, '#owner-phone', '0912345678');
      enter(ownerForm, '#owner-password', 'Temp#1234');
      const submitOwner = ownerForm.querySelector<HTMLButtonElement>('button[type="submit"]');
      if (!submitOwner) throw new Error('Expected account submit button');
      submitOwner.click();
      await vi.waitFor(() => {
        expect(document.querySelector('app-owner-create form')).toBeNull();
        expect(form.hasAttribute('inert')).toBe(false);
        expect(document.activeElement).toBe(trigger);
      });
      expect(create).toHaveBeenCalledTimes(1);
      expect(owners).toHaveBeenCalledTimes(2);
      expect(owners).toHaveBeenLastCalledWith({ AvailableOnly: true, PageNumber: 1, PageSize: 20 });
      expect(name.value).toBe('Garden draft');
      expect(address.value).toBe('Draft address');
      expect(router.url).toBe(initialUrl);
      const submitRegistration = form.querySelector<HTMLButtonElement>('button[type="submit"]');
      if (!submitRegistration) throw new Error('Expected registration submit button');
      submitRegistration.click();
      await harness.fixture.whenStable();
      if (eligible) {
        expect(register).toHaveBeenCalledExactlyOnceWith({
          body: {
            targetOwnerId: newId,
            orchardName: 'Garden draft',
            address: 'Draft address',
            approximateArea: null,
            contactInformation: null,
          },
        });
      } else {
        expect(register).not.toHaveBeenCalled();
      }
    },
  );

  it('keeps both typed drafts when Back is declined from the top owner dialog', async () => {
    const list = vi.fn<MemberOrchardsService['list']>().mockResolvedValue({
      items: [],
      metadata: { ...available.metadata, totalCount: 0, totalPages: 0 },
    });
    const owners = vi.fn<MemberOrchardsService['owners']>().mockResolvedValue({
      items: [],
      metadata: { ...available.metadata, totalCount: 0, totalPages: 0 },
    });
    const register = vi.fn<MemberOrchardsService['register']>();
    const create = vi.fn<OrchardOwnersService['create']>();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'other', component: OtherPage }, ...MEMBER_ORCHARDS_APP_ROUTES]),
        provideTranslateService({ lang: 'en' }),
        {
          provide: AuthService,
          useValue: {
            sessionState: () => 'authenticated',
            role: () => 'CooperativeRepresentative',
          },
        },
        { provide: MemberOrchardsService, useValue: { list, owners, register } },
        { provide: OrchardOwnersService, useValue: { create } },
      ],
    });
    const router = TestBed.inject(Router);
    const location = TestBed.inject(Location);
    router.setUpLocationChangeListener();
    const harness = await RouterTestingHarness.create('/other');
    const url = `${ROUTE_LINKS.orchards.router}?PageNumber=2#results`;
    const entry = await harness.navigateByUrl(url, OrchardEntry);
    const root = harness.routeNativeElement;
    if (!root) throw new Error('Missing orchard list');
    findButton(root, 'Register orchard').click();
    const orchardName = await vi.waitFor(() =>
      enter(root, 'app-orchard-register #orchardName', 'Orchard draft'),
    );
    findButton(root, 'Create owner account').click();
    const username = await vi.waitFor(() =>
      enter(document, 'app-owner-create #owner-username', 'nested_draft'),
    );
    expect(entry.hasUnsavedChanges()).toBe(true);
    location.back();
    const stay = await vi.waitFor(() => findButton(document, 'Stay on page'));
    stay.click();
    await harness.fixture.whenStable();
    expect(router.url).toBe(url);
    expect(username.isConnected).toBe(true);
    expect(username.value).toBe('nested_draft');
    expect(orchardName.value).toBe('Orchard draft');
    expect(register).not.toHaveBeenCalled();
    const leaving = router.navigateByUrl('/other');
    const discard = await vi.waitFor(() => findButton(document, 'Discard and leave'));
    discard.click();
    expect(await leaving).toBe(true);
    expect(router.url).toBe('/other');
  });
});
