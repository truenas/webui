import {
  ChangeDetectionStrategy, Component, OnInit, computed, inject, signal,
} from '@angular/core';
import { applyEach, form, required } from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnFormFieldComponent, TnFormListComponent, TnFormListItemComponent, TnFormSectionComponent, TnInputComponent,
  TnTestIdDirective,
} from '@truenas/ui-components';
import { defaultIfEmpty, of, switchMap, tap } from 'rxjs';
import { Role } from 'app/enums/role.enum';
import { helptextSystemAdvanced } from 'app/helptext/system/advanced';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { validateIpAddress } from 'app/modules/forms/signal-forms/signal-validators';
import { WarningComponent } from 'app/modules/warning/warning.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { SystemGeneralService } from 'app/services/system-general.service';
import { AppState } from 'app/store';
import { generalConfigUpdated } from 'app/store/system-config/system-config.actions';

/**
 * Addresses are rows of objects, not strings, so a removed row takes its touched state and errors with it
 * instead of leaving them on the row that moves up.
 */
interface AllowedAddressesFormModel {
  addresses: { address: string }[];
}

@Component({
  selector: 'ix-allowed-addresses-form',
  templateUrl: 'allowed-addresses-form.component.html',
  styleUrls: ['./allowed-addresses-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnTestIdDirective,
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormListComponent,
    TnFormListItemComponent,
    TnFormFieldComponent,
    TnInputComponent,
    WarningComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class AllowedAddressesFormComponent
  extends IxFormHostForm<boolean, AllowedAddressesFormModel>
  implements OnInit {
  private api = inject(ApiService);
  private store$ = inject<Store<AppState>>(Store);
  private translate = inject(TranslateService);
  private systemGeneralService = inject(SystemGeneralService);
  private serverErrors = inject(SignalFormErrors);

  protected readonly requiredRoles = [Role.SystemGeneralWrite];
  protected readonly helptext = helptextSystemAdvanced;

  private readonly initiallyHadNoAddresses = signal(false);

  private readonly model = signal<AllowedAddressesFormModel>({ addresses: [] });

  protected readonly form = form(this.model, (path) => {
    applyEach(path.addresses, (row) => {
      required(row.address);
      validateIpAddress(row.address, { cidr: 'optional' });
    });
    this.serverErrors.apply(path);
  });

  protected readonly isLockoutWarningShown = computed(() => {
    return this.initiallyHadNoAddresses() && this.model().addresses.length > 0;
  });

  ngOnInit(): void {
    this.loadFormConfig(this.api.call('system.general.config'), (config) => {
      this.initiallyHadNoAddresses.set(config.ui_allowlist.length === 0);
      this.model.set({ addresses: config.ui_allowlist.map((address) => ({ address })) });
    });
  }

  protected addAddress(): void {
    this.model.update((model) => ({ ...model, addresses: [...model.addresses, { address: '' }] }));
  }

  protected removeAddress(index: number): void {
    this.model.update((model) => ({ ...model, addresses: model.addresses.filter((_, i) => i !== index) }));
  }

  protected handleSubmit = (): SubmitResult => {
    // Saving an unchanged allowlist would still prompt for a UI service restart, so a pristine
    // form closes as a cancel instead — `false` is what `FormSidePanelService` reads as one.
    const isDirty = this.form().dirty();
    const addresses = this.model().addresses.map((row) => row.address);

    return {
      request$: isDirty
        ? this.api.call('system.general.update', [{ ui_allowlist: addresses }]).pipe(
            tap(() => this.store$.dispatch(generalConfigUpdated())),
            switchMap(() => this.systemGeneralService.handleUiServiceRestart()),
            // `handleUiServiceRestart` reports a failed `system.general.ui_restart` itself and
            // catches into EMPTY, which would complete this chain without emitting — no success
            // message and, worse, no close, leaving the panel open over an allowlist that WAS
            // saved. The restart is a follow-up action, not part of the save.
            defaultIfEmpty(true),
          )
        : of(undefined),
      successMessage: () => (isDirty ? this.translate.instant('Allowed addresses have been updated') : null),
      closeWith: () => isDirty,
    };
  };
}
