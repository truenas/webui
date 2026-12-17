import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal } from '@angular/core';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnRadioHarness, TnStepperComponent } from '@truenas/ui-components';
import { Subject } from 'rxjs';
import { Enclosure } from 'app/interfaces/enclosure.interface';
import { getSelectByLabel } from 'app/pages/storage/modules/pool-manager/components/pool-manager/tests/select-field.harness';
import { DispersalStrategy, EnclosureWizardStepComponent } from 'app/pages/storage/modules/pool-manager/components/pool-manager-wizard/steps/2-enclosure-wizard-step/enclosure-wizard-step.component';
import { PoolManagerStore } from 'app/pages/storage/modules/pool-manager/store/pool-manager.store';

describe('EnclosureWizardStepComponent', () => {
  let spectator: Spectator<EnclosureWizardStepComponent>;
  let loader: HarnessLoader;

  const startOver$ = new Subject<void>();

  const createComponent = createComponentFactory({
    component: EnclosureWizardStepComponent,
    providers: [
      mockProvider(TnStepperComponent),
      mockProvider(PoolManagerStore, {
        startOver$,
        enclosures: signal([{
          label: 'Fake enclosure',
          id: 'id55',
        } as Enclosure]),
        setEnclosureOptions: jest.fn(),
      }),
    ],
  });

  beforeEach(() => {
    spectator = createComponent({
      props: {
        isStepActive: true,
      },
    });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('updates store once Maximize group option is selected', async () => {
    spectator.component.form.dispersalStrategy().value.set(DispersalStrategy.Maximize);
    await spectator.fixture.whenStable();

    expect(spectator.inject(PoolManagerStore).setEnclosureOptions).toHaveBeenCalledWith({
      limitToSingleEnclosure: null,
      maximizeEnclosureDispersal: true,
      dispersalStrategy: DispersalStrategy.Maximize,
    });
  });

  it('updates store once None group option is selected', async () => {
    spectator.component.form.dispersalStrategy().value.set(DispersalStrategy.LimitToSingle);
    await spectator.fixture.whenStable();
    spectator.component.form.dispersalStrategy().value.set(DispersalStrategy.None);
    await spectator.fixture.whenStable();

    expect(spectator.inject(PoolManagerStore).setEnclosureOptions).toHaveBeenCalledWith({
      limitToSingleEnclosure: null,
      maximizeEnclosureDispersal: false,
      dispersalStrategy: DispersalStrategy.None,
    });
  });

  it('shows Enclosure dropdown once Limit to single group option is selected and updates store', async () => {
    const limitRadio = await loader.getHarness(
      TnRadioHarness.with({ label: 'Limit Pool To A Single Enclosure' }),
    );
    await limitRadio.check();

    const enclosureInput = await getSelectByLabel(loader, 'Enclosure');

    expect(await enclosureInput.getOptions()).toEqual(['Fake enclosure']);
    await enclosureInput.selectOption('Fake enclosure');

    expect(spectator.inject(PoolManagerStore).setEnclosureOptions).toHaveBeenCalledWith({
      limitToSingleEnclosure: 'id55',
      maximizeEnclosureDispersal: false,
      dispersalStrategy: DispersalStrategy.LimitToSingle,
    });
  });

  it('drops the picked enclosure when another dispersal strategy is chosen', async () => {
    await (await loader.getHarness(TnRadioHarness.with({ label: 'Limit Pool To A Single Enclosure' }))).check();
    await (await getSelectByLabel(loader, 'Enclosure')).selectOption('Fake enclosure');

    await (await loader.getHarness(TnRadioHarness.with({ label: 'Maximize Enclosure Dispersal' }))).check();

    expect(spectator.component.form().value()).toStrictEqual({
      dispersalStrategy: DispersalStrategy.Maximize,
      limitToEnclosure: null,
    });
    expect(spectator.inject(PoolManagerStore).setEnclosureOptions).toHaveBeenLastCalledWith({
      limitToSingleEnclosure: null,
      maximizeEnclosureDispersal: true,
      dispersalStrategy: DispersalStrategy.Maximize,
    });
  });

  it('resets form if Start Over confirmed', async () => {
    const form = spectator.component.form;

    // Picked through the UI rather than patched: only a user-originated change leaves the other
    // radios' `checked` state stale, which is what the reset has to recover from.
    const maximizeRadio = await loader.getHarness(
      TnRadioHarness.with({ label: 'Maximize Enclosure Dispersal' }),
    );
    await maximizeRadio.check();

    expect(form().value()).toStrictEqual({ dispersalStrategy: DispersalStrategy.Maximize, limitToEnclosure: null });

    const store = spectator.inject(PoolManagerStore);
    store.startOver$.next();
    await spectator.fixture.whenStable();

    expect(form().value()).toStrictEqual({ dispersalStrategy: DispersalStrategy.None, limitToEnclosure: null });

    const noneRadio = await loader.getHarness(
      TnRadioHarness.with({ label: 'No Enclosure Dispersal Strategy' }),
    );
    expect(await noneRadio.isChecked()).toBe(true);
    expect(await maximizeRadio.isChecked()).toBe(false);
  });
});
