"use client";

import { useRef } from "react";
import { switchWorkspaceAction } from "@/modules/workspace/actions";

type Option = { workspaceId: string; workspaceName: string };

export function WorkspaceSwitcher({ current, options }: { current: Option; options: Option[] }) {
  const formRef = useRef<HTMLFormElement>(null);
  if (options.length <= 1) {
    return (
      <div className="flex min-h-11 flex-col justify-center rounded-lg border border-line bg-gray-50 px-3">
        <span className="text-[11px] text-subtle">Çalışma alanı</span>
        <span className="truncate text-sm font-semibold text-[#344054]">{current.workspaceName}</span>
      </div>
    );
  }
  return (
    <form ref={formRef} action={switchWorkspaceAction} className="flex flex-col gap-1">
      <label htmlFor="workspaceId" className="px-1 text-[11px] text-subtle">Çalışma alanı</label>
      <select
        id="workspaceId"
        name="workspaceId"
        defaultValue={current.workspaceId}
        onChange={() => formRef.current?.requestSubmit()}
        className="min-h-10 rounded-lg border border-line bg-gray-50 px-2 text-sm font-semibold text-[#344054]"
      >
        {options.map((o) => (
          <option key={o.workspaceId} value={o.workspaceId}>{o.workspaceName}</option>
        ))}
      </select>
      <noscript><button type="submit">Geç</button></noscript>
    </form>
  );
}
