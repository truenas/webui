import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, computed, OnInit, signal, inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  disabled, form, max, min, required,
} from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent, InputType,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { filter, switchMap } from 'rxjs/operators';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { WINDOW } from 'app/helpers/window.helper';
import { helptextSystemGeneral as helptext } from 'app/helptext/system/general';
import {
  SystemGeneralConfig, SystemGeneralConfigUpdate, toSystemGeneralUpdateArgs,
} from 'app/interfaces/system-config.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { WithManageCertificatesLinkComponent } from 'app/modules/forms/controls/with-manage-certificates-link/with-manage-certificates-link.component';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { requiredList } from 'app/modules/forms/signal-forms/signal-validators';
import { LoaderService } from 'app/modules/loader/loader.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { ConnectionService } from 'app/modules/websocket/connection.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { SystemGeneralService } from 'app/services/system-general.service';
import { WebSocketStatusService } from 'app/services/websocket-status.service';
import { AppState } from 'app/store';
import { generalConfigUpdated } from 'app/store/system-config/system-config.actions';
import { waitForGeneralConfig } from 'app/store/system-config/system-config.selectors';

interface GuiFormModel {
  /** A string because the select works with string values; `handleSubmit` parses it back to a number. */
  ui_certificate: string;
  ui_address: string[];
  ui_v6address: string[];
  ui_port: number | null;
  ui_httpsport: number | null;
  ui_httpsprotocols: string[];
  ui_httpsredirect: boolean;
  usage_collection: boolean;
  ui_consolemsg: boolean;
}

@Component({
  selector: 'ix-gui-form',
  templateUrl: './gui-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    IxFormComponent,
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnSelectComponent,
    WithManageCertificatesLinkComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class GuiFormComponent extends IxFormHostForm<boolean, GuiFormModel> implements OnInit {
  private sysGeneralService = inject(SystemGeneralService);
  private api = inject(ApiService);
  private connection = inject(ConnectionService);
  private wsStatus = inject(WebSocketStatusService);
  private dialog = inject(DialogService);
  private loader = inject(LoaderService);
  private translate = inject(TranslateService);
  private errorHandler = inject(ErrorHandlerService);
  private store$ = inject<Store<AppState>>(Store);
  private window = inject<Window>(WINDOW);
  private destroyRef = inject(DestroyRef);
  private serverErrors = inject(SignalFormErrors);

  protected InputType = InputType;

  private configData!: SystemGeneralConfig;
  protected isStigMode = signal(false);

  private readonly model = signal<GuiFormModel>({
    ui_certificate: '',
    ui_address: [],
    ui_v6address: [],
    ui_port: null,
    ui_httpsport: null,
    ui_httpsprotocols: [],
    ui_httpsredirect: false,
    usage_collection: false,
    ui_consolemsg: false,
  });

  protected readonly form = form(this.model, (path) => {
    required(path.ui_certificate);
    min(path.ui_port, 1);
    max(path.ui_port, 65535);
    min(path.ui_httpsport, 1);
    max(path.ui_httpsport, 65535);
    requiredList(path.ui_httpsprotocols);
    disabled(path.usage_collection, { when: () => this.isStigMode() });
    this.serverErrors.apply(path);
  });

  options = {
    ui_certificate: this.sysGeneralService.uiCertificateOptions().pipe(choicesToOptions()),
    ui_address: this.sysGeneralService.ipChoicesv4().pipe(choicesToOptions()),
    ui_v6address: this.sysGeneralService.ipChoicesv6().pipe(choicesToOptions()),
    ui_httpsprotocols: this.sysGeneralService.uiHttpsProtocolsOptions().pipe(choicesToOptions()),
  };

  readonly helptext = helptext;

  protected usageCollectionTooltip = computed(() => {
    if (this.isStigMode()) {
      return this.translate.instant(helptext.usageCollection.stigModeTooltip);
    }

    return this.translate.instant(helptext.usageCollection.tooltip);
  });

  ngOnInit(): void {
    this.loadCurrentValues();
    this.api.call('system.security.config').pipe(
      this.errorHandler.withErrorHandler(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((config) => this.isStigMode.set(config.enable_gpos_stig));
  }

  /** Every field is sent, as the Reactive form's `getRawValue()` did; STIG mode drops `usage_collection` below. */
  protected handleSubmit = (): SubmitResult => {
    const values = this.model();
    const params: SystemGeneralConfigUpdate = {
      ...values,
      ui_certificate: parseInt(values.ui_certificate),
    };

    if (this.isStigMode()) {
      delete params.usage_collection;
    }

    const redirectConfirm$ = !this.configData.ui_httpsredirect && values.ui_httpsredirect
      ? this.dialog.confirm({
          title: this.translate.instant(helptext.redirectConfirmTitle),
          message: this.translate.instant(helptext.redirectConfirmMessage),
          hideCheckbox: true,
        })
      : of(true);

    return {
      request$: redirectConfirm$.pipe(
        filter(Boolean),
        switchMap(() => this.api.call('system.general.update', [toSystemGeneralUpdateArgs(params)])),
      ),
      successMessage: this.translate.instant('Settings saved.'),
      onSuccess: () => this.handleServiceRestart(params),
      closeWith: () => true,
    };
  };

  private getServiceRestartChanges(
    current: SystemGeneralConfig,
    next: SystemGeneralConfigUpdate,
  ): { isRequired: boolean; httpPortChanged: boolean; httpsPortChanged: boolean } {
    const uiCertificateChanged = next.ui_certificate !== undefined
      && current.ui_certificate !== next.ui_certificate;
    const httpPortChanged = next.ui_port !== undefined
      && current.ui_port !== next.ui_port;
    const httpsPortChanged = next.ui_httpsport !== undefined
      && current.ui_httpsport !== next.ui_httpsport;
    const redirectChanged = next.ui_httpsredirect !== undefined
      && current.ui_httpsredirect !== next.ui_httpsredirect;
    const nextV4 = next.ui_address;
    const v4AddressesChanged = nextV4 !== undefined
      && !(current.ui_address.length === nextV4.length
        && current.ui_address.every((val, index) => val === nextV4[index]));
    const nextV6 = next.ui_v6address;
    const v6AddressesChanged = nextV6 !== undefined
      && !(current.ui_v6address.length === nextV6.length
        && current.ui_v6address.every((val, index) => val === nextV6[index]));

    const isRequired = uiCertificateChanged || httpPortChanged || httpsPortChanged
      || redirectChanged || v4AddressesChanged || v6AddressesChanged;

    return { isRequired, httpPortChanged, httpsPortChanged };
  }

  private handleServiceRestart(changed: SystemGeneralConfigUpdate): void {
    const current: SystemGeneralConfig = { ...this.configData };
    const { isRequired: isServiceRestartRequired, httpPortChanged, httpsPortChanged }
      = this.getServiceRestartChanges(current, changed);

    this.store$.dispatch(generalConfigUpdated());

    if (!isServiceRestartRequired) {
      return;
    }

    this.dialog.confirm({
      title: this.translate.instant(helptext.restartTitle),
      message: this.translate.instant(helptext.restartMessage),
    }).subscribe((confirmed) => {
      if (!confirmed) {
        return;
      }

      const hostname = this.window.location.hostname;
      const protocol = this.window.location.protocol;
      let port = this.window.location.port;
      let href = this.window.location.href;

      if (httpPortChanged && protocol === 'http:') {
        port = String(changed.ui_port);
      } else if (httpsPortChanged && protocol === 'https:') {
        port = String(changed.ui_httpsport);
      }

      href = protocol + '//' + hostname + ':' + port + this.window.location.pathname;

      this.loader.open();
      this.connection.prepareShutdown();
      this.api.call('system.general.ui_restart').subscribe({
        next: () => {
          this.connection.setEndpoint(protocol, hostname + ':' + port);
          this.connection.reconnect();
          this.replaceHrefWhenWsConnected(href);
        },
        error: (error: unknown) => {
          this.loader.close();
          this.errorHandler.showErrorModal(error);
        },
      });
    });
  }

  private replaceHrefWhenWsConnected(href: string): void {
    this.wsStatus.isConnected$.subscribe((isConnected) => {
      if (isConnected) {
        this.loader.close();
        this.window.location.replace(href);
      }
    });
  }

  private loadCurrentValues(): void {
    this.loadFormConfig(this.store$.pipe(waitForGeneralConfig), (config) => {
      this.configData = config;
      this.model.set({
        ui_certificate: config.ui_certificate?.toString() ?? '',
        ui_address: config.ui_address,
        ui_v6address: config.ui_v6address,
        ui_port: config.ui_port,
        ui_httpsport: config.ui_httpsport,
        ui_httpsprotocols: config.ui_httpsprotocols,
        ui_httpsredirect: config.ui_httpsredirect,
        usage_collection: config.usage_collection ?? false,
        ui_consolemsg: config.ui_consolemsg,
      });
    });
  }
}
