import { HttpException, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { InvalidRequestError } from '../validation/invalid-request.error.js';
import { ProblemError, toProblemDetails } from './problem-details.js';

function expectProblemShape(problem: ReturnType<typeof toProblemDetails>) {
  expect(typeof problem.type).toBe('string');
  expect(typeof problem.title).toBe('string');
  expect(typeof problem.status).toBe('number');
  expect(typeof problem.code).toBe('string');
}

describe('toProblemDetails', () => {
  it('BASE-R13: toProblemDetails maps each kind of error to its code', () => {
    const fromProblemError = toProblemDetails(new ProblemError('not_found'));
    expect(fromProblemError).toMatchObject({ code: 'not_found', status: 404 });
    expectProblemShape(fromProblemError);

    const fromNotFound = toProblemDetails(new NotFoundException());
    expect(fromNotFound).toMatchObject({ code: 'not_found', status: 404 });
    expectProblemShape(fromNotFound);

    const fromOtherClientError = toProblemDetails(
      new HttpException('payload too large', 413),
    );
    expect(fromOtherClientError).toMatchObject({
      code: 'invalid_request',
      status: 400,
    });
    expectProblemShape(fromOtherClientError);

    const fromUnknown = toProblemDetails(new Error('secret detail zq81'));
    expect(fromUnknown).toMatchObject({ code: 'internal_error', status: 500 });
    expectProblemShape(fromUnknown);
    expect(JSON.stringify(fromUnknown)).not.toContain('secret detail zq81');
  });

  it('BASE-R13: toProblemDetails maps no_current_user to 401 and user_not_found to 404', () => {
    const noCurrentUser = toProblemDetails(new ProblemError('no_current_user'));
    expect(noCurrentUser).toMatchObject({
      status: 401,
      code: 'no_current_user',
      type: 'urn:snitch:problem:no_current_user',
    });
    expectProblemShape(noCurrentUser);

    const userNotFound = toProblemDetails(new ProblemError('user_not_found'));
    expect(userNotFound).toMatchObject({
      status: 404,
      code: 'user_not_found',
      type: 'urn:snitch:problem:user_not_found',
    });
    expectProblemShape(userNotFound);
  });

  it('MEET-R13: toProblemDetails maps not_meeting_owner to 403', () => {
    const notMeetingOwner = toProblemDetails(
      new ProblemError('not_meeting_owner'),
    );

    expect(notMeetingOwner).toMatchObject({
      status: 403,
      code: 'not_meeting_owner',
      type: 'urn:snitch:problem:not_meeting_owner',
    });
    expectProblemShape(notMeetingOwner);
  });

  it('EXT-R2: toProblemDetails maps extraction_in_progress to 409', () => {
    const inProgress = toProblemDetails(
      new ProblemError('extraction_in_progress'),
    );

    expect(inProgress).toMatchObject({
      status: 409,
      code: 'extraction_in_progress',
      type: 'urn:snitch:problem:extraction_in_progress',
      title: 'An extraction of this meeting is already in progress',
    });
    expectProblemShape(inProgress);
  });

  it('BASE-R14: toProblemDetails turns an invalid request into 400 invalid_request listing the paths', () => {
    const schema = z.object({
      name: z.string(),
      address: z.object({ city: z.number() }),
    });
    const result = schema.safeParse({
      name: 'valid-name-r7',
      address: { city: 'submitted-value-hw52' },
    });
    if (result.success) {
      throw new Error('the schema should have rejected the input');
    }

    const problem = toProblemDetails(
      new InvalidRequestError(result.error.issues),
    );

    expect(problem).toMatchObject({ code: 'invalid_request', status: 400 });
    expectProblemShape(problem);
    expect(problem.errors?.map((entry) => entry.path)).toContain(
      'address.city',
    );
    expect(JSON.stringify(problem)).not.toContain('submitted-value-hw52');
  });
});
