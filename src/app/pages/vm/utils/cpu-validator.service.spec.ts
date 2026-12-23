import { Injector, runInInjectionContext, signal } from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { FieldTree, form as signalForm } from '@angular/forms/signals';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { lastValueFrom } from 'rxjs';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { CpuValidatorService } from 'app/pages/vm/utils/cpu-validator.service';

describe('CpuValidatorService', () => {
  let spectator: SpectatorService<CpuValidatorService>;
  const createService = createServiceFactory({
    service: CpuValidatorService,
    providers: [
      mockApi([
        mockCall('vm.maximum_supported_vcpus', 7),
      ]),
    ],
  });

  beforeEach(() => {
    spectator = createService();
  });

  describe('createValidator', () => {
    it('loads maximum supported vcpus and creates a validator that returns an error '
      + 'when product of vcpus, cores and threads is greater than the limit', async () => {
      const validator = spectator.service.createValidator();
      const form = new FormGroup({
        vcpus: new FormControl(2),
        cores: new FormControl(2),
        threads: new FormControl(2),
      });

      const result$ = validator(form.controls.vcpus);
      expect(await lastValueFrom(result$)).toEqual({
        invalidCpus: {
          message: 'The product of vCPUs, cores and threads must not exceed 7 on this system.',
        },
      });
      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('vm.maximum_supported_vcpus');
    });

    it('only loads maximum supported vcpus once', () => {
      spectator.service.createValidator();
      spectator.service.createValidator();
      spectator.service.createValidator();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledTimes(1);
    });

    it('returns a validator that does not return an error when product of '
      + 'vcpus, cores and threads is less than or equal to the allowed limit', async () => {
      const validator = spectator.service.createValidator();
      const form = new FormGroup({
        vcpus: new FormControl(1),
        cores: new FormControl(2),
        threads: new FormControl(2),
      });

      const result$ = validator(form.controls.vcpus);
      expect(await lastValueFrom(result$)).toBeNull();
    });
  });

  describe('validateTopology', () => {
    interface Topology { vcpus: number; cores: number; threads: number }

    function buildForm(vcpus: number, cores: number, threads: number): FieldTree<Topology> {
      const model = signal({ vcpus, cores, threads });
      return runInInjectionContext(spectator.inject(Injector), () => signalForm(model, (path) => {
        spectator.service.validateTopology({ vcpus: path.vcpus, cores: path.cores, threads: path.threads });
      }));
    }

    // The maximum is loaded first, so the rule has it by the time the form is built.
    beforeEach(async () => {
      await lastValueFrom(spectator.service.getMaxVcpus());
    });

    it('flags vCPUs, cores and threads when their product is over the limit', () => {
      const cpuForm = buildForm(2, 2, 2);

      const message = 'The product of vCPUs, cores and threads must not exceed 7 on this system.';
      expect(cpuForm.vcpus().errors()).toEqual([expect.objectContaining({ kind: 'invalidCpus', message })]);
      expect(cpuForm.cores().errors()).toEqual([expect.objectContaining({ kind: 'invalidCpus', message })]);
      expect(cpuForm.threads().errors()).toEqual([expect.objectContaining({ kind: 'invalidCpus', message })]);
    });

    it('clears all three once the product is within the limit, whichever field changed', () => {
      const cpuForm = buildForm(2, 2, 2);

      cpuForm.threads().value.set(1);

      expect(cpuForm.vcpus().errors()).toEqual([]);
      expect(cpuForm.cores().errors()).toEqual([]);
      expect(cpuForm.threads().errors()).toEqual([]);
    });
  });
});
