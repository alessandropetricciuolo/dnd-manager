import { authorizationMetadata, availableMetadata } from "@/lib/mcp-api/eldaria/oauth";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => availableMetadata(request, authorizationMetadata);
