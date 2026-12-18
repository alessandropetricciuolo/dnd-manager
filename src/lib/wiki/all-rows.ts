const PAGE_SIZE = 500;

type PageResult<T> = { data: T[] | null; error: { message: string } | null };
export async function allRows<T>(load: (from: number, to: number) => PromiseLike<PageResult<T>>): Promise<T[]> {
  const result: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const page = await load(from, from + PAGE_SIZE - 1);
    if (page.error) throw new Error("Impossibile caricare tutti i collegamenti. Riprova.");
    result.push(...(page.data ?? []));
    if ((page.data?.length ?? 0) < PAGE_SIZE) return result;
  }
}
