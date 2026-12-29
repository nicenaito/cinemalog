import type { ReactNode } from "react";

export function EmptyState({ label, title, children }: { label: string; title: string; children?: ReactNode }) {
  return (
    <div className="record-box">
      <p className="box-label">{label}</p>
      <div className="box-body space-y-3">
        <p className="text-[0.9375rem] leading-[1.7] font-extrabold">{title}</p>
        {children}
      </div>
    </div>
  );
}
