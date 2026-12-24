import { describe, expect, it } from "vitest";
import {
  renderAssertionLineNodejs,
  renderRouteMockLineNodejs,
  renderApiAssertionLineNodejs,
} from "@/features/codegen/infrastructure/nodejsCodegen";
import type { RecordedAction } from "@/features/codegen/infrastructure/codegen";

describe("Node.js codegen — Tier 3 actions", () => {
  it("renders routeMock as page.route(...).fulfill(...)", () => {
    const line = renderRouteMockLineNodejs({
      type: "routeMock",
      apiUrl: "**/api/users/me",
      apiMethod: "GET",
      mockStatus: 200,
      mockBody: '{"id":"u1"}',
    });
    expect(line).toBe(
      'await page.route("**/api/users/me", route => route.request().method().toUpperCase() === "GET" ? route.fulfill({ status: 200, contentType: "application/json", body: "{\\"id\\":\\"u1\\"}" }) : route.continue());',
    );
  });

  // Regression (issue #2): the validation-run mock engine is method-aware,
  // so the exported code must be too. A GET-only mock must fulfill GET and
  // let a HEAD request at the same URL continue to the network.
  it("routeMock fulfills only the recorded method and continues others (GET vs HEAD)", async () => {
    const line = renderRouteMockLineNodejs({
      type: "routeMock",
      apiUrl: "**/api/users/me",
      apiMethod: "GET",
      mockStatus: 200,
      mockBody: '{"label":"mock"}',
    });
    expect(line).not.toBeNull();

    // Execute the generated line against a stub page to capture the handler.
    let handler: ((route: unknown) => unknown) | undefined;
    const page = {
      route: async (_pattern: string, h: (route: unknown) => unknown) => {
        handler = h;
      },
    };
    await new Function("page", `return (async () => { ${line} })();`)(page);
    expect(handler).toBeDefined();

    const makeRoute = (method: string) => {
      const calls: string[] = [];
      return {
        calls,
        request: () => ({ method: () => method }),
        fulfill: async () => {
          calls.push("fulfill");
        },
        continue: async () => {
          calls.push("continue");
        },
      };
    };

    const get = makeRoute("GET");
    await handler!(get);
    expect(get.calls).toEqual(["fulfill"]);

    const head = makeRoute("HEAD");
    await handler!(head);
    expect(head.calls).toEqual(["continue"]);
  });

  it("renders apiAssertion as page.request.<method>(url) + status check", () => {
    const line = renderApiAssertionLineNodejs({
      type: "apiAssertion",
      apiMethod: "POST",
      apiUrl: "https://api.example.com/x",
      apiExpectedStatus: 201,
    });
    expect(line).toContain("page.request.post(");
    expect(line).toContain('"https://api.example.com/x"');
    expect(line).toContain("expect(apiResp.status()).toBe(201);");
  });

  it("renders accessibility assertion with @axe-core/playwright", () => {
    const a: RecordedAction = {
      type: "assert",
      assertKind: "accessibility",
      axeImpactLevel: "critical",
    };
    const line = renderAssertionLineNodejs(a);
    expect(line).toContain('import("@axe-core/playwright")');
    expect(line).toContain('new Set(["critical"])');
    expect(line).toContain("axeFailing");
  });

  it("renders visual-baseline as page.toHaveScreenshot with maxDiffPixelRatio", () => {
    const line = renderAssertionLineNodejs({
      type: "assert",
      assertKind: "visual-baseline",
      visualName: "checkout",
      visualThreshold: 0.1,
    });
    expect(line).toBe(
      'await expect(page).toHaveScreenshot("checkout.png", { maxDiffPixelRatio: 0.1 });',
    );
  });

  it("returns null for non-matching action types", () => {
    expect(
      renderRouteMockLineNodejs({ type: "navigate", url: "x" } as RecordedAction),
    ).toBeNull();
    expect(
      renderApiAssertionLineNodejs({ type: "navigate", url: "x" } as RecordedAction),
    ).toBeNull();
  });
});
