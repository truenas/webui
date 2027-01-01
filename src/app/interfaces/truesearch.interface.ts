import { TruesearchPassType, TruesearchState } from 'app/enums/truesearch.enum';
import { ApiTimestamp } from 'app/interfaces/api-date.interface';

export interface TruesearchIndexPassProgress {
  type: TruesearchPassType;
  started: ApiTimestamp;
  entries: number;
  total: number | null;
  percent: number | null;
}

export interface TruesearchIndexPassResult {
  type: TruesearchPassType;
  started: ApiTimestamp;
  ended: ApiTimestamp;
  finished: boolean;
  entries: number;
  errors: number;
  error: string | null;
}

export interface TruesearchDatasetStatus {
  dataset: string;
  path: string;
  state: TruesearchState;
  reason: string | null;
  entries: number | null;
  watching: boolean | null;
  last_full_pass: ApiTimestamp | null;
  index_size: number | null;
  progress: TruesearchIndexPassProgress | null;
  last_pass: TruesearchIndexPassResult | null;
}

/** What the `truesearch.status` event sends: one row per indexed dataset. */
export interface TruesearchStatus {
  running: boolean;
  index_bytes: number | null;
  free_bytes: number | null;
  space_low: boolean | null;
  datasets: TruesearchDatasetStatus[];
}
