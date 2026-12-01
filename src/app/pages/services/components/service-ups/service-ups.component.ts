import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, OnInit, computed, inject, signal,
} from '@angular/core';
import {
  form, hidden, pattern, required,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import { CallParams } from '@truenas/api-client';
import {
  InputType, TnAutocompleteComponent, TnCheckboxComponent,
  TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { Role } from 'app/enums/role.enum';
import { UpsMode } from 'app/enums/ups-mode.enum';
import { choicesToOptions, singleArrayToOptions } from 'app/helpers/operators/options.operators';
import { helptextServiceUps } from 'app/helptext/services/components/service-ups';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue, patchModelValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { translateOptions } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import {
  serviceConfigSavedMessage,
} from 'app/pages/services/components/service-config-forms.constants';

/** The form's own value shape, which is NOT the `ups.update` payload — every field is nullable here. */
interface UpsFormModel {
  identifier: string | null;
  mode: UpsMode | null;
  remotehost: string | null;
  remoteport: number | null;
  driver: string | null;
  port: string | null;
  monuser: string | null;
  monpwd: string | null;
  extrausers: string | null;
  rmonitor: boolean;
  shutdown: string | null;
  shutdowntimer: number | null;
  shutdowncmd: string | null;
  powerdown: boolean;
  nocommwarntime: number | null;
  hostsync: number | null;
  options: string | null;
  optionsupsd: string | null;
}

const defaultModel: UpsFormModel = {
  identifier: null,
  mode: null,
  remotehost: null,
  remoteport: null,
  driver: null,
  port: null,
  monuser: null,
  monpwd: null,
  extrausers: null,
  rmonitor: false,
  shutdown: null,
  shutdowntimer: null,
  shutdowncmd: null,
  powerdown: false,
  nocommwarntime: 300,
  hostsync: 15,
  options: null,
  optionsupsd: null,
};

type UpsConfigUpdate = CallParams<WebUiApiDirectory, 'ups.update'>[0];

@Component({
  selector: 'ix-service-ups',
  templateUrl: './service-ups.component.html',
  styleUrls: ['./service-ups.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    IxFormComponent,
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TnAutocompleteComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class ServiceUpsComponent extends IxFormHostForm<boolean, UpsFormModel> implements OnInit {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private serverErrors = inject(SignalFormErrors);

  readonly requiredRoles = [Role.SystemGeneralWrite];
  protected readonly InputType = InputType;

  private readonly model = signal<UpsFormModel>({ ...defaultModel });

  /** Master until the user picks Slave; an unset mode is treated as Master, as it always was. */
  protected readonly isMasterMode = computed(() => this.model().mode !== UpsMode.Slave);

  /**
   * Each mode hides the fields of the other one, so they neither block Save nor reach the payload:
   * Master sends the driver, Slave sends the remote host and port. The port is only required for a
   * Master, which talks to the UPS itself.
   */
  protected readonly form = form(this.model, (path) => {
    required(path.identifier);
    pattern(path.identifier, /^[\w|,|.|\-|_]+$/);

    hidden(path.driver, { when: () => !this.isMasterMode() });
    required(path.driver);

    hidden(path.remotehost, { when: () => this.isMasterMode() });
    required(path.remotehost);
    hidden(path.remoteport, { when: () => this.isMasterMode() });
    required(path.remoteport);

    required(path.port, { when: () => this.isMasterMode() });
    required(path.monuser);
    pattern(path.monpwd, /^((?![#|\s]).)*$/);

    this.serverErrors.apply(path);
  });

  readonly helptext = helptextServiceUps;
  readonly labels = {
    identifier: helptextServiceUps.identifierLabel,
    mode: helptextServiceUps.modeLabel,
    remotehost: helptextServiceUps.remotehostLabel,
    remoteport: helptextServiceUps.remoteportLabel,
    driver: helptextServiceUps.driverLabel,
    port: helptextServiceUps.portLabel,
    monuser: helptextServiceUps.monuserLabel,
    monpwd: helptextServiceUps.monpwdLabel,
    extrausers: helptextServiceUps.extrausersLabel,
    rmonitor: helptextServiceUps.rmonitorLabel,
    shutdown: helptextServiceUps.shutdownLabel,
    shutdowntimer: helptextServiceUps.shutdowntimerLabel,
    shutdowncmd: helptextServiceUps.shutdowncmdLabel,
    powerdown: helptextServiceUps.powerdownLabel,
    nocommwarntime: helptextServiceUps.nocommwarntimeLabel,
    hostsync: helptextServiceUps.hostsyncLabel,
    options: helptextServiceUps.optionsLabel,
    optionsupsd: helptextServiceUps.optionsupsdLabel,
  };

  /** Driver options: label is the description, value is the `driver$name` key. */
  readonly driverOptions$ = this.api.call('ups.driver_choices').pipe(choicesToOptions());

  /** Detected device paths; the label IS the value, so tn-autocomplete fits. */
  readonly portOptions$ = this.api.call('ups.port_choices').pipe(singleArrayToOptions());

  readonly tooltips = {
    identifier: helptextServiceUps.identifierTooltip,
    mode: this.translate.instant(
      'Choose <i>Master</i> if the UPS is plugged directly\
 into the system serial port. The UPS will remain the\
 last item to shut down. Choose <i>Slave</i> to have\
 this system shut down before <i>Master</i>. See the\
 <a href="{url}"\
 target="_blank">Network UPS Tools Overview</a>.',
      { url: 'https://networkupstools.org/docs/user-manual.chunked/ar01s02.html#_monitoring_client' },
    ),
    remotehost: helptextServiceUps.remotehostTooltip,
    remoteport: helptextServiceUps.remoteportTooltip,
    driver: helptextServiceUps.driverTooltip,
    port: helptextServiceUps.portTooltip,
    monuser: helptextServiceUps.monuserTooltip,
    monpwd: helptextServiceUps.monpwdTooltip,
    extrausers: helptextServiceUps.extrausersTooltip,
    rmonitor: helptextServiceUps.rmonitorTooltip,
    shutdown: helptextServiceUps.shutdownTooltip,
    shutdowntimer: helptextServiceUps.shutdowntimerTooltip,
    shutdowncmd: helptextServiceUps.shutdowncmdTooltip,
    powerdown: helptextServiceUps.powerdownTooltip,
    nocommwarntime: helptextServiceUps.nocommwarntimeTooltip,
    hostsync: helptextServiceUps.hostsyncTooltip,
    options: helptextServiceUps.optionsTooltip,
    optionsupsd: helptextServiceUps.optionsupsdTooltip,
  };

  // tn-select does not translate option labels, so translate up-front.
  readonly modeOptions = translateOptions(this.translate, helptextServiceUps.modeOptions);
  readonly shutdownOptions = translateOptions(this.translate, helptextServiceUps.shutdownOptions);

  ngOnInit(): void {
    this.loadFormConfig(this.api.call('ups.config'), (config) => {
      this.model.set(patchModelValue({ ...defaultModel }, {
        ...config,
        // `ups.config` spells it as the wire literal; the model holds the UI's enum of the same values.
        mode: config.mode as UpsMode,
      }));
    });
  }

  protected handleSubmit = (): SubmitResult => ({
    request$: this.api.call('ups.update', [activeValue(this.form) as UpsConfigUpdate]),
    successMessage: this.translate.instant(serviceConfigSavedMessage),
  });
}
