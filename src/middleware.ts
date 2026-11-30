// First visit → give this browser its own farm (hs_farm cookie), so every judge has a
// private herd and only their own cows ring their phone.
import { NextResponse, type NextRequest } from "next/server";

const RE = /^f[a-z0-9]{6,12}$/;

export function middleware(req: NextRequest) {
  const has = req.cookies.get("hs_farm")?.value;
  if (has && RE.test(has)) return NextResponse.next();
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const id = "f" + Array.from(bytes, (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
  // make the cookie visible to this very request's API calls too
  req.cookies.set("hs_farm", id);
  const res = NextResponse.next({ request: { headers: req.headers } });
  res.cookies.set("hs_farm", id, { path: "/", maxAge: 60 * 60 * 24, sameSite: "lax", httpOnly: true });
  return res;
}

// pages only — API calls carry the cookie the page set; scripts without it use the default farm
export const config = { matcher: ["/", "/((?!api|_next|images|sounds|favicon|icon|apple).*)"] };
