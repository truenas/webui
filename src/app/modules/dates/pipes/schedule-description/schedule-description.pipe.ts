import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import cronstrue from 'cronstrue/i18n';
import { Schedule } from 'app/interfaces/schedule.interface';
import { LanguageService } from 'app/modules/language/language.service';
import { LocaleService } from 'app/modules/language/locale.service';
import { scheduleToCrontab } from 'app/modules/scheduler/utils/schedule-to-crontab.utils';
import { applyScheduleTimeFormat, formatScheduleTime } from 'app/modules/scheduler/utils/time-format.utils';

@Pipe({
  name: 'scheduleDescription',
})
export class ScheduleDescriptionPipe implements PipeTransform {
  private language = inject(LanguageService);
  private translate = inject(TranslateService);
  private locale = inject(LocaleService);

  transform(schedule: Schedule): string {
    try {
      const crontab = scheduleToCrontab(schedule);
      const cronstrueOptions = {
        use24HourTimeFormat: true,
        verbose: true,
        locale: this.language.currentLanguage,
      };

      const shortTimeFormat = this.locale.getShortTimeFormat();
      const description = applyScheduleTimeFormat(cronstrue.toString(crontab, cronstrueOptions), shortTimeFormat);

      if (schedule.begin && schedule.end) {
        return this.translate.instant('{crontabDescription}, from {startHour} to {endHour}', {
          crontabDescription: description,
          startHour: formatScheduleTime(schedule.begin, shortTimeFormat),
          endHour: formatScheduleTime(schedule.end, shortTimeFormat),
        });
      }

      return description;
    } catch (error: unknown) {
      console.error(error);
      return '';
    }
  }
}
