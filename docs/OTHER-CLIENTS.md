# Seekwide in other MCP clients

Seekwide is a Claude Code plugin, and Claude Code is where it is built and tested. Its server is a plain stdio MCP server, so other MCP clients can start it too. This page says how to set it up in Claude Desktop, VS Code, Gemini CLI, OpenAI Codex and Cursor. Claude Desktop can install it as an extension from a file attached to each release. The other setups start the server from the `seekwide` package on npm with `npx`; [running it from a clone of the repository](#run-from-a-clone-instead) is the second option.

## Status

| Client | Status | Audit panel | Workflows as prompts |
|---|---|---|---|
| Claude Desktop (Chat tab) | Tried on 2026-12-11, run from a clone: an audit ran and the panel showed | Yes | No: Claude Desktop shows a server's prompts nowhere |
| VS Code (agent mode) | Tried on 2026-12-11, run from a clone: `/mcp.seekwide.basic` ran an audit and the panel showed | Yes | Yes, as `/mcp.seekwide.<name>` |
| Gemini CLI | Tried on 2026-12-11 (version 0.73.0), run from a clone: `/basic` ran a crawl, an audit and the report | No | Yes, as `/<name>` |
| OpenAI Codex | Expected to work, not yet tried (Codex listed the tools, but no audit was run) | Not checked | Not checked |
| Cursor | Expected to work, not yet tried | Not checked | Not checked |

The `npx` setup below has not been tried in any client; the clients marked as tried ran the server from a clone.

A tried client was tried once, by hand, with the version current on that day. "Expected to work" means the setup below follows each client's own documentation for stdio MCP servers, but nobody has run an audit with Seekwide in that client yet. If something fails there, this page is the first thing to check, and a report of what happened (client, version, what the client showed) is welcome as a GitHub issue.

## What you get outside Claude Code

- **The tools.** Every Seekwide MCP tool (crawl_start, audit_run, findings_query, report_render and the rest) works as it does in Claude Code. The scores come from the same scripted checks.
- **The audit panel**, in a client that shows MCP Apps panels: audit_run, findings_query and runs_compare open a panel with the scores, the findings with filters and their evidence, what the crawl recorded for a page, and what changed since the run before. It loads nothing from the network, opens only http and https links through the client, and its "Ask about this finding" button only puts a message in your chat box; you decide whether to send it. A client without panels gets the same text as before.
- **The workflows as prompts.** The skills, except `fix`, are offered as MCP prompts with the same names (`start`, `basic`, `all`, `seo` and the others), for a client that lists prompts. Whether and where Codex or Cursor shows them has not been checked.
- **Not the `fix` skill or repo mode.** They are written for Claude Code's own file and command tools.

In VS Code the server starts only after the first message in a chat, so its prompts and tools appear after that.

## What every setup needs

- **Node.js 22 or later**, which comes with `npm` and `npx`. A desktop app may not see the `node` of a version manager such as nvm. If the server does not start, give the full path of `npx` (`which npx` prints it; on Windows, `where npx`) as the command. In the examples below, a Windows path is written with forward slashes (`C:/Users/you/site-project`) or doubled backslashes, in TOML and in JSON alike.
- **The package, pinned to one version.** The package is on npm from the first release after 0.22.0; for 0.22.0 and older, [run from a clone](#run-from-a-clone-instead). Every example starts `npx -y seekwide@0.22.0`. `npx` downloads that version from npm the first time and reuses it after that; `-y` lets it do so without asking, since a client cannot answer the question. Pinning an exact version means a new release reaches you only when you change the number in your client's settings: read the [changelog](../CHANGELOG.md), change `seekwide@0.22.0` to the new version and restart the client. Without a version (`seekwide` alone), `npx` may keep running whichever version it downloaded first, or start a new one without saying so.
- **A project folder.** Outside Claude Code the server has no default folder. Set `SEEKWIDE_PROJECT_DIR` to the absolute path of the folder that should hold the site's `.seekwide/` (profile, plan, runs and reports), or give `project_dir` in each tool call. Without either, a call that needs a folder is refused with a message that says so.
- **Optional keys.** The Google API key (Core Web Vitals) and the Wordfence API key (WordPress vulnerabilities) go to the server as `SEEKWIDE_GOOGLE_API_KEY` and `SEEKWIDE_WORDFENCE_API_KEY`. Keep them out of the configuration file: set them in your shell and let the client pass them on, as shown below.
- **Optional report branding.** `SEEKWIDE_REPORT_BRAND` (a name) and `SEEKWIDE_REPORT_LOGO` (an absolute path to a PNG, JPEG, WebP or SVG of 200 KB or less).

### On Windows

`npx` is a batch file on Windows (`npx.cmd`), and a program that starts a server without a shell cannot run a batch file. The documentation of the five clients, read on 2026-12-11, shows `"command": "npx"` and says nothing about Windows: the MCP guide to local servers for Claude Desktop uses `"command": "npx"` in its Windows example too, and none of the others gives a Windows form. Users of Codex, Cursor and Claude Desktop have reported in the projects' issue trackers and forums that a server started with `npx` did not start on Windows, and that starting it through `cmd` did. Codex has since changed its code to find `npx.cmd` itself. So on Windows, use the examples as they are first; if the client says the server failed to start, start `npx` through `cmd`:

```json
"command": "cmd",
"args": ["/c", "npx", "-y", "seekwide@0.22.0"]
```

In TOML (Codex): `command = "cmd"` and `args = ["/c", "npx", "-y", "seekwide@0.22.0"]`. Seekwide has not been tried on Windows in any of these clients.

## Claude Desktop

### As an extension (.mcpb)

From the release after 0.22.0 on, each [GitHub release](https://github.com/omerbatutandogan/seekwide/releases) has a Claude Desktop extension attached, `seekwide-<version>.mcpb`. It holds the server with its dependency, so it needs no `npx` and no clone. The MCPB documentation says that Node.js ships with Claude Desktop on macOS and Windows; the extension asks for Node.js 22 or later, and if the Node.js that starts it is older, the server writes what it needs to the log (below) and stops.

1. Download `seekwide-<version>.mcpb` from the latest release.
2. Open it. Claude Desktop shows the extension and asks you to install it.
3. In its settings, choose the **Project folder**: the folder that holds one site's `.seekwide/` (profile, plan, runs and reports). Use one folder per site, and change the setting to work on another site.
4. Add the Google API key and the Wordfence API key if you have them, and a report brand name and logo if you want them. All four are optional.

Then ask in the Chat tab, for example "Audit https://www.example.com with Seekwide". To update, install the bundle of the newer release the same way.

- **Unsigned.** The bundle is not signed: signing (`mcpb sign`) needs a code-signing certificate, and the project has none. `mcpb info` reports it as "Not signed", and Claude Desktop may say so when you install it. Download it only from this repository's releases page.
- **Keys.** The two keys are marked `sensitive` in the extension's manifest; the MCPB specification says such a field is masked when you type it and stored securely by the app. Claude Desktop passes them to the server as `SEEKWIDE_GOOGLE_API_KEY` and `SEEKWIDE_WORDFENCE_API_KEY`.
- **Settings left empty.** An optional setting you leave empty reaches the server as nothing or as its unfilled placeholder (such as `${user_config.google_api_key}`), and the server counts both as not set.
- **The project folder is needed.** Claude Desktop starts servers in `/`, so the server uses only the folder in the setting (or a `project_dir` that Claude passes); without it, a call that needs a folder is refused with a message that says so.
- **180 seconds.** In a test on 2026-12-11, Claude Desktop's Chat tab stopped a tool call after 180 seconds, so on a large site ask for a smaller crawl.
- **The log.** Claude Desktop keeps a log for each server, `mcp-server-<name>.log`, in `~/Library/Logs/Claude` on macOS and `%APPDATA%\Claude\logs` on Windows. Look there first when the extension does not start.
- **No prompts.** Claude Desktop shows a server's prompts nowhere, so the workflows are not offered as commands there; ask for what you want in words.

### In the configuration file

Instead of the extension, open Settings, Developer, Edit Config, and add Seekwide to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "seekwide": {
      "command": "npx",
      "args": ["-y", "seekwide@0.22.0"],
      "env": { "SEEKWIDE_PROJECT_DIR": "/path/to/your/site-project" }
    }
  }
}
```

Restart Claude Desktop. The panel shows in the Chat tab. This file is plain text, so add a key here only on a computer that is yours alone; the extension's settings keep keys as sensitive values instead.

## VS Code

Add `.vscode/mcp.json` to the folder you open:

```json
{
  "servers": {
    "seekwide": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "seekwide@0.22.0"],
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
      "command": "npx",
      "args": ["-y", "seekwide@0.22.0"],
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
command = "npx"
args = ["-y", "seekwide@0.22.0"]
env = { SEEKWIDE_PROJECT_DIR = "/path/to/your/site-project" }
# Pass the keys on from your shell, if you set them there.
env_vars = ["SEEKWIDE_GOOGLE_API_KEY", "SEEKWIDE_WORDFENCE_API_KEY"]
# Codex stops a tool call after 60 seconds by default. An audit that measures
# Core Web Vitals or checks external links can take longer.
tool_timeout_sec = 600
```

Codex's default `startup_timeout_sec` (10 seconds) is enough for the server, which starts in well under a second. The first start also downloads the package (about 1 MB with its dependency); on a slow connection, raise `startup_timeout_sec` for the first start.

## Cursor

Cursor reads MCP servers from `~/.cursor/mcp.json` (every project) or `.cursor/mcp.json` in a project. Add:

```json
{
  "mcpServers": {
    "seekwide": {
      "command": "npx",
      "args": ["-y", "seekwide@0.22.0"],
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

## Run from a clone instead

To run the code of a branch, or a change of your own, start the server from a clone of the repository instead of from npm. Install the plugin's one dependency once:

```bash
npm ci --ignore-scripts --prefix /path/to/seekwide/plugin
```

Then, in any of the settings above, replace the command and its arguments with `node` and the path of the entry file:

```json
"command": "node",
"args": ["/path/to/seekwide/plugin/server/src/index.js"]
```

In TOML (Codex): `command = "node"` and `args = ["/path/to/seekwide/plugin/server/src/index.js"]`. The rest of the settings (`env`, `env_vars`, `tool_timeout_sec`) stays as it is. A `git pull` updates the server; restart the client after it.

## Sources

- Codex: [Model Context Protocol](https://developers.openai.com/codex/mcp) (`mcp_servers`, `env`, `env_vars`, `startup_timeout_sec`, `tool_timeout_sec` and their defaults), read on 2026-12-11.
- Cursor: [Model Context Protocol (MCP)](https://cursor.com/docs/mcp) (`mcp.json` locations, `command`, `args`, `env`, config interpolation with `${env:NAME}` and `${workspaceFolder}`), read on 2026-12-11.
- Claude Desktop: [Connect to local MCP servers](https://modelcontextprotocol.io/docs/2026-07-28/develop/connect-local-servers) (`claude_desktop_config.json`, `"command": "npx"` on macOS and Windows, logs in `~/Library/Logs/Claude` and `%APPDATA%\Claude\logs`), read on 2026-12-11.
- VS Code: [MCP configuration reference](https://code.visualstudio.com/docs/agents/reference/mcp-configuration) (`servers`, `type: "stdio"`, `command` on the `PATH` or a full path, an `npx` example), read on 2026-12-11.
- Gemini CLI: [MCP servers with the Gemini CLI](https://google-gemini.github.io/gemini-cli/docs/tools/mcp-server.html) (`mcpServers`, `command`, `args`, `env`), read on 2026-12-11.
- Windows reports: Codex issues [#3111](https://github.com/openai/codex/issues/3111) and [#3510](https://github.com/openai/codex/issues/3510) and pull request [#3828](https://github.com/openai/codex/pull/3828), and a Cursor forum thread, [How to add browser tools mcp on Windows?](https://forum.cursor.com/t/how-to-add-browser-tools-mcp-on-windows/67887), read on 2026-12-11.
- The network of the session that wrote this page did not reach these sites, so the pages read on 2026-12-11 were read as a search engine returned them; check a page before you rely on a detail of it.
- MCPB: [MCPB Manifest.json Spec](https://github.com/modelcontextprotocol/mcpb/blob/main/MANIFEST.md) (manifest version 0.3, `user_config`, `sensitive`, `${__dirname}` and `${user_config.KEY}`), read on 2026-12-11; the bundle is built and validated with `@anthropic-ai/mcpb` 2.1.2.
