import { v28_0_0 } from '@truenas/api-client';
import { TruesearchPassType, TruesearchState } from 'app/enums/truesearch.enum';

export interface TruesearchIndexPassProgress extends Omit<v28_0_0.TruesearchIndexPassProgress, 'type'> {
  type: TruesearchPassType;
}

export interface TruesearchIndexPassResult extends Omit<v28_0_0.TruesearchIndexPassResult, 'type'> {
  type: TruesearchPassType;
}

export interface TruesearchDatasetStatus extends Omit<v28_0_0.TruesearchDatasetStatus, 'state' | 'progress' | 'last_pass'> {
  state: TruesearchState;
  progress: TruesearchIndexPassProgress | null;
  last_pass: TruesearchIndexPassResult | null;
}

/** What `truesearch.status` answers and the `truesearch.status` event sends: one row per indexed dataset. */
export interface TruesearchStatus extends Omit<v28_0_0.TruesearchStatusData, 'datasets'> {
  datasets: TruesearchDatasetStatus[];
}
