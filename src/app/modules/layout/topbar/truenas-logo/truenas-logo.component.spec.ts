import { BreakpointObserver } from '@angular/cdk/layout';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import {
  byRole, createComponentFactory, mockProvider, Spectator,
} from '@ngneat/spectator/jest';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { TnIconHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { HardwareType } from 'app/enums/hardware-type.enum';
import { LicenseType } from 'app/enums/license-type.enum';
import { TruenasLogoComponent } from 'app/modules/layout/topbar/truenas-logo/truenas-logo.component';
import { ThemeService } from 'app/modules/theme/theme.service';
import { SystemInfoState } from 'app/store/system-info/system-info.reducer';
import { selectSystemInfoState } from 'app/store/system-info/system-info.selectors';

describe('TruenasLogoComponent', () => {
  let spectator: Spectator<TruenasLogoComponent>;
  let loader: HarnessLoader;
  let icons: TnIconHarness[];

  const createComponent = createComponentFactory({
    component: TruenasLogoComponent,
    providers: [
      mockProvider(ThemeService, {
        activeTheme$: of('ix-dark'),
      }),
      mockProvider(BreakpointObserver, {
        observe: () => of({
          matches: false,
        }),
      }),
      provideMockStore({
        selectors: [{
          selector: selectSystemInfoState,
          value: {
            entitlementFacts: { hardware_type: HardwareType.Community, license_type: null },
          } as SystemInfoState,
        }],
      }),
    ],
  });

  beforeEach(async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    icons = await loader.getAllHarnesses(TnIconHarness);
  });

  it('community-edition: shows a logotype', async () => {
    const [mark, text] = icons;
    expect(await mark.getName()).toBe('app-truenas-logo-mark-color');
    expect(await text.getName()).toBe('app-truenas-logo-type-color');
  });

  it('community-edition: shows full logo in color', async () => {
    spectator.setInput('fullSize', true);
    icons = await loader.getAllHarnesses(TnIconHarness);
    expect(await icons[0].getName()).toBe('app-truenas-logo-ce-color');
  });

  it('community-edition: shows full logo in white', async () => {
    spectator.setInput('fullSize', true);
    spectator.setInput('color', 'white');
    icons = await loader.getAllHarnesses(TnIconHarness);
    expect(await icons[0].getName()).toBe('app-truenas-logo-ce');
  });

  it('enterprise: shows a logotype', async () => {
    const store$ = spectator.inject(MockStore);
    store$.overrideSelector(selectSystemInfoState, {
      entitlementFacts: { hardware_type: HardwareType.Truenas, license_type: LicenseType.EnterpriseSingle },
    });
    store$.refreshState();

    const [mark, text] = icons;
    expect(await mark.getName()).toBe('app-truenas-logo-mark-color');
    expect(await text.getName()).toBe('app-truenas-logo-type-color');
  });

  it('enterprise: shows full logo in color', async () => {
    const store$ = spectator.inject(MockStore);
    store$.overrideSelector(selectSystemInfoState, {
      entitlementFacts: { hardware_type: HardwareType.Truenas, license_type: LicenseType.EnterpriseSingle },
    });
    store$.refreshState();
    spectator.setInput('fullSize', true);
    icons = await loader.getAllHarnesses(TnIconHarness);

    expect(await icons[0].getName()).toBe('app-truenas-logo-enterprise-color');
  });

  it('enterprise: shows full logo in white', async () => {
    const store$ = spectator.inject(MockStore);
    store$.overrideSelector(selectSystemInfoState, {
      entitlementFacts: { hardware_type: HardwareType.Truenas, license_type: LicenseType.EnterpriseSingle },
    });
    store$.refreshState();
    spectator.setInput('fullSize', true);
    spectator.setInput('color', 'white');
    icons = await loader.getAllHarnesses(TnIconHarness);

    expect(await icons[0].getName()).toBe('app-truenas-logo-enterprise');
  });

  it('commercial: shows the plain full logo, without an edition name', async () => {
    const store$ = spectator.inject(MockStore);
    store$.overrideSelector(selectSystemInfoState, {
      entitlementFacts: { hardware_type: HardwareType.Community, license_type: LicenseType.Commercial },
    });
    store$.refreshState();
    spectator.setInput('fullSize', true);
    icons = await loader.getAllHarnesses(TnIconHarness);

    expect(await icons[0].getName()).toBe('app-truenas-logo');
  });

  it('checks white color', async () => {
    spectator.setInput('color', 'white');
    const [mark, text] = icons;
    expect(icons).toHaveLength(2);
    expect(await mark.getName()).toBe('app-truenas-logo-mark');
    expect(await text.getName()).toBe('app-truenas-logo-type');
  });

  it('names the link TrueNAS and hides its icons from screen readers', () => {
    expect(spectator.query(byRole('link', { name: 'TrueNAS' }))).toExist();
    spectator.queryAll('tn-icon').forEach((icon) => {
      expect(icon).toHaveAttribute('aria-hidden', 'true');
    });
  });

  it('checks when logo text is hidden', async () => {
    spectator.setInput('hideText', true);
    icons = await loader.getAllHarnesses(TnIconHarness);
    expect(icons).toHaveLength(1);
    expect(await icons[0].getName()).toBe('app-truenas-logo-mark-color');
  });
});
