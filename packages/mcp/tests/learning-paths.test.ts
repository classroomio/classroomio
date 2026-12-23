import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ClassroomIoApiClient } from '../src/api-client';
import { registerLearningPathTools } from '../src/tools/learning-paths';

const API_URL = 'https://api.test';
const PATH_ID = '11111111-1111-4111-8111-111111111111';
const COURSE_ID = '22222222-2222-4222-8222-222222222222';
const MEMBER_ID = '33333333-3333-4333-8333-333333333333';
const PROFILE_ID = '44444444-4444-4444-8444-444444444444';
const SHORT_PATH_ID = 'AbCd1234';
const PATH_ROOT = `/public-api/v1/learning-paths/${PATH_ID}`;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function createClient() {
  return new ClassroomIoApiClient({
    CLASSROOMIO_API_URL: API_URL,
    CLASSROOMIO_API_KEY: 'key-1',
    CLASSROOMIO_USER_AGENT: 'test'
  } as never);
}

type ToolResult = {
  content: Array<{ type: string; text?: string; data?: string; mimeType?: string; resource?: Record<string, string> }>;
};

type RegisteredTool = {
  description: string;
  annotations: Record<string, unknown>;
  handler: (args: Record<string, unknown>) => Promise<ToolResult>;
};

function registerTools(apiClient: ClassroomIoApiClient) {
  const tools = new Map<string, RegisteredTool>();
  const server = {
    tool: (
      name: string,
      description: string,
      _shape: unknown,
      annotations: Record<string, unknown>,
      handler: RegisteredTool['handler']
    ) => {
      tools.set(name, { description, annotations, handler });
    }
  };

  registerLearningPathTools(server as never, apiClient);

  return tools;
}

type RecordedRequest = {
  method: string;
  pathname: string;
  query: Record<string, string>;
  body: unknown;
};

function recordedRequest(fetchMock: ReturnType<typeof vi.fn>, callIndex = 0): RecordedRequest {
  const [url, init] = fetchMock.mock.calls[callIndex] as [URL | string, RequestInit];
  const requestedUrl = new URL(String(url));
  const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;

  return {
    method: init.method ?? 'GET',
    pathname: requestedUrl.pathname,
    query: Object.fromEntries(requestedUrl.searchParams),
    body
  };
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false };
const WRITE_IDEMPOTENT = { readOnlyHint: false, destructiveHint: false, idempotentHint: true };
const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true };

describe('ClassroomIoApiClient learning paths', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('listOrgLearningPaths passes every filter and keeps pagination next to data', async () => {
    const pagination = { page: 2, limit: 10, total: 11, totalPages: 2 };
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: [{ id: PATH_ID }], pagination }));

    const result = await createClient().listOrgLearningPaths({
      page: 2,
      limit: 10,
      search: 'react',
      status: 'published',
      enrollment: 'none',
      completion: 'high',
      sort: 'courses',
      order: 'asc'
    });

    expect(result).toEqual({ data: [{ id: PATH_ID }], pagination });
    expect(recordedRequest(fetchMock)).toMatchObject({
      method: 'GET',
      pathname: '/public-api/v1/learning-paths',
      query: {
        page: '2',
        limit: '10',
        search: 'react',
        status: 'published',
        enrollment: 'none',
        completion: 'high',
        sort: 'courses',
        order: 'asc'
      }
    });
  });

  it('listLearningPathMembers keeps pagination and enrolledTotal next to data', async () => {
    const pagination = { page: 1, limit: 20, total: 1, totalPages: 1 };
    fetchMock.mockResolvedValue(
      jsonResponse({ success: true, data: [{ id: MEMBER_ID }], pagination, enrolledTotal: 7 })
    );

    const result = await createClient().listLearningPathMembers(PATH_ID, { status: 'IN_PROGRESS' });

    expect(result).toEqual({ data: [{ id: MEMBER_ID }], pagination, enrolledTotal: 7 });
    expect(recordedRequest(fetchMock)).toMatchObject({
      pathname: `${PATH_ROOT}/members`,
      query: { status: 'IN_PROGRESS' }
    });
  });

  it('encodes path, course, member and job ids into separate URL segments', async () => {
    fetchMock.mockImplementation(async () => jsonResponse({ success: true, data: {} }));
    const client = createClient();

    await client.removeLearningPathCourse('a b', 'c/d');
    await client.removeLearningPathMember('a b', 'e?f');
    await client.getLearningPathBulkEnrollmentStatus('a b', 'job#1', 3);

    expect(String(fetchMock.mock.calls[0][0])).toBe(`${API_URL}/public-api/v1/learning-paths/a%20b/courses/c%2Fd`);
    expect(String(fetchMock.mock.calls[1][0])).toBe(`${API_URL}/public-api/v1/learning-paths/a%20b/members/e%3Ff`);
    expect(String(fetchMock.mock.calls[2][0])).toBe(
      `${API_URL}/public-api/v1/learning-paths/a%20b/bulk-enrollment/job%231?pollCount=3`
    );
  });

  it('surfaces API errors with status, code and field', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ success: false, error: 'Nope', code: 'VALIDATION_ERROR', field: 'cost' }, 400)
    );

    await expect(createClient().getLearningPath(PATH_ID)).rejects.toMatchObject({
      message: 'Nope',
      status: 400,
      code: 'VALIDATION_ERROR',
      field: 'cost'
    });
  });

  it('downloadLearningPathCertificate returns the file as base64 with its content type', async () => {
    fetchMock.mockResolvedValue(
      new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'application/pdf' } })
    );

    const file = await createClient().downloadLearningPathCertificate(PATH_ID, MEMBER_ID, 'pdf');

    expect(file).toEqual({ base64: Buffer.from([1, 2, 3]).toString('base64'), mimeType: 'application/pdf' });
    expect(recordedRequest(fetchMock)).toMatchObject({
      method: 'GET',
      pathname: `${PATH_ROOT}/certificates/${MEMBER_ID}/download`,
      query: { format: 'pdf' }
    });
  });

  it('exportLearningPathReportCsv returns the CSV file with its name and content type', async () => {
    fetchMock.mockResolvedValue(
      new Response('student,course\nAda,Intro', {
        status: 200,
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': 'attachment; filename="report-1.csv"'
        }
      })
    );

    const file = await createClient().exportLearningPathReportCsv(PATH_ID);

    expect(file).toEqual({ fileName: 'report-1.csv', mimeType: 'text/csv', csv: 'student,course\nAda,Intro' });
    expect(recordedRequest(fetchMock)).toMatchObject({
      method: 'GET',
      pathname: `${PATH_ROOT}/report/export`
    });
  });

  it('listLearningPathCourseExercises reads the path course exercises', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: [{ id: MEMBER_ID, title: 'Quiz' }] }));

    const result = await createClient().listLearningPathCourseExercises(PATH_ID, COURSE_ID);

    expect(result).toEqual([{ id: MEMBER_ID, title: 'Quiz' }]);
    expect(recordedRequest(fetchMock)).toMatchObject({
      method: 'GET',
      pathname: `${PATH_ROOT}/courses/${COURSE_ID}/exercises`
    });
  });

  it('exportLearningPathReportCsv surfaces a failed export as an API error', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: false, error: 'Nope', code: 'FORBIDDEN' }, 403));

    await expect(createClient().exportLearningPathReportCsv(PATH_ID)).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN'
    });
  });

  it('downloadLearningPathCertificate surfaces a failed download as an API error', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: false, error: 'No certificate', code: 'NOT_FOUND' }, 404));

    await expect(createClient().downloadLearningPathCertificate(PATH_ID, MEMBER_ID, 'png')).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND'
    });
  });
});

type ToolCase = {
  tool: string;
  args: Record<string, unknown>;
  annotations: Record<string, unknown>;
  request: Partial<RecordedRequest>;
};

const TOOL_CASES: ToolCase[] = [
  {
    tool: 'list_org_learning_paths',
    args: { status: 'unpublished', sort: 'last_updated_at', order: 'desc' },
    annotations: READ_ONLY,
    request: {
      method: 'GET',
      pathname: '/public-api/v1/learning-paths',
      query: { page: '1', limit: '20', status: 'unpublished', sort: 'last_updated_at', order: 'desc' }
    }
  },
  {
    tool: 'get_learning_path',
    args: { pathId: PATH_ID },
    annotations: READ_ONLY,
    request: { method: 'GET', pathname: PATH_ROOT }
  },
  {
    tool: 'create_learning_path',
    args: { name: 'Onboarding', description: 'First week' },
    annotations: WRITE,
    request: {
      method: 'POST',
      pathname: '/public-api/v1/learning-paths',
      body: { name: 'Onboarding', description: 'First week' }
    }
  },
  {
    tool: 'update_learning_path',
    args: { pathId: PATH_ID, slug: 'onboarding', currency: 'USD', welcomeEmailMessage: null, isPublished: true },
    annotations: WRITE_IDEMPOTENT,
    request: {
      method: 'PATCH',
      pathname: PATH_ROOT,
      body: { slug: 'onboarding', currency: 'USD', welcomeEmailMessage: null, isPublished: true }
    }
  },
  {
    tool: 'update_learning_path_landing_page',
    args: { pathId: PATH_ID, landingPage: { title: 'Learn it all' } },
    annotations: WRITE_IDEMPOTENT,
    request: { method: 'PATCH', pathname: PATH_ROOT, body: { landingPage: { title: 'Learn it all' } } }
  },
  {
    tool: 'delete_learning_path',
    args: { pathId: PATH_ID },
    annotations: DESTRUCTIVE,
    request: { method: 'DELETE', pathname: PATH_ROOT }
  },
  {
    tool: 'list_learning_path_available_courses',
    args: { pathId: PATH_ID, search: 'intro' },
    annotations: READ_ONLY,
    request: {
      method: 'GET',
      pathname: `${PATH_ROOT}/available-courses`,
      query: { search: 'intro', page: '1', limit: '20' }
    }
  },
  {
    tool: 'add_learning_path_courses',
    args: { pathId: PATH_ID, courseIds: [COURSE_ID] },
    annotations: WRITE,
    request: { method: 'POST', pathname: `${PATH_ROOT}/courses`, body: { courseIds: [COURSE_ID] } }
  },
  {
    tool: 'reorder_learning_path_courses',
    args: { pathId: PATH_ID, courseIds: [COURSE_ID] },
    annotations: WRITE_IDEMPOTENT,
    request: { method: 'PUT', pathname: `${PATH_ROOT}/courses/order`, body: { courseIds: [COURSE_ID] } }
  },
  {
    tool: 'remove_learning_path_course',
    args: { pathId: PATH_ID, courseId: COURSE_ID },
    annotations: DESTRUCTIVE,
    request: { method: 'DELETE', pathname: `${PATH_ROOT}/courses/${COURSE_ID}` }
  },
  {
    tool: 'update_learning_path_course',
    args: { pathId: PATH_ID, courseId: COURSE_ID, isActive: false, dueKind: 'relative_to_enrolment', dueDays: 14 },
    annotations: WRITE_IDEMPOTENT,
    request: {
      method: 'PATCH',
      pathname: `${PATH_ROOT}/courses/${COURSE_ID}`,
      body: { isActive: false, dueKind: 'relative_to_enrolment', dueDays: 14 }
    }
  },
  {
    tool: 'list_learning_path_course_exercises',
    args: { pathId: PATH_ID, courseId: COURSE_ID },
    annotations: READ_ONLY,
    request: { method: 'GET', pathname: `${PATH_ROOT}/courses/${COURSE_ID}/exercises` }
  },
  {
    tool: 'list_learning_path_members',
    args: { pathId: PATH_ID, roleId: 3, status: 'COMPLETED' },
    annotations: READ_ONLY,
    request: {
      method: 'GET',
      pathname: `${PATH_ROOT}/members`,
      query: { page: '1', limit: '20', roleId: '3', status: 'COMPLETED' }
    }
  },
  {
    tool: 'get_learning_path_member',
    args: { pathId: PATH_ID, memberId: MEMBER_ID },
    annotations: READ_ONLY,
    request: { method: 'GET', pathname: `${PATH_ROOT}/members/${MEMBER_ID}` }
  },
  {
    tool: 'add_learning_path_members',
    args: {
      pathId: PATH_ID,
      members: [
        { email: 'learner@example.com', roleId: 3 },
        { profileId: PROFILE_ID, roleId: 2 }
      ]
    },
    annotations: WRITE,
    request: {
      method: 'POST',
      pathname: `${PATH_ROOT}/members`,
      body: {
        members: [
          { email: 'learner@example.com', roleId: 3 },
          { profileId: PROFILE_ID, roleId: 2 }
        ],
        sendEmail: true
      }
    }
  },
  {
    tool: 'get_learning_path_bulk_enrollment_status',
    args: { pathId: PATH_ID, jobId: 'job-1', pollCount: 2 },
    annotations: READ_ONLY,
    request: { method: 'GET', pathname: `${PATH_ROOT}/bulk-enrollment/job-1`, query: { pollCount: '2' } }
  },
  {
    tool: 'update_learning_path_member_role',
    args: { pathId: PATH_ID, memberId: MEMBER_ID, roleId: 2 },
    annotations: WRITE_IDEMPOTENT,
    request: { method: 'PATCH', pathname: `${PATH_ROOT}/members/${MEMBER_ID}`, body: { roleId: 2 } }
  },
  {
    tool: 'remove_learning_path_member',
    args: { pathId: PATH_ID, memberId: MEMBER_ID },
    annotations: DESTRUCTIVE,
    request: { method: 'DELETE', pathname: `${PATH_ROOT}/members/${MEMBER_ID}` }
  },
  {
    tool: 'get_learning_path_invite_link',
    args: { pathId: PATH_ID },
    annotations: READ_ONLY,
    request: { method: 'GET', pathname: `${PATH_ROOT}/invite-link` }
  },
  {
    tool: 'create_learning_path_invite_link',
    args: { pathId: PATH_ID },
    annotations: WRITE_IDEMPOTENT,
    request: { method: 'POST', pathname: `${PATH_ROOT}/invite-link` }
  },
  {
    tool: 'set_learning_path_invite_link_revoked',
    args: { pathId: PATH_ID, isRevoked: true },
    annotations: DESTRUCTIVE,
    request: { method: 'PATCH', pathname: `${PATH_ROOT}/invite-link`, body: { isRevoked: true } }
  },
  {
    tool: 'get_learning_path_analytics',
    args: { pathId: PATH_ID },
    annotations: READ_ONLY,
    request: { method: 'GET', pathname: `${PATH_ROOT}/analytics` }
  },
  {
    tool: 'list_learning_path_certificates',
    args: { pathId: PATH_ID, search: 'ada' },
    annotations: READ_ONLY,
    request: { method: 'GET', pathname: `${PATH_ROOT}/certificates`, query: { page: '1', limit: '20', search: 'ada' } }
  },
  {
    tool: 'export_learning_path_report',
    args: { pathId: PATH_ID },
    annotations: READ_ONLY,
    request: { method: 'GET', pathname: `${PATH_ROOT}/report` }
  },
  {
    tool: 'list_learning_path_enrollment_rules',
    args: { pathId: PATH_ID },
    annotations: READ_ONLY,
    request: { method: 'GET', pathname: `${PATH_ROOT}/enrollment-rules` }
  },
  {
    tool: 'add_learning_path_enrollment_rule',
    args: { pathId: PATH_ID, kind: 'COHORT', cohortId: PROFILE_ID },
    annotations: WRITE,
    request: {
      method: 'POST',
      pathname: `${PATH_ROOT}/enrollment-rules`,
      body: { kind: 'COHORT', cohortId: PROFILE_ID }
    }
  },
  {
    tool: 'remove_learning_path_enrollment_rule',
    args: { pathId: PATH_ID, ruleId: MEMBER_ID },
    annotations: DESTRUCTIVE,
    request: { method: 'DELETE', pathname: `${PATH_ROOT}/enrollment-rules/${MEMBER_ID}` }
  },
  {
    tool: 'set_learning_path_tags',
    args: { pathId: PATH_ID, tagIds: [COURSE_ID] },
    annotations: WRITE_IDEMPOTENT,
    request: { method: 'PUT', pathname: `${PATH_ROOT}/tags`, body: { tagIds: [COURSE_ID] } }
  }
];

describe('learning path tools', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock
      .mockReset()
      .mockImplementation(async () =>
        jsonResponse({ success: true, data: {}, pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } })
      );
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('registers exactly the learning path tools, each with its expected annotation', () => {
    const tools = registerTools(createClient());
    const expectedAnnotations = Object.fromEntries(TOOL_CASES.map((toolCase) => [toolCase.tool, toolCase.annotations]));

    expect(Object.fromEntries([...tools].map(([name, tool]) => [name, tool.annotations]))).toEqual({
      ...expectedAnnotations,
      download_learning_path_certificate: READ_ONLY
    });
  });

  it('states who the API key creator must be in every description', () => {
    const tools = registerTools(createClient());

    for (const [name, tool] of tools) {
      expect(tool.description, name).toMatch(/API key creator must be|Org admins see every path/);
    }
  });

  it('tells the agent that a student member gets a 404 while the path is unpublished', () => {
    const tools = registerTools(createClient());

    expect(tools.get('get_learning_path')!.description).toMatch(/404 while the path itself is unpublished/);
  });

  it('get_learning_path surfaces the 404 a student member gets for an unpublished path', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ success: false, error: 'Learning path not found', code: 'LEARNING_PATH_NOT_FOUND' }, 404)
    );
    const tools = registerTools(createClient());

    await expect(tools.get('get_learning_path')!.handler({ pathId: PATH_ID })).rejects.toMatchObject({
      status: 404,
      code: 'LEARNING_PATH_NOT_FOUND'
    });
  });

  it.each(TOOL_CASES)('$tool calls $request.method $request.pathname', async ({ tool, args, request }) => {
    const tools = registerTools(createClient());

    await tools.get(tool)!.handler(args);

    expect(fetchMock).toHaveBeenCalledOnce();
    const recorded = recordedRequest(fetchMock);
    expect(recorded.method).toBe(request.method);
    expect(recorded.pathname).toBe(request.pathname);
    expect(recorded.query).toEqual(request.query ?? {});
    expect(recorded.body).toEqual(request.body);
  });

  it.each(['../organization/courses', 'abc?x=1', 'abc#frag', 'short'])(
    'rejects malformed path id %s before any request',
    async (pathId) => {
      const tools = registerTools(createClient());

      await expect(tools.get('get_learning_path')!.handler({ pathId })).rejects.toThrow();
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it.each([PATH_ID, SHORT_PATH_ID])('accepts a UUID or 8-character public id (%s)', async (pathId) => {
    const tools = registerTools(createClient());

    await tools.get('get_learning_path')!.handler({ pathId });

    expect(recordedRequest(fetchMock).pathname).toBe(`/public-api/v1/learning-paths/${pathId}`);
  });

  it('rejects a member with neither profileId nor email before any request', async () => {
    const tools = registerTools(createClient());

    await expect(
      tools.get('add_learning_path_members')!.handler({ pathId: PATH_ID, members: [{ roleId: 3 }] })
    ).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('update_learning_path_course drops requirement fields the kind does not use', async () => {
    const tools = registerTools(createClient());

    await tools.get('update_learning_path_course')!.handler({
      pathId: PATH_ID,
      courseId: COURSE_ID,
      requirement: { kind: 'progress', minProgressPercent: 80, exerciseId: MEMBER_ID }
    });

    expect(recordedRequest(fetchMock).body).toEqual({ requirement: { kind: 'progress', minProgressPercent: 80 } });
  });

  it('update_learning_path_course rejects a relative due date without dueDays before any request', async () => {
    const tools = registerTools(createClient());

    await expect(
      tools
        .get('update_learning_path_course')!
        .handler({ pathId: PATH_ID, courseId: COURSE_ID, dueKind: 'relative_to_unlock' })
    ).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('list_learning_path_members passes the overdue and source filters', async () => {
    const tools = registerTools(createClient());

    await tools.get('list_learning_path_members')!.handler({ pathId: PATH_ID, overdue: true, source: 'RULE' });

    expect(recordedRequest(fetchMock).query).toEqual({ page: '1', limit: '20', overdue: 'true', source: 'RULE' });
  });

  it('add_learning_path_enrollment_rule requires a cohort id for a cohort before any request', async () => {
    const tools = registerTools(createClient());

    await expect(
      tools.get('add_learning_path_enrollment_rule')!.handler({ pathId: PATH_ID, kind: 'COHORT' })
    ).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a role other than student or tutor before any request', async () => {
    const tools = registerTools(createClient());

    await expect(
      tools.get('update_learning_path_member_role')!.handler({ pathId: PATH_ID, memberId: MEMBER_ID, roleId: 1 })
    ).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('list_org_learning_paths returns data with pagination as JSON text', async () => {
    const pagination = { page: 1, limit: 20, total: 1, totalPages: 1 };
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: [{ id: PATH_ID }], pagination }));
    const tools = registerTools(createClient());

    const result = await tools.get('list_org_learning_paths')!.handler({});

    expect(JSON.parse(result.content[0].text!)).toEqual({ data: [{ id: PATH_ID }], pagination });
  });

  it('export_learning_path_report with csv format returns the report file as a resource', async () => {
    fetchMock.mockResolvedValue(
      new Response('student,course\nAda,Intro', {
        status: 200,
        headers: { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename="report-1.csv"' }
      })
    );
    const tools = registerTools(createClient());

    const result = await tools.get('export_learning_path_report')!.handler({ pathId: PATH_ID, format: 'csv' });

    expect(result.content).toEqual([
      {
        type: 'resource',
        resource: {
          uri: `classroomio://learning-paths/${PATH_ID}/report-1.csv`,
          mimeType: 'text/csv',
          text: 'student,course\nAda,Intro'
        }
      }
    ]);
    expect(recordedRequest(fetchMock).pathname).toBe(`${PATH_ROOT}/report/export`);
  });

  it('export_learning_path_report rejects an unknown format before any request', async () => {
    const tools = registerTools(createClient());

    await expect(
      tools.get('export_learning_path_report')!.handler({ pathId: PATH_ID, format: 'xml' })
    ).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('download_learning_path_certificate returns a PNG as image content', async () => {
    fetchMock.mockResolvedValue(
      new Response(new Uint8Array([9]), { status: 200, headers: { 'content-type': 'image/png' } })
    );
    const tools = registerTools(createClient());

    const result = await tools
      .get('download_learning_path_certificate')!
      .handler({ pathId: PATH_ID, memberId: MEMBER_ID, format: 'png' });

    expect(result.content).toEqual([
      { type: 'image', data: Buffer.from([9]).toString('base64'), mimeType: 'image/png' }
    ]);
    expect(recordedRequest(fetchMock).query).toEqual({ format: 'png' });
  });

  it('download_learning_path_certificate returns a PDF as an embedded resource', async () => {
    fetchMock.mockResolvedValue(
      new Response(new Uint8Array([7]), { status: 200, headers: { 'content-type': 'application/pdf' } })
    );
    const tools = registerTools(createClient());

    const result = await tools
      .get('download_learning_path_certificate')!
      .handler({ pathId: PATH_ID, memberId: MEMBER_ID });

    expect(result.content[0]).toEqual({
      type: 'resource',
      resource: {
        uri: `classroomio://learning-paths/${PATH_ID}/certificates/${MEMBER_ID}.pdf`,
        mimeType: 'application/pdf',
        blob: Buffer.from([7]).toString('base64')
      }
    });
  });

  function lastRequest() {
    const [url, init] = fetchMock.mock.calls.at(-1)!;
    const requestedUrl = new URL(String(url));

    return {
      method: (init as RequestInit).method,
      pathname: requestedUrl.pathname,
      query: Object.fromEntries(requestedUrl.searchParams),
      body: (init as RequestInit).body ? JSON.parse(String((init as RequestInit).body)) : undefined
    };
  }
});
