import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, inject, OnInit, signal,
} from '@angular/core';
import { applyEach, form, required } from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent,
  TnInputComponent, TnSelectComponent, TnTestIdDirective,
} from '@truenas/ui-components';
import { map } from 'rxjs/operators';
import { Role } from 'app/enums/role.enum';
import { SyslogLevel, SyslogTransport } from 'app/enums/syslog.enum';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { helptextSystemAdvanced, helptextSystemAdvanced as helptext } from 'app/helptext/system/advanced';
import {
  AdvancedConfigUpdate, SyslogServer, toAdvancedConfigUpdateArgs,
} from 'app/interfaces/advanced-config.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { translateOptions } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';
import { AppState } from 'app/store';
import { advancedConfigUpdated } from 'app/store/system-config/system-config.actions';
import { waitForAdvancedConfig } from 'app/store/system-config/system-config.selectors';

interface SyslogServerRow {
  host: string;
  transport: SyslogTransport;
  tls_certificate: number | null;
}

interface SyslogFormModel {
  fqdn_syslog: boolean;
  sysloglevel: SyslogLevel | null;
  syslog_audit: boolean;
  syslogservers: SyslogServerRow[];
}

/** `system.advanced.update` takes at most two servers. */
const maxServers = 2;

@Component({
  selector: 'ix-syslog-form',
  templateUrl: 'syslog-form.component.html',
  styleUrls: ['./syslog-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnTestIdDirective,
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    TnInputComponent,
    TnButtonComponent,
    TranslateModule,
    AsyncPipe,
  ],
  providers: [SignalFormErrors],
})
export class SyslogFormComponent extends IxFormHostForm<boolean, SyslogFormModel> implements OnInit {
  private api = inject(ApiService);
  private store$ = inject<Store<AppState>>(Store);
  private translate = inject(TranslateService);
  private serverErrors = inject(SignalFormErrors);

  protected readonly requiredRoles = [Role.SystemAdvancedWrite];
  protected readonly SyslogTransport = SyslogTransport;

  private readonly model = signal<SyslogFormModel>({
    fqdn_syslog: false,
    sysloglevel: null,
    syslog_audit: false,
    syslogservers: [],
  });

  protected readonly form = form(this.model, (path) => {
    required(path.sysloglevel);
    applyEach(path.syslogservers, (server) => {
      required(server.tls_certificate, {
        when: ({ valueOf }) => valueOf(server.transport) === SyslogTransport.Tls,
      });
    });
    this.serverErrors.apply(path);
  });

  protected readonly serverCount = computed(() => this.model().syslogservers.length);
  protected readonly canAddServer = computed(() => this.serverCount() < maxServers);

  readonly tooltips = {
    fqdn_syslog: helptext.fqdnTooltip,
    sysloglevel: helptext.sysloglevel.tooltip,
    syslogserver: helptext.syslogserver.tooltip,
    syslog_transport: helptext.syslogTransport.tooltip,
    syslog_tls_certificate: helptext.syslogTlsCertificate.tooltip,
    syslog: helptext.systemDatasetTooltip,
    syslog_audit: helptext.syslogAuditTooltip,
  };

  readonly levelOptions = translateOptions(this.translate, helptextSystemAdvanced.sysloglevel.options);
  readonly transportOptions = helptextSystemAdvanced.syslogTransport.options;
  readonly certificateOptions$ = this.api.call('system.advanced.syslog_certificate_choices').pipe(
    choicesToOptions(),
    map((options) => options.map((option) => ({
      ...option,
      value: option.value ? parseInt(option.value as string, 10) : null,
    }))),
  );

  ngOnInit(): void {
    this.loadFormConfig(this.store$.pipe(waitForAdvancedConfig), (config) => {
      this.model.set({
        fqdn_syslog: config.fqdn_syslog,
        sysloglevel: config.sysloglevel,
        syslog_audit: config.syslog_audit,
        syslogservers: (config.syslogservers || []).map((server) => ({
          host: server.host,
          transport: server.transport || SyslogTransport.Udp,
          tls_certificate: server.tls_certificate ?? null,
        })),
      });
    });
  }

  protected addServer(): void {
    if (!this.canAddServer()) {
      return;
    }
    this.model.update((model) => ({
      ...model,
      syslogservers: [...model.syslogservers, { host: '', transport: SyslogTransport.Udp, tls_certificate: null }],
    }));
  }

  protected removeServer(index: number): void {
    this.model.update((model) => ({
      ...model,
      syslogservers: model.syslogservers.filter((_, i) => i !== index),
    }));
  }

  /**
   * The certificate is sent as the row holds it, whatever the transport, as the Reactive form did: its
   * select is only hidden from the template, so `activeValue()` would change nothing here.
   */
  protected handleSubmit = (): SubmitResult => {
    const values = this.model();
    const configUpdate: Partial<AdvancedConfigUpdate> = {
      fqdn_syslog: values.fqdn_syslog,
      sysloglevel: values.sysloglevel || undefined,
      syslog_audit: values.syslog_audit,
      syslogservers: values.syslogservers
        .filter((server) => server.host)
        .map((server): SyslogServer => ({
          host: server.host,
          transport: server.transport,
          tls_certificate: server.tls_certificate,
        })),
    };

    return {
      request$: this.api.call('system.advanced.update', [toAdvancedConfigUpdateArgs(configUpdate)]),
      successMessage: this.translate.instant('Settings saved'),
      onSuccess: () => this.store$.dispatch(advancedConfigUpdated()),
    };
  };
}
