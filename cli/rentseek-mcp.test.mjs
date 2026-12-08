import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_MCP_URL,
  PUBLIC_FACTS_MCP_URL,
  PACKAGE_VERSION,
  createStdioBridge,
  parseArgs,
  parseSseMessages,
  validateEndpointUrl,
} from "./rentseek-mcp.mjs";

test("parseArgs defaults to canonical RentSeek MCP endpoint", () => {
  const parsed = parseArgs([], {});
  assert.equal(parsed.url, DEFAULT_MCP_URL);
  assert.equal(parsed.apiKey, null);
  assert.equal(parsed.bearerToken, null);
  assert.equal(parsed.showHelp, false);
  assert.equal(parsed.showVersion, false);
});

test("parseArgs supports --public-facts and env/CLI auth options", () => {
  const pub = parseArgs(["--public-facts"], {});
  assert.equal(pub.url, PUBLIC_FACTS_MCP_URL);

  const keyed = parseArgs([], { RENTSEEK_API_KEY: "rsk_live_test123" });
  assert.equal(keyed.apiKey, "rsk_live_test123");
  assert.equal(keyed.bearerToken, null);

  const bearer = parseArgs(["--bearer=tok_abc"], {});
  assert.equal(bearer.bearerToken, "tok_abc");
  assert.equal(bearer.apiKey, null);
});

test("parseArgs rejects dual auth schemes, unknown flags, and insecure remote HTTP", () => {
  assert.throws(
    () => parseArgs(["--api-key", "rsk_live_1", "--bearer", "tok_1"], {}),
    /not both/i
  );
  assert.throws(() => parseArgs(["--bogus"], {}), /Unknown argument/);
  assert.throws(() => validateEndpointUrl("http://rentseek.ing/mcp"), /non-HTTPS/i);
  assert.equal(
    validateEndpointUrl("http://127.0.0.1:3000/mcp"),
    "http://127.0.0.1:3000/mcp"
  );
});

test("parseSseMessages parses single, multi-line, and batched SSE frames", () => {
  const sse = [
    ": keep-alive comment",
    "event: message",
    'data: {"jsonrpc":"2.0","id":1,"result":{"ok":true}}',
    "",
    "event: message",
    'data: {"jsonrpc":"2.0",',
    'data: "id":2,"result":{"n":2}}',
    "",
    "data: [DONE]",
    "",
  ].join("\n");

  const messages = parseSseMessages(sse);
  assert.deepEqual(messages, [
    { jsonrpc: "2.0", id: 1, result: { ok: true } },
    { jsonrpc: "2.0", id: 2, result: { n: 2 } },
  ]);
});

test("createStdioBridge propagates Mcp-Session-Id, X-API-KEY, and parses JSON + SSE responses", async () => {
  const calls = [];
  const stdout = [];

  const fetchImpl = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    if (calls.length === 1) {
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: { protocolVersion: "2025-06-18" },
        }),
        {
          status: 200,
          headers: {
            "content-type": "application/json",
            "mcp-session-id": "sess_abc123",
          },
        }
      );
    }
    if (calls.length === 2) {
      return new Response(null, { status: 202 });
    }
    return new Response(
      'event: message\ndata: {"jsonrpc":"2.0","id":2,"result":{"tools":[]}}\n\n',
      {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      }
    );
  };

  const bridge = createStdioBridge({
    url: DEFAULT_MCP_URL,
    apiKey: "rsk_live_example",
    fetchImpl,
    writeStdout: (line) => stdout.push(JSON.parse(line)),
    writeStderr: () => {},
  });

  await bridge.handleLine(
    JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} })
  );
  await bridge.handleLine(
    JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })
  );
  await bridge.handleLine(
    JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })
  );

  assert.equal(bridge.getSessionId(), "sess_abc123");
  assert.equal(calls.length, 3);
  assert.equal(calls[0].headers["X-API-KEY"], "rsk_live_example");
  assert.equal(calls[0].headers["User-Agent"], `rentseek-mcp/${PACKAGE_VERSION}`);
  assert.equal(calls[0].headers["Mcp-Session-Id"], undefined);
  assert.equal(calls[1].headers["Mcp-Session-Id"], "sess_abc123");
  assert.equal(calls[2].headers["Mcp-Session-Id"], "sess_abc123");

  assert.deepEqual(stdout, [
    { jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-06-18" } },
    { jsonrpc: "2.0", id: 2, result: { tools: [] } },
  ]);
});

test("createStdioBridge emits structured JSON-RPC errors for 401, 402, and invalid JSON", async () => {
  const stdout = [];
  let statusToReturn = 401;

  const fetchImpl = async () =>
    new Response(
      JSON.stringify({
        error: statusToReturn === 402 ? "insufficient_credits" : "unauthorized",
        message: "Upgrade or authenticate at https://rentseek.ing/developers",
      }),
      {
        status: statusToReturn,
        headers: {
          "content-type": "application/json",
          ...(statusToReturn === 401
            ? {
                "www-authenticate": [
                  "Bearer",
                  'resource_metadata="https://rentseek.ing/.well-known/oauth-protected-resource"',
                ].join(" "),
              }
            : {}),
        },
      }
    );

  const bridge = createStdioBridge({
    fetchImpl,
    writeStdout: (line) => stdout.push(JSON.parse(line)),
    writeStderr: () => {},
  });

  await bridge.handleLine("not-valid-json");
  await bridge.handleLine(
    JSON.stringify({ jsonrpc: "2.0", id: 10, method: "tools/call", params: {} })
  );
  statusToReturn = 402;
  await bridge.handleLine(
    JSON.stringify({ jsonrpc: "2.0", id: 11, method: "tools/call", params: {} })
  );

  assert.equal(stdout[0].error.code, -32700);
  assert.equal(stdout[0].id, null);

  assert.equal(stdout[1].id, 10);
  assert.equal(stdout[1].error.code, -32001);
  assert.match(stdout[1].error.data.wwwAuthenticate, /oauth-protected-resource/);

  assert.equal(stdout[2].id, 11);
  assert.equal(stdout[2].error.code, -32002);
  assert.equal(stdout[2].error.data.body.error, "insufficient_credits");
});

test("createStdioBridge emits -32000 instead of crashing on malformed 200 JSON or SSE bodies", async () => {
  const stdout = [];
  let mode = "json";

  const fetchImpl = async () =>
    mode === "json"
      ? new Response("<html>upstream proxy glitch</html>", {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      : new Response("event: message\ndata: {broken-json\n\n", {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        });

  const bridge = createStdioBridge({
    fetchImpl,
    writeStdout: (line) => stdout.push(JSON.parse(line)),
    writeStderr: () => {},
  });

  await bridge.handleLine(
    JSON.stringify({ jsonrpc: "2.0", id: 21, method: "tools/list", params: {} })
  );
  mode = "sse";
  await bridge.handleLine(
    JSON.stringify({ jsonrpc: "2.0", id: 22, method: "tools/list", params: {} })
  );

  assert.equal(stdout.length, 2);
  assert.equal(stdout[0].id, 21);
  assert.equal(stdout[0].error.code, -32000);
  assert.match(stdout[0].error.message, /Malformed JSON response/);

  assert.equal(stdout[1].id, 22);
  assert.equal(stdout[1].error.code, -32000);
  assert.match(stdout[1].error.message, /Malformed SSE payload/);
});

test("CLI entry runs when invoked through a symlinked npm/npx bin path", () => {
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "rentseek-mcp-bin-"));
  const targetScript = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "rentseek-mcp.mjs"
  );
  const symlinkBin = path.join(tmpDir, "rentseek-mcp");

  try {
    symlinkSync(targetScript, symlinkBin);
    const out = execFileSync(symlinkBin, ["--version"], { encoding: "utf8" });
    assert.equal(out.trim(), PACKAGE_VERSION);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
