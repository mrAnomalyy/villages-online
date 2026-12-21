import { NextResponse } from "next/server";
import { GatewayMapProxy } from "../../../../lib/gateway-map-proxy";

const proxy = new GatewayMapProxy();

export async function GET(
  _request: Request,
  context: { params: Promise<{ mapId: string }> }
): Promise<NextResponse> {
  const { mapId } = await context.params;

  try {
    const map = await proxy.getMap(mapId);
    return NextResponse.json(map);
  } catch (error) {
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "Map load failed." },
      { status: 400 }
    );
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ mapId: string }> }
): Promise<NextResponse> {
  const { mapId } = await context.params;

  try {
    const body = (await request.json()) as { map: unknown; action?: string };
    return NextResponse.json(proxy.saveLocalMap(mapId, body));
  } catch (error) {
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "Map save failed." },
      { status: 400 }
    );
  }
}
