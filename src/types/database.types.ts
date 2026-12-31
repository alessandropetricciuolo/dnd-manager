/**
 * Database types for Supabase
 * Generati/aggiornati da: supabase gen types typescript
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string | null;
          avatar_url: string | null;
          nickname: string | null;
          is_player_public: boolean;
          fame_score: number;
          sessions_attended_count: number;
          role: "player" | "gm" | "admin";
          first_name: string | null;
          last_name: string | null;
          date_of_birth: string | null;
          phone: string | null;
          username: string | null;
          bio: string | null;
          portrait_url: string | null;
          is_gm_public: boolean;
          stat_combat: number;
          stat_roleplay: number;
          stat_lethality: string;
          whatsapp_opt_in: boolean;
          notifications_disabled: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          display_name?: string | null;
          avatar_url?: string | null;
          nickname?: string | null;
          is_player_public?: boolean;
          fame_score?: number;
          sessions_attended_count?: number;
          role?: "player" | "gm" | "admin";
          first_name?: string | null;
          last_name?: string | null;
          date_of_birth?: string | null;
          phone?: string | null;
          username?: string | null;
          bio?: string | null;
          portrait_url?: string | null;
          is_gm_public?: boolean;
          stat_combat?: number;
          stat_roleplay?: number;
          stat_lethality?: string;
          whatsapp_opt_in?: boolean;
          notifications_disabled?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Insert"]>;
      };
      achievements: {
        Row: {
          id: string;
          title: string;
          description: string;
          icon_name: string;
          points: number;
          is_incremental: boolean;
          max_progress: number;
          category: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          description?: string;
          icon_name?: string;
          points?: number;
          is_incremental?: boolean;
          max_progress?: number;
          category?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["achievements"]["Insert"]>;
      };
      player_achievements: {
        Row: {
          id: string;
          player_id: string;
          achievement_id: string;
          current_progress: number;
          is_unlocked: boolean;
          unlocked_at: string | null;
        };
        Insert: {
          id?: string;
          player_id: string;
          achievement_id: string;
          current_progress?: number;
          is_unlocked?: boolean;
          unlocked_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["player_achievements"]["Insert"]>;
      };
      avatars: {
        Row: {
          id: string;
          name: string;
          image_url: string;
          is_default: boolean;
          required_achievement_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          image_url: string;
          is_default?: boolean;
          required_achievement_id?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["avatars"]["Insert"]>;
      };
      ai_image_styles: {
        Row: {
          id: string;
          key: string;
          name: string;
          description: string | null;
          positive_prompt: string;
          negative_prompt: string | null;
          is_active: boolean;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          key: string;
          name: string;
          description?: string | null;
          positive_prompt: string;
          negative_prompt?: string | null;
          is_active?: boolean;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["ai_image_styles"]["Insert"]>;
      };
      image_benchmark_runs: {
        Row: {
          id: string;
          title: string;
          description: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          description?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["image_benchmark_runs"]["Insert"]>;
        Relationships: [];
      };
      image_benchmark_prompts: {
        Row: {
          id: string;
          run_id: string;
          category: string;
          prompt: string;
          aspect_ratio: string;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          run_id: string;
          category: string;
          prompt: string;
          aspect_ratio?: string;
          sort_order?: number;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["image_benchmark_prompts"]["Insert"]>;
        Relationships: [];
      };
      image_benchmark_results: {
        Row: {
          id: string;
          run_id: string;
          prompt_id: string;
          provider: string;
          model: string;
          prompt: string;
          aspect_ratio: string;
          image_url: string | null;
          image_base64: string | null;
          raw_response: Json | null;
          duration_ms: number | null;
          estimated_cost_usd: number | null;
          status: "pending" | "success" | "error";
          error_message: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          run_id: string;
          prompt_id: string;
          provider?: string;
          model: string;
          prompt: string;
          aspect_ratio: string;
          image_url?: string | null;
          image_base64?: string | null;
          raw_response?: Json | null;
          duration_ms?: number | null;
          estimated_cost_usd?: number | null;
          status?: "pending" | "success" | "error";
          error_message?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["image_benchmark_results"]["Insert"]>;
        Relationships: [];
      };
      image_benchmark_scores: {
        Row: {
          id: string;
          result_id: string;
          aesthetic_score: number | null;
          prompt_adherence_score: number | null;
          text_rendering_score: number | null;
          fantasy_usefulness_score: number | null;
          production_ready_score: number | null;
          campaign_coherence_score: number | null;
          notes: string | null;
          scored_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          result_id: string;
          aesthetic_score?: number | null;
          prompt_adherence_score?: number | null;
          text_rendering_score?: number | null;
          fantasy_usefulness_score?: number | null;
          production_ready_score?: number | null;
          campaign_coherence_score?: number | null;
          notes?: string | null;
          scored_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["image_benchmark_scores"]["Insert"]>;
        Relationships: [];
      };
      admin_communications: {
        Row: {
          id: string;
          subject: string;
          body_html: string;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          subject: string;
          body_html: string;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["admin_communications"]["Insert"]>;
      };
      admin_communication_recipients: {
        Row: {
          id: string;
          communication_id: string;
          player_id: string;
          recipient_email: string | null;
          status: "pending" | "sent" | "failed" | "skipped_no_email";
          sent_at: string | null;
          last_error: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          communication_id: string;
          player_id: string;
          recipient_email?: string | null;
          status?: "pending" | "sent" | "failed" | "skipped_no_email";
          sent_at?: string | null;
          last_error?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["admin_communication_recipients"]["Insert"]>;
      };
      campaigns: {
        Row: {
          id: string;
          gm_id: string;
          name: string;
          description: string | null;
          is_public: boolean;
          concluded_at?: string | null;
          /** Se false, i player non possono iscriversi da soli (campagna Long pubblica). */
          long_registrations_open?: boolean;
          type: "oneshot" | "quest" | "long" | "torneo" | null;
          image_url: string | null;
          image_style_prompt: string | null;
          ai_image_style_key: string | null;
          /** Contesto strutturato dall'Agente Architetto (AI): tono, magia, meccaniche, paletti visivi. */
          ai_context: Json | null;
          /** Configurazione calendario fantasy per campagne long. */
          long_calendar_config: Json | null;
          /** Data base usata per derivare la data dei PG (campagne long). */
          long_calendar_base_date: Json | null;
          admin_drafts_enabled: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database["public"]["Tables"]["campaigns"]["Row"],
          "created_at" | "updated_at" | "ai_context" | "image_style_prompt" | "ai_image_style_key" | "long_calendar_config" | "long_calendar_base_date" | "admin_drafts_enabled"
        > & {
          ai_context?: Json | null;
          image_style_prompt?: string | null;
          ai_image_style_key?: string | null;
          long_calendar_config?: Json | null;
          long_calendar_base_date?: Json | null;
          admin_drafts_enabled?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["campaigns"]["Insert"]>;
      };
      sessions: {
        Row: {
          id: string;
          campaign_id: string | null;
          title: string | null;
          scheduled_at: string;
          status: "scheduled" | "completed" | "cancelled";
          max_players: number;
          notes: string | null;
          location: string | null;
          dm_id: string | null;
          session_summary: string | null;
          gm_private_notes: string | null;
          elapsed_hours: number | null;
          is_pre_closed: boolean;
          pre_closed_xp_gained: number | null;
          pre_closed_xp_awards: Json | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database["public"]["Tables"]["sessions"]["Row"],
          "created_at" | "updated_at" | "session_summary" | "gm_private_notes" | "elapsed_hours" | "is_pre_closed" | "pre_closed_xp_gained" | "pre_closed_xp_awards"
        > & {
          session_summary?: string | null;
          gm_private_notes?: string | null;
          elapsed_hours?: number | null;
          is_pre_closed?: boolean;
          pre_closed_xp_gained?: number | null;
          pre_closed_xp_awards?: Json | null;
        };
        Update: Partial<Database["public"]["Tables"]["sessions"]["Insert"]>;
      };
      session_xp_awards: {
        Row: {
          id: string;
          session_id: string;
          campaign_id: string;
          player_id: string;
          character_id: string | null;
          xp_awarded: number;
          xp_after: number | null;
          source: "session_close" | "manual_adjustment" | "migration";
          created_at: string;
        };
        Insert: {
          id?: string;
          session_id: string;
          campaign_id: string;
          player_id: string;
          character_id?: string | null;
          xp_awarded?: number;
          xp_after?: number | null;
          source?: "session_close" | "manual_adjustment" | "migration";
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["session_xp_awards"]["Insert"]>;
        Relationships: [];
      };
      session_hour_awards: {
        Row: {
          session_id: string;
          campaign_id: string;
          character_id: string;
          hours_awarded: number;
          hours_before: number;
          hours_after: number;
          calendar_date_after: Json;
          created_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["session_hour_awards"]["Row"], "created_at"> & {
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["session_hour_awards"]["Insert"]>;
        Relationships: [];
      };
      wiki_entities: {
        Row: {
          id: string;
          campaign_id: string;
          type: "npc" | "monster" | "item" | "location" | "lore";
          name: string;
          content: Json;
          image_url: string | null;
          tags: string[];
          include_in_campaign_ai_memory: boolean;
          admin_only: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<
          Database["public"]["Tables"]["wiki_entities"]["Row"],
          "created_at" | "updated_at" | "include_in_campaign_ai_memory" | "admin_only"
        > & { include_in_campaign_ai_memory?: boolean; admin_only?: boolean };
        Update: Partial<Database["public"]["Tables"]["wiki_entities"]["Insert"]>;
      };
      wiki_relationships: {
        Row: {
          id: string;
          campaign_id: string;
          source_id: string;
          target_id: string;
          label: string;
          created_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["wiki_relationships"]["Row"], "created_at">;
        Update: Partial<Database["public"]["Tables"]["wiki_relationships"]["Insert"]>;
      };
      maps: {
        Row: {
          id: string;
          campaign_id: string;
          name: string;
          description: string | null;
          image_url: string;
          map_type: string;
          visibility: string;
          parent_map_id: string | null;
          telegram_fallback_id: string | null;
          wiki_entity_id: string | null;
          admin_only: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["maps"]["Row"], "created_at" | "updated_at" | "admin_only"> & {
          admin_only?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["maps"]["Insert"]>;
      };
      portals: {
        Row: {
          id: string;
          campaign_id: string;
          name: string;
          pos_x_grid: number;
          pos_y_grid: number;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["portals"]["Row"], "created_at" | "updated_at">;
        Update: Partial<Database["public"]["Tables"]["portals"]["Insert"]>;
      };
      campaign_email_settings: {
        Row: {
          campaign_id: string;
          join_enabled: boolean;
          join_subject: string;
          join_body_html: string;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["campaign_email_settings"]["Row"], "created_at" | "updated_at"> & {
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["campaign_email_settings"]["Insert"]>;
      };
      campaign_bulk_email_templates: {
        Row: {
          id: string;
          campaign_id: string;
          subject: string;
          body_html: string;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["campaign_bulk_email_templates"]["Row"], "id" | "created_at" | "updated_at"> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["campaign_bulk_email_templates"]["Insert"]>;
      };
      campaign_guilds: {
        Row: {
          id: string;
          campaign_id: string;
          name: string;
          rank: "D" | "C" | "B" | "A" | "S";
          score: number;
          auto_rank: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          campaign_id: string;
          name: string;
          rank?: "D" | "C" | "B" | "A" | "S";
          score?: number;
          auto_rank?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["campaign_guilds"]["Insert"]>;
      };
      campaign_missions: {
        Row: {
          id: string;
          campaign_id: string;
          mission_kind: "organization" | "personal";
          grade: string | null;
          title: string;
          committente: string | null;
          ubicazione: string | null;
          paga: string | null;
          urgenza: string | null;
          description: string;
          status: "open" | "in_progress" | "completed";
          points_reward: number;
          completed_at: string | null;
          completed_by_guild_id: string | null;
          treasure_gp: number;
          treasure_sp: number;
          treasure_cp: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          campaign_id: string;
          mission_kind?: "organization" | "personal";
          grade?: string | null;
          title: string;
          committente?: string | null;
          ubicazione?: string | null;
          paga?: string | null;
          urgenza?: string | null;
          description: string;
          status?: "open" | "in_progress" | "completed";
          points_reward?: number;
          completed_at?: string | null;
          completed_by_guild_id?: string | null;
          treasure_gp?: number;
          treasure_sp?: number;
          treasure_cp?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["campaign_missions"]["Insert"]>;
      };
      campaign_memory_chunks: {
        Row: {
          id: string;
          campaign_id: string;
          source_type:
            | "wiki"
            | "character_background"
            | "session_summary"
            | "session_note"
            | "gm_note"
            | "secret_whisper"
            | "map_description"
            | "campaign_description"
            | "campaign_ai_context"
            | "mission";
          source_id: string;
          chunk_index: number;
          title: string;
          content: string;
          summary: string | null;
          metadata: Json;
          embedding: string | null;
          admin_only: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["campaign_memory_chunks"]["Row"], "id" | "created_at" | "updated_at" | "admin_only"> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
          admin_only?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["campaign_memory_chunks"]["Insert"]>;
      };
      mission_encounters: {
        Row: {
          id: string;
          campaign_id: string;
          mission_id: string;
          name: string;
          notes: string | null;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          campaign_id: string;
          mission_id: string;
          name: string;
          notes?: string | null;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["mission_encounters"]["Insert"]>;
      };
      mission_encounter_monsters: {
        Row: {
          id: string;
          encounter_id: string;
          wiki_entity_id: string;
          quantity: number;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          encounter_id: string;
          wiki_entity_id: string;
          quantity?: number;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["mission_encounter_monsters"]["Insert"]>;
      };
      character_catalog: {
        Row: {
          id: string;
          slug: string;
          library_key: string;
          name: string;
          character_class: string | null;
          class_subclass: string | null;
          armor_class: number | null;
          hit_points: number | null;
          background: string | null;
          race_slug: string | null;
          subclass_slug: string | null;
          background_slug: string | null;
          image_url: string | null;
          sheet_file_path: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          library_key?: string;
          name: string;
          character_class?: string | null;
          class_subclass?: string | null;
          armor_class?: number | null;
          hit_points?: number | null;
          background?: string | null;
          race_slug?: string | null;
          subclass_slug?: string | null;
          background_slug?: string | null;
          image_url?: string | null;
          sheet_file_path?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["character_catalog"]["Row"]>;
        Relationships: [];
      };
      rules_catalog: {
        Row: {
          id: string;
          kind: "condition" | "spell" | "feature" | "rule" | "trait" | "item";
          slug: string;
          name: string;
          name_aliases: string[];
          source_book: string;
          source_file: string;
          source_label: string | null;
          parent_section: string | null;
          heading_level: number | null;
          heading_raw: string | null;
          body_md: string;
          body_hash: string;
          facets: Json;
          extraction_version: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          kind: "condition" | "spell" | "feature" | "rule" | "trait" | "item";
          slug: string;
          name: string;
          name_aliases?: string[];
          source_book: string;
          source_file: string;
          source_label?: string | null;
          parent_section?: string | null;
          heading_level?: number | null;
          heading_raw?: string | null;
          body_md: string;
          body_hash: string;
          facets?: Json;
          extraction_version?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          kind?: "condition" | "spell" | "feature" | "rule" | "trait" | "item";
          slug?: string;
          name?: string;
          name_aliases?: string[];
          source_book?: string;
          source_file?: string;
          source_label?: string | null;
          parent_section?: string | null;
          heading_level?: number | null;
          heading_raw?: string | null;
          body_md?: string;
          body_hash?: string;
          facets?: Json;
          extraction_version?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      campaign_characters: {
        Row: {
          id: string;
          campaign_id: string;
          name: string;
          image_url: string | null;
          sheet_file_path: string | null;
          current_xp: number;
          level: number;
          character_class: string | null;
          class_subclass: string | null;
          armor_class: number | null;
          hit_points: number | null;
          background: string | null;
          race_slug: string | null;
          subclass_slug: string | null;
          background_slug: string | null;
          rules_snapshot: Json;
          assigned_to: string | null;
          time_offset_hours: number;
          calendar_anchor_date: Json | null;
          calendar_anchor_hours: number | null;
          calendar_current_date: Json | null;
          pos_x_grid: number;
          pos_y_grid: number;
          coins_gp: number;
          coins_sp: number;
          coins_cp: number;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["campaign_characters"]["Row"], "created_at" | "updated_at">;
        Update: Partial<Database["public"]["Tables"]["campaign_characters"]["Insert"]>;
      };
      admin_operation_events: {
        Row: {
          id: number;
          occurred_at: string;
          actor_id: string | null;
          origin: "web" | "mobile" | "mcp" | "command_center" | null;
          campaign_id: string | null;
          category: string;
          action: string;
          subject_id: string;
          subject_name: string | null;
          player_id: string | null;
          previous_player_id: string | null;
          related_id: string | null;
          revision: number | null;
          fields: string[];
          previous_values: Record<string, string | boolean | number | null>;
          new_values: Record<string, string | boolean | number | null>;
          request_key: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      content_versions: {
        Row: {
          id: number;
          created_at: string;
          last_at: string;
          expires_at: string;
          request_keys: string[];
          actor_id: string | null;
          table_name: string;
          row_id: string;
          operation: "insert" | "update" | "delete";
          old_row: Record<string, Json> | null;
          new_row: Record<string, Json> | null;
          changed: Record<string, string>;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      account_deletion_requests: {
        Row: {
          id: string;
          user_id: string | null;
          status: "pending" | "in_progress" | "completed" | "rejected";
          created_at: string;
          updated_at: string;
          handled_at: string | null;
          handling_notes: string | null;
          confirmation_email: string | null;
          confirmation_claimed_at: string | null;
          confirmation_sent_at: string | null;
          apple_revocation_token: string | null;
          apple_web_revocation_token: string | null;
        };
        Insert: { user_id: string };
        Update: Partial<Database["public"]["Tables"]["account_deletion_requests"]["Row"]>;
        Relationships: [];
      };
      apple_sign_in_tokens: {
        Row: { user_id: string; encrypted_refresh_token: string | null; encrypted_web_refresh_token: string | null };
        Insert: { user_id: string; encrypted_refresh_token?: string; encrypted_web_refresh_token?: string };
        Update: { encrypted_refresh_token?: string; encrypted_web_refresh_token?: string };
        Relationships: [];
      };
      whisper_reports: {
        Row: {
          id: string;
          reporter_id: string;
          reported_user_id: string;
          whisper_id: string | null;
          campaign_id: string;
          reason: string;
          details: string | null;
          created_at: string;
          review_outcome: "dismissed" | "removed" | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
        };
        Insert: {
          reporter_id: string;
          reported_user_id: string;
          whisper_id: string;
          campaign_id: string;
          reason: string;
          details?: string | null;
        };
        Update: never;
        Relationships: [];
      };
      secret_whispers: {
        Row: {
          character_id: string | null;
          archived_at: string | null;
          read_at: string | null;
          id: string;
          campaign_id: string;
          sender_id: string;
          receiver_id: string;
          message: string | null;
          image_url: string | null;
          created_at: string;
        };
        Insert: {
          read_at?: string | null;
          character_id?: string | null;
          archived_at?: string | null;
          id?: string;
          campaign_id: string;
          sender_id: string;
          receiver_id: string;
          message?: string | null;
          image_url?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["secret_whispers"]["Insert"]>;
      };
      leads: {
        Row: {
          id: string;
          name: string;
          email: string;
          experience_level: string | null;
          source: string | null;
          marketing_opt_in: boolean;
          status: "new" | "contacted" | "converted" | "archived";
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          email: string;
          experience_level?: string | null;
          source?: string | null;
          marketing_opt_in?: boolean;
          status?: "new" | "contacted" | "converted" | "archived";
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["leads"]["Insert"]>;
      };
      session_feedback: {
        Row: {
          id: string;
          session_id: string;
          campaign_id: string;
          player_id: string;
          session_rating: number;
          campaign_rating: number;
          comment: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["session_feedback"]["Row"], "id" | "created_at" | "updated_at"> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["session_feedback"]["Insert"]>;
      };
      campaign_exploration_maps: {
        Row: {
          id: string;
          campaign_id: string;
          linked_mission_id: string | null;
          floor_label: string;
          sort_order: number;
          image_path: string;
          source_type: "uploaded_image" | "generated_scene";
          scene_document_id: string | null;
          scene_floor_id: string | null;
          grid_cell_meters: number | null;
          grid_source_cell_px: number | null;
          grid_cells_w: number | null;
          grid_cells_h: number | null;
          grid_offset_x_cells: number;
          grid_offset_y_cells: number;
          grid_kind: "square" | "hex";
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          campaign_id: string;
          linked_mission_id?: string | null;
          floor_label?: string;
          sort_order?: number;
          image_path: string;
          source_type?: "uploaded_image" | "generated_scene";
          scene_document_id?: string | null;
          scene_floor_id?: string | null;
          grid_cell_meters?: number | null;
          grid_source_cell_px?: number | null;
          grid_cells_w?: number | null;
          grid_cells_h?: number | null;
          grid_offset_x_cells?: number;
          grid_offset_y_cells?: number;
          grid_kind?: "square" | "hex";
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["campaign_exploration_maps"]["Insert"]>;
      };
      campaign_scene_documents: {
        Row: {
          id: string;
          campaign_id: string;
          name: string;
          linked_mission_id: string | null;
          document: Json;
          document_version: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          campaign_id: string;
          name?: string;
          linked_mission_id?: string | null;
          document: Json;
          document_version?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["campaign_scene_documents"]["Insert"]>;
      };
      gm_global_audio_tracks: {
        Row: {
          id: string;
          title: string;
          audio_type: "music" | "sfx" | "atmosphere";
          mood: string;
          storage_key: string;
          public_url: string;
          mime_type: string | null;
          file_size_bytes: number | null;
          created_at: string;
          created_by: string | null;
        };
        Insert: {
          id?: string;
          title: string;
          audio_type: "music" | "sfx" | "atmosphere";
          mood?: string;
          storage_key: string;
          public_url: string;
          mime_type?: string | null;
          file_size_bytes?: number | null;
          created_at?: string;
          created_by?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["gm_global_audio_tracks"]["Insert"]>;
      };
      gm_spotify_playlists: {
        Row: {
          id: string;
          title: string;
          mood: string;
          spotify_playlist_id: string;
          created_at: string;
          created_by: string | null;
        };
        Insert: {
          id?: string;
          title: string;
          mood?: string;
          spotify_playlist_id: string;
          created_at?: string;
          created_by?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["gm_spotify_playlists"]["Insert"]>;
      };
      gm_remote_sessions: {
        Row: {
          id: string;
          public_id: string;
          campaign_id: string;
          token_hash: string;
          expires_at: string;
          revoked_at: string | null;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          public_id?: string;
          campaign_id: string;
          token_hash: string;
          expires_at: string;
          revoked_at?: string | null;
          created_by: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["gm_remote_sessions"]["Insert"]>;
        Relationships: [];
      };
      gm_remote_commands: {
        Row: {
          id: string;
          session_public_id: string;
          campaign_id: string;
          command_id: string;
          seq: number | null;
          type: string;
          payload: Json;
          issued_at: string;
          source: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          session_public_id: string;
          campaign_id: string;
          command_id: string;
          seq?: number | null;
          type: string;
          payload?: Json;
          issued_at: string;
          source?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["gm_remote_commands"]["Insert"]>;
        Relationships: [];
      };
      campaign_exploration_fow_regions: {
        Row: {
          id: string;
          map_id: string;
          polygon: Json;
          is_revealed: boolean;
          sort_order: number;
          source_area_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          map_id: string;
          polygon: Json;
          is_revealed?: boolean;
          sort_order?: number;
          source_area_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["campaign_exploration_fow_regions"]["Insert"]>;
      };
      forge_access: {
        Row: {
          id: string;
          user_id: string;
          enabled: boolean;
          granted_by: string | null;
          granted_at: string;
          revoked_at: string | null;
          note: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          enabled?: boolean;
          granted_by?: string | null;
          granted_at?: string;
          revoked_at?: string | null;
          note?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["forge_access"]["Insert"]>;
        Relationships: [];
      };
      forge_accounts: {
        Row: {
          id: string;
          name: string;
          type: string;
          opening_balance: number;
          active: boolean;
          note: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          type?: string;
          opening_balance?: number;
          active?: boolean;
          note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["forge_accounts"]["Insert"]>;
        Relationships: [];
      };
      forge_products: {
        Row: {
          id: string;
          name: string;
          category: string | null;
          description: string | null;
          image_url: string | null;
          cost_estimate: number;
          sale_price: number;
          min_stock: number;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          category?: string | null;
          description?: string | null;
          image_url?: string | null;
          cost_estimate?: number;
          sale_price?: number;
          min_stock?: number;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["forge_products"]["Insert"]>;
        Relationships: [];
      };
      forge_sales: {
        Row: {
          id: string;
          sale_date: string;
          payment_status: string;
          customer_name: string | null;
          event_name: string | null;
          account_id: string;
          total_amount: number;
          note: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          sale_date?: string;
          payment_status?: string;
          customer_name?: string | null;
          event_name?: string | null;
          account_id: string;
          total_amount?: number;
          note?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["forge_sales"]["Insert"]>;
        Relationships: [];
      };
      forge_sale_items: {
        Row: {
          id: string;
          sale_id: string;
          product_id: string;
          quantity: number;
          unit_price: number;
          total_price: number;
        };
        Insert: {
          id?: string;
          sale_id: string;
          product_id: string;
          quantity: number;
          unit_price: number;
          total_price: number;
        };
        Update: Partial<Database["public"]["Tables"]["forge_sale_items"]["Insert"]>;
        Relationships: [];
      };
      forge_inventory_movements: {
        Row: {
          id: string;
          product_id: string;
          type: string;
          quantity: number;
          note: string | null;
          sale_id: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          product_id: string;
          type: string;
          quantity: number;
          note?: string | null;
          sale_id?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["forge_inventory_movements"]["Insert"]>;
        Relationships: [];
      };
      forge_account_movements: {
        Row: {
          id: string;
          account_id: string;
          type: string;
          amount: number;
          reason: string | null;
          category: string | null;
          linked_sale_id: string | null;
          created_by: string | null;
          movement_date: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          account_id: string;
          type: string;
          amount: number;
          reason?: string | null;
          category?: string | null;
          linked_sale_id?: string | null;
          created_by?: string | null;
          movement_date?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["forge_account_movements"]["Insert"]>;
        Relationships: [];
      };
      vault_access: {
        Row: {
          id: string;
          user_id: string;
          enabled: boolean;
          granted_by: string | null;
          granted_at: string;
          revoked_at: string | null;
          note: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          enabled?: boolean;
          granted_by?: string | null;
          granted_at?: string;
          revoked_at?: string | null;
          note?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["vault_access"]["Insert"]>;
        Relationships: [];
      };
      vault_accounts: {
        Row: {
          id: string;
          name: string;
          type: string;
          opening_balance: number;
          active: boolean;
          note: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          type?: string;
          opening_balance?: number;
          active?: boolean;
          note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["vault_accounts"]["Insert"]>;
        Relationships: [];
      };
      vault_account_movements: {
        Row: {
          id: string;
          account_id: string;
          type: string;
          amount: number;
          reason: string | null;
          category: string | null;
          created_by: string | null;
          movement_date: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          account_id: string;
          type: string;
          amount: number;
          reason?: string | null;
          category?: string | null;
          created_by?: string | null;
          movement_date?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["vault_account_movements"]["Insert"]>;
        Relationships: [];
      };
      command_inputs: {
        Row: {
          id: string;
          workspace_id: string | null;
          campaign_id: string | null;
          source: string;
          raw_content: string;
          transcript: string | null;
          language: string;
          metadata: Json;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          workspace_id?: string | null;
          campaign_id?: string | null;
          source?: string;
          raw_content?: string;
          transcript?: string | null;
          language?: string;
          metadata?: Json;
          created_by: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["command_inputs"]["Insert"]>;
        Relationships: [];
      };
      command_notes: {
        Row: {
          id: string;
          workspace_id: string | null;
          campaign_id: string | null;
          title: string;
          content: string;
          status: string;
          source_input_id: string | null;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workspace_id?: string | null;
          campaign_id?: string | null;
          title?: string;
          content?: string;
          status?: string;
          source_input_id?: string | null;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["command_notes"]["Insert"]>;
        Relationships: [];
      };
      command_links: {
        Row: {
          id: string;
          workspace_id: string | null;
          note_id: string | null;
          input_id: string | null;
          entity_type: string;
          entity_id: string;
          confidence: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          workspace_id?: string | null;
          note_id?: string | null;
          input_id?: string | null;
          entity_type: string;
          entity_id: string;
          confidence?: number | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["command_links"]["Insert"]>;
        Relationships: [];
      };
      workspace_pages: {
        Row: {
          id: string;
          workspace_id: string | null;
          campaign_id: string | null;
          parent_page_id: string | null;
          title: string;
          icon: string | null;
          page_type: string;
          content_markdown: string;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workspace_id?: string | null;
          campaign_id?: string | null;
          parent_page_id?: string | null;
          title?: string;
          icon?: string | null;
          page_type?: string;
          content_markdown?: string;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["workspace_pages"]["Insert"]>;
        Relationships: [];
      };
      workspace_tasks: {
        Row: {
          id: string;
          workspace_id: string | null;
          campaign_id: string | null;
          session_id: string | null;
          title: string;
          description: string;
          status: string;
          priority: string;
          due_date: string | null;
          assigned_to: string | null;
          source_note_id: string | null;
          source_action_id: string | null;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workspace_id?: string | null;
          campaign_id?: string | null;
          session_id?: string | null;
          title?: string;
          description?: string;
          status?: string;
          priority?: string;
          due_date?: string | null;
          assigned_to?: string | null;
          source_note_id?: string | null;
          source_action_id?: string | null;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["workspace_tasks"]["Insert"]>;
        Relationships: [];
      };
      ai_action_requests: {
        Row: {
          id: string;
          workspace_id: string | null;
          campaign_id: string | null;
          requested_by: string;
          user_input_id: string | null;
          note_id: string | null;
          action_name: string;
          status: string;
          input_payload: Json;
          preview_payload: Json;
          result_payload: Json | null;
          rationale: string | null;
          error: string | null;
          created_at: string;
          approved_at: string | null;
          executed_at: string | null;
        };
        Insert: {
          id?: string;
          workspace_id?: string | null;
          campaign_id?: string | null;
          requested_by: string;
          user_input_id?: string | null;
          note_id?: string | null;
          action_name: string;
          status?: string;
          input_payload?: Json;
          preview_payload?: Json;
          result_payload?: Json | null;
          rationale?: string | null;
          error?: string | null;
          created_at?: string;
          approved_at?: string | null;
          executed_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["ai_action_requests"]["Insert"]>;
        Relationships: [];
      };
      app_audit_events: {
        Row: {
          id: string;
          workspace_id: string | null;
          user_id: string | null;
          actor_type: string;
          action_name: string;
          entity_type: string | null;
          entity_id: string | null;
          before_snapshot: Json | null;
          after_snapshot: Json | null;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          workspace_id?: string | null;
          user_id?: string | null;
          actor_type?: string;
          action_name: string;
          entity_type?: string | null;
          entity_id?: string | null;
          before_snapshot?: Json | null;
          after_snapshot?: Json | null;
          metadata?: Json;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["app_audit_events"]["Insert"]>;
        Relationships: [];
      };
      ai_memory_preview_runs: {
        Row: {
          id: string;
          campaign_id: string;
          requested_by: string;
          mode: string;
          question: string;
          status: string;
          classification: string;
          answer: string;
          source_refs: Json;
          retrieval: Json;
          timings_ms: Json;
          feedback_rating: string | null;
          feedback_note: string | null;
          created_at: string;
          feedback_at: string | null;
        };
        Insert: {
          id?: string;
          campaign_id: string;
          requested_by: string;
          mode?: string;
          question: string;
          status: string;
          classification: string;
          answer: string;
          source_refs?: Json;
          retrieval?: Json;
          timings_ms?: Json;
          feedback_rating?: string | null;
          feedback_note?: string | null;
          created_at?: string;
          feedback_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["ai_memory_preview_runs"]["Insert"]>;
        Relationships: [];
      };
      ai_preview_test_runs: {
        Row: {
          id: string;
          campaign_id: string | null;
          requested_by: string;
          kind: "narrative_text" | "official_rules" | "grounded_image";
          mode: string;
          input_normalized: string;
          status: "completed" | "insufficient_evidence" | "failed";
          classification: "grounded_proposal" | "grounding_insufficient" | "official_rule_found" | "official_rule_not_found" | "provider_unavailable";
          output_text: string | null;
          output_ref: Json | null;
          sources: Json;
          metadata: Json;
          timings_ms: Json;
          feedback_rating: "approved" | "needs_review" | "incorrect" | null;
          feedback_note: string | null;
          feedback_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          campaign_id?: string | null;
          requested_by: string;
          kind: "narrative_text" | "official_rules" | "grounded_image";
          mode: string;
          input_normalized: string;
          status: "completed" | "insufficient_evidence" | "failed";
          classification: "grounded_proposal" | "grounding_insufficient" | "official_rule_found" | "official_rule_not_found" | "provider_unavailable";
          output_text?: string | null;
          output_ref?: Json | null;
          sources?: Json;
          metadata?: Json;
          timings_ms?: Json;
          feedback_rating?: "approved" | "needs_review" | "incorrect" | null;
          feedback_note?: string | null;
          feedback_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["ai_preview_test_runs"]["Insert"]>;
        Relationships: [];
      };
    };
    Views: {
      admin_operation_log: {
        Row: {
          event_key: string;
          historical: boolean;
          occurred_at: string;
          actor_id: string | null;
          actor_name: string | null;
          origin: string | null;
          campaign_id: string | null;
          campaign_name: string | null;
          category: string;
          action: string;
          subject_id: string;
          subject_label: string | null;
          subject_name: string | null;
          player_id: string | null;
          player_name: string | null;
          previous_player_id: string | null;
          previous_player_name: string | null;
          related_id: string | null;
          related_name: string | null;
          revision: number | null;
          fields: string[];
          previous_values: Record<string, string | boolean | number | null>;
          new_values: Record<string, string | boolean | number | null>;
          previous_party_name: string | null;
          new_party_name: string | null;
        };
        Relationships: [];
      };
      forge_product_stock: {
        Row: { product_id: string; stock: number };
        Relationships: [];
      };
      forge_account_balances: {
        Row: { account_id: string; balance: number };
        Relationships: [];
      };
      vault_account_balances: {
        Row: { account_id: string; balance: number };
        Relationships: [];
      };
    };
    Functions: {
      whisper_unread_count: { Args: Record<string, never>; Returns: number };
      has_existing_apple_account: {
        Args: { p_subject: string; p_verified_email: string | null };
        Returns: boolean;
      };
      complete_barber_account_deletion: {
        Args: { p_user_id: string; p_admin_id: string };
        Returns: string;
      };
      review_whisper_report: {
        Args: { p_report_id: string; p_admin_id: string; p_remove: boolean };
        Returns: boolean;
      };
      accept_whisper_rules_v1: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      has_whisper_rules_v1: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      close_session_with_xp_persisted: {
        Args: {
          p_session_id: string;
          p_actor_id: string;
          p_attendance: Json;
          p_xp_gained: number;
          p_per_player_xp_awards: Json;
          p_summary: string | null;
          p_gm_private_notes: string | null;
        };
        Returns: { applied_awards: number; skipped_awards: number }[];
      };
      conclude_campaign: {
        Args: { p_campaign_id: string; p_actor_id: string };
        Returns: null;
      };
      assign_character_with_xp: {
        Args: {
          p_character_id: string;
          p_campaign_id: string;
          p_player_id: string | null;
          p_actor_id: string;
          p_previous_player_id: string | null;
        };
        Returns: undefined;
      };
      set_character_xp_canonical: {
        Args: {
          p_character_id: string;
          p_actor_id: string;
          p_next_xp: number;
        };
        Returns: {
          campaign_id: string;
          character_id: string;
          current_xp: number;
          member_xp_earned: number;
        }[];
      };
      close_session_with_xp: {
        Args: {
          p_session_id: string;
          p_actor_id: string;
          p_attendance: Json;
          p_xp_gained: number;
          p_per_player_xp_awards: Json;
          p_summary: string | null;
          p_gm_private_notes: string | null;
        };
        Returns: { applied_awards: number; skipped_awards: number }[];
      };
      save_session_preclose: {
        Args: {
          p_session_id: string;
          p_actor_id: string;
          p_attendance: Json;
          p_xp_gained: number;
          p_per_player_xp_awards: Json;
        };
        Returns: boolean;
      };
      forge_create_sale: {
        Args: {
          p_sale_date: string;
          p_payment_status: string;
          p_customer_name: string | null;
          p_event_name: string | null;
          p_account_id: string;
          p_note: string | null;
          p_items: Json;
        };
        Returns: string;
      };
    };
  };
}
