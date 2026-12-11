import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, OnInit, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  applyEach, disabled, form, hidden, maxLength, minLength, pattern, required,
} from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnBannerComponent, TnCheckboxComponent, TnFormFieldComponent, TnInputComponent, TnTestIdDirective,
} from '@truenas/ui-components';
import { Role } from 'app/enums/role.enum';
import { helptextSharingS3 } from 'app/helptext/sharing';
import { S3RecoverableBucket, S3RecoverBucket, S3RecoveredBucket } from 'app/interfaces/s3.interface';
import { IxUserComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-user-combobox.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { SidePanelForm } from 'app/modules/slide-ins/side-panel-form.directive';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { s3BucketNamePattern } from 'app/pages/sharing/s3/utils/s3-bucket.utils';
import { s3UserDirectoryOptions, s3UserFormPreset } from 'app/pages/sharing/s3/utils/s3-user-picker.utils';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

interface RecoverRow {
  /** The bucket as it was backed up, which the fields below start from. */
  bucket: S3RecoverableBucket;
  selected: boolean;
  name: string;
  owner: string;
}

/**
 * Re-registers buckets from datasets that still hold them (deleted by mistake, or replicated to a DR
 * system). `sharing.s3.recover` restores each bucket's saved configuration, except the name and owner,
 * which can clash here. Each dataset succeeds or fails on its own, so failures stay listed with their
 * reason; the opener reloads on any close. Also replaces the bucket form when a new bucket's dataset
 * holds a deleted one, scoped by {@link dataset}.
 */
@Component({
  selector: 'ix-s3-bucket-recover-form',
  templateUrl: './s3-bucket-recover-form.component.html',
  styleUrls: ['./s3-bucket-recover-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TranslateModule,
    TnBannerComponent,
    TnCheckboxComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnTestIdDirective,
    IxUserComboboxComponent,
  ],
})
export class S3BucketRecoverFormComponent extends SidePanelForm implements OnInit {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private snackbar = inject(SnackbarService);
  private errorHandler = inject(ErrorHandlerService);
  private destroyRef = inject(DestroyRef);

  /** Limits the panel to the bucket on this dataset; absent, every recoverable bucket is listed. */
  readonly dataset = input<string | undefined>(undefined);

  /** Gates the host-rendered footer Save. */
  readonly requiredRoles = [Role.SharingS3Write, Role.SharingWrite];
  protected readonly helptext = helptextSharingS3;
  protected readonly ownerDirectoryOptions = s3UserDirectoryOptions;
  protected readonly userFormPreset = s3UserFormPreset;

  private readonly model = signal<{ buckets: RecoverRow[] }>({ buckets: [] });

  /** Why the last attempt to recover a bucket failed, as middleware put it, by dataset. */
  protected readonly errors = signal<Record<string, string>>({});

  /** The listing on open, then each recover request. */
  protected readonly isLoading = signal(true);
  protected readonly loadFailed = signal(false);

  protected readonly form = form(this.model, (path) => {
    // Held while the request is out: an edit made now would land on a row whose values were already sent, and a
    // failed row would then show what middleware never saw.
    disabled(path, { when: () => this.isLoading() });
    applyEach(path.buckets, (row) => {
      // Hidden while the bucket is unticked, as on screen: an invalid one would otherwise hold Recover disabled
      // with nothing to fix.
      hidden(row.name, { when: ({ valueOf }) => !valueOf(row.selected) });
      required(row.name);
      minLength(row.name, 3);
      maxLength(row.name, 63);
      pattern(row.name, s3BucketNamePattern);
      hidden(row.owner, { when: ({ valueOf }) => !valueOf(row.selected) });
      required(row.owner);
    });
  });

  private readonly selectedRows = computed(() => this.model().buckets.filter((row) => row.selected));

  private readonly formCanSubmit = this.trackCanSubmit(this.isLoading);
  readonly canSubmit = computed(() => this.formCanSubmit() && this.selectedRows().length > 0);

  /** Whether anything was edited when the request in flight went out. */
  private wasDirtyOnSubmit = false;

  ngOnInit(): void {
    this.api.call('sharing.s3.recoverable_buckets').pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (buckets) => {
        const dataset = this.dataset();
        const rows = buckets
          .filter((bucket) => !dataset || bucket.dataset === dataset)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((bucket): RecoverRow => ({
            bucket, selected: true, name: bucket.name, owner: bucket.owner,
          }));
        this.model.set(toFormModel({ buckets: rows }));
        this.isLoading.set(false);
      },
      error: (error: unknown) => {
        this.isLoading.set(false);
        this.loadFailed.set(true);
        this.errorHandler.showErrorModal(error);
      },
    });
  }

  /** A disabled form reads as pristine, so the edits a request is out for are counted from before it was held. */
  override hasUnsavedChanges(): boolean {
    return this.isLoading() ? this.wasDirtyOnSubmit : super.hasUnsavedChanges();
  }

  protected onSubmit(): void {
    const selected = this.selectedRows();
    if (!selected.length || this.form().invalid()) {
      return;
    }

    this.wasDirtyOnSubmit = this.form().dirty();
    this.isLoading.set(true);
    this.api.call('sharing.s3.recover', [selected.map((row) => this.toRecoverBucket(row))]).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (results) => this.applyResults(results),
      error: (error: unknown) => {
        this.isLoading.set(false);
        this.errorHandler.showErrorModal(error);
      },
    });
  }

  /** Overrides only what was changed, so a bucket left as it was comes back from its backup untouched. */
  private toRecoverBucket({ bucket, name, owner }: RecoverRow): S3RecoverBucket {
    return {
      dataset: bucket.dataset,
      name_override: name === bucket.name ? null : name,
      owner_override: owner === bucket.owner ? null : owner,
    };
  }

  private applyResults(results: S3RecoveredBucket[]): void {
    this.isLoading.set(false);
    const answers = new Map(results.map((result) => [result.dataset, result]));

    const rows = this.model().buckets;
    const remaining = rows.filter((row) => !answers.get(row.bucket.dataset)?.bucket);
    const recoveredCount = rows.length - remaining.length;
    this.model.set({ buckets: remaining });

    const failures = results.filter((result) => !result.bucket).map((result) => [
      result.dataset,
      result.error || this.translate.instant('The bucket could not be recovered.'),
    ]);
    this.errors.update((errors) => ({ ...errors, ...Object.fromEntries(failures) as Record<string, string> }));

    if (recoveredCount) {
      this.snackbar.success(this.translate.instant(
        '{n, plural, one {# bucket recovered} other {# buckets recovered}}',
        { n: recoveredCount },
      ));
    }

    if (results.every((result) => result.bucket)) {
      this.close(true);
      return;
    }

    // What failed stays on screen with its reason. Nothing here is unsaved any more, so closing the panel to deal
    // with it elsewhere (e.g. renaming a clashing bucket) should not ask to discard anything.
    this.form().reset();
  }
}
