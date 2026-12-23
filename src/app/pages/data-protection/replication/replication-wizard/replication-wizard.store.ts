import { Injectable } from '@angular/core';
import { patchState, signalState } from '@ngrx/signals';

interface ReplicationWizardState {
  takenNames: string[];
  snapshotCountError: string | null;
  locationPicked: boolean;
}

/**
 * What the What and Where rules read that is not in the model. The wizard builds its `form()` before the step
 * exists, so this lives here, provided by the wizard, and the step fills it in.
 */
@Injectable()
export class ReplicationWizardStore {
  private readonly state = signalState<ReplicationWizardState>({
    takenNames: [],
    snapshotCountError: null,
    locationPicked: false,
  });

  /** Names of the existing tasks, which a new one may not take. Empty until they load. */
  readonly takenNames = this.state.takenNames;

  /** Why counting the source's snapshots failed, shown under Source until the next count. */
  readonly snapshotCountError = this.state.snapshotCountError;

  /**
   * Whether a source or destination location has been picked (or a task loaded or cleared). Transport and
   * sudo start out shown, and from then on only show for a remote end.
   */
  readonly locationPicked = this.state.locationPicked;

  setTakenNames(takenNames: string[]): void {
    patchState(this.state, { takenNames });
  }

  setSnapshotCountError(snapshotCountError: string | null): void {
    patchState(this.state, { snapshotCountError });
  }

  markLocationPicked(): void {
    patchState(this.state, { locationPicked: true });
  }
}
