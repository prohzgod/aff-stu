// Khối "Cài đặt kênh" ở trang #/settings: một bộ cài đặt dùng cho mọi dự án (docs/spec/studio.md mục 8.1).

import { api } from "/lib/api.js";
import { h, toast } from "/lib/dom.js";
import { TONES, SPEED, CLIP_VOLUME_LABELS, LIMITS, VOICES, SAMPLE_TEXT, voiceSample, cleanHashtags } from "/lib/channel.js";

// Thu ảnh logo về PNG cạnh dài tối đa 512px, để nằm gọn trong giới hạn 300KB của server.
async function fileToPngDataUrl(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/png");
}

// Trình dựng nhớ địa chỉ CIT của máy này dưới khoá cit:url.
async function citClient() {
  const { createVoiceClient } = await import("/editor/voice.js");
  let url;
  try { url = localStorage.getItem("cit:url") || undefined; } catch { /* dùng mặc định */ }
  return createVoiceClient(url);
}

const select = (id, options, value) => h("select", { id }, options.map(([v, label]) => h("option", { value: v, selected: v === value }, label)));
const field = (id, label, control, hint) => h("div", { class: "field" }, h("label", { for: id }, label), control, hint && h("p", { class: "hint" }, hint));

// ---------- giọng đọc: chọn, nghe thử ----------

function voicePicker(channel) {
  let own = []; // giọng riêng lấy từ CIT trên máy này
  const voice = h("select", { id: "channel-voice" });
  const drawVoices = (value) => {
    const all = [...VOICES, ...own];
    const missing = value && !all.some((v) => v.id === value);
    voice.replaceChildren(
      h("option", { value: "", selected: !value }, "Giọng mặc định của CIT"),
      missing && h("option", { value, selected: true }, `${value} (giọng riêng)`) || "",
      ...all.map((v) => h("option", { value: v.id, selected: v.id === value }, v.label)),
    );
  };
  drawVoices(channel.voiceId);

  const speedLabel = h("span", { class: "muted" });
  const speed = h("input", { id: "channel-speed", type: "range", min: String(SPEED.min), max: String(SPEED.max), step: "0.05", value: String(channel.voiceSpeed) });
  const audio = new Audio();
  const setRate = () => {
    speedLabel.textContent = `${Number(speed.value).toFixed(2)}x`;
    audio.defaultPlaybackRate = audio.playbackRate = Number(speed.value);
  };
  speed.addEventListener("input", setRate);
  setRate();

  const status = h("p", { class: "hint", role: "status" }, "");
  const cache = new Map(); // giọng → blob URL
  let seq = 0;
  const label = (playing) => { play.textContent = playing ? "■ Dừng" : "▶ Nghe thử"; };
  const stop = () => { seq++; audio.pause(); label(false); };
  const play = h("button", { class: "btn small", type: "button", "data-action": "voice-sample", onclick: async () => {
    if (!audio.paused) return stop();
    const mine = ++seq;
    const id = voice.value || VOICES[0].id;
    status.textContent = "";
    try {
      if (!cache.has(id)) {
        play.textContent = "Đang tải…";
        const url = voiceSample(id);
        let blob;
        if (url) {
          // Tải nguyên file rồi mới phát: thẻ audio xin từng khúc (206), service worker không lưu đệm được.
          const res = await fetch(url);
          if (!res.ok) throw new Error("Không tải được file nghe thử.");
          blob = await res.blob();
        } else {
          ({ blob } = await (await citClient()).synth({ text: SAMPLE_TEXT, voiceId: id }));
        }
        cache.set(id, URL.createObjectURL(blob));
      }
      if (mine !== seq || !play.isConnected) return;
      audio.src = cache.get(id);
      setRate();
      await audio.play();
      label(true);
    } catch (err) {
      if (mine !== seq) return;
      label(false);
      status.textContent = err.message;
    }
  } }, "▶ Nghe thử");
  audio.addEventListener("ended", () => label(false));
  voice.addEventListener("change", stop);
  // Rời trang cài đặt thì dừng và trả bộ nhớ.
  addEventListener("hashchange", () => { stop(); for (const url of cache.values()) URL.revokeObjectURL(url); cache.clear(); }, { once: true });

  const fromCit = h("button", { class: "btn small", type: "button", "data-action": "voice-from-cit", onclick: async () => {
    fromCit.disabled = true;
    status.textContent = "Đang hỏi CIT Voice Studio…";
    try {
      const list = await (await citClient()).voices();
      own = list.filter((v) => !VOICES.some((x) => x.id === v.id));
      drawVoices(voice.value);
      status.textContent = own.length ? `Đã thêm ${own.length} giọng riêng từ CIT.` : "CIT không có giọng riêng nào ngoài danh sách.";
    } catch (err) {
      status.textContent = err.message;
    } finally {
      fromCit.disabled = false;
    }
  } }, "Lấy giọng từ CIT");

  return {
    voice, speed,
    node: [
      field("channel-voice", "Giọng", voice),
      field("channel-speed", "Tốc độ đọc", h("div", { class: "row" }, speed, speedLabel)),
      h("div", { class: "row wrap" }, play, fromCit),
      status,
      h("p", { class: "hint" }, "Nghe thử không cần mở CIT Voice Studio. Các giọng này do AI tạo."),
    ],
  };
}

// ---------- khối cài đặt ----------

export async function channelSection() {
  let channel;
  try {
    ({ brandkit: channel } = await api("/api/brandkit"));
  } catch {
    return null; // token sai hoặc mất mạng: trang cài đặt vẫn dùng được để nhập token
  }
  const message = h("p", { class: "field-error", hidden: true });

  const handle = h("input", { id: "brand-handle", type: "text", maxlength: "40", placeholder: "@tenkenh", value: channel.handle, autocapitalize: "off", spellcheck: "false" });
  const position = select("brand-position", [["tl", "Trên, bên trái"], ["tr", "Trên, bên phải"], ["bl", "Dưới, bên trái"], ["br", "Dưới, bên phải"]], channel.position);
  const watermark = h("input", { id: "brand-watermark", type: "checkbox", checked: channel.watermark });
  const logoFile = h("input", { id: "brand-logo", type: "file", accept: "image/*", hidden: true });
  const preview = h("div", { class: "brand-logo" });
  let logo = channel.logo;
  const drawLogo = () => preview.replaceChildren(...(logo
    ? [h("img", { src: logo, alt: "Logo" }), h("button", { class: "btn small", type: "button", onclick: () => { logo = null; drawLogo(); } }, "Bỏ logo")]
    : [h("span", { class: "muted" }, "Chưa có logo: watermark sẽ là @tên kênh.")]));
  drawLogo();
  logoFile.addEventListener("change", async () => {
    const file = logoFile.files[0];
    logoFile.value = "";
    if (!file) return;
    try {
      logo = await fileToPngDataUrl(file);
      message.hidden = true;
      drawLogo();
    } catch {
      message.textContent = "Không đọc được ảnh này.";
      message.hidden = false;
    }
  });

  const picker = voicePicker(channel);
  const clipVolume = select("channel-clip-volume", Object.entries(CLIP_VOLUME_LABELS), channel.clipVolume);
  const subtitleStyle = select("brand-subs", [["karaoke", "Karaoke (tô màu từ đang nói)"], ["box", "Hộp nền"], ["minimal", "Tối giản"]], channel.subtitleStyle);
  const cta = h("input", { id: "channel-cta", type: "text", maxlength: String(LIMITS.cta), value: channel.cta });
  const tone = select("channel-tone", TONES.map((t) => [t, t]), channel.tone);
  const faceless = h("input", { id: "channel-faceless", type: "checkbox", checked: channel.faceless });
  const about = h("textarea", { id: "channel-about", rows: "3", maxlength: String(LIMITS.about), placeholder: "Ví dụ: kênh đồ gia dụng cho người ở trọ, xưng \"mình\", gọi người xem là \"cả nhà\"" }, channel.about);
  const hashtags = h("input", { id: "channel-hashtags", type: "text", value: channel.hashtags.join(" "), placeholder: "#tenkenh #giadung", autocapitalize: "off", spellcheck: "false" });

  const save = h("button", { class: "btn primary", type: "submit", "data-action": "save-channel" }, "Lưu cài đặt kênh");
  return h("form", { class: "card form channel", onsubmit: async (e) => {
    e.preventDefault();
    save.disabled = true;
    try {
      const { brandkit } = await api("/api/brandkit", { method: "PUT", body: {
        handle: handle.value, position: position.value, watermark: watermark.checked, logo,
        voiceId: picker.voice.value, voiceSpeed: Number(picker.speed.value), clipVolume: clipVolume.value,
        subtitleStyle: subtitleStyle.value, cta: cta.value,
        tone: tone.value, faceless: faceless.checked, about: about.value, hashtags: cleanHashtags(hashtags.value),
      } });
      // Hiện đúng giá trị server đã chuẩn hoá.
      handle.value = brandkit.handle;
      cta.value = brandkit.cta;
      hashtags.value = brandkit.hashtags.join(" ");
      message.hidden = true;
      toast("Đã lưu cài đặt kênh");
    } catch (err) {
      message.textContent = err.message;
      message.hidden = false;
    } finally {
      save.disabled = false;
    }
  } },
    h("h2", {}, "Cài đặt kênh"),
    h("p", { class: "muted" }, "Áp dụng cho mọi dự án, trên mọi thiết bị. Chỗ nào đã sửa riêng trong một dự án thì dự án đó giữ nguyên."),
    h("h3", {}, "Kênh"),
    field("brand-handle", "Tên kênh", handle),
    h("div", { class: "field" }, h("label", { for: "brand-logo" }, "Logo"), preview, logoFile, h("div", { class: "row" }, h("button", { class: "btn small", type: "button", onclick: () => logoFile.click() }, "Chọn ảnh logo"))),
    field("brand-position", "Vị trí watermark", position),
    h("label", { class: "check" }, watermark, "Chèn watermark vào video"),
    h("h3", {}, "Giọng đọc"),
    ...picker.node,
    field("channel-clip-volume", "Tiếng của clip khi có giọng đọc", clipVolume),
    h("h3", {}, "Video"),
    field("brand-subs", "Kiểu phụ đề", subtitleStyle),
    field("channel-cta", "Lời kêu gọi", cta, "Hiện trong 2,5 giây cuối video."),
    h("h3", {}, "Nội dung đăng bài"),
    field("channel-tone", "Tone", tone),
    h("label", { class: "check" }, faceless, "Faceless (không có mặt người)"),
    field("channel-about", "Mô tả kênh", about, "AI dựa vào đây để chọn giọng điệu và cách xưng hô khi viết."),
    field("channel-hashtags", "Hashtag cố định", hashtags, `Luôn đứng đầu danh sách hashtag. Tối đa ${LIMITS.hashtags} thẻ.`),
    message,
    save,
  );
}
