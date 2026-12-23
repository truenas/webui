import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import {
  apply, FieldTree, required, SchemaPathTree,
} from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
} from '@truenas/ui-components';
import { helptextActiveDirectory } from 'app/helptext/directory-service/active-directory';
import { ActiveDirectoryConfig } from 'app/interfaces/active-directory-config.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import {
  IdmapConfigComponent, idmapSchema,
} from 'app/pages/directory-service/components/directory-services-form/active-directory-config/idmap-config/idmap-config.component';
import {
  TrustedDomainsConfigComponent, trustedDomainsSchema,
} from 'app/pages/directory-service/components/directory-services-form/active-directory-config/trusted-domains-config/trusted-domains-config.component';
import {
  ActiveDirectoryModel, domainIdmapPayload,
} from 'app/pages/directory-service/components/directory-services-form/directory-services-form.model';

/** Rules for the Active Directory group, its IDMAP and trusted domains included. */
export function activeDirectorySchema(path: SchemaPathTree<ActiveDirectoryModel>): void {
  required(path.hostname);
  required(path.domain);
  apply(path.idmap, idmapSchema);
  trustedDomainsSchema(path.trusted_domains);
}

/**
 * The Active Directory `configuration` of the `directoryservices.update` payload. `idmap` is left out while the
 * server defaults are used, and `site` while it is empty; a trusted domain row with no backend is not sent.
 */
export function activeDirectoryPayload(model: ActiveDirectoryModel): ActiveDirectoryConfig {
  const config: Partial<ActiveDirectoryConfig> = {
    hostname: model.hostname,
    domain: model.domain,
    use_default_domain: model.use_default_domain,
    enable_trusted_domains: model.enable_trusted_domains,
    computer_account_ou: model.computer_account_ou || null,
    trusted_domains: model.trusted_domains
      .filter((domain) => domain.idmap_backend)
      .map((domain) => domainIdmapPayload(domain)),
  };

  if (!model.idmap.use_default_idmap) {
    config.idmap = {
      builtin: { ...model.idmap.builtin },
      idmap_domain: domainIdmapPayload(model.idmap.idmap_domain),
    };
  }

  if (model.site) {
    config.site = model.site;
  }

  return config as ActiveDirectoryConfig;
}

@Component({
  selector: 'ix-active-directory-config',
  templateUrl: './active-directory-config.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TrustedDomainsConfigComponent,
    TranslateModule,
    IdmapConfigComponent,
  ],
})
export class ActiveDirectoryConfigComponent {
  /** The Active Directory group of the directory services form; its rules are {@link activeDirectorySchema}. */
  readonly form = input.required<FieldTree<ActiveDirectoryModel>>();

  protected readonly helptext = helptextActiveDirectory;
}
