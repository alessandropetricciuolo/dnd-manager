-- A personal grant can cover the shared memory without an existing draft to edit.
ALTER TABLE public.eldaria_mcp_grants ALTER COLUMN draft_id DROP NOT NULL;
