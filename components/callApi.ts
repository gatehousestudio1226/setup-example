/** Calls one of our API routes. Answers with an error message to show, or null when it worked. */
export async function callApi(method: string, path: string, body?: object): Promise<string | null> {
  try {
    const response = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
    if (response.ok) return null
    const answer = await response.json().catch(() => null)
    return answer?.error?.message ?? 'That did not work. Please try again.'
  } catch {
    return 'The desk cannot be reached. Check the connection and try again.'
  }
}
