import { isAppleMobile, asPhotoFile, copyPhoto } from "./photo-copy.js";
// Fixed framing across sessions. SVG guides are siblings of the video, never drawn
// into the JPEG. Each path is in a 300 x 400 portrait coordinate system.
const head = "M150 17 C131 17 130 34 134 46 Q136 53 141 56 L140 63";
const relaxed =
  " Q135 67 119 70 C104 73 104 91 103 104 L94 144 Q88 158 89 173 L86 193 Q80 208 87 218 Q92 222 94 211 L99 199 L99 191 Q107 168 109 151 L119 114 Q120 135 124 146 L118 178";
const flexed =
  " Q134 67 120 69 Q108 69 102 83 Q91 77 78 87 L65 91 Q68 78 65 64 L68 50 Q78 47 77 40 L73 34 L59 32 L53 38 L54 51 Q41 78 43 103 Q44 114 54 115 L89 111 Q104 115 115 106 L121 127 L125 148 L118 178";
const leg =
  " Q109 205 114 233 L118 268 Q115 279 119 291 C110 311 123 331 121 357 L111 374 Q104 383 117 383 L133 382 Q138 381 136 372 L132 357 Q133 338 137 320 Q140 307 135 289 L137 269 Q146 240 148 210 L150 205";
const profile =
  "M153 18 Q137 17 133 30 L133 39 L127 47 L132 49 L133 57 L143 58 L143 66 Q121 80 123 107 L127 126 Q122 145 128 169 L125 190 Q122 211 135 255 Q136 268 133 279 Q132 286 136 296 L141 359 L128 369 L114 375 Q109 382 120 383 L154 382 Q160 381 156 367 Q153 355 158 334 Q168 311 161 292 L159 280 Q177 229 174 211 Q188 196 175 168 Q164 144 174 112 Q180 77 163 66 L160 56 Q170 45 169 34 Q168 20 153 18 Z M151 83 Q140 104 145 141 L137 189 Q130 203 139 218 Q147 224 148 209 L151 197 Q162 161 160 145 L165 98";
export function guide(pose) {
  const back = pose === 2;
  const body = head + (pose === 1 ? flexed : relaxed) + leg;
  const detail = back
    ? "M150 70V133 M123 87Q126 109 142 110 M117 184Q137 193 150 182"
    : "M123 84Q137 84 146 90";
  const half =
    '<path d="' + body + '"/><path opacity=".6" d="' + detail + '"/>';
  return pose >= 3
    ? '<path transform="' +
        (pose === 3 ? "translate(300 0) scale(-1 1)" : "translate(0 0)") +
        '" d="' +
        profile +
        '"/>'
    : half + '<g transform="translate(300 0) scale(-1 1)">' + half + "</g>";
}

export function framing(width, height) {
  const w = Math.min(width, (height * 3) / 4),
    h = (w * 4) / 3;
  const out = Math.min(400, Math.max(1, Math.floor(w / 3)));
  return {
    x: (width - w) / 2,
    y: (height - h) / 2,
    w,
    h,
    width: out * 3,
    height: out * 4,
  };
}
export function capture(video, canvas) {
  if (!video.videoWidth || !video.videoHeight || video.readyState < 2)
    throw Error("Camera not ready.");
  const f = framing(video.videoWidth, video.videoHeight);
  canvas.width = f.width;
  canvas.height = f.height;
  canvas
    .getContext("2d")
    .drawImage(video, f.x, f.y, f.w, f.h, 0, 0, f.width, f.height);
}

export function camera({ poses, pose, save, upload, notify }) {
  const dialog = document.createElement("dialog");
  dialog.className = "camera";
  dialog.setAttribute("aria-label", "Take a progress photo");
  dialog.innerHTML = `
 <div class="row"><select aria-label="Pose" id="camPose"></select>
 <button aria-label="Close camera" id="camClose">×</button></div>
 <div class="viewfinder">
   <video autoplay muted playsinline></video>
   <canvas hidden></canvas>
   <div class="guides" hidden>
    <div class="thirds"></div>
    <svg viewBox="0 0 300 400" aria-hidden="true"></svg>
   </div>
   <output class="countdown" aria-live="polite"></output>
   <span class="cam-message" role="status">Starting camera…</span>
 </div>
 <div class="live-tools">
   <label class="row">Outline<input aria-label="Outline opacity" id="opacity" type="range" min="0" max="100" value="82"></label>
   <div class="cam-controls">
     <select id="delay" aria-label="Self-timer"><option value="0">No timer</option><option value="3">3 sec</option><option value="10">10 sec</option></select>
     <button id="shutter" aria-label="Capture photo" disabled></button>
     <button id="flip" disabled>Flip</button>
   </div>
 </div>
 <div class="copy-option" hidden><label><input id="copyToPhotos" type="checkbox"> Also save to Photos</label>
 <small>Press and hold the next preview to save a copy. This copy is outside the vault and may sync to iCloud.</small></div>
 <div class="strip review-tools" hidden><button id="retake">Retake</button><button class="primary" id="confirmPhoto">Save photo</button></div>
 <div class="strip error-tools" hidden><button id="retry">Retry</button><button id="useUpload">Upload photo</button></div>
 <small>Test images only · Only the photo is saved, without guides.</small>`;
  document.body.append(dialog);
  const el = (s) => dialog.querySelector(s),
    video = el("video"),
    canvas = el("canvas"),
    picker = el("#camPose"),
    guides = el(".guides"),
    message = el(".cam-message"),
    shutter = el("#shutter"),
    flip = el("#flip"),
    timer = el("#delay"),
    count = el(".countdown");
  poses.forEach((s, i) => picker.add(new Option(s, i)));
  picker.value = pose;
  picker.onchange = () => {
    el("svg").innerHTML = guide(+picker.value);
  };
  picker.onchange();
  el("#opacity").oninput = (e) => {
    guides.style.opacity = e.target.value / 100;
  };
  let stream,
    serial = 0,
    interval,
    facing = "user",
    saving = false;
  function cancelTimer() {
    clearInterval(interval);
    interval = null;
    count.textContent = "";
    timer.disabled = picker.disabled = flip.disabled = false;
    shutter.setAttribute("aria-label", "Capture photo");
    shutter.classList.remove("counting");
  }
  function stop() {
    serial++;
    cancelTimer();
    const previous = stream;
    stream = null;
    previous?.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  }
  function close() {
    stop();
    dialog.close();
    dialog.remove();
    canvas.width = canvas.height = 0;
    document.removeEventListener("visibilitychange", hide);
    window.removeEventListener("pagehide", hide);
  }
  function hide(event) {
    if (document.hidden || event.type === "pagehide") close();
  }
  function state(mode, text = "") {
    message.textContent = text;
    message.hidden = !text;
    video.hidden = mode === "review";
    canvas.hidden = mode !== "review";
    guides.hidden = mode !== "live";
    picker.disabled = mode === "review";
    el(".live-tools").hidden = !["live", "loading"].includes(mode);
    el(".review-tools").hidden = mode !== "review";
    el(".copy-option").hidden = mode !== "review" || !isAppleMobile();
    el(".error-tools").hidden = mode !== "error";
    shutter.disabled = flip.disabled = mode !== "live";
  }
  function fail(text) {
    stop();
    state("error", text);
  }
  async function start() {
    stop();
    state("loading", "Starting camera…");
    const ticket = serial;
    if (!navigator.mediaDevices?.getUserMedia) {
      fail(
        "Live camera unavailable. Use a secure browser window or upload a photo.",
      );
      return;
    }
    try {
      const next = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facing },
          width: { ideal: 1920 },
          height: { ideal: 1440 },
        },
        audio: false,
      });
      if (ticket !== serial || !dialog.open) {
        next.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = next;
      const track = stream.getVideoTracks()[0];
      track.onended = () => {
        if (serial === ticket)
          fail("Camera disconnected. Retry or upload a photo.");
      };
      video.muted = true;
      video.srcObject = next;
      await video.play();
      if (ticket !== serial) return;
      state("live");
      const actual = track.getSettings?.().facingMode;
      if (actual && actual !== facing) {
        facing = actual;
        message.hidden = false;
        message.textContent = "Only one camera available.";
      }
    } catch (e) {
      if (ticket !== serial) return;
      fail(
        e.name === "NotAllowedError"
          ? "Camera access was blocked. Allow camera access for this app or upload a photo."
          : "Camera unavailable. Check that it is connected and free, or upload a photo.",
      );
    }
  }
  function shoot() {
    try {
      capture(video, canvas);
      stop();
      state("review");
    } catch {
      fail("Could not capture a frame. Try again.");
    }
  }
  shutter.onclick = () => {
    if (interval) {
      cancelTimer();
      return;
    }
    let seconds = +timer.value;
    if (!seconds) {
      shoot();
      return;
    }
    timer.disabled = picker.disabled = flip.disabled = true;
    shutter.setAttribute("aria-label", "Cancel countdown");
    shutter.classList.add("counting");
    count.textContent = seconds;
    interval = setInterval(() => {
      if (--seconds === 0) shoot();
      else count.textContent = seconds;
    }, 1000);
  };
  flip.onclick = () => {
    facing = facing === "user" ? "environment" : "user";
    start();
  };
  el("#retry").onclick = el("#retake").onclick = start;
  el("#useUpload").onclick = () => {
    const p = +picker.value;
    close();
    upload(p);
  };
  el("#confirmPhoto").onclick = async () => {
    if (saving) return;
    saving = true;
    el("#confirmPhoto").disabled =
      el("#retake").disabled =
      el("#camClose").disabled =
        true;
    const alsoCopy = isAppleMobile() && el("#copyToPhotos").checked;
    let jpg;
    try {
      jpg = await save(canvas, +picker.value);
      close();
    } catch (e) {
      message.hidden = false;
      message.textContent = e.message || "Unable to save. Try again.";
    } finally {
      saving = false;
      el("#confirmPhoto").disabled =
        el("#retake").disabled =
        el("#camClose").disabled =
          false;
    }
    if (jpg && alsoCopy && !document.hidden) {
      try {
        await copyPhoto(asPhotoFile(jpg), notify);
      } catch {
        notify(
          "Saved in SpideyBuilder. Tap Save to Photos under the photo to try again.",
        );
      }
    }
  };
  el("#camClose").onclick = close;
  dialog.oncancel = (e) => {
    e.preventDefault();
    if (!saving) close();
  };
  document.addEventListener("visibilitychange", hide);
  window.addEventListener("pagehide", hide);
  dialog.showModal();
  start();
}
