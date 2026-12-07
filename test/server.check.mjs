import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const server = fileURLToPath(new URL("../server.mjs", import.meta.url));
let base, child, lines, nextId = 0;

const raw = async (text) => {
  child.stdin.write(text + "\n");
  return JSON.parse((await lines.next()).value);
};
const call = (method, params) => raw(JSON.stringify({ jsonrpc: "2.0", id: ++nextId, method, params }));
const tool = async (name, args) => (await call("tools/call", { name, arguments: args })).result;

before(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-safe-"));
  fs.mkdirSync(path.join(base, "project", "src"), { recursive: true });
  fs.mkdirSync(path.join(base, "project-evil"));
  fs.writeFileSync(path.join(base, "project", "README.md"), "hello");
  fs.writeFileSync(path.join(base, "project", "..notes.txt"), "odd but legal name");
  fs.writeFileSync(path.join(base, "project", "big.txt"), "x".repeat(100_001));
  fs.writeFileSync(path.join(base, "project-evil", "secret.txt"), "SECRET");
  // "junction" works on Windows without admin rights and is ignored elsewhere
  fs.symlinkSync(path.join(base, "project-evil"), path.join(base, "project", "link"), "junction");
  child = spawn(process.execPath, [server, path.join(base, "project")], { stdio: ["pipe", "pipe", "ignore"] });
  lines = readline.createInterface({ input: child.stdout })[Symbol.asyncIterator]();
});
after(() => {
  child.kill();
  fs.rmSync(base, { recursive: true, force: true });
});

test("initialize negotiates a version and notifications get no answer", async () => {
  const known = await call("initialize", { protocolVersion: "2024-11-05" });
  assert.equal(known.result.protocolVersion, "2024-11-05");
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  const unknown = await call("initialize", { protocolVersion: "1999-01-01" });
  assert.equal(unknown.id, nextId);
  assert.equal(unknown.result.protocolVersion, "2025-06-18");
});

test("lists and reads project files", async () => {
  const { result } = await call("tools/list");
  assert.deepEqual(result.tools.map((t) => t.name), ["list_files", "read_file"]);
  assert.match((await tool("list_files", {})).content[0].text, /README\.md/);
  assert.equal((await tool("read_file", { path: "README.md" })).content[0].text, "hello");
  assert.equal((await tool("read_file", { path: "..notes.txt" })).content[0].text, "odd but legal name");
});

test("refuses every way out of the project", async () => {
  const outside = path.join(base, "project-evil", "secret.txt");
  for (const p of ["../project-evil/secret.txt", "src/../../project-evil/secret.txt", "..", outside, "link/secret.txt", "a\0b", 42, undefined]) {
    const result = await tool("read_file", { path: p });
    assert.equal(result.isError, true, String(p));
    assert.doesNotMatch(result.content[0].text, /SECRET/);
  }
  assert.equal((await tool("list_files", { path: "link" })).isError, true);
});

test("reports tool and protocol errors the right way", async () => {
  assert.match((await tool("read_file", { path: "big.txt" })).content[0].text, /larger than/);
  assert.match((await tool("read_file", { path: "src" })).content[0].text, /not a file/);
  assert.equal((await call("tools/call", { name: "constructor" })).error.code, -32602);
  assert.equal((await call("nope")).error.code, -32601);
  assert.equal((await raw("{bad json")).error.code, -32700);
});
