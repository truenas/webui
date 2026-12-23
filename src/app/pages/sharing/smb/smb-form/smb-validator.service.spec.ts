import { ValidationErrors } from '@angular/forms';
import { createServiceFactory, mockProvider, SpectatorService } from '@ngneat/spectator/jest';
import { of, throwError } from 'rxjs';
import { JsonRpcError } from 'app/interfaces/api-message.interface';
import { ApiService } from 'app/modules/websocket/api.service';
import { SmbValidationService } from 'app/pages/sharing/smb/smb-form/smb-validator.service';
import { ApiCallError } from 'app/services/errors/error.classes';

describe('SmbValidationService', () => {
  let spectator: SpectatorService<SmbValidationService>;
  const createService = createServiceFactory({
    service: SmbValidationService,
    providers: [mockProvider(ApiService)],
  });

  beforeEach(() => {
    spectator = createService();
  });

  function refuseWith(reason: string): void {
    jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(
      throwError(() => new ApiCallError({ data: { reason } } as JsonRpcError)),
    );
  }

  /** The error the share-name check gives a name; the API mocks answer synchronously. */
  function validate(name: string): ValidationErrors | null | undefined {
    let result: ValidationErrors | null | undefined;
    spectator.service.checkName(name).subscribe((errors) => {
      result = errors;
    });
    return result;
  }

  it('accepts a name the appliance has nothing to say about', () => {
    jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(of(null));

    expect(validate('share')).toBeNull();
  });

  it('says a name is taken', () => {
    refuseWith('[EEXIST] sharing.smb.share_precheck.name: Share with this name already exists.');

    expect(validate('taken')).toEqual({
      customValidator: { message: 'Share with this name already exists' },
    });
  });

  it('names the invalid characters, however middleware capitalises the sentence', () => {
    refuseWith(
      '[EINVAL] smb_share_precheck.name: Value error, bad/name: share name contains the following invalid characters: /',
    );

    expect(validate('bad/name')).toEqual({
      customValidator: { message: 'Share name contains the following invalid characters: /' },
    });
  });

  it('passes on a refusal it does not recognise as middleware worded it', () => {
    refuseWith('[EINVAL] sharing.smb.share_precheck.name: Something else entirely');

    expect(validate('odd')).toEqual({
      customValidator: { message: '[EINVAL] sharing.smb.share_precheck.name: Something else entirely' },
    });
  });
});
