import { availableMetadata, protectedResourceMetadata } from "@/lib/mcp-api/eldaria/oauth";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => availableMetadata(request, protectedResourceMetadata);
