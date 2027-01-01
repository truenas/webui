// eslint-disable-next-line max-classes-per-file
import { ApiErrorDetails } from 'app/interfaces/api-error.interface';
import { JsonRpcError } from 'app/interfaces/api-message.interface';
import { Job } from 'app/interfaces/job.interface';

/**
 * We have to wrap error objects into classes because this allows us to capture JS stack trace.
 */
export class ApiCallError extends Error {
  constructor(
    public error: JsonRpcError,
  ) {
    let message = error.message;
    if (error.data?.reason && error.data?.reason !== error.message) {
      message = `${message} - ${error.data.reason}`;
    }

    super(message);

    this.name = 'ApiCallError';
  }
}

export class FailedJobError extends Error {
  apiErrorDetails?: ApiErrorDetails;

  constructor(
    public job: Job,
  ) {
    super(job.error || 'Unknown error');
    this.name = 'FailedJob';
  }
}

export class AbortedJobError extends Error {
  constructor(
    public job: Job,
  ) {
    super('Job aborted');
    this.name = 'AbortedJob';
  }
}

/**
 * A request that was not sent because middleware would close the connection over its size.
 */
export class RequestTooLargeError extends Error {
  constructor(
    public method: string,
    public size: number,
    public limit: number,
  ) {
    super(`Request '${method}' is too large to send: ${size} of at most ${limit} characters`);
    this.name = 'RequestTooLargeError';
  }
}
