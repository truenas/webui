import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, OnInit, inject, signal,
} from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { Observable, of } from 'rxjs';
import { map, switchMap, tap } from 'rxjs/operators';
import { KeychainCredentialType } from 'app/enums/keychain-credential-type.enum';
import { idNameArrayToOptions } from 'app/helpers/operators/options.operators';
import { helptextSystemCloudcredentials as helptext } from 'app/helptext/system/cloud-credentials';
import { KeychainSshKeyPair } from 'app/interfaces/keychain-credential.interface';
import { Option } from 'app/interfaces/option.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { ApiService } from 'app/modules/websocket/api.service';
import { BaseProviderFormComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/base-provider-form';

const newOption = 'NEW';

interface SftpProviderModel {
  host: string;
  port: number | null;
  user: string;
  pass: string;
  private_key: number | typeof newOption | null;
}

@Component({
  selector: 'ix-sftp-provider-form',
  templateUrl: './sftp-provider-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TranslateModule,
    AsyncPipe,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
  ],
})
export class SftpProviderFormComponent extends BaseProviderFormComponent<SftpProviderModel> implements OnInit {
  protected readonly InputType = InputType;

  private api = inject(ApiService);
  private translate = inject(TranslateService);

  protected readonly model = signal<SftpProviderModel>({
    host: '',
    port: null,
    user: '',
    pass: '',
    private_key: null,
  });

  protected readonly form = form(this.model, (path) => {
    required(path.host);
    required(path.user);
  });

  privateKeys$: Observable<Option[]>;

  override beforeSubmit(): Observable<unknown> {
    if (this.model().private_key !== newOption) {
      return of(true);
    }

    return this.makeNewKeypair();
  }

  override readonly helptext = helptext;

  ngOnInit(): void {
    this.loadPrivateKeys();
  }

  private loadPrivateKeys(): void {
    this.privateKeys$ = this.api.query('keychaincredential.query', [['type', '=', KeychainCredentialType.SshKeyPair]])
      .pipe(
        idNameArrayToOptions(),
        map((options) => {
          return [
            {
              label: this.translate.instant('Generate New'),
              value: newOption,
            },
            ...options,
          ];
        }),
      );
  }

  private makeNewKeypair(): Observable<unknown> {
    return this.api.call('keychaincredential.generate_ssh_key_pair').pipe(
      switchMap((keypair) => {
        const createCredential: Omit<KeychainSshKeyPair, 'id'> = {
          name: this.translate.instant('{key} Key', {
            key: this.model().host,
          }),
          type: KeychainCredentialType.SshKeyPair,
          attributes: keypair,
        };

        return this.api.call('keychaincredential.create', [createCredential]).pipe(
          tap((createdKey) => {
            this.loadPrivateKeys();
            this.model.update((model) => ({ ...model, private_key: createdKey.id }));
          }),
        );
      }),
    );
  }
}
