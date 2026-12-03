import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { form, required } from '@angular/forms/signals';
import {
  createComponentFactory, createHostFactory, Spectator, SpectatorHost,
} from '@ngneat/spectator/jest';
import { TranslateModule } from '@ngx-translate/core';
import { TnIconHarness, TnInputComponent, TnInputHarness } from '@truenas/ui-components';
import { EditableComponent } from 'app/modules/forms/editable/editable.component';
import { EditableHarness } from 'app/modules/forms/editable/editable.harness';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { ValidationErrorCommunicationService } from 'app/modules/forms/validation-error-communication.service';

describe('EditableComponent', () => {
  let spectator: SpectatorHost<EditableComponent>;
  let loader: HarnessLoader;
  let editable: EditableHarness;

  beforeAll(() => {
    // Mock scrollIntoView for all tests
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      value: jest.fn(),
      writable: true,
    });
  });

  const createHost = createHostFactory({
    component: EditableComponent,
    imports: [
      ReactiveFormsModule,
      TnInputComponent,
      TranslateModule.forRoot(),
    ],
  });

  const nameControl = new FormControl('Robert');

  beforeEach(async () => {
    nameControl.setValue('Robert');
    nameControl.setErrors(null);
    nameControl.markAsPristine();
    nameControl.markAsUntouched();
    spectator = createHost(
      `
        <ix-editable
          [emptyValue]="emptyValue"
          [readonly]="readonly"
          [disabled]="disabled"
          [autoFocus]="autoFocus"
        >
          <div view>
            {{ nameControl.value }}
          </div>

          <div edit>
            <tn-input [formControl]="nameControl"></tn-input>
          </div>
        </ix-editable>
      `,
      {
        hostProps: {
          nameControl,
          readonly: false,
          disabled: false,
          emptyValue: 'Not Set',
          autoFocus: true,
        },
      },
    );

    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    editable = await loader.getHarness(EditableHarness);
  });

  /**
   * Zoneless: the host template reads plain state (`nameControl.value`, host props), so it only
   * re-renders once its view is marked dirty.
   */
  function markHostForCheck(): void {
    spectator.fixture.changeDetectorRef.markForCheck();
  }

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('view mode', () => {
    it('shows value in the view slot', async () => {
      expect(await editable.getShownValue()).toBe('Robert');
    });

    it('shows new values as it is changed', async () => {
      nameControl.setValue('Juan');
      markHostForCheck();

      expect(await editable.getShownValue()).toBe('Juan');
    });

    it('shows empty value when no value is rendered', async () => {
      nameControl.setValue('');
      markHostForCheck();

      expect(await editable.getShownValue()).toBe('Not Set');
    });

    it('shows a pencil icon', async () => {
      const icon = await editable.getHarness(TnIconHarness);
      expect(await icon.getName()).toBe('pencil');
    });

    it('switches to editable mode when view value is clicked', async () => {
      const trigger = await editable.getTrigger();
      await trigger.click();

      expect(await editable.isOpen()).toBe(true);
    });

    it('applies readonly class when editable is readonly', () => {
      markHostForCheck();
      spectator.setHostInput({ readonly: true });

      expect(spectator.query('.edit-trigger')).toHaveClass('readonly');
    });

    it('applies disabled class when editable is disabled', () => {
      markHostForCheck();
      spectator.setHostInput({ disabled: true });

      expect(spectator.query('.edit-trigger')).toHaveClass('disabled');
    });
  });

  describe('edit mode', () => {
    it('shows control from the edit slot', async () => {
      await editable.open();
      const input = await editable.getHarness(TnInputHarness);
      expect(input).toExist();
      expect(await input.getValue()).toBe('Robert');
    });

    it('focuses on the first focusable element when switching to edit mode', async () => {
      await editable.open();

      // Asserted on the focused element rather than through the harness: focus lands on the
      // `<input>` inside `tn-input`, and jsdom does not resolve `:focus-within` on the host.
      expect(document.activeElement?.closest('tn-input')).toBeTruthy();
    });

    it('does not focus on the first focusable element when autoFocus is false', async () => {
      markHostForCheck();
      spectator.setHostInput({ autoFocus: false });

      await editable.open();

      expect(document.activeElement?.closest('tn-input')).toBeFalsy();
    });

    it('scrolls edit slot into view when opening', async () => {
      const scrollIntoViewSpy = jest.spyOn(Element.prototype, 'scrollIntoView');

      await editable.open();

      expect(scrollIntoViewSpy).toHaveBeenCalledWith({
        behavior: 'smooth',
        block: 'center',
      });
    });


    it('restores focus to previously focused element when closing', () => {
      jest.useFakeTimers();
      const focusedElement = document.createElement('input');
      document.body.appendChild(focusedElement);
      focusedElement.focus();

      spectator.component.open();
      spectator.component.tryToClose();
      jest.advanceTimersByTime(200);

      expect(document.activeElement).toBe(focusedElement);

      document.body.removeChild(focusedElement);
    });
  });

  describe('opened and closed outputs', () => {
    it('emits opened when the editable is opened', async () => {
      const openedSpy = jest.spyOn(spectator.component.opened, 'emit');

      await editable.open();

      expect(openedSpy).toHaveBeenCalledTimes(1);
    });

    it('does not emit opened when already open', async () => {
      await editable.open();

      const openedSpy = jest.spyOn(spectator.component.opened, 'emit');
      spectator.component.open();

      expect(openedSpy).toHaveBeenCalledTimes(0);
    });
  });

  describe('tryToClose', () => {
    it('closes the editable if there are no validation errors', async () => {
      await editable.open();
      spectator.component.tryToClose();

      expect(await editable.isOpen()).toBe(false);
    });

    it('does not change editable state if it is already closed', async () => {
      spectator.component.tryToClose();

      expect(await editable.isOpen()).toBe(false);
    });

    it('does not close the editable when there are validation errors on controls', async () => {
      await editable.open();

      nameControl.setErrors({ required: true });
      spectator.component.tryToClose();

      expect(await editable.isOpen()).toBe(true);
    });
  });

  describe('hasControl', () => {
    it('returns true if control is part of the controls rendered within editable', () => {
      expect(spectator.component.hasControl(nameControl)).toBe(true);

      const missingControl = new FormControl('');
      expect(spectator.component.hasControl(missingControl)).toBe(false);
    });
  });

  describe('isElementWithin', () => {
    it('returns true when target is part of the editable', () => {
      const innerElement = spectator.query<HTMLElement>('.edit-trigger');

      expect(spectator.component.isElementWithin(innerElement)).toBe(true);
    });

    it('returns true for clicks inside a tn-* control overlay so the editable stays open', () => {
      const overlayClasses = [
        'tn-select-dropdown',
        'tn-chip-input__dropdown',
        'tn-autocomplete__dropdown',
        'tn-datepicker-overlay',
      ];

      for (const overlayClass of overlayClasses) {
        const overlay = document.createElement('div');
        overlay.className = overlayClass;
        const option = document.createElement('div');
        overlay.appendChild(option);
        document.body.appendChild(overlay);

        expect(spectator.component.isElementWithin(option)).toBe(true);

        overlay.remove();
      }
    });

    it('returns true for clicks inside a tn-menu overlay (matched by element selector)', () => {
      // tn-menu attaches a `<tn-menu-panel>` element to the overlay with no
      // panelClass, so it is matched by element selector, not by `.class`.
      const overlay = document.createElement('tn-menu-panel');
      const menuItem = document.createElement('button');
      overlay.appendChild(menuItem);
      document.body.appendChild(overlay);

      expect(spectator.component.isElementWithin(menuItem)).toBe(true);

      overlay.remove();
    });

    it('returns false for a genuine outside element when no overlay or dialog is open', () => {
      const outside = document.createElement('div');
      document.body.appendChild(outside);

      expect(spectator.component.isElementWithin(outside)).toBe(false);

      outside.remove();
    });
  });

  describe('click outside functionality', () => {
    it('closes editable when clicking outside', async () => {
      await editable.open();
      expect(await editable.isOpen()).toBe(true);

      // Simulate click outside by mocking isElementWithin
      const outsideElement = document.createElement('div');
      jest.spyOn(spectator.component, 'isElementWithin').mockReturnValue(false);

      // Both mousedown and mouseup must occur outside for it to close
      const mousedownEvent = new MouseEvent('mousedown', { bubbles: true });
      Object.defineProperty(mousedownEvent, 'target', { value: outsideElement });
      const mouseupEvent = new MouseEvent('mouseup', { bubbles: true });
      Object.defineProperty(mouseupEvent, 'target', { value: outsideElement });

      document.dispatchEvent(mousedownEvent);
      document.dispatchEvent(mouseupEvent);

      expect(await editable.isOpen()).toBe(false);
    });

    it('does not close when clicking inside the editable', async () => {
      await editable.open();
      expect(await editable.isOpen()).toBe(true);

      // Simulate click inside by mocking isElementWithin
      const insideElement = document.createElement('div');
      jest.spyOn(spectator.component, 'isElementWithin').mockReturnValue(true);

      const mousedownEvent = new MouseEvent('mousedown', { bubbles: true });
      Object.defineProperty(mousedownEvent, 'target', { value: insideElement });
      const mouseupEvent = new MouseEvent('mouseup', { bubbles: true });
      Object.defineProperty(mouseupEvent, 'target', { value: insideElement });

      document.dispatchEvent(mousedownEvent);
      document.dispatchEvent(mouseupEvent);

      expect(await editable.isOpen()).toBe(true);
    });

    it('does not close when text selection ends outside the input', async () => {
      await editable.open();
      expect(await editable.isOpen()).toBe(true);

      const insideElement = document.createElement('input');
      const outsideElement = document.createElement('div');

      // Mock isElementWithin to return true for inside element, false for outside
      jest.spyOn(spectator.component, 'isElementWithin').mockImplementation((target: HTMLElement) => {
        return target === insideElement;
      });

      // Simulate selecting text: mousedown inside, mouseup outside
      const mousedownEvent = new MouseEvent('mousedown', { bubbles: true });
      Object.defineProperty(mousedownEvent, 'target', { value: insideElement });
      const mouseupEvent = new MouseEvent('mouseup', { bubbles: true });
      Object.defineProperty(mouseupEvent, 'target', { value: outsideElement });

      document.dispatchEvent(mousedownEvent);
      document.dispatchEvent(mouseupEvent);

      // Should remain open because mousedown was inside
      expect(await editable.isOpen()).toBe(true);
    });

    it('removes click outside listener when closing', async () => {
      const removeEventListenerSpy = jest.spyOn(document, 'removeEventListener');

      await editable.open();
      spectator.component.tryToClose();

      // Should remove both mousedown and mouseup listeners
      expect(removeEventListenerSpy).toHaveBeenCalledWith('mousedown', expect.any(Function), { capture: true });
      expect(removeEventListenerSpy).toHaveBeenCalledWith('mouseup', expect.any(Function), { capture: true });
    });

    it('removes click outside listener on destroy', () => {
      // Open editable to create a subscription
      spectator.component.open();

      // Spy on the subscription's unsubscribe method
      const clickOutsideSubscription = (spectator.component as unknown as {
        clickOutsideSubscription: { unsubscribe: () => void };
      }).clickOutsideSubscription;
      const unsubscribeSpy = jest.spyOn(clickOutsideSubscription, 'unsubscribe');

      spectator.component.ngOnDestroy();

      expect(unsubscribeSpy).toHaveBeenCalled();
    });
  });

  describe('keyboard functionality', () => {
    it('closes editable when Escape key is pressed', async () => {
      await editable.open();
      expect(await editable.isOpen()).toBe(true);

      const escapeEvent = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
      document.dispatchEvent(escapeEvent);

      expect(await editable.isOpen()).toBe(false);
    });

    it('stops propagation of Escape key event to prevent parent handlers from receiving it', async () => {
      await editable.open();
      expect(await editable.isOpen()).toBe(true);

      const parentHandler = (): void => {};
      document.addEventListener('keydown', parentHandler);

      const escapeEvent = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
      const stopPropagationSpy = jest.spyOn(escapeEvent, 'stopPropagation');

      document.dispatchEvent(escapeEvent);

      expect(stopPropagationSpy).toHaveBeenCalled();
      expect(await editable.isOpen()).toBe(false);

      document.removeEventListener('keydown', parentHandler);
    });

    it('does not close when global search is open (prioritizes global search)', async () => {
      await editable.open();
      expect(await editable.isOpen()).toBe(true);

      const globalSearchOverlay = document.createElement('div');
      globalSearchOverlay.classList.add('topbar-panel');
      document.body.appendChild(globalSearchOverlay);

      const escapeEvent = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
      document.dispatchEvent(escapeEvent);

      expect(await editable.isOpen()).toBe(true);

      document.body.removeChild(globalSearchOverlay);
    });

    it('does not close when other keys are pressed', async () => {
      await editable.open();
      expect(await editable.isOpen()).toBe(true);

      const enterEvent = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
      document.dispatchEvent(enterEvent);

      expect(await editable.isOpen()).toBe(true);
    });

    it('removes keydown listener when closing', async () => {
      const removeEventListenerSpy = jest.spyOn(document, 'removeEventListener');

      await editable.open();
      spectator.component.tryToClose();

      expect(removeEventListenerSpy).toHaveBeenCalledWith('keydown', expect.any(Function), { capture: true });
    });

    it('removes keydown listener on destroy', () => {
      // Open editable to create a subscription
      spectator.component.open();

      // Spy on the subscription's unsubscribe method
      const keydownSubscription = (spectator.component as unknown as {
        keydownSubscription: { unsubscribe: () => void };
      }).keydownSubscription;
      const unsubscribeSpy = jest.spyOn(keydownSubscription, 'unsubscribe');

      spectator.component.ngOnDestroy();

      expect(unsubscribeSpy).toHaveBeenCalled();
    });
  });

  describe('validation error handling', () => {
    it('auto-opens editable when validation error notification is received and control has errors', () => {
      jest.useFakeTimers();
      const validationService = spectator.inject(ValidationErrorCommunicationService);

      // Set an error on the form control
      nameControl.setErrors({ required: true });
      nameControl.markAsTouched();

      // Ensure editable is closed
      expect(spectator.component.isOpen()).toBe(false);

      // Trigger validation error notification
      validationService.notifyValidationError('name');

      // Wait for the timer delay (50ms)
      jest.advanceTimersByTime(50);

      // Should auto-open since control has errors
      expect(spectator.component.isOpen()).toBe(true);
    });

    it('does not open editable when validation error notification is received but control has no errors', () => {
      jest.useFakeTimers();
      const validationService = spectator.inject(ValidationErrorCommunicationService);

      // Ensure control has no errors
      nameControl.setErrors(null);

      // Ensure editable is closed
      expect(spectator.component.isOpen()).toBe(false);

      // Trigger validation error notification
      validationService.notifyValidationError('name');

      // Wait for the setTimeout delay (100ms)
      jest.advanceTimersByTime(100);

      // Should not open since control has no errors
      expect(spectator.component.isOpen()).toBe(false);
    });

    it('does not open editable when validation error notification is received and editable is already open', () => {
      jest.useFakeTimers();
      const validationService = spectator.inject(ValidationErrorCommunicationService);

      // Set an error on the form control
      nameControl.setErrors({ required: true });
      nameControl.markAsTouched();

      // Open the editable first
      spectator.component.open();
      expect(spectator.component.isOpen()).toBe(true);

      // Spy on the open method to ensure it's not called again
      const openSpy = jest.spyOn(spectator.component, 'open');

      // Trigger validation error notification
      validationService.notifyValidationError('name');

      // Wait for the setTimeout delay (100ms)
      jest.advanceTimersByTime(100);

      // Should not call open again since already open
      expect(openSpy).not.toHaveBeenCalled();
      expect(spectator.component.isOpen()).toBe(true);
    });

    it('handles validation error notification gracefully when no controls have errors', () => {
      jest.useFakeTimers();
      const validationService = spectator.inject(ValidationErrorCommunicationService);

      // Ensure control has no errors
      nameControl.setErrors(null);

      // Ensure editable is closed
      expect(spectator.component.isOpen()).toBe(false);

      // Trigger validation error notification
      validationService.notifyValidationError('someField');

      // Wait for the setTimeout delay (100ms)
      jest.advanceTimersByTime(100);

      // Should not open since no controls have errors
      expect(spectator.component.isOpen()).toBe(false);
    });

    it('handles empty field name in validation error notification', async () => {
      const validationService = spectator.inject(ValidationErrorCommunicationService);

      // Ensure editable is closed
      expect(await editable.isOpen()).toBe(false);

      // Trigger validation error notification with empty field name
      validationService.notifyValidationError('');

      // No timer advance needed since empty field name returns early

      // Should not open since field name is empty
      expect(await editable.isOpen()).toBe(false);
    });
  });


  describe('error state integration', () => {
    it('maintains closed state when controls have no errors', async () => {
      // Ensure editable starts closed
      expect(await editable.isOpen()).toBe(false);

      // Set up control without errors but with user interaction
      nameControl.setErrors(null);
      nameControl.markAsTouched();
      nameControl.markAsDirty();

      spectator.detectChanges();

      // Should remain closed since there are no errors
      expect(await editable.isOpen()).toBe(false);
    });

    it('can handle control state changes without breaking', async () => {
      // Ensure editable starts closed
      expect(await editable.isOpen()).toBe(false);

      // Simulate various control state changes
      nameControl.markAsTouched();
      nameControl.setErrors({ required: true });
      spectator.detectChanges();

      nameControl.setErrors(null);
      spectator.detectChanges();

      nameControl.markAsDirty();
      spectator.detectChanges();

      // Component should handle all state changes gracefully
      expect(spectator.component).toBeDefined();
      expect(await editable.isOpen()).toBe(false);
    });
  });

  describe('form validation integration', () => {
    it('can be opened and closed programmatically', async () => {
      // Verify initial state
      expect(await editable.isOpen()).toBe(false);

      // Test opening
      spectator.component.open();
      expect(await editable.isOpen()).toBe(true);

      // Test closing
      spectator.component.tryToClose();
      expect(await editable.isOpen()).toBe(false);
    });

    it('prevents closing when there are validation errors', async () => {
      // Open the editable
      await editable.open();
      expect(await editable.isOpen()).toBe(true);

      // Add validation errors
      nameControl.setErrors({ required: true });

      // Try to close - should fail due to validation errors
      spectator.component.tryToClose();
      expect(await editable.isOpen()).toBe(true);
    });

    it('allows closing when validation errors are cleared', async () => {
      // Open the editable with errors
      await editable.open();
      nameControl.setErrors({ required: true });
      expect(await editable.isOpen()).toBe(true);

      // Clear validation errors
      nameControl.setErrors(null);

      // Should now be able to close
      spectator.component.tryToClose();
      expect(await editable.isOpen()).toBe(false);
    });

    it('correctly identifies controls that belong to this editable', () => {
      expect(spectator.component.hasControl(nameControl)).toBe(true);

      const unrelatedControl = new FormControl('unrelated');
      expect(spectator.component.hasControl(unrelatedControl)).toBe(false);
    });
  });
});

@Component({
  selector: 'ix-signal-editable-host',
  template: `<ix-editable>
    <div view>{{ nameForm.name().value() }}</div><div edit><tn-input [formField]="nameForm.name"></tn-input></div>
  </ix-editable>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EditableComponent, signalFormImports, TnInputComponent],
})
class SignalEditableHostComponent {
  readonly nameForm = form(signal({ name: 'Robert' }), (path) => {
    required(path.name);
  });
}

describe('EditableComponent with a signal forms [formField] control', () => {
  let spectator: Spectator<SignalEditableHostComponent>;
  let loader: HarnessLoader;
  let editable: EditableHarness;

  const createComponent = createComponentFactory({
    component: SignalEditableHostComponent,
    imports: [TranslateModule.forRoot()],
  });

  beforeAll(() => {
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      value: jest.fn(),
      writable: true,
    });
  });

  beforeEach(async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    editable = await loader.getHarness(EditableHarness);
  });

  it('renders without a Reactive control to watch', async () => {
    expect(await editable.getShownValue()).toBe('Robert');
  });

  it('stays open while the field has errors and closes once they are fixed', async () => {
    await editable.open();
    const input = await loader.getHarness(TnInputHarness);

    // TnInputHarness cannot type an empty string, so clear the field through its model.
    spectator.component.nameForm.name().value.set('');
    await editable.tryToClose();
    expect(await editable.isOpen()).toBe(true);

    await input.setValue('Bob');
    await editable.tryToClose();
    expect(await editable.isOpen()).toBe(false);
  });

  // A server verdict pinned after the editable closed and saved would otherwise sit unseen behind the trigger.
  it('opens itself when a touched field gets an error', async () => {
    expect(await editable.isOpen()).toBe(false);

    const name = spectator.component.nameForm.name();
    name.value.set('');
    name.markAsTouched();
    spectator.detectChanges();

    expect(await editable.isOpen()).toBe(true);
  });

  it('stays closed for an error on a field the user has not touched', async () => {
    spectator.component.nameForm.name().value.set('');
    spectator.detectChanges();

    expect(await editable.isOpen()).toBe(false);
  });
});
