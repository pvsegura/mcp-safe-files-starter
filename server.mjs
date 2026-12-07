#!/usr/bin/env node
// A minimal MCP server with no dependencies: JSON-RPC messages, one per line, over stdio.
// Usage: node server.mjs <project folder>
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { resolveInside } from "./safe-path.mjs";

const ROOT = path.resolve(process.argv[2] ?? ".");
const MAX_BYTES = 100_000;
const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

const tools = {
  list_files: {
    description: "List the files and folders in a folder of the project. Use it before read_file to find the right path.",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string", description: "Folder, relative to the project root. Defaults to the root." } },
    },
    run: ({ path: dir = "." }) =>
      fs
        .readdirSync(resolveInside(ROOT, dir), { withFileTypes: true })
        .map((entry) => (entry.isDirectory() ? entry.name + "/" : entry.name))
        .sort()
        .join("\n") || "(empty folder)",
  },
  read_file: {
    description: "Read one text file of the project.",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string", description: "File, relative to the project root." } },
      required: ["path"],
    },
    run: ({ path: file }) => {
      const target = resolveInside(ROOT, file);
      const stat = fs.statSync(target);
      if (!stat.isFile()) throw new Error("not a file");
      if (stat.size > MAX_BYTES) throw new Error(`file is larger than ${MAX_BYTES} bytes`);
      return fs.readFileSync(target, "utf8");
    },
  },
};

const methods = {
  initialize: ({ protocolVersion } = {}) => ({
    protocolVersion: PROTOCOL_VERSIONS.includes(protocolVersion) ? protocolVersion : PROTOCOL_VERSIONS[0],
    capabilities: { tools: {} },
    serverInfo: { name: "safe-files", version: "1.0.0" },
  }),
  ping: () => ({}),
  "tools/list": () => ({
    tools: Object.entries(tools).map(([name, { description, inputSchema }]) => ({ name, description, inputSchema })),
  }),
  "tools/call": ({ name, arguments: args } = {}) => {
    if (!Object.hasOwn(tools, name)) throw rpcError(-32602, `Unknown tool: ${name}`);
    try {
      return { content: [{ type: "text", text: tools[name].run(args ?? {}) }] };
    } catch (error) {
      // A failed tool is a normal result the model can read and react to, not a protocol error.
      return { content: [{ type: "text", text: `Error: ${error.message}` }], isError: true };
    }
  },
};

const rpcError = (code, message) => Object.assign(new Error(message), { code });
const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");

// stdout belongs to the protocol. Log to stderr only, or the client will fail to parse it.
console.error(`safe-files MCP server: ${ROOT}`);

readline.createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  let request;
  try {
    request = JSON.parse(line);
  } catch {
    return send({ id: null, error: { code: -32700, message: "Parse error" } });
  }
  if (request?.id === undefined) return; // a notification: never answered
  try {
    if (!Object.hasOwn(methods, request.method)) throw rpcError(-32601, `Method not found: ${request.method}`);
    send({ id: request.id, result: methods[request.method](request.params) });
  } catch (error) {
    send({ id: request.id, error: { code: error.code ?? -32603, message: error.message } });
  }
});
