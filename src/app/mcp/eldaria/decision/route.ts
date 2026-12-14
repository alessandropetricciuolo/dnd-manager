import { decideAuthorization } from "@/lib/mcp-api/eldaria/service";

export const POST = (request: Request) => decideAuthorization(request);
