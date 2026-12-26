// Requests that carry a key must not follow a redirect to another host. Cloudflare Workers rejects
// redirect:'error', so every runtime asks for 'manual' and treats a redirect as a failed request.
export async function directFetch(url, init = {}, fetchImpl = globalThis.fetch) {
  const response = await fetchImpl(url, {...init, redirect:'manual'});
  if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) throw TypeError('fetch failed');
  return response;
}
