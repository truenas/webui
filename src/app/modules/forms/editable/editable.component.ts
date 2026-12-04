import { CdkObserveContent } from '@angular/cdk/observers';
import { DOCUMENT } from '@angular/common';
import { AfterViewInit, afterRenderEffect, ChangeDetectionStrategy, Component, computed, contentChildren, ElementRef, input, OnDestroy, output, signal, untracked, viewChild, inject, afterNextRender, Injector } from '@angular/core';
import { AbstractControl, NgControl } from '@angular/forms';
import { FormField } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { TnIconComponent, TnTestIdDirective } from '@truenas/ui-components';
import { combineLatest, fromEvent, Subject, Subscription, timer } from 'rxjs';
import { debounceTime, distinctUntilChanged, filter, startWith, takeUntil } from 'rxjs/operators';
import { ValidationErrorCommunicationService } from 'app/modules/forms/validation-error-communication.service';
import { normalizeTestIdParts } from 'app/modules/test-id/normalize-test-id.utils';
import { FocusService } from 'app/services/focus.service';

/**
 * Inline editing of a value, often inside ix-details-table. Project the read-only content into `view`
 * and the controls into `edit`.
 */
@Component({
  selector: 'ix-editable',
  templateUrl: './editable.component.html',
  styleUrls: ['./editable.component.scss'],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnIconComponent,
    TnTestIdDirective,
    TranslateModule,
    CdkObserveContent,
  ],
})
export class EditableComponent implements AfterViewInit, OnDestroy {
  private translate = inject(TranslateService);
  private elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private document = inject(DOCUMENT);
  private injector = inject(Injector);
  private validationErrorService = inject(ValidationErrorCommunicationService);
  private focusService = inject(FocusService);
  private destroy$ = new Subject<void>();
  private clickOutsideSubscription?: Subscription;
  private keydownSubscription?: Subscription;
  private mousedownTarget: HTMLElement | null = null;


  readonly emptyValue = input(this.translate.instant('Not Set'));

  /**
   * Disabled prevents editable from being opened, but still communicated to the user that it can be.
   */
  readonly disabled = input(false);

  /**
   * Readonly just shows value as text.
   */
  readonly readonly = input(false);

  /**
   * Auto-focus the first focusable element when opened. Defaults to true.
   */
  readonly autoFocus = input(true);

  readonly closed = output();
  readonly opened = output();

  isOpen = signal(false);

  private triggerValue = viewChild<ElementRef<HTMLElement>>('triggerValue');
  private ngControls = contentChildren(NgControl, { descendants: true });
  private controls = computed(() => this.ngControls().map((control) => control.control));
  /** Signal forms `[formField]` controls, whose errors the Reactive watchers below cannot see. */
  private formFields = contentChildren(FormField, { descendants: true });

  protected valueAsText = signal('');

  protected isEmpty = computed(() => {
    return !this.valueAsText();
  });

  /**
   * The displayed value scopes the trigger's id. Normalized here rather than left to the library
   * for both halves of the legacy behaviour: lodash splits a letter→digit boundary the library's
   * kebab leaves alone (`eth0` → `button-eth-0-edit`), and an editable showing its empty state has
   * no value at all, which has to drop out rather than render as a segment (`button-edit`).
   * See {@link normalizeTestIdParts}.
   */
  protected testId = computed(() => normalizeTestIdParts([this.valueAsText(), 'edit']));

  protected checkVisibleValue(): void {
    const newValue = this.triggerValue()?.nativeElement?.textContent?.trim();
    this.valueAsText.set(newValue);
  }

  protected ariaLabel = computed(() => {
    return this.translate.instant('Current value is {value}. Click to edit.', {
      value: this.valueAsText(),
    });
  });

  constructor() {
    this.openOnSignalFormErrors();
  }

  ngAfterViewInit(): void {
    this.checkVisibleValue();
    this.setupValidationErrorListener();
    this.setupReactiveErrorWatcher();
  }


  ngOnDestroy(): void {
    this.removeClickOutsideListener();
    this.removeKeydownListener();
    this.destroy$.next();
    this.destroy$.complete();
  }

  /**
   * Whether a click target counts as inside the editable: the editable itself, an allowed overlay
   * (autocomplete, select, menu, datepicker), or anything while a dialog is open.
   */
  isElementWithin(target: HTMLElement): boolean {
    const editableEl = this.elementRef.nativeElement;

    if (editableEl.contains(target)) return true;

    const allowedOverlaySelectors = [
      // tn-* overlays render in a CDK overlay outside this DOM, so clicks there would close the editable.
      // TEMP: internal library class names that may break on a bump; replace once the library exposes a
      // stable overlay hook (NAS-141021 follow-up).
      '.tn-select-dropdown',
      '.tn-chip-input__dropdown',
      '.tn-autocomplete__dropdown',
      // tn-menu attaches a `<tn-menu-panel>` element to the overlay with no
      // panelClass, so this is an element selector, not a `.class` selector.
      'tn-menu-panel',
      '.tn-datepicker-overlay',
    ];

    try {
      if (
        allowedOverlaySelectors.some((sel) => this.document.querySelector(sel)?.contains(target))
        || this.document.querySelector('.tn-dialog-panel')
      ) {
        return true;
      }
    } catch (error) {
      console.warn('Error checking overlay selectors:', error);
      return false;
    }

    return false;
  }

  open(): void {
    if (this.isOpen()) return;
    this.focusService.captureCurrentFocus();
    this.isOpen.set(true);
    this.opened.emit();
    this.addClickOutsideListener();
    this.addKeydownListener();

    afterNextRender(() => {
      if (this.autoFocus()) {
        this.focusService.focusFirstFocusableElement(this.elementRef.nativeElement);
      }
      const editSlot = this.elementRef.nativeElement.querySelector<HTMLElement>('.edit-slot');
      if (editSlot) {
        editSlot.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }
    }, { injector: this.injector });
  }

  hasControl(control: AbstractControl): boolean {
    return this.controls().includes(control);
  }

  tryToClose(): void {
    // Prevent editable from getting closed if there are validation errors.
    if (!this.isOpen() || !this.canClose()) {
      return;
    }

    this.isOpen.set(false);
    this.closed.emit();
    this.removeClickOutsideListener();
    this.removeKeydownListener();

    this.focusService.restoreFocus();

    // Once the trigger is back on screen. A timer can run before that render in the zoneless app, and
    // `cdkObserveContent` only reports later changes, so a readout that was already up to date would
    // be read as empty and stay that way.
    afterNextRender(() => this.checkVisibleValue(), { injector: this.injector });
  }

  private canClose(): boolean {
    return this.controls().every((control) => !control?.errors || Object.keys(control.errors).length === 0);
  }

  private addClickOutsideListener(): void {
    // Remove existing listener to prevent duplicates
    this.removeClickOutsideListener();

    // Track where mousedown occurred to prevent closing on text selection
    const mousedown$ = fromEvent<MouseEvent>(this.document, 'mousedown', { capture: true });
    const mouseup$ = fromEvent<MouseEvent>(this.document, 'mouseup', { capture: true });

    // Subscribe to mousedown to track where the click started
    const mousedownSubscription = mousedown$
      .pipe(takeUntil(this.destroy$))
      .subscribe((event) => {
        this.mousedownTarget = event.target as HTMLElement;
      });

    // Subscribe to mouseup to detect actual "click outside" behavior
    const mouseupSubscription = mouseup$
      .pipe(takeUntil(this.destroy$))
      .subscribe((event) => {
        const mouseupTarget = event.target as HTMLElement;

        // Only close if both mousedown AND mouseup occurred outside the editable
        // This prevents closing when selecting text that ends outside the input
        if (
          this.mousedownTarget
          && !this.isElementWithin(this.mousedownTarget)
          && !this.isElementWithin(mouseupTarget)
        ) {
          this.tryToClose();
        }

        // Reset the mousedown target after handling
        this.mousedownTarget = null;
      });

    // Combine both subscriptions
    this.clickOutsideSubscription = new Subscription();
    this.clickOutsideSubscription.add(mousedownSubscription);
    this.clickOutsideSubscription.add(mouseupSubscription);
  }

  private addKeydownListener(): void {
    this.removeKeydownListener();

    this.keydownSubscription = fromEvent(this.document, 'keydown', { capture: true })
      .pipe(takeUntil(this.destroy$))
      .subscribe((event: KeyboardEvent) => {
        this.handleKeydown(event);
      });
  }

  private handleKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      const globalSearchOverlay = this.document.querySelector('.topbar-panel');
      if (globalSearchOverlay) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      this.tryToClose();
    }
  }

  private removeClickOutsideListener(): void {
    if (this.clickOutsideSubscription) {
      this.clickOutsideSubscription.unsubscribe();
      this.clickOutsideSubscription = undefined;
    }
  }

  private removeKeydownListener(): void {
    this.keydownSubscription?.unsubscribe();
    this.keydownSubscription = undefined;
  }

  private setupValidationErrorListener(): void {
    this.validationErrorService.validationErrors$
      .pipe(
        filter((errorEvent) => this.isFieldRelevantToThisEditable(errorEvent.fieldName)),
        takeUntil(this.destroy$),
      )
      .subscribe((errorEvent) => {
        this.handleValidationErrorEvent(errorEvent);
      });
  }

  private isFieldRelevantToThisEditable(fieldName: string): boolean {
    if (!fieldName) {
      return false;
    }

    const controls = this.controls();

    // If no controls, this editable doesn't handle any fields
    if (controls.length === 0) {
      return false;
    }

    // Check if any of our form controls match the field name
    let hasMatchingControl = false;
    let hasStructuredParent = false;

    for (const control of controls) {
      if (!control) {
        continue;
      }

      // Try to get control name from form group
      const parent = control.parent;
      if (parent && 'controls' in parent) {
        hasStructuredParent = true;
        const parentControls = parent.controls as Record<string, AbstractControl>;
        const controlName = Object.keys(parentControls).find((key) => parentControls[key] === control);
        if (controlName === fieldName) {
          hasMatchingControl = true;
          break;
        }
      }
    }

    // If we found a matching control name, use it
    if (hasMatchingControl) {
      return true;
    }

    // If no controls have structured parents (like in tests),
    // be permissive but only for this editable's controls
    if (!hasStructuredParent && controls.length > 0) {
      return true;
    }

    return false;
  }

  private handleValidationErrorEvent(errorEvent: { fieldName: string }): void {
    const { fieldName } = errorEvent;
    if (!fieldName) {
      return;
    }

    // Use RxJS timer instead of setTimeout to handle validation error propagation
    // This provides better testability and cancellation support
    timer(50).pipe(
      takeUntil(this.destroy$),
    ).subscribe(() => {
      const hasErrors = this.controls().some((control) => control?.errors && Object.keys(control.errors).length > 0);

      if (hasErrors && !this.isOpen()) {
        this.open();
      }
    });
  }


  private setupReactiveErrorWatcher(): void {
    afterNextRender(() => {
      // A signal forms `[formField]` control is an interop NgControl with no `statusChanges`; those are
      // watched by `openOnSignalFormErrors` instead.
      const controls = this.controls().filter((control) => control?.statusChanges);
      if (controls.length === 0) {
        return;
      }

      // Watch for status changes on all controls
      const statusChanges$ = combineLatest(
        controls.map((control) => control.statusChanges.pipe(startWith(control.status))),
      );

      statusChanges$
        .pipe(
          distinctUntilChanged(),
          debounceTime(0),
          filter(() => !this.isOpen()),
          takeUntil(this.destroy$),
        )
        .subscribe(() => {
          const hasErrors = this.controls().some(
            (control) => control?.errors && Object.keys(control.errors).length > 0,
          );
          // Only auto-open if errors are present and this isn't initial form setup
          if (hasErrors && this.shouldAutoOpenForErrors()) {
            this.open();
          }
        });
    }, { injector: this.injector });
  }

  /**
   * The signal forms half of {@link setupReactiveErrorWatcher}: opens the editable when one of its
   * `[formField]` controls gets an error the user has to see, such as a server verdict pinned by
   * `SignalFormErrors` after the editable closed and saved. Same rule as {@link shouldAutoOpenForErrors}:
   * the field has to be touched or dirty, so an untouched required field doesn't open on load.
   */
  private openOnSignalFormErrors(): void {
    // After render: a `[formField]` in an `@if` of the projected content can be queried before its `field`
    // input is bound, and reading its state then throws (NG0950).
    afterRenderEffect(() => {
      const shouldOpen = this.formFields().some((formField) => {
        const state = formField.state();
        return state.errors().length > 0 && (state.touched() || state.dirty());
      });

      if (shouldOpen && !untracked(() => this.isOpen())) {
        untracked(() => this.open());
      }
    });
  }

  private shouldAutoOpenForErrors(): boolean {
    // Auto-open if any control has been touched (user interaction)
    if (this.controls().some((control) => control?.touched)) {
      return true;
    }

    // For untouched controls, only auto-open if they have both errors AND dirty state
    // Dirty indicates the value was programmatically set (like saved invalid data)
    // but not touched by user, which distinguishes it from initial empty state
    return this.controls().some((control) => {
      return control?.dirty
        && control?.errors
        && Object.keys(control.errors).length > 0;
    });
  }
}
