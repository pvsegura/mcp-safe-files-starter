import fs from "node:fs";
import path from "node:path";

// Turns a path chosen by the model into a real path, or throws if it leaves `root`.
// Tool arguments come from a model, so treat them like input from a stranger.
export function resolveInside(root, requested) {
  if (typeof requested !== "string" || requested.includes("\0")) throw new Error("path must be a valid string");

  // realpath follows symlinks, so a link inside the project can't point the server outside it
  const realRoot = fs.realpathSync(root);
  const target = path.resolve(realRoot, requested);
  if (!isInside(realRoot, target)) throw new Error("path is outside the project");
  if (!fs.existsSync(target)) throw new Error("file not found");

  const realTarget = fs.realpathSync(target);
  if (!isInside(realRoot, realTarget)) throw new Error("path is outside the project");
  return realTarget;
}

// Not a startsWith() check: "/app/project-evil" starts with "/app/project" but is another folder.
function isInside(root, target) {
  const rel = path.relative(root, target);
  return rel === "" || (rel !== ".." && !rel.startsWith(".." + path.sep) && !path.isAbsolute(rel));
}
