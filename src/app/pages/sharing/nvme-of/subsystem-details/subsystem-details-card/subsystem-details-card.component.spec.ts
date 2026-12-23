import { Clipboard } from '@angular/cdk/clipboard';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { byText } from '@ngneat/spectator';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { of, throwError } from 'rxjs';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ApiErrorName, JsonRpcErrorCode } from 'app/enums/api.enum';
import { NvmeOfSubsystemDetails } from 'app/interfaces/nvme-of.interface';
import { DetailsItemHarness } from 'app/modules/details-table/details-item/details-item.harness';
import { DetailsTableHarness } from 'app/modules/details-table/details-table.harness';
import { EditableHarness } from 'app/modules/forms/editable/editable.harness';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { NvmeOfService } from 'app/pages/sharing/nvme-of/services/nvme-of.service';
import { NvmeOfStore } from 'app/pages/sharing/nvme-of/services/nvme-of.store';
import {
  SubsystemDetailsCardComponent,
} from 'app/pages/sharing/nvme-of/subsystem-details/subsystem-details-card/subsystem-details-card.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { ApiCallError } from 'app/services/errors/error.classes';

describe('SubsystemDetailsCardComponent', () => {
  let spectator: Spectator<SubsystemDetailsCardComponent>;
  let loader: HarnessLoader;
  let details: DetailsTableHarness;

  const getEditable = async (label: string): Promise<EditableHarness> => {
    const item = await loader.getHarness(DetailsItemHarness.with({ label }));
    return item.getHarness(EditableHarness);
  };

  const validationError = (...extra: [string, string][]): ApiCallError => new ApiCallError({
    code: JsonRpcErrorCode.CallError,
    message: 'Validation error',
    data: {
      error: 11,
      errname: ApiErrorName.Validation,
      extra: extra.map(([field, message]) => [field, message, 22]),
      trace: { class: 'ValidationErrors', formatted: '', repr: '' },
      reason: '',
    },
  } as ConstructorParameters<typeof ApiCallError>[0]);

  const subsystem = {
    id: 1,
    name: 'Test Subsystem',
    subnqn: 'nqn.2014-08.org.nvmexpress:uuid:12345678',
  } as NvmeOfSubsystemDetails;

  const createComponent = createComponentFactory({
    component: SubsystemDetailsCardComponent,
    providers: [
      mockApi([
        mockCall('nvmet.subsys.update', null),
      ]),
      mockProvider(Clipboard, {
        copy: jest.fn(() => true),
      }),
      mockProvider(NvmeOfService, {
        updateSubsystem: jest.fn(() => of(undefined)),
      }),
      mockProvider(SnackbarService),
      mockProvider(NvmeOfStore, {
        initialize: jest.fn(),
      }),
      mockAuth(),
    ],
  });

  beforeEach(async () => {
    spectator = createComponent({
      props: {
        subsystem,
      },
    });

    jest.spyOn(spectator.component.nameUpdated, 'emit');

    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    details = await loader.getHarness(DetailsTableHarness);
  });

  it('shows name and NQN', async () => {
    const values = await details.getValues();

    expect(values).toEqual({
      Name: 'Test Subsystem',
      NQN: expect.stringContaining('nqn.2014-08.org.nvmexpress:uuid:12345678'),
    });
  });

  it('updates name when it is edited', async () => {
    // Mock the successful response
    const nvmeOfService = spectator.inject(NvmeOfService);
    const nvmeOfStore = spectator.inject(NvmeOfStore);
    const snackbarService = spectator.inject(SnackbarService);

    await (await getEditable('Name')).setFirstControlValue('Updated Subsystem');
    await spectator.fixture.whenStable();

    expect(nvmeOfService.updateSubsystem).toHaveBeenCalledWith(subsystem, { name: 'Updated Subsystem' });
    expect(nvmeOfStore.initialize).toHaveBeenCalled();
    expect(spectator.component.nameUpdated.emit).not.toHaveBeenCalled();
    expect(snackbarService.success).toHaveBeenCalled();
  });

  it('updates NQN when it is edited', async () => {
    // Mock the successful response
    const nvmeOfService = spectator.inject(NvmeOfService);
    const nvmeOfStore = spectator.inject(NvmeOfStore);
    const snackbarService = spectator.inject(SnackbarService);

    await (await getEditable('NQN')).setFirstControlValue('nqn.2014-08.org.nvmexpress:uuid:11111111');
    await spectator.fixture.whenStable();

    expect(nvmeOfService.updateSubsystem).toHaveBeenCalledWith(subsystem, { subnqn: 'nqn.2014-08.org.nvmexpress:uuid:11111111' });
    expect(nvmeOfStore.initialize).toHaveBeenCalled();
    expect(snackbarService.success).toHaveBeenCalled();
  });

  // The value is saved when the editable closes, so a refusal arrives with it closed: it has to reopen
  // for the user to see the refused field and fix it.
  it('reopens a field the server refused, with the verdict on it', async () => {
    jest.spyOn(spectator.inject(NvmeOfService), 'updateSubsystem').mockReturnValue(
      throwError(() => validationError(['nvmet_subsys_update.name', 'Subsystem with this name already exists.'])),
    );

    const editable = await getEditable('Name');
    await editable.setFirstControlValue('Taken Name');
    await spectator.fixture.whenStable();

    expect(await editable.isOpen()).toBe(true);
    // The input inside the editable shows no error text, so the message is in the error modal.
    expect(spectator.inject(ErrorHandlerService).showErrorModal).toHaveBeenCalled();
    // eslint-disable-next-line @typescript-eslint/dot-notation
    expect(spectator.component['form'].name().errors().map((error) => error.message))
      .toEqual(['Subsystem with this name already exists.']);
    expect(spectator.inject(NvmeOfStore).initialize).not.toHaveBeenCalled();
  });

  it('copies NQN to clipboard when copy is pressed', () => {
    spectator.click(byText('Copy'));

    expect(spectator.inject(Clipboard).copy).toHaveBeenCalledWith('nqn.2014-08.org.nvmexpress:uuid:12345678');
  });
});
