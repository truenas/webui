import { HttpErrorResponse, HttpEventType, HttpHeaders } from '@angular/common/http';
import { Injector } from '@angular/core';
import { createServiceFactory, mockProvider, SpectatorService } from '@ngneat/spectator/jest';
import { tnIconMarker } from '@truenas/ui-components';
import { ApiErrorName } from 'app/enums/api.enum';
import { JobState } from 'app/enums/job-state.enum';
import { ApiErrorDetails } from 'app/interfaces/api-error.interface';
import { JsonRpcError } from 'app/interfaces/api-message.interface';
import { ErrorReport } from 'app/interfaces/error-report.interface';
import { Job } from 'app/interfaces/job.interface';
import { ErrorParserService } from 'app/services/errors/error-parser.service';
import {
  AbortedJobError, ApiCallError, FailedJobError, RequestTooLargeError,
} from 'app/services/errors/error.classes';

const error = new Error('Dummy Error');
const wsError = new ApiCallError({
  message: 'Validation Error',
  data: {
    error: 11,
    errname: ApiErrorName.Validation,
    reason: '[EINVAL] user_update.smb: This attribute cannot be changed\n[EINVAL] user_update.smb: Password must be changed in order to enable SMB authentication\n',
    trace: {},
    extra: [],
  } as ApiErrorDetails,
} as JsonRpcError);

const failedJob = {
  method: 'cloudsync.sync_onetime',
  description: null,
  error: 'DUMMY_ERROR',
  exception: 'EXCEPTION',
  exc_info: null,
  logs_excerpt: 'LOGS',
  state: JobState.Failed,
} as Job;

const excInfo = {
  repr: 'ValidationErrors()',
  type: 'VALIDATION',
  extra: [
    [
      'cloud_sync_sync_onetime.path',
      'DUMMY_ERROR',
      22,
    ],
  ],
};

const httpError: HttpErrorResponse = {
  error: { name: 'This error' },
  name: 'HttpErrorResponse',
  message: 'This error occurred',
  headers: new HttpHeaders(),
  ok: false,
  status: 409,
  statusText: 'Conflict',
  type: HttpEventType.Response,
  url: '',
};

describe('ErrorParserService', () => {
  let spectator: SpectatorService<ErrorParserService>;
  const createService = createServiceFactory({
    service: ErrorParserService,
    providers: [
      mockProvider(Injector, {
        get: jest.fn(),
      }),
    ],
  });

  beforeEach(() => {
    spectator = createService();
  });

  describe('parseError', () => {
    it('parses json rpc error', () => {
      const errorReport = spectator.service.parseError(new ApiCallError({
        message: 'This error',
      } as JsonRpcError));

      expect(errorReport).toEqual({
        title: 'Error',
        message: 'This error',
      });
    });

    it('parses a websocket error', () => {
      const errorReport = spectator.service.parseError(wsError) as ErrorReport;

      expect(errorReport).toMatchObject({
        title: 'Validation Error',
        message: wsError.error.data.reason,
        stackTrace: undefined,
      });
      expect(errorReport.details).toBeDefined();
      expect(errorReport.details.length).toBeGreaterThan(0);
    });

    it('parses an HTTP error', () => {
      const errorReport = spectator.service.parseError(httpError);

      expect(errorReport).toEqual({
        title: 'Error',
        message: 'This error occurred',
      });
    });

    it('shows the job error from the body of a 422 response', () => {
      const response = new HttpErrorResponse({
        error: '[EINVAL] audit.download_report.report_name: invalid report name.',
        status: 422,
        url: '/_download/315?auth_token=token',
      });

      expect(spectator.service.parseError(response)).toEqual({
        title: 'Error (422)',
        message: '<pre>[EINVAL] audit.download_report.report_name: invalid report name.</pre>',
      });
    });

    it('falls back to the HTTP message when a 422 response has no body', () => {
      const response = new HttpErrorResponse({ error: '', status: 422, url: '/_upload' });

      expect(spectator.service.parseError(response)).toEqual({
        title: 'Error (422)',
        message: response.message,
      });
    });

    it('parses a failed job', () => {
      const job1 = failedJob;
      const job2 = {
        ...failedJob,
        error: undefined,
      } as Job;
      const job3 = {
        ...failedJob,
        error: undefined,
        exception: undefined,
      } as Job;

      expect(spectator.service.parseError(new FailedJobError(job1))).toEqual({
        title: 'FAILED',
        message: '<pre>DUMMY_ERROR</pre>',
        stackTrace: 'LOGS',
        details: [
          { label: 'Trace', value: 'EXCEPTION' },
          { label: 'Logs Excerpt', value: 'LOGS' },
        ],
        actions: [{
          label: 'View Details',
          route: '/jobs',
          params: { jobId: failedJob.id },
        }],
        logs: job1,
      });

      expect(spectator.service.parseError(new FailedJobError(job2))).toEqual({
        title: 'FAILED',
        message: '<pre>EXCEPTION</pre>',
        stackTrace: 'LOGS',
        details: [
          { label: 'Trace', value: 'EXCEPTION' },
          { label: 'Logs Excerpt', value: 'LOGS' },
        ],
        actions: [{
          label: 'View Details',
          route: '/jobs',
          params: { jobId: failedJob.id },
        }],
        logs: job2,
      });

      expect(spectator.service.parseError(new FailedJobError(job3))).toEqual({
        title: 'FAILED',
        message: 'Unknown error',
        stackTrace: 'LOGS',
        details: [
          { label: 'Logs Excerpt', value: 'LOGS' },
        ],
        actions: [{
          label: 'View Details',
          route: '/jobs',
          params: { jobId: failedJob.id },
        }],
        logs: job3,
      });
    });

    it('uses exc_info type as title when available', () => {
      const jobWithExcType = {
        ...failedJob,
        exc_info: { type: 'CallError', extra: null, repr: '' },
      } as Job;

      const errorReport = spectator.service.parseError(new FailedJobError(jobWithExcType)) as ErrorReport;
      expect(errorReport.title).toBe('CallError');
      expect(errorReport.details).toContainEqual({ label: 'Error Type', value: 'CallError' });
    });

    it('does not include logs excerpt in details when job has no logs_excerpt', () => {
      const jobWithoutLogs = {
        ...failedJob,
        logs_excerpt: null,
      } as Job;

      const errorReport = spectator.service.parseError(new FailedJobError(jobWithoutLogs)) as ErrorReport;
      expect(errorReport.details).not.toContainEqual(
        expect.objectContaining({ label: 'Logs Excerpt' }),
      );
    });

    it('includes API error details and logs excerpt when apiErrorDetails is available', () => {
      const jobWithLogs = {
        ...failedJob,
        logs_excerpt: 'Docker logs here',
      } as Job;
      const failedJobError = new FailedJobError(jobWithLogs);
      failedJobError.apiErrorDetails = {
        errname: 'EFAULT' as ApiErrorName,
        error: 14,
        extra: null,
        reason: 'Some reason',
        trace: {
          class: 'CallError',
          formatted: 'stack trace here',
        },
      } as ApiErrorDetails;

      const errorReport = spectator.service.parseError(failedJobError) as ErrorReport;

      expect(errorReport.title).toBe('CallError');
      expect(errorReport.details).toContainEqual({ label: 'Error Name', value: 'EFAULT' });
      expect(errorReport.details).toContainEqual({ label: 'Error Code', value: 14 });
      expect(errorReport.details).toContainEqual({ label: 'Reason', value: 'Some reason' });
      expect(errorReport.details).toContainEqual({ label: 'Error Class', value: 'CallError' });
      expect(errorReport.details).toContainEqual({ label: 'Trace', value: 'stack trace here' });
      expect(errorReport.details).toContainEqual({ label: 'Logs Excerpt', value: 'Docker logs here' });
    });

    it('parses a failed job with exc info', () => {
      const errorReport = spectator.service.parseError(new FailedJobError({
        ...failedJob,
        exc_info: excInfo,
      } as Job));

      expect(errorReport).toEqual([{
        title: 'Error: path',
        message: 'DUMMY_ERROR',
        stackTrace: 'EXCEPTION',
      }]);
    });

    it('parses a generic JS error', () => {
      const errorReport = spectator.service.parseError(error);

      expect(errorReport).toEqual({
        title: 'Error',
        message: 'Dummy Error',
      });
    });

    it('says how large the data is and what the limit is when a request is too large to send', () => {
      const report = spectator.service.parseError(new RequestTooLargeError('certificate.create', 65_537, 65_536));

      expect(report).toEqual({
        title: 'Data Is Too Large',
        message: 'The data entered is too large to save: 64.01 KiB, and the limit is 64 KiB. '
          + 'Shorten it, or split it into smaller parts and save them separately.',
      });
    });

    it('returns a message for an aborted job', () => {
      const errorReport = spectator.service.parseError(new AbortedJobError({} as Job));

      expect(errorReport).toEqual({
        title: 'Aborted',
        message: 'Job aborted',
      });
    });

    it('shows network error message for ECONNRESET errors', () => {
      const connectionResetError = new ApiCallError({
        message: 'Connection reset error',
        data: {
          errname: ApiErrorName.ConnectionReset,
          error: 104,
          extra: null,
          reason: 'Connection reset by peer',
          trace: { formatted: 'stack trace here' },
        } as ApiErrorDetails,
      } as JsonRpcError);

      const errorReport = spectator.service.parseError(connectionResetError) as ErrorReport;

      expect(errorReport).toMatchObject({
        title: 'Network Error',
        message: 'Network connection was closed or timed out. Try again later.',
        icon: tnIconMarker('cloud-off', 'custom'),
      });
      expect(errorReport).not.toHaveProperty('stackTrace');
      expect(errorReport.details).toBeDefined();
      expect(errorReport.details).toContainEqual({ label: 'Error Name', value: ApiErrorName.ConnectionReset });
      expect(errorReport.details).toContainEqual({ label: 'Error Code', value: 104 });
      expect(errorReport.details).toContainEqual({ label: 'Reason', value: 'Connection reset by peer' });
      expect(errorReport.details).toContainEqual({ label: 'Trace', value: 'stack trace here' });
    });

    it('shows network error message for ETIMEDOUT errors', () => {
      const timedOutError = new ApiCallError({
        message: 'Connection timed out',
        data: {
          errname: ApiErrorName.TimedOut,
          error: 110,
          extra: null,
          reason: 'Connection timed out',
          trace: { formatted: 'stack trace here' },
        } as ApiErrorDetails,
      } as JsonRpcError);

      const errorReport = spectator.service.parseError(timedOutError) as ErrorReport;

      expect(errorReport).toMatchObject({
        title: 'Network Error',
        message: 'Network connection was closed or timed out. Try again later.',
        icon: tnIconMarker('cloud-off', 'custom'),
      });
      expect(errorReport).not.toHaveProperty('stackTrace');
      expect(errorReport.details).toBeDefined();
      expect(errorReport.details).toContainEqual({ label: 'Error Name', value: ApiErrorName.TimedOut });
      expect(errorReport.details).toContainEqual({ label: 'Error Code', value: 110 });
      expect(errorReport.details).toContainEqual({ label: 'Reason', value: 'Connection timed out' });
      expect(errorReport.details).toContainEqual({ label: 'Trace', value: 'stack trace here' });
    });

    it('shows network error message for ENETUNREACH errors', () => {
      const networkUnreachableError = new ApiCallError({
        message: 'Network unreachable',
        data: {
          errname: ApiErrorName.NetworkUnreachable,
          error: 101,
          extra: null,
          reason: 'Network is unreachable',
          trace: { formatted: 'stack trace here' },
        } as ApiErrorDetails,
      } as JsonRpcError);

      const errorReport = spectator.service.parseError(networkUnreachableError) as ErrorReport;

      expect(errorReport).toMatchObject({
        title: 'Network Error',
        message: 'Network resource is not reachable, verify your network settings and health.',
        hint: 'Double check that your nameservers and gateway are properly configured.',
        icon: tnIconMarker('cloud-off', 'custom'),
        actions: [
          {
            label: 'Network Settings',
            route: '/system/network',
          },
        ],
      });
      expect(errorReport).not.toHaveProperty('stackTrace');
      expect(errorReport.details).toBeDefined();
      expect(errorReport.details).toContainEqual({ label: 'Error Name', value: ApiErrorName.NetworkUnreachable });
      expect(errorReport.details).toContainEqual({ label: 'Error Code', value: 101 });
      expect(errorReport.details).toContainEqual({ label: 'Reason', value: 'Network is unreachable' });
      expect(errorReport.details).toContainEqual({ label: 'Trace', value: 'stack trace here' });
    });

    it('includes detailed error information for API errors', () => {
      const apiError = new ApiCallError({
        message: 'API Error',
        data: {
          errname: 'CUSTOM_ERROR' as ApiErrorName,
          error: 500,
          extra: {
            field_name: 'username',
            validation_type: 'required',
          },
          reason: 'Validation failed',
          trace: {
            class: 'ValidationError',
            formatted: 'stack trace here',
          },
        } as ApiErrorDetails,
      } as JsonRpcError);

      const errorReport = spectator.service.parseError(apiError) as ErrorReport;

      expect(errorReport.details).toBeDefined();
      expect(errorReport.details).toContainEqual({ label: 'Error Name', value: 'CUSTOM_ERROR' });
      expect(errorReport.details).toContainEqual({ label: 'Error Code', value: 500 });
      expect(errorReport.details).toContainEqual({ label: 'Reason', value: 'Validation failed' });
      expect(errorReport.details).toContainEqual({ label: 'Error Class', value: 'ValidationError' });
      expect(errorReport.details).toContainEqual({ label: 'Field Name', value: 'username' });
      expect(errorReport.details).toContainEqual({ label: 'Validation Type', value: 'required' });
      expect(errorReport.details).toContainEqual({ label: 'Trace', value: 'stack trace here' });
    });
  });
});
