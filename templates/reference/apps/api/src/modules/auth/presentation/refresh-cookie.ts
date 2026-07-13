import type { Request, Response } from 'express';

export const REFRESH_COOKIE_NAME = 'incidentflow_refresh';

/** Scoped to the auth router so the browser never sends it anywhere else. */
const COOKIE_PATH = '/api/auth';

export interface RefreshCookieOptions {
  secure: boolean;
}

export const setRefreshCookie = (
  response: Response,
  token: string,
  expiresAt: Date,
  options: RefreshCookieOptions,
): void => {
  response.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: options.secure,
    path: COOKIE_PATH,
    expires: expiresAt,
  });
};

export const clearRefreshCookie = (response: Response, options: RefreshCookieOptions): void => {
  response.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'strict',
    secure: options.secure,
    path: COOKIE_PATH,
  });
};

export const readRefreshCookie = (request: Request): string | null => {
  const cookies = request.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[REFRESH_COOKIE_NAME];
  return typeof value === 'string' && value.length > 0 ? value : null;
};
