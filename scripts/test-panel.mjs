// Run from the repository root with Node 22+ and Chrome or Chromium.
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { promisify } from "node:util";

const chrome = process.env.CHROME_BIN || ({
  win32: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  darwin: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
})[process.platform] || "google-chrome";

const server = createServer(async (req, res) => {
  const file = req.url.split("?")[0].slice(1);
  if (!/^(tests\/(panel-smoke\.html|solar-schema\.json)|custom_components\/shutter_captain\/frontend\/[a-z-]+\.js)$/.test(file)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const data = await readFile(file);
    const type = file.endsWith(".js") ? "application/javascript" : file.endsWith(".json") ? "application/json" : "text/html";
    res.writeHead(200, {"Content-Type": type + "; charset=utf-8"}).end(data);
  } catch {
    res.writeHead(404).end();
  }
});

const temp = await realpath(tmpdir());
const profile = await mkdtemp(join(temp, "shutter-panel-"));
try {
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const { stdout } = await promisify(execFile)(chrome, [
    "--headless", "--disable-gpu", "--no-first-run", "--disable-background-networking",
    "--user-data-dir=" + profile, "--virtual-time-budget=20000", "--dump-dom",
    "http://127.0.0.1:" + server.address().port + "/tests/panel-smoke.html",
  ], { windowsHide: true, timeout: 60000 });
  const result = stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1];
  if (!result?.startsWith("{")) throw new Error(result || "No panel result");
  const report = JSON.parse(result);
  console.log(report);
  if (!(report.checked > 0) || report.failures !== 0) process.exitCode = 1;
} finally {
  server.close();
  if (dirname(profile) === temp && await realpath(profile) === profile) {
    await rm(profile, { recursive: true, maxRetries: 3 });
  }
}
