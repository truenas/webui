import { AsyncPipe } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  Injector,
  OnInit,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  disabled, FieldTree, form, hidden, max, min, required, SchemaPath, validate, validateAsync,
} from '@angular/forms/signals';
import { Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType, TnBannerComponent, TnFormErrorsComponent, TnCheckboxComponent, TnChipInputComponent, TnDialog,
  TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
  TnFilePickerComponent,
} from '@truenas/ui-components';
import {
  endWith, Observable, of, Subject,
} from 'rxjs';
import {
  debounceTime, filter, map, switchMap, take, tap,
} from 'rxjs/operators';
import { ApiErrorName } from 'app/enums/api.enum';
import { DatasetPreset } from 'app/enums/dataset.enum';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { JobExceptionType } from 'app/enums/response-error-type.enum';
import { Role } from 'app/enums/role.enum';
import { ServiceName, ServiceOperation } from 'app/enums/service-name.enum';
import { ServiceStatus } from 'app/enums/service-status.enum';
import {
  extractApiErrorDetails, isApiCallError, isApiErrorDetails, isFailedJobError,
} from 'app/helpers/api.helper';
import { mapToOptionsWithHoverTooltips } from 'app/helpers/options.helper';
import { helptextSharingSmb } from 'app/helptext/sharing';
import { SelectOption } from 'app/interfaces/option.interface';
import {
  externalSmbSharePath,
  FcpSmbShareOptions,
  smbSharePurposeTooltips, SmbSharePurpose, smbSharePurposeLabels, SmbShare,
  TimeMachineSmbShareOptions,
  LegacySmbShareOptions, SmbShareOptions, toSmbShare, toSmbShareCreateArgs,
} from 'app/interfaces/smb-share.interface';
import { ExplorerNodeData } from 'app/interfaces/tree-node.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { CreateDatasetActionPipe, ExplorerDatasetProperties } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { IxGroupChipsComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-group-chips.component';
import { defaultDebounceTimeMs } from 'app/modules/forms/ix-forms/ix-forms.constants';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import {
  activeValue, fieldAt, patchModelValue, toFormModel,
} from 'app/modules/forms/signal-forms/signal-forms.utils';
import { requiredList } from 'app/modules/forms/signal-forms/signal-validators';
import { validatePrincipalExists } from 'app/modules/forms/signal-forms/validate-principal-exists';
import { LoaderService } from 'app/modules/loader/loader.service';
import {
  advancedModeFooterAction, SidePanelFooterAction,
} from 'app/modules/slide-ins/form-side-panel/side-panel-footer-actions';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { RestartSmbDialog } from 'app/pages/sharing/smb/smb-form/restart-smb-dialog/restart-smb-dialog.component';
import { presetEnabledFields } from 'app/pages/sharing/smb/smb-form/smb-form-presets';
import { SmbUsersWarningComponent } from 'app/pages/sharing/smb/smb-form/smb-users-warning/smb-users-warning.component';
import { SmbValidationService } from 'app/pages/sharing/smb/smb-form/smb-validator.service';
import { validateNotRootDataset } from 'app/pages/sharing/utils/root-datasets-validator';
import { DatasetService } from 'app/services/dataset/dataset.service';
import { EntitlementsService } from 'app/services/entitlements.service';
import { FilesystemService } from 'app/services/filesystem.service';
import { PathConflictOptions, PathConflictsService } from 'app/services/path-conflicts/path-conflicts.service';
import { checkIfServiceIsEnabled } from 'app/store/services/services.actions';
import { ServicesState } from 'app/store/services/services.reducer';
import { selectService } from 'app/store/services/services.selectors';

/**
 * Every field the form has, flat: the share's own fields at the top, and the purpose's options next to them
 * rather than under `options`. {@link SmbFormComponent.handleSubmit} moves the options back.
 */
export interface SmbFormModel {
  // Common for all share purposes
  purpose: SmbSharePurpose | null;
  name: string;
  path: string | null;
  enabled: boolean;
  comment: string;
  readonly: boolean;
  browsable: boolean;
  access_based_share_enumeration: boolean;
  audit: {
    enable: boolean;
    watch_list: string[];
    ignore_list: string[];
  };

  // Only relevant to legacy shares
  recyclebin: boolean;
  path_suffix: string | null;
  hostsallow: string[];
  hostsdeny: string[];
  guestok: boolean;
  durablehandle: boolean;
  shadowcopy: boolean;
  fsrvp: boolean;
  home: boolean;
  acl: boolean;
  timemachine: boolean;
  afp: boolean;
  auxsmbconf: string;

  // Other purpose-specific fields
  timemachine_quota: number | null;
  aapl_name_mangling: boolean;
  vuid: string | null;
  auto_snapshot: boolean;
  auto_dataset_creation: boolean;
  dataset_naming_schema: string | null;
  grace_period: number;
  auto_quota: number | null;
  remote_path: string[];
}

type PresetField = (typeof presetFields)[number];

/** Every field some purpose turns on. A field outside the current purpose's list is hidden and not sent. */
const presetFields = [
  ...new Set(Object.values(presetEnabledFields).flat()),
] as (keyof SmbFormModel)[];

const defaultModel: SmbFormModel = {
  purpose: SmbSharePurpose.DefaultShare,
  name: '',
  path: '',
  enabled: true,
  comment: '',
  readonly: false,
  browsable: true,
  access_based_share_enumeration: false,
  audit: {
    enable: false,
    watch_list: [],
    ignore_list: [],
  },
  recyclebin: false,
  path_suffix: null,
  hostsallow: [],
  hostsdeny: [],
  guestok: false,
  durablehandle: false,
  shadowcopy: false,
  fsrvp: false,
  home: false,
  acl: false,
  timemachine: false,
  afp: false,
  auxsmbconf: '',
  timemachine_quota: null,
  aapl_name_mangling: false,
  vuid: null,
  auto_snapshot: false,
  auto_dataset_creation: false,
  dataset_naming_schema: null,
  grace_period: 900,
  auto_quota: null,
  remote_path: [],
};

/** The fields on screen without Advanced Settings; see {@link SmbFormComponent.hasAdvancedErrors}. */
const basicFields = new Set<keyof SmbFormModel>(['purpose', 'path', 'name', 'comment', 'enabled', 'remote_path']);

const uuid4Pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const remotePathPattern = /^(([a-zA-Z0-9.-]+|(?:\d{1,3}\.){3}\d{1,3})\\[a-zA-Z0-9$_.-]+)(,\s*([a-zA-Z0-9.-]+|(?:\d{1,3}\.){3}\d{1,3})\\[a-zA-Z0-9$_.-]+)*$/;

function isFieldEnabledForPurpose(field: string, purpose: SmbSharePurpose | null): boolean {
  return presetEnabledFields[purpose]?.includes(field as never) ?? false;
}

@Component({
  selector: 'ix-smb-form',
  templateUrl: './smb-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TnChipInputComponent,
    IxGroupChipsComponent,
    TnFormErrorsComponent,
    TranslateModule,
    AsyncPipe,
    TnBannerComponent,
    SmbUsersWarningComponent,
  ],
  providers: [SignalFormErrors],
})
export class SmbFormComponent extends IxFormHostForm<boolean, SmbFormModel> implements OnInit {
  private api = inject(ApiService);
  private entitlements = inject(EntitlementsService);
  private tnDialog = inject(TnDialog);
  private dialogService = inject(DialogService);
  private datasetService = inject(DatasetService);
  private pathConflicts = inject(PathConflictsService);
  private translate = inject(TranslateService);
  private router = inject(Router);
  protected loader = inject(LoaderService);
  private serverErrors = inject(SignalFormErrors);
  private filesystemService = inject(FilesystemService);
  private snackbar = inject(SnackbarService);
  private store$ = inject<Store<ServicesState>>(Store);
  private smbValidationService = inject(SmbValidationService);
  private injector = inject(Injector);

  private destroyRef = inject(DestroyRef);

  /** Edit/default data supplied by the `<tn-side-panel>` host. */
  readonly smbShareData = input<{
    existingSmbShare?: SmbShare;
    defaultSmbShare?: SmbShare;
  } | undefined>(undefined);

  protected readonly InputType = InputType;

  private existingSmbShare: SmbShare | undefined;
  private defaultSmbShare: SmbShare | undefined;

  protected SmbPresetType = SmbSharePurpose;
  protected isAdvancedMode = signal(false);
  protected readonly helptextSharingSmb = helptextSharingSmb;
  readonly requiredRoles = [Role.SharingSmbWrite, Role.SharingWrite];

  /** The Advanced/Basic toggle rendered in the `<tn-side-panel>` footer (before Save). */
  private readonly advancedToggle = advancedModeFooterAction(this.isAdvancedMode);

  get footerActions(): SidePanelFooterAction[] {
    return this.advancedToggle();
  }

  private wasStripAclWarningShown = false;
  private wasManglingWarningShown = false;

  title: string = helptextSharingSmb.formTitleAdd;

  createDatasetProps: ExplorerDatasetProperties = {
    share_type: DatasetPreset.Smb,
  };

  private readonly model = signal<SmbFormModel>(toFormModel(defaultModel));

  /**
   * The model as last reacted to, or `null` until the form has loaded. See {@link reactToChanges}: the
   * difference between this and the model is what the user just changed.
   */
  private lastSeen: SmbFormModel | null = null;

  protected readonly form = form(this.model, (path) => {
    required(path.name);
    validateAsync(path.name, {
      // An edited share keeps its own name without asking.
      params: ({ value }) => {
        const name = value();
        return name && name !== this.existingSmbShare?.name ? name : undefined;
      },
      debounce: defaultDebounceTimeMs,
      factory: (name) => rxResource({
        params: name,
        stream: ({ params }) => (params ? this.smbValidationService.checkName(params) : of(null)),
      }),
      onSuccess: (errors) => {
        const message = (errors?.customValidator as { message?: string } | undefined)?.message;
        return message ? { kind: 'customValidator', message } : null;
      },
      onError: () => null,
    });

    required(path.path);
    // An edited share may keep the root dataset it already points at.
    validateNotRootDataset(path.path, () => (this.existingSmbShare ? [this.existingSmbShare.path] : []));

    // A purpose decides which options exist: the rest are hidden, so they neither validate nor reach the payload.
    presetFields.forEach((field) => {
      hidden(path[field] as SchemaPath<unknown>, {
        when: ({ valueOf }) => !isFieldEnabledForPurpose(field, valueOf(path.purpose)),
      });
    });
    // Final Cut Pro needs name mangling, so the checkbox shows it on and locked; the payload adds it back.
    disabled(path.aapl_name_mangling, {
      when: ({ valueOf }) => valueOf(path.purpose) === SmbSharePurpose.FcpShare,
    });

    validate(path.vuid, ({ value }) => {
      if (!value() || uuid4Pattern.test(value())) {
        return null;
      }
      return { kind: 'pattern', message: this.translate.instant('Enter a valid UUID4 string.') };
    });
    min(path.grace_period, 60);
    max(path.grace_period, 15552000);

    requiredList(path.remote_path);
    // Checked as one comma-separated string, as `Validators.pattern` read the list.
    validate(path.remote_path, ({ value }) => {
      if (!value().length || remotePathPattern.test(value().join(','))) {
        return null;
      }
      return {
        kind: 'pattern',
        message: this.translate.instant('Invalid remote path. Valid examples: SERVER\\SHARE or 192.168.0.1\\SHARE'),
      };
    });

    validate(path.audit, ({ value }) => {
      const audit = value();
      if (!audit.enable || audit.watch_list.length || audit.ignore_list.length) {
        return null;
      }
      return {
        kind: 'auditRequiresGroups',
        message: this.translate.instant(
          'At least one group must be specified in Watch List or Ignore List to enable audit logging.',
        ),
      };
    });
    validatePrincipalExists(path.audit.watch_list, { kind: 'group', editedOnly: true });
    validatePrincipalExists(path.audit.ignore_list, { kind: 'group', editedOnly: true });

    this.serverErrors.apply(path);
  });

  /**
   * Holds Save while the share name or an audit group is still being looked up, as the Reactive form did;
   * `<ix-form>` itself blocks on errors only.
   */
  protected readonly extraDisabled = computed(() => {
    return this.form.name().pending()
      || this.form.audit.watch_list().pending()
      || this.form.audit.ignore_list().pending();
  });

  protected readonly showLegacyWarning = computed(() => this.model().purpose === SmbSharePurpose.LegacyShare);

  protected readonly showOtherOptions = computed(() => {
    const excludedPurposes = [SmbSharePurpose.ExternalShare, SmbSharePurpose.VeeamRepositoryShare];
    return !excludedPurposes.includes(this.model().purpose);
  });

  protected readonly showTimeMachineQuota = computed(() => {
    if (this.form.timemachine_quota().hidden()) {
      return false;
    }
    // Under Legacy, the quota follows the Time Machine checkbox; a Time Machine share always has one.
    return this.form.timemachine().hidden() || this.model().timemachine;
  });

  protected readonly shouldShowNamingSchema = computed(() => {
    return (!this.form.dataset_naming_schema().hidden() && this.model().auto_dataset_creation)
      || this.model().purpose === SmbSharePurpose.PrivateDatasetsShare;
  });

  /** The path the strip-ACL check last asked about, debounced so typing a path doesn't stat every keystroke. */
  private readonly stripAclCheck$ = new Subject<{ path: string; acl: boolean }>();
  /**
   * A path change is reacted to 50ms later, as the old `valueChanges` debounce did. The picker commits a typed
   * path on blur, so moving straight on to type a name would otherwise race the name the path suggests.
   */
  private readonly pathChanged$ = new Subject<void>();

  get isNew(): boolean {
    return !this.existingSmbShare;
  }

  readonly treeNodeProvider = this.filesystemService.getFilesystemNodeProvider({
    directoriesOnly: true,
    includeSnapshots: false,
  });

  protected purposeOptions$: Observable<SelectOption<SmbSharePurpose>[]>;

  get isRestartRequired(): boolean {
    return this.isNew || this.form().dirty();
  }

  get isNewTimeMachineShare(): boolean {
    const { purpose: currentPurpose, timemachine } = this.model();

    // For new shares, check if Time Machine will be enabled
    if (this.isNew) {
      // Time Machine is enabled if purpose is TimeMachineShare OR if timemachine field is enabled and checked
      const isTimeMachinePurpose = currentPurpose === SmbSharePurpose.TimeMachineShare;
      const hasTimeMachineField = isFieldEnabledForPurpose('timemachine', currentPurpose) && timemachine;
      return isTimeMachinePurpose || hasTimeMachineField;
    }

    // For existing shares, only trigger restart if Time Machine functionality actually changes
    const existingTimeMachine = (this.existingSmbShare?.options as LegacySmbShareOptions)?.timemachine;
    const existingIsTimeMachine = this.existingSmbShare?.purpose === SmbSharePurpose.TimeMachineShare
      || !!existingTimeMachine;

    const hasCurrentTimeMachineField = isFieldEnabledForPurpose('timemachine', currentPurpose) && timemachine;
    const currentIsTimeMachine = currentPurpose === SmbSharePurpose.TimeMachineShare || hasCurrentTimeMachineField;

    return existingIsTimeMachine !== currentIsTimeMachine;
  }

  get isNewHomeShare(): boolean {
    const homeShare = this.model().home;
    const existingHomeShare = (this.existingSmbShare?.options as LegacySmbShareOptions)?.home;

    return typeof homeShare === 'boolean'
      && ((this.isNew && homeShare) || (typeof existingHomeShare === 'boolean' && homeShare !== existingHomeShare));
  }

  get wasPathChanged(): boolean {
    if (this.isNew || !this.existingSmbShare?.path) {
      return false;
    }

    const currentPath = this.model().path?.replace(/\/$/, '') || '';
    const existingPath = this.existingSmbShare.path.replace(/\/$/, '') || '';

    return currentPath !== existingPath;
  }

  protected rootNodes = signal<ExplorerNodeData[]>([]);

  constructor() {
    super();
    effect(() => {
      const model = this.model();
      untracked(() => this.reactToChanges(model));
    });

    this.stripAclCheck$.pipe(
      debounceTime(100),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ path, acl }) => this.checkAndShowStripAclWarning(path, acl));

    this.pathChanged$.pipe(
      debounceTime(50),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => this.onPathChanged(this.model()));
  }

  /**
   * Whether a field outside Basic holds an error, so the form can open Advanced Settings to show it. Hidden
   * and disabled fields don't count, as disabled controls didn't.
   */
  private hasAdvancedErrors(): boolean {
    return (Object.keys(defaultModel) as (keyof SmbFormModel)[]).some((key) => {
      if (basicFields.has(key)) {
        return false;
      }
      const field = fieldAt(this.form as FieldTree<unknown>, [key])?.();
      return !!field && !field.hidden() && !field.disabled() && field.invalid();
    });
  }

  /** Opens Advanced Settings. Only ever opens — never collapses an already-open section. */
  private openAdvancedMode(): void {
    this.isAdvancedMode.set(true);
  }

  private setupExplorerRootNodes(): void {
    this.filesystemService.getTopLevelDatasetsNodes().pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (nodes) => {
        this.rootNodes.set(nodes);
      },
    });
  }

  ngOnInit(): void {
    // Edit/default data arrives via the `smbShareData` input from the side-panel host.
    const data = this.smbShareData();
    this.existingSmbShare = data?.existingSmbShare;
    this.defaultSmbShare = data?.defaultSmbShare;
    this.setupExplorerRootNodes();
    // Derived rather than snapshotted: `entitled$` defers until the answer is real, so the
    // list cannot freeze with Veeam wrongly filtered out because entitlements had not loaded.
    this.purposeOptions$ = this.entitlements.entitled$(EntitlementFeature.SmbBlockCloning).pipe(
      map((hasVeeamRepository) => this.buildPurposeOptions(hasVeeamRepository)),
    );

    let model = this.model();
    let isNameFromPath = false;
    if (this.defaultSmbShare) {
      model = patchModelValue(model, toFormModel(this.defaultSmbShare));
      const name = this.nameFromPath(model);
      if (name) {
        model = { ...model, name };
        isNameFromPath = true;
      }
    }

    model = this.withPurposePreset(model, model.purpose);

    if (this.existingSmbShare) {
      this.title = helptextSharingSmb.formTitleEdit;
      model = patchModelValue(model, this.flattenShare(this.existingSmbShare));
    }

    this.model.set(model);
    // The loaded share is not an edit, so nothing reacts to it.
    this.lastSeen = model;
    if (isNameFromPath) {
      this.form.name().markAsTouched();
    }

    if (this.hasAdvancedErrors()) {
      this.isAdvancedMode.set(true);
    }
  }

  /** The share with its options laid next to its own fields, which is how the model holds them. */
  private flattenShare(share: SmbShare): Partial<SmbFormModel> {
    const { options, ...rest } = toFormModel(share);
    const flatShare = { ...rest, ...options } as Partial<SmbFormModel>;
    if (!flatShare.purpose) {
      flatShare.purpose = SmbSharePurpose.LegacyShare;
    }
    return flatShare;
  }

  /**
   * Does what the Reactive form's `valueChanges` subscriptions did, for whatever changed since
   * {@link lastSeen}. A reaction that writes the model marks what it wrote as seen when the Reactive form
   * wrote it with `emitEvent: false`; otherwise the next run reacts to it, as a chained `valueChanges` did.
   */
  private reactToChanges(model: SmbFormModel): void {
    const previous = this.lastSeen;
    if (!previous || previous === model) {
      return;
    }
    this.lastSeen = model;

    if (previous.purpose !== model.purpose) {
      this.changePurpose(model, model.purpose);
      return;
    }

    if (previous.path !== model.path) {
      this.pathChanged$.next();
      return;
    }

    if (previous.acl !== model.acl) {
      this.stripAclCheck$.next({ path: model.path, acl: model.acl });
    }

    if (previous.afp !== model.afp) {
      this.afpConfirmEnable(model.afp);
    }

    if (previous.aapl_name_mangling !== model.aapl_name_mangling) {
      this.checkManglingWarning(model.aapl_name_mangling);
    }

    if (previous.auto_dataset_creation !== model.auto_dataset_creation && !model.auto_dataset_creation) {
      this.form.dataset_naming_schema().value.set(null);
    }
  }

  /**
   * A new purpose resets every purpose option to its default, then applies what the new purpose needs. The
   * reset itself is reported the way `control.reset()` reported it, to the ACL and name mangling warnings.
   */
  private changePurpose(model: SmbFormModel, purpose: SmbSharePurpose | null): SmbFormModel {
    const updated = this.withPurposePreset(model, purpose);
    this.model.set(updated);
    this.lastSeen = updated;

    this.stripAclCheck$.next({ path: updated.path, acl: updated.acl });
    this.checkManglingWarning(false);
    return updated;
  }

  /** `model` with every purpose option back at its default and `purpose`'s own defaults applied. */
  private withPurposePreset(model: SmbFormModel, purpose: SmbSharePurpose | null): SmbFormModel {
    const updated = { ...model, purpose };
    const writable = updated as unknown as Record<PresetField, unknown>;
    presetFields.forEach((field) => {
      writable[field] = toFormModel(defaultModel[field]);
    });

    if (purpose === SmbSharePurpose.ExternalShare) {
      updated.path = externalSmbSharePath;
    } else if (updated.path === externalSmbSharePath) {
      updated.path = null;
    }

    if (isFieldEnabledForPurpose('auto_quota', purpose) && updated.auto_quota === null) {
      updated.auto_quota = 0;
    }

    // For FCP_SHARE, force aapl_name_mangling to true; the schema locks it.
    if (purpose === SmbSharePurpose.FcpShare) {
      updated.aapl_name_mangling = true;
    }

    return updated;
  }

  private onPathChanged(model: SmbFormModel): void {
    const typedPath = model.path;
    let updated = model;

    // Check if path is external (starts with EXTERNAL or matches IP\SHARE pattern)
    if (this.isExternalPath(typedPath?.toUpperCase() || '')) {
      updated = this.changePurpose(updated, SmbSharePurpose.ExternalShare);
    }

    const name = this.nameFromPath(updated);
    if (name) {
      updated = { ...updated, name };
      this.model.set(updated);
      this.lastSeen = updated;
      this.form.name().markAsTouched();
    }

    this.stripAclCheck$.next({ path: typedPath, acl: updated.acl });
  }

  /**
   * The name a path suggests (its last segment, lowercased), or `null` when the name should stay: the user
   * has typed one, or the path has nothing to offer.
   */
  private nameFromPath(model: SmbFormModel): string | null {
    if (!model.path) {
      return null;
    }
    if (model.name && this.form.name().dirty()) {
      return null;
    }
    return model.path.split('/').pop()?.toLowerCase() || null;
  }

  private isExternalPath(path: string): boolean {
    if (!path) return false;

    // Check if path starts with EXTERNAL (case insensitive)
    if (path.toUpperCase().startsWith(externalSmbSharePath.toUpperCase())) {
      return true;
    }

    // Check if path matches IP\SHARE pattern (e.g., 192.168.0.200\SHARE)
    const ipSharePattern = /^(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})\\[^\\]+$/;
    return ipSharePattern.test(path);
  }

  /**
   * Warns once, when editing, that changing name mangling renames files for clients: only for a share whose
   * original purpose had the option, and only when the value differs from the saved one.
   */
  private checkManglingWarning(value: boolean): void {
    if (this.isNew || this.wasManglingWarningShown) {
      return;
    }

    // Check if the original share purpose supported aapl_name_mangling
    const originalPurpose = this.existingSmbShare?.purpose;
    const originalSupportedFields = originalPurpose ? presetEnabledFields[originalPurpose] : [];
    const wasFieldSupported = originalSupportedFields?.includes('aapl_name_mangling') ?? false;

    // Only show warning if the field was supported in the original purpose and the value actually changed
    if (!wasFieldSupported || value === (this.existingSmbShare?.options as LegacySmbShareOptions)?.aapl_name_mangling) {
      return;
    }

    this.wasManglingWarningShown = true;
    this.dialogService.confirm({
      title: this.translate.instant(helptextSharingSmb.manglingDialog.title),
      message: this.translate.instant(helptextSharingSmb.manglingDialog.message),
      hideCheckbox: true,
      buttonText: this.translate.instant(helptextSharingSmb.manglingDialog.action),
      hideCancel: true,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
  }

  private checkAndShowStripAclWarning(path: string, aclValue: boolean): void {
    // Only show ACL strip warning for Legacy Share type, as it's the only purpose with "Enable ACL" option
    if (
      this.wasStripAclWarningShown
      || !path
      || aclValue
      || this.model().purpose !== SmbSharePurpose.LegacyShare
      || this.isExternalPath(path)
    ) {
      return;
    }

    this.api
      .call('filesystem.stat', [path])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((stat) => {
        if (stat.acl) {
          this.wasStripAclWarningShown = true;
          this.showStripAclWarning();
        }
      });
  }

  private showStripAclWarning(): void {
    this.dialogService
      .confirm({
        title: this.translate.instant(helptextSharingSmb.stripACLDialog.title),
        message: this.translate.instant(helptextSharingSmb.stripACLDialog.message),
        hideCheckbox: true,
        buttonText: this.translate.instant(helptextSharingSmb.stripACLDialog.button),
        hideCancel: true,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe();
  }

  private afpConfirmEnable(value: boolean): void {
    if (!value) {
      return;
    }
    this.dialogService
      .confirm({
        title: this.translate.instant(helptextSharingSmb.afpWarningTitle),
        message: this.translate.instant(helptextSharingSmb.afpWarningMessage),
        hideCheckbox: false,
        buttonText: this.translate.instant(helptextSharingSmb.afpDialogButton),
        hideCancel: false,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((dialogResult: boolean) => {
        if (!dialogResult) {
          this.form.afp().value.set(!value);
        }
      });
  }

  protected handleSubmit = (): SubmitResult => {
    // Hidden options (outside the purpose) and the locked FCP name mangling are left out, as disabled
    // controls were left out of `form.value`.
    const smbShare = { ...activeValue(this.form) } as unknown as SmbShare;
    const purpose = smbShare.purpose;
    const purposeFields = presetEnabledFields[purpose] ?? [];

    if (purpose) {
      const options = { } as SmbShareOptions;

      // Move related fields from root into `options` and delete them from root
      for (const field of purposeFields) {
        const value = smbShare[field as keyof typeof smbShare];
        if (value !== undefined) {
          (options as Record<string, unknown>)[field as keyof SmbShareOptions] = value;
          delete smbShare[field as keyof typeof smbShare];
        }
      }

      smbShare.options = options;
    }

    // For FCP_SHARE, ensure aapl_name_mangling is in options even though the field is locked
    if (purpose === SmbSharePurpose.FcpShare) {
      const fcpOptions = smbShare.options as FcpSmbShareOptions;
      fcpOptions.aapl_name_mangling = true;
    }

    // Convert empty string to null for dataset_naming_schema to allow server defaults
    const timeMachineOptions = smbShare.options as TimeMachineSmbShareOptions;
    if (timeMachineOptions?.dataset_naming_schema === '') {
      timeMachineOptions.dataset_naming_schema = null;
    }

    if (
      purposeFields.includes('timemachine_quota')
      && (timeMachineOptions.timemachine_quota === null || timeMachineOptions.timemachine_quota === undefined)
    ) {
      timeMachineOptions.timemachine_quota = 0;
    }

    const payload = toSmbShareCreateArgs(smbShare);
    const saveShare$ = (options: PathConflictOptions): Observable<SmbShare> => (this.existingSmbShare
      ? this.api.call('sharing.smb.update', [this.existingSmbShare.id, payload, options])
      : this.api.call('sharing.smb.create', [payload, options])
    ).pipe(map((share) => toSmbShare(share)));
    // Only an enabled share on a local path is a consumer of that path.
    const options$ = this.pathConflicts.confirmConflictsWhen(
      Boolean(smbShare.enabled && smbShare.path?.startsWith('/')),
      () => this.api.call('sharing.smb.path_compatibility_checks', [[smbShare.path]]),
    );
    const apiCall$ = options$.pipe(switchMap((options) => saveShare$(options)));

    // The root-level dataset warning prompts confirmation before the create/update fires;
    // a cancel completes the chain without emitting, so the wrapper just resets its loading state.
    const request$ = this.datasetService.rootLevelDatasetWarning(
      smbShare.path,
      this.translate.instant(helptextSharingSmb.rootLevelWarning),
      !this.form.path().dirty() || smbShare.purpose === SmbSharePurpose.ExternalShare,
    ).pipe(
      filter(Boolean),
      switchMap(() => apiCall$),
      switchMap((smbShareResponse) => this.restartCifsServiceIfNecessary().pipe(
        map(() => smbShareResponse),
      )),
      switchMap((smbShareResponse) => this.shouldRedirectToAclEdit().pipe(
        switchMap((shouldRedirect) => this.confirmAclRedirectIfNeeded(smbShareResponse, shouldRedirect)),
        map(() => smbShareResponse),
      )),
    );

    return {
      request$,
      successMessage: this.isNew
        ? this.translate.instant('SMB share created')
        : this.translate.instant('SMB share updated'),
      onSuccess: () => {
        this.store$.dispatch(checkIfServiceIsEnabled({ serviceName: ServiceName.Cifs }));
      },
      onError: (error: unknown) => {
        const apiError = extractApiErrorDetails(error);
        if (apiError?.reason?.includes('[ENOENT]') || apiError?.reason?.includes('[EXDEV]')) {
          this.dialogService.closeAllDialogs();
        }
        this.showServerErrors(error);
        return true;
      },
    };
  };

  /**
   * Most of the fields a server error can name live under Advanced Settings, and an error only pins to a
   * field on screen, so a validation error opens the section first and is pinned once it has rendered.
   */
  private showServerErrors(error: unknown): void {
    if (!this.isValidationError(error) || this.isAdvancedMode()) {
      this.serverErrors.handleValidationErrors(error);
      return;
    }

    this.openAdvancedMode();
    afterNextRender(() => this.serverErrors.handleValidationErrors(error), { injector: this.injector });
  }

  private isValidationError(error: unknown): boolean {
    if (isApiCallError(error) && isApiErrorDetails(error.error.data)) {
      return error.error.data.errname === ApiErrorName.Validation && !!error.error.data.extra;
    }
    return isFailedJobError(error) && error.job.exc_info?.type === JobExceptionType.Validation;
  }

  private confirmAclRedirectIfNeeded(smbShareResponse: SmbShare, shouldRedirect: boolean): Observable<unknown> {
    if (!shouldRedirect) {
      return of(undefined);
    }

    return this.dialogService.confirm({
      title: this.translate.instant('Configure ACL'),
      message: this.translate.instant('Do you want to configure the ACL?'),
      buttonText: this.translate.instant('Configure'),
      cancelText: this.translate.instant('No'),
      hideCheckbox: true,
    }).pipe(
      tap((isConfigure) => {
        if (isConfigure) {
          const homeShare = this.model().home;
          this.router.navigate(
            ['/', 'datasets', 'acl', 'edit'],
            { queryParams: { homeShare, path: smbShareResponse.path } },
          );
        }
      }),
    );
  }

  private restartCifsServiceIfNecessary(): Observable<boolean> {
    return this.promptIfRestartRequired().pipe(
      switchMap((shouldRestart) => {
        if (shouldRestart) {
          return this.restartCifsService();
        }
        return of(false);
      }),
    );
  }

  private promptIfRestartRequired(): Observable<boolean> {
    return this.store$.select(selectService(ServiceName.Cifs)).pipe(
      filter((service) => !!service),
      map((service) => service.state === ServiceStatus.Running),
      switchMap((isRunning) => {
        if (isRunning && this.isRestartRequired) {
          return this.tnDialog.open<RestartSmbDialog, void, boolean>(RestartSmbDialog).closed as Observable<boolean>;
        }
        return of(false);
      }),
      take(1),
    );
  }

  restartCifsService = (): Observable<boolean> => {
    this.loader.open();
    return this.api.job('service.control', [ServiceOperation.Restart, ServiceName.Cifs, { silent: false }]).pipe(
      tap({
        complete: () => {
          this.loader.close();
          this.snackbar.success(
            this.translate.instant(
              helptextSharingSmb.restartedSmbDialog.message,
            ),
          );
        },
      }),
      endWith(true),
      filter((job) => job === true),
    );
  };

  private shouldRedirectToAclEdit(): Observable<boolean> {
    // Only show ACL configuration dialog for new share creation, not for editing existing shares
    if (!this.isNew) {
      return of(false);
    }

    const sharePath: string = this.model().path;
    const datasetId = sharePath.replace('/mnt/', '');

    if (
      this.model().purpose === SmbSharePurpose.ExternalShare
      || this.isExternalPath(sharePath)
      || !datasetId.includes('/')
    ) {
      return of(false);
    }

    return this.api.call('filesystem.stat', [sharePath]).pipe(
      switchMap((stat) => {
        // For shares with ACL control enabled, check if ACL setting differs from filesystem
        if (!this.form.acl().hidden()) {
          return of(stat.acl !== this.model().acl);
        }

        // For shares without ACL control (modern purposes), check if filesystem has ACLs
        // and we might need to configure them
        return of(stat.acl);
      }),
    );
  }

  private buildPurposeOptions(hasVeeamRepository: boolean): SelectOption<SmbSharePurpose>[] {
    let options = mapToOptionsWithHoverTooltips(
      smbSharePurposeLabels,
      smbSharePurposeTooltips,
      this.translate,
    );

    if (this.isNew || (!this.isNew && this.existingSmbShare?.purpose !== SmbSharePurpose.LegacyShare)) {
      options = options.filter((option) => option.value !== SmbSharePurpose.LegacyShare);
    }

    if (!hasVeeamRepository) {
      options = options.filter((option) => option.value !== SmbSharePurpose.VeeamRepositoryShare);
    }

    return options;
  }
}
