import type {
  User,
  Document,
  Conversation,
  Message,
  DocumentSummaryResponse,
  SummaryStyle,
  SemanticSearchResponse,
  HealthStatus,
  WorkflowRequest,
  WorkflowSummary,
  WorkflowResult
} from "../types";

// Keep browser requests on the same origin by default. Vite proxies /api during
// development and Nginx/Vercel proxy it in production unless VITE_API_URL is set.
export const getApiBaseUrl = (envOverride?: { VITE_API_URL?: string; PROD?: boolean }): string => {
  const metaEnv = envOverride ?? ((import.meta as unknown as { env?: Record<string, any> })?.env || {});
  const rawUrl = metaEnv.VITE_API_URL || "";
  if (!rawUrl || String(rawUrl).trim() === "") return "/api/v1";
  const cleanUrl = String(rawUrl).trim().replace(/\/+$/, "");
  if (metaEnv.PROD && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(cleanUrl)) {
    console.warn("Ignoring localhost VITE_API_URL in production build; falling back to /api/v1");
    return "/api/v1";
  }
  return cleanUrl.endsWith("/api/v1") ? cleanUrl : `${cleanUrl}/api/v1`;
};

const BASE_URL = getApiBaseUrl();

const DEFAULT_CACHE_TTL_MS = 15_000;
const inFlightGets = new Map<string, Promise<unknown>>();
const responseCache = new Map<string, { data: unknown; expiresAt: number }>();

const getCacheKey = (cleanPath: string, token: string | null): string =>
  `${token || "anon"}:${cleanPath}`;

export const clearApiCache = (): void => {
  inFlightGets.clear();
  responseCache.clear();
};

export const invalidateApiCache = (pathPrefix: string): void => {
  const cleanPrefix = pathPrefix.startsWith("/") ? pathPrefix : `/${pathPrefix}`;
  for (const key of responseCache.keys()) {
    const colonIdx = key.indexOf(":");
    const route = colonIdx >= 0 ? key.slice(colonIdx + 1) : key;
    if (route.startsWith(cleanPrefix)) {
      responseCache.delete(key);
    }
  }
};

const shouldCachePath = (cleanPath: string): boolean =>
  cleanPath === "/auth/me" ||
  cleanPath.startsWith("/documents") && !cleanPath.includes("/search") ||
  cleanPath.startsWith("/chat/conversations");

const invalidateRelatedCaches = (cleanPath: string): void => {
  if (cleanPath.startsWith("/documents")) {
    invalidateApiCache("/documents");
  } else if (cleanPath.startsWith("/chat")) {
    invalidateApiCache("/chat");
  } else if (cleanPath.startsWith("/auth")) {
    clearApiCache();
  }
};

interface ApiRequestConfig {
  cacheTtlMs?: number;
  skipCache?: boolean;
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  retries?: number,
  delay = 1000,
  cacheConfig?: ApiRequestConfig
): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const effectiveRetries = retries !== undefined ? retries : method === "GET" ? 2 : 0;
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const token = localStorage.getItem("documind_token");
  const cacheKey = getCacheKey(cleanPath, token);
  const ttl = cacheConfig?.cacheTtlMs ?? (shouldCachePath(cleanPath) ? DEFAULT_CACHE_TTL_MS : 0);

  if (method === "GET" && ttl > 0 && !cacheConfig?.skipCache) {
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as T;
    }
    const existingFlight = inFlightGets.get(cacheKey);
    if (existingFlight) {
      return existingFlight as Promise<T>;
    }
  }

  const execute = async (): Promise<T> => {
    try {
      const headers = new Headers(options.headers || {});

      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }

      if (options.body && !(options.body instanceof FormData)) {
        headers.set("Content-Type", "application/json");
      }

      const response = await fetch(`${BASE_URL}${cleanPath}`, {
        ...options,
        headers
      });

      if (response.status === 204) {
        if (method !== "GET") invalidateRelatedCaches(cleanPath);
        return {} as T;
      }

      let data: any;
      const contentType = response.headers.get("content-type");
      if (contentType && contentType.includes("application/json")) {
        data = await response.json();
      } else {
        const text = await response.text();
        data = { error: text };
      }

      if (!response.ok) {
        if (response.status >= 500 && effectiveRetries > 0) {
          console.warn(`HTTP ${response.status} server error. Retrying in ${delay}ms... (${effectiveRetries} left)`);
          await new Promise((resolve) => setTimeout(resolve, delay));
          return apiRequest<T>(path, options, effectiveRetries - 1, delay * 2, { skipCache: true });
        }

        let errMsg = "An unknown error occurred.";
        if (data?.error) {
          errMsg = typeof data.error === "string" ? data.error : JSON.stringify(data.error);
        } else if (typeof data?.detail === "string") {
          errMsg = data.detail;
        } else if (Array.isArray(data?.detail)) {
          errMsg = data.detail.map((d: any) => d.msg || d.type || "Validation error").join("; ");
        } else if (data?.detail) {
          errMsg = JSON.stringify(data.detail);
        } else {
          errMsg = `HTTP error! status: ${response.status}`;
        }

        throw new Error(errMsg);
      }

      if (method === "GET" && ttl > 0) {
        responseCache.set(cacheKey, { data, expiresAt: Date.now() + ttl });
      } else if (method !== "GET") {
        invalidateRelatedCaches(cleanPath);
      }

      return data as T;
    } catch (err: any) {
      if (err instanceof TypeError && effectiveRetries > 0) {
        console.warn(`Connection dropped. Retrying in ${delay}ms... (${effectiveRetries} left)`);
        await new Promise((resolve) => setTimeout(resolve, delay));
        return apiRequest<T>(path, options, effectiveRetries - 1, delay * 2, { skipCache: true });
      }
      throw err;
    }
  };

  if (method === "GET" && ttl > 0 && !cacheConfig?.skipCache) {
    const promise = execute().finally(() => {
      inFlightGets.delete(cacheKey);
    });
    inFlightGets.set(cacheKey, promise);
    return promise;
  }

  return execute();
}

export const authApi = {
  register: (name: string, email: string, password: string) =>
    apiRequest<{ id: number; name: string; email: string }>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ name, email, password })
    }),

  login: (email: string, password: string) =>
    apiRequest<{ access_token: string; token_type: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        username: email.trim(),
        password
      })
    }),

  getMe: () => apiRequest<User>("/auth/me")
};

export const healthApi = {
  check: () => apiRequest<HealthStatus>("/health", {}, 0)
};

export const docApi = {
  upload: (file: File, options?: { asyncProcess?: boolean }) => {
    const formData = new FormData();
    formData.append("file", file);
    const qs = options?.asyncProcess ? "?async_process=true" : "";

    return apiRequest<Document>(`/documents${qs}`, {
      method: "POST",
      body: formData
    });
  },

  retry: (id: number, force = false, asyncProcess = false) => {
    const params: string[] = [];
    if (force) params.push("force=true");
    if (asyncProcess) params.push("async_process=true");
    const qs = params.length > 0 ? `?${params.join("&")}` : "";
    return apiRequest<Document>(`/documents/${id}/retry${qs}`, {
      method: "POST"
    });
  },

  list: (status?: string, type?: string, skipCache = false) => {
    let url = "/documents";
    const queries = [];
    if (status) queries.push(`status=${encodeURIComponent(status)}`);
    if (type) queries.push(`file_type=${encodeURIComponent(type)}`);
    if (queries.length > 0) {
      url += `?${queries.join("&")}`;
    }
    return apiRequest<Document[]>(url, {}, undefined, 1000, { skipCache });
  },

  getById: (id: number, skipCache = false) =>
    apiRequest<Document>(`/documents/${id}`, {}, undefined, 1000, { skipCache }),

  delete: (id: number) => apiRequest<void>(`/documents/${id}`, { method: "DELETE" }),

  summarize: (id: number, style: SummaryStyle = "Executive") =>
    apiRequest<DocumentSummaryResponse>(`/documents/${id}/summarize`, {
      method: "POST",
      body: JSON.stringify({ style })
    }),

  summarizeMany: (documentIds: number[] | undefined, style: SummaryStyle = "Executive") =>
    apiRequest<DocumentSummaryResponse>("/documents/summarize", {
      method: "POST",
      body: JSON.stringify({
        document_ids: documentIds && documentIds.length > 0 ? documentIds : null,
        style
      })
    }),

  search: (
    query: string,
    selectedDocIds?: number[],
    topK = 8,
    similarityThreshold = 0.15
  ) =>
    apiRequest<SemanticSearchResponse>("/documents/search", {
      method: "POST",
      body: JSON.stringify({
        query: query.trim(),
        selected_document_ids: selectedDocIds && selectedDocIds.length > 0 ? selectedDocIds : null,
        top_k: topK,
        similarity_threshold: similarityThreshold
      })
    }),

  reconcileVectors: () =>
    apiRequest<{ scanned_vectors: number; orphans_removed: number; orphan_ids: string[] }>(
      "/documents/reconcile-vectors",
      { method: "POST" }
    )
};

export const chatApi = {
  createConversation: (title: string = "New Chat Session") =>
    apiRequest<Conversation>("/chat/conversations", {
      method: "POST",
      body: JSON.stringify({ title: title.trim() || "New Chat Session" })
    }),

  listConversations: () => apiRequest<Conversation[]>("/chat/conversations"),

  renameConversation: (id: number, title: string) =>
    apiRequest<Conversation>(`/chat/conversations/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ title: title.trim() || "Chat Session" })
    }),

  deleteConversation: (id: number) =>
    apiRequest<void>(`/chat/conversations/${id}`, { method: "DELETE" }),

  listMessages: (convId: number) => apiRequest<Message[]>(`/chat/conversations/${convId}/messages`),

  submitQuestion: (convId: number, content: string, selectedDocIds?: number[]) =>
    apiRequest<Message>(`/chat/conversations/${convId}/messages`, {
      method: "POST",
      body: JSON.stringify({
        content: content.trim(),
        selected_document_ids: selectedDocIds && selectedDocIds.length > 0 ? selectedDocIds : null
      })
    })
};

export const workflowApi = {
  start: (payload: WorkflowRequest) =>
    apiRequest<WorkflowSummary | WorkflowResult>(
      "/workflows",
      {
        method: "POST",
        body: JSON.stringify(payload)
      },
      0
    ),

  list: (limit = 20) =>
    apiRequest<WorkflowSummary[]>(`/workflows?limit=${limit}`, {}, 1, 800, { skipCache: true }),

  getStatus: (workflowId: string) =>
    apiRequest<WorkflowSummary>(`/workflows/${encodeURIComponent(workflowId)}`, {}, 0, 500, {
      skipCache: true
    }),

  getResult: (workflowId: string) =>
    apiRequest<WorkflowResult>(`/workflows/${encodeURIComponent(workflowId)}/result`, {}, 0, 500, {
      skipCache: true
    }),

  cancel: (workflowId: string) =>
    apiRequest<{ workflow_id: string; status: string; message: string }>(
      `/workflows/${encodeURIComponent(workflowId)}/cancel`,
      { method: "POST" },
      0
    )
};
