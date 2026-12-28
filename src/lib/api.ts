export class ApiError extends Error {
  status: number;
  details?: Record<string, string[]>;

  constructor(message: string, status: number, details?: Record<string, string[]>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export const sessionInvalidatedEvent = 'attendwise:session-invalidated';
let authRevision = 0;

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const isAuthRequest = endpoint.startsWith('/api/auth/');
  const requestRevision = authRevision;
  const response = await fetch(endpoint, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    credentials: 'include', // Ensures HTTP-only session cookies are sent and received
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 401 && !isAuthRequest && requestRevision === authRevision) {
      window.dispatchEvent(new Event(sessionInvalidatedEvent));
    }
    let errorMsg = data?.error || `Request failed with status ${response.status}`;
    if (data?.details && typeof data.details === 'object' && Object.keys(data.details).length > 0) {
      const detailedIssues = Object.entries(data.details)
        .map(([field, errs]) => `${field}: ${Array.isArray(errs) ? errs.join(', ') : String(errs)}`)
        .join('; ');
      if (detailedIssues) {
        if (errorMsg === 'Validation failed') {
          errorMsg = `Validation failed: ${detailedIssues}`;
        } else if (!errorMsg.includes(detailedIssues)) {
          errorMsg = `${errorMsg} (${detailedIssues})`;
        }
      }
    }
    throw new ApiError(errorMsg, response.status, data?.details);
  }

  if (isAuthRequest && options.method === 'POST') authRevision += 1;
  return data as T;
}

export const api = {
  get: <T>(endpoint: string) => request<T>(endpoint, { method: 'GET' }),
  post: <T>(endpoint: string, body?: any) =>
    request<T>(endpoint, { method: 'POST', body: body ? JSON.stringify(body) : undefined }),
  patch: <T>(endpoint: string, body?: any) =>
    request<T>(endpoint, { method: 'PATCH', body: body ? JSON.stringify(body) : undefined }),
  put: <T>(endpoint: string, body?: any) =>
    request<T>(endpoint, { method: 'PUT', body: body ? JSON.stringify(body) : undefined }),
  delete: <T>(endpoint: string) => request<T>(endpoint, { method: 'DELETE' }),
};
