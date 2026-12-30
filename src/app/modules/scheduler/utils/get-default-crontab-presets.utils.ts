import { TranslateService } from '@ngx-translate/core';
import { CronPreset } from 'app/modules/scheduler/interfaces/cron-preset.interface';
import { formatScheduleTime } from 'app/modules/scheduler/utils/time-format.utils';

export enum CronPresetValue {
  Hourly = '0 * * * *',
  Daily = '0 0 * * *',
  Weekly = '0 0 * * sun',
  Monthly = '0 0 1 * *',
}

/**
 * @param shortTimeFormat date-fns time format for the preset descriptions,
 * normally `LocaleService.getShortTimeFormat()`.
 */
export function getDefaultCrontabPresets(translate: TranslateService, shortTimeFormat: string): CronPreset[] {
  const midnight = formatScheduleTime('00:00', shortTimeFormat);

  return [
    {
      label: translate.instant('Hourly'),
      value: CronPresetValue.Hourly,
      description: translate.instant('At the start of each hour'),
    },
    {
      label: translate.instant('Daily'),
      value: CronPresetValue.Daily,
      description: translate.instant('At {time}', { time: midnight }),
    },
    {
      label: translate.instant('Weekly'),
      value: CronPresetValue.Weekly,
      description: translate.instant('On Sundays at {time}', { time: midnight }),
    },
    {
      label: translate.instant('Monthly'),
      value: CronPresetValue.Monthly,
      description: translate.instant('On the first day of the month at {time}', { time: midnight }),
    },
  ];
}
