import { mapWithConcurrency, PHOTO_UPLOAD_BATCH_SIZE, MAX_PHOTOS_PER_UPLOAD } from "./imageUpload";

const GOOGLE_API_SCRIPT = "https://apis.google.com/js/api.js";
const GOOGLE_GIS_SCRIPT = "https://accounts.google.com/gsi/client";
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";

let scriptsPromise = null;
let pickerPromise = null;

function loadScript(src, id) {
  return new Promise((resolve, reject) => {
    const existing = document.getElementById(id);
    if (existing) {
      if (existing.dataset.loaded === "true") {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error(`Failed to load ${src}`)), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.id = id;
    script.src = src;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      script.dataset.loaded = "true";
      resolve();
    };
    script.onerror = () => {
      script.remove();
      reject(new Error(`Failed to load ${src}`));
    };
    document.head.appendChild(script);
  });
}

function ensureGoogleScripts() {
  if (!scriptsPromise) {
    scriptsPromise = Promise.all([
      loadScript(GOOGLE_API_SCRIPT, "google-api-script"),
      loadScript(GOOGLE_GIS_SCRIPT, "google-gis-script"),
    ]).catch(error => { scriptsPromise = null; throw error; });
  }
  return scriptsPromise;
}

function loadPickerModule() {
  if (!pickerPromise) {
    pickerPromise = new Promise((resolve, reject) => {
      if (!window.gapi?.load) {
        reject(new Error("Google Drive picker failed to load."));
        return;
      }

      window.gapi.load("picker", {
        callback: () => resolve(),
        onerror: () => reject(new Error("Google Drive picker failed to load.")),
        timeout: 15000,
        ontimeout: () => reject(new Error("Google Drive took too long to load. Try again.")),
      });
    }).catch(error => { pickerPromise = null; throw error; });
  }

  return pickerPromise;
}

function requestDriveAccessToken(clientId) {
  return new Promise((resolve, reject) => {
    if (!window.google?.accounts?.oauth2?.initTokenClient) {
      reject(new Error("Google sign-in libraries are unavailable."));
      return;
    }

    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      error_callback: () => reject(new Error("Google sign-in was closed or blocked. Allow popups and try again.")),
      callback: (response) => {
        if (response?.error) {
          reject(new Error(response.error_description || response.error || "Google authorization failed."));
          return;
        }
        resolve(response.access_token);
      },
    });

    tokenClient.requestAccessToken({ prompt: "consent" });
  });
}

function openPicker(apiKey, accessToken, appId) {
  return new Promise((resolve, reject) => {
    const { google } = window;
    if (!google?.picker) {
      reject(new Error("Google Drive picker is unavailable."));
      return;
    }

    const docsView = new google.picker.DocsView(google.picker.ViewId.DOCS_IMAGES);
    docsView.setMimeTypes("image/jpeg,image/png,image/webp");
    const pickerBuilder = new google.picker.PickerBuilder()
      .setDeveloperKey(apiKey)
      .setOAuthToken(accessToken)
      .setAppId(appId)
      .setOrigin(window.location.origin)
      .addView(docsView)
      .setMaxItems(MAX_PHOTOS_PER_UPLOAD)
      .enableFeature(google.picker.Feature.MULTISELECT_ENABLED);
    const picker = pickerBuilder.setCallback((data) => {
      if (data.action === google.picker.Action.PICKED) {
        resolve(data[google.picker.Response.DOCUMENTS] || []);
        return;
      }
      if (data.action === google.picker.Action.CANCEL) {
        resolve([]);
      }
    })
      .build();

    picker.setVisible(true);
  });
}

async function downloadDriveFile(doc, accessToken) {
  const fileId = doc?.[window.google.picker.Document.ID];
  const name = doc?.[window.google.picker.Document.NAME] || `drive-file-${fileId}`;
  const mimeType = doc?.[window.google.picker.Document.MIME_TYPE] || "image/jpeg";

  if (!fileId) return null;

  const response = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!response.ok) {
    throw new Error(response.status === 401 ? "Google access expired. Please reconnect Drive." : `Could not download ${name} (${response.status}). Try selecting it again.`);
  }

  const blob = await response.blob();
  if (blob.size > 30 * 1024 * 1024) throw new Error(`${name} is larger than the 30 MB image limit.`);
  return new File([blob], name, { type: blob.type || mimeType });
}

export async function prepareGoogleDrive() {
  await ensureGoogleScripts();
  await loadPickerModule();
}

export async function pickGoogleDriveImageFiles({ apiKey, clientId, appId, onFiles, onProgress }) {
  if (!apiKey || !clientId) {
    throw new Error("Google Drive import is not configured yet.");
  }

  await prepareGoogleDrive();

  const accessToken = await requestDriveAccessToken(clientId);
  const docs = await openPicker(apiKey, accessToken, appId || clientId.split("-")[0]);
  if (!docs.length) return { imported: 0, failures: [] };
  if (docs.length > MAX_PHOTOS_PER_UPLOAD) {
    throw new Error(`Select up to ${MAX_PHOTOS_PER_UPLOAD} photos at a time.`);
  }

  let imported = 0;
  let completed = 0;
  const failures = [];
  for (let start = 0; start < docs.length; start += PHOTO_UPLOAD_BATCH_SIZE) {
    const batch = docs.slice(start, start + PHOTO_UPLOAD_BATCH_SIZE);
    const downloaded = await mapWithConcurrency(batch, 3, async (doc) => {
      const name = doc?.[window.google.picker.Document.NAME] || "Drive photo";
      try {
        return { file: await downloadDriveFile(doc, accessToken), name };
      } catch (error) {
        return { error, name };
      } finally {
        completed += 1;
        onProgress?.(completed, docs.length);
      }
    });

    const files = [];
    for (const result of downloaded) {
      if (result.error) failures.push(`${result.name}: ${result.error.message}`);
      else if (result.file) files.push(result.file);
      else failures.push(`${result.name}: file was unavailable.`);
    }

    if (files.length) {
      try {
        await onFiles(files);
        imported += files.length;
      } catch (error) {
        failures.push(`${files.length} photo${files.length === 1 ? "" : "s"} failed to upload: ${error.message}`);
      }
    }
  }

  return { imported, failures };
}
