// Staff QR scanner: opens the phone camera inside the page, reads the patient's QR code and checks them in.
// Uses the browser's built-in BarcodeDetector when available (Chrome on Android); otherwise loads the jsQR library.
// Note: browsers only allow camera access on HTTPS or on http://localhost.
(function () {
  const modalEl = document.getElementById("scanModal");
  if (!modalEl) return;
  const video = document.getElementById("scanVideo");
  const msg = document.getElementById("scanMessage");
  const tokenInput = document.getElementById("scanToken");
  const scanForm = document.getElementById("scanForm");
  let stream = null, running = false, detector = null, canvas = null;

  function say(text, isError) {
    msg.textContent = text;
    msg.className = "small mt-2 " + (isError ? "text-danger" : "text-muted");
  }
  function loadJsQR() {
    return new Promise(function (resolve, reject) {
      if (window.jsQR) return resolve();
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js";
      s.onload = resolve;
      s.onerror = function () { reject(new Error("Could not load the QR reader library.")); };
      document.head.appendChild(s);
    });
  }
  function stop() {
    running = false;
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    video.srcObject = null;
  }
  // A Clinic Cue QR contains .../staff/checkin/<32 hex characters>
  function handleText(text) {
    const m = /([0-9a-f]{32})/i.exec(text || "");
    if (!m) { say("That is not a Clinic Cue QR code. Keep scanning...", true); return false; }
    stop();
    say("Code found. Checking in...");
    tokenInput.value = m[1];
    scanForm.submit();                         // same server route as the manual box, so the server still verifies everything
    return true;
  }
  async function readFrame() {
    if (!running) return;
    try {
      if (video.readyState >= 2) {
        if (detector) {
          const codes = await detector.detect(video);
          if (codes.length && handleText(codes[0].rawValue)) return;
        } else if (window.jsQR) {
          canvas = canvas || document.createElement("canvas");
          canvas.width = video.videoWidth; canvas.height = video.videoHeight;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(video, 0, 0);
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = window.jsQR(img.data, img.width, img.height);
          if (code && handleText(code.data)) return;
        }
      }
    } catch (e) { /* ignore a single bad frame */ }
    setTimeout(readFrame, 250);
  }

  modalEl.addEventListener("shown.bs.modal", async function () {
    say("Starting camera...");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      say("Camera is not available here. Camera access needs HTTPS or http://localhost. Use the manual box instead.", true);
      return;
    }
    try {
      if ("BarcodeDetector" in window) detector = new BarcodeDetector({ formats: ["qr_code"] });
      else await loadJsQR();
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      video.srcObject = stream;
      await video.play();
      running = true;
      say("Point the camera at the patient's QR code.");
      readFrame();
    } catch (err) {
      stop();
      const denied = err && (err.name === "NotAllowedError" || err.name === "SecurityError");
      say(denied ? "Camera permission was denied. Allow it in the browser settings, or use the manual box." : (err.message || "Could not start the camera."), true);
    }
  });
  modalEl.addEventListener("hidden.bs.modal", stop);

  // Keep the queue fresh (every 30 s) but never while the scanner is open or someone is typing.
  setInterval(function () {
    const typing = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (!modalEl.classList.contains("show") && !typing) location.reload();
  }, 30000);
})();
