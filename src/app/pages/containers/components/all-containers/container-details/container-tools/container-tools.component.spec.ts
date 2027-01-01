import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal } from '@angular/core';
import { Router } from '@angular/router';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnIconHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { MockAuthService } from 'app/core/testing/classes/mock-auth.service';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ContainerStatus } from 'app/enums/container.enum';
import { Role } from 'app/enums/role.enum';
import { helptextGlobal } from 'app/helptext/global-helptext';
import { Container } from 'app/interfaces/container.interface';
import { LoggedInUser } from 'app/interfaces/ds-cache.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import {
  ContainerToolsComponent,
} from 'app/pages/containers/components/all-containers/container-details/container-tools/container-tools.component';
import { ContainersStore } from 'app/pages/containers/stores/containers.store';
import { fakeContainer } from 'app/pages/containers/utils/fake-container.utils';

describe('ContainerToolsComponent', () => {
  let spectator: Spectator<ContainerToolsComponent>;
  let loader: HarnessLoader;

  const runningContainer = fakeContainer({
    id: 1,
    status: { state: ContainerStatus.Running, pid: 123, domain_state: null },
  });

  const selectedContainer = signal<Container>(runningContainer);

  const createComponent = createComponentFactory({
    component: ContainerToolsComponent,
    providers: [
      mockProvider(ContainersStore, { selectedContainer }),
      mockProvider(Router, { navigate: jest.fn() }),
      mockAuth(),
    ],
  });

  const denyWebShellAccess = (): void => {
    spectator.inject(MockAuthService).setUser({
      privilege: {
        roles: { $set: [Role.FullAdmin] },
        web_shell: false,
      },
    } as LoggedInUser);
    spectator.detectChanges();
  };

  beforeEach(() => {
    selectedContainer.set(runningContainer);
  });

  describe('shell', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows a Shell row with a trailing icon', async () => {
      expect(spectator.query('tn-list-item')).toHaveText('Shell');
      expect(spectator.query('tn-list-item')).toHaveAttribute('data-test', 'link-open-shell');

      const icon = await loader.getHarness(TnIconHarness);
      expect(await icon.getName()).toBe('console-line');
    });

    it('navigates to the shell when the Shell row is clicked', () => {
      spectator.click('tn-list-item');

      expect(spectator.inject(Router).navigate).toHaveBeenCalledWith(['/containers', 'view', 1, 'shell']);
    });

    it('does not navigate when the container is not running', () => {
      selectedContainer.set(fakeContainer({
        id: 1,
        status: { state: ContainerStatus.Stopped, pid: null, domain_state: null },
      }));
      spectator.detectChanges();

      spectator.click('tn-list-item');

      expect(spectator.inject(Router).navigate).not.toHaveBeenCalled();
    });

    it('marks the Shell row aria-disabled only while it cannot be opened', () => {
      expect(spectator.query('tn-list-item')).toHaveAttribute('aria-disabled', 'false');

      selectedContainer.set(fakeContainer({
        id: 1,
        status: { state: ContainerStatus.Stopped, pid: null, domain_state: null },
      }));
      spectator.detectChanges();

      expect(spectator.query('tn-list-item')).toHaveAttribute('aria-disabled', 'true');
    });

    it('locks the Shell row with a lock icon when the user lacks web_shell access', async () => {
      denyWebShellAccess();

      const icon = await loader.getHarness(TnIconHarness);
      expect(await icon.getName()).toBe('lock');
    });

    it('does not navigate when the user lacks web_shell access', () => {
      denyWebShellAccess();

      spectator.click('tn-list-item');

      expect(spectator.inject(Router).navigate).not.toHaveBeenCalled();
    });
  });

  // MockAuthService.hasRole() always resolves true, so mock AuthService directly.
  describe('without the container write role', () => {
    const createDeniedComponent = createComponentFactory({
      component: ContainerToolsComponent,
      providers: [
        mockProvider(ContainersStore, { selectedContainer }),
        mockProvider(Router, { navigate: jest.fn() }),
        mockProvider(AuthService, { hasRole: () => of(false), hasWebShellAccess$: of(true) }),
      ],
    });

    beforeEach(() => {
      spectator = createDeniedComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('locks the Shell row and names the missing permission', async () => {
      const icon = await loader.getHarness(TnIconHarness);

      expect(await icon.getName()).toBe('lock');
      expect(spectator.query(`[aria-label="${helptextGlobal.shellAccessDenied}"]`)).toExist();
      expect(spectator.query('tn-list-item')).toHaveAttribute('aria-disabled', 'true');
    });

    it('does not navigate when the Shell row is clicked', () => {
      spectator.click('tn-list-item');

      expect(spectator.inject(Router).navigate).not.toHaveBeenCalled();
    });
  });
});
