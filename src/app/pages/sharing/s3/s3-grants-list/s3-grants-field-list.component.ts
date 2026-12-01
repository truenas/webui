import {
  ChangeDetectionStrategy, Component, inject, input,
} from '@angular/core';
import { FieldTree } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnAutocompleteComponent, TnFormFieldComponent, TnFormListComponent, TnFormListItemComponent,
  TnOptionsFetchFn, TnSelectComponent,
} from '@truenas/ui-components';
import {
  S3GrantAction, S3PrincipalType, s3GrantAccessChoiceLabels, s3GrantCustomAccess, s3PrincipalTypeLabels,
} from 'app/enums/s3.enum';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextSharingS3 } from 'app/helptext/sharing/s3/s3';
import { Option } from 'app/interfaces/option.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { TranslatedString } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';
import { S3GrantRow, toS3GrantRow } from 'app/pages/sharing/s3/s3-grants-list/s3-grant-row';
import {
  s3PrincipalOptions, s3PrincipalPageSize,
} from 'app/pages/sharing/s3/s3-grants-list/s3-principal-options';

interface GrantProviders {
  user: TnOptionsFetchFn<Option>;
  group: TnOptionsFetchFn<Option>;
  /**
   * The option naming the grant's own principal, pinned through the picker's `[options]` so an
   * id-valued field reads as a name on a form that has only been loaded — the first page is not
   * fetched until the panel opens.
   */
  seed: Option[];
}

/**
 * Signal forms editor for a list of S3 grants: the `[formField]` counterpart of `ix-s3-grants-list`,
 * which the Reactive bucket form keeps. The parent owns the rows and applies `s3GrantRowRules` to them;
 * this component adds and removes rows through the field's value.
 */
@Component({
  selector: 'ix-s3-grants-field-list',
  templateUrl: './s3-grants-field-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormListComponent,
    TnFormListItemComponent,
    TnFormFieldComponent,
    TnSelectComponent,
    TnAutocompleteComponent,
    TranslateModule,
  ],
})
export class S3GrantsFieldListComponent {
  private translate = inject(TranslateService);
  private api = inject(ApiService);

  readonly grants = input.required<FieldTree<S3GrantRow[]>>();
  readonly label = input<TranslatedString>(this.translate.instant('Grants'));
  readonly tooltip = input<TranslatedString>();

  protected readonly S3PrincipalType = S3PrincipalType;
  protected readonly principalTypeOptions = mapToOptions(s3PrincipalTypeLabels, this.translate);
  protected readonly accessOptions = mapToOptions(s3GrantAccessChoiceLabels, this.translate);
  /**
   * S3 action names, shown as they are spelled in the S3 API and in policies, so they are not translated.
   */
  protected readonly actionOptions: Option<S3GrantAction>[] = Object.values(S3GrantAction)
    .map((action) => ({ label: action, value: action }));

  protected readonly s3GrantCustomAccess = s3GrantCustomAccess;
  protected readonly helptext = helptextSharingS3;
  protected readonly principalPageSize = s3PrincipalPageSize;

  /**
   * Keyed by the row's field rather than its index, so rows keep their providers when an earlier row
   * is removed.
   */
  private providers = new WeakMap<FieldTree<S3GrantRow>, GrantProviders>();

  protected addGrant(): void {
    this.grants()().value.update((rows) => [...rows, toS3GrantRow()]);
  }

  protected removeGrant(index: number): void {
    this.grants()().value.update((rows) => rows.filter((_, i) => i !== index));
  }

  /**
   * Rows may be set by the parent (e.g. when loading a config), so each row's providers are built the
   * first time it is rendered rather than when it is added.
   */
  protected providersFor(row: FieldTree<S3GrantRow>): GrantProviders {
    const existing = this.providers.get(row);
    if (existing) {
      return existing;
    }

    // The seed only NAMES a value — with `[dataSource]` bound it never fills the dropdown — and only the
    // picker matching the row's current type is rendered, so pinning it on both is safe.
    const { xid, name } = row().value();
    const providers: GrantProviders = {
      user: s3PrincipalOptions(this.api, S3PrincipalType.User),
      group: s3PrincipalOptions(this.api, S3PrincipalType.Group),
      seed: xid !== null && name ? [{ label: name, value: xid }] : [],
    };
    this.providers.set(row, providers);
    return providers;
  }

  /**
   * A uid is not a gid: the principal picked for the old type, and the seed naming it, go with it.
   */
  protected onPrincipalTypeChanged(row: FieldTree<S3GrantRow>): void {
    row.xid().value.set(null);
    row.name().value.set('');
    const providers = this.providers.get(row);
    if (providers) {
      providers.seed = [];
    }
  }
}
