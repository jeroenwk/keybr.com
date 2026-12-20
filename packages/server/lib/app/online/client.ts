import { ApplicationError } from "@fastr/errors";

/** The session with keybr.com is over, the user has to sign in again. */
export class OnlineSessionError extends Error {
  constructor() {
    super("Not signed in to keybr.com");
  }
}

export type OnlineUser = {
  readonly email: string;
};

// Overridable for tests only.
function onlineUrl(path: string): string {
  return (process.env.KEYBR_ONLINE_URL || "https://www.keybr.com") + path;
}

async function send(
  path: string,
  {
    cookie = null,
    timeout = 20_000,
    ...init
  }: RequestInit & {
    readonly cookie?: string | null;
    readonly timeout?: number;
  } = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (cookie != null) {
    headers.set("Cookie", cookie);
  }
  const response = await fetch(onlineUrl(path), {
    ...init,
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(timeout),
  });
  if (cookie != null && (response.status === 401 || response.status === 403)) {
    throw new OnlineSessionError();
  }
  return response;
}

function expectOk(response: Response): Response {
  if (!response.ok) {
    throw new Error(`keybr.com answered with HTTP ${response.status}`);
  }
  return response;
}

/** Extracts the token from a login link, as e-mailed by keybr.com. */
export function parseLoginLink(link: string): string | null {
  const match =
    /^https:\/\/(?:www\.)?keybr\.com\/login\/([a-zA-Z0-9]{1,64})\/?$/.exec(
      link.trim(),
    );
  return match?.[1] ?? null;
}

/** Asks keybr.com to send an e-mail with a login link. */
export async function requestLoginLink(email: string): Promise<void> {
  const response = expectOk(
    await send("/auth/login/register-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    }),
  );
  const { error } = (await response.json()) as {
    error?: { message?: string };
  };
  if (error != null) {
    throw new ApplicationError(error.message ?? "Cannot send the e-mail");
  }
}

/** Opens a login link. Returns the keybr.com session cookie. */
export async function openLoginLink(token: string): Promise<string | null> {
  const response = await send(`/login/${token}`);
  if (response.status < 300 || response.status > 399) {
    return null; // Invalid or expired link.
  }
  const cookies = response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";", 1)[0])
    .filter((cookie) => !cookie.endsWith("="));
  return cookies.length > 0 ? cookies.join("; ") : null;
}

/** Finds whose session it is. */
export async function fetchUser(cookie: string): Promise<OnlineUser | null> {
  const html = await expectOk(await send("/account", { cookie })).text();
  const match = /var __PAGE_DATA__ = (\{.*?\});<\/script>/s.exec(html);
  const email = match && JSON.parse(match[1])?.user?.email;
  return typeof email === "string" && email !== "" ? { email } : null;
}

export async function fetchSettings(cookie: string): Promise<object | null> {
  const json = await expectOk(
    await send("/_/sync/settings", { cookie }),
  ).json();
  return json != null && typeof json === "object" && Object.keys(json).length
    ? json
    : null;
}

export async function downloadLessons(cookie: string): Promise<Uint8Array> {
  const response = await send("/_/sync/data", { cookie, timeout: 60_000 });
  if (response.status === 404) {
    return new Uint8Array();
  }
  return new Uint8Array(await expectOk(response).arrayBuffer());
}

export async function uploadLessons(
  cookie: string,
  data: Uint8Array,
): Promise<void> {
  expectOk(
    await send("/_/sync/data", {
      cookie,
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: data as Uint8Array<ArrayBuffer>,
    }),
  );
}

export async function signOut(cookie: string): Promise<void> {
  await send("/auth/logout", { cookie, timeout: 5_000 });
}
