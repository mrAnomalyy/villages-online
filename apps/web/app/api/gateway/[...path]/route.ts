import type { NextRequest, NextResponse } from "next/server";
import { GatewayProxy } from "../../../../lib/gateway-proxy";

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

const gatewayProxy = new GatewayProxy();

async function handleProxy(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const { path } = await context.params;
  return gatewayProxy.forward(request, path);
}

export async function GET(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return handleProxy(request, context);
}

export async function POST(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return handleProxy(request, context);
}

export async function PUT(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return handleProxy(request, context);
}

export async function PATCH(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return handleProxy(request, context);
}

export async function DELETE(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return handleProxy(request, context);
}
