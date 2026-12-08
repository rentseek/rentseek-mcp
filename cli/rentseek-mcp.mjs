#!/usr/bin/env node
import { realpathSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

export const DEFAULT_MCP_URL = "https://rentseek.ing/mcp";
export const PUBLIC_FACTS_MCP_URL = "https://rentseek.ing/mcp/public-facts";
export const PACKAGE_VERSION = "0.2.0";

const LOCALHOST_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function validateEndpointUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid MCP endpoint URL: ${rawUrl}`);
  }

  const isLocal = LOCALHOST_HOSTNAMES.has(parsed.hostname);
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLocal)) {
    throw new Error(
      `Refusing non-HTTPS remote MCP endpoint: ${rawUrl}. Use https:// (or http://localhost for local development).`
    );
  }

  return parsed.toString();
}

export function parseArgs(argv, env = process.env) {
  let url = env.RENTSEEK_MCP_URL?.trim() || DEFAULT_MCP_URL;
  let apiKey = env.RENTSEEK_API_KEY?.trim() || "";
  let bearerToken = env.RENTSEEK_ACCESS_TOKEN?.trim() || "";
  let showHelp = false;
  let showVersion = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      showHelp = true;
    } else if (arg === "--version" || arg === "-v") {
      showVersion = true;
    } else if (arg === "--public-facts") {
      url = PUBLIC_FACTS_MCP_URL;
    } else if (arg === "--url") {
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        throw new Error("--url requires an endpoint URL argument");
      }
      url = next.trim();
      i += 1;
    } else if (arg.startsWith("--url=")) {
      url = arg.slice("--url=".length).trim();
    } else if (arg === "--api-key") {
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        throw new Error("--api-key requires a value");
      }
      apiKey = next.trim();
      i += 1;
    } else if (arg.startsWith("--api-key=")) {
      apiKey = arg.slice("--api-key=".length).trim();
    } else if (arg === "--bearer") {
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        throw new Error("--bearer requires a value");
      }
      bearerToken = next.trim();
      i += 1;
    } else if (arg.startsWith("--bearer=")) {
      bearerToken = arg.slice("--bearer=".length).trim();
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (apiKey && bearerToken) {
    throw new Error(
      "Provide either RENTSEEK_API_KEY/--api-key OR RENTSEEK_ACCESS_TOKEN/--bearer, not both."
    );
  }

  return {
    url: validateEndpointUrl(url),
    apiKey: apiKey || null,
    bearerToken: bearerToken || null,
    showHelp,
    showVersion,
  };
}

export function parseSseMessages(sseText) {
  const messages = [];
  const normalized = sseText.replace(/\r\n/g, "\n");
  const blocks = normalized.split("\n\n");

  for (const block of blocks) {
    const dataLines = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).replace(/^ /, ""));
      }
    }
    if (dataLines.length === 0) {
      continue;
    }
    const payload = dataLines.join("\n").trim();
    if (!payload || payload === "[DONE]") {
      continue;
    }
    messages.push(JSON.parse(payload));
  }

  return messages;
}

function buildJsonRpcError(id, code, message, data) {
  return {
    jsonrpc: "2.0",
    id,
    error: {
      code,
      message,
      ...(data !== undefined ? { data } : {}),
    },
  };
}

function mapHttpStatusToRpcCode(status) {
  if (status === 401 || status === 403) {
    return -32001;
  }
  if (status === 402) {
    return -32002;
  }
  return -32000;
}

export function createStdioBridge({
  url = DEFAULT_MCP_URL,
  apiKey = null,
  bearerToken = null,
  fetchImpl = globalThis.fetch,
  writeStdout = (line) => process.stdout.write(`${line}\n`),
  writeStderr = (line) => process.stderr.write(`${line}\n`),
} = {}) {
  const validatedUrl = validateEndpointUrl(url);
  let sessionId = null;

  function emit(message) {
    writeStdout(JSON.stringify(message));
  }

  async function handleLine(rawLine) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      return;
    }

    let request;
    try {
      request = JSON.parse(trimmed);
    } catch (error) {
      emit(
        buildJsonRpcError(
          null,
          -32700,
          "Parse error: invalid JSON on stdin",
          error instanceof Error ? error.message : String(error)
        )
      );
      return;
    }

    const hasId =
      request !== null &&
      typeof request === "object" &&
      !Array.isArray(request) &&
      Object.prototype.hasOwnProperty.call(request, "id") &&
      request.id !== undefined;

    const headers = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "User-Agent": `rentseek-mcp/${PACKAGE_VERSION}`,
    };

    if (sessionId) {
      headers["Mcp-Session-Id"] = sessionId;
    }
    if (apiKey) {
      headers["X-API-KEY"] = apiKey;
    } else if (bearerToken) {
      headers.Authorization = `Bearer ${bearerToken}`;
    }

    let response;
    try {
      response = await fetchImpl(validatedUrl, {
        method: "POST",
        headers,
        body: JSON.stringify(request),
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      if (hasId) {
        emit(
          buildJsonRpcError(
            request.id,
            -32000,
            `Failed to reach RentSeek MCP endpoint: ${detail}`
          )
        );
      } else {
        writeStderr(`[rentseek-mcp] network error: ${detail}`);
      }
      return;
    }

    const nextSessionId = response.headers.get("mcp-session-id");
    if (nextSessionId) {
      sessionId = nextSessionId;
    }

    if (response.status === 202 || response.status === 204) {
      return;
    }

    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    const rawBody = await response.text();

    if (!response.ok) {
      let parsedBody = rawBody;
      if (contentType.includes("application/json")) {
        try {
          parsedBody = JSON.parse(rawBody);
        } catch {
          parsedBody = rawBody;
        }
      }
      if (
        parsedBody &&
        typeof parsedBody === "object" &&
        parsedBody.jsonrpc === "2.0" &&
        parsedBody.error
      ) {
        emit(parsedBody);
        return;
      }

      const wwwAuthenticate = response.headers.get("www-authenticate");
      const errorData = {
        status: response.status,
        ...(wwwAuthenticate ? { wwwAuthenticate } : {}),
        body: parsedBody,
      };
      if (hasId) {
        emit(
          buildJsonRpcError(
            request.id,
            mapHttpStatusToRpcCode(response.status),
            `RentSeek MCP HTTP ${response.status}`,
            errorData
          )
        );
      } else {
        writeStderr(`[rentseek-mcp] HTTP ${response.status}: ${rawBody.slice(0, 300)}`);
      }
      return;
    }

    if (!rawBody.trim()) {
      return;
    }

    if (contentType.includes("text/event-stream")) {
      let events;
      try {
        events = parseSseMessages(rawBody);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        if (hasId) {
          emit(
            buildJsonRpcError(
              request.id,
              -32000,
              `Malformed SSE payload from RentSeek MCP: ${detail}`
            )
          );
        } else {
          writeStderr(`[rentseek-mcp] malformed SSE payload: ${detail}`);
        }
        return;
      }
      for (const msg of events) {
        emit(msg);
      }
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      if (hasId) {
        emit(
          buildJsonRpcError(
            request.id,
            -32000,
            `Malformed JSON response from RentSeek MCP: ${detail}`
          )
        );
      } else {
        writeStderr(`[rentseek-mcp] malformed JSON response: ${detail}`);
      }
      return;
    }
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        emit(item);
      }
    } else {
      emit(parsed);
    }
  }

  return {
    handleLine,
    getSessionId: () => sessionId,
  };
}

function printHelp() {
  process.stdout.write(`rentseek-mcp v${PACKAGE_VERSION}

Zero-dependency stdio-to-Streamable-HTTP bridge for the RentSeek Evidence MCP server.

Usage:
  npx -y rentseek-mcp [options]

Options:
  --url <url>       Override remote MCP URL (default: ${DEFAULT_MCP_URL})
  --public-facts    Connect to the free no-auth endpoint (${PUBLIC_FACTS_MCP_URL})
  --api-key <key>   Authenticate via X-API-KEY (or set RENTSEEK_API_KEY)
  --bearer <token>  Authenticate via OAuth Bearer token (or set RENTSEEK_ACCESS_TOKEN)
  -v, --version     Print version
  -h, --help        Show this help text

Docs: https://rentseek.ing/api/mcp.md
`);
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2), process.env);
  } catch (error) {
    process.stderr.write(
      `[rentseek-mcp] ${error instanceof Error ? error.message : String(error)}\n`
    );
    process.exitCode = 2;
    return;
  }

  if (options.showHelp) {
    printHelp();
    return;
  }
  if (options.showVersion) {
    process.stdout.write(`${PACKAGE_VERSION}\n`);
    return;
  }

  const bridge = createStdioBridge({
    url: options.url,
    apiKey: options.apiKey,
    bearerToken: options.bearerToken,
  });

  const rl = createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  // Process messages sequentially so Mcp-Session-Id from initialize is captured before later calls.
  for await (const line of rl) {
    await bridge.handleLine(line);
  }
}

function isMainModule() {
  if (!process.argv[1]) {
    return false;
  }
  const modulePath = fileURLToPath(import.meta.url);
  try {
    return realpathSync(process.argv[1]) === realpathSync(modulePath);
  } catch {
    return path.resolve(process.argv[1]) === modulePath;
  }
}

if (isMainModule()) {
  await main();
}
