import {
  ChangeDetectionStrategy, Component, computed, inject, input, OnInit, signal,
} from '@angular/core';
import { form, readonly, required } from '@angular/forms/signals';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
} from '@truenas/ui-components';
import {
  filter, map, Observable, switchMap,
} from 'rxjs';
import { CodeEditorLanguage } from 'app/enums/code-editor-language.enum';
import { Role } from 'app/enums/role.enum';
import { jsonToYaml } from 'app/helpers/json-to-yaml.helper';
import { App } from 'app/interfaces/app.interface';
import { Job } from 'app/interfaces/job.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxCodeEditorComponent } from 'app/modules/forms/controls/ix-code-editor/ix-code-editor.component';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  FormSubmitEvent, IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { validateNotInAsync } from 'app/modules/forms/signal-forms/signal-validators';
import { ApiService } from 'app/modules/websocket/api.service';
import { ApplicationsService } from 'app/pages/apps/services/applications.service';
import { PathConflictOptions, PathConflicts, PathConflictsService } from 'app/services/path-conflicts/path-conflicts.service';

interface CustomAppFormModel {
  release_name: string;
  custom_compose_config_string: string;
}

@Component({
  selector: 'ix-custom-app-form',
  templateUrl: './custom-app-form.component.html',
  styleUrls: ['./custom-app-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IxFormComponent,
    signalFormImports,
    TranslateModule,
    TnFormFieldComponent,
    TnFormSectionComponent,
    TnInputComponent,
    IxCodeEditorComponent,
  ],
  providers: [SignalFormErrors],
})
export class CustomAppFormComponent extends IxFormHostForm<boolean, CustomAppFormModel> implements OnInit {
  private serverErrors = inject(SignalFormErrors);
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  private pathConflicts = inject(PathConflictsService);
  private dialogService = inject(DialogService);
  private appService = inject(ApplicationsService);
  private router = inject(Router);

  /** Provided by the `<tn-side-panel>` host in edit mode. */
  readonly app = input<App | undefined>(undefined);

  readonly requiredRoles = [Role.AppsWrite];
  protected readonly CodeEditorLanguage = CodeEditorLanguage;

  protected readonly isNew = computed(() => !this.app());

  protected existingApp: App | undefined;

  private readonly appNames$ = this.appService.getAllApps().pipe(map((apps) => apps.map((app) => app.name)));

  private readonly model = signal<CustomAppFormModel>({
    release_name: '',
    custom_compose_config_string: '\n\n',
  });

  protected readonly form = form(this.model, (path) => {
    readonly(path.release_name, { when: () => !this.isNew() });
    required(path.release_name);
    validateNotInAsync(path.release_name, this.appNames$, { when: () => this.isNew() });
    required(path.custom_compose_config_string);
    this.serverErrors.apply(path);
  });

  ngOnInit(): void {
    this.existingApp = this.app();

    if (this.existingApp?.id) {
      this.loadExistingApp(this.existingApp.id);
    }
  }

  /**
   * The custom app's YAML config isn't on the app record the opener passes in, so edit mode
   * re-reads the app before patching. Routed through `loadFormConfig` so the panel shows its
   * loader, Save stays disabled until the real config is on screen, and a failed read offers a
   * retry instead of silently saving the empty defaults.
   */
  private loadExistingApp(appId: string): void {
    this.loadFormConfig(
      this.appService.getApp(appId).pipe(filter((apps) => apps.length > 0)),
      ([app]) => {
        this.existingApp = app;
        this.model.set({
          release_name: app.id,
          custom_compose_config_string: jsonToYaml(app.config),
        });
      },
    );
  }

  /**
   * Both paths run behind the job dialog, which reports progress and the outcome itself and is
   * followed by a navigation to the app — hence `suppressSuccessSnackbar` and a null message.
   */
  protected handleSubmit = ({ allValues }: FormSubmitEvent<CustomAppFormModel>): SubmitResult => {
    const appCreate = {
      custom_app: true,
      app_name: allValues.release_name,
      custom_compose_config_string: allValues.custom_compose_config_string,
    };
    const appUpdate = { custom_compose_config_string: allValues.custom_compose_config_string };
    const check$: Observable<PathConflicts> = this.isNew()
      ? this.api.call('app.path_compatibility_checks', [appCreate])
      : this.api.call('app.path_compatibility_checks', [appUpdate, allValues.release_name]);
    const job$ = (options: PathConflictOptions): Observable<Job> => (this.isNew()
      ? this.api.job('app.create', [appCreate, options])
      : this.api.job('app.update', [allValues.release_name, appUpdate, options]));

    return {
      // Host paths shared with a share or task are confirmed before the job dialog opens.
      request$: this.pathConflicts.confirmConflicts(check$).pipe(
        switchMap((options) => this.dialogService.jobDialog(job$(options), {
          title: this.translate.instant('Custom App'),
          canMinimize: false,
          description: this.isNew()
            ? this.translate.instant('Creating custom app')
            : this.translate.instant('Updating custom app'),
        }).afterClosed()),
      ),
      successMessage: null,
      onSuccess: () => this.navigateToApp(),
    };
  };

  private navigateToApp(): void {
    if (this.existingApp) {
      this.router.navigate(['/apps', 'installed', this.existingApp.metadata.train, this.existingApp.name]);
    } else {
      this.router.navigate(['/apps', 'installed']);
    }
  }
}
