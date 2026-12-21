import { NextResponse } from "next/server";
import type { MapAsset } from "@villages/shared";
import { GatewayMapProxy } from "../../../lib/gateway-map-proxy";

const proxy = new GatewayMapProxy();

export async function GET(): Promise<NextResponse> {
  const maps = await proxy.listMaps();
  return NextResponse.json(maps);
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json()) as { map?: unknown } | MapAsset;
    const result = await proxy.saveCloudMap(body);
    return NextResponse.json(result.payload, { status: result.status });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to save cloud map." },
      { status: 400 }
    );
  }
}
