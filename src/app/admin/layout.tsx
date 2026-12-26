import { redirect } from "next/navigation";
import Link from "next/link";
import { createSupabaseServerClient } from "@/utils/supabase/server";
import { createSupabaseAdminClient } from "@/utils/supabase/admin";
import { ADMIN_NAV_INNER } from "@/lib/layout/shell-classes";
import { Button } from "@/components/ui/button";
import { History, ArrowLeft, Shield, FileJson, Trophy, BookOpen, BookText, Palette, Swords, BarChart3, Mail, Headphones, Library, ScanSearch, ImageIcon, Flag } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const admin = createSupabaseAdminClient();
  const { data: profileRaw } = await admin
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  const profile = profileRaw as { role?: string } | null;

  if (profile?.role !== "admin") {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen bg-barber-dark">
      <nav className="sticky top-0 z-10 border-b border-barber-gold/30 bg-barber-dark/95 backdrop-blur">
        <div className={ADMIN_NAV_INNER}>
          <Link href="/dashboard">
            <Button
              variant="ghost"
              size="sm"
              className="text-barber-paper/80 hover:text-barber-paper"
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              Dashboard
            </Button>
          </Link>
          <Link href="/admin">
            <Button
              variant="ghost"
              size="sm"
              className="text-barber-paper/80 hover:text-barber-paper"
            >
              <Shield className="mr-2 h-4 w-4" />
              Utenti
            </Button>
          </Link>
          <Link href="/admin/operations">
            <Button variant="ghost" size="sm" className="text-barber-paper/80 hover:text-barber-paper">
              <History className="mr-2 h-4 w-4" />
              Registro operazioni
            </Button>
          </Link>
          <Link href="/admin/account-safety">
            <Button variant="ghost" size="sm" className="text-barber-paper/80 hover:text-barber-paper">
              <Flag className="mr-2 h-4 w-4" />
              Account e Whisper
            </Button>
          </Link>
          <Link href="/admin/audio-library">
            <Button
              variant="ghost"
              size="sm"
              className="text-barber-paper/80 hover:text-barber-paper"
            >
              <Headphones className="mr-2 h-4 w-4" />
              Audio Gilda
            </Button>
          </Link>
          <Link href="/admin/crm">
            <Button
              variant="ghost"
              size="sm"
              className="text-barber-paper/80 hover:text-barber-paper"
            >
              <BookOpen className="mr-2 h-4 w-4" />
              Reclute
            </Button>
          </Link>
          <Link href="/admin/player-campaigns">
            <Button
              variant="ghost"
              size="sm"
              className="text-barber-paper/80 hover:text-barber-paper"
            >
              <Swords className="mr-2 h-4 w-4" />
              Campagne Giocate
            </Button>
          </Link>
          <Link href="/admin/feedback-statistics">
            <Button
              variant="ghost"
              size="sm"
              className="text-barber-paper/80 hover:text-barber-paper"
            >
              <BarChart3 className="mr-2 h-4 w-4" />
              Statistiche Feedback
            </Button>
          </Link>
          <Link href="/admin/communications">
            <Button
              variant="ghost"
              size="sm"
              className="text-barber-paper/80 hover:text-barber-paper"
            >
              <Mail className="mr-2 h-4 w-4" />
              Comunicazioni
            </Button>
          </Link>
          <Link href="/admin/gamification">
            <Button
              variant="ghost"
              size="sm"
              className="text-barber-paper/80 hover:text-barber-paper"
            >
              <Trophy className="mr-2 h-4 w-4" />
              Gamification
            </Button>
          </Link>
          <Link href="/admin/import">
            <Button
              variant="ghost"
              size="sm"
              className="text-barber-paper/80 hover:text-barber-paper"
            >
              <FileJson className="mr-2 h-4 w-4" />
              Importa Campagna
            </Button>
          </Link>
          <Link href="/admin/character-catalog-import">
            <Button
              variant="ghost"
              size="sm"
              className="text-barber-paper/80 hover:text-barber-paper"
            >
              <Library className="mr-2 h-4 w-4" />
              Catalogo PG
            </Button>
          </Link>
          <Link href="/admin/knowledge">
            <Button
              variant="ghost"
              size="sm"
              className="text-barber-paper/80 hover:text-barber-paper"
            >
              <BookText className="mr-2 h-4 w-4" />
              Manuali RAG
            </Button>
          </Link>
          <Link href="/admin/ai-image-styles">
            <Button
              variant="ghost"
              size="sm"
              className="text-barber-paper/80 hover:text-barber-paper"
            >
              <Palette className="mr-2 h-4 w-4" />
              Stili AI
            </Button>
          </Link>
          <Link href="/admin/ai-image-prompt-debug">
            <Button
              variant="ghost"
              size="sm"
              className="text-barber-paper/80 hover:text-barber-paper"
            >
              <ScanSearch className="mr-2 h-4 w-4" />
              Debug Prompt IA
            </Button>
          </Link>
          <Link href="/admin/image-benchmark">
            <Button
              variant="ghost"
              size="sm"
              className="text-barber-paper/80 hover:text-barber-paper"
            >
              <ImageIcon className="mr-2 h-4 w-4" />
              Benchmark Immagini
            </Button>
          </Link>
        </div>
      </nav>
      <main>{children}</main>
    </div>
  );
}
