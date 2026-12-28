"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, User, UserCog, Shield, LogOut, ArrowLeft, ImageDown, Hammer, Landmark, Terminal, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MobileNavMenu } from "@/components/dashboard/mobile-nav-menu";
import { CreateCampaignDialog } from "@/components/create-campaign-dialog";
import { signout } from "@/app/auth/actions";
import { cn } from "@/lib/utils";

type DashboardShellProps = {
  children: React.ReactNode;
  isAdmin: boolean;
  isGmOrAdmin: boolean;
  hasForgeAccess?: boolean;
  hasVaultAccess?: boolean;
};

const SIDEBAR_LABEL =
  "max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-[max-width,opacity] duration-200 ease-out group-hover/sidebar:max-w-[11rem] group-hover/sidebar:opacity-100";

function NavLinks({
  isAdmin,
  isGmOrAdmin,
  hasForgeAccess = false,
  hasVaultAccess = false,
  onNavigate,
  className,
}: {
  isAdmin: boolean;
  isGmOrAdmin: boolean;
  hasForgeAccess?: boolean;
  hasVaultAccess?: boolean;
  onNavigate?: () => void;
  className?: string;
}) {
  const pathname = usePathname();
  const linkClass = (path: string) =>
    cn(
      "flex h-10 items-center gap-0 rounded-lg text-sm font-medium transition-all duration-200",
      "justify-center px-0 group-hover/sidebar:justify-start group-hover/sidebar:gap-3 group-hover/sidebar:px-3",
      pathname === path || (path !== "/dashboard" && pathname?.startsWith(path + "/"))
        ? "bg-brass-base/20 text-brass-light border-l-2 border-brass-base font-serif shadow-sm"
        : "text-parchment-300 hover:bg-guild-stone/60 hover:text-brass-light"
    );

  const isCampaignDetail = pathname?.match(/^\/campaigns\/[^/]+$/);

  return (
    <nav className={cn("flex min-h-0 flex-1 flex-col gap-1", className)}>
      {isCampaignDetail && (
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className={linkClass("/dashboard")}
          title="Indietro"
        >
          <ArrowLeft className="h-5 w-5 shrink-0" />
          <span className={SIDEBAR_LABEL}>Indietro</span>
        </Link>
      )}
      <Link
        href="/dashboard"
        onClick={onNavigate}
        className={linkClass("/dashboard")}
        title="Dashboard"
      >
        <LayoutDashboard className="h-5 w-5 shrink-0" />
        <span className={SIDEBAR_LABEL}>Dashboard</span>
      </Link>
      {isGmOrAdmin && (
        <Link
          href="/command-center?view=assistant"
          onClick={onNavigate}
          className={linkClass("/command-center")}
          title="Assistente GM"
        >
          <Sparkles className="h-5 w-5 shrink-0" />
          <span className={SIDEBAR_LABEL}>Assistente GM</span>
        </Link>
      )}
      {isGmOrAdmin && (
        <Link
          href="/command-center"
          onClick={onNavigate}
          className={linkClass("/command-center")}
          title="Command Center"
        >
          <Terminal className="h-5 w-5 shrink-0" />
          <span className={SIDEBAR_LABEL}>Command Center</span>
        </Link>
      )}
      <Link href="/profile" onClick={onNavigate} className={linkClass("/profile")} title="Profilo">
        <User className="h-5 w-5 shrink-0" />
        <span className={SIDEBAR_LABEL}>Profilo</span>
      </Link>
      {hasForgeAccess ? (
        <Link href="/forge" onClick={onNavigate} className={linkClass("/forge")} title="La Forgia">
          <Hammer className="h-5 w-5 shrink-0" />
          <span className={SIDEBAR_LABEL}>La Forgia</span>
        </Link>
      ) : null}
      {hasVaultAccess ? (
        <Link href="/vault" onClick={onNavigate} className={linkClass("/vault")} title="Il Vault">
          <Landmark className="h-5 w-5 shrink-0" />
          <span className={SIDEBAR_LABEL}>Il Vault</span>
        </Link>
      ) : null}
      {isGmOrAdmin && (
        <Link
          href="/admin/media-export"
          onClick={onNavigate}
          className={linkClass("/admin/media-export")}
          title="Export immagini"
        >
          <ImageDown className="h-5 w-5 shrink-0" />
          <span className={SIDEBAR_LABEL}>Export immagini</span>
        </Link>
      )}
      {isGmOrAdmin && (
        <Link
          href="/dashboard/settings/profile"
          onClick={onNavigate}
          className={linkClass("/dashboard/settings/profile")}
          title="Profilo pubblico GM"
        >
          <UserCog className="h-5 w-5 shrink-0" />
          <span className={SIDEBAR_LABEL}>Profilo pubblico GM</span>
        </Link>
      )}
      {isAdmin && (
        <Link href="/admin" onClick={onNavigate} className={linkClass("/admin")} title="Admin Panel">
          <Shield className="h-5 w-5 shrink-0" />
          <span className={SIDEBAR_LABEL}>Admin Panel</span>
        </Link>
      )}
      {isGmOrAdmin && (
        <div
          className="flex justify-center py-0.5 group-hover/sidebar:justify-start group-hover/sidebar:px-1"
          onClick={onNavigate}
        >
          <CreateCampaignDialog collapsibleSidebar />
        </div>
      )}
      <form action={signout} className="mt-auto pt-2">
        <Button
          type="submit"
          variant="ghost"
          title="Esci"
          className={cn(
            "h-10 w-full gap-0 border border-barber-red/40 text-barber-paper/90 hover:bg-barber-red/10 hover:text-barber-paper",
            "justify-center px-0 group-hover/sidebar:justify-start group-hover/sidebar:gap-3 group-hover/sidebar:px-3"
          )}
        >
          <LogOut className="h-5 w-5 shrink-0" />
          <span className={SIDEBAR_LABEL}>Esci</span>
        </Button>
      </form>
    </nav>
  );
}

export function DashboardShell({ children, isAdmin, isGmOrAdmin, hasForgeAccess = false, hasVaultAccess = false }: DashboardShellProps) {
  const pathname = usePathname();
  const isCampaignPage = pathname?.startsWith("/campaigns");
  const isCampaignDetail = Boolean(pathname?.match(/^\/campaigns\/[^/]+$/));
  const isGmScreen = pathname?.includes("/gm-screen");
  const isProjection = pathname?.includes("/proiezione") || pathname?.includes("/fight-projection");

  if (isGmScreen || isProjection) {
    return <div className="min-h-screen w-full">{children}</div>;
  }

  return (
    <div
      className={cn(
        "flex w-full",
        isCampaignDetail
          ? "h-[calc(100dvh-3.5rem)] min-h-0 sm:h-[calc(100dvh-4rem)]"
          : "min-h-[calc(100dvh-3.5rem)] sm:min-h-[calc(100vh-4rem)]"
      )}
    >
      <aside
        className={cn(
          "group/sidebar relative z-30 hidden shrink-0 flex-col overflow-hidden",
          "border-r border-brass-base/20 bg-guild-void/95 backdrop-blur-md",
          "w-14 transition-[width] duration-200 ease-out hover:w-56",
          "md:flex"
        )}
      >
        <div className="flex h-full min-h-0 flex-col py-3">
          <NavLinks
            isAdmin={isAdmin}
            isGmOrAdmin={isGmOrAdmin}
            hasForgeAccess={hasForgeAccess}
            hasVaultAccess={hasVaultAccess}
            className="px-1.5 group-hover/sidebar:px-2"
          />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col md:contents">
        {!isCampaignPage && (
          <nav
            aria-label="Navigazione rapida di Gilda"
            className="flex items-center gap-2 border-b border-brass-base/20 bg-guild-oak/95 px-4 py-3 backdrop-blur-md md:hidden"
          >
            <MobileNavMenu isAdmin={isAdmin} isGmOrAdmin={isGmOrAdmin} hasForgeAccess={hasForgeAccess} hasVaultAccess={hasVaultAccess} />
            <span className="truncate text-sm font-medium text-parchment-200">Menu di Gilda</span>
          </nav>
        )}

        <main className={cn("min-w-0 flex-1", isCampaignDetail && "flex min-h-0 flex-col")}>
          {children}
        </main>
      </div>
    </div>
  );
}
