import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import {
  ChangeDetectionStrategy, Component, input, signal,
} from '@angular/core';
import { form } from '@angular/forms/signals';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { provideTnFormFieldErrors } from 'app/core/providers/tn-form-field-errors.provider';
import { mockApi, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { NewOrExisting } from 'app/enums/new-or-existing.enum';
import { FibreChannelHost } from 'app/interfaces/fibre-channel.interface';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  FcPortItemControlsComponent, FcPortRow, fcPortRowSchema, fcPortRowValue, newFcPortRow,
} from './fc-port-item-controls.component';

/** Owns the row's model and rules, as the target form does for each of its `fcPorts`. */
@Component({
  selector: 'ix-test-fc-port-host',
  // eslint-disable-next-line @angular-eslint/component-max-inline-declarations
  template: `
    <ix-fc-port-item-controls
      [row]="form"
      [index]="0"
      [isEdit]="isEdit()"
      [currentPort]="currentPort()"
      [usedPhysicalPorts]="usedPhysicalPorts()"
      [availablePorts]="availablePorts()"
    ></ix-fc-port-item-controls>
  `,
  imports: [FcPortItemControlsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestHostComponent {
  readonly isEdit = input(false);
  readonly currentPort = input<string | null>(null);
  readonly usedPhysicalPorts = input<string[]>([]);
  readonly availablePorts = input<string[]>(['fc0', 'fc1', 'fc2']);

  readonly model = signal<FcPortRow>(newFcPortRow());
  readonly form = form(this.model, fcPortRowSchema);
}

describe('FcPortItemControlsComponent', () => {
  let spectator: Spectator<TestHostComponent>;
  let loader: HarnessLoader;

  const mockHosts = [
    { id: 1, alias: 'fc', npiv: 1 },
    { id: 2, alias: 'fc1', npiv: 0 },
  ] as FibreChannelHost[];

  const createHost = createComponentFactory({
    component: TestHostComponent,
    providers: [
      provideTnFormFieldErrors(),
      mockApi([
        mockQuery('fc.fc_host.query', mockHosts),
      ]),
    ],
  });

  const setUp = (props: Partial<{
    isEdit: boolean;
    currentPort: string | null;
    usedPhysicalPorts: string[];
    availablePorts: string[];
  }> = {}, row: FcPortRow = newFcPortRow()): void => {
    spectator = createHost({ detectChanges: false });
    Object.entries(props).forEach(([key, value]) => spectator.fixture.componentRef.setInput(key, value));
    spectator.component.model.set(row);
    spectator.detectChanges();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  };

  const getField = (label: string): Promise<TnFormControlHarness | null> => {
    return loader.getHarnessOrNull(TnFormControlHarness.with({ label }));
  };

  const pickMode = async (label: string): Promise<void> => {
    await (await getField('Port Mode'))!.setValue(label);
    await spectator.fixture.whenStable();
  };

  describe('existing port mode', () => {
    beforeEach(() => setUp());

    it('defaults to an existing port and shows only its selector', async () => {
      expect(await (await getField('Port Mode'))!.getValue()).toBe('Use existing port');
      expect(await getField('Existing Port')).not.toBeNull();
      expect(await getField('Choose Host for New Virtual Port')).toBeNull();
    });

    it('requires a port until one is picked', async () => {
      expect(spectator.component.form().valid()).toBe(false);

      await (await getField('Existing Port'))!.setValue('fc1');

      expect(spectator.component.model().port).toBe('fc1');
      expect(spectator.component.form().valid()).toBe(true);
      expect(fcPortRowValue(spectator.component.model())).toEqual({ port: 'fc1', host_id: null });
    });
  });

  describe('new virtual port mode', () => {
    beforeEach(() => setUp());

    it('shows the host selector with one option per host, named by its next virtual port', async () => {
      await pickMode('Create new virtual port');

      expect(await getField('Existing Port')).toBeNull();
      const hostSelect = await getField('Choose Host for New Virtual Port');
      expect(await hostSelect!.getSelectOptions()).toEqual(['fc/2', 'fc1/1']);
    });

    it('requires a host, and sends it instead of the port picked before', async () => {
      await (await getField('Existing Port'))!.setValue('fc0');
      await pickMode('Create new virtual port');

      expect(spectator.component.form().valid()).toBe(false);

      await (await getField('Choose Host for New Virtual Port'))!.setValue('fc1/1');

      expect(spectator.component.form().valid()).toBe(true);
      expect(fcPortRowValue(spectator.component.model())).toEqual({ port: null, host_id: 2 });
    });

    it('goes back to the port selector when existing port mode is picked again', async () => {
      await pickMode('Create new virtual port');
      await pickMode('Use existing port');

      expect(await getField('Existing Port')).not.toBeNull();
      expect(await getField('Choose Host for New Virtual Port')).toBeNull();
      expect(spectator.component.model().mode).toBe(NewOrExisting.Existing);
    });
  });

  describe('port options', () => {
    it('leaves out ports on a physical port another row already uses', async () => {
      setUp({ availablePorts: ['fc0', 'fc0/1', 'fc1', 'fc1/1'], usedPhysicalPorts: ['fc0'] });

      expect(await (await getField('Existing Port'))!.getSelectOptions()).toEqual(['fc1', 'fc1/1']);
    });

    it('keeps offering the edited row\'s own port even when it is filtered out', async () => {
      setUp(
        {
          isEdit: true, currentPort: 'fc0', availablePorts: ['fc0', 'fc1'], usedPhysicalPorts: ['fc0'],
        },
        newFcPortRow('fc0'),
      );

      const portSelect = await getField('Existing Port');
      expect(await portSelect!.getSelectOptions()).toEqual(['fc0', 'fc1']);
      expect(await portSelect!.getValue()).toBe('fc0');
    });

    it('follows changes to the available and used ports', async () => {
      setUp();
      spectator.fixture.componentRef.setInput('availablePorts', ['fc3', 'fc4']);
      spectator.fixture.componentRef.setInput('usedPhysicalPorts', ['fc3']);
      spectator.detectChanges();

      expect(await (await getField('Existing Port'))!.getSelectOptions()).toEqual(['fc4']);
    });
  });
});
