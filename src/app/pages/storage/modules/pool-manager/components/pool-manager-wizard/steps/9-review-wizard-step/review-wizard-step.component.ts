import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, input, OnInit, output, inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatStepperPrevious, MatStepperNext } from '@angular/material/stepper';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import { combineLatest, filter } from 'rxjs';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { Role } from 'app/enums/role.enum';
import { VDevType, vdevTypeLabels } from 'app/enums/v-dev-type.enum';
import { isTopologyLimitedToOneLayout } from 'app/helpers/storage.helper';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { FileSizePipe } from 'app/modules/pipes/file-size/file-size.pipe';
import { MapValuePipe } from 'app/modules/pipes/map-value/map-value.pipe';
import { TestDirective } from 'app/modules/test-id/test.directive';
import {
  InspectVdevsDialog,
} from 'app/pages/storage/modules/pool-manager/components/inspect-vdevs-dialog/inspect-vdevs-dialog.component';
import {
  SedDiskPasswordsComponent,
} from 'app/pages/storage/modules/pool-manager/components/pool-manager-wizard/steps/9-review-wizard-step/sed-disk-passwords/sed-disk-passwords.component';
import { EncryptionType } from 'app/pages/storage/modules/pool-manager/enums/encryption-type.enum';
import { PoolCreationSeverity } from 'app/pages/storage/modules/pool-manager/enums/pool-creation-severity';
import { PoolCreationError } from 'app/pages/storage/modules/pool-manager/interfaces/pool-creation-error';
import { TopologyCategoryDescriptionPipe } from 'app/pages/storage/modules/pool-manager/pipes/topology-category-description.pipe';
import { PoolManagerValidationService } from 'app/pages/storage/modules/pool-manager/store/pool-manager-validation.service';
import {
  PoolManagerState,
  PoolManagerStore,
  PoolManagerTopology, PoolManagerTopologyCategory,
} from 'app/pages/storage/modules/pool-manager/store/pool-manager.store';

@Component({
  selector: 'ix-review-wizard-step',
  templateUrl: './review-wizard-step.component.html',
  styleUrls: ['./review-wizard-step.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButton,
    MatStepperPrevious,
    TestDirective,
    MatStepperNext,
    RequiresRolesDirective,
    TranslateModule,
    FileSizePipe,
    MapValuePipe,
    AsyncPipe,
    TopologyCategoryDescriptionPipe,
    FormActionsComponent,
    SedDiskPasswordsComponent,
  ],
})
export class ReviewWizardStepComponent implements OnInit {
  private matDialog = inject(MatDialog);
  private store = inject(PoolManagerStore);
  private cdr = inject(ChangeDetectorRef);
  private dialogService = inject(DialogService);
  private translate = inject(TranslateService);
  private poolManagerValidation = inject(PoolManagerValidationService);
  private destroyRef = inject(DestroyRef);

  readonly isAddingVdevs = input<boolean>();

  readonly createPool = output();

  state: PoolManagerState;
  nonEmptyTopologyCategories: [VDevType, PoolManagerTopologyCategory][] = [];
  // Disk names of each vdev the user built by hand, so they can be checked before the pool is created.
  manualVdevDisks = new Map<VDevType, string[]>();
  poolCreationErrors: PoolCreationError[];
  isCreateDisabled = false;

  protected totalCapacity$ = this.store.totalUsableCapacity$;
  protected readonly vdevTypeLabels = vdevTypeLabels;
  protected isLimitedToOneLayout = isTopologyLimitedToOneLayout;

  protected readonly Role = Role;
  protected readonly EncryptionType = EncryptionType;

  get showStartOver(): boolean {
    return Boolean(
      this.state?.name
      || this.state?.encryptionType !== EncryptionType.None
      || this.nonEmptyTopologyCategories?.length,
    );
  }

  get hasVdevs(): boolean {
    return Object.keys(this.state.topology).some((type) => {
      return this.state.topology[type as VDevType].vdevs.length > 0;
    });
  }

  get limitToEnclosureName(): string | undefined {
    const limitToSingleEnclosure = this.state.enclosureSettings.limitToSingleEnclosure;
    if (limitToSingleEnclosure === null) {
      return undefined;
    }

    return this.state.enclosures.find((enclosure) => {
      return enclosure.id === this.state.enclosureSettings.limitToSingleEnclosure;
    })?.name;
  }

  ngOnInit(): void {
    this.store.state$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((state) => {
      this.state = state;
      this.nonEmptyTopologyCategories = this.filterNonEmptyCategories(state.topology);
      this.manualVdevDisks = new Map(this.nonEmptyTopologyCategories
        .filter(([, category]) => category.hasCustomDiskSelection)
        .map(([type, category]) => [type, category.vdevs.map((vdev) => vdev.map((disk) => disk.devname).join(', '))]));
      this.cdr.markForCheck();
    });

    combineLatest([
      this.poolManagerValidation.getPoolCreationErrors(),
      this.store.sedDiskPasswords$,
    ]).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(([errors, sedDiskPasswords]) => {
      this.poolCreationErrors = errors;
      this.isCreateDisabled = errors.some((error) => error.severity === PoolCreationSeverity.Error)
        || !sedDiskPasswords.isValid;
      this.cdr.markForCheck();
    });
  }

  onInspectVdevsPressed(): void {
    this.matDialog.open(InspectVdevsDialog, {
      data: {
        topology: this.state.topology,
        enclosures: this.state.enclosures,
      },
      panelClass: 'inspect-vdevs-dialog',
    });
  }

  private filterNonEmptyCategories(topology: PoolManagerTopology): [VDevType, PoolManagerTopologyCategory][] {
    return Object.keys(topology).reduce((acc, type) => {
      const category = topology[type as VDevType];
      if (category.vdevs.length > 0) {
        acc.push([type as VDevType, category]);
      }
      return acc;
    }, [] as [VDevType, PoolManagerTopologyCategory][]);
  }

  startOver(): void {
    this.dialogService
      .confirm({
        title: this.translate.instant('Start Over'),
        message: this.translate.instant('Are you sure you want to start over?'),
        hideCheckbox: false,
        buttonText: this.translate.instant('Start Over'),
      })
      .pipe(
        filter(Boolean),
        takeUntilDestroyed(this.destroyRef),
      ).subscribe(() => {
        this.store.startOver();
      });
  }
}
