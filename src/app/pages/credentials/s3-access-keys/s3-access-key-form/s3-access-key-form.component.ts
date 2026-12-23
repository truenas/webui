import {
  ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal,
} from '@angular/core';
import {
  disabled, form, hidden, required,
} from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnCheckboxComponent, TnDateInputComponent, TnDialog, TnFormFieldComponent, TnFormSectionComponent,
  TnInputComponent,
} from '@truenas/ui-components';
import { startOfTomorrow } from 'date-fns';
import { map, Observable } from 'rxjs';
import { Role } from 'app/enums/role.enum';
import { helptextSharingS3 } from 'app/helptext/sharing';
import {
  S3AccessKey, toS3AccessKey, toS3AccessKeyCreateArgs, toS3AccessKeyUpdateArgs,
} from 'app/interfaces/s3.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { IxUserComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-user-combobox.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { validateFutureDate } from 'app/modules/forms/signal-forms/signal-validators';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  S3AccessKeyCredentialsDialogComponent,
} from 'app/pages/credentials/s3-access-keys/s3-access-key-credentials-dialog/s3-access-key-credentials-dialog.component';
import { s3UserDirectoryOptions, s3UserFormPreset } from 'app/pages/sharing/s3/utils/s3-user-picker.utils';

interface S3AccessKeyFormModel {
  name: string;
  username: string;
  enabled: boolean;
  manage_buckets: boolean;
  nonExpiring: boolean;
  expires_at: Date | null;
}

@Component({
  selector: 'ix-s3-access-key-form',
  templateUrl: './s3-access-key-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TnDateInputComponent,
    IxUserComboboxComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class S3AccessKeyFormComponent extends IxFormHostForm<boolean, S3AccessKeyFormModel> implements OnInit {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private tnDialog = inject(TnDialog);
  private serverErrors = inject(SignalFormErrors);

  /** Access key being edited; absent when adding. Supplied by the `<tn-side-panel>` host. */
  readonly accessKey = input<S3AccessKey | undefined>(undefined);

  protected readonly requiredRoles = [Role.SharingS3Write, Role.SharingWrite];
  protected readonly helptext = helptextSharingS3;
  /** A picked day is midnight, which middleware already counts as past when it is today. */
  protected readonly minExpiryDate = startOfTomorrow();
  protected readonly userDirectoryOptions = s3UserDirectoryOptions;
  protected readonly userFormPreset = s3UserFormPreset;

  protected readonly isNew = computed(() => !this.accessKey());

  private readonly model = signal<S3AccessKeyFormModel>({
    name: '',
    username: '',
    enabled: true,
    // Off by default: the flag widens what the key may do, and middleware refuses it for an account
    // without SHARING_S3_WRITE, with the error landing on this field.
    manage_buckets: false,
    // Keys expire unless the admin opts out, so a new key asks for a date up front.
    nonExpiring: false,
    expires_at: null,
  });

  protected readonly form = form(this.model, (path) => {
    required(path.name);
    required(path.username);
    // The account an access key belongs to cannot be changed.
    disabled(path.username, { when: () => !this.isNew() });
    // Unchecking "Non-expiring" is a request for an expiry, so the date becomes mandatory.
    hidden(path.expires_at, { when: ({ valueOf }) => valueOf(path.nonExpiring) });
    validateFutureDate(path.expires_at);
    required(path.expires_at);
    this.serverErrors.apply(path);
  });

  ngOnInit(): void {
    const accessKey = this.accessKey();
    if (accessKey) {
      this.setKeyForEdit(accessKey);
    }
  }

  protected handleSubmit = (): SubmitResult<boolean, S3AccessKey> => {
    const {
      name, username, enabled, manage_buckets: manageBuckets, nonExpiring, expires_at: expiresAtDate,
    } = this.model();
    const expiresAt = (nonExpiring || !expiresAtDate) ? null : { $date: expiresAtDate.getTime() };
    const accessKey = this.accessKey();

    // No `withLoader()`: the panel's own progress bar and disabled Save now cover the save, and a
    // full-screen blocking overlay on top of them was always redundant.
    const request$: Observable<S3AccessKey> = accessKey
      ? this.api.call('s3.accesskey.update', [accessKey.id, toS3AccessKeyUpdateArgs({
          name, enabled, expires_at: expiresAt, manage_buckets: manageBuckets,
        })]).pipe(map(toS3AccessKey))
      : this.api.call('s3.accesskey.create', [toS3AccessKeyCreateArgs({
          name, username, enabled, expires_at: expiresAt, manage_buckets: manageBuckets,
        })]).pipe(map(toS3AccessKey));

    return {
      request$,
      successMessage: this.isNew()
        ? this.translate.instant('S3 access key created')
        : this.translate.instant('S3 access key updated'),
      // The secret is only ever returned once, so show it before the panel closes.
      onSuccess: (created) => {
        if (this.isNew()) {
          this.tnDialog.open(S3AccessKeyCredentialsDialogComponent, { data: created });
        }
      },
    };
  };

  private setKeyForEdit(key: S3AccessKey): void {
    this.model.set({
      name: key.name,
      username: key.username ?? '',
      enabled: key.enabled,
      manage_buckets: Boolean(key.manage_buckets),
      nonExpiring: !key.expires_at?.$date,
      expires_at: key.expires_at?.$date ? new Date(key.expires_at.$date) : null,
    });
    this.form().reset();
  }
}
