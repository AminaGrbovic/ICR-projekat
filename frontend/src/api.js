import axios from "axios";

export const apiBaseUrl = (import.meta.env.VITE_API_URL || "/api").replace(/\/+$/, "");
const http = axios.create({ baseURL: apiBaseUrl, headers: { "Content-Type": "application/json" } });
const inFlightGetRequests = new Map();
const getRetryDelayMs = 250;

http.interceptors.request.use((config) => {
  const token = Object.prototype.hasOwnProperty.call(config, "pawsSessionToken")
    ? config.pawsSessionToken
    : localStorage.getItem("vet-token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

http.interceptors.response.use(
  (response) => response,
  (error) => {
    const config = error.config;
    const url = config?.url;
    const path = url ? new URL(url, window.location.origin).pathname : "";
    const isPublicRoute = ["/login", "/owners/register", "/health", "/public/vets-count"].includes(path);
    const authorization = config?.headers?.Authorization
      || config?.headers?.authorization
      || config?.headers?.get?.("Authorization")
      || "";
    const requestToken = /^Bearer\s+(.+)$/i.exec(authorization)?.[1];

    if (
      error.response?.status === 401
      && requestToken
      && requestToken === localStorage.getItem("vet-token")
      && !isPublicRoute
    ) {
      window.dispatchEvent(new Event("paws:session-expired"));
    }

    return Promise.reject(error);
  },
);

export function getApiError(error) {
  const data = error?.response?.data;
  const status = error?.response?.status;
  const url = error?.config?.url || "";
  const fieldErrors = data?.errors
    ? Object.entries(data.errors).flatMap(([field, messages]) =>
        (Array.isArray(messages) ? messages : [messages]).map((message) => `${field}: ${message}`),
      )
    : [];
  if (fieldErrors.length) {
    const validationMessage = data?.message && !/^(The given data was invalid|Invalid data)\.?$/i.test(data.message)
      ? `${data.message} `
      : "";
    return `${validationMessage}${fieldErrors.join(" ")}`;
  }

  const serverMessage = typeof data?.message === "string" ? data.message : "";
  const safeServerMessages = [
    "Tijelo zahtjeva je preveliko.",
  ];
  if (serverMessage && ![
    "Not Found",
    "Forbidden",
    "Unauthorized",
    "Internal Server Error",
    "Too Many Attempts.",
    "The given data was invalid.",
    "Invalid JSON body",
  ].includes(serverMessage)) {
    if (!/stack|mongo|jwt|password|passwordHash|token/i.test(serverMessage) || safeServerMessages.includes(serverMessage)) {
      return serverMessage;
    }
  }

  if (status === 400) return "Zahtjev nije ispravan. Provjerite unesene podatke.";
  if (status === 401) return url.includes("/login")
    ? "Korisničko ime ili lozinka nisu ispravni."
    : "Vaša sesija je istekla. Prijavite se ponovo.";
  if (status === 403) return "Nemate dozvolu za ovu radnju.";
  if (status === 404) return "Traženi podatak nije pronađen.";
  if (status === 409) return "Došlo je do konflikta. Provjerite dostupnost i pokušajte ponovo.";
  if (status === 422) return "Provjerite unesene podatke.";
  if (status === 429) return "Previše pokušaja. Pokušajte ponovo kasnije.";
  if (status >= 500) return "Došlo je do greške na serveru. Pokušajte ponovo kasnije.";
  if (!error?.response) return "Nije moguće uspostaviti vezu sa serverom. Provjerite internet konekciju i pokušajte ponovo.";
  return "Radnja trenutno nije dostupna. Pokušajte ponovo.";
}

const requestGet = async (url, data, sessionToken) => {
  const config = { method: "get", url, data, pawsSessionToken: sessionToken };
  try {
    const { data: result } = await http.request(config);
    return result;
  } catch (error) {
    const status = error?.response?.status;
    const isTransient = !error?.response || (status >= 500 && status < 600);
    if (!isTransient || localStorage.getItem("vet-token") !== sessionToken) throw error;

    await new Promise((resolve) => setTimeout(resolve, getRetryDelayMs));
    if (localStorage.getItem("vet-token") !== sessionToken) throw error;

    const { data: result } = await http.request(config);
    return result;
  }
};

const request = (method, url, data) => {
  if (method.toLowerCase() !== "get") {
    return http.request({ method, url, data }).then(({ data: result }) => result);
  }

  const sessionToken = localStorage.getItem("vet-token");
  const key = JSON.stringify([url, data ?? null, sessionToken]);
  const existingRequest = inFlightGetRequests.get(key);
  if (existingRequest) return existingRequest;

  const pendingRequest = Promise.resolve().then(() => requestGet(url, data, sessionToken));
  inFlightGetRequests.set(key, pendingRequest);
  const clearPendingRequest = () => {
    if (inFlightGetRequests.get(key) === pendingRequest) inFlightGetRequests.delete(key);
  };
  pendingRequest.then(clearPendingRequest, clearPendingRequest);
  return pendingRequest;
};
const queryString = (filters = {}) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, value);
  }
  const query = search.toString();
  return query ? `?${query}` : "";
};
const resource = (path) => ({
  list: (filters) => request("get", `${path}${queryString(filters)}`),
  get: (id) => request("get", `${path}/${id}`),
  create: (data) => request("post", path, data),
  update: (id, data) => request("put", `${path}/${id}`, data),
  remove: (id) => request("delete", `${path}/${id}`),
  reactivate: (id) => request("patch", `${path}/${encodeURIComponent(id)}/reactivate`, {}),
});

export const api = {
  // welcome: () => axios.get("/backend-welcome").then(({ data }) => data),
  welcome: () =>
  axios.get(
    /^https?:\/\//i.test(apiBaseUrl)
      ? apiBaseUrl.replace(/\/api$/, "") + "/"
      : "/backend-welcome"
  ).then(({ data }) => data),
  health: () => request("get", "/health"),
  logout: () => request("post", "/logout"),
  register: (data) => request("post", "/owners/register", data),
  login: (data) => request("post", "/login", data),
  vetsCount: () => request("get", "/public/vets-count"),
  medicines: resource("/medicine"),
  owners: {
    list: (filters) => request("get", `/owners${queryString(filters)}`),
    create: (data) => request("post", "/owners", data),
    me: () => request("get", "/owners/me"),
    updateMe: (data) => request("put", "/owners/me", data),
    changePassword: (data) => request("put", "/owners/me/password", data),
    get: (id) => request("get", `/owners/${id}`),
    update: (id, data) => request("put", `/owners/${id}`, data),
    remove: (id) => request("delete", `/owners/${id}`),
    reactivate: (id) => request("patch", `/owners/${encodeURIComponent(id)}/reactivate`, {}),
  },
  pets: {
    ...resource("/pets"),
    examinations: (id, filters) => request("get", `/pets/${encodeURIComponent(id)}/examinations${queryString(filters)}`),
  },
  vets: {
    ...resource("/vets"),
    account: (id) => request("get", `/vets/${id}/account`),
    createAccount: (id, data) => request("post", `/vets/${id}/account`, data),
  },
  vet: {
    me: () => request("get", "/vet/me"),
    reservations: () => request("get", "/vet/me/reservations"),
    reservation: (id) => request("get", `/vet/me/reservations/${id}`),
    medicines: () => request("get", "/vet/medicines"),
    changePassword: (data) => request("put", "/vet/me/password", data),
  },
  examinations: {
    list: (filters) => request("get", `/examinations${queryString(filters)}`),
    get: (id) => request("get", `/examinations/${encodeURIComponent(id)}`),
    create: (data) => request("post", "/examinations", data),
  },
  reservations: {
    list: () => request("get", "/reservations"),
    availability: (veterinarId, datum) => request("get", `/reservations/availability?veterinar_id=${encodeURIComponent(veterinarId)}&datum=${encodeURIComponent(datum)}`),
    create: (data) => request("post", "/reservations", data),
    remove: (id) => request("delete", `/reservations/${id}`),
    changeStatus: (id, status) => request("patch", `/reservations/${id}/status`, { status }),
  },
  notifications: {
    list: (filters) => request("get", `/notifications${queryString(filters)}`),
    unreadCount: () => request("get", "/notifications/unread-count"),
    markRead: (id) => request("patch", `/notifications/${encodeURIComponent(id)}/read`),
    markAllRead: () => request("patch", "/notifications/read-all"),
  },
};

export default api;
