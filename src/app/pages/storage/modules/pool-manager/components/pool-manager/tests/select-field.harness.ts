import { HarnessLoader, HarnessPredicate } from '@angular/cdk/testing';
import { FormFieldHarnessFilters, TnFormFieldHarness, TnSelectHarness } from '@truenas/ui-components';

/**
 * A `tn-form-field` found by its label, for the `tn-select` it wraps: `TnSelectHarness` has no label filter, and
 * a `[formField]` select carries no `formControlName` to select it by.
 */
export class SelectFieldHarness extends TnFormFieldHarness {
  static override readonly hostSelector = 'tn-form-field';

  readonly select = this.locatorFor(TnSelectHarness);

  static override with(options: FormFieldHarnessFilters = {}): HarnessPredicate<SelectFieldHarness> {
    return new HarnessPredicate(SelectFieldHarness, options)
      .addOption('label', options.label, (harness, label) => {
        return HarnessPredicate.stringMatches(harness.getLabel(), label);
      });
  }
}

export async function getSelectByLabel(loader: HarnessLoader, label: string): Promise<TnSelectHarness> {
  return (await loader.getHarness(SelectFieldHarness.with({ label }))).select();
}
