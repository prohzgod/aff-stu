import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { VOICES, voiceSample, cleanHashtags, DEFAULT_CHANNEL } from "../public/lib/channel.js";
import { applyChannel, customGroups } from "../public/editor/project.js";
import { buildMessages, templatePackage, normalize } from "../lib/generate.js";

const cocoon = JSON.parse(readFileSync(new URL("./fixtures/cocoon.json", import.meta.url), "utf8"));

test("mỗi giọng mẫu có đúng một file nghe thử MP3 riêng; giọng lạ thì không có", () => {
  const urls = VOICES.map((v) => voiceSample(v.id));
  assert.equal(new Set(urls).size, VOICES.length);
  for (const url of urls) {
    const file = new URL(`../public${url}`, import.meta.url);
    assert.ok(existsSync(file), url);
    const b = readFileSync(file);
    assert.ok(b.subarray(0, 3).toString() === "ID3" || b[0] === 0xff, url);
  }
  assert.equal(voiceSample("Giọng của tôi"), null);
  assert.equal(voiceSample(""), null);
});

test("cleanHashtags: nhận chuỗi hoặc mảng, bỏ trùng và ký tự lạ, tối đa 5", () => {
  assert.deepEqual(cleanHashtags("review, #GiaDụng #review  ##mẹo-vặt"), ["#review", "#GiaDụng", "#mẹovặt"]);
  assert.equal(cleanHashtags(["a", "b", "c", "d", "e", "f"]).length, 5);
  assert.deepEqual(cleanHashtags("# , !!"), []);
});

const words = "một hai ba bốn năm sáu".split(" ").map((w, i) => ({ w, start: i, end: i + 1 }));
const project = (custom) => ({
  segments: [], ...(custom ? { custom } : {}),
  overlays: { hook: { enabled: true, text: "H" }, cta: { enabled: false, text: "CTA riêng" } },
  subtitles: { enabled: true, style: "karaoke", lines: [{ text: "một hai ba", start: 0, end: 3, words: words.slice(0, 3) }, { text: "bốn năm sáu", start: 3, end: 6, words: words.slice(3) }] },
  voiceover: { text: "lời", voiceId: "Adam", speed: 1, clipVolume: "low", sourceId: "" },
});
const channel = { ...DEFAULT_CHANNEL, voiceId: "Trúc Ly", voiceSpeed: 1.2, clipVolume: "off", subtitleStyle: "box", cta: "Mua ngay" };

test("applyChannel: nhóm chưa sửa riêng theo kênh; lời đọc, bật/tắt CTA và mốc phụ đề giữ nguyên", () => {
  const p = applyChannel(project([]), channel);
  assert.deepEqual(p.voiceover, { text: "lời", voiceId: "Trúc Ly", speed: 1.2, clipVolume: "off", sourceId: "" });
  assert.deepEqual(p.overlays.cta, { enabled: false, text: "Mua ngay" });
  assert.equal(p.subtitles.style, "box");
  assert.deepEqual(p.subtitles.lines.map((l) => l.text), ["một hai ba bốn năm sáu"]);
  assert.equal(p.subtitles.lines[0].end, 6);
});

test("applyChannel: nhóm đã sửa riêng, bản lưu cũ, và khi không tải được cài đặt thì không đụng tới", () => {
  const one = applyChannel(project(["voice"]), channel);
  assert.equal(one.voiceover.voiceId, "Adam");
  assert.equal(one.overlays.cta.text, "Mua ngay");
  assert.deepEqual(applyChannel(project(), channel), project());
  assert.deepEqual(applyChannel(project([]), null), project([]));
  assert.deepEqual(customGroups(null), []);
  assert.deepEqual(customGroups({ custom: ["cta", "lạ"] }), ["cta"]);
});

test("hashtag của kênh đứng đầu, tổng tối đa 8, cả gói mẫu lẫn gói AI", () => {
  const channelTags = ["#kenhcuatoi", "#TikTokShop"];
  for (const pkg of [templatePackage(cocoon, { channelTags }), normalize({ hashtags: ["#a", "#b", "#c", "#d", "#e", "#f", "#g", "#h"] }, cocoon, { channelTags })]) {
    assert.deepEqual(pkg.hashtags.slice(0, 2), channelTags);
    assert.ok(pkg.hashtags.length <= 8);
    assert.equal(new Set(pkg.hashtags.map((t) => t.toLowerCase())).size, pkg.hashtags.length);
  }
});

test("mô tả kênh vào prompt AI dưới tên channelAbout, để trống thì không có", () => {
  assert.match(buildMessages(cocoon, { about: "Xưng tui, gọi mấy bà" })[1].content, /"channelAbout": "Xưng tui, gọi mấy bà"/);
  assert.doesNotMatch(buildMessages(cocoon, {})[1].content, /channelAbout/);
});
