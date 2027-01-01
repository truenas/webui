import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, input, model, OnChanges, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ControlValueAccessor, NgControl, FormsModule, ReactiveFormsModule,
} from '@angular/forms';
import { MatOption } from '@angular/material/core';
import { MatHint } from '@angular/material/form-field';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatSelect, MatSelectTrigger } from '@angular/material/select';
import { MatTooltip } from '@angular/material/tooltip';
import { TranslateModule } from '@ngx-translate/core';
import { TnIconComponent } from '@truenas/ui-components';
import { EMPTY, Observable, Subscription } from 'rxjs';
import { catchError, debounceTime, shareReplay, tap } from 'rxjs/operators';
import { SelectOption, SelectOptionValueType } from 'app/interfaces/option.interface';
import { IxSimpleChanges } from 'app/interfaces/simple-changes.interface';
import { IxErrorsComponent } from 'app/modules/forms/ix-forms/components/ix-errors/ix-errors.component';
import { IxLabelComponent } from 'app/modules/forms/ix-forms/components/ix-label/ix-label.component';
import { registeredDirectiveConfig } from 'app/modules/forms/ix-forms/directives/registered-control.directive';
import { TestOverrideDirective } from 'app/modules/test-id/test-override/test-override.directive';
import { TestDirective } from 'app/modules/test-id/test.directive';
import { TooltipComponent } from 'app/modules/tooltip/tooltip.component';
import { TranslatedString } from 'app/modules/translate/translate.helper';

export type IxSelectValue = SelectOptionValueType;

@Component({
  selector: 'ix-select',
  styleUrls: ['./ix-select.component.scss'],
  templateUrl: './ix-select.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IxLabelComponent,
    MatSelect,
    FormsModule,
    MatSelectTrigger,
    TnIconComponent,
    ReactiveFormsModule,
    MatOption,
    MatTooltip,
    TooltipComponent,
    MatProgressSpinner,
    IxErrorsComponent,
    MatHint,
    AsyncPipe,
    TranslateModule,
    TestDirective,
    TestOverrideDirective,
  ],
  hostDirectives: [
    { ...registeredDirectiveConfig },
  ],
})
export class IxSelectComponent implements ControlValueAccessor, OnInit, OnChanges {
  controlDirective = inject(NgControl);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  readonly label = input<TranslatedString>();
  readonly hint = input<TranslatedString>();
  readonly options = model<Observable<SelectOption[]>>();
  readonly required = input<boolean>(false);
  readonly tooltip = input<TranslatedString>();
  readonly multiple = input<boolean>();
  readonly emptyValue = input<string | null>(null);
  readonly emptyLabel = input('--');
  readonly hideEmpty = input(false);
  readonly showSelectAll = input(false);
  /** What an option's test id ends with. Set it when labels vary, e.g. with the user's Time Format. */
  readonly optionTestIdKey = input<(option: SelectOption) => string>((option) => option.label);
  readonly compareWith = input<(val1: unknown, val2: unknown) => boolean>((val1, val2) => val1 === val2);

  protected value: IxSelectValue;
  protected isDisabled = false;
  protected hasErrorInOptions = false;
  protected opts$: Observable<SelectOption[]>;
  protected isLoading = false;

  protected selectAllState = {
    checked: false,
  };

  private opts: SelectOption[] = [];
  private optsSubscription: Subscription;

  @ViewChild(MatSelect) private matSelect: MatSelect;

  get selectedLabel(): string {
    if (this.value === undefined) {
      return this.emptyLabel();
    }

    if (this.multiple()) {
      return this.multipleLabels.join(',');
    }

    const selectedOption = this.opts.find((opt) => this.compareWith()(opt.value, this.value));
    return selectedOption ? selectedOption.label : this.emptyLabel();
  }

  get multipleLabels(): string[] {
    const selectedLabels: string[] = [];
    this.opts.forEach((opt) => {
      if (Array.isArray(this.value) && this.value.some((val) => val === opt.value)) {
        selectedLabels.push(` ${opt.label}`);
      }
    });
    return selectedLabels.length > 0 ? selectedLabels : [];
  }

  get disabledState(): boolean {
    return this.isDisabled || !this.options();
  }

  get isLoadingState(): boolean {
    return this.isLoading || !this.options();
  }

  constructor() {
    this.controlDirective.valueAccessor = this;
  }

  ngOnChanges(changes: IxSimpleChanges<IxSelectComponent>): void {
    if ('options' in changes) {
      this.refreshOptions();
    }
  }

  ngOnInit(): void {
    if (this.multiple()) {
      this.controlDirective.control?.valueChanges
        ?.pipe(debounceTime(0), takeUntilDestroyed(this.destroyRef))
        .subscribe(() => {
          this.updateSelectAllState();
          this.cdr.markForCheck();
        });
    }
  }

  onChange: (value: IxSelectValue) => void = (): void => {};
  onTouch: () => void = (): void => {};

  writeValue(val: IxSelectValue): void {
    this.value = val;
    this.cdr.markForCheck();
  }

  registerOnChange(onChange: (value: IxSelectValue) => void): void {
    this.onChange = onChange;
  }

  registerOnTouched(onTouched: () => void): void {
    this.onTouch = onTouched;
  }

  setDisabledState(isDisabled: boolean): void {
    this.isDisabled = isDisabled;
    this.cdr.markForCheck();
  }

  refreshOptions(): void {
    const options$ = this.options();
    if (!options$) {
      this.hasErrorInOptions = true;
    } else {
      this.hasErrorInOptions = false;
      this.isLoading = true;
      this.opts$ = options$.pipe(
        catchError((error: unknown) => {
          console.error(error);
          this.hasErrorInOptions = true;
          return EMPTY;
        }),
        tap(() => {
          this.isLoading = false;
          this.cdr.markForCheck();
        }),
        shareReplay({ bufferSize: 1, refCount: true }),
      );

      this.optsSubscription?.unsubscribe();
      this.optsSubscription = this.opts$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((opts) => {
        this.opts = opts;
      });
    }
  }

  private selectAll(): void {
    if (this.multiple()) {
      this.value = this.opts.map((opt) => opt.value) as SelectOptionValueType;
      this.onChange(this.value);
    }
  }

  private unselectAll(): void {
    this.value = [];
    this.onChange(this.value);
  }

  protected toggleSelectAll(checked: boolean): void {
    if (checked) {
      this.selectAll();
    } else {
      this.unselectAll();
    }
    this.updateSelectAllState();
  }

  private updateSelectAllState(): void {
    if (Array.isArray(this.value)) {
      if (this.value.length === 0) {
        this.selectAllState.checked = false;
      } else if (this.value.length === this.opts.length) {
        this.selectAllState.checked = true;
      } else {
        this.selectAllState.checked = false;
      }
    }
  }

  /**
   * Focus the select element
   */
  focus(): void {
    if (this.matSelect) {
      this.matSelect.focus();
    }
  }
}
