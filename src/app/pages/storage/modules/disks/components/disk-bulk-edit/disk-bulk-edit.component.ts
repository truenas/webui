import {
  ChangeDetectionStrategy, Component, computed, inject, input, OnInit, signal,
} from '@angular/core';
import { form } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnIconComponent,
  TnSelectComponent,
  TnTestIdDirective,
} from '@truenas/ui-components';
import { isNull, omitBy } from 'lodash-es';
import { filter, map, take } from 'rxjs/operators';
import { DiskPowerLevel } from 'app/enums/disk-power-level.enum';
import { DiskStandby } from 'app/enums/disk-standby.enum';
import { JobState } from 'app/enums/job-state.enum';
import { Role } from 'app/enums/role.enum';
import { helptextDisks } from 'app/helptext/storage/disks/disks';
import { CoreBulkResponse } from 'app/interfaces/core-bulk.interface';
import { Disk, DiskUpdate } from 'app/interfaces/disk.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import {
  IxFormHostForm,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { translateOptions } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  advPowerManagementOptionTestId, DiskFormResponse,
} from 'app/pages/storage/modules/disks/components/disk-form/disk-form.component';

/** One `disk.update` argument pair, as `core.bulk` takes them. */
type DiskBulkUpdate = [id: string, update: DiskUpdate];

/** A `null` setting is one the selected disks disagree on, or have no value for; it is not saved. */
interface DiskBulkEditModel {
  hddstandby: DiskStandby | null;
  advpowermgmt: DiskPowerLevel | null;
}

/** What a finished `core.bulk` leaves the form to act on: what applied, and every per-disk result. */
interface DiskBulkResult {
  applied: DiskBulkUpdate[];
  results: CoreBulkResponse[];
}

@Component({
  selector: 'ix-disk-bulk-edit',
  templateUrl: 'disk-bulk-edit.component.html',
  styleUrl: 'disk-bulk-edit.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnTestIdDirective,
    IxFormComponent,
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnIconComponent,
    TnSelectComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class DiskBulkEditComponent extends IxFormHostForm<DiskFormResponse, DiskBulkEditModel> implements OnInit {
  private dialogService = inject(DialogService);
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private snackbar = inject(SnackbarService);
  private serverErrors = inject(SignalFormErrors);

  /** The disks being edited, supplied by the `<tn-side-panel>` host before `ngOnInit`. */
  readonly disksToEdit = input.required<Disk[]>();

  protected readonly requiredRoles = [Role.DiskWrite];

  protected readonly diskNames = computed(() => this.disksToEdit().map((disk) => disk.name));

  private readonly model = signal<DiskBulkEditModel>({ hddstandby: null, advpowermgmt: null });

  protected readonly form = form(this.model, (path) => {
    this.serverErrors.apply(path);
  });

  protected readonly helptext = helptextDisks;
  protected readonly helptextBulkEdit = helptextDisks.bulkEdit;
  protected readonly disksTooltip = this.translate.instant(helptextDisks.bulkEdit.disks.tooltip);
  protected readonly hddstandbyOptions = translateOptions(this.translate, helptextDisks.standbyOptions);
  protected readonly advpowermgmtOptions = translateOptions(
    this.translate,
    helptextDisks.advancedPowerManagementOptions,
  );

  protected readonly optionLabelTestId = advPowerManagementOptionTestId;

  ngOnInit(): void {
    const disks = this.disksToEdit();

    this.model.set({
      hddstandby: this.commonValue(disks.map((disk) => disk.hddstandby)),
      advpowermgmt: this.commonValue(disks.map((disk) => disk.advpowermgmt)),
    });
  }

  protected readonly handleSubmit = (): SubmitResult<DiskFormResponse, DiskBulkResult> => {
    const req = this.prepareDataSubmit();
    const successText = this.translate.instant(
      'Successfully saved {n, plural, one {Disk} other {Disks}} settings.',
      { n: req.length },
    );

    return {
      request$: this.api.job('core.bulk', ['disk.update', req]).pipe(
        filter((job) => job.state === JobState.Success),
        take(1),
        // core.bulk reports per-disk failures in its result and isn't transactional, so resolve with the
        // disks that did update (all-failed resolves empty and still reloads) and keep the errors for
        // `onSuccess`. Results are read defensively in case a response comes back short.
        map((job) => {
          const results = job.result ?? [];
          return {
            applied: req.filter((_, index) => results[index]?.error === null),
            results,
          };
        }),
      ),
      // Both raised from `onSuccess` (the template suppresses `<ix-form>`'s own snackbar), which
      // runs as the panel closes — reporting from inside `request$` would put the error dialog
      // over a panel still held open by the submit feedback delay, which then slides away under
      // it. The snackbar only when every disk was applied: a partial failure still resolves
      // successfully, but it has already reported itself through the error dialog, and
      // "Successfully saved" beside that dialog would lie.
      successMessage: null,
      onSuccess: ({ applied, results }) => {
        this.reportFailures(results);
        if (applied.length === req.length) {
          this.snackbar.success(successText);
        }
      },
      // The panel host forwards this to its opener, which reconciles the rows that changed.
      closeWith: ({ applied }) => this.toResponse(applied),
    };
  };

  /**
   * One dialog for the whole bulk, listing each distinct reason: a dialog per failed disk was a
   * storm, but three disks failing three different ways must not collapse to whichever came first.
   * `dialogService.error` renders a single report as the plain error dialog and several as one
   * multi-error dialog, so a lone failure looks exactly as it did before.
   */
  private reportFailures(results: CoreBulkResponse[]): void {
    const messages = [...new Set(
      results.map((result) => result?.error).filter((error): error is string => Boolean(error)),
    )];
    if (!messages.length) {
      return;
    }

    const title = this.translate.instant(helptextDisks.errorDialogTitle);
    this.dialogService.error(messages.map((message) => ({ title, message })));
  }

  /** The value every disk shares, or `null` when they disagree. */
  private commonValue<T>(values: T[]): T | null {
    return values.every((value) => value === values[0]) ? (values[0] || null) : null;
  }

  private toResponse(entries: DiskBulkUpdate[]): DiskFormResponse {
    return entries.map(([identifier, diskUpdate]) => ({ identifier, ...diskUpdate }));
  }

  private prepareDataSubmit(): DiskBulkUpdate[] {
    const update = omitBy(this.model(), isNull) as DiskUpdate;

    return this.disksToEdit().map((disk) => [disk.identifier, update]);
  }
}
