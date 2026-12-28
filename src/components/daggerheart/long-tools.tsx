/** Strumenti di campagna delle Long che non dipendono dal sistema di gioco: Guida, calendario, comunicazioni. */
import type { ComponentProps } from "react";
import { CampaignEmailPanel } from "@/components/campaigns/campaign-email-panel";
import { CampaignPrimerEditor } from "@/components/gm/campaign-primer-editor";
import { LongCampaignCalendarSettings } from "@/components/gm/long-campaign-calendar-settings";
import { Sezione } from "./kit";

type EmailProps = ComponentProps<typeof CampaignEmailPanel>;
type PrimerProps = ComponentProps<typeof CampaignPrimerEditor>;

export function DaggerheartLongTools({
  campaignId,
  joinEmailSettings,
  bulkEmailTemplates,
  initialPlayerPrimer,
  initialTypography,
}: {
  campaignId: string;
  joinEmailSettings: { join_enabled: boolean; join_subject: string; join_body_html: string } | null;
  bulkEmailTemplates: EmailProps["initialBulkTemplates"];
  initialPlayerPrimer: PrimerProps["initialPlayerPrimer"];
  initialTypography: PrimerProps["initialTypography"] | null;
}) {
  const panels = [
    {
      title: "Guida del Giocatore",
      body: (
        <CampaignPrimerEditor
          campaignId={campaignId}
          initialPlayerPrimer={initialPlayerPrimer}
          initialTypography={initialTypography ?? undefined}
        />
      ),
    },
    { title: "Calendario della campagna", body: <LongCampaignCalendarSettings campaignId={campaignId} /> },
    {
      title: "Comunicazioni",
      body: (
        <CampaignEmailPanel
          campaignId={campaignId}
          initialJoinEnabled={joinEmailSettings?.join_enabled ?? true}
          initialJoinSubject={joinEmailSettings?.join_subject ?? "Benvenuto nella campagna!"}
          initialJoinBodyHtml={
            joinEmailSettings?.join_body_html ??
            "<h2>Benvenuto, avventuriero!</h2><p>La tua iscrizione alla campagna è stata completata con successo.</p>"
          }
          initialBulkTemplates={bulkEmailTemplates}
        />
      ),
    },
  ];
  return (
    <Sezione titolo="Campagna Long">
      <div className="divide-y divide-brass-base/20">
        {panels.map((panel) => (
          <details key={panel.title} className="py-2">
            <summary className="min-h-10 cursor-pointer py-2 text-sm font-semibold text-barber-gold">{panel.title}</summary>
            <div className="min-w-0 pt-2">{panel.body}</div>
          </details>
        ))}
      </div>
    </Sezione>
  );
}
