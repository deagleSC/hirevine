import assert from "node:assert/strict";
import test from "node:test";
import { loadRoutes, match, vercelConfig } from "./lib.mjs";

const routes = loadRoutes({
  IDENTITY_URL: "https://id.example.com/",
  TEMPLATE_URL: "https://tpl.example.com",
  LISTING_URL: "https://listing.example.com",
  BUILDER_URL: "https://builder.example.com",
  APPLICATION_URL: "https://application.example.com",
  SCREENING_URL: "https://screening.example.com",
  NOTIFICATION_URL: "https://notification.example.com",
  PLAN_URL: "https://plan.example.com",
  ASSESSMENT_URL: "https://assessment.example.com",
  INTERVIEW_URL: "https://interview.example.com",
  OUTCOME_URL: "https://outcome.example.com",
  ANALYTICS_URL: "https://analytics.example.com",
  ADMIN_URL: "https://admin.example.com",
});

test("prefixes route to their service and keep the path", () => {
  assert.equal(match(routes, "/v1/identity/sign-in").service, "identity");
  assert.equal(match(routes, "/v1/identity").service, "identity");
  assert.equal(match(routes, "/v1/identityx/sign-in"), null);
  assert.equal(match(routes, "/v1/unknown/x"), null);
});

test("internal routes are never exposed", () => {
  assert.equal(match(routes, "/internal/outbox/backlog"), null);
  const cfg = vercelConfig(routes);
  assert.equal(cfg.routes[0].status, 404);
  assert.equal(cfg.overrides["404.json"].contentType, "application/problem+json");
  assert.match("/internal/anything", new RegExp(`^${cfg.routes[0].src}$`));
});

test("vercel rewrites use the configured URLs", () => {
  const cfg = vercelConfig(routes);
  const identity = cfg.routes.find((r) => r.src?.startsWith("/v1/identity"));
  assert.equal(identity.dest, "https://id.example.com/v1/identity$1");
});

test("a missing service URL fails the build", () => {
  assert.throws(() => loadRoutes({}), /IDENTITY_URL is not set/);
});

test("the Phase 1 services are routed", () => {
  assert.equal(match(routes, "/v1/listing/listings").service, "listing");
  assert.equal(match(routes, "/v1/builder/threads/x/messages").service, "builder");
});

test("the admin service owns the support and invites prefixes too", () => {
  assert.equal(match(routes, "/v1/support/contact").target, "https://admin.example.com");
  assert.equal(match(routes, "/v1/enquiries").target, "https://admin.example.com");
});
