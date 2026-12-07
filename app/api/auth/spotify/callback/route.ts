import { NextRequest, NextResponse } from "next/server";

/**
 * Spotify redirects here after the user approves (or cancels) the connection.
 * Pass the code and state on to the app; the Settings tab sends both to the
 * backend, which only accepts the code if the state matches the one issued
 * when this user pressed Connect.
 */
export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");

  const url = new URL("/", request.url);

  if (error) {
    url.searchParams.set("error", "spotify_auth_failed");
    return NextResponse.redirect(url);
  }

  if (!code) {
    url.searchParams.set("error", "no_code");
    return NextResponse.redirect(url);
  }

  url.searchParams.set("spotify_code", code);
  if (state) {
    url.searchParams.set("spotify_state", state);
  }

  return NextResponse.redirect(url);
}
