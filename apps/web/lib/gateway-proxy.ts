import { NextResponse, type NextRequest } from "next/server";

const BODYLESS_METHODS = new Set(["GET", "HEAD"]);
const FORWARDED_AUTH_HEADERS = ["authorization", "x-player-id", "x-player-token"] as const;

/**
 * Forwards client `/api/gateway/*` HTTP requests to the internal Gateway service.
 */
export class GatewayProxy {
  private readonly gatewayUrl: string;

  constructor(gatewayUrl = process.env.INTERNAL_GATEWAY_URL ?? "http://127.0.0.1:4000") {
    this.gatewayUrl = gatewayUrl;
  }

  public async forward(request: NextRequest, pathSegments: string[]): Promise<NextResponse> {
    const search = request.nextUrl.search || "";
    const targetUrl = `${this.gatewayUrl}/${pathSegments.join("/")}${search}`;
    const body = await this.readRequestBody(request);

    const response = await fetch(targetUrl, {
      method: request.method,
      headers: this.buildForwardHeaders(request.headers),
      body,
      cache: "no-store",
    });

    const responseBody = await response.text();
    return new NextResponse(responseBody, {
      status: response.status,
      headers: {
        "Content-Type": response.headers.get("content-type") ?? "application/json",
      },
    });
  }

  private async readRequestBody(request: NextRequest): Promise<string | undefined> {
    if (BODYLESS_METHODS.has(request.method)) {
      return undefined;
    }
    const rawBody = await request.text();
    return rawBody.length > 0 ? rawBody : undefined;
  }

  private buildForwardHeaders(incoming: Headers): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": incoming.get("content-type") ?? "application/json",
    };

    for (const headerName of FORWARDED_AUTH_HEADERS) {
      const value = incoming.get(headerName);
      if (value) {
        headers[headerName] = value;
      }
    }

    return headers;
  }
}
