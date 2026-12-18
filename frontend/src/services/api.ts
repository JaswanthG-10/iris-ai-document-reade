import type {
  User,
  Document,
  Conversation,
  Message,
  DocumentSummaryResponse,
  SummaryStyle,
  SemanticSearchResponse,
  HealthStatus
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

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  retries?: number,
  delay = 1000
): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const effectiveRetries = retries !== undefined ? retries : method === "GET" ? 2 : 0;

  try {
    const token = localStorage.getItem("documind_token");
    const headers = new Headers(options.headers || {});

    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    if (options.body && !(options.body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
    }

    const cleanPath = path.startsWith("/") ? path : `/${path}`;
    const response = await fetch(`${BASE_URL}${cleanPath}`, {
      ...options,
      headers
    });

    if (response.status === 204) {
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
        return apiRequest<T>(path, options, effectiveRetries - 1, delay * 2);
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

    return data as T;
  } catch (err: any) {
    if (err instanceof TypeError && effectiveRetries > 0) {
      console.warn(`Connection dropped. Retrying in ${delay}ms... (${effectiveRetries} left)`);
      await new Promise((resolve) => setTimeout(resolve, delay));
      return apiRequest<T>(path, options, effectiveRetries - 1, delay * 2);
    }
    throw err;
  }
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
  upload: (file: File) => {
    const formData = new FormData();
    formData.append("file", file);

    return apiRequest<Document>("/documents", {
      method: "POST",
      body: formData
    });
  },

  retry: (id: number, force = false) =>
    apiRequest<Document>(`/documents/${id}/retry${force ? "?force=true" : ""}`, {
      method: "POST"
    }),

  list: (status?: string, type?: string) => {
    let url = "/documents";
    const queries = [];
    if (status) queries.push(`status=${encodeURIComponent(status)}`);
    if (type) queries.push(`file_type=${encodeURIComponent(type)}`);
    if (queries.length > 0) {
      url += `?${queries.join("&")}`;
    }
    return apiRequest<Document[]>(url);
  },

  getById: (id: number) => apiRequest<Document>(`/documents/${id}`),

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
