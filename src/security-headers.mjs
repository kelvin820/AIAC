// Sent with every page, file and API answer on Cloudflare. Same values as vercel.json and server.mjs (a test compares them).
export const SECURITY_HEADERS = {
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'strict-origin-when-cross-origin',
  'Content-Security-Policy':"default-src 'self'; style-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; img-src 'self' https://tile.openstreetmap.org; frame-ancestors 'none'; base-uri 'none'",
};
// Vercel adds this by itself. The login password must never travel over plain http.
export const TRANSPORT_HEADERS = {'Strict-Transport-Security':'max-age=63072000'};
// Until the owner has accepted the new site, search engines are asked to stay out. Remove this line to open it.
export const PREVIEW_HEADERS = {'X-Robots-Tag':'noindex, nofollow'};
