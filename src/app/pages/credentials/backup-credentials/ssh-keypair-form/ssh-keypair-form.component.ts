import {
  ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { form, required, validate } from '@angular/forms/signals';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnInputComponent,
} from '@truenas/ui-components';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { KeychainCredentialType } from 'app/enums/keychain-credential-type.enum';
import { Role } from 'app/enums/role.enum';
import { helptextSshKeypairs } from 'app/helptext/system/ssh-keypairs';
import { KeychainSshKeyPair } from 'app/interfaces/keychain-credential.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  FormSubmitEvent, IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { LoaderService } from 'app/modules/loader/loader.service';
import {
  SidePanelFooterMenu,
} from 'app/modules/slide-ins/form-side-panel/side-panel-footer-actions';
import { ApiService } from 'app/modules/websocket/api.service';
import { DownloadService } from 'app/services/download.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

interface SshKeypairFormModel {
  name: string;
  private_key: string;
  public_key: string;
}

@Component({
  selector: 'ix-ssh-keypair-form',
  templateUrl: './ssh-keypair-form.component.html',
  styleUrls: ['./ssh-keypair-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    RequiresRolesDirective,
    TnButtonComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class SshKeypairFormComponent extends IxFormHostForm<boolean, SshKeypairFormModel> {
  private serverErrors = inject(SignalFormErrors);
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private errorHandler = inject(ErrorHandlerService);
  private loader = inject(LoaderService);
  private download = inject(DownloadService);
  private destroyRef = inject(DestroyRef);

  readonly requiredRoles = [Role.KeychainCredentialWrite];

  /** The record being edited, supplied by the `<tn-side-panel>` host (undefined = create). */
  readonly editKeypair = input<KeychainSshKeyPair | undefined>(undefined);

  /** The record's keys live under `attributes`; flatten them onto the model. */
  protected transformEditKeypair = (data: unknown): Partial<SshKeypairFormModel> => {
    const keypair = data as KeychainSshKeyPair;
    return {
      name: keypair.name,
      private_key: keypair.attributes.private_key ?? '',
      public_key: keypair.attributes.public_key ?? '',
    };
  };

  private readonly model = signal<SshKeypairFormModel>({ name: '', private_key: '', public_key: '' });

  protected readonly form = form(this.model, (path) => {
    required(path.name);
    // A keypair needs at least one of its keys. The error sits on Public Key, the field the user reaches last.
    validate(path.public_key, ({ value, valueOf }) => {
      if (value() || valueOf(path.private_key)) {
        return null;
      }
      return {
        kind: 'atLeastOne',
        message: this.translate.instant('Enter a {first} or a {second}.', {
          first: this.translate.instant(helptextSshKeypairs.privateKeyLabel),
          second: this.translate.instant(helptextSshKeypairs.publicKeyLabel),
        }),
      };
    });
    this.serverErrors.apply(path);
  });

  readonly tooltips = {
    name: helptextSshKeypairs.nameTooltip,
    privateKey: helptextSshKeypairs.privateKeyTooltip,
    publicKey: helptextSshKeypairs.publicKeyTooltip,
  };

  readonly keyInstructions = helptextSshKeypairs.keyInstructions;

  /**
   * A "Download" dropdown rendered as a 3-dots icon-button in the `<tn-side-panel>` footer beside
   * Save. Each item is enabled only once the keypair has a name and the corresponding key is present.
   */
  readonly footerMenu = computed<SidePanelFooterMenu>(() => ({
    label: T('Download'),
    testId: 'download-actions',
    items: [
      {
        label: T('Download Private Key'),
        testId: 'download-private-key',
        disabled: () => !this.canDownloadKey('private_key'),
        onClick: () => this.onDownloadKey('private_key'),
      },
      {
        label: T('Download Public Key'),
        testId: 'download-public-key',
        disabled: () => !this.canDownloadKey('public_key'),
        onClick: () => this.onDownloadKey('public_key'),
      },
    ],
  }));

  protected onGenerateButtonPressed(): void {
    this.api.call('keychaincredential.generate_ssh_key_pair')
      .pipe(
        this.loader.withLoader(),
        this.errorHandler.withErrorHandler(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((keyPair) => {
        this.model.update((model) => ({
          ...model,
          public_key: keyPair.public_key,
          private_key: keyPair.private_key,
        }));
      });
  }

  private canDownloadKey(keyType: 'private_key' | 'public_key'): boolean {
    const value = this.model();
    return Boolean(value.name && value[keyType]);
  }

  protected onDownloadKey(keyType: 'private_key' | 'public_key'): void {
    const { name, [keyType]: key } = this.model();
    const filename = `${name}_${keyType}_rsa`;
    const blob = new Blob([key], { type: 'text/plain' });
    this.download.downloadBlob(blob, filename);
  }

  protected handleSubmit = (event: FormSubmitEvent<SshKeypairFormModel>): SubmitResult => {
    const values = this.model();
    const commonBody: Omit<KeychainSshKeyPair, 'id' | 'type'> = {
      name: values.name,
      attributes: {
        private_key: values.private_key,
        public_key: values.public_key,
      },
    };
    const editingKeypair = this.editKeypair();

    return {
      request$: editingKeypair
        ? this.api.call('keychaincredential.update', [editingKeypair.id, commonBody])
        : this.api.call('keychaincredential.create', [{
            ...commonBody,
            type: KeychainCredentialType.SshKeyPair,
          }]),
      successMessage: event.isEdit
        ? this.translate.instant('SSH Keypair updated')
        : this.translate.instant('SSH Keypair created'),
    };
  };
}
