import { handleEldariaMcp } from "@/lib/mcp-api/eldaria/transport";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = (request: Request) => handleEldariaMcp(request);
export const GET = POST;
export const DELETE = POST;
