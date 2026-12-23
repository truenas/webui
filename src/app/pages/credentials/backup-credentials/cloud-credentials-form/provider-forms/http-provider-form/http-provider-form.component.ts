import {
  ChangeDetectionStrategy, Component, inject, signal,
} from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import { TnFormFieldComponent, TnFormSectionComponent, TnInputComponent } from '@truenas/ui-components';
import { SomeProviderAttributes } from 'app/interfaces/cloudsync-credential.interface';
import { IxFormatterService } from 'app/modules/forms/ix-forms/services/ix-formatter.service';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { BaseProviderFormComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/base-provider-form';

interface HttpProviderModel {
  url: string;
}

@Component({
  selector: 'ix-http-provider-form',
  templateUrl: './http-provider-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TranslateModule,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
  ],
})
export class HttpProviderFormComponent extends BaseProviderFormComponent<HttpProviderModel> {
  formatter = inject(IxFormatterService);

  protected readonly model = signal<HttpProviderModel>({ url: '' });

  protected readonly form = form(this.model, (path) => {
    required(path.url);
  });

  override getSubmitAttributes(): SomeProviderAttributes {
    return {
      ...super.getSubmitAttributes(),
      url: this.formatter.stringAsUrlParsing(this.model().url ?? ''),
    };
  }
}
