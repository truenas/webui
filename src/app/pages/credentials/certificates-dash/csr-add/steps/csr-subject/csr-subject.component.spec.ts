import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnChipInputHarness, TnStepperComponent } from '@truenas/ui-components';
import { of } from 'rxjs';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  CsrSubjectComponent,
} from 'app/pages/credentials/certificates-dash/csr-add/steps/csr-subject/csr-subject.component';
import { SystemGeneralService } from 'app/services/system-general.service';

describe('CsrSubjectComponent', () => {
  let spectator: Spectator<CsrSubjectComponent>;
  let loader: HarnessLoader;

  const createComponent = createComponentFactory({
    component: CsrSubjectComponent,
    providers: [
      mockProvider(TnStepperComponent),
      mockProvider(SystemGeneralService, {
        getCertificateCountryChoices: () => of({
          CA: 'Canada',
          US: 'United States',
        }),
      }),
    ],
  });

  const labels: Record<string, string> = {
    country: 'Country',
    state: 'State',
    city: 'Locality',
    organization: 'Organization',
    organizational_unit: 'Organizational Unit',
    email: 'Email',
    common: 'Common Name',
  };

  async function setText(values: Record<string, string>): Promise<void> {
    for (const [name, value] of Object.entries(values)) {
      await (await loader.getHarness(TnFormControlHarness.with({ label: labels[name] }))).setValue(value);
    }
  }

  beforeEach(async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    await setText({ country: 'United States' });

    const sanChips = await loader.getHarness(TnChipInputHarness);
    await sanChips.addChip('jobs.umbrella.com');
    await sanChips.addChip('security.umbrella.com');

    await setText({
      state: 'Pennsylvania',
      city: 'Racoon City',
      organization: 'Umbrella Corp',
      organizational_unit: 'Virus Research Dept',
      email: 'no-reply@umbrella.com',
      common: 'virus.umbrella.com',
    });
  });

  it('returns subject fields when getPayload() is called', () => {
    expect(spectator.component.getPayload()).toEqual({
      country: 'US',
      state: 'Pennsylvania',
      city: 'Racoon City',
      organization: 'Umbrella Corp',
      organizational_unit: 'Virus Research Dept',
      email: 'no-reply@umbrella.com',
      common: 'virus.umbrella.com',
      san: ['jobs.umbrella.com', 'security.umbrella.com'],
    });
  });

  it('is complete only with a valid email and at least one SAN', async () => {
    expect(spectator.component.completed()).toBe(true);

    await setText({ email: 'not-an-email' });
    expect(spectator.component.completed()).toBe(false);

    await setText({ email: 'no-reply@umbrella.com' });
    const sanChips = await loader.getHarness(TnChipInputHarness);
    await sanChips.removeChip('jobs.umbrella.com');
    await sanChips.removeChip('security.umbrella.com');
    expect(spectator.component.completed()).toBe(false);
  });

  describe('getSummary', () => {
    it('returns a summary of fields when all fields are set', () => {
      expect(spectator.component.getSummary()).toEqual([
        {
          label: 'SAN',
          value: 'jobs.umbrella.com, security.umbrella.com',
        },
        {
          label: 'Common Name',
          value: 'virus.umbrella.com',
        },
        {
          label: 'Email',
          value: 'no-reply@umbrella.com',
        },
        {
          label: 'Subject',
          value: 'Virus Research Dept, Umbrella Corp, Racoon City, Pennsylvania, US',
        },
      ]);
    });

    it('skips some of the fields when they are missing', async () => {
      await setText({
        organizational_unit: '',
        common: '',
      });

      expect(spectator.component.getSummary()).toEqual([
        {
          label: 'SAN',
          value: 'jobs.umbrella.com, security.umbrella.com',
        },
        {
          label: 'Email',
          value: 'no-reply@umbrella.com',
        },
        {
          label: 'Subject',
          value: 'Umbrella Corp, Racoon City, Pennsylvania, US',
        },
      ]);
    });
  });
});
