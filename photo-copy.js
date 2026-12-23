// iPadOS may use a desktop user agent. Do not start a desktop download on capture.
export function isAppleMobile(device = navigator) {
  return (
    /iPhone|iPad|iPod/.test(device.userAgent) ||
    (/Macintosh/.test(device.userAgent) && device.maxTouchPoints > 1)
  );
}

// This function must reach share() without awaiting anything. WebKit may
// require a fresh user gesture after the encrypted vault write completes.
export async function offerPhoto(file, device = navigator) {
  const payload = { files: [file] };
  try {
    if (
      typeof device.share !== "function" ||
      (device.canShare && !device.canShare(payload))
    )
      return "unsupported";
    if (device.userActivation?.isActive === false) return "retry";
    await device.share(payload);
    return "returned"; // iOS doesn't disclose which action was selected.
  } catch (error) {
    if (error.name === "AbortError") return "cancelled";
    return "retry";
  }
}

export function asPhotoFile(jpeg) {
  // No pose, health data or date in the filename or share text.
  return new File([jpeg], "Photo.jpg", { type: "image/jpeg" });
}

export async function copyPhoto(file, notify) {
  const mobile = isAppleMobile();
  // On iPhone the native sheet can be blank. Always show the JPEG first
  // and let a new tap initiate sharing. Keep the preview after dismissal.
  const result = mobile ? "preview" : await offerPhoto(file);
  if (!mobile && (result === "returned" || result === "cancelled")) return;
  if (document.hidden) return;
  const dialog = document.createElement("dialog");
  dialog.className = "photo-copy";
  dialog.setAttribute("aria-label", "Save a copy");
  dialog.innerHTML = `
 <div class="row"><h2>${mobile ? "Save to Photos" : "Save a copy"}</h2><button aria-label="Close">×</button></div>
 <p role="status">${mobile ? "<strong>Press and hold the photo below.</strong> Choose Save to Photos or Save Image in the menu." : "Download a JPEG to your device."}</p>
 <img alt="Photo to save">
 <p class="hint"></p>
 <p>This copy is outside your private vault and may sync to cloud storage.</p>
 <div class="strip"><button class="primary">Open share sheet</button><a download="Photo.jpg">Download JPEG</a></div>`;
  const url = URL.createObjectURL(file);
  const retry = dialog.querySelector(".primary");
  retry.hidden =
    result === "unsupported" || typeof navigator.share !== "function";
  const hint = dialog.querySelector(".hint");
  const help =
    "If the menu is missing, tap Download JPEG. Open the download in Files, tap Share, then Save Image.";
  if (mobile) hint.textContent = help;
  retry.onclick = async () => {
    retry.disabled = true;
    const outcome = await offerPhoto(file);
    retry.disabled = false;
    if (!dialog.open) return;
    if (outcome === "unsupported") retry.hidden = true;
    if (!mobile && outcome === "returned") dialog.close();
    else
      hint.textContent =
        outcome === "returned"
          ? "Check Photos for the copy. " + help
          : "Your original is still in SpideyBuilder. " + help;
  };
  dialog.querySelector("img").src = url;
  dialog.querySelector("a").href = url;
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.onclose = () => {
    URL.revokeObjectURL(url);
    dialog.remove();
  };
  document.body.append(dialog);
  dialog.showModal();
}
