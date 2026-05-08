import { createClerkClient } from "@clerk/backend"

function getSecretKey(): string {
  const key = process.env.CLERK_SECRET_KEY
  if (!key) throw new Error("CLERK_SECRET_KEY is not set")
  return key
}

function getPublishableKey(): string {
  const key = process.env.CLERK_PUBLISHABLE_KEY || process.env.VITE_CLERK_PUBLISHABLE_KEY
  if (!key) throw new Error("CLERK_PUBLISHABLE_KEY is not set")
  return key
}

export async function requireAuth(request: Request): Promise<string> {
  try {
    const client = createClerkClient({
      secretKey: getSecretKey(),
      publishableKey: getPublishableKey(),
    })

    const requestState = await client.authenticateRequest(request, {
      authorizedParties: [new URL(request.url).origin],
    })

    if (!requestState.isSignedIn) {
      throw new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      })
    }

    return requestState.toAuth().userId
  } catch (e) {
    if (e instanceof Response) throw e
    console.error("[Auth] requireAuth failed:", e)
    throw new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    })
  }
}
