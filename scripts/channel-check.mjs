// Kiểm phase 8.7 (Cài đặt kênh) trong Chrome headless thật. Không cần CIT; nếu CIT đang chạy thì kiểm thêm phần lấy giọng riêng.
// Cần `npm run dev` đang chạy. Tạo hai sản phẩm thử rồi xoá, và trả cài đặt kênh về như cũ.
// Chạy: node scripts/channel-check.mjs   (SHOT=<thư mục> để lưu ảnh chụp)
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const B = "http://localhost:8788";
const CIT = "http://127.0.0.1:8001";
const TOKEN = "dev-token-doi-truoc-khi-deploy";
const PORT = 9335;
const CHROME = [
  process.env.CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].find((p) => p && existsSync(p));
if (!CHROME) throw new Error("Không tìm thấy Chrome. Đặt biến CHROME=<đường dẫn>.");

const auth = { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" };
const call = async (path, method = "GET", body) => (await fetch(B + path, { method, headers: auth, body: body && JSON.stringify(body) })).json();
const fixture = JSON.parse(readFileSync(new URL("../test/fixtures/cocoon.json", import.meta.url), "utf8"));
const { brandkit: original } = await call("/api/brandkit");
const { id } = await call("/api/products", "POST", fixture);
const { id: other } = await call("/api/products", "POST", fixture);
const citUp = (await fetch(`${CIT}/health`).then((r) => r.json()).catch(() => null))?.status === "ok";

const chrome = spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "channelchk-"))}`,
  "--no-first-run", "--autoplay-policy=no-user-gesture-required", "--window-size=1280,900", "about:blank",
], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === "page"); } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let seq = 0; const pending = new Map(); const errors = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id) pending.get(d.id)?.(d);
  if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
};
const send = (method, params = {}) => new Promise((r) => { const i = ++seq; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result.result.value;
};
const waitFor = async (expr, label, tries = 200) => {
  for (let i = 0; i < tries; i++) { if (await ev(expr)) return; await sleep(150); }
  throw new Error("hết giờ chờ: " + label);
};
const results = [];
const check = (name, ok, extra = "") => results.push(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  — " + extra : ""}`);
const set = (sel, value, type = "change") => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event(${JSON.stringify(type)}, { bubbles: true })); })()`);
const click = (sel) => ev(`document.querySelector(${JSON.stringify(sel)}).click()`);

const shot = async (name) => {
  if (!process.env.SHOT) return;
  const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  writeFileSync(join(process.env.SHOT, name), Buffer.from(r.result.data, "base64"));
};
const val = (sel) => ev(`document.querySelector(${JSON.stringify(sel)}).value`);
const go = async (hash, ready) => { await ev(`location.hash = ${JSON.stringify(hash)}; location.reload()`); await sleep(500); await waitFor(ready, hash); };
const EDITOR = "document.querySelector('.editor')?.dataset.ready === '1'";
const editor = (pid) => go(`#/p/${pid}/edit`, EDITOR);
const inherited = async () => ({ voice: await val("#voice-id"), speed: await val("#voice-speed"), subs: await val("#subs-style"), cta: await val("[data-overlay-text='cta']") });

try {
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");
  await send("Network.setBlockedURLs", { urls: ["*127.0.0.1:8001*"] }); // giả lập CIT tắt / mở trên điện thoại
  await send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  await send("Page.navigate", { url: B });
  await waitFor("document.readyState === 'complete'", "mở app");
  await ev(`localStorage.setItem("APP_TOKEN", ${JSON.stringify(TOKEN)})`);
  await go("#/settings", "!!document.querySelector('#channel-voice')");
  check("CIT tắt: vẫn có 25 giọng mẫu để chọn", (await ev("document.querySelectorAll('#channel-voice option').length")) === 26);
  check("trang cài đặt không cuộn ngang ở 375px", await ev("document.documentElement.scrollWidth <= innerWidth"));

  // Bắt thẻ audio mà trang tạo ra để đọc trạng thái phát.
  await ev("(() => { const p = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { window.__audio = this; return p.call(this); }; })()");
  await set("#channel-voice", "Trúc Ly");
  await set("#channel-speed", "1.2", "input");
  await click("[data-action='voice-sample']");
  await waitFor("window.__audio && !window.__audio.paused && window.__audio.currentTime > 0.2", "nghe thử");
  const a = await ev("({ rate: __audio.playbackRate, dur: __audio.duration, label: document.querySelector('[data-action=voice-sample]').textContent })");
  check("CIT tắt: nghe thử phát được, đúng tốc độ đang chọn", a.rate === 1.2 && a.dur > 1 && a.label.includes("Dừng"), JSON.stringify(a));
  await click("[data-action='voice-sample']");
  check("bấm lần nữa thì dừng", await ev("__audio.paused"));
  await click("[data-action='voice-from-cit']");
  await waitFor("document.querySelector('.channel [role=status]').textContent.includes('CIT Voice Studio') && !document.querySelector('[data-action=voice-from-cit]').disabled", "báo lỗi CIT");
  check("CIT tắt: nút 'Lấy giọng từ CIT' báo rõ, không treo", true, await ev("document.querySelector('.channel [role=status]').textContent"));

  await set("#brand-handle", "kenh thu"); await set("#channel-clip-volume", "off"); await set("#brand-subs", "box");
  await set("#channel-cta", "Mua ngay kẻo hết"); await set("#channel-tone", "hài hước"); await set("#channel-hashtags", "kenhthu, giadung");
  await ev("document.querySelector('#channel-faceless').checked = false");
  await set("#channel-about", "Xưng mình");
  await click("[data-action='save-channel']");
  await waitFor("!document.querySelector('#toast').hidden", "lưu");
  await go("#/settings", "!!document.querySelector('#channel-voice')");
  const back = await ev("['#brand-handle','#channel-voice','#channel-speed','#channel-clip-volume','#brand-subs','#channel-cta','#channel-tone','#channel-hashtags','#channel-about'].map((s) => document.querySelector(s).value).join('|') + '|' + document.querySelector('#channel-faceless').checked");
  check("lưu rồi tải lại: còn đủ", back === "@kenhthu|Trúc Ly|1.2|off|box|Mua ngay kẻo hết|hài hước|#kenhthu #giadung|Xưng mình|false", back);
  await shot("channel.png");

  // Sản phẩm mới: tự tạo gói theo cài đặt kênh
  await go(`#/p/${id}`, "!!document.querySelector('#gen-tone') && document.querySelector('#gen-tone').value === 'hài hước'");
  let pkg = null;
  for (let i = 0; i < 60 && !pkg; i++) { await sleep(200); ({ package: pkg } = await call(`/api/products/${id}`)); }
  check("sản phẩm mới: tone, faceless điền sẵn; gói có hashtag kênh đứng đầu, không faceless (7 prompt)", !(await ev("document.querySelector('#gen-faceless').checked")) && pkg?.hashtags.slice(0, 2).join() === "#kenhthu,#giadung" && pkg.videoPrompts.length === 7, pkg?.hashtags.join(" "));

  // Trình dựng của dự án mới
  await send("Emulation.clearDeviceMetricsOverride");
  await editor(id);
  let got = await inherited();
  check("dự án mới: giọng, tốc độ, phụ đề, CTA theo kênh", JSON.stringify(got) === JSON.stringify({ voice: "Trúc Ly", speed: "1.2", subs: "box", cta: "Mua ngay kẻo hết" }), JSON.stringify(got));
  await set("#voice-speed", "0.9");
  await set("#voice-text", "Lời riêng", "input");
  await sleep(2500);
  const { edit } = await call(`/api/products/${id}/edit`);
  check("sửa tốc độ: chỉ nhóm giọng đọc thành của riêng dự án, lưu lên máy chủ", JSON.stringify(edit?.custom) === '["voice"]', JSON.stringify(edit?.custom));

  // Đổi cài đặt kênh sau đó
  const { brandkit } = await call("/api/brandkit");
  await call("/api/brandkit", "PUT", { ...brandkit, voiceId: "Adam", voiceSpeed: 1, subtitleStyle: "minimal", cta: "CTA mới" });
  await editor(id);
  got = await inherited();
  check("đổi cài đặt kênh: nhóm chưa sửa đổi theo, nhóm đã sửa giữ nguyên", JSON.stringify(got) === JSON.stringify({ voice: "Trúc Ly", speed: "0.9", subs: "minimal", cta: "CTA mới" }), JSON.stringify(got));
  await shot("editor.png");
  await click("[data-action='use-channel']");
  got = await inherited();
  check("'Dùng lại cài đặt kênh': theo kênh hết, lời đọc giữ nguyên, nút ẩn đi", got.voice === "Adam" && got.speed === "1" && (await val("#voice-text")) === "Lời riêng" && (await ev("document.querySelector('[data-action=use-channel]').hidden")));

  // Dự án lưu trước phase 8.7 (không có custom)
  await call(`/api/products/${other}/edit`, "PUT", { segments: [], useWatermark: true, overlays: { hook: { enabled: true, text: "H" }, price: { enabled: true, text: "P" }, cta: { enabled: true, text: "CTA cũ" } }, subtitles: { enabled: true, style: "karaoke", sig: "", lines: [] } });
  await editor(other);
  got = await inherited();
  check("dự án cũ (chưa có lồng tiếng): CTA và phụ đề giữ nguyên, giọng theo kênh", got.cta === "CTA cũ" && got.subs === "karaoke" && got.voice === "Adam", JSON.stringify(got));

  if (citUp) {
    await send("Network.setBlockedURLs", { urls: [] });
    await go("#/settings", "!!document.querySelector('#channel-voice')");
    await click("[data-action='voice-from-cit']");
    await waitFor("/^(Đã thêm|CIT không có)/.test(document.querySelector('.channel [role=status]').textContent)", "lấy giọng từ CIT");
    check("CIT chạy: lấy được danh sách giọng thật", true, await ev("document.querySelector('.channel [role=status]').textContent"));
  } else results.push("SKIP  phần cần CIT (CIT không chạy)");
  check("không có lỗi JavaScript", errors.length === 0, errors.join(" | ").slice(0, 300));
} catch (err) {
  check("chạy hết kịch bản", false, err.message);
  await shot("error.png").catch(() => {});
} finally {
  for (const p of [id, other]) await fetch(`${B}/api/products/${p}`, { method: "DELETE", headers: auth }).catch(() => {});
  await call("/api/brandkit", "PUT", original).catch(() => {});
  ws.close();
  chrome.kill();
}

console.log(results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`\n${results.filter((r) => r.startsWith("PASS")).length}/${results.filter((r) => !r.startsWith("SKIP")).length} đạt`);
process.exit(failed ? 1 : 0);
