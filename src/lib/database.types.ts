export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: { PostgrestVersion: "14.5" };
  public: {
    Tables: {
      clients: {
        Row: {
          code: string;
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          updated_at: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          updated_at?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      tasks: {
        Row: {
          client_id: string;
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          updated_at: string;
        };
        Insert: {
          client_id: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          updated_at?: string;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      app_settings: {
        Row: {
          id: number;
          reminder_interval_minutes: number;
          extension_thresholds_hours: number[];
          auto_stop_grace_minutes: number;
          hard_stop_hours: number;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          id?: number;
          reminder_interval_minutes?: number;
          extension_thresholds_hours?: number[];
          auto_stop_grace_minutes?: number;
          hard_stop_hours?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          id?: number;
          reminder_interval_minutes?: number;
          extension_thresholds_hours?: number[];
          auto_stop_grace_minutes?: number;
          hard_stop_hours?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      time_session_pauses: {
        Row: {
          id: string;
          session_id: string;
          paused_by: string;
          paused_at: string;
          resumed_at: string | null;
          resumed_by: string | null;
          pause_note: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          session_id: string;
          paused_by: string;
          paused_at?: string;
          resumed_at?: string | null;
          resumed_by?: string | null;
          pause_note?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          session_id?: string;
          paused_by?: string;
          paused_at?: string;
          resumed_at?: string | null;
          resumed_by?: string | null;
          pause_note?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      time_session_audit_logs: {
        Row: {
          created_at: string;
          edit_note: string;
          edited_by: string;
          id: string;
          new_values: Json;
          previous_values: Json;
          session_id: string;
        };
        Insert: {
          created_at?: string;
          edit_note: string;
          edited_by: string;
          id?: string;
          new_values: Json;
          previous_values: Json;
          session_id: string;
        };
        Update: {
          created_at?: string;
          edit_note?: string;
          edited_by?: string;
          id?: string;
          new_values?: Json;
          previous_values?: Json;
          session_id?: string;
        };
        Relationships: [];
      };
      time_sessions: {
        Row: {
          auto_stop_deadline: string | null;
          auto_stopped: boolean;
          client_id: string;
          client_name_snapshot: string;
          created_at: string;
          custom_task_name: string | null;
          deleted_at: string | null;
          deleted_by: string | null;
          deleted_reason: string | null;
          duration_seconds: number | null;
          end_time: string | null;
          excluded_from_billing: boolean;
          extension_count: number;
          force_stop_note: string | null;
          force_stopped_by: string | null;
          has_been_paused: boolean;
          id: string;
          last_modal_threshold: number | null;
          notes: string | null;
          start_time: string;
          stop_reason: string | null;
          task_id: string | null;
          task_name_snapshot: string;
          total_paused_seconds: number;
          updated_at: string;
          updated_by: string | null;
          user_id: string;
        };
        Insert: {
          auto_stop_deadline?: string | null;
          auto_stopped?: boolean;
          client_id: string;
          client_name_snapshot: string;
          created_at?: string;
          custom_task_name?: string | null;
          deleted_at?: string | null;
          deleted_by?: string | null;
          deleted_reason?: string | null;
          duration_seconds?: number | null;
          end_time?: string | null;
          excluded_from_billing?: boolean;
          extension_count?: number;
          force_stop_note?: string | null;
          force_stopped_by?: string | null;
          has_been_paused?: boolean;
          id?: string;
          last_modal_threshold?: number | null;
          notes?: string | null;
          start_time: string;
          stop_reason?: string | null;
          task_id?: string | null;
          task_name_snapshot: string;
          total_paused_seconds?: number;
          updated_at?: string;
          updated_by?: string | null;
          user_id: string;
        };
        Update: {
          auto_stop_deadline?: string | null;
          auto_stopped?: boolean;
          client_id?: string;
          client_name_snapshot?: string;
          created_at?: string;
          custom_task_name?: string | null;
          deleted_at?: string | null;
          deleted_by?: string | null;
          deleted_reason?: string | null;
          duration_seconds?: number | null;
          end_time?: string | null;
          excluded_from_billing?: boolean;
          extension_count?: number;
          force_stop_note?: string | null;
          force_stopped_by?: string | null;
          has_been_paused?: boolean;
          id?: string;
          last_modal_threshold?: number | null;
          notes?: string | null;
          start_time?: string;
          stop_reason?: string | null;
          task_id?: string | null;
          task_name_snapshot?: string;
          total_paused_seconds?: number;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      users: {
        Row: {
          client_id: string | null;
          created_at: string;
          display_name: string;
          email: string;
          id: string;
          is_active: boolean;
          role: string;
          updated_at: string;
          username: string | null;
        };
        Insert: {
          client_id?: string | null;
          created_at?: string;
          display_name: string;
          email: string;
          id: string;
          is_active?: boolean;
          role: string;
          updated_at?: string;
          username?: string | null;
        };
        Update: {
          client_id?: string | null;
          created_at?: string;
          display_name?: string;
          email?: string;
          id?: string;
          is_active?: boolean;
          role?: string;
          updated_at?: string;
          username?: string | null;
        };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      admin_deactivate_client: {
        Args: { p_client_id: string };
        Returns: number;
      };
      admin_deactivate_task: {
        Args: { p_task_id: string };
        Returns: number;
      };
      admin_edit_completed_session: {
        Args: {
          p_session_id: string;
          p_edit_note: string;
          p_client_id?: string;
          p_task_id?: string;
          p_custom_task_name?: string;
          p_clear_custom_task?: boolean;
          p_start_time?: string;
          p_end_time?: string;
          p_notes?: string;
          p_clear_notes?: boolean;
          p_auto_stopped?: boolean;
          p_set_stop_reason?: boolean;
          p_stop_reason?: string;
        };
        Returns: string;
      };
      admin_force_stop_session: {
        Args: { p_session_id: string; p_note: string };
        Returns: void;
      };
      admin_delete_session: {
        Args: { p_session_id: string; p_reason: string };
        Returns: string;
      };
      admin_undelete_session: {
        Args: { p_session_id: string; p_reason: string };
        Returns: string;
      };
      admin_set_excluded: {
        Args: { p_session_id: string; p_excluded: boolean; p_reason: string };
        Returns: string;
      };
      current_user_client_id: { Args: Record<string, never>; Returns: string };
      current_user_role: { Args: Record<string, never>; Returns: string };
      get_client_task_summary: {
        Args: { start_date?: string; end_date?: string };
        Returns: {
          task_name: string;
          total_duration_seconds: number;
          total_hours_decimal: number;
        }[];
      };
      is_admin: { Args: Record<string, never>; Returns: boolean };
      is_client_user: { Args: Record<string, never>; Returns: boolean };
      is_developer: { Args: Record<string, never>; Returns: boolean };
      recover_stale_sessions: { Args: Record<string, never>; Returns: number };
      pause_session: {
        Args: { p_session_id: string; p_note?: string };
        Returns: string;
      };
      resume_session: {
        Args: { p_session_id: string };
        Returns: void;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
