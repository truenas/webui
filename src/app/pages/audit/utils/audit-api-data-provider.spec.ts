import { of } from 'rxjs';
import { AuditService } from 'app/enums/audit.enum';
import { ControllerType } from 'app/enums/controller-type.enum';
import { ApiService } from 'app/modules/websocket/api.service';
import { AuditApiDataProvider } from 'app/pages/audit/utils/audit-api-data-provider';

describe('AuditApiDataProvider', () => {
  let dataProvider: AuditApiDataProvider;
  let api: { call: jest.Mock };

  beforeEach(() => {
    api = { call: jest.fn(() => of([])) };
    dataProvider = new AuditApiDataProvider(api as unknown as ApiService);
  });

  describe('row count', () => {
    // 938 rows on page 1 of 50: not the last page, so the provider may reuse the count.
    beforeEach(() => {
      api.call.mockReturnValueOnce(of(938));
      api.call.mockReturnValueOnce(of([]));
      dataProvider.setParams([[]]);
      dataProvider.setPagination({ pageNumber: 1, pageSize: 50 }, true);
      dataProvider.load();
      api.call.mockClear();
    });

    function countCalls(): unknown[][] {
      return api.call.mock.calls.filter(([, [params]]) => {
        return (params as { 'query-options': { count?: boolean } })['query-options'].count;
      });
    }

    it('reuses the count when nothing that scopes it changed', () => {
      dataProvider.load();

      expect(countCalls()).toHaveLength(0);
    });

    it('counts again after the service changes', () => {
      api.call.mockReturnValueOnce(of(0));
      dataProvider.service = AuditService.Smb;
      dataProvider.load();

      expect(countCalls()).toEqual([['audit.query', [{
        'query-filters': [],
        'query-options': { count: true },
        services: [AuditService.Smb],
      }]]]);
      expect(dataProvider.totalRows).toBe(0);
    });

    it('counts again after the controller changes', () => {
      api.call.mockReturnValueOnce(of(12));
      dataProvider.isHaLicensed = true;
      dataProvider.selectedControllerType = ControllerType.Standby;
      dataProvider.load();

      expect(countCalls()).toEqual([['audit.query', [{
        'query-filters': [],
        'query-options': { count: true },
        services: [AuditService.Middleware],
        remote_controller: true,
      }]]]);
      expect(dataProvider.totalRows).toBe(12);
    });
  });
});
