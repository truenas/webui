import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, OnInit, signal, untracked, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import {
  disabled, FieldTree, form, pattern, required, SchemaPath,
} from '@angular/forms/signals';
import { ActivatedRoute, Router } from '@angular/router';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { TnAutocompleteComponent, TnButtonComponent, TnDialog, TnIconComponent, TnTestIdDirective } from '@truenas/ui-components';
import { isArray, isEqual, isPlainObject, unset } from 'lodash-es';
import {
  BehaviorSubject, EMPTY, Observable, of, timer,
} from 'rxjs';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  filter, map, switchMap,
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
import {
  IxDynamicWizardComponent,
} from 'app/modules/forms/ix-dynamic-form/components/ix-dynamic-wizard/ix-dynamic-wizard.component';
import { DynamicFormTree, DynamicFormValue } from 'app/modules/forms/ix-dynamic-form/dynamic-form.types';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import {
  activeValue, fieldAt, FieldPath, toFormModel,
} from 'app/modules/forms/signal-forms/signal-forms.utils';
import { validateNotInAsync } from 'app/modules/forms/signal-forms/signal-validators';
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
import { applyAppSchema } from 'app/services/schema/app-schema.rules';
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
export class AppWizardComponent implements OnInit {
  private dialogService = inject(DialogService);
  private appSchemaService = inject(AppSchemaService);
  private translate = inject(TranslateService);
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
  protected readonly catalogApp = signal<CatalogApp | null>(null);
  protected readonly isLoading = signal(true);
  protected readonly appsLoaded = signal(false);
  protected readonly isNew = signal(true);

  /** The schema of the installed app, or of the catalog version picked in the form. */
  private readonly chartSchema = signal<ChartSchema['schema'] | null>(null);

  protected readonly dynamicSection = signal<DynamicWizardSchema[]>([]);

  private readonly forbiddenAppNames$ = this.appService.getAllApps().pipe(map((apps) => apps.map((app) => app.name)));

  /**
   * The app's name and version, with the answers to its questions next to them. Which keys there are depends on the
   * loaded schema, hence the loose type; {@link applyAppSchema} gives the questions their rules.
   */
  private readonly model = signal<DynamicFormValue>({ release_name: '' });

  protected readonly form: DynamicFormTree = form(this.model, (path) => {
    const name = path.release_name as SchemaPath<string>;
    required(name);
    pattern(name, /^[a-z]([a-z0-9-]*[a-z0-9])?$/, {
      message: () => (this.translate.instant(this.helptext.appWizard.nameGroup.nameValidationRules)),
    });
    validateNotInAsync(name, this.forbiddenAppNames$, { when: () => this.isNew() });
    disabled(name, { when: () => !this.isNew() });

    required(path.version, { when: () => this.isNew() });

    applyAppSchema(path, {
      questions: () => this.chartSchema()?.questions ?? [],
      isNew: () => this.isNew(),
      form: () => this.form,
    });
  });

  private initialFormValue = '';

  // Sends the two search boxes' text to `handleSearchControl`; not part of the form.
  protected readonly searchControl = new FormControl('', { nonNullable: true });

  protected readonly searchOptions = computed<Option[]>(() => {
    return this.appSchemaService.getSearchOptions(this.dynamicSection(), activeValue(this.form) as ChartFormValues);
  }, { equal: isEqual });

  // Built once per app, so that changing its version does not recreate the select the user is in.
  private readonly rootSections = computed(() => this.getRootSections());

  private readonly selectedVersion = computed(() => this.model().version as string | undefined);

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
    return this.isNew() ? this.translate.instant('Install') : this.translate.instant('Edit');
  }

  get hasRequiredRoles(): Observable<boolean> {
    return this.authService.hasRole(this.requiredRoles);
  }

  constructor() {
    effect(() => {
      const version = this.selectedVersion();
      untracked(() => this.onVersionSelected(version));
    });
  }

  ngOnInit(): void {
    this.getDockerHubRateLimitInfo();
    this.listenForRouteChanges();
    this.handleSearchControl();
  }

  canDeactivate(): Observable<boolean> {
    const hasChanges = this.form().dirty() && this.initialFormValue !== JSON.stringify(this.model());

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
    return section.schema.some((item) => this.fieldAt([item.controlName])?.().invalid());
  }

  private loadApplicationForCreation(): void {
    this.isNew.set(true);
    this.isLoading.set(true);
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

  protected addItem(event: AddListItemEvent): void {
    this.appSchemaService.addFormListItem(event);
  }

  protected deleteItem(event: DeleteListItemEvent): void {
    this.appSchemaService.deleteFormListItem(event);
  }

  private fieldAt(path: FieldPath): FieldTree<unknown> | null {
    return fieldAt(this.form as FieldTree<unknown>, path);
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

    if (this.isNew()) {
      const version = data.version;
      delete data.version;
      const appCreate = {
        values: data,
        catalog_app: this.catalogApp().name,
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
          title: this.isNew()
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
              this.isNew() ? this.translate.instant('Cannot Install App') : this.translate.instant('Cannot Update App'),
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
   * Serializes the whole form, locked answers included, then drops the questions a `show_if` hides. In that order,
   * because the serializer tells a list of plain values from a list of dicts by the number of keys in a row.
   */
  private buildPayload(): ChartFormValues {
    const data = this.appSchemaService.serializeFormValue(
      toFormModel(this.model()) as ChartFormValues,
      this.chartSchema(),
    ) as ChartFormValues;

    this.getHiddenPaths(data).forEach((path) => unset(data, path));

    return data;
  }

  private getHiddenPaths(data: unknown, path: FieldPath = []): FieldPath[] {
    if (path.length && this.fieldAt(path)?.().hidden()) {
      return [path];
    }
    if (isArray(data)) {
      return data.flatMap((item, index) => this.getHiddenPaths(item, [...path, index]));
    }
    if (isPlainObject(data)) {
      return Object.entries(data as object).flatMap(([key, value]) => this.getHiddenPaths(value, [...path, key]));
    }
    return [];
  }

  private onSuccess(): void {
    this.form().reset();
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
        this.isLoading.set(false);

        if (this.activatedRoute.routeConfig?.path?.endsWith('install')) {
          this.loadApplicationForCreation();
        }

        if (this.activatedRoute.routeConfig?.path?.endsWith('edit')) {
          this.loadApplicationForEdit();
        }
      });
  }

  private loadApplicationForEdit(): void {
    this.isNew.set(false);
    this.isLoading.set(true);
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
    const isCustomApp = catalogApp.name === customApp;
    this.config = undefined;
    this.catalogApp.set(catalogApp);
    this._pageTitle$.next(catalogApp.title || catalogApp.name);

    this.buildDynamicForm(catalogApp.schema, {
      release_name: isCustomApp ? '' : catalogApp.name,
      version: catalogApp.latest_version,
    });

    if (!isCustomApp) {
      // The suggested name may be taken by an installed app, which has to show without touching the field.
      this.fieldAt(['release_name'])().markAsTouched();
    }
  }

  private setAppForEdit(app: App): void {
    this.config = { ...app.config, release_name: app.id };
    this.catalogApp.set(null);
    this._pageTitle$.next(app.metadata.title || app.name);

    this.buildDynamicForm(app.version_details.schema, { release_name: app.id });
  }

  /** The sections above the app's own: its name and, for a new app, the version to install. */
  private getRootSections(): DynamicWizardSchema[] {
    const isNew = this.isNew();
    const sections: DynamicWizardSchema[] = [{
      name: 'Application name',
      description: '',
      help: '',
      schema: [{
        controlName: 'release_name',
        type: DynamicFormSchemaType.Input,
        title: helptextApps.appForm.releaseName.placeholder,
        required: true,
        ...(isNew ? { tooltip: helptextApps.appForm.releaseName.tooltip } : {}),
      }],
    }];
    if (!isNew) {
      return sections;
    }

    const healthyVersions = Object.entries(this.catalogApp().versions ?? {}).filter(([, version]) => version.healthy);
    sections[0].schema.push({
      controlName: 'version',
      type: DynamicFormSchemaType.Select,
      title: helptextApps.appWizard.nameGroup.version,
      required: true,
      tooltip: T('Version shows the upstream application version. Revision shows the TrueNAS catalog revision.'),
      options: of(healthyVersions.map(([revision, { human_version: humanVersion }]) => ({
        value: revision,
        label: `Version: ${extractAppVersion(humanVersion, revision)} / Revision: ${revision}`,
      }))),
    });

    return sections;
  }

  private afterAppLoaded(): void {
    this.initialFormValue = JSON.stringify(this.model());
    this.appsLoaded.set(true);
    this.isLoading.set(false);
    this.checkIfPoolIsSet();
  }

  private afterAppLoadError(error: unknown): void {
    this.router.navigate(['/apps', 'available']).then(() => {
      this.errorHandler.showErrorModal(error);
    });
  }

  /**
   * Shows the questions of `schema`, answered from the installed app's config or the schema's defaults.
   *
   * @param ownValues The values of the form's own fields, which are not questions of the app.
   */
  private buildDynamicForm(schema: ChartSchema['schema'], ownValues: DynamicFormValue): void {
    const sections = [...this.rootSections()];
    this.chartSchema.set(schema);
    this.model.set(ownValues);

    try {
      const groups = schema.groups.map((group) => group.name);
      // A question of an unknown group has nowhere to be shown, so it is not submitted either.
      const questions = schema.questions.filter((question) => groups.includes(question.group));

      schema.groups.forEach((group) => {
        sections.push({
          ...group,
          help: group.description,
          schema: questions
            .filter((question) => question.group === group.name)
            .flatMap((question) => this.appSchemaService.transformNode(question, this.isNew(), false)),
        });
      });
      this.model.set({
        ...ownValues,
        ...this.appSchemaService.buildFormValue(questions, { config: this.config, isNew: this.isNew() }),
      });
    } catch (error: unknown) {
      console.error(error);
      this.dialogService.error({
        title: helptextApps.appForm.parseError.title,
        message: helptextApps.appForm.parseError.message,
      });
    }

    this.dynamicSection.set(sections.filter((section) => section.schema.length > 0));
    this.form().reset();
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
      const option = this.searchOptions().find((opt) => opt.value === value)
        || this.searchOptions().find((opt) => opt.label.toLocaleLowerCase() === value.toLocaleLowerCase());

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

  /** Another version may ask other questions, so they start over with its defaults. The app's name is kept. */
  private onVersionSelected(version: string | undefined): void {
    const schema = this.catalogApp()?.versions?.[version]?.schema;
    if (!this.isNew() || !schema || schema === this.chartSchema()) {
      return;
    }
    this.buildDynamicForm(schema, { release_name: this.model().release_name, version });
    this.fieldAt(['release_name'])().markAsTouched();
    this.fieldAt(['version'])().markAsDirty();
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
