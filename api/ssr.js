export default async function handler(req, res) {
  const { default: server } = await import("../dist/server/server.js");
  const proto = req.headers["x-forwarded-proto"] || "https";
  const host = req.headers["host"] || "localhost";
  const url = new URL(req.url, `${proto}://${host}`);
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value) headers.set(key, Array.isArray(value) ? value.join(", ") : value);
  }
  let body = undefined;
  if (req.method !== "GET" && req.method !== "HEAD") {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    if (chunks.length > 0) body = Buffer.concat(chunks);
  }
  const request = new Request(url.toString(), {
    method: req.method,
    headers,
    body,
  });
  const response = await server.fetch(request);
  res.status(response.status);
  response.headers.forEach((v, k) => {
    if (k !== "transfer-encoding") res.setHeader(k, v);
  });
  if (response.body) {
    const reader = response.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(value);
    }
    res.end();
  } else {
    const buf = await response.arrayBuffer();
    res.send(Buffer.from(buf));
  }
}
