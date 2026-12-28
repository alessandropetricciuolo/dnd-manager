export const fieldClass = "dh-campo w-full";
export const checkClass = "h-5 w-5 shrink-0 accent-[#c89d49] disabled:opacity-50";

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1 text-xs text-[#cdc5b4]">
      <span>{label}</span>
      {children}
    </label>
  );
}
