import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, OnInit, inject, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FieldTree, form, required } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent, TnCardComponent, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent,
  TnTestIdDirective, TnTooltipDirective,
} from '@truenas/ui-components';
import { forkJoin } from 'rxjs';
import { filter, switchMap } from 'rxjs/operators';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { AclType } from 'app/enums/acl-type.enum';
import { Role } from 'app/enums/role.enum';
import { helptextPermissions } from 'app/helptext/storage/volumes/datasets/dataset-permissions';
import { FilesystemSetPermParams } from 'app/interfaces/filesystem-stat.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { IxGroupComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-group-combobox.component';
import { IxUserComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-user-combobox.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { validatePrincipalExists } from 'app/modules/forms/signal-forms/validate-principal-exists';
import { FakeProgressBarComponent } from 'app/modules/loader/components/fake-progress-bar/fake-progress-bar.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { DatasetApiService } from 'app/services/dataset/dataset-api.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { StorageService } from 'app/services/storage.service';

interface AccessMode {
  ownerRead: boolean;
  ownerWrite: boolean;
  ownerExec: boolean;
  groupRead: boolean;
  groupWrite: boolean;
  groupExec: boolean;
  otherRead: boolean;
  otherWrite: boolean;
  otherExec: boolean;
}

interface TrivialPermissionsModel {
  owner: string | null;
  applyUser: boolean;
  ownerGroup: string | null;
  accessMode: AccessMode;
  applyGroup: boolean;
  recursive: boolean;
  traverse: boolean;
}

@Component({
  selector: 'ix-dataset-trivial-permissions',
  templateUrl: './dataset-trivial-permissions.component.html',
  styleUrls: ['./dataset-trivial-permissions.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnCardComponent,
    TnTooltipDirective,
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnTestIdDirective,
    IxUserComboboxComponent,
    IxGroupComboboxComponent,
    TnCheckboxComponent,
    RequiresRolesDirective,
    TnButtonComponent,
    RouterLink,
    TranslateModule,
    FakeProgressBarComponent,
  ],
  providers: [SignalFormErrors],
})
export class DatasetTrivialPermissionsComponent implements OnInit {
  private router = inject(Router);
  private activatedRoute = inject(ActivatedRoute);
  private api = inject(ApiService);
  private datasetApi = inject(DatasetApiService);
  private errorHandler = inject(ErrorHandlerService);
  private storageService = inject(StorageService);
  private translate = inject(TranslateService);
  private dialog = inject(DialogService);
  private serverErrors = inject(SignalFormErrors);
  private destroyRef = inject(DestroyRef);

  /**
   * The shared form wrapper owns the submit lifecycle (loading, snackbar, validation-error
   * mapping). The action row's Save submits natively (`type="submit"` inside the wrapper's own
   * `<form>`), so only its disabled state is read back from here.
   */
  private readonly ixForm = viewChild(IxFormComponent);

  protected readonly requiredRoles = [Role.DatasetWrite];

  private readonly model = signal<TrivialPermissionsModel>({
    owner: null,
    applyUser: false,
    ownerGroup: null,
    accessMode: {
      ownerRead: false,
      ownerWrite: false,
      ownerExec: false,
      groupRead: false,
      groupWrite: false,
      groupExec: false,
      otherRead: false,
      otherWrite: false,
      otherExec: false,
    },
    applyGroup: false,
    recursive: false,
    traverse: false,
  });

  /** User and Group are required only when they are going to be applied. */
  protected readonly form = form(this.model, (path) => {
    required(path.owner, { when: ({ valueOf }) => valueOf(path.applyUser) });
    required(path.ownerGroup, { when: ({ valueOf }) => valueOf(path.applyGroup) });
    // The pickers check that the name exists on their own only under `formControlName`.
    validatePrincipalExists(path.owner, { kind: 'user' });
    validatePrincipalExists(path.ownerGroup, { kind: 'group' });
    this.serverErrors.apply(path);
  });

  // `prefix`/`suffix` build the form control name; `testId` keeps the resolved
  // data-test stable (owner→user, Exec→execute) regardless of the control name.
  protected readonly accessModeRows = [
    { label: 'User', prefix: 'owner', testId: 'user' },
    { label: 'Group', prefix: 'group', testId: 'group' },
    { label: 'Other', prefix: 'other', testId: 'other' },
  ];

  protected readonly accessModeColumns = [
    { label: 'Read', suffix: 'Read', testId: 'read' },
    { label: 'Write', suffix: 'Write', testId: 'write' },
    { label: 'Execute', suffix: 'Exec', testId: 'execute' },
  ];

  protected readonly isLoading = signal(false);

  private readonly aclType = signal<AclType | null>(null);
  datasetPath: string;
  datasetId: string;

  readonly tooltips = {
    user: helptextPermissions.userTooltip,
    applyUser: helptextPermissions.applyUser.tooltip,
    group: helptextPermissions.groupLabel,
    applyGroup: helptextPermissions.applyGroup.tooltip,
    mode: helptextPermissions.modeTooltip,
    recursive: helptextPermissions.recursiveTooltip,
    traverse: helptextPermissions.traverseTooltip,
  };

  protected readonly isRecursive = computed(() => this.model().recursive);
  protected readonly canSetAcl = computed(() => this.aclType() !== AclType.Off);
  protected readonly isToApplyUser = computed(() => this.model().applyUser);
  protected readonly isToApplyGroup = computed(() => this.model().applyGroup);

  constructor() {
    this.setRecursiveWarning();
  }

  /** The checkbox field for one cell of the Access Mode table. */
  protected accessModeField(prefix: string, suffix: string): FieldTree<boolean> {
    return this.form.accessMode[`${prefix}${suffix}` as keyof AccessMode];
  }

  ngOnInit(): void {
    this.datasetId = this.activatedRoute.snapshot.params['datasetId'] as string;
    this.datasetPath = '/mnt/' + this.datasetId;

    this.loadPermissionsInformation();
  }

  onSetAclPressed(): void {
    this.router.navigate(['/datasets', 'acl', 'edit'], {
      queryParams: {
        path: this.datasetPath,
      },
    });
  }

  protected canSubmit(): boolean {
    return this.ixForm()?.canSubmit() ?? false;
  }

  protected handleSubmit = (): SubmitResult => {
    const payload = this.preparePayload();

    return {
      request$: this.dialog.jobDialog(
        this.api.job('filesystem.setperm', [payload]),
        { title: this.translate.instant('Saving Permissions') },
      ).afterClosed(),
      successMessage: this.translate.instant('Permissions saved.'),
      onSuccess: () => {
        this.router.navigate(['/datasets', this.datasetId]);
      },
    };
  };

  private loadPermissionsInformation(): void {
    this.isLoading.set(true);
    forkJoin([
      this.datasetApi.loadDatasets([this.datasetId]),
      this.storageService.filesystemStat(this.datasetPath),
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ([datasets, stat]) => {
          this.isLoading.set(false);
          // TODO: DatasetAclType and AclType may represent the same thing
          this.aclType.set(datasets[0].acltype.value as unknown as AclType);
          const mode = stat.mode.toString(8).substring(2, 5);
          this.model.update((model) => ({
            ...model,
            accessMode: this.modeToAccessMode(mode),
            owner: stat.user ?? null,
            ownerGroup: stat.group ?? null,
          }));
        },
        error: (error: unknown) => {
          this.isLoading.set(false);
          this.errorHandler.showErrorModal(error);
        },
      });
  }

  private modeToAccessMode(mode: string): AccessMode {
    const toBits = (digit: string): [boolean, boolean, boolean] => {
      const value = parseInt(digit, 10) || 0;
      return [!!(value & 4), !!(value & 2), !!(value & 1)];
    };
    const [ownerRead, ownerWrite, ownerExec] = toBits(mode[0]);
    const [groupRead, groupWrite, groupExec] = toBits(mode[1]);
    const [otherRead, otherWrite, otherExec] = toBits(mode[2]);
    return {
      ownerRead, ownerWrite, ownerExec, groupRead, groupWrite, groupExec, otherRead, otherWrite, otherExec,
    };
  }

  private accessModeToMode(access: AccessMode): string {
    const toDigit = (read: boolean, write: boolean, exec: boolean): number => {
      return (read ? 4 : 0) + (write ? 2 : 0) + (exec ? 1 : 0);
    };
    return [
      toDigit(access.ownerRead, access.ownerWrite, access.ownerExec),
      toDigit(access.groupRead, access.groupWrite, access.groupExec),
      toDigit(access.otherRead, access.otherWrite, access.otherExec),
    ].join('');
  }

  private preparePayload(): FilesystemSetPermParams {
    const values = this.model();

    const update = {
      path: this.datasetPath,
      mode: this.accessModeToMode(values.accessMode),
      options: {
        stripacl: values.recursive,
        recursive: values.recursive,
        traverse: values.traverse,
      },
    } as FilesystemSetPermParams;

    if (values.applyUser) {
      update.user = values.owner || undefined;
    }

    if (values.applyGroup) {
      update.group = values.ownerGroup || undefined;
    }

    return update;
  }

  /** Called from the constructor: `toObservable` needs an injection context. */
  private setRecursiveWarning(): void {
    toObservable(this.isRecursive).pipe(
      filter(Boolean),
      switchMap(() => {
        return this.dialog.confirm({
          title: this.translate.instant('Warning'),
          message: this.translate.instant('Setting permissions recursively will affect this directory and any others below it. This might make data inaccessible.'),
        });
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((confirmed) => {
      if (confirmed) {
        return;
      }

      this.form.recursive().value.set(false);
    });
  }
}
