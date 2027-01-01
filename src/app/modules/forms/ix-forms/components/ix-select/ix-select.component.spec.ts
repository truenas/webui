import { HarnessLoader, parallel } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { fakeAsync, tick } from '@angular/core/testing';
import {
  FormControl, ReactiveFormsModule,
} from '@angular/forms';
import { MatTooltip } from '@angular/material/tooltip';
import {
  createHostFactory, SpectatorHost,
} from '@ngneat/spectator/jest';
import { Observable, of, throwError } from 'rxjs';
import { delay } from 'rxjs/operators';
import { Option, SelectOption } from 'app/interfaces/option.interface';
import { IxLabelComponent } from 'app/modules/forms/ix-forms/components/ix-label/ix-label.component';
import { IxSelectHarness } from 'app/modules/forms/ix-forms/components/ix-select/ix-select.harness';
import { TooltipComponent } from 'app/modules/tooltip/tooltip.component';
import { IxSelectComponent } from './ix-select.component';

describe('IxSelectComponent', () => {
  let spectator: SpectatorHost<IxSelectComponent>;
  let loader: HarnessLoader;
  let control: FormControl<string>;
  let options$: Observable<Option[]>;
  const createHost = createHostFactory({
    component: IxSelectComponent,
    imports: [
      ReactiveFormsModule,
    ],
  });

  describe('rendering', () => {
    beforeEach(() => {
      control = new FormControl('', { nonNullable: true });
      options$ = of([
        { label: 'GBR', value: 'Great Britain' },
        { label: 'GRL', value: 'Greenland' },
        { label: 'FRA', value: 'France' },
      ]);
      spectator = createHost(
        `<ix-select
          [formControl]="control"
          [label]="label"
          [required]="required"
          [tooltip]="tooltip"
          [options]="options"
          [showSelectAll]="showSelectAll"
          [emptyValue]="emptyValue"
          [emptyLabel]="emptyLabel"
        ></ix-select>`,
        {
          hostProps: {
            control,
            label: undefined,
            required: false,
            tooltip: undefined,
            options: undefined,
            showSelectAll: undefined,
            emptyValue: null,
            emptyLabel: '--',
          },
        },
      );
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      spectator.fixture.detectChanges();
    });

    it('disables MatSelect when form control is disabled', async () => {
      control.disable();
      spectator.component.setDisabledState(true);

      const select = await (await loader.getHarness(IxSelectHarness)).getSelectHarness();
      const state = await select.isDisabled();

      expect(state).toBe(true);
    });

    it('renders a label and passes properties to it', () => {
      spectator.setHostInput('label', 'Select Group');
      spectator.setHostInput('required', true);
      spectator.setHostInput('tooltip', 'Select group to use.');

      const label = spectator.query(IxLabelComponent)!;
      expect(label).toExist();
      expect(label.label()).toBe('Select Group');
      expect(label.required()).toBe(true);
      expect(label.tooltip()).toBe('Select group to use.');
    });

    it('shows an empty label and value for non-required selects', async () => {
      spectator.setHostInput({ options: options$ });
      spectator.setHostInput('emptyLabel', 'Select Group');
      spectator.setHostInput('emptyValue', 0);

      const select = await loader.getHarness(IxSelectHarness);
      const options = await select.getOptionLabels();

      expect(options[0]).toBe('Select Group');

      await select.setValue('Select Group');

      expect(control.value).toBe(0);
    });

    it('shows loader while options are loading', fakeAsync(() => {
      const opt$ = options$.pipe(delay(100));
      spectator.setHostInput({ options: opt$ });

      expect(spectator.query('mat-progress-spinner')).toBeVisible();
      tick(100);
      spectator.detectChanges();

      expect(spectator.query('mat-progress-spinner')).not.toBeVisible();
    }));

    it('shows a list of options', async () => {
      spectator.setHostInput({ options: options$ });

      const select = await (await loader.getHarness(IxSelectHarness)).getSelectHarness();
      await select.open();
      const options = await select.getOptions();
      const optionLabels = await parallel(() => options.map((option) => option.getText()));
      expect(optionLabels).toEqual(['--', 'GBR', 'GRL', 'FRA']);
    });

    it('shows the current value in the select', async () => {
      spectator.setHostInput({ options: options$ });
      control.setValue('France');

      const select = await (await loader.getHarness(IxSelectHarness)).getSelectHarness();
      const currentValue = await select.getValueText();
      expect(currentValue).toBe('FRA');
    });

    it('writes values when option is selected from the dropdown', async () => {
      spectator.setHostInput({ options: options$ });

      const select = await (await loader.getHarness(IxSelectHarness)).getSelectHarness();
      await select.open();
      await select.clickOptions({ text: 'GBR' });
      expect(control.value).toBe('Great Britain');
    });

    it('shows \'No options\' if options length === 0', async () => {
      spectator.setHostInput('options', of<SelectOption[]>([]));

      const select = await (await loader.getHarness(IxSelectHarness)).getSelectHarness();
      await select.open();
      const options = await select.getOptions();
      const optionLabels = await parallel(() => options.map((option) => option.getText()));
      expect(optionLabels).toEqual(['No options']);
    });

    it('shows \'Options cannot be loaded\' if options has some error', async () => {
      jest.spyOn(console, 'error').mockImplementation();

      spectator.setHostInput('options', throwError(() => new Error('Some Error')));

      const select = await (await loader.getHarness(IxSelectHarness)).getSelectHarness();
      await select.open();
      const options = await select.getOptions();
      const optionLabels = await parallel(() => options.map((option) => option.getText()));
      expect(optionLabels).toEqual(['Options cannot be loaded']);
      expect(console.error).toHaveBeenCalled();
    });

    it('ends option test ids with the label', async () => {
      spectator.setHostInput('options', options$);
      const select = await loader.getHarness(IxSelectHarness);
      await (await select.getSelectHarness()).open();

      expect(spectator.query('mat-option:last-of-type', { root: true })).toHaveAttribute('data-test', 'option-fra');
    });

    it('allows some options to be disabled', async () => {
      spectator.setHostInput('options', of([
        { label: 'GBR', value: 'Great Britain' },
        { label: 'GRL', value: 'Greenland', disabled: true },
      ]));

      const select = await (await loader.getHarness(IxSelectHarness)).getSelectHarness();
      await select.open();
      const options = await select.getOptions();
      expect(await options[1].isDisabled()).toBe(false);
      expect(await options[2].getText()).toBe('GRL');
      expect(await options[2].isDisabled()).toBe(true);
    });

    it('shows options tooltip if it is provided', async () => {
      spectator.setHostInput('options', of([
        { label: 'GBR', value: 'Great Britain' },
        { label: 'GRL', value: 'Greenland', tooltip: 'Not really green.' },
      ]));

      const select = await (await loader.getHarness(IxSelectHarness)).getSelectHarness();
      await select.open();

      const tooltips = spectator.queryAll(TooltipComponent);
      expect(tooltips).toHaveLength(1);
      expect(tooltips[0].message()).toBe('Not really green.');
    });

    it('keeps option hover tooltips enabled while the panel is open and disables them when it closes', async () => {
      spectator.setHostInput('options', of([
        { label: 'GBR', value: 'Great Britain', hoverTooltip: 'United Kingdom' },
      ]));

      const select = await (await loader.getHarness(IxSelectHarness)).getSelectHarness();
      await select.open();

      const tooltips = spectator.queryAll(MatTooltip);
      expect(tooltips).toHaveLength(1);
      expect(tooltips[0].disabled).toBe(false);

      await select.close();
      spectator.detectChanges();

      // Once the panel closes the hover tooltip must be disabled so its overlay
      // is torn down instead of reflowing to the viewport origin (0,0).
      expect(tooltips[0].disabled).toBe(true);
    });
  });

  describe('select multiple', () => {
    beforeEach(() => {
      options$ = of([
        { label: 'GBR', value: 'Great Britain' },
        { label: 'GRL', value: 'Greenland' },
        { label: 'FRA', value: 'France' },
      ]);
      control = new FormControl('', { nonNullable: true });
      spectator = createHost(
        '<ix-select [formControl]="control" [multiple]="true" [options]="options$"></ix-select>',
        { hostProps: { control, options$ } },
      );
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      spectator.fixture.detectChanges();
    });

    it('multiple values must be selected if \'multiple\' is true', async () => {
      const select = await loader.getHarness(IxSelectHarness);
      const matSelect = await select.getSelectHarness();

      await matSelect.open();
      await matSelect.clickOptions({ text: 'GBR' });
      await matSelect.clickOptions({ text: 'GRL' });

      expect(await select.getValue()).toEqual(['GBR', 'GRL']);
      expect(control.value).toEqual(['Great Britain', 'Greenland']);
    });

    it('should select all options when "Select All" is checked', async () => {
      spectator.setHostInput('showSelectAll', true);
      const select = await loader.getHarness(IxSelectHarness);
      await select.selectAll();

      expect(control.value).toEqual(['Great Britain', 'Greenland', 'France']);
      expect(await select.getValue()).toEqual(['GBR', 'GRL', 'FRA']);
    });

    it('should unselect all options when "Select All" is unchecked', async () => {
      spectator.setHostInput('showSelectAll', true);

      const select = await loader.getHarness(IxSelectHarness);
      await select.unselectAll();

      expect(control.value).toBe('');
      expect(await select.getValue()).toEqual([]);
    });
  });

  describe('special cases', () => {
    it('ends option test ids with what optionTestIdKey returns when it is set', async () => {
      spectator = createHost(
        `<ix-select
          [formControl]="control"
          [options]="options$"
          [optionTestIdKey]="optionTestIdKey"
        ></ix-select>`,
        {
          hostProps: {
            control: new FormControl(''),
            options$: of([{ label: '01:00 AM', value: '01:00' }]),
            optionTestIdKey: (option: SelectOption) => `${String(option.value)}:00`,
          },
        },
      );
      const select = await TestbedHarnessEnvironment.loader(spectator.fixture).getHarness(IxSelectHarness);
      await (await select.getSelectHarness()).open();

      expect(spectator.query('mat-option:last-of-type', { root: true })).toHaveAttribute('data-test', 'option-01-00-00');
    });

    it('only executes options observable once despite multiple subscriptions', () => {
      // Track how many times the observable source is executed
      let executionCount = 0;
      const options1$ = new Observable<SelectOption[]>((subscriber) => {
        executionCount++;
        subscriber.next([
          { label: 'Option 1', value: '1' },
        ]);
        subscriber.complete();
      });

      spectator = createHost(
        '<ix-select [formControl]="control" [options]="options$"></ix-select>',
        {
          hostProps: {
            control,
            options$: options1$,
          },
        },
      );

      // Despite having two subscriptions (one in component, one in template via async pipe),
      // the observable source should only execute once thanks to shareReplay(1)
      expect(executionCount).toBe(1);

      const options2$ = new Observable<SelectOption[]>((subscriber) => {
        executionCount++;
        subscriber.next([]);
        subscriber.complete();
      });
      spectator.setHostInput('options$', options2$);

      // New observable should execute once
      expect(executionCount).toBe(2);
    });
  });
});
