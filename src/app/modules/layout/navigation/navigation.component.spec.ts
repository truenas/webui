import { signal } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import {
  byRole, createComponentFactory, mockProvider, Spectator,
} from '@ngneat/spectator/jest';
import { TranslateService } from '@ngx-translate/core';
import { TnIconComponent, TnSpriteLoaderService } from '@truenas/ui-components';
import { MenuItemType } from 'app/interfaces/menu-item.interface';
import { AlertNavBadgeService } from 'app/modules/alerts/services/alert-nav-badge.service';
import { NavigationComponent } from 'app/modules/layout/navigation/navigation.component';
import { SidenavService } from 'app/modules/layout/sidenav.service';
import { NavigationService } from 'app/services/navigation/navigation.service';

describe('NavigationComponent', () => {
  let spectator: Spectator<NavigationComponent>;
  let router: Router;

  const createComponent = createComponentFactory({
    component: NavigationComponent,
    imports: [
      TnIconComponent,
    ],
    providers: [
      mockProvider(TnSpriteLoaderService, {
        ensureSpriteLoaded: jest.fn(() => Promise.resolve(true)),
        getIconUrl: jest.fn(),
        getSafeIconUrl: jest.fn(),
        isSpriteLoaded: jest.fn(() => true),
        getSpriteConfig: jest.fn(),
      }),
      provideRouter([
        { path: 'dashboard', children: [] },
        {
          path: 'credentials',
          children: [
            { path: 'users', children: [] },
            { path: 'groups', children: [] },
          ],
        },
      ]),
      mockProvider(NavigationService, {
        menuItems: [
          {
            name: 'Dashboard',
            type: MenuItemType.Link,
            tooltip: 'Dashboard',
            icon: 'dashboard',
            state: 'dashboard',
          },
          {
            name: 'Credentials',
            type: MenuItemType.SlideOut,
            tooltip: 'Credentials',
            icon: 'vpn_key',
            state: 'credentials',
            sub: [
              { name: 'Users', state: 'users' },
              { name: 'Groups', state: 'groups' },
            ],
          },
        ],
      }),
      mockProvider(SidenavService, {
        isOpenSecondaryMenu: false,
        menuName: '',
      }),
      mockProvider(AlertNavBadgeService, {
        getBadgeCountsSignal: jest.fn(() => signal(new Map())),
        getBadgeCountForPath: jest.fn(() => 0),
        hasCriticalAlerts: jest.fn(() => false),
      }),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    router = spectator.inject(Router);
  });

  function isNavItemHighlighted(text: string): boolean {
    const items = spectator.queryAll('li.sidebar-list-item');
    const item = items.find((element) => element.textContent?.includes(text));
    return item?.classList.contains('highlighted') ?? false;
  }

  describe('SlideOut item highlighting', () => {
    it('highlights Credentials when user navigates to a route under that section', async () => {
      await router.navigate(['/credentials/users']);
      await spectator.fixture.whenStable();
      spectator.detectChanges();

      expect(isNavItemHighlighted('Credentials')).toBe(true);
    });

    it('does not highlight Credentials when user navigates elsewhere', async () => {
      await router.navigate(['/dashboard']);
      await spectator.fixture.whenStable();
      spectator.detectChanges();

      expect(isNavItemHighlighted('Credentials')).toBe(false);
    });
  });

  describe('accessible names', () => {
    it('names a link after its menu item alone', () => {
      expect(spectator.query(byRole('link', { name: 'Dashboard' }))).toExist();
    });

    it('names a link explicitly while the collapsed sidebar hides its text', () => {
      const link = spectator.query(byRole('link', { name: 'Dashboard' }));
      expect(link).not.toHaveAttribute('aria-label');

      spectator.setInput('isSidenavCollapsed', true);

      expect(link).toHaveAttribute('aria-label', 'Dashboard');
    });

    it('hides every icon in the menu from screen readers', () => {
      const icons = spectator.queryAll('tn-icon');
      expect(icons.length).toBeGreaterThan(0);
      icons.forEach((icon) => {
        expect(icon).toHaveAttribute('aria-hidden', 'true');
      });
    });

    it('translates the whole name of a submenu entry', () => {
      const translate = spectator.inject(TranslateService);
      translate.setTranslation('en', { '{name} submenu': 'Untermenü {name}' }, true);
      translate.use('en');
      spectator.detectChanges();

      expect(spectator.query(byRole('button', { name: 'Untermenü Credentials' }))).toExist();
    });
  });

  describe('Link item highlighting', () => {
    it('highlights Dashboard when user navigates to dashboard', async () => {
      await router.navigate(['/dashboard']);
      await spectator.fixture.whenStable();
      spectator.detectChanges();

      expect(isNavItemHighlighted('Dashboard')).toBe(true);
    });

    it('does not highlight Dashboard when user navigates elsewhere', async () => {
      await router.navigate(['/credentials/users']);
      await spectator.fixture.whenStable();
      spectator.detectChanges();

      expect(isNavItemHighlighted('Dashboard')).toBe(false);
    });
  });
});
