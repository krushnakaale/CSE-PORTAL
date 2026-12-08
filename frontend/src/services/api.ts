import type { FieldValues, Resolver } from 'react-hook-form';
import type { ZodType } from 'zod';
import type { MediaAsset } from '../types';

export class ApiRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function api<T = any>(
  path: string,
  method = 'GET',
  data?: unknown
): Promise<T> {
  const cleanPath = path.replace(/^\/+/, '');
  const response = await fetch(`/api/v1/${cleanPath}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: data === undefined ? undefined : JSON.stringify(data),
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const errBody = await response.json();
      if (errBody && typeof errBody.detail === 'string') {
        message = errBody.detail;
      } else if (Array.isArray(errBody?.detail) && errBody.detail[0]?.msg) {
        message = String(errBody.detail[0].msg);
      }
    } catch {
      // Fallback when response is non-JSON
    }
    throw new ApiRequestError(message, response.status);
  }

  return response.json() as Promise<T>;
}

export async function uploadMediaFile(
  file: File,
  title: string,
  kind: string
): Promise<MediaAsset> {
  const form = new FormData();
  form.append('file', file);
  form.append('title', title);
  form.append('kind', kind);

  const response = await fetch('/api/v1/media/upload', {
    method: 'POST',
    credentials: 'same-origin',
    body: form,
  });

  if (!response.ok) {
    let message = `Upload failed (${response.status})`;
    try {
      const errBody = await response.json();
      if (errBody?.detail) message = String(errBody.detail);
    } catch {
      // ignore
    }
    throw new Error(message);
  }

  return response.json() as Promise<MediaAsset>;
}

/** Lightweight React Hook Form resolver backed by Zod v4 safeParse. */
export function zodValidator<TFieldValues extends FieldValues>(
  schema: ZodType<TFieldValues>
): Resolver<TFieldValues> {
  return async (values) => {
    const parsed = await schema.safeParseAsync(values);
    if (parsed.success) {
      return { values: parsed.data, errors: {} };
    }
    const errors: Record<string, { type: string; message: string }> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'root');
      if (!errors[key]) {
        errors[key] = { type: 'validation', message: issue.message };
      }
    }
    return { values: {} as Record<string, never>, errors: errors as any };
  };
}
