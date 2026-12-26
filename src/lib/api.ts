let sessionToken: string | null = null;

export function setAuthToken(token: string | null) {
  sessionToken = token;
}

export function getAuthToken(): string | null {
  return sessionToken;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (sessionToken) {
    headers.set('Authorization', `Bearer ${sessionToken}`);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...options, headers });
  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await res.json() : await res.text();

  if (!res.ok) {
    const msg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: string }).error)
        : `Request failed (${res.status})`;
    throw new ApiError(res.status, msg);
  }

  return data as T;
}

export function uploadWithProgress<T = unknown>(
  url: string,
  formData: FormData,
  onProgress?: (percent: number) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    if (sessionToken) {
      xhr.setRequestHeader('Authorization', `Bearer ${sessionToken}`);
    }
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(parsed as T);
        } else {
          reject(new ApiError(xhr.status, parsed.error || `Upload failed (${xhr.status})`));
        }
      } catch {
        reject(new ApiError(xhr.status, `Upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new ApiError(0, 'Network error or server unreachable.'));
    xhr.onabort = () => reject(new ApiError(0, 'Upload cancelled.'));
    xhr.send(formData);
  });
}

function sendChunkXhr(
  uploadId: string,
  index: number,
  blob: Blob,
  onChunkBytes: (loaded: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const url = `/api/uploads/chunk?uploadId=${encodeURIComponent(uploadId)}&index=${index}`;
    xhr.open('POST', url, true);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    if (sessionToken) {
      xhr.setRequestHeader('Authorization', `Bearer ${sessionToken}`);
    }
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) onChunkBytes(ev.loaded);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
        return;
      }
      try {
        const parsed = JSON.parse(xhr.responseText || '{}');
        reject(new ApiError(xhr.status, parsed.error || `Chunk upload failed (${xhr.status})`));
      } catch {
        reject(new ApiError(xhr.status, `Chunk upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new ApiError(0, 'Network error while uploading chunk.'));
    xhr.onabort = () => reject(new ApiError(0, 'Upload cancelled.'));
    xhr.send(blob);
  });
}

export async function uploadFileChunked<T = unknown>(
  kind: 'video' | 'music' | 'game',
  file: File,
  meta: Record<string, unknown>,
  onProgress?: (percent: number) => void
): Promise<T> {
  const init = await apiFetch<{ uploadId: string; chunkSize: number; totalChunks: number }>(
    '/api/uploads/init',
    {
      method: 'POST',
      body: JSON.stringify({
        kind,
        filename: file.name,
        sizeBytes: file.size,
        mimeType: file.type || '',
        meta,
      }),
    }
  );

  const { uploadId, chunkSize, totalChunks } = init;
  try {
    let completedBytes = 0;
    for (let i = 0; i < totalChunks; i++) {
      const start = i * chunkSize;
      const end = Math.min(file.size, start + chunkSize);
      const slice = file.slice(start, end);

      let lastErr: unknown;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await sendChunkXhr(uploadId, i, slice, (loaded) => {
            if (onProgress && file.size > 0) {
              const pct = Math.min(99, Math.round(((completedBytes + loaded) / file.size) * 100));
              onProgress(pct);
            }
          });
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          if (err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429) {
            throw err;
          }
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        }
      }
      if (lastErr) throw lastErr;
      completedBytes += end - start;
      if (onProgress && file.size > 0) {
        onProgress(Math.min(99, Math.round((completedBytes / file.size) * 100)));
      }
    }

    const result = await apiFetch<T>('/api/uploads/complete', {
      method: 'POST',
      body: JSON.stringify({ uploadId }),
    });
    if (onProgress) onProgress(100);
    return result;
  } catch (err) {
    apiFetch(`/api/uploads/${encodeURIComponent(uploadId)}`, { method: 'DELETE' }).catch(() => undefined);
    throw err;
  }
}
