import { NextResponse } from "next/server"

export function GET() {
  return NextResponse.json(
    {
      status: "ok",
      service: "nteis-frontend",
      version: "0.1.0",
      prototype_mode: true,
      synthetic_data_only: true,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    },
  )
}
