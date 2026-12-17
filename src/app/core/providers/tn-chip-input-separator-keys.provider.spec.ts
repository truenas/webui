import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TnChipInputComponent, TnChipInputHarness } from '@truenas/ui-components';
import { provideTnChipInputSeparatorKeys } from 'app/core/providers/tn-chip-input-separator-keys.provider';

@Component({
  selector: 'ix-chip-input-separator-host',
  imports: [TnChipInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<tn-chip-input />',
})
class ChipInputHostComponent {}

describe('provideTnChipInputSeparatorKeys', () => {
  let chipInput: TnChipInputHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [ChipInputHostComponent],
      providers: [provideTnChipInputSeparatorKeys()],
    });
    const fixture = TestBed.createComponent(ChipInputHostComponent);
    const loader: HarnessLoader = TestbedHarnessEnvironment.loader(fixture);
    chipInput = await loader.getHarness(TnChipInputHarness);
  });

  it('does not turn text into a chip when a comma is typed', async () => {
    await chipInput.typeText('08:00');
    await chipInput.pressKey(',');

    expect(await chipInput.getChips()).toEqual([]);
  });

  it('keeps a comma inside the value when Enter commits it', async () => {
    await chipInput.addChip('--chmod=D755,F644');

    expect(await chipInput.getChips()).toEqual(['--chmod=D755,F644']);
  });
});
