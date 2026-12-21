import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent, TnCardComponent, TnDialog, TnIconComponent, TnTestIdDirective, TnTooltipDirective,
} from '@truenas/ui-components';
import { ImgFallbackModule } from 'ngx-img-fallback';
import { NgxSkeletonLoaderModule } from 'ngx-skeleton-loader';
import { appImagePlaceholder } from 'app/constants/catalog.constants';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { Role } from 'app/enums/role.enum';
import { LoadingState, toLoadingState } from 'app/helpers/operators/to-loading-state.helper';
import { App } from 'app/interfaces/app.interface';
import { AppBulkUpdateComponent } from 'app/pages/apps/components/installed-apps/app-bulk-update/app-bulk-update.component';
import { AppUpgradeService } from 'app/pages/apps/services/app-upgrade.service';
import { WidgetResourcesService } from 'app/pages/dashboard/services/widget-resources.service';
import { WidgetComponent } from 'app/pages/dashboard/types/widget-component.interface';
import { SlotSize } from 'app/pages/dashboard/types/widget.interface';
import {
  AppUpdateChange, AppUpdateKind, getAppUpdateChange,
} from 'app/pages/dashboard/widgets/apps/widget-app-updates/app-update-change.utils';
import { appUpdatesWidget } from 'app/pages/dashboard/widgets/apps/widget-app-updates/widget-app-updates.definition';

interface AppUpdateRow {
  app: App;
  change: AppUpdateChange;
}

/** How many rows fit in each size. Past it, the last row gives way to a summary of the rest. */
const maxRowsBySize: Record<SlotSize, number> = {
  [SlotSize.Full]: 5,
  [SlotSize.Half]: 3,
  [SlotSize.Quarter]: 0,
};

@Component({
  selector: 'ix-widget-app-updates',
  templateUrl: './widget-app-updates.component.html',
  styleUrls: ['./widget-app-updates.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnCardComponent,
    TnButtonComponent,
    TnIconComponent,
    TnTestIdDirective,
    TnTooltipDirective,
    RequiresRolesDirective,
    RouterLink,
    NgTemplateOutlet,
    ImgFallbackModule,
    NgxSkeletonLoaderModule,
    TranslateModule,
  ],
})
export class WidgetAppUpdatesComponent implements WidgetComponent {
  private resources = inject(WidgetResourcesService);
  private appUpgrade = inject(AppUpgradeService);
  private tnDialog = inject(TnDialog);
  private destroyRef = inject(DestroyRef);

  size = input.required<SlotSize>();

  protected readonly name = appUpdatesWidget.name;
  protected readonly requiredRoles = [Role.AppsWrite];
  protected readonly SlotSize = SlotSize;
  protected readonly AppUpdateKind = AppUpdateKind;
  protected readonly installedAppsLink = ['/apps', 'installed'];
  protected readonly discoverAppsLink = ['/apps', 'available'];
  protected readonly skeletonRows = [1, 2, 3, 4];
  protected readonly imagePlaceholder = appImagePlaceholder;

  private readonly appsState = toSignal(
    this.resources.installedApps$.pipe(toLoadingState()),
    { initialValue: { isLoading: true } as LoadingState<App[]> },
  );

  protected readonly isLoading = computed(() => this.appsState().isLoading);
  protected readonly hasError = computed(() => Boolean(this.appsState().error));
  protected readonly appsCount = computed(() => this.appsState().value?.length ?? 0);

  protected readonly updates = computed<AppUpdateRow[]>(() => {
    return (this.appsState().value ?? [])
      .filter((app) => app.upgrade_available)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((app) => ({ app, change: getAppUpdateChange(app) }));
  });

  protected readonly shownRows = computed(() => {
    const maxRows = maxRowsBySize[this.size()];
    const updates = this.updates();
    return updates.length > maxRows ? updates.slice(0, maxRows - 1) : updates;
  });

  protected readonly hiddenRows = computed(() => this.updates().slice(this.shownRows().length));
  protected readonly hiddenNames = computed(() => this.hiddenRows().map((row) => row.app.name).join(', '));

  protected appLink(app: App): string[] {
    return ['/apps', 'installed', app.metadata.train, app.name];
  }

  protected onUpdateAll(): void {
    this.tnDialog.open(AppBulkUpdateComponent, { data: this.updates().map((row) => row.app) })
      .closed
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe();
  }

  protected onUpdate(app: App): void {
    this.appUpgrade.upgrade(app).pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
  }
}
