import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, signal, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { form, FormRoot } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent,
  TnCardComponent,
  TnCardFooterActionsDirective,
  TnCardHeaderActionsDirective,
  TnEmptyComponent,
  TnFormFieldComponent,
  TnMenuComponent,
  TnMenuItemComponent,
  TnMenuTriggerDirective,
  TnProgressBarComponent,
  TnSelectComponent, TnTestIdDirective,
} from '@truenas/ui-components';
import { forkJoin, of } from 'rxjs';
import { map } from 'rxjs/operators';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { AlertLevel } from 'app/enums/alert-level.enum';
import { AlertPolicy } from 'app/enums/alert-policy.enum';
import { Role } from 'app/enums/role.enum';
import { helptextAlertSettings } from 'app/helptext/system/alert-settings';
import {
  AlertCategory, AlertClassesUpdate, toAlertCategories,
} from 'app/interfaces/alert.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ignoreTranslation } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

interface AlertClassModel {
  level: AlertLevel;
  policy: AlertPolicy;
}

/** One row per alert class, keyed by the class id. */
type AlertClassesModel = Record<string, AlertClassModel>;

@Component({
  selector: 'ix-alert-config-form',
  templateUrl: './alert-config-form.component.html',
  styleUrls: ['./alert-config-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnTestIdDirective,
    AsyncPipe,
    TnCardComponent,
    TnCardHeaderActionsDirective,
    TnCardFooterActionsDirective,
    TnProgressBarComponent,
    TnEmptyComponent,
    TnButtonComponent,
    TnMenuTriggerDirective,
    TnMenuComponent,
    TnMenuItemComponent,
    signalFormImports,
    FormRoot,
    TnFormFieldComponent,
    TnSelectComponent,
    RequiresRolesDirective,
    TranslateModule,
  ],
})
export class AlertConfigFormComponent implements OnInit {
  private api = inject(ApiService);
  private dialogService = inject(DialogService);
  private errorHandler = inject(ErrorHandlerService);
  protected translate = inject(TranslateService);
  private snackbarService = inject(SnackbarService);
  private destroyRef = inject(DestroyRef);

  protected readonly requiredRoles = [Role.AlertWrite];

  protected categories: AlertCategory[] = [];
  protected selectedCategory: AlertCategory | undefined = undefined;
  private readonly model = signal<AlertClassesModel>({});
  protected readonly form = form(this.model);

  /**
   * What each class is set to when middleware has no override for it: the class's own level, sent immediately.
   * Save sends only what differs from these, so setting a class back to its default drops its override.
   */
  private defaults: AlertClassesModel = {};
  protected isFormLoading = signal(false);
  protected readonly helptext = helptextAlertSettings;

  protected readonly levelOptions$ = of([
    { label: this.translate.instant('INFO'), value: AlertLevel.Info },
    { label: this.translate.instant('NOTICE'), value: AlertLevel.Notice },
    { label: this.translate.instant('WARNING'), value: AlertLevel.Warning },
    { label: this.translate.instant('ERROR'), value: AlertLevel.Error },
    { label: this.translate.instant('CRITICAL'), value: AlertLevel.Critical },
    { label: this.translate.instant('ALERT'), value: AlertLevel.Alert },
    { label: this.translate.instant('EMERGENCY'), value: AlertLevel.Emergency },
  ]);

  protected readonly policyOptions$ = this.api.call('alert.list_policies').pipe(
    map((policyList) => {
      return policyList.map((policy) => ({ label: ignoreTranslation(policy), value: policy }));
    }),
  );

  ngOnInit(): void {
    this.isFormLoading.set(true);

    forkJoin([
      this.api.call('alert.list_categories').pipe(map(toAlertCategories)),
      this.api.call('alertclasses.config'),
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ([categories, alertConfig]) => {
          this.categories = categories;

          if (categories.length) {
            this.selectedCategory = categories[0];
          }

          const defaults: AlertClassesModel = {};
          const model: AlertClassesModel = {};
          categories.forEach((category) => {
            category.classes.forEach((cls) => {
              if (defaults[cls.id]) {
                return;
              }
              // The API types `level`/`policy` with its own enums, which carry the same values as ours.
              const saved = alertConfig.classes[cls.id] as Partial<AlertClassModel> | undefined;
              defaults[cls.id] = { level: cls.level, policy: AlertPolicy.Immediately };
              model[cls.id] = {
                level: saved?.level ?? cls.level,
                policy: saved?.policy ?? AlertPolicy.Immediately,
              };
            });
          });

          this.defaults = defaults;
          this.model.set(model);
          this.isFormLoading.set(false);
        },
        error: (error: unknown) => {
          this.isFormLoading.set(false);
          this.errorHandler.showErrorModal(error);
        },
      });
  }

  protected onCategoryChanged(category: AlertCategory): void {
    this.selectedCategory = category;
  }

  protected onSubmit(): void {
    this.isFormLoading.set(true);
    const payload: AlertClassesUpdate = { classes: {} };
    Object.entries(this.model()).forEach(([className, { level, policy }]) => {
      const defaults = this.defaults[className];
      if (level !== defaults.level) {
        payload.classes[className] = { ...payload.classes[className], level };
      }
      if (policy !== defaults.policy) {
        payload.classes[className] = { ...payload.classes[className], policy };
      }
    });

    this.api.call('alertclasses.update', [payload]).pipe(
      this.errorHandler.withErrorHandler(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.snackbarService.success(this.translate.instant('Settings saved.'));
    }).add(() => {
      this.isFormLoading.set(false);
    });
  }
}
