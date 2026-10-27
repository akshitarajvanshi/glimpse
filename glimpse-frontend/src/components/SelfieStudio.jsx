import { useEffect, useRef, useState } from "react";
import Viewfinder from "./Viewfinder";

const CANVAS_SIZE = 1024;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function canvasToBlob(canvas) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.92);
  });
}

export default function SelfieStudio({ onConfirm }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const hiddenFileInputRef = useRef(null);
  const streamRef = useRef(null);
  const imageRef = useRef(null);
  const dragRef = useRef(null);

  const [mode, setMode] = useState("camera");
  const [loadingCamera, setLoadingCamera] = useState(true);
  const [cameraError, setCameraError] = useState("");
  const [editorError, setEditorError] = useState("");
  const [imageReady, setImageReady] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);

  const stopCamera = () => {
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  const startCamera = async () => {
    setCameraError("");
    setLoadingCamera(true);
    stopCamera();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      setCameraError("We could not access your camera. You can still upload a photo instead.");
    } finally {
      setLoadingCamera(false);
    }
  };

  useEffect(() => {
    if (mode === "camera") {
      startCamera();
    } else {
      stopCamera();
    }
    return stopCamera;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    return () => stopCamera();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openImage = async (file) => {
    if (!file) return;
    setBusy(true);
    setEditorError("");
    try {
      const img = await loadImage(file);
      imageRef.current = img;
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setImageReady(true);
      setMode("editor");
    } catch {
      setEditorError("That image could not be loaded.");
    } finally {
      setBusy(false);
    }
  };

  const captureFromCamera = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    setBusy(true);
    setEditorError("");

    try {
      const captureCanvas = document.createElement("canvas");
      captureCanvas.width = video.videoWidth;
      captureCanvas.height = video.videoHeight;
      const ctx = captureCanvas.getContext("2d");
      ctx.drawImage(video, 0, 0, captureCanvas.width, captureCanvas.height);
      const blob = await canvasToBlob(captureCanvas);
      const file = new File([blob], "selfie-camera.jpg", { type: "image/jpeg" });
      await openImage(file);
    } catch {
      setEditorError("We could not capture the photo.");
    } finally {
      setBusy(false);
    }
  };

  const clampOffset = (nextOffset, img = imageRef.current, currentZoom = zoom) => {
    const canvas = canvasRef.current;
    if (!canvas || !img) return nextOffset;

    const cw = canvas.width;
    const ch = canvas.height;
    const baseScale = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
    const scale = baseScale * currentZoom;
    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;
    const centeredX = (cw - drawW) / 2;
    const centeredY = (ch - drawH) / 2;

    return {
      x: Math.min(-centeredX, Math.max(centeredX, nextOffset.x)),
      y: Math.min(-centeredY, Math.max(centeredY, nextOffset.y)),
    };
  };

  const drawCanvas = () => {
    const canvas = canvasRef.current;
    const img = imageRef.current;
    if (!canvas || !img) return;

    const ctx = canvas.getContext("2d");
    const cw = canvas.width;
    const ch = canvas.height;
    const baseScale = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
    const scale = baseScale * zoom;
    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;
    const centeredX = (cw - drawW) / 2;
    const centeredY = (ch - drawH) / 2;
    const bounded = clampOffset(offset, img, zoom);

    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = "#f7f2ef";
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, centeredX + bounded.x, centeredY + bounded.y, drawW, drawH);

    ctx.strokeStyle = "rgba(35, 26, 31, 0.14)";
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, cw - 16, ch - 16);
    ctx.strokeStyle = "rgba(236, 76, 130, 0.24)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cw / 2, 0);
    ctx.lineTo(cw / 2, ch);
    ctx.moveTo(0, ch / 2);
    ctx.lineTo(cw, ch / 2);
    ctx.stroke();
  };

  useEffect(() => {
    if (mode === "editor" && imageReady) {
      drawCanvas();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, imageReady, zoom, offset]);

  const onPointerDown = (e) => {
    if (mode !== "editor" || !imageReady) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startOffset: offset,
    };
  };

  const onPointerMove = (e) => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const next = {
      x: dragRef.current.startOffset.x + (e.clientX - dragRef.current.startX) * scaleX,
      y: dragRef.current.startOffset.y + (e.clientY - dragRef.current.startY) * scaleY,
    };
    setOffset(clampOffset(next));
  };

  const endDrag = (e) => {
    if (dragRef.current && dragRef.current.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  };

  const commitPhoto = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !imageRef.current) return;

    setBusy(true);
    setEditorError("");
    try {
      drawCanvas();
      const blob = await canvasToBlob(canvas);
      if (!blob) {
        throw new Error("Could not process the cropped image.");
      }
      const file = new File([blob], "selfie.jpg", { type: blob.type || "image/jpeg" });
      const previewUrl = URL.createObjectURL(blob);
      onConfirm({ file, previewUrl });
    } catch (err) {
      setEditorError(err.message || "Could not save the photo.");
    } finally {
      setBusy(false);
    }
  };

  const resetEditor = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const closeAndReset = () => {
    stopCamera();
    setMode("camera");
    setCameraError("");
    setEditorError("");
    setImageReady(false);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    imageRef.current = null;
    dragRef.current = null;
  };

  return (
    <div className="card mt-8 overflow-hidden border border-ink/10 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink/10 px-5 py-4">
        <div>
          <p className="font-body text-sm font-semibold text-ink">Selfie studio</p>
          <p className="font-body text-xs text-muted">
            Take a photo on the spot or upload one, then crop it before we run face detection.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setMode("camera")} className="btn-secondary !px-4 !py-2 text-sm">
            Camera
          </button>
          <button
            type="button"
            onClick={() => hiddenFileInputRef.current?.click()}
            className="btn-secondary !px-4 !py-2 text-sm"
          >
            Upload
          </button>
          <button type="button" onClick={closeAndReset} className="btn-secondary !px-4 !py-2 text-sm">
            Close
          </button>
        </div>
      </div>

      <input
        ref={hiddenFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          openImage(e.target.files?.[0]);
          e.currentTarget.value = "";
        }}
      />

      {mode === "camera" && (
        <div className="grid gap-6 px-5 py-5 md:grid-cols-[1.15fr_0.85fr]">
          <Viewfinder color="text-pink" className="overflow-hidden rounded-3xl bg-mist">
            <div className="aspect-square bg-ink">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
              />
            </div>
          </Viewfinder>

          <div className="flex flex-col justify-center">
            <h2 className="font-display text-2xl font-semibold text-ink">Take it right here</h2>
            <p className="mt-2 font-body text-muted">
              Point the camera at your face, tap capture, and we’ll let you crop it before matching.
            </p>
            {cameraError && <p className="mt-4 font-body text-sm text-pink-dark">{cameraError}</p>}
            {loadingCamera && !cameraError && (
              <p className="mt-4 font-body text-sm text-muted">Starting camera…</p>
            )}
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" onClick={captureFromCamera} disabled={busy} className="btn-primary">
                {busy ? "Working…" : "Capture photo"}
              </button>
              <button type="button" onClick={() => hiddenFileInputRef.current?.click()} className="btn-secondary">
                Upload instead
              </button>
            </div>
          </div>
        </div>
      )}

      {mode === "editor" && (
        <div className="grid gap-6 px-5 py-5 md:grid-cols-[1.05fr_0.95fr]">
          <div>
            <Viewfinder color="text-pink" className="block overflow-hidden rounded-3xl bg-mist">
              <canvas
                ref={canvasRef}
                width={CANVAS_SIZE}
                height={CANVAS_SIZE}
                className="block h-auto w-full touch-none select-none rounded-3xl"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                onLostPointerCapture={endDrag}
              />
            </Viewfinder>
            <p className="mt-3 font-body text-sm text-muted">
              Drag to reposition the crop. Zoom to tighten around your face.
            </p>
          </div>

          <div className="flex flex-col justify-center">
            <h2 className="font-display text-2xl font-semibold text-ink">Crop your selfie</h2>
            <p className="mt-2 font-body text-muted">
              Center your face, keep a little breathing room, and we’ll scan the edited version only.
            </p>

            <div className="mt-6">
              <label className="mb-2 block font-body text-sm font-medium text-ink">
                Zoom: {Math.round(zoom * 100)}%
              </label>
              <input
                type="range"
                min="1"
                max="2.6"
                step="0.01"
                value={zoom}
                onChange={(e) => {
                  const nextZoom = Number(e.target.value);
                  setZoom(nextZoom);
                  setOffset((prev) => clampOffset(prev, imageRef.current, nextZoom));
                }}
                className="w-full"
              />
            </div>

            {editorError && <p className="mt-4 font-body text-sm text-pink-dark">{editorError}</p>}

            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" onClick={commitPhoto} disabled={busy} className="btn-primary">
                {busy ? "Saving…" : "Use this photo"}
              </button>
              <button type="button" onClick={resetEditor} className="btn-secondary">
                Reset crop
              </button>
              <button type="button" onClick={() => setMode("camera")} className="btn-secondary">
                Retake
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
