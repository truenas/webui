import {
  afterRenderEffect, Directive, ElementRef, inject,
} from '@angular/core';

/**
 * Makes a `[formField]` input read-only while its rules still apply: `<tn-input [formField]="form.image" ixReadonly>`,
 * for a required value that is picked in a dialog.
 *
 * The control's own `[readonly]` does nothing there, because Angular overwrites it with the field's state. That state
 * comes from the `readonly()` schema rule, which also turns off the field's validation and its server errors. Prefer
 * the rule where the field has nothing left to validate.
 */
@Directive({
  selector: 'tn-input[ixReadonly]',
})
export class IxReadonlyInputDirective {
  private element = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterRenderEffect(() => {
      const control = this.element.nativeElement.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
      if (control) {
        control.readOnly = true;
      }
    });
  }
}
