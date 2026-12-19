import { CenteredShell } from "@/components/shell/centered";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return <CenteredShell>{children}</CenteredShell>;
}
