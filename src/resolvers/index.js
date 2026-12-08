// The issue panel's backend: what the card asks for.
//
// Every resolver returns {ok: true, ...} or {ok: false, reason}, so the panel can always
// show something honest instead of an empty card when Jira refuses a read.
const Resolver = require("@forge/resolver");
const service = require("../lib/service");

const resolver = new Resolver();

/**
 * Wrap a handler so a thrown error becomes a refusal the panel can show.
 *
 * @param {Function} handler The work.
 * @returns {Function} The resolver handler.
 */
function guarded(handler) {
  return async (request) => {
    try {
      return await handler(request);
    } catch (error) {
      return { ok: false, reason: String((error && error.message) || error) };
    }
  };
}

/**
 * The readiness report for one issue.
 */
resolver.define("getShipReadiness", guarded(async (request) => {
  const payload = request.payload || {};
  const report = await service.readinessReport({
    epicKey: payload.epicKey,
    cloudId: (request.context && request.context.cloudId) || (payload.context && payload.context.cloudId) || "",
  });
  return { ok: true, report: report };
}));

/**
 * Only the open blockers.
 */
resolver.define("listBlockers", guarded(async (request) => {
  const payload = request.payload || {};
  const result = await service.blockerList({
    epicKey: payload.epicKey,
    cloudId: (request.context && request.context.cloudId) || "",
  });
  return { ok: true, ...result };
}));

/**
 * A drafted release note, which the panel shows but never posts on its own.
 */
resolver.define("draftReleaseNote", guarded(async (request) => {
  const payload = request.payload || {};
  const result = await service.releaseNoteDraft({
    epicKey: payload.epicKey,
    cloudId: (request.context && request.context.cloudId) || "",
  });
  return { ok: true, ...result };
}));

/**
 * Post the verdict as a comment, after the person confirms in the panel.
 */
resolver.define("postReadinessComment", guarded(async (request) => {
  const payload = request.payload || {};
  const { JiraClient } = require("../lib/jira");
  const report = await service.readinessReport({
    epicKey: payload.epicKey,
    cloudId: (request.context && request.context.cloudId) || "",
  });
  const jira = new JiraClient();
  const comment = await jira.comment(report.issue.key, report.comment);
  return { ok: true, commentId: comment && comment.id, url: report.issue.url, report: report };
}));

module.exports = { handler: resolver.getDefinitions() };
