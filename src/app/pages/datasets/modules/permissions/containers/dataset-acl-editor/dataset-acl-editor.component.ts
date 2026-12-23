import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, Injector, OnInit, effect, inject, signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { form, required } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent, TnCardComponent, TnCheckboxComponent, TnDialog, TnFormFieldComponent, TnSpinnerComponent,
  TnTestIdDirective,
} from '@truenas/ui-components';
import { isEqual } from 'lodash-es';
import { Observable, of } from 'rxjs';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { AclType } from 'app/enums/acl-type.enum';
import { Role } from 'app/enums/role.enum';
import { helptextAcl } from 'app/helptext/storage/volumes/datasets/dataset-acl';
import { Acl, NfsAclItem, PosixAclItem } from 'app/interfaces/acl.interface';
import { IxGroupComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-group-combobox.component';
import { IxUserComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-user-combobox.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { validatePrincipalExists } from 'app/modules/forms/signal-forms/validate-principal-exists';
import { CastPipe } from 'app/modules/pipes/cast/cast.pipe';
import { UnsavedChangesService } from 'app/modules/unsaved-changes/unsaved-changes.service';
import { CanComponentDeactivate } from 'app/modules/unsaved-changes/unsaved-form.guard';
import { AclEditorListComponent } from 'app/pages/datasets/modules/permissions/components/acl-editor-list/acl-editor-list.component';
import { EditNfsAceComponent } from 'app/pages/datasets/modules/permissions/components/edit-nfs-ace/edit-nfs-ace.component';
import { EditPosixAceComponent } from 'app/pages/datasets/modules/permissions/components/edit-posix-ace/edit-posix-ace.component';
import {
  SaveAsPresetModalComponent,
} from 'app/pages/datasets/modules/permissions/components/save-as-preset-modal/save-as-preset-modal.component';
import {
  SelectPresetModalComponent,
} from 'app/pages/datasets/modules/permissions/components/select-preset-modal/select-preset-modal.component';
import {
  StripAclModalComponent, StripAclModalData,
} from 'app/pages/datasets/modules/permissions/components/strip-acl-modal/strip-acl-modal.component';
import { SaveAsPresetModalConfig } from 'app/pages/datasets/modules/permissions/interfaces/save-as-preset-modal-config.interface';
import {
  SelectPresetModalConfig,
} from 'app/pages/datasets/modules/permissions/interfaces/select-preset-modal-config.interface';
import { DatasetAclEditorStore } from 'app/pages/datasets/modules/permissions/stores/dataset-acl-editor.store';
import { AclEditorSaveControlsComponent } from './acl-editor-save-controls/acl-editor-save-controls.component';

@Component({
  selector: 'ix-dataset-acl-editor',
  templateUrl: 'dataset-acl-editor.component.html',
  styleUrls: ['./dataset-acl-editor.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnCardComponent,
    TnSpinnerComponent,
    signalFormImports,
    IxUserComboboxComponent,
    IxGroupComboboxComponent,
    TnFormFieldComponent,
    TnCheckboxComponent,
    AclEditorListComponent,
    TnButtonComponent,
    AclEditorSaveControlsComponent,
    RouterLink,
    RequiresRolesDirective,
    EditNfsAceComponent,
    EditPosixAceComponent,
    TranslateModule,
    CastPipe,
    TnTestIdDirective,
  ],
})
export class DatasetAclEditorComponent implements OnInit, CanComponentDeactivate {
  private store = inject(DatasetAclEditorStore);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef);
  private tnDialog = inject(TnDialog);
  private destroyRef = inject(DestroyRef);
  private injector = inject(Injector);
  private unsavedChangesService = inject(UnsavedChangesService);

  datasetPath: string;

  protected readonly isLoading = this.store.isLoading;
  protected readonly acl = this.store.acl;
  protected readonly selectedAceIndex = this.store.selectedAceIndex;

  /**
   * Read as a signal because the entry form, which comes after the list in this template, reports the selected
   * entry's validity from its ngOnChanges while this template is still being checked — after the list's
   * error markers and the Save binding have already been read. A signal written then has Angular check
   * this view again in the same pass; a plain field plus markForCheck() waited for the next browser event.
   */
  protected readonly acesWithError = this.store.acesWithError;

  private hasLoaded = false;

  private initialAcl: (NfsAclItem | PosixAclItem)[] | null = null;
  private initialOwnerValues: { owner: string; ownerGroup: string } | null = null;
  private skipDeactivateCheck = false;

  private readonly ownerModel = signal({
    owner: '',
    ownerGroup: '',
    applyOwner: false,
    applyGroup: false,
  });

  /**
   * The owner and group pickers. Under `[formField]` the pickers no longer check on their own that the
   * typed name exists, so the schema does.
   */
  protected readonly ownerForm = form(this.ownerModel, (path) => {
    required(path.owner);
    validatePrincipalExists(path.owner, { kind: 'user' });
    required(path.ownerGroup);
    validatePrincipalExists(path.ownerGroup, { kind: 'group' });
  });

  get isNfsAcl(): boolean {
    return this.acl()?.acltype === AclType.Nfs4;
  }

  get isHomeShare(): boolean {
    return this.route.snapshot.queryParams['homeShare'] === 'true';
  }

  readonly helptext = helptextAcl;

  protected readonly Role = Role;

  ngOnInit(): void {
    this.datasetPath = this.route.snapshot.queryParamMap.get('path');
    this.store.loadAcl(this.datasetPath);

    this.store.setReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'));

    // Created after the load starts: the store outlives this page, and the first run should see this
    // visit's load rather than the ACL the last visit left behind.
    effect(() => {
      const acl = this.store.acl();
      const isLoading = this.store.isLoading();
      untracked(() => this.onAclChanged(acl, isLoading));
    }, { injector: this.injector });

    // saveSucceeded$ is a synchronous Subject, so dirty state is reset
    // before the router guard runs during the navigation in makeSaveRequest.
    this.store.saveSucceeded$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.resetDirtyState();
      });
  }

  canDeactivate(): Observable<boolean> {
    if (this.skipDeactivateCheck || !this.initialAcl || !this.initialOwnerValues) {
      return of(true);
    }

    const { owner, ownerGroup } = this.ownerModel();
    const currentOwner = { owner, ownerGroup };

    const hasOwnerChanges = !isEqual(this.initialOwnerValues, currentOwner);
    const hasAclChanges = !isEqual(this.initialAcl, this.acl()?.acl);

    return hasOwnerChanges || hasAclChanges
      ? this.unsavedChangesService.showConfirmDialog()
      : of(true);
  }

  onCancel(): void {
    this.skipDeactivateCheck = true;
    const returnUrl = this.store.returnUrl();
    const returnRoute = returnUrl ? [returnUrl] : ['/datasets', this.datasetPath];
    this.router.navigate(returnRoute).then((success) => {
      if (!success) {
        this.skipDeactivateCheck = false;
      }
    });
  }

  onAddItemPressed(): void {
    this.store.addAce();
  }

  onStripAclPressed(): void {
    this.tnDialog.open(StripAclModalComponent, {
      data: {
        path: this.datasetPath,
      } as StripAclModalData,
    })
      .closed
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((wasStripped) => {
        if (!wasStripped) {
          return;
        }

        this.resetDirtyState();
        const returnUrl = this.store.returnUrl();
        const returnRoute = returnUrl ? [returnUrl] : ['/datasets', this.datasetPath];
        this.router.navigate(returnRoute);
      });
  }

  onSavePreset(): void {
    this.tnDialog.open(SaveAsPresetModalComponent, {
      data: {
        aclType: this.acl().acltype,
        datasetPath: this.datasetPath,
      } as SaveAsPresetModalConfig,
    });
  }

  onUsePresetPressed(): void {
    this.tnDialog.open(SelectPresetModalComponent, {
      data: {
        allowCustom: false,
        datasetPath: this.datasetPath,
      } as SelectPresetModalConfig,
    });
  }

  /** Fills the owner fields once the ACL arrives, and leaves the page if it could not be read. */
  private onAclChanged(acl: Acl | null, isLoading: boolean): void {
    if (!acl) {
      if (!isLoading) {
        this.router.navigate(['/sharing']);
      }
      return;
    }

    if (this.hasLoaded) {
      return;
    }

    this.hasLoaded = true;
    const stat = this.store.stat();
    this.onFirstLoad();

    this.ownerModel.update((value) => ({
      ...value,
      owner: stat.user,
      ownerGroup: stat.group,
    }));

    this.initialOwnerValues = {
      owner: stat.user,
      ownerGroup: stat.group,
    };
    this.initialAcl = structuredClone(acl.acl);
    this.cdr.markForCheck();
  }

  private resetDirtyState(): void {
    this.initialAcl = null;
    this.initialOwnerValues = null;
  }

  private onFirstLoad(): void {
    if (this.isHomeShare) {
      this.store.loadHomeSharePreset();
    } else {
      this.showPresetModalIfNeeded();
    }
  }

  /**
   * Prompt for empty acl, user navigating from trivial form
   */
  private showPresetModalIfNeeded(): void {
    const acl = this.acl();
    const needModal = !acl.acl.length || acl.trivial;

    if (!needModal) {
      return;
    }

    this.tnDialog.open(SelectPresetModalComponent, {
      data: {
        allowCustom: true,
        datasetPath: this.datasetPath,
      } as SelectPresetModalConfig,
    });
  }

  getDatasetPath(): string {
    return this.datasetPath.replace(/(^\/mnt\/)/gi, '');
  }
}
