const API_URL =
  import.meta.env.VITE_API_URL ||
  (window.location.port === "5181" || window.location.port === "5173"
    ? "http://127.0.0.1:8000"
    : window.location.origin);

const TOKEN_KEY = "glimpse_token";

export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY);
}

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/**
 * Core request helper. Adds the bearer token automatically when present,
 * and unwraps FastAPI's {"detail": "..."} error shape into a plain
 * Error message so callers don't have to think about the transport.
 */
async function request(path, { method = "GET", body, isForm = false, auth = true } = {}) {
  const headers = {};
  if (!isForm) headers["Content-Type"] = "application/json";
  if (auth || path.includes("/guests") || path.startsWith("/guest-access")) {
    const token = getToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    credentials: "include",
    ...(method !== "GET" && body ? { body: isForm ? body : JSON.stringify(body) } : {}),
  });

  if (res.status === 204) return null;

  let data = null;
  try {
    data = await res.json();
  } catch {
    // no JSON body — fine for some responses
  }

  if (!res.ok) {
    const message = data?.detail
      ? typeof data.detail === "string"
        ? data.detail
        : JSON.stringify(data.detail)
      : `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }

  return data;
}

export const api = {
  // --- Auth ---
  register: async (email, password, name) => {
    const data = await request("/auth/register", { method: "POST", body: { email, password, name }, auth: false });
    setToken(data.access_token);
    return data;
  },
  forgotPassword: (email) => request("/auth/forgot-password", { method: "POST", body: { email }, auth: false }),
  resetPassword: (token, password) =>
    request("/auth/reset-password", { method: "POST", body: { token, password }, auth: false }),

  login: async (email, password) => {
    const form = new URLSearchParams();
    form.set("username", email);
    form.set("password", password);
    const res = await fetch(`${API_URL}/auth/login`, { method: "POST", body: form, credentials: "include" });
    const data = await res.json();
    if (!res.ok) throw new ApiError(data?.detail || "Login failed", res.status);
    setToken(data.access_token);
    return data;
  },

  me: () => request("/auth/me"),
  logout: () => request("/auth/logout", { method: "POST" }),

  // --- Events (organiser) ---
  createEvent: (payload) => request("/events", { method: "POST", body: payload }),
  listEvents: () => request("/events"),
  getEvent: (eventId) => request(`/events/${eventId}`),
  updateEvent: (eventId, payload) => request(`/events/${eventId}`, { method: "PATCH", body: payload }),
  listPublicGalleries: () => request("/events/public"),
  getPublicEvent: (slug) => request(`/events/public/${slug}`, { auth: false }),
  listPublicPhotos: (slug) => request(`/events/public/${slug}/photos`, { auth: false }),

  // --- Public event lookup (guest side) ---
  getEventByInvite: (slug) => request(`/events/join/${slug}`, { auth: false }),

  // --- Photos (organiser) ---
  uploadPhotos: (eventId, files) => {
    const form = new FormData();
    [...files].forEach((f) => form.append("files", f));
    return request(`/events/${eventId}/photos`, { method: "POST", body: form, isForm: true });
  },
  listPhotos: (eventId) => request(`/events/${eventId}/photos`),
  deletePhoto: (eventId, photoId) =>
    request(`/events/${eventId}/photos/${photoId}`, { method: "DELETE" }),

  // --- Guests ---
  joinEvent: (slug, payload) =>
    request(`/events/${slug}/guests`, { method: "POST", body: payload, auth: false }),
  uploadSelfie: (slug, guestId, file) => {
    const form = new FormData();
    form.append("file", file);
    return request(`/events/${slug}/guests/${guestId}/selfie`, {
      method: "POST",
      body: form,
      isForm: true,
      auth: false,
    });
  },
  listGuestPhotos: (slug, guestId) =>
    request(`/events/${slug}/guests/${guestId}/photos`, { auth: false }),
  getGuestGallery: (slug, guestId) =>
    request(`/events/${slug}/guests/${guestId}/gallery`, { auth: false }),
  listGuestAlbumsByEmail: (email) =>
    request(`/guest-access/albums?email=${encodeURIComponent(email)}`, { auth: false }),
  addFavorite: (slug, guestId, photoId) =>
    request(`/events/${slug}/guests/${guestId}/favorites/${photoId}`, { method: "POST", auth: false }),
  deleteGuestData: (slug, guestId) =>
    request(`/events/${slug}/guests/${guestId}`, { method: "DELETE", auth: false }),
  updateGuestConsent: (slug, guestId, consentGiven) =>
    request(`/events/${slug}/guests/${guestId}/consent`, {
      method: "PATCH",
      body: { consent_given: consentGiven },
      auth: false,
    }),
};

export function fileUrl(path) {
  if (!path) return "";
  if (path.startsWith("/files//media?")) path = path.slice(7);
  return path.startsWith("http") ? path : `${API_URL}${path}`;
}

export { API_URL };
