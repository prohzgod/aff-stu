// Cài đặt kênh dùng chung cho mọi dự án (docs/spec/studio.md mục 8.1). Logic thuần, dùng ở cả trình duyệt và server.

import { slug } from "./package-text.js";

export const TONES = ["tự nhiên", "hài hước", "chuyên gia", "gấp gáp"];
export const SPEED = { min: 0.8, max: 1.3 };
// Âm lượng tiếng của clip khi có giọng đọc.
export const CLIP_VOLUME_LABELS = { keep: "Giữ nguyên", low: "Nhỏ lại (25%)", off: "Tắt" };
export const LIMITS = { cta: 60, about: 500, hashtags: 5, voiceId: 100 };

export const DEFAULT_CHANNEL = {
  handle: "", position: "tl", watermark: true, logo: null, subtitleStyle: "karaoke",
  voiceId: "", voiceSpeed: 1, clipVolume: "low",
  cta: "Bấm giỏ hàng 🛒",
  tone: "tự nhiên", faceless: true, about: "", hashtags: [],
};

// Giọng có sẵn của CIT Voice Studio 1.0.6 (VieNeu-TTS v3 Turbo). File nghe thử tạo bằng scripts/make-voice-samples.mjs.
export const VOICES = [
  ["Hải Đăng", "Nam · Bắc · Tự nhiên"], ["Adam bựa", "Nam · Bắc · Tự nhiên"], ["Trúc Ly", "Nữ · Bắc · Tự nhiên"],
  ["Thiện Minh", "Nam · Bắc · Kể chuyện"], ["Mai Anh", "Nữ · Bắc · Tin tức"], ["Thùy Dung", "Nữ · Nam · Tin tức"],
  ["Thiền Tâm Đức", "Nam · Bắc · Kể chuyện"], ["Ngọc Huyền", "Nữ · Bắc · Tự nhiên"], ["Quang Sơn", "Nam · Trung · Tự nhiên"],
  ["Ngọc Trân", "Nữ · Trung · Tự nhiên"], ["Minh Đức", "Nam · Bắc · Tin tức"], ["Phạm Tuyên", "Nam · Bắc · Tự nhiên"],
  ["Thái Sơn", "Nam · Nam · Kể chuyện"], ["Xuân Vĩnh", "Nam · Bắc · Tự nhiên"], ["Thanh Bình", "Nam · Bắc · Kể chuyện"],
  ["Ngọc Linh", "Nữ · Bắc · Kể chuyện"], ["Đoan Trang", "Nữ · Bắc · Tự nhiên"], ["Thục Đoan", "Nữ · Nam · Kể chuyện"],
  ["Minh Triết", "Nam · Nam · Tin tức"], ["Mỹ Duyên", "Nữ · Nam · Đọc truyện"], ["Quỳnh Anh", "Nữ · Bắc · Đọc truyện"],
  ["Đức Trí", "Nam · Nam · Đọc truyện"], ["Kim Thanh", "Nữ · Nam · Đọc truyện"], ["Adam", "Nam · Nam · Tự nhiên"],
  ["Quốc Tuấn", "Nam · Bắc · Tự nhiên"],
].map(([id, style]) => ({ id, label: `${id} · ${style}` }));
export const SAMPLE_TEXT = "Món này đáng thử lắm nha, bấm giỏ hàng để xem giá nhé!";

// Đường dẫn file nghe thử, hoặc null nếu là giọng riêng (nhân bản) chỉ có trên máy chạy CIT.
export function voiceSample(id) {
  return VOICES.some((v) => v.id === id) ? `/voices/${slug(id)}.mp3` : null;
}

// "review giadung, #MeoVat" → ["#review", "#giadung", "#MeoVat"]: bỏ ký tự lạ, bỏ trùng, tối đa 5.
export function cleanHashtags(value) {
  const parts = Array.isArray(value) ? value : String(value ?? "").split(/[\s,]+/);
  const out = [];
  for (const part of parts) {
    const tag = `#${String(part ?? "").normalize("NFC").replace(/[^\p{L}\p{N}_]/gu, "")}`;
    if (tag.length > 1 && tag.length <= 40 && !out.some((t) => t.toLowerCase() === tag.toLowerCase())) out.push(tag);
  }
  return out.slice(0, LIMITS.hashtags);
}
