import { Clipboard } from '@angular/cdk/clipboard';
import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnChanges, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { form } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { TnCardComponent, TnInputComponent, TnTestIdDirective } from '@truenas/ui-components';
import { finalize } from 'rxjs';
import { UiSearchDirective } from 'app/directives/ui-search.directive';
import { Role } from 'app/enums/role.enum';
import { NvmeOfSubsystemDetails, UpdateNvmeOfSubsystem } from 'app/interfaces/nvme-of.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { DetailsItemComponent } from 'app/modules/details-table/details-item/details-item.component';
import { DetailsTableComponent } from 'app/modules/details-table/details-table.component';
import {
  EditableSaveOnEnterDirective,
} from 'app/modules/forms/editable/editable-save-on-enter/editable-save-on-enter.directive';
import { EditableComponent } from 'app/modules/forms/editable/editable.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { NvmeOfService } from 'app/pages/sharing/nvme-of/services/nvme-of.service';
import { NvmeOfStore } from 'app/pages/sharing/nvme-of/services/nvme-of.store';
import { subsystemDetailsCardElements } from 'app/pages/sharing/nvme-of/subsystem-details/subsystem-details-card/subsystem-details-card.elements';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

interface SubsystemDetailsModel {
  name: string;
  subnqn: string;
}

@Component({
  selector: 'ix-subsystem-details-card',
  templateUrl: './subsystem-details-card.component.html',
  styleUrl: './subsystem-details-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnCardComponent,
    TnInputComponent,
    TranslateModule,
    DetailsItemComponent,
    DetailsTableComponent,
    EditableComponent,
    signalFormImports,
    EditableSaveOnEnterDirective,
    TnTestIdDirective,
    UiSearchDirective,
    AsyncPipe,
  ],
  providers: [SignalFormErrors],
})
export class SubsystemDetailsCardComponent implements OnChanges {
  private translate = inject(TranslateService);
  private snackbar = inject(SnackbarService);
  private serverErrors = inject(SignalFormErrors);
  private errorHandler = inject(ErrorHandlerService);
  private nvmeOfStore = inject(NvmeOfStore);
  private nvmeOfService = inject(NvmeOfService);
  private clipboard = inject(Clipboard);
  private auth = inject(AuthService);
  private destroyRef = inject(DestroyRef);

  subsystem = input.required<NvmeOfSubsystemDetails>();
  readonly nameUpdated = output<string>();

  protected isSaving = signal(false);

  private readonly model = signal<SubsystemDetailsModel>({ name: '', subnqn: '' });

  protected readonly form = form(this.model, (path) => this.serverErrors.apply(path));

  protected hasRole$ = this.auth.hasRole(Role.SharingNvmeTargetWrite);

  protected readonly searchableElements = subsystemDetailsCardElements;

  constructor() {
    // Each field saves on its own, outside `<ix-form>`, so the error service is pointed at the form here.
    this.serverErrors.connect(this.form);
  }

  ngOnChanges(): void {
    this.model.set({
      name: this.subsystem().name,
      subnqn: this.subsystem().subnqn,
    });
    this.form().reset();
  }

  protected copyNqn(): void {
    const copied = this.clipboard.copy(this.subsystem().subnqn);
    if (copied) {
      this.snackbar.success(this.translate.instant('Subsystem NQN copied to clipboard'));
    }
  }

  protected updateField(field: keyof SubsystemDetailsModel): void {
    const value = this.model()[field];
    if (value === this.subsystem()[field]) {
      return;
    }

    this.isSaving.set(true);
    const update: UpdateNvmeOfSubsystem = {
      [field]: value,
    };

    this.nvmeOfService.updateSubsystem(this.subsystem(), update)
      .pipe(
        finalize(() => this.isSaving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (updated) => {
          this.snackbar.success(this.translate.instant('Subsystem updated.'));
          if (field === 'name' && updated) {
            this.nameUpdated.emit(updated.name);
          }
          this.nvmeOfStore.initialize();
        },
        error: (error: unknown) => {
          // A verdict pinned on the field reopens the editable on it, but the bare input inside has nowhere
          // to show the message, so it goes to the error modal as well. Anything else is shown there already.
          if (this.serverErrors.handleValidationErrors(error)) {
            this.errorHandler.showErrorModal(error);
          }
        },
      });
  }
}
