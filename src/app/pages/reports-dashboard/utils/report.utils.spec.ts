import {
  KiB, MiB, GiB, TiB,
} from 'app/constants/bytes.constant';
import { ReportingGraphName } from 'app/enums/reporting.enum';
import { ReportingData } from 'app/interfaces/reporting.interface';
import {
  formatValue, maxDecimals, inferUnits, convertKmgt, convertByKilobits,
  convertByThousands, formatData, hasChartData, convertAggregations, optimizeLegend, determineTimeUnit,
  isUpsRuntimeWithData,
} from 'app/pages/reports-dashboard/utils/report.utils';

describe('optimizeLegend', () => {
  it('removes "time" from legend', () => {
    const data = {
      name: 'TestGraph',
      legend: ['time', 'value1', 'value2'],
      data: [] as number[][],
      aggregations: {},
    } as ReportingData;

    const result = optimizeLegend(data);
    expect(result.legend).toEqual(['value1', 'value2']);
  });

  it('applies specific replacements based on graph name', () => {
    const data = {
      name: 'memory',
      legend: ['memory-used_value', 'memory-free_value'],
      data: [] as number[][],
      aggregations: {},
    } as ReportingData;

    const result = optimizeLegend(data);
    expect(result.legend).toEqual(['Used', 'Free']);
  });

  it('handles graph names not in replacements map', () => {
    const data = {
      name: 'UnknownGraph',
      legend: ['value1', 'value2'],
      data: [] as number[][],
      aggregations: {},
    } as ReportingData;

    const result = optimizeLegend(data);
    expect(result.legend).toEqual(['value1', 'value2']);
  });

  it('replaces legend labels for "diskgeomlatency"', () => {
    const data = {
      name: 'diskgeomlatency',
      legend: ['geom_latency-read_time', 'geom_latency-write_time'],
      data: [] as number[][],
      aggregations: {},
    } as ReportingData;

    const result = optimizeLegend(data);
    expect(result.legend).toEqual(['Read Time', 'Write Time']);
  });

  it('replaces legend labels for "diskgeombusy"', () => {
    const data = {
      name: 'diskgeombusy',
      legend: ['some_label'],
      data: [] as number[][],
      aggregations: {},
    } as ReportingData;

    const result = optimizeLegend(data);
    expect(result.legend).toEqual(['Busy']);
  });
});

describe('convertAggregations', () => {
  it('formats aggregations with inferred units and suffix', () => {
    const data = {
      name: 'TestGraph',
      legend: ['time', 'value'],
      data: [] as number[][],
      aggregations: { min: [1024], max: [2048], mean: [1536] },
    } as ReportingData;

    const result = convertAggregations(data, 'Data Transfer (bytes)/s');

    expect(result.aggregations.min).toEqual(['1 KiB/s']);
    expect(result.aggregations.max).toEqual(['2 KiB/s']);
    expect(result.aggregations.mean).toEqual(['1.5 KiB/s']);
  });

  it('returns data unchanged if units cannot be inferred', () => {
    console.warn = jest.fn();
    const data = {
      name: 'TestGraph',
      legend: ['time', 'value'],
      data: [] as number[][],
      aggregations: {},
    } as ReportingData;

    const result = convertAggregations(data, 'Unknown Unit');

    expect(result).toEqual(data);
    expect(console.warn).toHaveBeenCalledWith('Could not infer units from Unknown Unit');
  });

  it('handles aggregations with object values', () => {
    const data: ReportingData = {
      name: 'TestGraph',
      legend: ['time', 'value'],
      data: [] as number[][],
      aggregations: {
        min: [1024],
        max: [2048],
        mean: [1536],
      },
    } as ReportingData;

    const result = convertAggregations(data, 'Data Transfer (bytes)/s');

    expect(result.aggregations.min).toEqual(['1 KiB/s']);
    expect(result.aggregations.max).toEqual(['2 KiB/s']);
    expect(result.aggregations.mean).toEqual(['1.5 KiB/s']);
  });

  it('uses determineTimeUnit for UPS runtime graphs', () => {
    jest.spyOn(console, 'warn').mockImplementation();
    const data: ReportingData = {
      name: 'upsruntime',
      identifier: 'upsruntime',
      legend: ['runtime'],
      data: [[0, 7200], [1, 7300], [2, 7400]],
      aggregations: {
        min: [7200],
        max: [7400],
        mean: [7300],
      },
    } as ReportingData;

    const result = convertAggregations(data, 'Runtime');

    expect(result.aggregations.min).toEqual(['2 h']);
    expect(result.aggregations.max).toEqual(['2.1 h']);
    expect(result.aggregations.mean).toEqual(['2 h']);
  });
});

describe('formatData', () => {
  it('removes "min" aggregation for NetworkInterface graphs', () => {
    const data = {
      name: ReportingGraphName.NetworkInterface,
      legend: ['time', 'eth0'],
      data: [[1, 100]],
      aggregations: { min: [0], max: [100], mean: [50] },
    } as ReportingData;

    const result = formatData(data);
    expect(result.aggregations.min).toBeUndefined();
    expect(result.aggregations.max).toEqual([100]);
    expect(result.aggregations.mean).toEqual([50]);
  });

  it('removes first column and reverses legend and data for CPU graphs', () => {
    const data = {
      name: ReportingGraphName.Cpu,
      legend: ['willBeRemoved', 'time', 'user', 'system'],
      data: [
        [1, 0, 20, 30],
        [2, 0, 25, 35],
      ],
      aggregations: { min: [10, 15, 0], max: [50, 55, 0], mean: [30, 35, 0] },
    } as ReportingData;

    const result = formatData(data);
    expect(result.legend).toEqual(['system', 'user', 'time']);
    expect(result.data).toEqual([
      [1, 30, 20],
      [2, 35, 25],
    ]);
    expect(result.aggregations.min).toEqual([15, 10]);
    expect(result.aggregations.max).toEqual([55, 50]);
    expect(result.aggregations.mean).toEqual([35, 30]);
  });

  it('removes average data from CPU temp graph', () => {
    const data = {
      name: ReportingGraphName.CpuTemp,
      legend: ['time', 'user', 'system', 'willBeRemoved'],
      data: [
        [1, 20, 30, 0],
        [2, 25, 35, 0],
      ],
      aggregations: { min: [10, 15, 0], max: [50, 55, 0], mean: [30, 35, 0] },
    } as ReportingData;

    const result = formatData(data);
    expect(result.legend).toEqual(['time', 'user', 'system']);
    expect(result.data).toEqual([
      [1, 20, 30],
      [2, 25, 35],
    ]);
    expect(result.aggregations.min).toEqual([10, 15]);
    expect(result.aggregations.max).toEqual([50, 55]);
    expect(result.aggregations.mean).toEqual([30, 35]);
  });

  it('returns data unchanged for other graph names', () => {
    const data = {
      name: 'OtherGraph',
      legend: ['time', 'value'],
      data: [[1, 100]],
      aggregations: { min: [0], max: [100], mean: [50] },
    } as ReportingData;

    const result = formatData(data);
    expect(result).toEqual(data);
  });
});

describe('convertByThousands', () => {
  it('converts input to "m" when input >= 1,000,000', () => {
    expect(convertByThousands(2_000_000)).toEqual({ value: 2, suffix: 'm' });
    expect(convertByThousands(1_500_000)).toEqual({ value: 1.5, suffix: 'm' });
  });

  it('converts input to "k" when input >= 1,000 and < 1,000,000', () => {
    expect(convertByThousands(500_000)).toEqual({ value: 500, suffix: 'k' });
    expect(convertByThousands(1_000)).toEqual({ value: 1, suffix: 'k' });
  });

  it('keeps input as is when input < 1,000', () => {
    expect(convertByThousands(500)).toEqual({ value: 500, suffix: '' });
  });

  it('handles zero and negative inputs', () => {
    expect(convertByThousands(0)).toEqual({ value: 0, suffix: '' });
    expect(convertByThousands(-1_000)).toEqual({ value: -1_000, suffix: '' });
  });
});

describe('convertByKilobits', () => {
  it('converts input to Mb when input >= 1,000,000', () => {
    expect(convertByKilobits(2_000_000)).toEqual({ value: 2, suffix: 'Mb' });
    expect(convertByKilobits(1_500_000)).toEqual({ value: 1.5, suffix: 'Mb' });
  });

  it('converts input to kb when input >= 1,000 and < 1,000,000', () => {
    expect(convertByKilobits(500_000)).toEqual({ value: 500, suffix: 'kb' });
    expect(convertByKilobits(1_000)).toEqual({ value: 1, suffix: 'kb' });
  });

  it('keeps input in bits when input < 1,000', () => {
    expect(convertByKilobits(500)).toEqual({ value: 500, suffix: 'b' });
  });

  it('handles zero and negative inputs', () => {
    expect(convertByKilobits(0)).toEqual({ value: 0, suffix: 'b' });
    expect(convertByKilobits(-1_000)).toEqual({ value: -1_000, suffix: 'b' });
  });
});

describe('convertKmgt', () => {
  it('converts input to TiB when input >= TiB', () => {
    expect(convertKmgt(2 * TiB, 'bytes')).toEqual({ value: 2, prefix: 'Tebi', shortName: 'TiB' });
  });

  it('converts input to GiB when input >= GiB and < TiB', () => {
    expect(convertKmgt(500 * GiB, 'bytes')).toEqual({ value: 500, prefix: 'Gibi', shortName: 'GiB' });
  });

  it('converts input to MiB when input >= MiB and < GiB', () => {
    expect(convertKmgt(500 * MiB, 'bytes')).toEqual({ value: 500, prefix: 'Mebi', shortName: 'MiB' });
  });

  it('converts input to KiB when input >= KiB and < MiB', () => {
    expect(convertKmgt(500 * KiB, 'bytes')).toEqual({ value: 500, prefix: 'Kibi', shortName: 'KiB' });
  });

  it('returns input in bytes when input < KiB', () => {
    expect(convertKmgt(500, 'bytes')).toEqual({ value: 500, prefix: '', shortName: 'B' });
  });

  it('removes "i" from shortName when units are "bits"', () => {
    expect(convertKmgt(2 * GiB, 'bits')).toEqual({ value: 2, prefix: 'Gibi', shortName: 'GB' });
  });

  it('handles unknown units by returning input value with "B" as shortName', () => {
    expect(convertKmgt(500, 'unknown')).toEqual({ value: 500, prefix: '', shortName: 'B' });
  });
});

describe('inferUnits', () => {
  it('infers "%" from labels containing "%" or "percentage"', () => {
    expect(inferUnits('CPU Usage (%)')).toBe('%');
    expect(inferUnits('Disk Usage Percentage')).toBe('%');
  });

  it('infers "°" from labels containing "°" or "celsius"', () => {
    expect(inferUnits('Temperature (°C)')).toBe('°');
    expect(inferUnits('CPU Celsius')).toBe('°');
  });

  it('infers "mebibytes" from labels containing "mebibytes"', () => {
    expect(inferUnits('Memory Usage in Mebibytes')).toBe('mebibytes');
  });

  it('infers "kibibytes" from labels containing "kibibytes"', () => {
    expect(inferUnits('Disk Cache Kibibytes')).toBe('kibibytes');
  });

  it('infers "kilobits" from labels containing "kilobits"', () => {
    expect(inferUnits('Network Speed in Kilobits')).toBe('kilobits');
  });

  it('infers "bytes" from labels containing "bytes"', () => {
    expect(inferUnits('Data Transfer (bytes)')).toBe('bytes');
  });

  it('infers "bits" from labels containing "bits"', () => {
    expect(inferUnits('Signal Strength in bits')).toBe('bits');
  });

  it('returns undefined and logs a warning for unknown units', () => {
    console.warn = jest.fn();
    expect(inferUnits('Unknown Unit')).toBe('Unknown Unit');
    expect(console.warn).toHaveBeenCalledWith('Could not infer units from Unknown Unit');
  });
});

describe('maxDecimals', () => {
  it('limits decimals when input is less than 1000', () => {
    expect(maxDecimals(123.4567)).toBe(123);
    expect(maxDecimals(5.2)).toBe(5.2);
    expect(maxDecimals(33.262)).toBe(33.2);
    expect(maxDecimals(999.9999)).toBe(1000);
  });

  it('rounds to nearest integer when input is 1000 or more', () => {
    expect(maxDecimals(1000.1234)).toBe(1000);
    expect(maxDecimals(1500.9876)).toBe(1501);
  });

  it('handles negative numbers correctly', () => {
    expect(maxDecimals(-123.4567)).toBe(-123);
  });

  it('handles zero correctly', () => {
    expect(maxDecimals(0)).toBe(0);
  });
});

describe('formatValue', () => {
  it('returns default value', () => {
    expect(formatValue(500000000, 'test_unknown')).toBe('500m');
  });

  it('returns value for Seconds', () => {
    expect(formatValue(123, 'Seconds')).toBe('123 s');
  });

  it('returns value for Minutes', () => {
    expect(formatValue(6.5 * 60, 'Minutes')).toBe('6.5 m');
  });

  it('returns value for Hours', () => {
    expect(formatValue(6.5 * 60 * 60, 'Hours')).toBe('6.5 h');
  });

  it('returns value for Days', () => {
    expect(formatValue(6.5 * 60 * 60 * 24, 'Days')).toBe('6.5 d');
  });

  it('returns value for Mebibytes', () => {
    expect(formatValue(500, 'Mebibytes')).toBe('500 MiB');
  });

  it('returns value for Kibibytes', () => {
    expect(formatValue(500, 'Kibibytes')).toBe('500 KiB');
  });

  it('returns value for Kilobits', () => {
    expect(formatValue(500, 'Kilobits')).toBe('500 kb');
  });

  it('returns value for bits', () => {
    expect(formatValue(500, 'bits')).toBe('500 B');
  });

  it('returns value for bytes', () => {
    expect(formatValue(500, 'bytes')).toBe('500 B');
  });
});

describe('determineTimeUnit', () => {
  it('returns "seconds" for values less than 2 minutes (120 seconds)', () => {
    expect(determineTimeUnit([[0, 0], [1, 30], [2, 60], [3, 119]])).toBe('seconds');
    expect(determineTimeUnit([[0, 0], [1, 10], [2, 50], [3, 100]])).toBe('seconds');
  });

  it('returns "minutes" for values between 2 minutes and 2 hours', () => {
    expect(determineTimeUnit([[0, 0], [1, 120], [2, 180]])).toBe('minutes'); // 2 minutes
    expect(determineTimeUnit([[0, 0], [1, 1800], [2, 3600]])).toBe('minutes'); // 30-60 minutes
    expect(determineTimeUnit([[0, 0], [1, 5000], [2, 7199]])).toBe('minutes'); // Just under 2 hours
  });

  it('returns "hours" for values between 2 hours and 2 days', () => {
    expect(determineTimeUnit([[0, 0], [1, 7200], [2, 10800]])).toBe('hours'); // 2-3 hours
    expect(determineTimeUnit([[0, 0], [1, 36000], [2, 86399]])).toBe('hours'); // 10 hours to just under 1 day
    expect(determineTimeUnit([[0, 0], [1, 100000], [2, 172799]])).toBe('hours'); // Just under 2 days
  });

  it('returns "days" for values 2 days or greater', () => {
    expect(determineTimeUnit([[0, 0], [1, 172800], [2, 200000]])).toBe('days'); // 2 days
    expect(determineTimeUnit([[0, 0], [1, 259200], [2, 345600]])).toBe('days'); // 3-4 days
    expect(determineTimeUnit([[0, 0], [1, 604800], [2, 1000000]])).toBe('days'); // 7+ days
  });

  it('returns "seconds" for empty series', () => {
    expect(determineTimeUnit([])).toBe('seconds');
  });

  it('returns "seconds" for series with all zero values', () => {
    expect(determineTimeUnit([[0, 0], [1, 0], [2, 0]])).toBe('seconds');
  });

  it('correctly identifies max value in series', () => {
    // Max value is in the middle
    expect(determineTimeUnit([[0, 100], [1, 7200], [2, 50]])).toBe('hours');
    // Max value is at the beginning
    expect(determineTimeUnit([[0, 172800], [1, 100], [2, 50]])).toBe('days');
    // Max value is at the end
    expect(determineTimeUnit([[0, 50], [1, 100], [2, 500]])).toBe('minutes');
  });
});

describe('isUpsRuntimeWithData', () => {
  it('returns true for UPS runtime graph with valid array data', () => {
    const data = [[0, 100], [1, 200], [2, 300]];
    expect(isUpsRuntimeWithData(ReportingGraphName.UpsRuntime, data)).toBe(true);
    expect(isUpsRuntimeWithData('upsruntime', data)).toBe(true);
  });

  it('returns false for UPS runtime graph with empty array', () => {
    expect(isUpsRuntimeWithData(ReportingGraphName.UpsRuntime, [])).toBe(false);
    expect(isUpsRuntimeWithData('upsruntime', [])).toBe(false);
  });

  it('returns false for UPS runtime graph with non-array data', () => {
    expect(isUpsRuntimeWithData(ReportingGraphName.UpsRuntime, null)).toBe(false);
    expect(isUpsRuntimeWithData(ReportingGraphName.UpsRuntime, undefined)).toBe(false);
    expect(isUpsRuntimeWithData(ReportingGraphName.UpsRuntime, 'invalid')).toBe(false);
    expect(isUpsRuntimeWithData(ReportingGraphName.UpsRuntime, { data: [] })).toBe(false);
  });

  it('returns false for non-UPS runtime graphs even with valid data', () => {
    const data = [[0, 100], [1, 200], [2, 300]];
    expect(isUpsRuntimeWithData(ReportingGraphName.Cpu, data)).toBe(false);
    expect(isUpsRuntimeWithData(ReportingGraphName.UpsCharge, data)).toBe(false);
    expect(isUpsRuntimeWithData(ReportingGraphName.Memory, data)).toBe(false);
    expect(isUpsRuntimeWithData('cpu', data)).toBe(false);
  });

  it('handles various graph identifier formats', () => {
    const data = [[0, 100]];
    // Exact enum value
    expect(isUpsRuntimeWithData(ReportingGraphName.UpsRuntime, data)).toBe(true);
    // String representation
    expect(isUpsRuntimeWithData('upsruntime', data)).toBe(true);
    // Case sensitivity check
    expect(isUpsRuntimeWithData('UpsRuntime', data)).toBe(false);
    expect(isUpsRuntimeWithData('UPSRUNTIME', data)).toBe(false);
  });

  it('provides proper type narrowing when true', () => {
    const data: unknown = [[0, 100], [1, 200]];
    const typeNarrowResult = isUpsRuntimeWithData(ReportingGraphName.UpsRuntime, data);
    expect(typeNarrowResult).toBe(true);
    // a little weird, but we can use `typeNarrowResult` to narrow the type of `data` inline
    // and still get the value of it via the `&&` operator.
    expect(typeNarrowResult && data[0][0]).toBe(0);
    expect(typeNarrowResult && data[0][1]).toBe(100);
  });
});

describe('hasChartData', () => {
  it('is true when there are series and rows to plot', () => {
    expect(hasChartData({ legend: ['cpu0'], data: [[1, 2]] } as ReportingData)).toBe(true);
  });

  it('is false for a range with no samples', () => {
    expect(hasChartData({ legend: [], data: [] } as ReportingData)).toBe(false);
    expect(hasChartData({ legend: ['cpu0'], data: [] } as ReportingData)).toBe(false);
    expect(hasChartData(undefined)).toBe(false);
  });
});
