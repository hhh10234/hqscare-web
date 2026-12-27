import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router, RouterOutlet } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { ProfileService } from '@core/profile/profile.service';
import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { RouterChildModel } from '@core/routing/models/router-item.model';
import { AppPreset } from '@core/theme/constants/app-preset.constants';
import { connectNativeScrollbarFade } from '@core/theme/native-scrollbar-fade';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { providePrimeNG } from 'primeng/config';
import { page, userEvent } from 'vitest/browser';

import { Sidebar } from './sidebar';

const routesRegistry: RouterChildModel = {
  home: { router: '/home', title: 'Home', displayInNav: true, icon: 'pi pi-home' },
  services: {
    title: 'Services',
    displayInNav: true,
    icon: 'pi pi-cog',
    child: {
      management: {
        title: 'Management',
        displayInNav: true,
        icon: 'pi pi-folder',
        child: {
          users: { router: '/users', title: 'Users', displayInNav: true, icon: 'pi pi-users' },
        },
      },
      reports: { router: '/reports', title: 'Reports', displayInNav: true },
    },
  },
  resources: {
    title: 'Resources',
    displayInNav: true,
    child: {
      guides: { router: '/guides', title: 'Guides', displayInNav: true },
    },
  },
};

const catalogs = {
  vi: {
    Home: 'Trang chủ',
    'Log out': 'Đăng xuất',
    Services: 'Quản lý danh mục dịch vụ và nguồn lực nông nghiệp tại các vùng sản xuất',
    Management: 'Quản lý',
    Users: 'Người dùng được phân quyền quản lý và theo dõi toàn bộ hoạt động nông nghiệp',
    Reports: 'Báo cáo',
    Resources: 'Tài nguyên',
    Guides: 'Hướng dẫn',
    'Orchard Management': 'Quản lý vườn',
    'Operational Monitoring': 'Giám sát vận hành',
    'Supplies & Group Purchasing': 'Vật tư & mua chung',
    'My profile': 'Hồ sơ của tôi',
    Notifications: 'Thông báo',
  },
  en: {
    Home: 'Home',
    'Log out': 'Log out',
    Services: 'Agricultural services catalog and production resources administration',
    Management: 'Management',
    Users: 'Complete directory of active cooperative members and farm worker accounts',
    Reports: 'Reports',
    Resources: 'Resources',
    Guides: 'Guides',
  },
};

const viewports = [
  { nav: 'desktop', width: 1280, height: 800, locale: 'vi', role: 'OrchardOwner' },
  { nav: 'mobile', width: 320, height: 720, locale: 'vi', role: 'OrchardOwner' },
  { nav: 'mobile', width: 320, height: 720, locale: 'en', role: 'CooperativeRepresentative' },
  { nav: 'desktop', width: 1024, height: 768, locale: 'en', role: null },
] as const;

const rootRows = ['home', 'services', 'resources'];
const childRows = ['home', 'services', 'services.management', 'services.reports', 'resources'];
const nestedRows = [
  'home',
  'services',
  'services.management',
  'services.management.users',
  'services.reports',
  'resources',
];
const scrollbarVisible = 'data-app-scrollbar-visible';

@Component({
  template: '<p data-view="monitoring">Monitoring route</p>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class MonitoringView {}

@Component({
  template: '<p data-view="orchard">Orchard route</p>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class OrchardView {}

@Component({
  imports: [Sidebar, RouterOutlet],
  template: `
    <app-sidebar
      [routesRegistry]="registry"
      [isMobileViewport]="mobile()"
      [isMobileDrawerOpen]="drawerOpen()"
      (mobileDrawerChange)="drawerOpen.set($event)"
    />
    <router-outlet />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SidebarNavigationHost {
  protected readonly registry = ROUTES_REGISTRY;
  public readonly mobile = signal(false);
  public readonly drawerOpen = signal(false);
}

/**
 * Samples layout at every animation frame so a transient reset is detectable.
 * @param read - Samples the state before each paint.
 * @returns A function that stops sampling and returns the collected values.
 */
function sampleFrames<T>(read: () => T): () => T[] {
  const samples: T[] = [];
  const sample = () => {
    samples.push(read());
    frame = requestAnimationFrame(sample);
  };
  let frame = requestAnimationFrame(sample);
  return () => {
    cancelAnimationFrame(frame);
    return samples;
  };
}

/**
 * Finds a rendered element for layout and pointer assertions.
 * @param root - Element containing the target.
 * @param selector - Selector for the target.
 * @returns {HTMLElement} The matching element.
 */
function getElement(root: ParentNode, selector: string): HTMLElement {
  const element = root.querySelector<HTMLElement>(selector);
  if (!element) {
    throw new Error(`Missing element: ${selector}`);
  }
  return element;
}

/**
 * Measures consecutive navigation rows once collapse and expansion motion has settled.
 * @param nav - Navigation element containing the rows.
 * @param routeIds - Expected route IDs at the start of the active menu.
 */
async function expectRowSpacing(nav: HTMLElement, routeIds: readonly string[]): Promise<void> {
  await expect
    .poll(() => {
      const rows = Array.from(nav.querySelectorAll<HTMLElement>('a[data-route-id]'))
        .filter((row) => !row.closest('ul[aria-hidden="true"]') && row.getClientRects().length > 0)
        .slice(0, routeIds.length);
      return rows.map((row, index) => ({
        id: row.dataset['routeId'],
        gap:
          index === 0
            ? null
            : row.getBoundingClientRect().top - rows[index - 1].getBoundingClientRect().bottom,
      }));
    })
    .toEqual(routeIds.map((id, index) => ({ id, gap: index === 0 ? null : 2 })));
}

/**
 * Checks that a single-line label has room for accents and stays within the navigation viewport.
 * @param label - Rendered menu label.
 * @param nav - Navigation element containing the row.
 */
function expectLabelWithinNav(label: HTMLElement, nav: HTMLElement): void {
  const style = getComputedStyle(label);
  expect(Number.parseFloat(style.lineHeight)).toBeGreaterThan(Number.parseFloat(style.fontSize));

  const context = document.createElement('canvas').getContext('2d');
  if (!context) {
    throw new Error('Could not measure sidebar glyphs');
  }
  const text = label.innerText.trim();
  context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const { actualBoundingBoxAscent, actualBoundingBoxDescent } = context.measureText(text);

  // The bottom of an empty inline block sits on the surrounding text baseline.
  const marker = document.createElement('span');
  marker.style.display = 'inline-block';
  label.append(marker);
  const baseline = marker.getBoundingClientRect().bottom;
  const labelBounds = label.getBoundingClientRect();
  marker.remove();

  expect(baseline - actualBoundingBoxAscent, text).toBeGreaterThanOrEqual(labelBounds.top);
  expect(baseline + actualBoundingBoxDescent, text).toBeLessThanOrEqual(labelBounds.bottom);
  const navBounds = nav.getBoundingClientRect();
  expect(labelBounds.left).toBeGreaterThanOrEqual(navBounds.left);
  expect(labelBounds.right).toBeLessThanOrEqual(navBounds.right);
  expect(nav.scrollWidth).toBe(nav.clientWidth);
}

/**
 * Renders the sidebar and waits for Drawer motion before interacting with moving controls.
 * @param viewport - Viewport, account and catalog for the sidebar fixture.
 * @param registry - Navigation source used by this fixture.
 * @returns {Promise<ComponentFixture<Sidebar>>} The rendered sidebar fixture.
 */
async function renderSidebar(
  viewport: (typeof viewports)[number],
  registry: RouterChildModel = routesRegistry,
): Promise<ComponentFixture<Sidebar>> {
  const { nav, width, height, locale, role } = viewport;
  const catalog = catalogs[locale];
  await page.viewport(width, height);
  TestBed.configureTestingModule({
    imports: [Sidebar],
    providers: [
      provideRouter([]),
      provideTranslateService(),
      providePrimeNG({
        theme: {
          preset: AppPreset,
          options: {
            darkModeSelector: '.app-dark',
            cssLayer: { name: 'primeng', order: 'theme, base, primeng' },
          },
        },
      }),
      {
        provide: AuthService,
        useValue: {
          sessionState: () => (role ? 'authenticated' : 'anonymous'),
          currentRole: () => role,
          sessionEpoch: () => 1,
        },
      },
      {
        provide: ProfileService,
        useValue: {
          profile: () => undefined,
          username: () => '',
          hasError: () => false,
          role: () => role,
        },
      },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation(locale, catalog);
  translate.use(locale);

  const fixture = TestBed.createComponent(Sidebar);
  fixture.componentRef.setInput('routesRegistry', registry);
  fixture.componentRef.setInput('isMobileViewport', nav === 'mobile');
  fixture.componentRef.setInput('isMobileDrawerOpen', nav === 'mobile');
  await fixture.whenStable();
  await document.fonts.ready;

  if (nav === 'mobile') {
    const drawer = getElement(document, '#app-mobile-drawer');
    await new Promise(requestAnimationFrame);
    await expect.poll(() => drawer.getAnimations().length).toBe(0);
    expect(drawer.getBoundingClientRect().left).toBe(0);
  }

  return fixture;
}

describe('Sidebar layout and label overflow in Chromium', () => {
  for (const viewport of viewports) {
    const { nav, width, height, locale, role } = viewport;
    const catalog = catalogs[locale];

    describe(`${width}×${height} for ${role ?? 'guest'}`, () => {
      let fixture: ComponentFixture<Sidebar>;

      beforeEach(async () => {
        fixture = await renderSidebar(viewport);
      });

      afterEach(() => {
        fixture?.destroy();
      });

      if (role) {
        it('shows the logout tooltip on hover and focus', async () => {
          const menu = page.elementLocator(getElement(document, `nav[data-layout-nav="${nav}"]`));
          const home = menu.getByRole('link', { name: catalog.Home, exact: true });
          const tooltip = page.getByRole('tooltip');
          await expect.element(home).toBeVisible();
          const logout = page
            .getByTestId(`${nav}-account-footer`)
            .getByRole('button', { name: catalog['Log out'] });
          await expect.element(logout).not.toHaveAttribute('title');
          // Start outside the button even when a previous case left the pointer in its place.
          await home.hover();
          await logout.hover();
          await expect.element(tooltip).toHaveTextContent(catalog['Log out']);
          const text = getElement(tooltip.element(), '.p-tooltip-text');
          expect(tooltip.element().getBoundingClientRect().width).toBeLessThan(width / 2);
          const range = document.createRange();
          range.selectNodeContents(text);
          expect(range.getClientRects().length).toBe(1);
          await home.hover();
          await expect.element(tooltip).not.toBeInTheDocument();
          await logout.element().focus();
          await expect.element(tooltip).toHaveTextContent(catalog['Log out']);
          await home.element().focus();
          await expect.element(tooltip).not.toBeInTheDocument();
        }, 15000);
      }

      it('spaces rows and shows only clipped label tooltips', async () => {
        const menuElement = getElement(document, `nav[data-layout-nav="${nav}"]`);
        const menu = page.elementLocator(menuElement);
        const homeElement = getElement(menuElement, 'a[data-route-id="home"]');
        const home = page.elementLocator(homeElement);
        const groupElement = getElement(menuElement, 'a[data-route-id="services"]');
        const group = page.elementLocator(groupElement);
        const subgroup = menu.getByText(catalog.Management, { exact: true });
        const child = menu.getByRole('link', { name: catalog.Users, exact: true });
        const tooltip = page.getByRole('tooltip');

        await expect.element(home).toBeVisible();
        await expectRowSpacing(menuElement, rootRows);
        const shortLabel = getElement(homeElement, '.p-panelmenu-item-label');
        const longLabel = getElement(groupElement, '.p-panelmenu-item-label');
        const icon = getElement(groupElement, '.p-panelmenu-item-icon');
        const chevron = getElement(groupElement, '.p-panelmenu-submenu-icon');

        expect(shortLabel.scrollWidth).toBe(shortLabel.clientWidth);
        expect(longLabel.scrollWidth).toBeGreaterThan(longLabel.clientWidth);
        expect(getComputedStyle(longLabel).whiteSpace).toBe('nowrap');
        expect(getComputedStyle(longLabel).textOverflow).toBe('ellipsis');
        expect(longLabel.clientHeight).toBe(shortLabel.clientHeight);
        expectLabelWithinNav(shortLabel, menuElement);
        expectLabelWithinNav(longLabel, menuElement);
        expect(getComputedStyle(icon).flexShrink).toBe('0');
        expect(getComputedStyle(chevron).flexShrink).toBe('0');
        expect(icon.getBoundingClientRect().right).toBeLessThan(
          longLabel.getBoundingClientRect().left,
        );
        expect(chevron.getBoundingClientRect().left).toBeGreaterThan(
          longLabel.getBoundingClientRect().right,
        );

        await expect.element(home).toHaveAccessibleName(catalog.Home);
        await home.hover();
        await fixture.whenStable();
        expect(tooltip.query()).toBeNull();
        await page.elementLocator(icon).hover();
        await expect.element(tooltip).toHaveTextContent(catalog.Services);
        await home.hover();
        await expect.element(tooltip).not.toBeInTheDocument();

        await group.click();
        await expect.element(subgroup).toBeVisible();
        await expectRowSpacing(menuElement, childRows);
        await subgroup.hover();
        await fixture.whenStable();
        expect(tooltip.query()).toBeNull();
        await subgroup.click();
        await expect.element(child).toHaveAccessibleName(catalog.Users);
        await expectRowSpacing(menuElement, nestedRows);
        const lists = menuElement.querySelectorAll('ul:has(a[data-route-id])');
        expect(lists.length).toBeGreaterThanOrEqual(2);
        for (const list of lists) {
          const { paddingTop, paddingRight, paddingBottom, paddingLeft } = getComputedStyle(list);
          expect([paddingTop, paddingRight, paddingBottom, paddingLeft]).toEqual([
            '0px',
            '0px',
            '0px',
            '0px',
          ]);
        }
        const childLabel = getElement(child.element(), '.p-panelmenu-item-label');
        expect(childLabel.scrollWidth).toBeGreaterThan(childLabel.clientWidth);
        expect(childLabel.clientHeight).toBe(shortLabel.clientHeight);
        expectLabelWithinNav(childLabel, menuElement);

        // The top-left padding is outside the icon and label.
        await child.hover({ position: { x: 4, y: 4 } });
        await expect.element(tooltip).toHaveTextContent(catalog.Users);
        const tooltipBounds = tooltip.element().getBoundingClientRect();
        expect(tooltipBounds.left).toBeGreaterThanOrEqual(0);
        expect(tooltipBounds.right).toBeLessThanOrEqual(width);
        expect(tooltipBounds.width).toBeLessThanOrEqual(width / 2);
        await subgroup.hover();
        await expect.element(tooltip).not.toBeInTheDocument();

        await subgroup.click();
        await expectRowSpacing(menuElement, childRows);
        await group.click();
        await expectRowSpacing(menuElement, rootRows);
      }, 15000);

      it('keeps the gutter and row width stable across overflow', async () => {
        const menuElement = getElement(document, `nav[data-layout-nav="${nav}"]`);
        const groupElement = getElement(menuElement, 'a[data-route-id="services"]');
        const group = page.elementLocator(groupElement);
        await expectRowSpacing(menuElement, rootRows);
        const scrollport =
          nav === 'desktop'
            ? menuElement
            : getElement(document, '#app-mobile-drawer .p-drawer-content');
        const panelMenu = getElement(menuElement, 'p-panelmenu');
        const menuContentHeight =
          panelMenu.getBoundingClientRect().bottom -
          scrollport.getBoundingClientRect().top +
          Number.parseFloat(getComputedStyle(menuElement).paddingBottom);
        scrollport.style.maxHeight = `${Math.ceil(menuContentHeight)}px`;
        const groupBounds = groupElement.getBoundingClientRect();
        const collapsedWidth = scrollport.clientWidth;

        expect(scrollport.scrollHeight).toBe(scrollport.clientHeight);
        const scrollBounds = scrollport.getBoundingClientRect();
        const reservedGutter = scrollport.clientLeft;
        expect(groupBounds.left - scrollBounds.left).toBeCloseTo(11);
        expect(scrollBounds.right - groupBounds.right).toBeCloseTo(11);
        expect(
          scrollBounds.left + reservedGutter + scrollport.clientWidth - groupBounds.right,
        ).toBeCloseTo(reservedGutter === 0 ? 11 : 4);
        await group.click();
        await expectRowSpacing(menuElement, childRows);
        await expect.poll(() => scrollport.scrollHeight).toBeGreaterThan(scrollport.clientHeight);
        expect(scrollport.clientWidth).toBe(collapsedWidth);
        expect(scrollport.offsetWidth - scrollport.clientWidth).toBe(reservedGutter * 2);
        expect(scrollport.scrollWidth).toBe(scrollport.clientWidth);
        expect(groupElement.getBoundingClientRect().left).toBe(groupBounds.left);
        expect(groupElement.getBoundingClientRect().right).toBe(groupBounds.right);
        expect(groupElement.getBoundingClientRect().width).toBe(groupBounds.width);
        expect(getComputedStyle(scrollport).scrollbarGutter).toBe('stable both-edges');

        // Remove the reserved gutter to exercise the overlay layout without depending on OS settings.
        scrollport.style.scrollbarWidth = 'none';
        expect(scrollport.clientLeft).toBe(0);
        expect(groupElement.getBoundingClientRect().left).toBe(groupBounds.left);
        expect(groupElement.getBoundingClientRect().right).toBe(groupBounds.right);
        scrollport.style.removeProperty('scrollbar-width');

        scrollport.scrollTop = scrollport.scrollHeight;
        expect(scrollport.scrollTop).toBeGreaterThan(0);
        const visibleRows = Array.from(
          menuElement.querySelectorAll<HTMLElement>('a[data-route-id]'),
        ).filter(
          (row) => !row.closest('ul[aria-hidden="true"]') && row.getClientRects().length > 0,
        );
        const lastRow = visibleRows.at(-1);
        if (!lastRow) {
          throw new Error('Expected a navigation row at the end of the menu');
        }
        expect(lastRow.getBoundingClientRect().bottom).toBeLessThanOrEqual(
          scrollport.getBoundingClientRect().bottom,
        );

        scrollport.scrollTop = 0;
        await group.click();
        await expectRowSpacing(menuElement, rootRows);
        await expect.poll(() => scrollport.scrollHeight).toBe(scrollport.clientHeight);
        expect(groupElement.getBoundingClientRect().left).toBe(groupBounds.left);
        expect(groupElement.getBoundingClientRect().right).toBe(groupBounds.right);
        scrollport.style.removeProperty('max-height');
      }, 15000);
    });
  }
});

describe('Owner navigation in Chromium', () => {
  for (const viewport of [viewports[0], viewports[1]]) {
    const { nav, width } = viewport;

    it(`keeps footer links in the native tab sequence at ${width}px`, async () => {
      await renderSidebar(viewport, ROUTES_REGISTRY);
      const menu = getElement(document, `nav[data-layout-nav="${nav}"]`);
      const footer = getElement(document, `[data-testid="${nav}-account-footer"]`);
      const notifications = getElement(footer, 'a[href="/notifications"]');
      const profile = getElement(footer, 'a[href="/profile"]');
      const logout = getElement(footer, 'button');
      const port =
        nav === 'desktop' ? menu : getElement(document, '#app-mobile-drawer .p-drawer-content');
      expect(port.contains(footer)).toBe(false);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      expect(
        Array.from(menu.querySelectorAll('a[href]'))
          .filter((link) => link.getClientRects().length && !link.closest('ul[aria-hidden="true"]'))
          .map((link) => link.getAttribute('href')),
      ).toEqual(['/overview', '/care-tasks', '/crop-seasons']);

      const groups = [
        'orchardManagement',
        'ownerSupplies',
        'ownerHarvestSupply',
        'ownerCosts',
        'ownerMonitoring',
        'ownerCatalogs',
      ];
      const orchardGroup = getElement(menu, '[data-route-id="orchardManagement"]');
      const orchardHeader = getElement(
        orchardGroup.closest('.p-panelmenu-panel') ?? menu,
        '.p-panelmenu-header',
      );
      orchardHeader.focus();
      await userEvent.keyboard('{ArrowRight}');
      await expect
        .element(page.elementLocator(orchardHeader))
        .toHaveAttribute('aria-expanded', 'true');
      await userEvent.keyboard('{ArrowLeft}');
      await expect
        .element(page.elementLocator(orchardHeader))
        .toHaveAttribute('aria-expanded', 'false');

      for (const id of groups) {
        await page.elementLocator(getElement(menu, `[data-route-id="${id}"]`)).click();
      }
      const sidebar =
        nav === 'desktop'
          ? getElement(document, '#app-desktop-sidebar')
          : getElement(document, '#app-mobile-drawer');
      const links = [...sidebar.querySelectorAll<HTMLAnchorElement>('a[href][data-route-id]')];
      expect(links.map((link) => link.dataset['routeId'])).toEqual([
        'overview',
        'orchardCareTasks',
        'orchardCropSeasons',
        'orchardMap',
        'orchardPlants',
        'orchardInspections',
        'orchardFindings',
        'orchardInventoryItems',
        'inputCampaigns',
        'orchardMaterialConsumption',
        'inputProducts',
        'orchardHarvests',
        'orchardHarvestGrades',
        'supplyBoard',
        'myDeliveryLots',
        'mySupplyContributions',
        'mySettlements',
        'orchardLaborCosts',
        'orchardOperationalExpenses',
        'orchardCostSummary',
        'orchardSeasonResults',
        'monitoringCompare',
        'monitoringProductionSummary',
        'orchardVarietyLifecycles',
        'crops',
        'units',
        'notifications',
        'profile',
      ]);
      expect(new Set(links.map((link) => link.getAttribute('href'))).size).toBe(28);
      expect(port.contains(profile)).toBe(false);

      await expect.element(page.elementLocator(profile)).toHaveAccessibleName('Hồ sơ của tôi');
      notifications.focus();
      await userEvent.tab();
      expect(document.activeElement).toBe(profile);
      await userEvent.tab();
      expect(document.activeElement).toBe(logout);
      await userEvent.tab({ shift: true });
      expect(document.activeElement).toBe(profile);
    }, 15000);

    it(`shows the owner group tooltip when the real label is clipped at ${width}px`, async () => {
      const fixture = await renderSidebar(viewport, ROUTES_REGISTRY);
      const menu = getElement(document, `nav[data-layout-nav="${nav}"]`);
      const home = page.elementLocator(getElement(menu, 'a[data-route-id="overview"]'));
      const group = getElement(menu, '[data-route-id="ownerSupplies"]');
      const label = getElement(group, '.p-panelmenu-item-label');
      const tooltip = page.getByRole('tooltip');

      // Constrain the fixture rail to exercise truncation even when all current labels fit.
      menu.style.inlineSize = '10rem';
      const homeLabel = getElement(home.element(), '.p-panelmenu-item-label');
      expect(homeLabel.scrollWidth).toBe(homeLabel.clientWidth);
      expect(label.scrollWidth).toBeGreaterThan(label.clientWidth);
      expectLabelWithinNav(label, menu);
      await home.hover();
      await fixture.whenStable();
      expect(tooltip.query()).toBeNull();
      await page.elementLocator(group).hover();
      await expect.element(tooltip).toHaveTextContent('Vật tư & mua chung');
      await home.hover();
      await expect.element(tooltip).not.toBeInTheDocument();
    }, 15000);
  }
});

it('reveals the desktop scrollbar on group overflow and keeps it hidden while collapse clamps scroll', async () => {
  const fixture = await renderSidebar(viewports[0]);
  const scrollport = getElement(document, 'nav[data-layout-nav="desktop"]');
  const groupElement = getElement(scrollport, 'a[data-route-id="services"]');
  const group = page.elementLocator(groupElement);
  const panelMenu = getElement(scrollport, 'p-panelmenu');
  // Keep the browser clock running for locator actions, Angular rendering, and the idle fade.
  const disconnect = connectNativeScrollbarFade(document);
  try {
    await expectRowSpacing(scrollport, rootRows);
    const collapsedHeight =
      panelMenu.getBoundingClientRect().height +
      Number.parseFloat(getComputedStyle(scrollport).paddingTop) +
      Number.parseFloat(getComputedStyle(scrollport).paddingBottom);
    // Size the fixture to its collapsed content regardless of the runner page height.
    scrollport.style.flex = 'none';
    scrollport.style.height = `${Math.ceil(collapsedHeight)}px`;
    // Commit the fitting layout before the click so it can serve as the overflow baseline.
    await new Promise<void>((resolve) => {
      const observer = new ResizeObserver(() => {
        observer.disconnect();
        resolve();
      });
      observer.observe(scrollport);
    });
    await new Promise(requestAnimationFrame);
    expect(scrollport.scrollHeight).toBe(scrollport.clientHeight);
    expect(scrollport.scrollTop).toBe(0);
    expect(scrollport.hasAttribute(scrollbarVisible)).toBe(false);
    await group.click();
    await expect.poll(() => scrollport.scrollHeight).toBeGreaterThan(scrollport.clientHeight);
    await expect.poll(() => scrollport.hasAttribute(scrollbarVisible)).toBe(true);
    await expectRowSpacing(scrollport, childRows);
    await expect.poll(() => panelMenu.getAnimations({ subtree: true }).length).toBe(0);
    await expect
      .poll(() => scrollport.hasAttribute(scrollbarVisible), { timeout: 5000 })
      .toBe(false);

    const scrollBounds = scrollport.getBoundingClientRect();
    const headerTop = groupElement.getBoundingClientRect().top - scrollBounds.top;
    const maximum = scrollport.scrollHeight - scrollport.clientHeight;
    scrollport.scrollTop = Math.min(maximum, Math.floor(headerTop / 2));
    const beforeCollapse = scrollport.scrollTop;
    expect(beforeCollapse).toBeGreaterThan(0);
    const headerBounds = groupElement.getBoundingClientRect();
    expect(headerBounds.top).toBeGreaterThan(scrollBounds.top);
    expect(headerBounds.bottom).toBeLessThan(scrollBounds.bottom);
    await expect.poll(() => scrollport.hasAttribute(scrollbarVisible)).toBe(true);
    await expect
      .poll(() => scrollport.hasAttribute(scrollbarVisible), { timeout: 5000 })
      .toBe(false);
    let topAtClick: number | undefined;
    groupElement.addEventListener(
      'click',
      () => {
        topAtClick = scrollport.scrollTop;
      },
      { capture: true, once: true },
    );
    const stop = sampleFrames(() => ({
      top: scrollport.scrollTop,
      maximum: scrollport.scrollHeight - scrollport.clientHeight,
      visible: scrollport.hasAttribute(scrollbarVisible),
    }));
    let collapsing: ReturnType<typeof stop> = [];
    try {
      await new Promise(requestAnimationFrame);
      await group.click();
      expect(topAtClick).toBe(beforeCollapse);
      await expectRowSpacing(scrollport, rootRows);
      await expect.poll(() => panelMenu.getAnimations({ subtree: true }).length).toBe(0);
      await expect.poll(() => scrollport.scrollHeight).toBe(scrollport.clientHeight);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    } finally {
      collapsing = stop();
    }
    expect(scrollport.scrollTop).toBe(0);
    expect(collapsing.some(({ maximum }) => maximum > 0)).toBe(true);
    expect(collapsing.some(({ top }) => top < beforeCollapse)).toBe(true);
    expect(
      collapsing.filter(({ visible }) => visible),
      `Scrollbar revealed during collapse: ${JSON.stringify(collapsing)}`,
    ).toEqual([]);
  } finally {
    disconnect();
    fixture.destroy();
  }
}, 30000);

describe('Sidebar scroll position during Angular navigation in Chromium', () => {
  for (const mobile of [false, true]) {
    it(`keeps deep links at the same position ${mobile ? 'when reopening the drawer' : 'through route changes'}`, async () => {
      const monitoringPath = ROUTE_LINKS.orchardMap.router;
      const inspectionsPath = ROUTE_LINKS.orchardInspections.router;
      const findingsPath = ROUTE_LINKS.orchardFindings.router;
      await page.viewport(mobile ? 360 : 1280, 400);
      TestBed.configureTestingModule({
        imports: [SidebarNavigationHost],
        providers: [
          provideRouter([
            { path: monitoringPath.slice(1), loadComponent: async () => MonitoringView },
            { path: inspectionsPath.slice(1), loadComponent: async () => OrchardView },
            { path: findingsPath.slice(1), loadComponent: async () => OrchardView },
          ]),
          provideTranslateService(),
          providePrimeNG({
            theme: {
              preset: AppPreset,
              options: {
                darkModeSelector: '.app-dark',
                cssLayer: { name: 'primeng', order: 'theme, base, primeng' },
              },
            },
          }),
          {
            provide: AuthService,
            useValue: {
              sessionState: () => 'authenticated',
              currentRole: () => 'OrchardOwner',
              sessionEpoch: () => 1,
            },
          },
          {
            provide: ProfileService,
            useValue: {
              profile: () => undefined,
              username: () => '',
              hasError: () => false,
              role: () => 'OrchardOwner',
            },
          },
        ],
      });
      const router = TestBed.inject(Router);
      const fixture = TestBed.createComponent(SidebarNavigationHost);
      const host = fixture.componentInstance;
      host.mobile.set(mobile);
      await fixture.whenStable();
      await router.navigateByUrl(monitoringPath);
      host.drawerOpen.set(mobile);
      await fixture.whenStable();
      await document.fonts.ready;

      const sidebar = getElement(document, 'app-sidebar').parentElement;
      if (!sidebar) {
        throw new Error('Missing navigation host');
      }
      const navSelector = mobile
        ? 'nav[data-layout-nav="mobile"]'
        : 'nav[data-layout-nav="desktop"]';
      const portSelector = mobile ? '#app-mobile-drawer .app-sidebar-scrollport' : navSelector;
      const rowSelector = (id: string) => `${navSelector} a[data-route-id="${id}"]`;

      try {
        await page.elementLocator(getElement(sidebar, rowSelector('ownerMonitoring'))).click();
        await page.elementLocator(getElement(sidebar, rowSelector('ownerCatalogs'))).click();
        await expect
          .poll(() => getElement(sidebar, portSelector).scrollHeight)
          .toBeGreaterThan(getElement(sidebar, portSelector).clientHeight);
        for (const [id, path] of [
          ['orchardInspections', inspectionsPath],
          ['orchardFindings', findingsPath],
        ]) {
          const port = getElement(sidebar, portSelector);
          const row = getElement(sidebar, rowSelector(id));
          await expect
            .poll(() => {
              const bounds = port.getBoundingClientRect();
              port.scrollTop += row.getBoundingClientRect().top - bounds.top - 40;
              const target = row.getBoundingClientRect();
              return target.top >= bounds.top && target.bottom <= bounds.bottom;
            })
            .toBe(true);
          await expect.poll(() => port.getAnimations({ subtree: true }).length).toBe(0);
          const top = port.scrollTop;
          const maximum = port.scrollHeight - port.clientHeight;
          const relativeY = row.getBoundingClientRect().top - port.getBoundingClientRect().top;
          expect(top).toBeGreaterThan(0);
          expect(relativeY).toBeGreaterThan(0);
          expect(relativeY + row.offsetHeight).toBeLessThan(port.clientHeight);
          expect(row.getAttribute('href')).toBe(path);
          expect(row.tabIndex).toBe(0);

          const stop = sampleFrames(() => {
            const currentPort = sidebar.querySelector<HTMLElement>(portSelector);
            const currentRow = sidebar.querySelector<HTMLElement>(rowSelector(id));
            if (!currentPort || !currentRow || currentPort.clientHeight === 0) {
              return null;
            }
            const bounds = currentRow.getBoundingClientRect();
            if (mobile && bounds.right <= 0) {
              return null;
            }
            return {
              top: currentPort.scrollTop,
              maximum: currentPort.scrollHeight - currentPort.clientHeight,
              y: bounds.top - currentPort.getBoundingClientRect().top,
            };
          });
          let samples: ReturnType<typeof stop> = [];
          try {
            row.focus({ preventScroll: true });
            if (id === 'orchardInspections') {
              // Use the anchor's click so the browser runner does not reposition it first.
              row.click();
            } else {
              await userEvent.keyboard('{Enter}');
            }
            await expect.poll(() => router.url).toBe(path);
            await expect
              .poll(() => sidebar.querySelector('[data-view="orchard"]') !== null)
              .toBe(true);
            if (mobile) {
              await expect.poll(() => sidebar.querySelector(portSelector)).toBeNull();
              host.drawerOpen.set(true);
            }
            await expect
              .poll(() => sidebar.querySelector(rowSelector(id))?.getAttribute('aria-current'))
              .toBe('page');
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
          } finally {
            samples = stop();
          }

          const currentPort = getElement(sidebar, portSelector);
          const currentRow = getElement(sidebar, rowSelector(id));
          expect(
            currentPort.scrollTop,
            `${id}: initial max ${maximum}, frames ${JSON.stringify(samples.slice(-12))}`,
          ).toBe(top);
          expect(
            currentRow.getBoundingClientRect().top - currentPort.getBoundingClientRect().top,
          ).toBeCloseTo(relativeY, 1);
          expect(samples.filter((sample) => sample !== null).length).toBeGreaterThan(1);
          for (const sample of samples) {
            if (sample) {
              expect(sample.top, `${id}: sampled ${JSON.stringify(sample)}`).toBe(top);
              expect(sample.y).toBeCloseTo(relativeY, 1);
            }
          }
          if (!mobile) {
            expect(currentRow).toBe(row);
            expect(document.activeElement).toBe(row);
          }
        }
      } finally {
        fixture.destroy();
      }
    });
  }
});

describe('Native scrollbar idle paint in Chromium', () => {
  it('reveals only the scrolled pane, waits three seconds, fades, and restores immediately on a wheel at its edge', async () => {
    const outer = document.createElement('div');
    const inner = document.createElement('div');
    const content = document.createElement('div');
    const pointerParking = document.createElement('div');
    const theme = document.createElement('style');
    theme.textContent = `
      :root { --p-surface-700: rgb(51 65 85); --p-text-muted-color: rgb(71 85 105); }
      :root.app-dark { --p-text-muted-color: rgb(148 163 184); }
    `;
    outer.style.cssText =
      'position: fixed; top: 5px; left: 5px; width: 220px; height: 220px; overflow: auto';
    inner.style.cssText = 'width: 340px; height: 340px; overflow: auto';
    content.style.cssText = 'width: 720px; height: 720px';
    pointerParking.style.cssText = 'position: fixed; top: 0; left: 0; width: 4px; height: 4px';
    inner.append(content);
    outer.append(inner);
    document.body.append(outer, pointerParking);
    document.head.append(theme);
    const disconnect = connectNativeScrollbarFade(document);

    try {
      // Keep the real pointer away from both scrollbars while measuring their idle colors.
      await page.elementLocator(pointerParking).hover();
      expect(pointerParking.matches(':hover')).toBe(true);
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const initialWidth = inner.clientWidth;
      const initialHeight = inner.clientHeight;
      const initialColor = getComputedStyle(inner, '::-webkit-scrollbar-thumb').backgroundColor;
      expect(getComputedStyle(inner, '::-webkit-scrollbar-thumb').borderRadius).toBe('0px');
      content.dispatchEvent(
        new PointerEvent('pointermove', { bubbles: true, clientX: 20, clientY: 20 }),
      );
      expect(inner.hasAttribute('data-app-scrollbar-visible')).toBe(false);

      const scrolled = new Promise<void>((resolve) => {
        inner.addEventListener('scroll', () => resolve(), { once: true });
      });
      inner.scrollTop = inner.scrollHeight;
      await scrolled;
      expect(inner.scrollTop).toBeGreaterThan(0);
      const visibleColor = getComputedStyle(inner, '::-webkit-scrollbar-thumb').backgroundColor;
      expect(visibleColor).not.toBe(initialColor);
      expect(visibleColor).toBe('color(srgb 0.2 0.254902 0.333333)');
      document.documentElement.classList.add('app-dark');
      expect(getComputedStyle(inner, '::-webkit-scrollbar-thumb').backgroundColor).toBe(
        'color(srgb 0.580392 0.639216 0.721569)',
      );
      document.documentElement.classList.remove('app-dark');
      expect(getComputedStyle(outer, '::-webkit-scrollbar-thumb').backgroundColor).toBe(
        initialColor,
      );

      vi.advanceTimersByTime(2999);
      expect(inner.getAnimations()).toHaveLength(0);
      expect(getComputedStyle(inner, '::-webkit-scrollbar-thumb').backgroundColor).toBe(
        visibleColor,
      );
      vi.advanceTimersByTime(1);
      const fade = inner.getAnimations()[0];
      expect(fade).toBeDefined();
      fade.pause();
      await fade.ready;
      fade.currentTime = 120;
      await new Promise(requestAnimationFrame);
      const fadingColor = getComputedStyle(inner, '::-webkit-scrollbar-thumb').backgroundColor;
      expect(fadingColor).not.toBe(visibleColor);
      expect(fadingColor).not.toBe(initialColor);

      content.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 10 }));
      expect(inner.getAnimations()).toHaveLength(0);
      expect(getComputedStyle(inner, '::-webkit-scrollbar-thumb').backgroundColor).toBe(
        visibleColor,
      );
      expect(inner.clientWidth).toBe(initialWidth);
      expect(inner.clientHeight).toBe(initialHeight);
    } finally {
      document.documentElement.classList.remove('app-dark');
      disconnect();
      outer.remove();
      pointerParking.remove();
      theme.remove();
      vi.useRealTimers();
    }
  });
});
