import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnCardComponent,
  TnIconComponent,
  TnListComponent,
  TnListItemComponent,
  TnTooltipDirective,
} from '@truenas/ui-components';
import { Role } from 'app/enums/role.enum';
import { helptextGlobal } from 'app/helptext/global-helptext';
import { AuthService } from 'app/modules/auth/auth.service';
import { ContainersStore } from 'app/pages/containers/stores/containers.store';
import { isContainerRunning } from 'app/pages/containers/utils/container-status.utils';

@Component({
  selector: 'ix-container-tools',
  templateUrl: './container-tools.component.html',
  styleUrls: ['./container-tools.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnCardComponent,
    TnListComponent,
    TnListItemComponent,
    TnIconComponent,
    TnTooltipDirective,
    TranslateModule,
  ],
})
export class ContainerToolsComponent {
  private containersStore = inject(ContainersStore);
  private router = inject(Router);
  private authService = inject(AuthService);

  protected readonly container = this.containersStore.selectedContainer;

  // The container console connects through the same `web_shell`-gated endpoint as the
  // system shell, and that endpoint also requires the container write role. A user lacking
  // either can't open it regardless of state.
  private readonly hasWebShellAccess = toSignal(this.authService.hasWebShellAccess$, { initialValue: false });
  private readonly hasContainerWriteRole = toSignal(
    this.authService.hasRole([Role.ContainerWrite]),
    { initialValue: false },
  );

  protected readonly canAccessShell = computed(() => this.hasWebShellAccess() && this.hasContainerWriteRole());

  // The shell needs a live init process, so RUNNING is the only state it can attach to -
  // a SUSPENDED container is as unreachable as a stopped one.
  private readonly isRunning = computed(() => isContainerRunning(this.container()));

  protected readonly canOpenShell = computed(() => this.canAccessShell() && this.isRunning());

  protected readonly shellTooltip = computed(() => {
    if (!this.hasWebShellAccess()) {
      return helptextGlobal.webShellAccessDenied;
    }
    if (!this.hasContainerWriteRole()) {
      return helptextGlobal.shellAccessDenied;
    }
    return this.isRunning() ? '' : T('Container is not running');
  });

  protected openShell(containerId: number): void {
    this.router.navigate(['/containers', 'view', containerId, 'shell']);
  }
}
