import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, inject, signal,
} from '@angular/core';
import { form, hidden, required } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent, TnTestIdDirective,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { mapToOptions } from 'app/helpers/options.helper';
import { DetailsItemComponent } from 'app/modules/details-table/details-item/details-item.component';
import { DetailsTableComponent } from 'app/modules/details-table/details-table.component';
import { EditableComponent } from 'app/modules/forms/editable/editable.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { MapValuePipe } from 'app/modules/pipes/map-value/map-value.pipe';
import { BaseProviderFormComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/base-provider-form';

interface OpenstackSwiftProviderModel {
  user: string;
  key: string;
  auth: string;
  auth_version: number;
  user_id: string;
  domain: string;
  tenant: string;
  tenant_id: string;
  tenant_domain: string;
  auth_token: string;
  region: string;
  storage_url: string;
  endpoint_type: string;
}

@Component({
  selector: 'ix-openstack-swift-provider-form',
  templateUrl: './openstack-swift-provider-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnTestIdDirective,
    DetailsTableComponent,
    DetailsItemComponent,
    EditableComponent,
    TranslateModule,
    MapValuePipe,
    AsyncPipe,
  ],
})
export class OpenstackSwiftProviderFormComponent extends BaseProviderFormComponent<OpenstackSwiftProviderModel> {
  private translate = inject(TranslateService);

  protected readonly InputType = InputType;

  protected readonly model = signal<OpenstackSwiftProviderModel>({
    user: '',
    key: '',
    auth: '',
    auth_version: 0,

    user_id: '',
    domain: '',
    tenant: '',
    tenant_id: '',
    tenant_domain: '',
    auth_token: '',
    region: '',
    storage_url: '',
    endpoint_type: '',
  });

  protected readonly isVersion3 = computed(() => this.model().auth_version === 3);

  /** The v3-only fields are hidden for other versions, which also leaves them out of the payload. */
  protected readonly form = form(this.model, (path) => {
    required(path.user);
    required(path.key);
    required(path.auth);
    hidden(path.user_id, { when: () => !this.isVersion3() });
    hidden(path.domain, { when: () => !this.isVersion3() });
    hidden(path.tenant_domain, { when: () => !this.isVersion3() });
  });

  readonly authVersions = new Map([
    [0, 'Auto(vX)'],
    [1, 'v1'],
    [2, 'v2'],
    [3, 'v3'],
  ]);

  readonly authVersions$ = of(mapToOptions(this.authVersions, this.translate));

  readonly endpointTypes = new Map([
    ['public', 'Public'],
    ['internal', 'Internal'],
    ['admin', 'Admin'],
  ]);

  readonly endpointTypes$ = of(mapToOptions(this.endpointTypes, this.translate));
}
