/** B7：PCのUSBカメラ（getUserMedia）。映像を映し、静止画を1枚撮って canvas で返す。 */
export function cameraAvailable() {
  return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

export async function startCamera(videoEl) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1920 }, height: { ideal: 1080 } },
    audio: false,
  });
  videoEl.srcObject = stream;
  videoEl.setAttribute('playsinline', '');
  videoEl.muted = true;
  await videoEl.play();
  return stream;
}

export function stopCamera(stream, videoEl) {
  stream?.getTracks().forEach((t) => t.stop());
  if (videoEl) videoEl.srcObject = null;
}

export function snapshot(videoEl) {
  const c = document.createElement('canvas');
  c.width = videoEl.videoWidth;
  c.height = videoEl.videoHeight;
  c.getContext('2d').drawImage(videoEl, 0, 0);
  return c;
}
