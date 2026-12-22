// Tạo file nghe thử cho các giọng có sẵn (public/voices/*.mp3) bằng CIT Voice Studio đang chạy trên máy này.
// Chỉ đọc các giọng trong danh sách VOICES; không bao giờ lấy giọng nhân bản của người dùng.
// Chạy: node scripts/make-voice-samples.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { VOICES, SAMPLE_TEXT, voiceSample } from "../public/lib/channel.js";

const CIT = process.env.CIT || "http://127.0.0.1:8001";
mkdirSync(new URL("../public/voices/", import.meta.url), { recursive: true });
let total = 0;
for (const { id } of VOICES) {
  const res = await fetch(`${CIT}/api/tts/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: SAMPLE_TEXT, voice_id: id, format: "mp3", seed: 1 }),
  });
  if (!res.ok || !String(res.headers.get("content-type")).includes("mpeg")) throw new Error(`${id}: HTTP ${res.status} ${await res.text().catch(() => "")}`.slice(0, 300));
  const bytes = Buffer.from(await res.arrayBuffer());
  writeFileSync(new URL(`../public${voiceSample(id)}`, import.meta.url), bytes);
  total += bytes.length;
  console.log(`${voiceSample(id)}  ${(bytes.length / 1024).toFixed(0)}KB  ${res.headers.get("x-duration-seconds")}s`);
}
console.log(`${VOICES.length} giọng, ${(total / 1024).toFixed(0)}KB`);
