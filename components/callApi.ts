const FAILED_MESSAGE = 'That did not work. Please try again.'
const OFFLINE_MESSAGE = 'The desk cannot be reached. Check the connection and try again.'

/** What one of our API routes answered: the JSON body when it worked, or an error message to show. */
export type ApiResult<Answer> = { answer: Answer; error: null } | { answer: null; error: string }

type Outcome = { ok: boolean; answer: { error?: { message?: string } } | null }

async function send(method: string, path: string, body?: object): Promise<Outcome> {
  const response = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  // A route may answer without a body (sign-out answers 204), so a missing body is not a failure.
  return { ok: response.ok, answer: await response.json().catch(() => null) }
}

/** Calls one of our API routes. Answers with an error message to show, or null when it worked. */
export async function callApi(method: string, path: string, body?: object): Promise<string | null> {
  try {
    const { ok, answer } = await send(method, path, body)
    return ok ? null : answer?.error?.message ?? FAILED_MESSAGE
  } catch {
    return OFFLINE_MESSAGE
  }
}

/** Like callApi, for a route whose JSON answer the screen needs. */
export async function callApiFor<Answer>(method: string, path: string, body?: object): Promise<ApiResult<Answer>> {
  try {
    const { ok, answer } = await send(method, path, body)
    if (ok && answer) return { answer: answer as Answer, error: null }
    return { answer: null, error: answer?.error?.message ?? FAILED_MESSAGE }
  } catch {
    return { answer: null, error: OFFLINE_MESSAGE }
  }
}
