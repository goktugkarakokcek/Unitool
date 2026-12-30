import { supabase } from '../lib/supabase';

const API_BASE_URL = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined) || 'http://localhost:8000/api/v1'
).replace(/\/$/, '');

export const OFFLINE_MUTATION_MESSAGE =
  'İnternet bağlantısı gerekli. Çevrimdışıyken yalnızca kayıtlı verilerini salt-okunur olarak görüntüleyebilirsin.';

export class ApiError extends Error {
  status: number;
  code: string | null;
  detail: unknown;
  isOffline: boolean;

  constructor(
    status: number,
    message: string,
    code: string | null = null,
    detail: unknown = null,
    isOffline = false
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.detail = detail;
    this.isOffline = isOffline;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  formData?: FormData;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method || 'GET';
  const isMutation = method !== 'GET';

  if (isMutation && typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new ApiError(0, OFFLINE_MUTATION_MESSAGE, 'OFFLINE', null, true);
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (session?.access_token) {
    headers['Authorization'] = `Bearer ${session.access_token}`;
  }

  let fetchBody: BodyInit | undefined;
  if (options.formData) {
    fetchBody = options.formData;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    fetchBody = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: fetchBody,
    });
  } catch {
    if (isMutation) {
      throw new ApiError(0, OFFLINE_MUTATION_MESSAGE, 'OFFLINE', null, true);
    }
    throw new ApiError(
      0,
      'Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.',
      'NETWORK_ERROR',
      null,
      true
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const rawDetail = data?.detail;
    if (rawDetail && typeof rawDetail === 'object') {
      throw new ApiError(
        response.status,
        String(rawDetail.message || `HTTP ${response.status}`),
        rawDetail.code ? String(rawDetail.code) : null,
        rawDetail
      );
    }
    throw new ApiError(
      response.status,
      typeof rawDetail === 'string' ? rawDetail : `İstek başarısız oldu (HTTP ${response.status}).`,
      null,
      rawDetail
    );
  }

  return data as T;
}
