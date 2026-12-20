import { cookies } from "next/headers";
import { ADMIN_COOKIE_NAME, ADMIN_PASSWORD } from "@/lib/admin-auth";

/** Same cookie check as `proxy.ts`, which only covers `/admin/*`, so `/api/admin/*` must enforce it itself. */
export async function isAdminRequest(): Promise<boolean> {
  const store = await cookies();
  return store.get(ADMIN_COOKIE_NAME)?.value === ADMIN_PASSWORD;
}

export function unauthorized(): Response {
  return Response.json({ error: "Admin sign-in required." }, { status: 401 });
}
