import {
  ChangeDetectionStrategy, Component, computed, inject, input,
} from '@angular/core';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateService } from '@ngx-translate/core';
import { TnIconComponent, tnIconMarker, TnTooltipDirective } from '@truenas/ui-components';
import { TruesearchPassType, TruesearchState } from 'app/enums/truesearch.enum';
import { translated } from 'app/helpers/translated.helper';
import {
  TruesearchDatasetStatus, TruesearchIndexPassProgress, TruesearchStatus,
} from 'app/interfaces/truesearch.interface';
import { FormatDateTimePipe } from 'app/modules/dates/pipes/format-date-time/format-datetime.pipe';
import { TestDirective } from 'app/modules/test-id/test.directive';
import {
  findDatasetIndexes, findShareIndexes, hasLastPassProblem, summarizeIndexes, TruesearchSummaryKind,
} from 'app/pages/sharing/components/truesearch-status/truesearch-status.utils';

interface SummaryDisplay {
  icon: string;
  color: string;
  spinning: boolean;
  label: string;
}

const summaryDisplays: Record<TruesearchSummaryKind, SummaryDisplay> = {
  [TruesearchSummaryKind.Indexing]: {
    icon: tnIconMarker('sync', 'mdi'), color: 'orange', spinning: true, label: T('Indexing'),
  },
  [TruesearchSummaryKind.Unavailable]: {
    icon: tnIconMarker('alert-circle', 'mdi'), color: 'red', spinning: false, label: T('Unavailable'),
  },
  [TruesearchSummaryKind.Stopped]: {
    icon: tnIconMarker('stop-circle', 'mdi'), color: 'grey', spinning: false, label: T('Stopped'),
  },
  [TruesearchSummaryKind.Warning]: {
    icon: tnIconMarker('alert', 'mdi'), color: 'orange', spinning: false, label: T('Ready'),
  },
  [TruesearchSummaryKind.Ready]: {
    icon: tnIconMarker('check-circle', 'mdi'), color: 'green', spinning: false, label: T('Ready'),
  },
};

const passLabels: Record<TruesearchPassType, string> = {
  [TruesearchPassType.Build]: T('Building the index'),
  [TruesearchPassType.Rebuild]: T('Rebuilding the index'),
  [TruesearchPassType.Full]: T('Updating the index from all files'),
  [TruesearchPassType.Directory]: T('Updating the index from all directories'),
};

const passHints: Partial<Record<TruesearchPassType, string>> = {
  [TruesearchPassType.Build]: T('Searches find nothing here until it ends.'),
  [TruesearchPassType.Rebuild]: T('Searches use the old index until it ends.'),
};

/**
 * TrueSearch indexing state of a share or a dataset: an icon and a word, with the details of each index in the
 * tooltip. Renders nothing when no index covers it.
 *
 * Takes the status rather than subscribing itself, because it renders once per row and the host already reads
 * `TruesearchStatusService.status$` to decide whether to show the column at all.
 */
@Component({
  selector: 'ix-truesearch-status',
  templateUrl: './truesearch-status.component.html',
  styleUrls: ['./truesearch-status.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TnIconComponent, TnTooltipDirective, TestDirective],
  providers: [FormatDateTimePipe],
})
export class TruesearchStatusComponent {
  private translate = inject(TranslateService);
  private formatDateTime = inject(FormatDateTimePipe);

  readonly status = input<TruesearchStatus | null>(null);
  /** The share's directory. Its dataset's index and those of the datasets beneath it are shown. */
  readonly path = input<string>();
  /** A dataset name, for a single dataset's index. Used when `path` is not set. */
  readonly dataset = input<string>();
  /** Shows the icon alone, with the state in the tooltip, for narrow columns such as the dashboard cards'. */
  readonly compact = input(false);
  /** Scopes the test id to a table row; empty where the badge renders once. */
  readonly uniqueRowTag = input('');

  protected readonly indexes = computed(() => {
    const path = this.path();
    return path
      ? findShareIndexes(this.status(), path)
      : findDatasetIndexes(this.status(), this.dataset() ?? '');
  });

  protected readonly summary = computed(() => summarizeIndexes(this.indexes()));

  protected readonly display = computed(() => {
    const summary = this.summary();
    return summary ? summaryDisplays[summary.kind] : null;
  });

  protected readonly label = translated((translate) => {
    const summary = this.summary();
    if (!summary) {
      return '';
    }
    if (summary.kind === TruesearchSummaryKind.Indexing && summary.percent !== null) {
      return translate.instant(T('Indexing {percent}%'), { percent: summary.percent });
    }
    return translate.instant(summaryDisplays[summary.kind].label);
  });

  protected readonly tooltip = translated(() => {
    this.formatDateTime.formatChanged();
    const lines = this.indexes().map((row) => `${row.dataset}: ${this.describe(row)}`);
    if (lines.length && this.compact()) {
      lines.unshift(this.label());
    }
    if (lines.length && this.status()?.space_low) {
      lines.push(this.translate.instant('The TrueSearch index is running out of space.'));
    }
    return lines.join('\n');
  });

  private describe(row: TruesearchDatasetStatus): string {
    const progress = row.progress;
    if (!progress) {
      return [this.describeState(row), ...this.describeLastPass(row)].join(' ');
    }
    // The pass of an index being built says it all. One on a ready index refreshes it while searches keep using it,
    // and a problem with the last pass still explains the warning icon until the refresh ends.
    if (row.state === TruesearchState.Indexing) {
      return this.describePass(progress);
    }
    // The problem goes last: a failed pass ends with middleware's error text, which may have no closing period.
    const problem = hasLastPassProblem(row) ? this.describeLastPass(row) : [];
    return [this.describeState(row), this.describePass(progress), ...problem].join(' ');
  }

  private describeState(row: TruesearchDatasetStatus): string {
    switch (row.state) {
      case TruesearchState.Indexing:
        return this.translate.instant('Indexing.');
      case TruesearchState.Unavailable:
        return row.reason
          ? this.translate.instant('Unavailable: {reason}', { reason: row.reason })
          : this.translate.instant('Unavailable.');
      case TruesearchState.Stopped:
        return this.translate.instant('Stopped.');
      default:
        return row.entries === null
          ? this.translate.instant('Ready.')
          : this.translate.instant(
              '{entries, plural, =1 {# entry indexed.} other {# entries indexed.}}',
              { entries: row.entries },
            );
    }
  }

  private describePass(progress: TruesearchIndexPassProgress): string {
    const counts = progress.total
      ? this.translate.instant(
          '{entries, number} of {total, plural, =1 {# entry} other {# entries}} ({percent}%).',
          { entries: progress.entries, total: progress.total, percent: progress.percent ?? 0 },
        )
      : this.translate.instant(
          '{entries, plural, =1 {# entry read.} other {# entries read.}}',
          { entries: progress.entries },
        );
    const hint = passHints[progress.type];
    const pass = `${this.translate.instant(passLabels[progress.type])}: ${counts}`;
    return hint ? `${pass} ${this.translate.instant(hint)}` : pass;
  }

  private describeLastPass(row: TruesearchDatasetStatus): string[] {
    const lastPass = row.last_pass;
    if (!lastPass) {
      return [];
    }

    const sentences: string[] = [];
    if (lastPass.finished) {
      sentences.push(this.translate.instant('Last pass ended {time}.', {
        time: this.formatDateTime.transform(lastPass.ended.$date),
      }));
    } else if (!lastPass.error) {
      sentences.push(this.translate.instant('Last pass stopped before the end.'));
    }
    if (lastPass.errors > 0) {
      sentences.push(this.translate.instant(
        '{count, plural, =1 {# entry could not be read.} other {# entries could not be read.}}',
        { count: lastPass.errors },
      ));
    }
    // Last, because middleware's error text may have no closing period.
    if (!lastPass.finished && lastPass.error) {
      sentences.push(this.translate.instant('Last pass failed: {error}', { error: lastPass.error }));
    }
    return sentences;
  }
}
