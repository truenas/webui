import { Injectable, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import * as cronParser from 'cron-parser';
import { Options as CronOptions } from 'cronstrue/dist/options';
import { invalidDate } from 'app/constants/invalid-date';
import { formatDistanceToNowShortened } from 'app/helpers/format-distance-to-now-shortened';
import { Option } from 'app/interfaces/option.interface';
import { LanguageService } from 'app/modules/language/language.service';
import { LocaleService } from 'app/modules/language/locale.service';
import { formatScheduleTime } from 'app/modules/scheduler/utils/time-format.utils';

const hours = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0'));
const scheduleTimes = [
  ...hours.flatMap((hour) => ['00', '15', '30', '45'].map((minute) => `${hour}:${minute}`)),
  '23:59',
];

@Injectable({ providedIn: 'root' })
export class TaskService {
  protected language = inject(LanguageService);
  protected localeService = inject(LocaleService);
  private translate = inject(TranslateService);

  protected cronOptions: CronOptions = {
    verbose: true,
    locale: this.language.currentLanguage,
  };

  /**
   * Every quarter of an hour, plus 23:59. Values are 24-hour `HH:mm`; labels follow the user's Time Format.
   * Pair with `timeOptionTestId`, so that option test ids don't follow it too.
   */
  getTimeOptions(): Option[] {
    const shortTimeFormat = this.localeService.getShortTimeFormat();
    return scheduleTimes.map((time) => ({ label: formatScheduleTime(time, shortTimeFormat), value: time }));
  }

  getTaskNextRun(scheduleExpression: string): string {
    try {
      const schedule = cronParser.parseExpression(scheduleExpression, {
        iterator: true,
        tz: this.localeService.timezone,
      });

      const date = schedule?.next()?.value?.toDate();
      if (!date) {
        return this.translate.instant('N/A');
      }

      return formatDistanceToNowShortened(date);
    } catch {
      return this.translate.instant(invalidDate);
    }
  }

  getTaskNextTime(scheduleExpression: string): Date | string {
    try {
      const schedule = cronParser.parseExpression(scheduleExpression, {
        iterator: true,
        tz: this.localeService.timezone,
      });

      return schedule.next().value.toDate();
    } catch {
      return this.translate.instant(invalidDate);
    }
  }
}
