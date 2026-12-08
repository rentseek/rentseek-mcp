import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const PKG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO_ROOT = path.resolve(PKG_DIR, "..", "..");

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

const AGENT_PLUGIN_ALLOWED_KEYS = new Set([
  "$schema",
  "name",
  "version",
  "description",
  "author",
  "homepage",
  "repository",
  "license",
  "keywords",
  "extensions",
]);
const AGENT_PLUGIN_NAME_RE = /^(?!.*(?:--|\.\.))[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/;

function validateAgentPluginManifest(doc) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return false;
  }
  if (doc.$schema !== "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json") {
    return false;
  }
  if (
    typeof doc.name !== "string" ||
    doc.name.length < 1 ||
    doc.name.length > 64 ||
    !AGENT_PLUGIN_NAME_RE.test(doc.name)
  ) {
    return false;
  }
  for (const key of Object.keys(doc)) {
    if (!AGENT_PLUGIN_ALLOWED_KEYS.has(key)) {
      return false;
    }
  }
  if (doc.author !== undefined) {
    if (!doc.author || typeof doc.author !== "object" || Array.isArray(doc.author)) {
      return false;
    }
    for (const key of Object.keys(doc.author)) {
      if (
        !["name", "email", "url"].includes(key) ||
        typeof doc.author[key] !== "string"
      ) {
        return false;
      }
    }
  }
  return true;
}

function validateAgentMcpManifest(doc) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return false;
  }
  const keys = Object.keys(doc);
  if (keys.some((k) => k !== "$schema" && k !== "mcpServers")) {
    return false;
  }
  if (doc.$schema !== "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json") {
    return false;
  }
  if (
    !doc.mcpServers ||
    typeof doc.mcpServers !== "object" ||
    Array.isArray(doc.mcpServers)
  ) {
    return false;
  }
  for (const server of Object.values(doc.mcpServers)) {
    if (!server || typeof server !== "object" || Array.isArray(server)) {
      return false;
    }
    if (server.type === "streamable-http" || server.type === "sse") {
      if (typeof server.url !== "string" || server.url.length === 0) {
        return false;
      }
      for (const k of Object.keys(server)) {
        if (!["type", "url", "headers"].includes(k)) {
          return false;
        }
      }
    } else if (server.type === "stdio") {
      if (typeof server.command !== "string" || server.command.length === 0) {
        return false;
      }
      for (const k of Object.keys(server)) {
        if (!["type", "command", "args", "env", "cwd"].includes(k)) {
          return false;
        }
      }
    } else {
      return false;
    }
  }
  return true;
}

function validateGlamaManifest(doc) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return false;
  }
  if (!Array.isArray(doc.maintainers) || doc.maintainers.length === 0) {
    return false;
  }
  if (doc.maintainers.some((m) => typeof m !== "string" || !m.trim())) {
    return false;
  }
  return new Set(doc.maintainers).size === doc.maintainers.length;
}

test("Agent Plugins 1.0.0 plugin.json and mcp.json pass schema validation with negative controls", () => {
  const pluginJson = readJson(path.join(PKG_DIR, "plugin.json"));
  assert.equal(validateAgentPluginManifest(pluginJson), true);
  assert.equal(pluginJson.name, "rentseek-evidence");
  const openaiPres = pluginJson.extensions?.["com.openai"]?.presentation;
  assert.ok(openaiPres?.logo && existsSync(path.join(PKG_DIR, openaiPres.logo)));
  assert.ok(openaiPres?.icon && existsSync(path.join(PKG_DIR, openaiPres.icon)));
  const iconHeader = readFileSync(path.join(PKG_DIR, openaiPres.icon)).subarray(0, 8);
  assert.deepEqual(
    [...iconHeader],
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    "expected plugin icon to be a valid PNG"
  );

  // Negative controls: unknown keys and invalid slugs must fail
  assert.equal(
    validateAgentPluginManifest({ ...pluginJson, mcpServers: "./mcp.json" }),
    false
  );
  assert.equal(
    validateAgentPluginManifest({ ...pluginJson, name: "Invalid--Name" }),
    false
  );

  const mcpJson = readJson(path.join(PKG_DIR, "mcp.json"));
  assert.equal(validateAgentMcpManifest(mcpJson), true);
  assert.equal(mcpJson.mcpServers.rentseek.type, "streamable-http");
  assert.equal(mcpJson.mcpServers.rentseek.url, "https://rentseek.ing/mcp");

  // Negative control: non-spec transport "http" rejected by Agent Plugins 1.0.0 schema
  assert.equal(
    validateAgentMcpManifest({
      ...mcpJson,
      mcpServers: {
        rentseek: { type: "http", url: "https://rentseek.ing/mcp" },
      },
    }),
    false
  );
});

test("Anthropic Claude Code plugin manifest and .mcp.json satisfy claude.ai directory checks", () => {
  const claudeManifest = readJson(path.join(PKG_DIR, ".claude-plugin", "plugin.json"));
  const claudeMcp = readJson(path.join(PKG_DIR, ".mcp.json"));

  assert.equal(claudeManifest.name, "rentseek-evidence");
  assert.equal(claudeManifest.privacyPolicyUrl, "https://rentseek.ing/privacy");
  assert.ok(Array.isArray(claudeManifest.network?.hosts));
  assert.ok(claudeManifest.network.hosts.includes("rentseek.ing"));
  assert.ok(
    existsSync(path.join(PKG_DIR, claudeManifest.icon)),
    "expected Claude plugin icon file to exist"
  );
  // claude.ai refuses plugins containing a bin/ directory
  assert.equal(
    existsSync(path.join(PKG_DIR, "bin")),
    false,
    "must not contain a bin/ directory (rejected by claude.ai plugin directory)"
  );
  assert.equal(claudeMcp.mcpServers.rentseek.type, "http");
  assert.equal(claudeMcp.mcpServers.rentseek.url, "https://rentseek.ing/mcp");

  // Standalone claude-plugin/ subfolder for claude.ai/directory/manage/new/plugin
  const claudeSubDir = path.join(PKG_DIR, "claude-plugin");
  const subManifest = readJson(path.join(claudeSubDir, ".claude-plugin", "plugin.json"));
  const subMcp = readJson(path.join(claudeSubDir, ".mcp.json"));
  assert.equal(subManifest.name, "rentseek-evidence");
  assert.equal(subManifest.privacyPolicyUrl, "https://rentseek.ing/privacy");
  assert.equal(subManifest.network, undefined);
  assert.ok(existsSync(path.join(claudeSubDir, subManifest.icon)));
  assert.equal(existsSync(path.join(claudeSubDir, "cli")), false);
  assert.equal(existsSync(path.join(claudeSubDir, "package.json")), false);
  assert.equal(subMcp.mcpServers.rentseek.type, "http");
  assert.equal(subMcp.mcpServers.rentseek.url, "https://rentseek.ing/mcp");
  for (const rel of [
    "README.md",
    "skills/executive-compensation/SKILL.md",
    ".mcp.json",
  ]) {
    const text = readFileSync(path.join(claudeSubDir, rel), "utf8");
    assert.doesNotMatch(
      text,
      /\$RENTSEEK_API_KEY|\$\{?RENTSEEK_API_KEY\}?/,
      `claude-plugin/${rel} must not reference credential env vars`
    );
  }
});

test("Google Gemini CLI extension and Antigravity manifests follow official transport specs", () => {
  const geminiExt = readJson(path.join(PKG_DIR, "gemini-extension.json"));
  assert.equal(geminiExt.name, "rentseek-mcp");
  // Gemini CLI requires httpUrl for Streamable HTTP (url is reserved for legacy SSE)
  assert.equal(geminiExt.mcpServers.rentseek.httpUrl, "https://rentseek.ing/mcp");
  assert.equal(geminiExt.mcpServers.rentseek.url, undefined);
  assert.ok(
    existsSync(path.join(PKG_DIR, geminiExt.contextFileName)),
    "expected Gemini CLI contextFileName to exist"
  );
  const apiKeySetting = geminiExt.settings.find(
    (entry) => entry.envVar === "RENTSEEK_API_KEY"
  );
  assert.ok(apiKeySetting);
  assert.equal(apiKeySetting.sensitive, true);

  const agyMcp = readJson(path.join(PKG_DIR, "mcp_config.json"));
  assert.equal(agyMcp.mcpServers.rentseek.url, "https://rentseek.ing/mcp");
});

test("Portable SKILL.md, glama.json, package.json, and ChatGPT submission bundle stay consistent", () => {
  const skillPath = path.join(PKG_DIR, "skills", "executive-compensation", "SKILL.md");
  const skillText = readFileSync(skillPath, "utf8");
  assert.match(
    skillText,
    /^---\n[\s\S]*name:\s*executive-compensation\n[\s\S]*description:/
  );

  const glamaJson = readJson(path.join(PKG_DIR, "glama.json"));
  assert.equal(validateGlamaManifest(glamaJson), true);
  // Negative control: duplicate maintainer rejected
  assert.equal(validateGlamaManifest({ maintainers: ["avivsinai", "avivsinai"] }), false);

  const pkg = readJson(path.join(PKG_DIR, "package.json"));
  assert.equal(pkg.name, "rentseek-mcp");
  assert.equal(pkg.mcpName, "ing.rentseek/evidence");
  assert.equal(pkg.dependencies, undefined);
  assert.ok(existsSync(path.join(PKG_DIR, pkg.bin["rentseek-mcp"])));

  const openaiBundlePath = path.join(
    REPO_ROOT,
    "docs",
    "submissions",
    "chatgpt-public-app.json"
  );
  if (existsSync(openaiBundlePath)) {
    const openaiBundle = readJson(openaiBundlePath);
    assert.equal(openaiBundle.mcp.server_url, "https://rentseek.ing/mcp/public-facts");
    assert.equal(openaiBundle.mcp.authentication, "none");
    assert.equal(openaiBundle.mcp.required_scanned_tool_count, 2);
    const expectedToolNames = openaiBundle.portal_tool_expectations.map(
      (entry) => entry.name
    );
    assert.deepEqual(expectedToolNames, [
      "get_executive_compensation",
      "list_available_tickers",
    ]);
    for (const forbidden of openaiBundle.mcp.forbidden_scanned_tools) {
      assert.equal(expectedToolNames.includes(forbidden), false);
    }
  }
});

function validateOpenAiPortalBundle(pluginDoc, mcpDoc) {
  if (!validateAgentPluginManifest(pluginDoc)) return false;
  const iface = pluginDoc.extensions?.["com.openai"]?.interface;
  const review = pluginDoc.extensions?.["com.openai"]?.review;
  const auth = mcpDoc?.mcpServers?.rentseek?.extensions?.["com.openai"]?.auth;
  if (!iface || !review || !auth) return false;
  if (
    typeof iface.shortDescription !== "string" ||
    iface.shortDescription.length === 0 ||
    iface.shortDescription.length > 30
  ) {
    return false;
  }
  if (
    typeof iface.longDescription !== "string" ||
    /\bfree\b/i.test(iface.longDescription)
  ) {
    return false;
  }
  if (
    auth.type !== "mixed" ||
    auth.client?.mode !== "dcr" ||
    typeof auth.authorizationUrl !== "string" ||
    typeof auth.tokenUrl !== "string" ||
    typeof auth.registrationUrl !== "string"
  ) {
    return false;
  }
  const positive = review.test_cases?.positive;
  const negative = review.test_cases?.negative;
  if (!Array.isArray(positive) || positive.length < 5) return false;
  if (!Array.isArray(negative) || negative.length < 3) return false;
  for (const tc of positive) {
    const keys = Object.keys(tc).sort();
    if (
      keys.join(",") !== "description,expected_behavior,prompt,tools_triggered" ||
      typeof tc.tools_triggered !== "string"
    ) {
      return false;
    }
  }
  for (const tc of negative) {
    const keys = Object.keys(tc).sort();
    if (keys.join(",") !== "description,expected_behavior,prompt") {
      return false;
    }
  }
  return true;
}

test("OpenAI Developer Portal plugin manifests and packager satisfy portal rules with negative controls", () => {
  const openaiDir = path.join(PKG_DIR, "openai-plugin");
  const pluginDoc = readJson(path.join(openaiDir, "plugin.json"));
  const mcpDoc = readJson(path.join(openaiDir, "mcp.json"));

  assert.equal(validateOpenAiPortalBundle(pluginDoc, mcpDoc), true);
  assert.equal(pluginDoc.version, "0.2.3");
  assert.equal(mcpDoc.mcpServers.rentseek.url, "https://rentseek.ing/mcp");
  assert.equal(
    mcpDoc.mcpServers.rentseek.extensions["com.openai"].auth.registrationUrl,
    "https://rentseek.ing/oauth/register"
  );

  // Negative controls: >30 char shortDescription, promotional "Free" wording, or missing registrationUrl must fail
  assert.equal(
    validateOpenAiPortalBundle(
      {
        ...pluginDoc,
        extensions: {
          "com.openai": {
            ...pluginDoc.extensions["com.openai"],
            interface: {
              ...pluginDoc.extensions["com.openai"].interface,
              shortDescription: "This description is way too long for OpenAI portal",
            },
          },
        },
      },
      mcpDoc
    ),
    false
  );
  assert.equal(
    validateOpenAiPortalBundle(
      {
        ...pluginDoc,
        extensions: {
          "com.openai": {
            ...pluginDoc.extensions["com.openai"],
            interface: {
              ...pluginDoc.extensions["com.openai"].interface,
              longDescription: "Free executive compensation lookup for everyone.",
            },
          },
        },
      },
      mcpDoc
    ),
    false
  );
  assert.equal(
    validateOpenAiPortalBundle(pluginDoc, {
      ...mcpDoc,
      mcpServers: {
        rentseek: {
          ...mcpDoc.mcpServers.rentseek,
          extensions: {
            "com.openai": {
              auth: {
                ...mcpDoc.mcpServers.rentseek.extensions["com.openai"].auth,
                registrationUrl: undefined,
              },
            },
          },
        },
      },
    }),
    false
  );
});
