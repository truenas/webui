import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { AsyncPipe, KeyValue, KeyValuePipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, inject, signal, TrackByFunction,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnButtonComponent,
  TnDialogShellComponent,
  TnExpansionPanelComponent,
  TnFormFieldComponent,
  TnIconComponent,
  TnSelectComponent,
  TnTestIdDirective,
} from '@truenas/ui-components';
import { ImgFallbackModule } from 'ngx-img-fallback';
import { NgxSkeletonLoaderModule } from 'ngx-skeleton-loader';
import {
  filter, last, map, Observable, of, pairwise, startWith, switchMap, take, tap,
} from 'rxjs';
import { appImagePlaceholder } from 'app/constants/catalog.constants';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { AppState } from 'app/enums/app-state.enum';
import { Role } from 'app/enums/role.enum';
import { App, AppUpgradeParams } from 'app/interfaces/app.interface';
import { AppUpgradeSummary } from 'app/interfaces/application.interface';
import { CoreBulkResponse } from 'app/interfaces/core-bulk.interface';
import { Option } from 'app/interfaces/option.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { BulkListItemComponent } from 'app/modules/lists/bulk-list-item/bulk-list-item.component';
import { BulkListItem, BulkListItemState } from 'app/modules/lists/bulk-list-item/bulk-list-item.interface';
import { FakeProgressBarComponent } from 'app/modules/loader/components/fake-progress-bar/fake-progress-bar.component';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { ApplicationsService } from 'app/pages/apps/services/applications.service';
import { analyzeVersionChange } from 'app/pages/apps/utils/version-comparison.utils';
import { extractAppVersion, formatVersionWithRevision, resolveAppVersion } from 'app/pages/apps/utils/version-formatting.utils';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

enum UpdateTargetType {
  AppVersion = 'appVersion',
  Revision = 'revision',
  Images = 'images',
}

/** What an app's update installs, as its row's header says it. */
type UpdateTarget
  = | { type: UpdateTargetType.AppVersion; appVersion: string }
    | { type: UpdateTargetType.Revision; from: string; to: string }
    | { type: UpdateTargetType.Images };

@Component({
  selector: 'ix-app-bulk-update',
  templateUrl: './app-bulk-update.component.html',
  styleUrls: ['./app-bulk-update.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    TnDialogShellComponent,
    ReactiveFormsModule,
    TnTestIdDirective,
    TranslateModule,
    TnExpansionPanelComponent,
    FakeProgressBarComponent,
    BulkListItemComponent,
    TnIconComponent,
    ImgFallbackModule,
    KeyValuePipe,
    TnFormFieldComponent,
    TnSelectComponent,
    RequiresRolesDirective,
    TnButtonComponent,
    FormActionsComponent,
    NgxSkeletonLoaderModule,
  ],
})
export class AppBulkUpdateComponent {
  private formBuilder = inject(FormBuilder);
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  protected dialogRef = inject<DialogRef<unknown, AppBulkUpdateComponent>>(DialogRef);
  private appService = inject(ApplicationsService);
  private snackbar = inject(SnackbarService);
  private errorHandler = inject(ErrorHandlerService);
  private apps = inject<App[]>(DIALOG_DATA);
  private destroyRef = inject(DestroyRef);
  private dialogService = inject(DialogService);

  readonly expandedItems = signal<string[]>([]);
  readonly loadingMap = signal<Map<string, boolean>>(new Map());
  protected readonly isSubmitted = signal(false);
  protected readonly stoppedAppNames = signal<string[]>([]);
  private wasCloseDisabled: boolean | undefined;

  form = this.formBuilder.group<Record<string, string>>({});
  bulkItems = new Map<string, BulkListItem<App>>();
  optionsMap = new Map<string, Observable<Option[]>>();
  upgradeSummaryMap = new Map<string, AppUpgradeSummary>();

  readonly trackByKey: TrackByFunction<KeyValue<string, BulkListItem<App>>> = (_, entry) => entry.key;
  readonly imagePlaceholder = appImagePlaceholder;
  protected readonly UpdateTargetType = UpdateTargetType;
  protected readonly requiredRoles = [Role.AppsWrite];

  constructor() {
    this.apps = this.apps.filter((app) => app.upgrade_available);

    this.setInitialValues();
    this.detectFormChanges();
  }

  hasErrors(name: string): boolean {
    const item = this.bulkItems.get(name);
    if (!item) {
      return false;
    }
    return item.state === BulkListItemState.Error && Boolean(item.message);
  }

  onExpand(row: KeyValue<string, BulkListItem<App>>): void {
    this.expandedItems.set([...this.expandedItems(), row.key]);
    if (this.upgradeSummaryMap.has(row.key)) {
      return;
    }

    this.getUpgradeSummary(row.value.item);
  }

  isItemExpanded(row: KeyValue<string, BulkListItem<App>>): boolean {
    return this.expandedItems().includes(row.key);
  }

  hasMultipleVersionOptions(appName: string): boolean {
    const summary = this.upgradeSummaryMap.get(appName);
    return (summary?.available_versions_for_upgrade?.length || 0) > 1;
  }

  protected readonly extractAppVersion = extractAppVersion;

  getVersionInfo(app: App, appName: string): {
    currentAppVersion: string;
    currentCatalogVersion: string;
    latestAppVersion: string;
    latestCatalogVersion: string;
    hasAppVersionChange: boolean;
  } {
    const currentAppVersion = extractAppVersion(app.human_version, app.version);
    const currentCatalogVersion = app.version;

    const summary = this.upgradeSummaryMap.get(appName);
    const selectedVersion = this.form.value[appName];

    // Find the selected version's app_version from available_versions_for_upgrade
    const selectedAvailableVersion = summary?.available_versions_for_upgrade?.find(
      (vrs) => vrs.version === selectedVersion,
    );
    const directAppVersion = selectedAvailableVersion?.app_version
      ?? (selectedVersion === summary?.latest_version ? summary?.latest_app_version : undefined);
    const selectedHumanVersion = selectedAvailableVersion?.human_version ?? summary?.latest_human_version;
    const latestAppVersion = resolveAppVersion({
      appVersion: directAppVersion,
      humanVersion: selectedHumanVersion,
      libraryVersion: summary?.latest_version || app.latest_version,
    });
    const latestCatalogVersion = selectedVersion || app.latest_version;

    return {
      currentAppVersion,
      currentCatalogVersion,
      latestAppVersion,
      latestCatalogVersion,
      hasAppVersionChange: currentAppVersion !== latestAppVersion,
    };
  }

  /**
   * What the update installs, without loading the upgrade summary: the app version when it changes,
   * otherwise the revision. A custom app updated only for newer images has no version to move to.
   * Follows the version picked in an expanded row, whose summary has loaded by then.
   */
  protected getUpdateTarget(app: App): UpdateTarget {
    const targetVersion = this.form.value[app.name] || app.latest_version;
    if (!targetVersion) {
      return { type: UpdateTargetType.Images };
    }

    const targetAppVersion = this.getTargetAppVersion(app, targetVersion);
    const change = analyzeVersionChange({
      ...app,
      latest_version: targetVersion,
      latest_app_version: targetAppVersion,
    });
    if (change.hasAppVersionChange && targetAppVersion) {
      return { type: UpdateTargetType.AppVersion, appVersion: targetAppVersion };
    }
    if (change.hasRevisionChange) {
      return { type: UpdateTargetType.Revision, from: app.version, to: targetVersion };
    }
    return { type: UpdateTargetType.Images };
  }

  private getTargetAppVersion(app: App, version: string): string | undefined {
    if (version === app.latest_version && app.latest_app_version) {
      return app.latest_app_version;
    }

    const picked = this.upgradeSummaryMap.get(app.name)?.available_versions_for_upgrade?.find(
      (option) => option.version === version,
    );
    if (!picked) {
      return undefined;
    }
    return resolveAppVersion({
      appVersion: picked.app_version,
      humanVersion: picked.human_version,
      libraryVersion: picked.version,
    });
  }

  private getUpgradeSummary(app: App, version?: string): void {
    const name = app.name;
    this.loadingMap.update((currentMap) => new Map(currentMap).set(name, true));

    this.appService
      .getAppUpgradeSummary(name, version)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (summary) => {
          const availableOptions = summary.available_versions_for_upgrade?.map((item) => {
            // Use app_version from API if available for accurate display
            const humanVersionForLabel = item.app_version
              ? `${item.app_version}_${item.version}`
              : item.human_version;

            // Format label consistently: "Version: X / Revision: Y"
            const label = formatVersionWithRevision(item.version, humanVersionForLabel);

            return { value: item.version, label } as Option;
          }) || [];
          this.upgradeSummaryMap.set(name, summary);
          this.optionsMap.set(name, of(availableOptions));
          this.form.patchValue({
            [name]: version || String(availableOptions[0].value),
          });
          this.loadingMap.update((currentMap) => new Map(currentMap).set(name, false));
        },
        error: (error: unknown) => {
          this.loadingMap.update((currentMap) => new Map(currentMap).set(name, false));
          const item = this.bulkItems.get(name);
          if (item) {
            item.state = BulkListItemState.Error;
            item.message = error instanceof Error ? error.message : T('Failed to load upgrade information');
          }
        },
      });
  }

  originalOrder(): number {
    return 0;
  }

  onSubmit(): void {
    // The dialog shows the start's progress, so it stays open until the update is submitted.
    this.wasCloseDisabled = this.dialogRef.disableClose;
    this.dialogRef.disableClose = true;
    this.isSubmitted.set(true);
    Object.keys(this.form.value).forEach((name) => this.setItemState(name, BulkListItemState.Running));

    // Middleware only updates a running app, so stopped apps are started first.
    // An app that fails to start is left out of the update and reported once the rest are submitted.
    this.startStoppedApps()
      .pipe(
        switchMap((startErrors) => {
          const names = Object.keys(this.form.value).filter((name) => !startErrors.has(name));
          if (!names.length) {
            return of(startErrors);
          }
          return this.api.job('core.bulk', ['app.upgrade', this.getUpgradePayload(names)]).pipe(
            take(1),
            tap(() => {
              this.snackbar.success(
                this.translate.instant('Updating Apps. Please check on the progress in Task Manager.'),
              );
            }),
            map(() => startErrors),
          );
        }),
        tap({ error: () => this.resetSubmission() }),
        this.errorHandler.withErrorHandler(),
        // Not bound to the dialog's lifetime: once apps have been started, their update is sent
        // even if the dialog goes away, say on navigation. The chain ends after the update is submitted.
      )
      .subscribe((startErrors) => {
        this.dialogRef.close(true);
        if (startErrors.size) {
          this.reportStartErrors(startErrors);
        }
      });
  }

  /** Starts the stopped apps and resolves to the error of each app that did not start, by name. */
  private startStoppedApps(): Observable<Map<string, string>> {
    const names = this.stoppedAppNames();
    if (!names.length) {
      return of(new Map<string, string>());
    }

    return this.api.job('core.bulk', ['app.start', names.map((name) => [name])]).pipe(
      last(),
      map((job) => {
        const errors = new Map<string, string>();
        (job.result as CoreBulkResponse[]).forEach((response, index) => {
          if (response.error) {
            errors.set(names[index], response.error);
          }
        });
        // An app that started is running now, so a retry after a failed update does not start it again.
        this.stoppedAppNames.set(names.filter((name) => errors.has(name)));
        return errors;
      }),
    );
  }

  private reportStartErrors(startErrors: Map<string, string>): void {
    this.dialogService.error([...startErrors].map(([name, error]) => ({
      title: this.translate.instant('Could not start {app}, so it was not updated', { app: name }),
      message: error,
    })));
  }

  private getUpgradePayload(names: string[]): AppUpgradeParams[] {
    return names.map((name) => {
      const params: AppUpgradeParams = [name];
      if (this.expandedItems().includes(name)) {
        params.push({ app_version: this.form.value[name] || undefined });
      }
      return params;
    });
  }

  private resetSubmission(): void {
    Object.keys(this.form.value).forEach((name) => this.setItemState(name, BulkListItemState.Initial));
    this.isSubmitted.set(false);
    this.dialogRef.disableClose = this.wasCloseDisabled;
  }

  private setItemState(name: string, state: BulkListItemState): void {
    const item = this.bulkItems.get(name);
    if (item) {
      this.bulkItems.set(name, { ...item, state });
    }
  }

  private setInitialValues(): void {
    this.apps.forEach((app) => {
      this.bulkItems.set(app.name, { state: BulkListItemState.Initial, item: app });
      this.form.addControl(app.name, this.formBuilder.control<string>(app.latest_version));
    });
    this.stoppedAppNames.set(this.apps.filter((app) => app.state === AppState.Stopped).map((app) => app.name));
  }

  private detectFormChanges(): void {
    this.form.valueChanges
      .pipe(
        startWith(this.form.value),
        pairwise(),
        map(([oldValues, newValues]) => {
          return Object.entries(newValues).find(([app, version]) => oldValues[app] !== version);
        }),
        filter(Boolean),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(([appName, version]) => {
        const app = this.bulkItems.get(appName)?.item;
        if (app) {
          this.getUpgradeSummary(app, version || undefined);
        }
      });
  }
}
