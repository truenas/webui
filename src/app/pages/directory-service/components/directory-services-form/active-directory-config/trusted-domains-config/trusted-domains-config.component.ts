import {
  ChangeDetectionStrategy, Component, inject, input,
} from '@angular/core';
import { applyEach, FieldTree, SchemaPathTree } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType,
  TnCheckboxComponent, TnFormFieldComponent, TnFormListComponent, TnFormListItemComponent,
  TnFormSectionComponent, TnInputComponent, TnSelectComponent, TnSelectOption,
} from '@truenas/ui-components';
import { ActiveDirectorySchemaMode, IdmapBackend } from 'app/enums/directory-services.enum';
import { helptextActiveDirectory } from 'app/helptext/directory-service/active-directory';
import { helptextIdmap } from 'app/helptext/directory-service/idmap';
import { helptextLdap } from 'app/helptext/directory-service/ldap';
import { domainIdmapTypeOptions } from 'app/interfaces/active-directory-config.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { normalizeTestIdString } from 'app/modules/test-id/normalize-test-id.utils';
import { translateOptions } from 'app/modules/translate/translate.helper';
import {
  idmapDomainSchema,
} from 'app/pages/directory-service/components/directory-services-form/active-directory-config/idmap-config/idmap-config.component';
import {
  ActiveDirectoryModel, IdmapDomainModel, newTrustedDomainModel,
} from 'app/pages/directory-service/components/directory-services-form/directory-services-form.model';

/**
 * Rules for the trusted domain rows. They apply whether or not Enable Trusted Domains is ticked, as they did
 * when each row was a Reactive group, so a half-filled row still blocks the save after the list is hidden.
 */
export function trustedDomainsSchema(path: SchemaPathTree<IdmapDomainModel[]>): void {
  applyEach(path, (row) => idmapDomainSchema(row));
}

@Component({
  selector: 'ix-trusted-domains-config',
  templateUrl: './trusted-domains-config.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TranslateModule,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnCheckboxComponent,
    TnInputComponent,
    TnSelectComponent,
    TnFormListComponent,
    TnFormListItemComponent,
  ],
})
export class TrustedDomainsConfigComponent {
  private translate = inject(TranslateService);

  /** The Active Directory group, for its Enable Trusted Domains box and the `trusted_domains` rows. */
  readonly form = input.required<FieldTree<ActiveDirectoryModel>>();

  protected readonly helptextAd = helptextActiveDirectory;
  protected readonly helptext = helptextIdmap.idmap;
  protected readonly helptextLdap = helptextLdap;

  protected readonly IdmapBackend = IdmapBackend;
  protected readonly InputType = InputType;

  // Labels are the enum values themselves, so there is nothing to translate.
  protected readonly schemaModeOptions: TnSelectOption<ActiveDirectorySchemaMode>[] = [
    { label: ActiveDirectorySchemaMode.Rfc2307, value: ActiveDirectorySchemaMode.Rfc2307 },
    { label: ActiveDirectorySchemaMode.Sfu, value: ActiveDirectorySchemaMode.Sfu },
    { label: ActiveDirectorySchemaMode.Sfu20, value: ActiveDirectorySchemaMode.Sfu20 },
  ];

  protected readonly trustedDomainIdmapOptions = translateOptions(this.translate, domainIdmapTypeOptions);

  private readonly rawIdmapBackendLabels = new Map(
    domainIdmapTypeOptions.map((option) => [option.value, option.label]),
  );

  /**
   * The legacy select keyed an option's `data-test` off the RAW (untranslated) label, while the
   * template rendered a translated one. `tn-select` derives the id from the label it is given, so keying it
   * off the pre-translated list would make every option id follow the UI language. Map back to the
   * raw marker — through lodash kebab, which the library's own normalizer does not reproduce at a
   * letter/digit boundary (`RFC2307` → `rfc-2307`) — to keep the ids byte-identical.
   */
  protected readonly idmapBackendOptionTestId = (option: TnSelectOption<IdmapBackend>): string => {
    return normalizeTestIdString(this.rawIdmapBackendLabels.get(option.value) ?? option.label);
  };

  /** Same letter/digit kebab gap as {@link idmapBackendOptionTestId}: `SFU20` → `sfu-20`. */
  protected readonly schemaModeOptionTestId = (option: TnSelectOption<ActiveDirectorySchemaMode>): string => {
    return normalizeTestIdString(option.label);
  };

  protected addTrustedDomain(): void {
    this.form().trusted_domains().value.update((rows) => [...rows, newTrustedDomainModel()]);
  }

  protected removeTrustedDomain(index: number): void {
    this.form().trusted_domains().value.update((rows) => rows.filter((_, i) => i !== index));
  }
}
