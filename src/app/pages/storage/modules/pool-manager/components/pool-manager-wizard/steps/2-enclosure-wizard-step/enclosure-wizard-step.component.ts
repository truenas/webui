import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, input, OnChanges, OnInit, inject, signal, untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { form } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent,
  TnFormFieldComponent,
  TnRadioComponent,
  TnRadioGroupComponent,
  TnSelectComponent,
  TnStepperNextDirective,
  TnStepperPreviousDirective,
  TnTestIdDirective,
} from '@truenas/ui-components';
import { translated } from 'app/helpers/translated.helper';
import { helptextPoolCreation } from 'app/helptext/storage/volumes/pool-creation/pool-creation';
import { IxSimpleChanges } from 'app/interfaces/simple-changes.interface';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { optionTestIdByLabel } from 'app/modules/forms/ix-forms/constants/tn-select-option-test-id.constant';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { PoolManagerStore } from 'app/pages/storage/modules/pool-manager/store/pool-manager.store';
import { watchModel } from 'app/pages/storage/modules/pool-manager/utils/form.utils';

export enum DispersalStrategy {
  None,
  Maximize,
  LimitToSingle,
}

interface EnclosureModel {
  dispersalStrategy: DispersalStrategy;
  limitToEnclosure: string | null;
}

const defaultModel: EnclosureModel = {
  dispersalStrategy: DispersalStrategy.None,
  limitToEnclosure: null,
};

@Component({
  selector: 'ix-enclosure-wizard-step',
  templateUrl: './enclosure-wizard-step.component.html',
  styleUrls: ['./enclosure-wizard-step.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnTestIdDirective,
    signalFormImports,
    TnFormFieldComponent,
    TnRadioComponent,
    TnRadioGroupComponent,
    TnSelectComponent,
    FormActionsComponent,
    TnButtonComponent,
    TnStepperPreviousDirective,
    TnStepperNextDirective,
    TranslateModule,
  ],
})
export class EnclosureWizardStepComponent implements OnInit, OnChanges {
  private store = inject(PoolManagerStore);
  private destroyRef = inject(DestroyRef);

  readonly isStepActive = input<boolean>();
  readonly stepWarning = input<string | null>();

  private readonly model = signal<EnclosureModel>({ ...defaultModel });

  /**
   * No rules: an enclosure left unpicked is reported by the store's validation, as the step warning, rather
   * than by holding Next.
   */
  readonly form = form(this.model);

  protected enclosureOptions = computed(() => this.store.enclosures().map((enclosure) => ({
    label: enclosure.label || enclosure.name,
    value: enclosure.id,
  })));

  // `translated`, not a plain field: the labels are composed in TypeScript rather than
  // piped in the template, so `instant()` alone would freeze them in whatever language was
  // active when the component was constructed.
  protected readonly dispersalOptions = translated((translate) => [
    {
      label: translate.instant('No Enclosure Dispersal Strategy'),
      value: DispersalStrategy.None,
    },
    {
      label: translate.instant('Maximize Enclosure Dispersal'),
      value: DispersalStrategy.Maximize,
    },
    {
      label: translate.instant('Limit Pool To A Single Enclosure'),
      value: DispersalStrategy.LimitToSingle,
    },
  ]);

  /**
   * The option label is the enclosure name while the value is its id, so the test id is pinned
   * to the label to keep the pre-migration `option-limit-to-enclosure-<name>`.
   */
  protected readonly enclosureOptionTestIdKey = optionTestIdByLabel;

  protected readonly helptext = helptextPoolCreation;

  protected readonly isLimitingToSingle = computed(() => {
    return this.model().dispersalStrategy === DispersalStrategy.LimitToSingle;
  });

  constructor() {
    watchModel(this.model, (value, previous) => {
      // The enclosure only applies while the pool is limited to one, so any other strategy drops it.
      if (value.dispersalStrategy !== previous.dispersalStrategy && !this.isLimitingToSingle()) {
        this.model.update((model) => ({ ...model, limitToEnclosure: null }));
      }
      this.updateStore();
    });
  }

  ngOnChanges(changes: IxSimpleChanges<this>): void {
    if (changes.isStepActive.currentValue && !changes.isStepActive.previousValue && !this.form().touched()) {
      this.updateStore();
    }
  }

  ngOnInit(): void {
    this.store.startOver$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      // `tn-radio-group` owns the checked state of its options, so a plain reset is enough here.
      this.form().reset({ ...defaultModel });
    });
  }

  private updateStore(): void {
    const value = untracked(this.model);
    this.store.setEnclosureOptions({
      limitToSingleEnclosure: untracked(this.isLimitingToSingle)
        ? (value.limitToEnclosure || null)
        : null,
      maximizeEnclosureDispersal: value.dispersalStrategy === DispersalStrategy.Maximize,
      dispersalStrategy: value.dispersalStrategy || DispersalStrategy.None,
    });
  }
}
