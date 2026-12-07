# MCP safe files starter

A minimal [Model Context Protocol](https://modelcontextprotocol.io) server in plain Node.js. It gives Claude read-only access to one folder, and it has a tested guard that stops the model from reading anything outside it.

- No dependencies: about 110 lines you can read in one sitting
- Two tools: `list_files` and `read_file`
- Refuses `../`, absolute paths, sibling folders with a similar name and symlinks that lead outside

It is meant for learning and as a starting point. For a larger server, use the [official SDKs](https://modelcontextprotocol.io/docs/sdk).

## Run the tests

Needs Node.js 20 or newer.

```bash
npm test
```

## Connect it to Claude Desktop

Open Settings → Developer → Edit Config and add the server, using absolute paths:

```json
{
  "mcpServers": {
    "safe-files": {
      "command": "node",
      "args": [
        "/absolute/path/to/mcp-safe-files-starter/server.mjs",
        "/absolute/path/to/mcp-safe-files-starter/example-project"
      ]
    }
  }
}
```

On Windows, write paths with double backslashes (`C:\\Users\\you\\...`). Quit Claude Desktop completely, open it again and ask: "What files are in my project?"

## Why the guard is not a `startsWith` check

Tool arguments come from a model, and a model can be steered by any document it reads. So a path is untrusted input. The obvious check is wrong:

```js
"/app/project-evil/secret.txt".startsWith("/app/project"); // true, but it is another folder
```

[`safe-path.mjs`](safe-path.mjs) compares paths with `path.relative`, then repeats the check on the real path, after following symlinks.

## Learn how it works

- [Block path traversal in MCP tools](https://www.codesyllabus.com/tutorials/mcpmasterclass/never-trust-a-models-arguments)
- [Connect an MCP server to Claude Desktop](https://www.codesyllabus.com/tutorials/mcpmasterclass/connecting-devassist-to-a-real-client)

Both are lessons I wrote for a course that builds an MCP server step by step in Python.

## License

MIT
