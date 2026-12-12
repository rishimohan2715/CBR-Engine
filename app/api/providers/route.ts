import { NextResponse } from "next/server";
import { getAvailableProviders, getProviderConfig } from "@/lib/serverConfig";

export const runtime = "nodejs";

export async function GET() {
  const providers = getAvailableProviders().map((p) => {
    const config = getProviderConfig(p);
    return {
      provider: p,
      model: config?.model ?? "",
      available: true,
    };
  });

  return NextResponse.json({ providers });
}
