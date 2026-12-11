# Seekwide in other MCP clients

Seekwide is a Claude Code plugin, and Claude Code is where it is built and tested. Its server is a plain stdio MCP server, so other MCP clients can start it too. This page says how to set it up in Claude Desktop, VS Code, Gemini CLI, OpenAI Codex and Cursor.

## Status

| Client | Status | Audit panel | Workflows as prompts |
|---|---|---|---|
| Claude Desktop (Chat tab) | Tried on 2026-12-11: an audit ran and the panel showed | Yes | No: Claude Desktop shows a server's prompts nowhere |
| VS Code (agent mode) | Tried on 2026-12-11: `/mcp.seekwide.basic` ran an audit and the panel showed | Yes | Yes, as `/mcp.seekwide.<name>` |
| Gemini CLI | Tried on 2026-12-11 (version 0.73.0): `/basic` ran a crawl, an audit and the report | No | Yes, as `/<name>` |
| OpenAI Codex | Expected to work, not yet tried (Codex listed the tools, but no audit was run) | Not checked | Not checked |
| Cursor | Expected to work, not yet tried | Not checked | Not checked |

A tried client was tried once, by hand, with the version current on that day. "Expected to work" means the setup below follows each client's own documentation for stdio MCP servers, but nobody has run an audit with Seekwide in that client yet. If something fails there, this page is the first thing to check, and a report of what happened (client, version, what the client showed) is welcome as a GitHub issue.

## What you get outside Claude Code

- **The tools.** Every Seekwide MCP tool (crawl_start, audit_run, findings_query, report_render and the rest) works as it does in Claude Code. The scores come from the same scripted checks.
- **The audit panel**, in a client that shows MCP Apps panels: audit_run, findings_query and runs_compare open a panel with the scores, the findings with filters and their evidence, what the crawl recorded for a page, and what changed since the run before. It loads nothing from the network, opens only http and https links through the client, and its "Ask about this finding" button only puts a message in your chat box; you decide whether to send it. A client without panels gets the same text as before.
- **The workflows as prompts.** The skills, except `fix`, are offered as MCP prompts with the same names (`start`, `basic`, `all`, `seo` and the others), for a client that lists prompts. Whether and where Codex or Cursor shows them has not been checked.
- **Not the `fix` skill or repo mode.** They are written for Claude Code's own file and command tools.

In VS Code the server starts only after the first message in a chat, so its prompts and tools appear after that.

## What every setup needs

- **Node.js 22 or later.** A desktop app may not see the `node` of a version manager such as nvm. If the server does not start, give the full path of `node` (`which node` prints it; on Windows, `where node`) as the command. In the examples below, a Windows path is written with forward slashes (`C:/Users/you/seekwide/...`) or doubled backslashes, in TOML and in JSON alike.
- **The plugin's dependency.** Run this once in a clone of the repository:

  ```bash
  npm ci --ignore-scripts --prefix /path/to/seekwide/plugin
  ```

- **A project folder.** Outside Claude Code the server has no default folder. Set `SEEKWIDE_PROJECT_DIR` to the absolute path of the folder that should hold the site's `.seekwide/` (profile, plan, runs and reports), or give `project_dir` in each tool call. Without either, a call that needs a folder is refused with a message that says so.
- **Optional keys.** The Google API key (Core Web Vitals) and the Wordfence API key (WordPress vulnerabilities) go to the server as `SEEKWIDE_GOOGLE_API_KEY` and `SEEKWIDE_WORDFENCE_API_KEY`. Keep them out of the configuration file: set them in your shell and let the client pass them on, as shown below.
- **Optional report branding.** `SEEKWIDE_REPORT_BRAND` (a name) and `SEEKWIDE_REPORT_LOGO` (an absolute path to a PNG, JPEG, WebP or SVG of 200 KB or less).

## Claude Desktop

Open Settings, Developer, Edit Config, and add Seekwide to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "seekwide": {
      "command": "node",
      "args": ["/path/to/seekwide/plugin/server/src/index.js"],
      "env": { "SEEKWIDE_PROJECT_DIR": "/path/to/your/site-project" }
    }
  }
}
```

Restart Claude Desktop. The panel shows in the Chat tab. In a test on 2026-12-11, Claude Desktop's Chat tab stopped a tool call after 180 seconds, so on a large site ask for a smaller crawl. This file is plain text, so add a key here only on a computer that is yours alone.

## VS Code

Add `.vscode/mcp.json` to the folder you open:

```json
{
  "servers": {
    "seekwide": {
      "type": "stdio",
      "command": "node",
      "args": ["/path/to/seekwide/plugin/server/src/index.js"],
      "env": { "SEEKWIDE_PROJECT_DIR": "${workspaceFolder}" }
    }
  }
}
```

`${workspaceFolder}` is the folder open in VS Code; if a client leaves such a placeholder unfilled, the server counts it as not set and says that no project folder is set. Use agent mode in the chat. The prompts appear as `/mcp.seekwide.basic`, `/mcp.seekwide.all` and so on.

## Gemini CLI

Add Seekwide to `.gemini/settings.json` in the project, or to `~/.gemini/settings.json` for every project:

```json
{
  "mcpServers": {
    "seekwide": {
      "command": "node",
      "args": ["/path/to/seekwide/plugin/server/src/index.js"],
      "env": { "SEEKWIDE_PROJECT_DIR": "/path/to/your/site-project" }
    }
  }
}
```

`/mcp` lists the tools and prompts; the prompts are commands such as `/basic https://example.com`.

## OpenAI Codex

Codex reads MCP servers from `~/.codex/config.toml`, or from `.codex/config.toml` in a trusted project. Add:

```toml
[mcp_servers.seekwide]
command = "node"
args = ["/path/to/seekwide/plugin/server/src/index.js"]
env = { SEEKWIDE_PROJECT_DIR = "/path/to/your/site-project" }
# Pass the keys on from your shell, if you set them there.
env_vars = ["SEEKWIDE_GOOGLE_API_KEY", "SEEKWIDE_WORDFENCE_API_KEY"]
# Codex stops a tool call after 60 seconds by default. An audit that measures
# Core Web Vitals or checks external links can take longer.
tool_timeout_sec = 600
```

Codex's default `startup_timeout_sec` (10 seconds) is enough for the server, which starts in well under a second.

## Cursor

Cursor reads MCP servers from `~/.cursor/mcp.json` (every project) or `.cursor/mcp.json` in a project. Add:

```json
{
  "mcpServers": {
    "seekwide": {
      "command": "node",
      "args": ["/path/to/seekwide/plugin/server/src/index.js"],
      "env": {
        "SEEKWIDE_PROJECT_DIR": "/path/to/your/site-project",
        "SEEKWIDE_GOOGLE_API_KEY": "${env:SEEKWIDE_GOOGLE_API_KEY}",
        "SEEKWIDE_WORDFENCE_API_KEY": "${env:SEEKWIDE_WORDFENCE_API_KEY}"
      }
    }
  }
}
```

`${env:NAME}` takes the value from the environment Cursor was started in. A variable set only in a shell profile such as `~/.zshrc` may not reach Cursor when it is opened from the Dock or the Start menu; open it from a terminal (`cursor .`) in that case. Leave a key's line out when you do not use that key. In a project's own `.cursor/mcp.json`, `"${workspaceFolder}"` can stand for the project folder in `SEEKWIDE_PROJECT_DIR`.

## Sources

- Codex: [Model Context Protocol](https://developers.openai.com/codex/mcp) (`mcp_servers`, `env`, `env_vars`, `startup_timeout_sec`, `tool_timeout_sec` and their defaults), read on 2026-12-11.
- Cursor: [Model Context Protocol (MCP)](https://cursor.com/docs/mcp) (`mcp.json` locations, `command`, `args`, `env`, config interpolation with `${env:NAME}` and `${workspaceFolder}`), read on 2026-12-11.
