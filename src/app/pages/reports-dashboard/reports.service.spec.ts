import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { firstValueFrom } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { ReportingGraphName } from 'app/enums/reporting.enum';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { ReportType } from 'app/pages/reports-dashboard/interfaces/report-tab.interface';
import { Report } from 'app/pages/reports-dashboard/interfaces/report.interface';
import { ReportsService } from 'app/pages/reports-dashboard/reports.service';

describe('ReportsService', () => {
  let spectator: SpectatorService<ReportsService>;
  let api: MockApiService;

  const createService = createServiceFactory({
    service: ReportsService,
    providers: [
      mockApi([
        mockQuery('disk.query', [
          { devname: 'sda' },
          { devname: 'sdb' },
        ] as WebUiQueryEntity<'disk.query'>[]),
        mockQuery('reporting.netdata_graphs', [
          { name: ReportingGraphName.Cpu },
          { name: ReportingGraphName.UpsTemp },
        ] as WebUiQueryEntity<'reporting.netdata_graphs'>[]),
        mockCall('reporting.netdata_get_data', [{
          name: 'cpu',
          identifier: 'cpu',
          legend: ['time', 'active'],
          start: 1735281261,
          end: 1735281265,
          data: [
            [1735281261, 382],
            [1735281262, 381],
            [1735281263, 380],
            [1735281264, 384],
          ],
          aggregations: { min: { active: 0 }, mean: { active: 5 }, max: { active: 10 } },
        }]),
        mockCall('disk.temperatures', {}),
      ]),
    ],
  });

  beforeEach(() => {
    spectator = createService();
    api = spectator.inject(MockApiService);
  });

  describe('getDiskDevices', () => {
    it('returns disk options', async () => {
      const options = await firstValueFrom(spectator.service.getDiskDevices());
      expect(api.query).toHaveBeenCalledWith('disk.query');
      expect(options).toEqual([
        { label: 'sda', value: 'sda' },
        { label: 'sdb', value: 'sdb' },
      ]);
    });
  });

  describe('getNetData', () => {
    it('returns report data', async () => {
      const data = await firstValueFrom(spectator.service.getNetData({
        params: { name: 'cpu' },
        truncate: true,
        timeFrame: { start: 1735284410000, end: 1735284411000 },
        report: { vertical_label: '%' } as Report,
      }));
      expect(api.call).toHaveBeenCalledWith(
        'reporting.netdata_get_data',
        [[{ name: 'cpu' }], { end: 1735284411000, start: 1735284410000 }],
      );
      expect(data).toEqual({
        name: 'cpu',
        identifier: 'cpu',
        legend: ['active'],
        start: 1735281261,
        end: 1735281265,
        aggregations: { max: ['10'], mean: ['5'], min: ['0'] },
        data: [[1735281261, 382], [1735281262, 381], [1735281263, 380], [1735281264, 384]],
      });
    });
    it('returns an empty result for a range with no samples when truncating', async () => {
      api.mockCall('reporting.netdata_get_data', [{
        name: 'cpu',
        identifier: 'cpu',
        legend: ['time'],
        start: 1735284410,
        end: 1735284411,
        data: [],
        aggregations: { min: {}, mean: {}, max: {} },
      }]);

      const data = await firstValueFrom(spectator.service.getNetData({
        params: { name: 'cpu' },
        truncate: true,
        timeFrame: { start: 1735284410000, end: 1735284411000 },
        report: { vertical_label: '%' } as Report,
      }));

      expect(data.legend).toEqual([]);
      expect(data.data).toEqual([]);
    });
  });

  describe('getReportGraphs', () => {
    it('emits the graphs middleware reported, not an empty list before they load', async () => {
      const graphs = await firstValueFrom(spectator.service.getReportGraphs());

      expect(graphs).toEqual([
        { name: ReportingGraphName.Cpu },
        { name: ReportingGraphName.UpsTemp },
      ]);
    });
  });

  describe('getReportTabs', () => {
    it('returns report tabs', () => {
      const tabs = spectator.service.getReportTabs();
      expect(tabs).toEqual([
        { label: 'CPU', value: ReportType.Cpu },
        { label: 'Disk', value: ReportType.Disk },
        { label: 'Memory', value: ReportType.Memory },
        { label: 'Network', value: ReportType.Network },
        { label: 'NFS', value: ReportType.Nfs },
        { label: 'Partition', value: ReportType.Partition },
        { label: 'System', value: ReportType.System },
        { label: 'UPS', value: ReportType.Ups },
        { label: 'Target', value: ReportType.Target },
        { label: 'ZFS', value: ReportType.Zfs },
      ]);
    });
  });

  describe('getDiskMetrics', () => {
    it('returns disk metrics', async () => {
      const fakeMetrics = [
        { label: 'sda', value: 'sda' },
        { label: 'sdb', value: 'sdb' },
      ];
      spectator.service.setDiskMetrics(fakeMetrics);

      const metrics = await firstValueFrom(spectator.service.getDiskMetrics());
      expect(metrics).toEqual(fakeMetrics);
    });
  });
});
