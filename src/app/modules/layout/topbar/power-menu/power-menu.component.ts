import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnDialog,
  TnIconButtonComponent,
  TnMenuComponent,
  TnMenuItemComponent,
  TnMenuTriggerDirective,
} from '@truenas/ui-components';
import { filter } from 'rxjs/operators';
import { RoleLockPipe } from 'app/directives/requires-roles/role-lock.pipe';
import { UiSearchDirective } from 'app/directives/ui-search.directive';
import { Role } from 'app/enums/role.enum';
import { helptextTopbar } from 'app/helptext/topbar';
import { powerMenuElements } from 'app/modules/layout/topbar/power-menu/power-menu.elements';
import { RebootOrShutdownDialog } from 'app/modules/layout/topbar/reboot-or-shutdown-dialog/reboot-or-shutdown-dialog.component';

@Component({
  selector: 'ix-power-menu',
  templateUrl: './power-menu.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    RoleLockPipe,
    TnIconButtonComponent,
    TnMenuComponent,
    TnMenuItemComponent,
    TnMenuTriggerDirective,
    TranslateModule,
    UiSearchDirective,
  ],
})
export class PowerMenuComponent {
  private tnDialog = inject(TnDialog);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  protected readonly tooltips = helptextTopbar.tooltips;
  protected readonly requiredRoles = [Role.FullAdmin];
  protected searchableElements = powerMenuElements;

  onReboot(): void {
    this.tnDialog.open<RebootOrShutdownDialog, boolean, string>(RebootOrShutdownDialog, {
      width: '430px',
    }).closed.pipe(
      filter(Boolean),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((reason: string) => {
      this.router.navigate(['/system-tasks/restart'], {
        skipLocationChange: true,
        queryParams: { reason },
      });
    });
  }

  onShutdown(): void {
    this.tnDialog.open<RebootOrShutdownDialog, boolean, string>(RebootOrShutdownDialog, {
      width: '430px',
      data: true,
    }).closed.pipe(
      filter(Boolean),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((reason: string) => {
      this.router.navigate(['/system-tasks/shutdown'], {
        skipLocationChange: true,
        queryParams: { reason },
      });
    });
  }
}
