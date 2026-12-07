import {
  ChangeDetectionStrategy, Component, computed, inject, input,
} from '@angular/core';
import {
  disabled, FieldTree, hidden, required, SchemaPathTree,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { isNull, omitBy } from 'lodash-es';
import { CompressionType, compressionTypeNames } from 'app/enums/compression-type.enum';
import { netcatModeNames } from 'app/enums/netcat-mode.enum';
import { TransportMode } from 'app/enums/transport-mode.enum';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextReplication } from 'app/helptext/data-protection/replication/replication';
import { helptextGlobal } from 'app/helptext/global-helptext';
import { ReplicationCreate } from 'app/interfaces/replication-task.interface';
import { SshCredentialsSelectComponent } from 'app/modules/forms/custom-selects/ssh-credentials-select/ssh-credentials-select.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { TranslatedString } from 'app/modules/translate/translate.helper';
import { ReplicationTransportModel } from 'app/pages/data-protection/replication/replication-form/replication-form.model';

export interface TransportSchemaContext {
  /** The General section's Transport. */
  transport: () => TransportMode;
  /** Large blocks, once a task has sent them, cannot be turned off for it. */
  lockLargeBlock: () => boolean;
}

/** The Transport Options section's rules, applied by the form to its `transport` group. */
export function transportSchema(
  path: SchemaPathTree<ReplicationTransportModel>,
  context: TransportSchemaContext,
): void {
  hidden(path.ssh_credentials, { when: () => context.transport() === TransportMode.Local });
  required(path.ssh_credentials);
  disabled(path.large_block, { when: () => context.lockLargeBlock() });
}

/**
 * The Transport Options section's part of the payload, from the whole group: a locked Large Block still goes
 * out. What another transport uses is sent as `null`, so switching transports clears it.
 */
export function transportPayload(
  values: ReplicationTransportModel,
  transport: TransportMode,
): Partial<ReplicationCreate> {
  const noNetcat: Partial<ReplicationCreate> = {
    netcat_active_side: null,
    netcat_active_side_listen_address: null,
    netcat_active_side_port_min: null,
    netcat_active_side_port_max: null,
    netcat_passive_side_connect_address: null,
  };

  if (transport === TransportMode.Local) {
    return {
      large_block: values.large_block,
      compressed: values.compressed,
      ssh_credentials: null,
      ...noNetcat,
    };
  }

  if (transport === TransportMode.Ssh) {
    return {
      ...omitBy({
        ssh_credentials: values.ssh_credentials,
        large_block: values.large_block,
        compressed: values.compressed,
      }, isNull),
      compression: values.compression === CompressionType.Disabled ? null : values.compression,
      // speed_limit is only available for SSH connections
      // on all other types of replication tasks it should be null or not submitted at all
      speed_limit: values.speed_limit || null,
      ...noNetcat,
    } as Partial<ReplicationCreate>;
  }

  return {
    ...omitBy({
      ssh_credentials: values.ssh_credentials,
      large_block: values.large_block,
      compressed: values.compressed,
      netcat_active_side: values.netcat_active_side,
      netcat_active_side_listen_address: values.netcat_active_side_listen_address,
      netcat_active_side_port_min: values.netcat_active_side_port_min,
      netcat_active_side_port_max: values.netcat_active_side_port_max,
      netcat_passive_side_connect_address: values.netcat_passive_side_connect_address,
    }, isNull),
    speed_limit: null,
  } as Partial<ReplicationCreate>;
}

@Component({
  selector: 'ix-replication-transport-section',
  templateUrl: './transport-section.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnSelectComponent,
    TnInputComponent,
    TnCheckboxComponent,
    SshCredentialsSelectComponent,
    TranslateModule,
  ],
})
export class TransportSectionComponent {
  private translate = inject(TranslateService);

  protected readonly InputType = InputType;

  /** The form's `transport` group. */
  readonly form = input.required<FieldTree<ReplicationTransportModel>>();
  readonly transport = input<TransportMode>();

  protected readonly netcatActiveSides = mapToOptions(netcatModeNames, this.translate);
  protected readonly compressions = mapToOptions(compressionTypeNames, this.translate);

  readonly sizeSuggestion = this.translate.instant(helptextGlobal.humanReadable.suggestionLabel);

  protected readonly helptext = helptextReplication;

  protected isLocal = computed(() => {
    return this.transport() === TransportMode.Local;
  });

  protected isNetcat = computed(() => {
    return this.transport() === TransportMode.Netcat;
  });

  protected isSsh = computed(() => {
    return this.transport() === TransportMode.Ssh;
  });

  protected asTranslatedString(string: string): TranslatedString {
    return string as TranslatedString;
  }
}
