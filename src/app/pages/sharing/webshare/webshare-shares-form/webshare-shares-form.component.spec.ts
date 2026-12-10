import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { FieldTree } from '@angular/forms/signals';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { TranslateService } from '@ngx-translate/core';
import { TnInputHarness } from '@truenas/ui-components';
import { of, throwError } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { WebShare } from 'app/interfaces/webshare-config.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { WebShareValidatorService } from 'app/pages/sharing/webshare/webshare-validator.service';
import { WebShareFormData, WebShareSharesFormComponent } from './webshare-shares-form.component';

describe('WebShareSharesFormComponent', () => {
  let spectator: Spectator<WebShareSharesFormComponent>;
  let loader: HarnessLoader;
  let api: ApiService;

  beforeEach(() => {
    // Suppress benign warnings: the <ix-form> wrapper's
    // dev-mode advisory, and Angular's HTML-sanitizer notice for the home-share tooltip.
    jest.spyOn(console, 'warn').mockImplementation();
  });

  afterAll(() => {
    jest.restoreAllMocks();
  });

  const mockWebShares: WebShare[] = [
    { id: 1, name: 'documents', path: '/mnt/tank/documents' },
    { id: 2, name: 'media', path: '/mnt/tank/media' },
    {
      id: 3, name: 'home', path: '/mnt/tank/home', is_home_base: true,
    },
  ];

  // Name is the form's only `tn-input`; the path is a `tn-file-picker`.
  const getNameInput = (): Promise<TnInputHarness> => loader.getHarness(TnInputHarness);

  const hasError = (field: FieldTree<unknown>, kind: string): boolean => {
    return field().errors().some((error) => error.kind === kind);
  };

  const createComponent = createComponentFactory({
    component: WebShareSharesFormComponent,
    providers: [
      WebShareValidatorService,
      mockAuth(),
      mockApi([
        mockCall('sharing.webshare.path_compatibility_checks', {}),
        mockQuery('sharing.webshare.query', mockWebShares as WebUiQueryEntity<'sharing.webshare.query'>[]),
        mockCall('sharing.webshare.create', mockWebShares[0] as WebUiQueryEntity<'sharing.webshare.query'>),
        mockCall('sharing.webshare.update', mockWebShares[0] as WebUiQueryEntity<'sharing.webshare.query'>),
        mockCall('filesystem.stat', null),
      ]),
      // Mocks the services `<ix-form>` injects, and zeroes the min-feedback hold so a
      // successful close stays synchronous.
      ...ixFormTestingProviders(),
      mockProvider(DialogService),
      mockProvider(TranslateService, {
        instant: jest.fn((key: string) => key),
        get: jest.fn((key: string) => of(key)),
        stream: jest.fn((key: string) => of(key)),
        onLangChange: of({ lang: 'en' }),
        onTranslationChange: of({}),
        onDefaultLangChange: of({}),
      }),
      provideMockStore({
        selectors: [],
      }),
    ],
  });

  describe('Add new WebShare', () => {
    beforeEach(() => {
      spectator = createComponent({
        props: {
          webShareData: {
            isNew: true,
            name: '',
            path: '',
          } as WebShareFormData,
        },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      api = spectator.inject(ApiService);
      spectator.detectChanges();
    });

    it('should initialize form with default values for new share', () => {
      const form = spectator.component.form;
      expect(form().value()).toEqual({
        name: '',
        path: '',
        is_home_base: false,
      });
      expect(form.name().disabled()).toBe(false);
    });

    it('should validate required fields', () => {
      const form = spectator.component.form;
      form.name().value.set('');
      form.path().value.set('');
      form.name().markAsTouched();
      form.path().markAsTouched();

      expect(hasError(form.name, 'required')).toBe(true);
      expect(hasError(form.path, 'required')).toBe(true);
    });

    it('should validate name pattern', () => {
      const form = spectator.component.form;
      form.name().value.set('invalid name!');
      expect(hasError(form.name, 'pattern')).toBe(true);

      form.name().value.set('valid_name');
      expect(hasError(form.name, 'pattern')).toBe(false);
    });

    it('should create new WebShare on submit', async () => {
      const closed = jest.fn();
      spectator.component.closed.subscribe(closed);

      await (await getNameInput()).setValue('new_share');
      const form = spectator.component.form;
      form.path().value.set('/mnt/tank/new_share');
      await spectator.fixture.whenStable();
      spectator.detectChanges();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.webshare.create', [{
        name: 'new_share',
        path: '/mnt/tank/new_share',
        is_home_base: false,
      }, { force_path_conflicts: false }]);

      // The form declares no `closeWith`, so the panel host is handed a plain "saved".
      expect(closed).toHaveBeenCalledWith(true);
    });
  });

  describe('Edit existing WebShare', () => {
    const editData: WebShareFormData = {
      id: 1,
      isNew: false,
      name: 'documents',
      path: '/mnt/tank/documents',
      isHomeBase: false,
    };

    beforeEach(() => {
      spectator = createComponent({
        props: {
          webShareData: editData,
        },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      api = spectator.inject(ApiService);
      spectator.detectChanges();
    });

    it('should populate form with existing share data', () => {
      const form = spectator.component.form;
      expect(form().value()).toEqual({
        name: 'documents',
        path: '/mnt/tank/documents',
        is_home_base: false,
      });
    });

    it('should allow editing name field when editing', () => {
      expect(spectator.component.form.name().disabled()).toBe(false);
    });

    it('should update existing WebShare on submit', async () => {
      const form = spectator.component.form;
      form.path().value.set('/mnt/tank/docs');
      await spectator.fixture.whenStable();
      spectator.detectChanges();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.webshare.update', [1, {
        name: 'documents',
        path: '/mnt/tank/docs',
        is_home_base: false,
      }, { force_path_conflicts: false }]);
    });

    it('should allow updating the name when editing', async () => {
      const form = spectator.component.form;
      await (await getNameInput()).setValue('updated_documents');
      form.path().value.set('/mnt/tank/docs');
      await spectator.fixture.whenStable();
      spectator.detectChanges();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.webshare.update', [1, {
        name: 'updated_documents',
        path: '/mnt/tank/docs',
        is_home_base: false,
      }, { force_path_conflicts: false }]);
    });

    it('should disable home share checkbox when another share is already home', async () => {
      const form = spectator.component.form;
      await spectator.fixture.whenStable();
      spectator.detectChanges();

      // The checkbox should be disabled because 'home' share already has is_home_base enabled
      expect(form.is_home_base().disabled()).toBe(true);
    });

    it('should prevent renaming to an existing share name', async () => {
      const form = spectator.component.form;
      // Try to rename to 'media' which already exists
      form.name().value.set('media');
      form.name().markAsTouched();
      spectator.detectChanges();

      await spectator.fixture.whenStable();

      // The form should be invalid due to name conflict
      expect(hasError(form.name, 'nameExists')).toBe(true);
    });
  });

  describe('Edit existing home share', () => {
    const homeShareEditData: WebShareFormData = {
      id: 3,
      isNew: false,
      name: 'home',
      path: '/mnt/tank/home',
      isHomeBase: true,
    };

    beforeEach(() => {
      spectator = createComponent({
        props: {
          webShareData: homeShareEditData,
        },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      api = spectator.inject(ApiService);
      spectator.detectChanges();
    });

    it('should allow editing the existing home share while keeping it as home', async () => {
      const form = spectator.component.form;
      await spectator.fixture.whenStable();

      // The checkbox should be enabled because we're editing the share that is already home
      expect(form.is_home_base().value()).toBe(true);
      expect(form.is_home_base().disabled()).toBe(false);

      // Update path and submit
      form.path().value.set('/mnt/tank/new_home');
      await spectator.fixture.whenStable();
      spectator.detectChanges();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.webshare.update', [3, {
        name: 'home',
        path: '/mnt/tank/new_home',
        is_home_base: true,
      }, { force_path_conflicts: false }]);
    });
  });

  describe('Path auto-population', () => {
    beforeEach(() => {
      spectator = createComponent({
        props: {
          webShareData: {
            isNew: true,
            name: '',
            path: '',
          } as WebShareFormData,
        },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      spectator.detectChanges();
    });

    it('should auto-populate name from path when name is empty', () => {
      const form = spectator.component.form;

      // Simulate path change
      form.path().value.set('/mnt/tank/my_share');
      spectator.detectChanges();

      expect(form.name().value()).toBe('my_share');
    });

    it('should not auto-populate name if already filled', () => {
      const form = spectator.component.form;

      form.name().value.set('custom_name');
      form.path().value.set('/mnt/tank/my_share');
      spectator.detectChanges();

      expect(form.name().value()).toBe('custom_name');
    });
  });

  describe('Error handling', () => {
    it('should handle error when loading WebShares fails', () => {
      spectator = createComponent({
        detectChanges: false,
        props: {
          webShareData: {
            isNew: true,
            name: '',
            path: '',
          } as WebShareFormData,
        },
      });
      jest.spyOn(spectator.inject(ApiService), 'query').mockReturnValue(
        throwError(() => new Error('Failed to load shares')),
      );

      const closedSpy = jest.fn();
      spectator.component.closed.subscribe(closedSpy);

      const dialogService = spectator.inject(DialogService);
      jest.spyOn(dialogService, 'error');

      spectator.detectChanges();

      expect(dialogService.error).toHaveBeenCalledWith({
        title: 'Error Loading WebShares',
        message: 'Could not retrieve existing WebShare configurations. Please check your connection and try again.',
        stackTrace: 'Failed to load shares',
      });
      expect(closedSpy).toHaveBeenCalledWith(false);
    });

    it('should handle update API errors gracefully', async () => {
      spectator = createComponent({
        props: {
          webShareData: {
            id: 1,
            isNew: false,
            name: 'documents',
            path: '/mnt/tank/documents',
          } as WebShareFormData,
        },
      });
      spectator.inject(MockApiService).mockCallError('sharing.webshare.update');
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);

      const handleErrorSpy = jest.spyOn(spectator.inject(SignalFormErrors, true), 'handleValidationErrors');
      spectator.detectChanges();

      const form = spectator.component.form;
      form.path().value.set('/mnt/tank/docs_updated');
      await spectator.fixture.whenStable();
      spectator.detectChanges();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(handleErrorSpy).toHaveBeenCalled();
    });
  });

  describe('Pre-filled data', () => {
    it('should initialize with pre-filled path when creating from dataset', () => {
      spectator = createComponent({
        props: {
          webShareData: {
            isNew: true,
            name: '',
            path: '/mnt/tank/predefined',
          } as WebShareFormData,
        },
      });
      spectator.detectChanges();

      const form = spectator.component.form;
      expect(form.path().value()).toBe('/mnt/tank/predefined');
      expect(form.name().value()).toBe('');
    });

    it('should initialize with both name and path pre-filled', () => {
      spectator = createComponent({
        props: {
          webShareData: {
            isNew: true,
            name: 'prefilled_name',
            path: '/mnt/tank/prefilled',
          } as WebShareFormData,
        },
      });
      spectator.detectChanges();

      const form = spectator.component.form;
      expect(form.name().value()).toBe('prefilled_name');
      expect(form.path().value()).toBe('/mnt/tank/prefilled');
    });
  });
});
