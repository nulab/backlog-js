import { describe, it, beforeEach, afterEach, expect, vi } from "vitest";
import * as qs from "qs";
import * as backlogjs from "../src/index";
import * as Fixtures from "./fixtures/index";
import { mockRequest, mockPrepare, mockCleanup } from "./mock";

const host = process.env.BACKLOG_HOST || "example.backlog.jp";
const apiKey = process.env.BACKLOG_API_KEY || "apiKey";
const clientId = process.env.BACKLOG_CLIENT_ID || "clientId";
const clientSecret = process.env.BACKLOG_CLIENT_SECRET || "clientSecret";
const redirectUri = process.env.BACKLOG_REDIRECT_URI || "redirectUri";
const state = process.env.BACKLOG_STATE || "state";
const code = process.env.BACKLOG_CODE || "code";
const refreshToken = process.env.BACKLOG_REFRESH_TOKEN || "refreshToken";

const configure = { host, apiKey };
const credentials = { clientId, clientSecret };

describe("OAuth2 API", () => {
  let oauth2 = new backlogjs.OAuth2(credentials);

  beforeEach(() => {
    mockPrepare(`https://${host}`);
  });

  afterEach(() => {
    mockCleanup();
  });

  it("should get web app base url.", () => {
    const expected = `https://${host}/OAuth2AccessRequest.action?client_id=${clientId}&response_type=code&redirect_uri=${redirectUri}&state=${state}`;
    expect(oauth2.getAuthorizationURL({ host, redirectUri, state })).toBe(expected);
  });

  it("should encode parameter values in the authorization url.", () => {
    const redirectUri = "https://app.example.com/callback?tenant=acme&lang=ja";
    const state = "ab+cd/ef==";
    const params = new URL(oauth2.getAuthorizationURL({ host, redirectUri, state })).searchParams;

    expect(params.get("redirect_uri")).toBe(redirectUri);
    expect(params.get("state")).toBe(state);
    expect([...params.keys()]).toEqual(["client_id", "response_type", "redirect_uri", "state"]);
  });

  it("should get access token.", async () => {
    mockRequest({
      method: "POST",
      path: "/api/v2/oauth2/token",
      body: qs.stringify({
        grant_type: "authorization_code",
        code: code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
      }),
      status: 200,
      data: Fixtures.access_token,
      times: 1,
    });
    const data = await oauth2.getAccessToken({
      host,
      code,
      redirectUri,
    });
    expect(data).toEqual(Fixtures.access_token);
  });

  it("should refresh access token.", async () => {
    mockRequest({
      method: "POST",
      path: "/api/v2/oauth2/token",
      body: qs.stringify({
        grant_type: "refresh_token",
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
      }),
      status: 200,
      data: Fixtures.access_token,
      times: 1,
    });
    const data = await oauth2.refreshAccessToken({
      host,
      refreshToken,
    });
    expect(data).toEqual(Fixtures.access_token);
  });
});

describe("Backlog API", () => {
  let backlog = new backlogjs.Backlog(configure);

  beforeEach(() => {
    mockPrepare(`https://${host}`);
  });

  afterEach(() => {
    mockCleanup();
  });

  it("should get web app base url.", () => {
    expect(backlog.webAppBaseURL).toBe(`https://${configure.host}`);
  });

  it("should get rest base url.", () => {
    expect(backlog.restBaseURL).toBe(`https://${configure.host}/api/v2`);
  });

  it("should convert object to query string.", () => {
    const query = (backlog as any).toQueryString({
      userId: "test01",
      password: "pazzword",
      name: "testuser",
      mailAddress: "testuser@example.com",
      roleType: backlogjs.Types.NormalRoleType.Admin,
    });
    expect(query).toBe(
      "userId=test01&password=pazzword&name=testuser&mailAddress=testuser%40example.com&roleType=1",
    );
  });

  it("should convert object(array) to query string.", () => {
    const query = (backlog as any).toQueryString({
      activityTypeId: [
        backlogjs.Types.ActivityType.IssueCreated,
        backlogjs.Types.ActivityType.IssueUpdated,
        backlogjs.Types.ActivityType.IssueCommented,
      ],
      minId: 1,
      maxId: 2,
      count: 3,
      order: "asc",
    });
    expect(query).toBe(
      "activityTypeId%5B%5D=1&activityTypeId%5B%5D=2&activityTypeId%5B%5D=3&minId=1&maxId=2&count=3&order=asc",
    );
  });

  it("should convert custom field arrays to indexed query string.", () => {
    const query = (backlog as any).toQueryString({
      customField_123: ["value1", "value2", "value3"],
      customField_456: ["option1", "option2"],
      customField_456_otherValue: "option1",
      normalField: "normalValue",
      customField_789: "singleValue",
      // The following arrays should remain in default bracket format
      activityTypeId: [1, 2, 3],
      statusId: ["open", "in-progress"],
      categoryId: [100, 200],
      assigneeId: [5, 10],
      // Close-but-not-quite prefixes must also use the default behavior
      customFields: ["should", "use", "brackets"],
      custom_field_999: ["not", "indexed"],
      customfield_lower: ["also", "brackets"],
    });

    // CustomField-prefixed arrays should use numbered indices; everything else keeps bracket format
    const expected =
      "customField_123%5B0%5D=value1&customField_123%5B1%5D=value2&customField_123%5B2%5D=value3&customField_456%5B0%5D=option1&customField_456%5B1%5D=option2&customField_456_otherValue=option1&normalField=normalValue&customField_789=singleValue&activityTypeId%5B%5D=1&activityTypeId%5B%5D=2&activityTypeId%5B%5D=3&statusId%5B%5D=open&statusId%5B%5D=in-progress&categoryId%5B%5D=100&categoryId%5B%5D=200&assigneeId%5B%5D=5&assigneeId%5B%5D=10&customFields%5B%5D=should&customFields%5B%5D=use&customFields%5B%5D=brackets&custom_field_999%5B%5D=not&custom_field_999%5B%5D=indexed&customfield_lower%5B%5D=also&customfield_lower%5B%5D=brackets";
    expect(query).toBe(expected);
  });

  it("should get space.", async () => {
    mockRequest({
      method: "GET",
      path: "/api/v2/space",
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: Fixtures.space,
      times: 1,
    });
    const data = await backlog.getSpace();
    expect(data).toEqual(Fixtures.space);
  });

  it("should get projects.", async () => {
    mockRequest({
      method: "GET",
      path: "/api/v2/projects",
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: Fixtures.projects,
      times: 1,
    });
    const data = await backlog.getProjects();
    expect(data).toEqual(Fixtures.projects);
  });

  it("should add a project with grandchildIssueEnabled.", async () => {
    const params: backlogjs.Option.Project.PostProjectParams = {
      name: "test",
      key: "TEST",
      chartEnabled: false,
      subtaskingEnabled: true,
      grandchildIssueEnabled: true,
      textFormattingRule: "markdown",
    };
    mockRequest({
      method: "POST",
      path: "/api/v2/projects",
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: Fixtures.project,
      times: 1,
    });
    const data = await backlog.postProject(params);
    expect(data).toEqual(Fixtures.project);
    expect(data.grandchildIssueEnabled).toBe(true);
  });

  it("should update a project with grandchildIssueEnabled.", async () => {
    const params: backlogjs.Option.Project.PatchProjectParams = {
      grandchildIssueEnabled: true,
    };
    mockRequest({
      method: "PATCH",
      path: "/api/v2/projects/TEST",
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: Fixtures.project,
      times: 1,
    });
    const data = await backlog.patchProject("TEST", params);
    expect(data.grandchildIssueEnabled).toBe(true);
  });

  it("should get a project with grandchildIssueEnabled.", async () => {
    mockRequest({
      method: "GET",
      path: "/api/v2/projects/TEST",
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: Fixtures.project,
      times: 1,
    });
    const data = await backlog.getProject("TEST");
    expect(data).toEqual(Fixtures.project);
    expect(data.grandchildIssueEnabled).toBe(true);
  });

  it("should get the licence with grandchildIssueEnabled.", async () => {
    mockRequest({
      method: "GET",
      path: "/api/v2/space/licence",
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: Fixtures.license,
      times: 1,
    });
    const data = await backlog.getLicence();
    expect(data).toEqual(Fixtures.license);
    expect(data.grandchildIssueEnabled).toBe(true);
  });

  it("should get issues with childIssueSummary expand and grandchild parentChild type.", async () => {
    const query = {
      parentChild: backlogjs.Option.Issue.ParentChildType.GrandchildOnly,
      expand: ["childIssueSummary"],
    };
    const issue = {
      id: 1,
      projectId: 1,
      issueKey: "TEST-1",
      keyId: 1,
      summary: "grandchild",
      childIssueSummary: { total: 3, closed: 1 },
    };
    mockRequest({
      method: "GET",
      path: "/api/v2/issues",
      query,
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: [issue],
      times: 1,
    });
    const data = await backlog.getIssues({
      parentChild: backlogjs.Option.Issue.ParentChildType.GrandchildOnly,
      expand: ["childIssueSummary"],
    });
    expect(data).toEqual([issue]);
    expect(data[0].childIssueSummary).toEqual({ total: 3, closed: 1 });
  });

  it("should get a single issue with childIssueSummary expand.", async () => {
    const issue = {
      id: 1,
      projectId: 1,
      issueKey: "TEST-1",
      keyId: 1,
      summary: "grandchild",
      childIssueSummary: { total: 3, closed: 1 },
    };
    mockRequest({
      method: "GET",
      path: "/api/v2/issues/TEST-1",
      query: { expand: ["childIssueSummary"] },
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: issue,
      times: 1,
    });
    const data = await backlog.getIssue("TEST-1", {
      expand: ["childIssueSummary"],
    });
    expect(data).toEqual(issue);
    expect(data.childIssueSummary).toEqual({ total: 3, closed: 1 });
  });

  it("should get related issues.", async () => {
    const relatedIssues = [
      {
        id: 2,
        projectId: 1,
        issueKey: "TEST-2",
        keyId: 2,
        summary: "related",
        type: "RELATES",
      },
      {
        id: 3,
        projectId: 1,
        issueKey: "TEST-3",
        keyId: 3,
        summary: "related too",
        type: "RELATES",
      },
    ];
    mockRequest({
      method: "GET",
      path: "/api/v2/issues/TEST-1/relatedIssues",
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: relatedIssues,
      times: 1,
    });
    const data = await backlog.getRelatedIssues("TEST-1");
    expect(data).toEqual(relatedIssues);
    expect(data[0].type).toBe("RELATES");
  });

  it("should add a related issue.", async () => {
    const relatedIssue = {
      id: 2,
      projectId: 1,
      issueKey: "TEST-2",
      keyId: 2,
      summary: "related",
      type: "RELATES",
    };
    mockRequest({
      method: "POST",
      path: "/api/v2/issues/TEST-1/relatedIssues",
      reqHeaders: { "Backlog-API-Key": apiKey },
      body: qs.stringify({ targetIssueId: 2 }),
      status: 200,
      data: relatedIssue,
      times: 1,
    });
    const data = await backlog.addRelatedIssue("TEST-1", { targetIssueId: 2 });
    expect(data).toEqual(relatedIssue);
  });

  it("should remove a related issue.", async () => {
    const relatedIssue = {
      id: 2,
      projectId: 1,
      issueKey: "TEST-2",
      keyId: 2,
      summary: "related",
      type: "RELATES",
    };
    mockRequest({
      method: "DELETE",
      path: "/api/v2/issues/TEST-1/relatedIssues/2",
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: relatedIssue,
      times: 1,
    });
    const data = await backlog.removeRelatedIssue("TEST-1", 2);
    expect(data).toEqual(relatedIssue);
  });

  it("should serialize the expand parameter using bracket array format.", () => {
    const query = (backlog as any).toQueryString({
      parentChild: backlogjs.Option.Issue.ParentChildType.GrandchildOnly,
      expand: ["childIssueSummary"],
    });
    expect(query).toBe("parentChild=5&expand%5B%5D=childIssueSummary");
  });

  it("should get space activities.", async () => {
    const query: backlogjs.Option.Space.GetActivitiesParams = {
      activityTypeId: [
        backlogjs.Types.ActivityType.IssueCreated,
        backlogjs.Types.ActivityType.IssueUpdated,
        backlogjs.Types.ActivityType.IssueCommented,
      ],
      minId: 1,
      maxId: 10,
      count: 5,
      order: "desc",
    };
    mockRequest({
      method: "GET",
      path: "/api/v2/space/activities",
      query,
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: [],
      times: 1,
    });
    await backlog.getSpaceActivities(query);
  });

  it("should mark notification as read (204 No Content)", async () => {
    const notificationId = 1234;

    mockRequest({
      method: "POST",
      path: `/api/v2/notifications/${notificationId}/markAsRead`,
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 204, // No Content
      data: [],
      times: 1,
    });

    const data = await backlog.markAsReadNotification(notificationId);
    // Should resolve without error and without any value
    expect(data).toBeUndefined();
  });

  it("should get documents.", async () => {
    mockRequest({
      method: "GET",
      path: "/api/v2/documents",
      query: { offset: 0 },
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: Fixtures.documents,
      times: 1,
    });
    const data = await backlog.getDocuments({ offset: 0 });
    expect(data).toEqual(Fixtures.documents);
  });

  it("should get document tree.", async () => {
    const projectIdOrKey = "1";
    mockRequest({
      method: "GET",
      path: `/api/v2/documents/tree`,
      query: { projectIdOrKey },
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: Fixtures.documentTree,
      times: 1,
    });
    const data = await backlog.getDocumentTree(projectIdOrKey);
    expect(data).toEqual(Fixtures.documentTree);
    // The API returns projectId as a number, not a string.
    expect(typeof data.projectId).toBe("number");
  });

  it("should get a document.", async () => {
    const documentId = "01939983409c79d5a06a49859789e38f";
    mockRequest({
      method: "GET",
      path: `/api/v2/documents/${documentId}`,
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: Fixtures.document,
      times: 1,
    });
    const data = await backlog.getDocument(documentId);
    expect(data).toEqual(Fixtures.document);
  });

  it("should get document comments.", async () => {
    const documentId = "01939983409c79d5a06a49859789e38f";
    mockRequest({
      method: "GET",
      path: `/api/v2/documents/${documentId}/comments`,
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: Fixtures.documentComments,
      times: 1,
    });
    const data = await backlog.getDocumentComments(documentId);
    expect(data).toEqual(Fixtures.documentComments);
  });

  it("should download a document attachment.", async () => {
    const documentId = "01939983409c79d5a06a49859789e38f";
    const attachmentId = 22067;
    mockRequest({
      method: "GET",
      path: `/api/v2/documents/${documentId}/attachments/${attachmentId}`,
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: "dummy",
      headers: {
        "Content-Disposition": "attachment; filename*=UTF-8''test.png",
      },
      times: 1,
    });
    const data = await backlog.downloadDocumentAttachment(documentId, attachmentId);
    expect(data).toHaveProperty("filename", "test.png");
  });

  // Measured against a live Backlog space: it always uses the extended notation
  // and percent-encodes anything that needs it, so `%20`, `%3B` and `%2530` are
  // what an ordinary filename arrives as.
  it.each([
    ["attachment; filename*=UTF-8''shot.png", "shot.png"],
    ["attachment; filename*=UTF-8''%E5%9B%B3%E9%9D%A2.png", "図面.png"],
    ["attachment; filename*=UTF-8''a%20b.csv", "a b.csv"],
    ["attachment; filename*=UTF-8''q1%3Bsummary.csv", "q1;summary.csv"],
    ["attachment; filename*=UTF-8''20%2530report.csv", "20%30report.csv"],
  ])("should read the filename Backlog sends in %j", async (disposition, expected) => {
    const issueIdOrKey = "BLG-1";
    const attachmentId = 3;
    mockRequest({
      method: "GET",
      path: `/api/v2/issues/${issueIdOrKey}/attachments/${attachmentId}`,
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: "dummy",
      headers: { "Content-Disposition": disposition },
      times: 1,
    });
    const data = await backlog.getIssueAttachment(issueIdOrKey, attachmentId);
    expect(data).toHaveProperty("filename", expected);
  });

  // Shapes RFC 6266 permits that Backlog does not send, so the client does not
  // depend on one server's habits.
  it.each([
    ['attachment; filename="report.png"', "report.png"],
    ["attachment; filename=report.png", "report.png"],
    ["attachment; filename*=UTF-8''%E5%9B%B3%E9%9D%A2.png", "図面.png"],
    // RFC 6266: `filename*` wins when a header carries both.
    ["attachment; filename=\"fallback.png\"; filename*=UTF-8''%E5%9B%B3.png", "図.png"],
    // A quoted value may contain the delimiter.
    ['attachment; filename="quarter;summary.pdf"', "quarter;summary.pdf"],
    ['attachment; filename="20%30report.pdf"', "20%30report.pdf"],
    // RFC 5987 does not allow a quoted ext-value, but servers send one.
    ["attachment; filename*=\"UTF-8''%E5%9B%B3.png\"", "図.png"],
    ['attachment; filename="  spaced.png  "', "  spaced.png  "],
    ["attachment; filename=  spaced.png  ", "spaced.png"],
    ['attachment; filename="a\\"b.png"', 'a"b.png'],
    ["attachment;filename=nospace.png", "nospace.png"],
    ["attachment", ""],
  ])("should read the filename from %j", async (disposition, expected) => {
    const issueIdOrKey = "BLG-1";
    const attachmentId = 1;
    mockRequest({
      method: "GET",
      path: `/api/v2/issues/${issueIdOrKey}/attachments/${attachmentId}`,
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: "dummy",
      headers: { "Content-Disposition": disposition },
      times: 1,
    });
    const data = await backlog.getIssueAttachment(issueIdOrKey, attachmentId);
    expect(data).toHaveProperty("filename", expected);
  });

  // Measured against a live space: Backlog sends a bare media type, with no
  // charset parameter, so the value compares directly.
  it.each([
    ["image/png", "shot.png"],
    ["text/csv", "data.csv"],
  ])("should expose the %j Content-Type", async (contentType, name) => {
    const issueIdOrKey = "BLG-1";
    const attachmentId = 4;
    mockRequest({
      method: "GET",
      path: `/api/v2/issues/${issueIdOrKey}/attachments/${attachmentId}`,
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: "dummy",
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename*=UTF-8''${name}`,
      },
      times: 1,
    });
    const data = await backlog.getIssueAttachment(issueIdOrKey, attachmentId);
    expect(data).toHaveProperty("contentType", contentType);
    expect(data).toHaveProperty("filename", name);
  });

  it("should return an empty contentType when the header is absent.", async () => {
    const issueIdOrKey = "BLG-1";
    const attachmentId = 5;
    mockRequest({
      method: "GET",
      path: `/api/v2/issues/${issueIdOrKey}/attachments/${attachmentId}`,
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: "dummy",
      times: 1,
    });
    const data = await backlog.getIssueAttachment(issueIdOrKey, attachmentId);
    expect(data).toHaveProperty("contentType", "");
  });

  it("should return an empty filename when the header is absent.", async () => {
    const issueIdOrKey = "BLG-1";
    const attachmentId = 2;
    mockRequest({
      method: "GET",
      path: `/api/v2/issues/${issueIdOrKey}/attachments/${attachmentId}`,
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: "dummy",
      times: 1,
    });
    const data = await backlog.getIssueAttachment(issueIdOrKey, attachmentId);
    expect(data).toHaveProperty("filename", "");
  });

  it("should add a document.", async () => {
    mockRequest({
      method: "POST",
      path: "/api/v2/documents",
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: Fixtures.document,
      times: 1,
    });
    const data = await backlog.addDocument({
      projectId: 1,
      title: "ドキュメント機能へようこそ",
      content: "hello",
    });
    expect(data).toEqual(Fixtures.document);
  });

  describe("Document updates", () => {
    const documentId = "01939983409c79d5a06a49859789e38f";
    const path = `/api/v2/documents/${documentId}`;
    const reqHeaders = {
      "Backlog-API-Key": apiKey,
      "Content-Type": "application/x-www-form-urlencoded",
    };
    const updatedDocument: backlogjs.Entity.Document.UpdatedDocument = {
      id: documentId,
      projectId: 1,
      title: "Document title",
      json: null,
      plain: null,
      statusId: 1,
      emoji: null,
      createdUserId: null,
      created: "2026-08-29T01:05:54Z",
      updatedUserId: 1,
      updated: "2026-08-29T01:07:02Z",
    };

    it.each([
      [{ title: "" }, "title=", { ...updatedDocument, title: "", emoji: "📝" }],
      [{ emoji: "" }, "emoji=", updatedDocument],
      [
        { title: "Notes & tasks", emoji: "📝" },
        "title=Notes%20%26%20tasks&emoji=%F0%9F%93%9D",
        { ...updatedDocument, title: "Notes & tasks", emoji: "📝" },
      ],
    ] as const)(
      "should send only the requested metadata fields (%j).",
      async (params, body, data) => {
        mockRequest({ method: "PATCH", path, reqHeaders, body, status: 200, data, times: 1 });

        await expect(backlog.updateDocument(documentId, params)).resolves.toEqual(data);
      },
    );

    it("should reject a metadata update with no fields.", async () => {
      await expect(backlog.updateDocument(documentId, {})).rejects.toThrow(
        "Specify title or emoji.",
      );
    });

    it("should replace the document body and return the update result.", async () => {
      const content = "# Heading\n\nMarkdown with & and + 📝";
      const data: backlogjs.Entity.Document.UpdateDocumentContentResponse = {
        ...updatedDocument,
        json: { type: "doc" },
        plain: `${content}\n`,
        code: null,
        markdownIsFallback: false,
      };
      mockRequest({
        method: "PATCH",
        path: `${path}/content`,
        reqHeaders,
        body: `content=${encodeURIComponent(content)}`,
        status: 200,
        data,
        times: 1,
      });

      const client = backlogjs.createClient(configure);
      await expect(backlogjs.updateDocumentContent(client, documentId, content)).resolves.toEqual(
        data,
      );
    });

    it("should expose the conflict reason when the document changed during an update.", async () => {
      const data = {
        errors: [{ message: "Document changed", code: 7, moreInfo: "DOCUMENT_CHANGED" }],
      };
      mockRequest({
        method: "PATCH",
        path: `${path}/content`,
        reqHeaders,
        body: "content=",
        status: 409,
        data,
        times: 1,
      });

      await expect(backlog.updateDocumentContent(documentId, "")).rejects.toMatchObject({
        name: "BacklogApiError",
        status: 409,
        body: data,
      });
    });
  });

  it("should add a document attachment.", async () => {
    const documentId = "01939983409c79d5a06a49859789e38f";
    const attachment = Fixtures.documentAttachments[0];
    mockRequest({
      method: "POST",
      path: `/api/v2/documents/${documentId}/attachments`,
      // The API reads the upload only from the multipart field named "file".
      // undici hands the matcher the FormData itself, not a serialized string.
      body: (body) => {
        const file = (body as unknown as FormData).get("file");
        return file instanceof File && file.name === "test.png";
      },
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: attachment,
      times: 1,
    });
    const form = new FormData();
    form.append("file", new Blob(["test"]), "test.png");
    const data = await backlog.addDocumentAttachment(documentId, form);
    expect(data).toEqual(attachment);
  });

  it("should delete a document.", async () => {
    const documentId = "01939983409c79d5a06a49859789e38f";
    mockRequest({
      method: "DELETE",
      path: `/api/v2/documents/${documentId}`,
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: Fixtures.document,
      times: 1,
    });
    const data = await backlog.deleteDocument(documentId);
    expect(data).toEqual(Fixtures.document);
  });

  it("should remove star.", async () => {
    const starId = 123;
    mockRequest({
      method: "DELETE",
      path: `/api/v2/stars/${starId}`,
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 204,
      data: [],
      times: 1,
    });
    const data = await backlog.removeStar(starId);
    // Should resolve without error and without any value
    expect(data).toBeUndefined();
  });
});

describe("Standalone functions", () => {
  const client = backlogjs.createClient(configure);

  beforeEach(() => {
    mockPrepare(`https://${host}`);
  });

  afterEach(() => {
    mockCleanup();
  });

  // Every method is written in two places, so catch one added to only the class.
  it("should export a function for every Backlog method.", () => {
    const methods = Object.getOwnPropertyNames(backlogjs.Backlog.prototype).filter(
      (name) => name !== "constructor",
    );
    const missing = methods.filter(
      (name) => typeof (backlogjs as Record<string, unknown>)[name] !== "function",
    );
    expect(missing).toEqual([]);
  });

  it("should get space.", async () => {
    mockRequest({
      method: "GET",
      path: "/api/v2/space",
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: Fixtures.space,
      times: 1,
    });
    const data = await backlogjs.getSpace(client);
    expect(data).toEqual(Fixtures.space);
  });

  it("should download a file.", async () => {
    const issueIdOrKey = "BLG-1";
    const attachmentId = 3;
    mockRequest({
      method: "GET",
      path: `/api/v2/issues/${issueIdOrKey}/attachments/${attachmentId}`,
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: "dummy",
      headers: { "Content-Disposition": "attachment; filename*=UTF-8''shot.png" },
      times: 1,
    });
    const data = await backlogjs.getIssueAttachment(client, issueIdOrKey, attachmentId);
    expect(data).toHaveProperty("filename", "shot.png");
  });

  it("should upload a file.", async () => {
    const fileInfo = { id: 1, name: "test.txt", size: 4 };
    mockRequest({
      method: "POST",
      path: "/api/v2/space/attachment",
      reqHeaders: { "Backlog-API-Key": apiKey },
      status: 200,
      data: fileInfo,
      times: 1,
    });
    const form = new FormData();
    form.append("file", new Blob(["test"]), "test.txt");
    const data = await backlogjs.postSpaceAttachment(client, form);
    expect(data).toEqual(fileInfo);
  });

  it("should reject the same configure the Backlog class rejects.", () => {
    expect(() => backlogjs.createClient({ host, apiKey: "key\r\nX-Injected: 1" })).toThrow(
      "Invalid apiKey",
    );
  });
});

describe("HTTP redirects", () => {
  const host = "space.example";
  const origin = `https://${host}`;
  const oauth = new backlogjs.OAuth2({ clientId: "client", clientSecret: "secret" });

  afterEach(() => mockCleanup());

  it.each([
    {
      method: "GET",
      path: "/api/v2/space",
      status: 301,
      target: origin,
      send: () => new backlogjs.Backlog({ host, accessToken: "token" }).getSpace(),
    },
    {
      method: "GET",
      path: "/api/v2/space",
      status: 302,
      send: () => new backlogjs.Backlog({ host, apiKey: "key" }).getSpace(),
    },
    {
      method: "POST",
      path: "/api/v2/oauth2/token",
      status: 307,
      send: () => oauth.refreshAccessToken({ host, refreshToken: "refresh" }),
    },
    {
      method: "POST",
      path: "/api/v2/oauth2/token",
      status: 308,
      send: () => oauth.getAccessToken({ host, code: "code" }),
    },
  ])(
    "rejects $status on $method $path without contacting the target",
    async ({ method, path, status, send, target = "https://other.example" }) => {
      const agent = mockPrepare(origin);
      agent
        .get(origin)
        .intercept({ method, path })
        .reply(status, "", {
          headers: { location: target + "/destination" },
        });
      const contacted = vi.fn(() => ({ statusCode: 200, data: "{}" }));
      agent.get(target).intercept({ method: /.*/, path: "/destination" }).reply(contacted);

      await expect(send()).rejects.toThrow();
      expect(contacted).not.toHaveBeenCalled();
      expect(agent.pendingInterceptors().map((entry) => entry.path)).toEqual(["/destination"]);
    },
  );
});

describe("Custom fetch option", () => {
  it("should use the provided fetch function instead of global fetch", async () => {
    let capturedUrl: string | undefined;
    const customFetch: typeof globalThis.fetch = (input, _init) => {
      capturedUrl = input as string;
      return Promise.resolve(
        new Response(JSON.stringify(Fixtures.space), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    };

    const client = new backlogjs.Backlog({ host, apiKey, fetch: customFetch });
    const data = await client.getSpace();
    expect(capturedUrl).not.toBeUndefined();
    expect(capturedUrl!.includes("/api/v2/space")).toBe(true);
    expect(data).toEqual(Fixtures.space);
  });

  it("should send the apiKey as the Backlog-API-Key header, not in the query string", async () => {
    let capturedUrl: string | undefined;
    let capturedHeaders: HeadersInit | undefined;
    const customFetch: typeof globalThis.fetch = (input, init) => {
      capturedUrl = input as string;
      capturedHeaders = init?.headers;
      return Promise.resolve(
        new Response(JSON.stringify(Fixtures.space), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    };

    const client = new backlogjs.Backlog({ host, apiKey, fetch: customFetch });
    await client.getSpace();
    expect((capturedHeaders as Record<string, string>)["Backlog-API-Key"]).toBe(apiKey);
    expect(capturedUrl!.includes("apiKey=")).toBe(false);
  });

  it("should reject an apiKey containing control characters (CR/LF)", () => {
    expect(() => new backlogjs.Backlog({ host, apiKey: "evil\r\nX-Injected: 1" })).toThrow(
      /Invalid apiKey/,
    );
    expect(() => new backlogjs.Backlog({ host, apiKey: "bad\x00nul" })).toThrow(/Invalid apiKey/);
  });

  it("should send the provided userAgent as the User-Agent header", async () => {
    let capturedHeaders: HeadersInit | undefined;
    const customFetch: typeof globalThis.fetch = (_input, init) => {
      capturedHeaders = init?.headers;
      return Promise.resolve(
        new Response(JSON.stringify(Fixtures.space), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    };

    const userAgent = "backlog-mcp-server/1.2.3";
    const client = new backlogjs.Backlog({ host, apiKey, fetch: customFetch, userAgent });
    await client.getSpace();
    expect((capturedHeaders as Record<string, string>)["User-Agent"]).toBe(userAgent);
  });

  it("should not set a User-Agent header when userAgent is not provided", async () => {
    let capturedHeaders: HeadersInit | undefined;
    const customFetch: typeof globalThis.fetch = (_input, init) => {
      capturedHeaders = init?.headers;
      return Promise.resolve(
        new Response(JSON.stringify(Fixtures.space), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    };

    const client = new backlogjs.Backlog({ host, apiKey, fetch: customFetch });
    await client.getSpace();
    expect((capturedHeaders as Record<string, string>)["User-Agent"]).toBeUndefined();
  });

  it("should reject a userAgent containing control characters (CR/LF)", () => {
    expect(
      () => new backlogjs.Backlog({ host, apiKey, userAgent: "evil\r\nX-Injected: 1" }),
    ).toThrow(/Invalid userAgent/);
    expect(() => new backlogjs.Backlog({ host, apiKey, userAgent: "bad\x00nul" })).toThrow(
      /Invalid userAgent/,
    );
  });

  it("should accept a normal userAgent", () => {
    expect(
      () => new backlogjs.Backlog({ host, apiKey, userAgent: "backlog-mcp-server/1.2.3" }),
    ).not.toThrow();
  });

  it("should use the provided fetch function in OAuth2.getAccessToken", async () => {
    let capturedUrl: string | undefined;
    const customFetch: typeof globalThis.fetch = (input, _init) => {
      capturedUrl = input as string;
      return Promise.resolve(
        new Response(JSON.stringify(Fixtures.access_token), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    };

    const oauth2 = new backlogjs.OAuth2(credentials, undefined, customFetch);
    const data = await oauth2.getAccessToken({ host, code });
    expect(capturedUrl).not.toBeUndefined();
    expect(capturedUrl!.includes("/api/v2/oauth2/token")).toBe(true);
    expect(data).toEqual(Fixtures.access_token);
  });

  it("should use the provided fetch function in OAuth2.refreshAccessToken", async () => {
    let capturedUrl: string | undefined;
    const customFetch: typeof globalThis.fetch = (input, _init) => {
      capturedUrl = input as string;
      return Promise.resolve(
        new Response(JSON.stringify(Fixtures.access_token), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    };

    const oauth2 = new backlogjs.OAuth2(credentials, undefined, customFetch);
    const data = await oauth2.refreshAccessToken({ host, refreshToken });
    expect(capturedUrl).not.toBeUndefined();
    expect(capturedUrl!.includes("/api/v2/oauth2/token")).toBe(true);
    expect(data).toEqual(Fixtures.access_token);
  });
});

describe("Unbound fetch", () => {
  // Mimics runtimes such as Cloudflare Workers, where the native fetch throws
  // when called with a `this` other than the global object.
  const thisSensitiveFetch = function (this: unknown) {
    if (this !== undefined && this !== globalThis) {
      return Promise.reject(new TypeError("Illegal invocation"));
    }
    return Promise.resolve(
      new Response(JSON.stringify(Fixtures.space), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
  } as typeof globalThis.fetch;

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should not call the global fetch as a method of the client", async () => {
    vi.stubGlobal("fetch", thisSensitiveFetch);
    const client = new backlogjs.Backlog({ host, apiKey });
    await expect(client.getSpace()).resolves.toEqual(Fixtures.space);
  });

  it("should not call the provided fetch as a method of the client", async () => {
    const client = new backlogjs.Backlog({ host, apiKey, fetch: thisSensitiveFetch });
    await expect(client.getSpace()).resolves.toEqual(Fixtures.space);
  });

  it("should not call the global fetch as a method in OAuth2", async () => {
    vi.stubGlobal("fetch", thisSensitiveFetch);
    const oauth2 = new backlogjs.OAuth2(credentials);
    await expect(oauth2.getAccessToken({ host, code })).resolves.toEqual(Fixtures.space);
  });
});

describe("ParentChildType", () => {
  const { ParentChildType } = backlogjs.Option.Issue;

  it("keeps the deprecated aliases pointing at the same values", () => {
    expect(ParentChildType.ChildOrGrandchild).toBe(ParentChildType.Child);
    expect(ParentChildType.ChildOrGrandchild).toBe(2);
    expect(ParentChildType.HasChildren).toBe(ParentChildType.Parent);
    expect(ParentChildType.HasChildren).toBe(4);
    expect(ParentChildType.Standalone).toBe(ParentChildType.NotChildNotParent);
    expect(ParentChildType.Standalone).toBe(3);
  });

  it("maps the grandchild-related values to the documented numbers", () => {
    expect(ParentChildType.GrandchildOnly).toBe(5);
    expect(ParentChildType.ChildOnly).toBe(6);
    expect(ParentChildType.TopLevelOnly).toBe(7);
    expect(ParentChildType.ExcludeGrandchild).toBe(8);
    expect(ParentChildType.ExcludeTopLevel).toBe(9);
    expect(ParentChildType.LeafOnly).toBe(10);
  });
});
