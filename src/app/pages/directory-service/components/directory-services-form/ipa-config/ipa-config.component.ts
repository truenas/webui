import {
  ChangeDetectionStrategy, Component, computed, input,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  disabled, FieldTree, max, min, pattern, required, SchemaPath, SchemaPathTree,
} from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  InputType,
  TnCheckboxComponent,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnInputComponent,
} from '@truenas/ui-components';
import { skip } from 'rxjs';
import { IdmapBackend } from 'app/enums/directory-services.enum';
import { helptextIpa } from 'app/helptext/directory-service/ipa';
import { IpaConfig, IpaSmbDomain } from 'app/interfaces/ipa-config.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import {
  IpaModel, smbDomainRangeHighDefault, smbDomainRangeLowDefault,
} from 'app/pages/directory-service/components/directory-services-form/directory-services-form.model';

const smbDomainRangeMin = 1000;
const smbDomainRangeMax = 2147000000;

/** Rules for the IPA group. The SMB domain fields are disabled, and so not checked, while the default is used. */
export function ipaSchema(path: SchemaPathTree<IpaModel>): void {
  required(path.target_server);
  required(path.hostname);
  required(path.domain);
  required(path.basedn);

  const smbDomainFields: SchemaPath<string | number | null>[] = [
    path.smb_domain_name,
    path.smb_domain_domain_name,
    path.smb_domain_domain_sid,
    path.smb_domain_range_low,
    path.smb_domain_range_high,
  ];
  smbDomainFields.forEach((field) => {
    disabled(field, { when: ({ valueOf }) => valueOf(path.use_default_smb_domain) });
  });

  pattern(path.smb_domain_name, /^(?![0-9]*$)[a-zA-Z0-9.\-_!@#$%^&()'{}~]{1,15}$/);
  required(path.smb_domain_range_low);
  required(path.smb_domain_range_high);
  min(path.smb_domain_range_low, smbDomainRangeMin);
  max(path.smb_domain_range_low, smbDomainRangeMax);
  min(path.smb_domain_range_high, smbDomainRangeMin);
  max(path.smb_domain_range_high, smbDomainRangeMax);
}

/**
 * The IPA `configuration` of the `directoryservices.update` payload; `smb_domain` is null while the default
 * is used.
 */
export function ipaPayload(model: IpaModel): IpaConfig {
  const smbDomain: IpaSmbDomain | null = model.use_default_smb_domain
    ? null
    : {
        name: model.smb_domain_name || null,
        range_high: model.smb_domain_range_high,
        range_low: model.smb_domain_range_low,
        domain_name: model.smb_domain_domain_name || null,
        domain_sid: model.smb_domain_domain_sid || null,
        idmap_backend: IdmapBackend.Sss,
      };

  return {
    target_server: model.target_server || '',
    hostname: model.hostname || '',
    domain: model.domain || '',
    basedn: model.basedn || '',
    validate_certificates: model.validate_certificates ?? false,
    smb_domain: smbDomain,
  };
}

@Component({
  selector: 'ix-ipa-config',
  templateUrl: './ipa-config.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TranslateModule,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
  ],
})
export class IpaConfigComponent {
  /** The IPA group of the directory services form; its rules are {@link ipaSchema}. */
  readonly form = input.required<FieldTree<IpaModel>>();
  /** The stored IPA configuration, which unticking the default SMB domain brings back. */
  readonly ipaConfig = input<IpaConfig | null>(null);

  protected readonly helptext = helptextIpa;
  protected readonly InputType = InputType;

  protected readonly useDefaultSmbDomain = computed(() => this.form().use_default_smb_domain().value());

  constructor() {
    // The loaded value is not a change: only a tick or untick clears or brings back the SMB domain.
    toObservable(this.useDefaultSmbDomain).pipe(
      skip(1),
      takeUntilDestroyed(),
    ).subscribe((useDefault) => this.resetSmbDomain(useDefault));
  }

  /** Ticking the default clears the SMB domain; unticking it brings back the stored one, or the default ranges. */
  private resetSmbDomain(useDefault: boolean): void {
    const stored = this.ipaConfig()?.smb_domain;
    this.form()().value.update((model) => ({
      ...model,
      smb_domain_name: useDefault ? null : stored?.name ?? null,
      smb_domain_domain_name: useDefault ? null : stored?.domain_name ?? null,
      smb_domain_domain_sid: useDefault ? null : stored?.domain_sid ?? null,
      smb_domain_range_low: useDefault ? null : stored?.range_low ?? smbDomainRangeLowDefault,
      smb_domain_range_high: useDefault ? null : stored?.range_high ?? smbDomainRangeHighDefault,
    }));
  }
}
