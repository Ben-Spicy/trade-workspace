/**
 * Reads a JSON object from the request body.
 * @param request - Incoming route request
 * @returns The parsed object
 * @throws When the body is missing or not an object
 */
export async function readJson<T>(request: Request): Promise<T> {
  const body: unknown = await request.json()
  if (body == null || typeof body !== 'object') throw new Error('请求体不是 JSON')
  return body as T
}

/** Error that already knows the HTTP status the route should return. */
export class HttpError extends Error {
  readonly status: number

  /**
   * @param message - Text returned as `{ error }`
   * @param status - HTTP status
   */
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/**
 * Turns a thrown ledger error into a JSON response. Missing env is 503; other failures are 400.
 * @param task - Handler that returns the success response
 * @returns The success response, or an error body
 */
export async function run(task: () => Promise<Response>): Promise<Response> {
  try {
    return await task()
  } catch (error) {
    if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status })
    const message = error instanceof Error ? error.message : '请求失败'
    const status = message.includes('还没有配置') ? 503 : 400
    return Response.json({ error: message }, { status })
  }
}

/**
 * Empty success body for writes that have nothing to return.
 * @returns A 204 response
 */
export function noContent(): Response {
  return new Response(null, { status: 204 })
}
