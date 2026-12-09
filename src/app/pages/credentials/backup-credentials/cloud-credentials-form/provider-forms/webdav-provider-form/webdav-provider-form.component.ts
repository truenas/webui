import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, inject, signal,
} from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { SomeProviderAttributes } from 'app/interfaces/cloudsync-credential.interface';
import { IxFormatterService } from 'app/modules/forms/ix-forms/services/ix-formatter.service';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { BaseProviderFormComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/base-provider-form';

interface WebdavProviderModel {
  url: string;
  vendor: string;
  user: string;
  pass: string;
}

@Component({
  selector: 'ix-webdav-provider-form',
  templateUrl: './webdav-provider-form.component.html',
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
export class WebdavProviderFormComponent extends BaseProviderFormComponent<WebdavProviderModel> {
  protected readonly InputType = InputType;

  formatter = inject(IxFormatterService);
  private translate = inject(TranslateService);

  protected readonly model = signal<WebdavProviderModel>({
    url: '',
    vendor: 'NEXTCLOUD',
    user: '',
    pass: '',
  });

  protected readonly form = form(this.model, (path) => {
    required(path.url);
    required(path.user);
    required(path.pass);
  });

  vendors$ = of([
    {
      label: 'NEXTCLOUD',
      value: 'NEXTCLOUD',
    },
    {
      label: 'OWNCLOUD',
      value: 'OWNCLOUD',
    },
    {
      label: 'SHAREPOINT',
      value: 'SHAREPOINT',
    },
    {
      label: this.translate.instant('OTHER'),
      value: 'OTHER',
    },
  ]);

  override getSubmitAttributes(): SomeProviderAttributes {
    const attributes = super.getSubmitAttributes();
    const url = attributes.url;
    return {
      ...attributes,
      ...(typeof url === 'string' ? { url: this.formatter.stringAsUrlParsing(url) } : {}),
    };
  }
}
