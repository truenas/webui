import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject, OnDestroy, OnInit, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormControl, NonNullableFormBuilder, ReactiveFormsModule, Validators,
} from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { TnAutocompleteComponent, TnButtonComponent, TnDialog, TnIconComponent, TnTestIdDirective } from '@truenas/ui-components';
import {
  isArray, isEqual, isPlainObject, unset,
} from 'lodash-es';
import {
  BehaviorSubject, EMPTY, Observable, of, Subject, Subscription, timer,
} from 'rxjs';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  filter, map, switchMap, take, tap,
} from 'rxjs/operators';
import { customApp } from 'app/constants/catalog.constants';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { ApiErrorName } from 'app/enums/api.enum';
import { DynamicFormSchemaType } from 'app/enums/dynamic-form-schema-type.enum';
import { JobExceptionType } from 'app/enums/response-error-type.enum';
import { Role } from 'app/enums/role.enum';
import { isFailedJobError } from 'app/helpers/api.helper';
import { helptextApps } from 'app/helptext/apps/apps';
import { AppDetailsRouteParams } from 'app/interfaces/app-details-route-params.interface';
import {
  ChartFormValue,
  ChartFormValues,
  App,
  ChartSchema,
  ChartSchemaNode,
} from 'app/interfaces/app.interface';
import { CatalogApp } from 'app/interfaces/catalog.interface';
import {
  AddListItemEvent,
  DeleteListItemEvent,
  DynamicWizardSchema,
} from 'app/interfaces/dynamic-form-schema.interface';
import { Job } from 'app/interfaces/job.interface';
import { Option } from 'app/interfaces/option.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { CustomUntypedFormField } from 'app/modules/forms/ix-dynamic-form/components/ix-dynamic-form/classes/custom-untyped-form-field';
import {
  IxDynamicWizardComponent,
} from 'app/modules/forms/ix-dynamic-form/components/ix-dynamic-wizard/ix-dynamic-wizard.component';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { IxValidatorsService } from 'app/modules/forms/ix-forms/services/ix-validators.service';
import { forbiddenAsyncValues, forbiddenValuesError } from 'app/modules/forms/ix-forms/validators/forbidden-values-validation/forbidden-values-validation';
import { LoaderService } from 'app/modules/loader/loader.service';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { ReadOnlyComponent } from 'app/modules/page-header/readonly-badge/readonly-badge.component';
import { UnsavedChangesService } from 'app/modules/unsaved-changes/unsaved-changes.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { DockerHubRateInfoDialog } from 'app/pages/apps/components/dockerhub-rate-limit-info-dialog/dockerhub-rate-limit-info-dialog.component';
import { AppMetadataCardComponent } from 'app/pages/apps/components/installed-apps/app-metadata-card/app-metadata-card.component';
import { ApplicationsService } from 'app/pages/apps/services/applications.service';
import { DockerStore } from 'app/pages/apps/store/docker.store';
import { extractAppVersion } from 'app/pages/apps/utils/version-formatting.utils';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { PathConflictOptions, PathConflicts, PathConflictsService } from 'app/services/path-conflicts/path-conflicts.service';
import { AppSchemaService } from 'app/services/schema/app-schema.service';

@Component({
  selector: 'ix-app-wizard',
  templateUrl: './app-wizard.component.html',
  styleUrls: ['./app-wizard.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PageHeaderComponent,
    ReadOnlyComponent,
    IxFormComponent,
    TnAutocompleteComponent,
    AppMetadataCardComponent,
    TnButtonComponent,
    RequiresRolesDirective,
    AsyncPipe,
    TranslateModule,
    ReactiveFormsModule,
    TnIconComponent,
    IxDynamicWizardComponent,
    TnTestIdDirective,
  ],
})
export class AppWizardComponent implements OnInit, OnDestroy {
  private formBuilder = inject(NonNullableFormBuilder);
  private dialogService = inject(DialogService);
  private appSchemaService = inject(AppSchemaService);
  private validatorsService = inject(IxValidatorsService);
  private translate = inject(TranslateService);
  private cdr = inject(ChangeDetectorRef);
  private activatedRoute = inject(ActivatedRoute);
  private appService = inject(ApplicationsService);
  private loader = inject(LoaderService);
  private router = inject(Router);
  private errorHandler = inject(ErrorHandlerService);
  private dockerStore = inject(DockerStore);
  private api = inject(ApiService);
  private pathConflicts = inject(PathConflictsService);
  private authService = inject(AuthService);
  private tnDialog = inject(TnDialog);
  private unsavedChangesService = inject(UnsavedChangesService);
  private destroyRef = inject(DestroyRef);

  private readonly ixForm = viewChild(IxFormComponent);

  appId: string;
  train: string;
  config: Record<string, ChartFormValue>;
  catalogApp: CatalogApp;
  isLoading = true;
  appsLoaded = false;
  isNew = true;
  dynamicSection: DynamicWizardSchema[] = [];
  rootDynamicSection: DynamicWizardSchema[] = [];
  subscription = new Subscription();
  chartSchema: ChartSchema['schema'];
  initialFormValue: ChartFormValues;

  forbiddenAppNames$ = this.appService.getAllApps().pipe(map((apps) => apps.map((app) => app.name)));

  form = this.formBuilder.group<ChartFormValues>({
    release_name: '',
  });

  searchControl = this.formBuilder.control('');
  searchOptions: Option[] = [];

  readonly helptext = helptextApps;

  private _pageTitle$ = new BehaviorSubject<string>('...');
  pageTitle$ = this._pageTitle$.asObservable().pipe(
    filter(Boolean),
    map((name) => {
      if (name?.toLocaleLowerCase() === 'iX App'.toLocaleLowerCase()) {
        return `${this.titlePrefix} ${this.translate.instant('Custom App')}`;
      }
      return `${this.titlePrefix} ${name}`;
    }),
  );

  protected readonly requiredRoles = [Role.AppsWrite];

  get titlePrefix(): string {
    return this.isNew ? this.translate.instant('Install') : this.translate.instant('Edit');
  }

  get showAppMetadata(): boolean {
    return Boolean(this.catalogApp?.app_metadata && this.form?.controls['show_metadata']?.value);
  }

  get hasRequiredRoles(): Observable<boolean> {
    return this.authService.hasRole(this.requiredRoles);
  }

  ngOnInit(): void {
    this.getDockerHubRateLimitInfo();
    this.listenForRouteChanges();
    this.handleSearchControl();
  }

  ngOnDestroy(): void {
    if (this.subscription) {
      this.subscription.unsubscribe();
    }
  }

  canDeactivate(): Observable<boolean> {
    const hasChanges = !isEqual(this.initialFormValue, this.form.getRawValue()) && this.form.dirty;

    return hasChanges ? this.unsavedChangesService.showConfirmDialog() : of(true);
  }

  onSectionClick(sectionName: string): void {
    const nextElement = document.getElementById(sectionName);
    if (!nextElement) {
      return;
    }

    nextElement.scrollIntoView({ block: 'center' });
    nextElement.classList.add('highlighted');

    timer(999)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => nextElement.classList.remove('highlighted'));
  }

  checkSectionInvalid(section: DynamicWizardSchema): boolean {
    return !section.schema.every((item) => !this.form.controls[item.controlName].invalid);
  }

  private loadApplicationForCreation(): void {
    this.isNew = true;
    this.isLoading = true;
    this.appService
      .getCatalogAppDetails(this.appId, this.train)
      .pipe(this.loader.withLoader(), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (app) => {
          this.setAppForCreation({
            ...app,
            schema: app.versions?.[app.latest_version]?.schema,
          });
          this.afterAppLoaded();
        },
        error: (error: unknown) => this.afterAppLoadError(error),
      });
  }

  updateSearchOption(): void {
    this.searchOptions = this.appSchemaService.getSearchOptions(this.dynamicSection, this.form.value);
  }

  addItem(event: AddListItemEvent): void {
    this.appSchemaService.addFormListItem({
      event: {
        ...event,
        schema: event.schema.map((item) => ({ ...item, schema: { ...item.schema, immutable: false } })),
      },
      isNew: true,
      isParentImmutable: false,
    });
  }

  deleteItem(event: DeleteListItemEvent): void {
    this.appSchemaService.deleteFormListItem(event);
  }

  private getFieldsHiddenOnForm(data: unknown, deleteField$: Subject<string>, path = ''): void {
    if (path) {
      // eslint-disable-next-line no-restricted-syntax
      const formField = this.form.get(path) as CustomUntypedFormField;
      formField?.hidden$?.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((hidden) => {
        if (hidden) {
          deleteField$.next(path);
        }
      });
    }
    if (isPlainObject(data)) {
      Object.keys(data as Record<string, unknown>).forEach((key) => {
        this.getFieldsHiddenOnForm((data as Record<string, unknown>)[key], deleteField$, path ? path + '.' + key : key);
      });
    }
    if (isArray(data)) {
      for (let i = 0; i < data.length; i++) {
        this.getFieldsHiddenOnForm(data[i], deleteField$, `${path}.${i}`);
      }
    }
  }

  /** Whether the wrapping `<ix-form>` will accept a submit right now; drives the Install/Update button. */
  protected canSubmit(): boolean {
    return this.ixForm()?.canSubmit() ?? false;
  }

  /**
   * Installing/updating runs behind the job dialog, which reports progress and the outcome itself
   * and is followed by a navigation to the installed app — hence `suppressSuccessSnackbar` and a
   * null success message.
   */
  protected handleSubmit = (): SubmitResult => {
    const data = this.buildPayload();
    let check$: Observable<PathConflicts>;
    let job$: (options: PathConflictOptions) => Observable<Job>;

    if (this.isNew) {
      const version = data.version;
      delete data.version;
      const appCreate = {
        values: data,
        catalog_app: this.catalogApp.name,
        app_name: data.release_name,
        train: this.train,
        version,
      };
      check$ = this.api.call('app.path_compatibility_checks', [appCreate]);
      job$ = (options) => this.api.job('app.create', [appCreate, options]);
    } else {
      delete data.release_name;
      const appName = this.config.release_name as string;
      check$ = this.api.call('app.path_compatibility_checks', [{ values: data }, appName]);
      job$ = (options) => this.api.job('app.update', [appName, { values: data }, options]);
    }

    return {
      // Host paths shared with a share or task are confirmed before the job dialog opens.
      request$: this.pathConflicts.confirmConflicts(check$).pipe(
        switchMap((options) => this.dialogService.jobDialog(job$(options), {
          title: this.isNew
            ? this.translate.instant(helptextApps.installing)
            : this.translate.instant(helptextApps.updating),
        }).afterClosed()),
        catchError((error: unknown) => {
          // The app library rejecting the values (e.g. an invalid port) fails with just the reason.
          // Any other exception that escapes the job is reported as EINVAL too, so only a CallError counts.
          if (
            isFailedJobError(error)
            && error.apiErrorDetails?.errname === ApiErrorName.Validation
            && error.job.exc_info?.type === JobExceptionType.CallError
          ) {
            this.dialogService.warn(
              this.isNew ? this.translate.instant('Cannot Install App') : this.translate.instant('Cannot Update App'),
              error.apiErrorDetails.reason.replace('[EINVAL] ', ''),
            );
          } else {
            this.errorHandler.showErrorModal(error);
          }
          return EMPTY;
        }),
      ),
      successMessage: null,
      onSuccess: () => this.onSuccess(),
    };
  };

  /**
   * Serializes the form and drops the fields the schema currently hides. `hidden$` answers
   * synchronously, so the subject is drained and torn down before the payload is returned.
   */
  private buildPayload(): ChartFormValues {
    const data = this.appSchemaService.serializeFormValue(this.form.getRawValue(), this.chartSchema) as ChartFormValues;

    const deleteField$ = new Subject<string>();
    const subscription = deleteField$.subscribe((fieldToBeDeleted) => {
      const keys = fieldToBeDeleted.split('.');
      unset(data, keys);
    });

    this.getFieldsHiddenOnForm(data, deleteField$);
    deleteField$.complete();
    subscription.unsubscribe();

    return data;
  }

  private onSuccess(): void {
    this.form.markAsPristine();
    this.dialogService.closeAllDialogs();
    this.router.navigate(['/apps/installed', this.train, this.appId]);
  }

  private listenForRouteChanges(): void {
    this.activatedRoute.parent.params
      .pipe(
        filter((params: AppDetailsRouteParams) => !!params.appId && !!params.train),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ train, appId }) => {
        this.appId = appId;
        this.train = train;
        this.isLoading = false;
        this.cdr.markForCheck();

        if (this.activatedRoute.routeConfig?.path?.endsWith('install')) {
          this.loadApplicationForCreation();
        }

        if (this.activatedRoute.routeConfig?.path?.endsWith('edit')) {
          this.loadApplicationForEdit();
        }
      });
  }

  private loadApplicationForEdit(): void {
    this.isNew = false;
    this.isLoading = true;
    this.appService
      .getApp(this.appId)
      .pipe(this.loader.withLoader(), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (releases) => {
          this.setAppForEdit(releases[0]);
          this.afterAppLoaded();
        },
        error: (error: unknown) => this.afterAppLoadError(error),
      });
  }

  private setAppForCreation(catalogApp: CatalogApp): void {
    this.rootDynamicSection = [];
    this.catalogApp = catalogApp;
    this._pageTitle$.next(this.catalogApp.title || this.catalogApp.name);
    let hideVersion = false;
    if (this.catalogApp.name === customApp) {
      hideVersion = true;
    }
    const versionKeys: string[] = [];
    Object.keys(this.catalogApp?.versions || {}).forEach((versionKey) => {
      if (this.catalogApp.versions[versionKey].healthy) {
        versionKeys.push(versionKey);
      }
    });

    this.form.addControl(
      'version',
      new FormControl(catalogApp.latest_version, { nonNullable: true, validators: [Validators.required] }),
    );
    this.form.addControl(
      'release_name',
      new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    );
    this.form.controls.release_name.setValidators(
      this.validatorsService.withMessage(
        Validators.pattern('^[a-z]([a-z0-9-]*[a-z0-9])?$'),
        this.translate.instant(this.helptext.appWizard.nameGroup.nameValidationRules),
      ),
    );
    this.form.controls.release_name.setAsyncValidators(forbiddenAsyncValues(this.forbiddenAppNames$));
    this.form.controls.release_name.updateValueAndValidity();
    this.listenForVersionChanges();

    this.rootDynamicSection.push({
      name: 'Application name',
      description: '',
      help: '',
      schema: [
        {
          controlName: 'release_name',
          type: DynamicFormSchemaType.Input,
          title: helptextApps.appForm.releaseName.placeholder,
          required: true,
          tooltip: helptextApps.appForm.releaseName.tooltip,
        },
        {
          controlName: 'version',
          type: DynamicFormSchemaType.Select,
          title: helptextApps.appWizard.nameGroup.version,
          required: true,
          tooltip: T('Version shows the upstream application version. Revision shows the TrueNAS catalog revision.'),
          options: of(versionKeys.map((version) => {
            const versionInfo = this.catalogApp.versions[version];
            const appVersion = extractAppVersion(versionInfo.human_version, version);
            return {
              value: version,
              label: `Version: ${appVersion} / Revision: ${version}`,
            };
          })),
          hidden: hideVersion,
        },
      ],
    });

    this.buildDynamicForm(catalogApp.schema);

    if (catalogApp?.app_metadata) {
      const controlName = 'show_metadata';
      this.form.addControl(controlName, this.formBuilder.control(true, []));
      this.rootDynamicSection.push({
        name: 'Application Metadata',
        description: '',
        help: this.translate.instant('This information is provided by the catalog maintainer.'),
        schema: [
          {
            controlName,
            title: 'Show Metadata',
            type: DynamicFormSchemaType.Checkbox,
            hidden: true,
          },
        ],
      });
    }

    if (this.catalogApp.name !== customApp) {
      this.form.patchValue({ release_name: this.catalogApp.name });
      this.forbiddenAppNames$.pipe(
        map((forbiddenNames) => {
          return forbiddenValuesError(forbiddenNames, false, this.form.controls.release_name);
        }),
        tap((errors) => {
          this.form.controls.release_name.setErrors(errors);
          this.form.controls.release_name.markAsDirty();
          this.form.controls.release_name.markAsTouched();
          this.cdr.markForCheck();
        }),
        takeUntilDestroyed(this.destroyRef),
      ).subscribe();
    }

    this.initialFormValue = this.form.getRawValue();
  }

  private setAppForEdit(app: App): void {
    this.rootDynamicSection = [];
    this.isNew = false;
    this.config = { ...app.config, release_name: app.id };

    this._pageTitle$.next(app.metadata.title || app.name);

    this.form.addControl('release_name', new FormControl(app.name, {
      nonNullable: true,
      validators: [Validators.required],
    }));

    this.rootDynamicSection.push({
      name: 'Application name',
      description: '',
      help: '',
      schema: [
        {
          controlName: 'release_name',
          type: DynamicFormSchemaType.Input,
          title: helptextApps.appForm.releaseName.placeholder,
          required: true,
          editable: false,
        },
      ],
    });

    this.buildDynamicForm(app.version_details.schema);
    this.initialFormValue = this.form.getRawValue();
  }

  private afterAppLoaded(): void {
    this.appsLoaded = true;
    this.isLoading = false;
    this.checkIfPoolIsSet();
    this.cdr.markForCheck();
  }

  private afterAppLoadError(error: unknown): void {
    this.router.navigate(['/apps', 'available']).then(() => {
      this.errorHandler.showErrorModal(error);
    });
  }

  private buildDynamicForm(schema: ChartSchema['schema']): void {
    if (this.chartSchema?.questions) {
      this.chartSchema.questions.forEach((question) => this.form.removeControl(question.variable));
    }

    this.dynamicSection = [];
    this.dynamicSection.push(...this.rootDynamicSection);
    this.chartSchema = schema;

    try {
      schema.groups.forEach((group) => {
        this.dynamicSection.push({ ...group, help: group.description, schema: [] });
      });
      schema.questions.forEach((question) => {
        if (this.dynamicSection.find((section) => section.name === question.group)) {
          this.addFormControls(question);
          this.addFormSchema(question, question.group);
        }
      });
      this.dynamicSection = this.dynamicSection.filter((section) => section.schema.length > 0);
      if (!this.isNew && this.config && this.form) {
        this.config = this.appSchemaService.restoreKeysFromFormGroup(this.config, this.form);
        this.form.patchValue(this.config);
      }
      this.updateSearchOption();
    } catch (error: unknown) {
      console.error(error);
      this.dialogService.error({
        title: helptextApps.appForm.parseError.title,
        message: helptextApps.appForm.parseError.message,
      });
    }
  }

  private addFormControls(chartSchemaNode: ChartSchemaNode): void {
    this.subscription.add(
      this.appSchemaService.getNewFormControlChangesSubscription({
        chartSchemaNode,
        formGroup: this.form,
        config: this.config,
        isNew: this.isNew,
        isParentImmutable: false,
      }),
    );
  }

  private addFormSchema(chartSchemaNode: ChartSchemaNode, group: string): void {
    this.dynamicSection.forEach((section) => {
      if (section.name === group) {
        section.schema = section.schema.concat(this.appSchemaService.transformNode(chartSchemaNode, this.isNew, false));
      }
    });
  }

  private checkIfPoolIsSet(): void {
    if (!this.dockerStore.selectedPool()) {
      this.router.navigate(['/apps/available', this.train, this.appId]);
    }
  }

  private handleSearchControl(): void {
    this.searchControl.valueChanges.pipe(
      debounceTime(100),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((value) => {
      const option = this.searchOptions.find((opt) => opt.value === value)
        || this.searchOptions.find((opt) => opt.label.toLocaleLowerCase() === value.toLocaleLowerCase());

      if (option) {
        const path = String(option.value).split('.');
        path.forEach((id, idx) => {
          if (idx === path.length - 1) {
            this.onSectionClick(id);
          }
        });
      }
    });
  }

  private listenForVersionChanges(): void {
    this.form.controls.version?.valueChanges
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((version) => {
        this.catalogApp = { ...this.catalogApp, schema: this.catalogApp.versions[version].schema };
        this.buildDynamicForm(this.catalogApp.schema);
      });
  }

  private getDockerHubRateLimitInfo(): void {
    this.api.call('app.image.dockerhub_rate_limit').pipe(takeUntilDestroyed(this.destroyRef)).subscribe((info) => {
      if (Number(info.remaining_pull_limit) < 5) {
        this.tnDialog.open(DockerHubRateInfoDialog, {
          data: info,
        });
      }
    });
  }
}
