export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1";
  };
  public: {
    Tables: {
      admin_audit_log: {
        Row: {
          action: string;
          actor_user_id: string | null;
          created_at: string;
          detail: NonNullable<Json>;
          id: string;
          salon_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_user_id?: string | null;
          created_at?: string;
          detail?: NonNullable<Json>;
          id?: string;
          salon_id?: string | null;
        };
        Update: {
          action?: string;
          actor_user_id?: string | null;
          created_at?: string;
          detail?: NonNullable<Json>;
          id?: string;
          salon_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "admin_audit_log_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
        ];
      };
      booking_items: {
        Row: {
          booking_id: string;
          busy_end_min: number;
          day: string;
          end_min: number;
          id: string;
          is_active: boolean;
          price: number;
          salon_id: string;
          service_id: string;
          specialist_id: string;
          start_min: number;
        };
        ComputedFields: never;
        Insert: {
          booking_id: string;
          busy_end_min: number;
          day: string;
          end_min: number;
          id?: string;
          is_active?: boolean;
          price: number;
          salon_id: string;
          service_id: string;
          specialist_id: string;
          start_min: number;
        };
        Update: {
          booking_id?: string;
          busy_end_min?: number;
          day?: string;
          end_min?: number;
          id?: string;
          is_active?: boolean;
          price?: number;
          salon_id?: string;
          service_id?: string;
          specialist_id?: string;
          start_min?: number;
        };
        Relationships: [
          {
            foreignKeyName: "booking_items_booking_id_fkey";
            columns: ["booking_id"];
            isOneToOne: false;
            referencedRelation: "bookings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "booking_items_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "booking_items_service_id_fkey";
            columns: ["service_id"];
            isOneToOne: false;
            referencedRelation: "services";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "booking_items_specialist_id_fkey";
            columns: ["specialist_id"];
            isOneToOne: false;
            referencedRelation: "specialists";
            referencedColumns: ["id"];
          },
        ];
      };
      bookings: {
        Row: {
          code: string;
          created_at: string;
          customer_name: string;
          customer_phone: string;
          customer_user_id: string | null;
          day: string;
          id: string;
          notes: string;
          salon_id: string;
          status: string;
          total: number;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          customer_name: string;
          customer_phone: string;
          customer_user_id?: string | null;
          day: string;
          id?: string;
          notes?: string;
          salon_id: string;
          status?: string;
          total?: number;
        };
        Update: {
          code?: string;
          created_at?: string;
          customer_name?: string;
          customer_phone?: string;
          customer_user_id?: string | null;
          day?: string;
          id?: string;
          notes?: string;
          salon_id?: string;
          status?: string;
          total?: number;
        };
        Relationships: [
          {
            foreignKeyName: "bookings_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
        ];
      };
      lines: {
        Row: {
          id: string;
          is_active: boolean;
          name: string;
          salon_id: string;
          sort: number;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          is_active?: boolean;
          name: string;
          salon_id: string;
          sort?: number;
        };
        Update: {
          id?: string;
          is_active?: boolean;
          name?: string;
          salon_id?: string;
          sort?: number;
        };
        Relationships: [
          {
            foreignKeyName: "lines_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
        ];
      };
      platform_admins: {
        Row: {
          created_at: string;
          note: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          note?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          note?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      platform_settings: {
        Row: {
          key: string;
          updated_at: string;
          value: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          key: string;
          updated_at?: string;
          value: NonNullable<Json>;
        };
        Update: {
          key?: string;
          updated_at?: string;
          value?: NonNullable<Json>;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          created_at: string;
          full_name: string;
          phone: string | null;
          phone_verified_at: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          full_name?: string;
          phone?: string | null;
          phone_verified_at?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          full_name?: string;
          phone?: string | null;
          phone_verified_at?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      salon_closures: {
        Row: {
          created_at: string;
          created_by: string | null;
          end_day: string;
          end_min: number;
          id: string;
          reason: string;
          salon_id: string;
          start_day: string;
          start_min: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          end_day: string;
          end_min?: number;
          id?: string;
          reason?: string;
          salon_id: string;
          start_day: string;
          start_min?: number;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          end_day?: string;
          end_min?: number;
          id?: string;
          reason?: string;
          salon_id?: string;
          start_day?: string;
          start_min?: number;
        };
        Relationships: [
          {
            foreignKeyName: "salon_closures_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
        ];
      };
      salon_customer_notes: {
        Row: {
          author_user_id: string | null;
          body: string;
          created_at: string;
          customer_id: string;
          id: string;
          salon_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          author_user_id?: string | null;
          body: string;
          created_at?: string;
          customer_id: string;
          id?: string;
          salon_id: string;
          updated_at?: string;
        };
        Update: {
          author_user_id?: string | null;
          body?: string;
          created_at?: string;
          customer_id?: string;
          id?: string;
          salon_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "salon_customer_notes_customer_id_salon_id_fkey";
            columns: ["customer_id", "salon_id"];
            isOneToOne: false;
            referencedRelation: "salon_customers";
            referencedColumns: ["id", "salon_id"];
          },
        ];
      };
      salon_customers: {
        Row: {
          created_at: string;
          display_name: string;
          id: string;
          phone_key: string;
          salon_id: string;
          updated_at: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          display_name?: string;
          id?: string;
          phone_key: string;
          salon_id: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          display_name?: string;
          id?: string;
          phone_key?: string;
          salon_id?: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "salon_customers_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
        ];
      };
      salon_field_reviews: {
        Row: {
          field_key: string;
          reviewed_at: string;
          reviewed_by: string | null;
          salon_id: string;
          state: string;
        };
        ComputedFields: never;
        Insert: {
          field_key: string;
          reviewed_at?: string;
          reviewed_by?: string | null;
          salon_id: string;
          state: string;
        };
        Update: {
          field_key?: string;
          reviewed_at?: string;
          reviewed_by?: string | null;
          salon_id?: string;
          state?: string;
        };
        Relationships: [
          {
            foreignKeyName: "salon_field_reviews_field_key_fkey";
            columns: ["field_key"];
            isOneToOne: false;
            referencedRelation: "salon_registration_fields";
            referencedColumns: ["key"];
          },
          {
            foreignKeyName: "salon_field_reviews_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
        ];
      };
      salon_hours: {
        Row: {
          end_min: number;
          id: string;
          salon_id: string;
          start_min: number;
          weekday: number;
        };
        ComputedFields: never;
        Insert: {
          end_min: number;
          id?: string;
          salon_id: string;
          start_min: number;
          weekday: number;
        };
        Update: {
          end_min?: number;
          id?: string;
          salon_id?: string;
          start_min?: number;
          weekday?: number;
        };
        Relationships: [
          {
            foreignKeyName: "salon_hours_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
        ];
      };
      salon_member_events: {
        Row: {
          action: string;
          actor_user_id: string | null;
          created_at: string;
          id: string;
          member_id: string;
          new_permissions: Json | null;
          new_role: string | null;
          new_status: string | null;
          note: string;
          old_permissions: Json | null;
          old_role: string | null;
          old_status: string | null;
          salon_id: string;
          target_email: string | null;
          target_user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_user_id?: string | null;
          created_at?: string;
          id?: string;
          member_id: string;
          new_permissions?: Json | null;
          new_role?: string | null;
          new_status?: string | null;
          note?: string;
          old_permissions?: Json | null;
          old_role?: string | null;
          old_status?: string | null;
          salon_id: string;
          target_email?: string | null;
          target_user_id?: string | null;
        };
        Update: {
          action?: string;
          actor_user_id?: string | null;
          created_at?: string;
          id?: string;
          member_id?: string;
          new_permissions?: Json | null;
          new_role?: string | null;
          new_status?: string | null;
          note?: string;
          old_permissions?: Json | null;
          old_role?: string | null;
          old_status?: string | null;
          salon_id?: string;
          target_email?: string | null;
          target_user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "salon_member_events_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
        ];
      };
      salon_members: {
        Row: {
          can_define_services: boolean;
          can_edit_schedule: boolean;
          can_edit_services: boolean;
          can_edit_time_off: boolean;
          created_at: string;
          email: string | null;
          id: string;
          invited_by: string | null;
          responded_at: string | null;
          role: string;
          salon_id: string;
          specialist_id: string | null;
          status: string;
          user_id: string | null;
          member_permissions_json: Json | null;
        };
        ComputedFields: "member_permissions_json";
        Insert: {
          can_define_services?: boolean;
          can_edit_schedule?: boolean;
          can_edit_services?: boolean;
          can_edit_time_off?: boolean;
          created_at?: string;
          email?: string | null;
          id?: string;
          invited_by?: string | null;
          responded_at?: string | null;
          role?: string;
          salon_id: string;
          specialist_id?: string | null;
          status?: string;
          user_id?: string | null;
        };
        Update: {
          can_define_services?: boolean;
          can_edit_schedule?: boolean;
          can_edit_services?: boolean;
          can_edit_time_off?: boolean;
          created_at?: string;
          email?: string | null;
          id?: string;
          invited_by?: string | null;
          responded_at?: string | null;
          role?: string;
          salon_id?: string;
          specialist_id?: string | null;
          status?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "salon_members_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "salon_members_specialist_id_fkey";
            columns: ["specialist_id"];
            isOneToOne: false;
            referencedRelation: "specialists";
            referencedColumns: ["id"];
          },
        ];
      };
      salon_registration_fields: {
        Row: {
          is_active: boolean;
          is_private: boolean;
          key: string;
          kind: string;
          label: string;
          needs_admin_review: boolean;
          required_to_activate: boolean;
          required_to_submit: boolean;
          sort: number;
          source: string;
          stage: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          is_active?: boolean;
          is_private?: boolean;
          key: string;
          kind: string;
          label: string;
          needs_admin_review?: boolean;
          required_to_activate?: boolean;
          required_to_submit?: boolean;
          sort?: number;
          source: string;
          stage: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          is_active?: boolean;
          is_private?: boolean;
          key?: string;
          kind?: string;
          label?: string;
          needs_admin_review?: boolean;
          required_to_activate?: boolean;
          required_to_submit?: boolean;
          sort?: number;
          source?: string;
          stage?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      salon_registration_values: {
        Row: {
          field_key: string;
          file_paths: string[];
          review_state: string;
          salon_id: string;
          updated_at: string;
          updated_by: string | null;
          value: string;
        };
        ComputedFields: never;
        Insert: {
          field_key: string;
          file_paths?: string[];
          review_state?: string;
          salon_id: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: string;
        };
        Update: {
          field_key?: string;
          file_paths?: string[];
          review_state?: string;
          salon_id?: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: string;
        };
        Relationships: [
          {
            foreignKeyName: "salon_registration_values_field_key_fkey";
            columns: ["field_key"];
            isOneToOne: false;
            referencedRelation: "salon_registration_fields";
            referencedColumns: ["key"];
          },
          {
            foreignKeyName: "salon_registration_values_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
        ];
      };
      salon_status_history: {
        Row: {
          actor_kind: string;
          actor_user_id: string | null;
          created_at: string;
          from_status: string | null;
          id: string;
          note: string;
          salon_id: string;
          to_status: string;
        };
        ComputedFields: never;
        Insert: {
          actor_kind: string;
          actor_user_id?: string | null;
          created_at?: string;
          from_status?: string | null;
          id?: string;
          note?: string;
          salon_id: string;
          to_status: string;
        };
        Update: {
          actor_kind?: string;
          actor_user_id?: string | null;
          created_at?: string;
          from_status?: string | null;
          id?: string;
          note?: string;
          salon_id?: string;
          to_status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "salon_status_history_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
        ];
      };
      salons: {
        Row: {
          address: string;
          city: string;
          created_at: string;
          created_by: string | null;
          customer_cancel_min_before: number;
          description: string;
          email: string;
          id: string;
          is_active: boolean;
          name: string;
          operating_hours_enabled: boolean;
          parallel_enabled: boolean;
          phone: string;
          review_note: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          show_durations: boolean;
          slot_step_min: number;
          slug: string;
          status: string;
          submitted_at: string | null;
          tagline: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          address?: string;
          city?: string;
          created_at?: string;
          created_by?: string | null;
          customer_cancel_min_before?: number;
          description?: string;
          email?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          operating_hours_enabled?: boolean;
          parallel_enabled?: boolean;
          phone?: string;
          review_note?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          show_durations?: boolean;
          slot_step_min?: number;
          slug: string;
          status?: string;
          submitted_at?: string | null;
          tagline?: string;
          updated_at?: string;
        };
        Update: {
          address?: string;
          city?: string;
          created_at?: string;
          created_by?: string | null;
          customer_cancel_min_before?: number;
          description?: string;
          email?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          operating_hours_enabled?: boolean;
          parallel_enabled?: boolean;
          phone?: string;
          review_note?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          show_durations?: boolean;
          slot_step_min?: number;
          slug?: string;
          status?: string;
          submitted_at?: string | null;
          tagline?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      services: {
        Row: {
          allows_parallel: boolean;
          id: string;
          is_active: boolean;
          line_id: string;
          name: string;
          salon_id: string;
          sort: number;
          zone: string;
        };
        ComputedFields: never;
        Insert: {
          allows_parallel?: boolean;
          id?: string;
          is_active?: boolean;
          line_id: string;
          name: string;
          salon_id: string;
          sort?: number;
          zone: string;
        };
        Update: {
          allows_parallel?: boolean;
          id?: string;
          is_active?: boolean;
          line_id?: string;
          name?: string;
          salon_id?: string;
          sort?: number;
          zone?: string;
        };
        Relationships: [
          {
            foreignKeyName: "services_line_id_fkey";
            columns: ["line_id"];
            isOneToOne: false;
            referencedRelation: "lines";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "services_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
        ];
      };
      specialist_services: {
        Row: {
          cleanup_min: number;
          duration_min: number;
          id: string;
          is_active: boolean;
          price: number;
          salon_id: string;
          service_id: string;
          specialist_id: string;
          station_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          cleanup_min?: number;
          duration_min: number;
          id?: string;
          is_active?: boolean;
          price: number;
          salon_id: string;
          service_id: string;
          specialist_id: string;
          station_id?: string | null;
        };
        Update: {
          cleanup_min?: number;
          duration_min?: number;
          id?: string;
          is_active?: boolean;
          price?: number;
          salon_id?: string;
          service_id?: string;
          specialist_id?: string;
          station_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "specialist_services_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "specialist_services_service_id_fkey";
            columns: ["service_id"];
            isOneToOne: false;
            referencedRelation: "services";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "specialist_services_specialist_id_fkey";
            columns: ["specialist_id"];
            isOneToOne: false;
            referencedRelation: "specialists";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "specialist_services_station_id_fkey";
            columns: ["station_id"];
            isOneToOne: false;
            referencedRelation: "stations";
            referencedColumns: ["id"];
          },
        ];
      };
      specialists: {
        Row: {
          allows_parallel: boolean;
          id: string;
          is_active: boolean;
          name: string;
          salon_id: string;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          allows_parallel?: boolean;
          id?: string;
          is_active?: boolean;
          name: string;
          salon_id: string;
          title?: string;
        };
        Update: {
          allows_parallel?: boolean;
          id?: string;
          is_active?: boolean;
          name?: string;
          salon_id?: string;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "specialists_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
        ];
      };
      stations: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          line_id: string | null;
          name: string;
          salon_id: string;
          sort: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          line_id?: string | null;
          name: string;
          salon_id: string;
          sort?: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          line_id?: string | null;
          name?: string;
          salon_id?: string;
          sort?: number;
        };
        Relationships: [
          {
            foreignKeyName: "stations_line_id_fkey";
            columns: ["line_id"];
            isOneToOne: false;
            referencedRelation: "lines";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stations_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
        ];
      };
      time_off: {
        Row: {
          day: string;
          end_min: number;
          id: string;
          reason: string;
          salon_id: string;
          specialist_id: string;
          start_min: number;
        };
        ComputedFields: never;
        Insert: {
          day: string;
          end_min?: number;
          id?: string;
          reason?: string;
          salon_id: string;
          specialist_id: string;
          start_min?: number;
        };
        Update: {
          day?: string;
          end_min?: number;
          id?: string;
          reason?: string;
          salon_id?: string;
          specialist_id?: string;
          start_min?: number;
        };
        Relationships: [
          {
            foreignKeyName: "time_off_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "time_off_specialist_id_fkey";
            columns: ["specialist_id"];
            isOneToOne: false;
            referencedRelation: "specialists";
            referencedColumns: ["id"];
          },
        ];
      };
      work_days: {
        Row: {
          day: string;
          end_min: number;
          id: string;
          salon_id: string;
          specialist_id: string;
          start_min: number;
        };
        ComputedFields: never;
        Insert: {
          day: string;
          end_min: number;
          id?: string;
          salon_id: string;
          specialist_id: string;
          start_min: number;
        };
        Update: {
          day?: string;
          end_min?: number;
          id?: string;
          salon_id?: string;
          specialist_id?: string;
          start_min?: number;
        };
        Relationships: [
          {
            foreignKeyName: "work_days_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "work_days_specialist_id_fkey";
            columns: ["specialist_id"];
            isOneToOne: false;
            referencedRelation: "specialists";
            referencedColumns: ["id"];
          },
        ];
      };
      work_hours: {
        Row: {
          end_min: number;
          id: string;
          salon_id: string;
          specialist_id: string;
          start_min: number;
          weekday: number;
        };
        ComputedFields: never;
        Insert: {
          end_min: number;
          id?: string;
          salon_id: string;
          specialist_id: string;
          start_min: number;
          weekday: number;
        };
        Update: {
          end_min?: number;
          id?: string;
          salon_id?: string;
          specialist_id?: string;
          start_min?: number;
          weekday?: number;
        };
        Relationships: [
          {
            foreignKeyName: "work_hours_salon_id_fkey";
            columns: ["salon_id"];
            isOneToOne: false;
            referencedRelation: "salons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "work_hours_specialist_id_fkey";
            columns: ["specialist_id"];
            isOneToOne: false;
            referencedRelation: "specialists";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      add_salon_closure: {
        Args: {
          _end: number;
          _from: string;
          _reason: string;
          _salon: string;
          _start: number;
          _to: string;
        };
        Returns: string;
      };
      admin_create_registration_field: {
        Args: {
          _is_private: boolean;
          _key: string;
          _kind: string;
          _label: string;
          _needs_admin_review: boolean;
          _reason: string;
          _required_to_activate: boolean;
          _required_to_submit: boolean;
          _stage: string;
        };
        Returns: string;
      };
      admin_registration_fields: {
        Args: Record<PropertyKey, never>;
        Returns: {
          is_active: boolean;
          is_private: boolean;
          key: string;
          kind: string;
          label: string;
          locked: string[];
          missing_by_status: Json;
          needs_admin_review: boolean;
          required_to_activate: boolean;
          required_to_submit: boolean;
          sort: number;
          source: string;
          stage: string;
          updated_at: string;
          value_count: number;
        }[];
      };
      admin_reorder_registration_fields: {
        Args: { _keys: string[]; _reason: string };
        Returns: undefined;
      };
      admin_salon_counts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          n: number;
          status: string;
        }[];
      };
      admin_update_registration_field: {
        Args: { _changes: Json; _key: string; _reason: string };
        Returns: undefined;
      };
      admin_update_salon: {
        Args: { _fields: Json; _reason: string; _reviews: Json; _salon: string };
        Returns: undefined;
      };
      apply_registration_values: {
        Args: { _salon: string; _values: Json };
        Returns: undefined;
      };
      apply_salon_fields: {
        Args: { _fields: Json; _salon: string };
        Returns: Json;
      };
      can_define_in_salon: { Args: { _salon: string }; Returns: boolean };
      can_manage_member_role: {
        Args: { _role: string; _salon: string };
        Returns: boolean;
      };
      can_manage_salon_folder: { Args: { _folder: string }; Returns: boolean };
      can_manage_specialist: {
        Args: { _salon: string; _specialist: string; _what: string };
        Returns: boolean;
      };
      cancel_invitation: { Args: { _member: string }; Returns: string };
      cancel_my_booking: { Args: { p_booking: string }; Returns: string };
      claim_my_memberships: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      clean_registration_value: {
        Args: { _kind: string; _value: string };
        Returns: string;
      };
      create_booking: {
        Args: {
          p_day: string;
          p_items: Json;
          p_name: string;
          p_phone: string;
          p_salon: string;
        };
        Returns: string;
      };
      create_customer_booking: {
        Args: { p_day: string; p_items: Json; p_salon: string; p_user: string };
        Returns: string;
      };
      crm_phone_key: { Args: { _phone: string }; Returns: string };
      define_specialist_service: {
        Args: {
          _cleanup?: number;
          _duration?: number;
          _line?: string;
          _name?: string;
          _new_line?: string;
          _price?: number;
          _salon: string;
          _specialist: string;
          _station?: string;
          _zone?: string;
        };
        Returns: string;
      };
      get_busy_intervals: {
        Args: { p_from: string; p_salon: string; p_to: string };
        Returns: {
          day: string;
          end_min: number;
          specialist_id: string;
          start_min: number;
        }[];
      };
      get_salon_closed_intervals: {
        Args: { p_from: string; p_salon: string; p_to: string };
        Returns: {
          day: string;
          end_min: number;
          start_min: number;
        }[];
      };
      invite_member: {
        Args: {
          _email: string;
          _permissions?: Json;
          _role: string;
          _salon: string;
          _specialist?: string;
        };
        Returns: string;
      };
      invite_member_user: {
        Args: {
          _permissions?: Json;
          _role: string;
          _salon: string;
          _specialist?: string;
          _user: string;
        };
        Returns: string;
      };
      is_own_specialist: {
        Args: { _salon: string; _specialist: string };
        Returns: boolean;
      };
      is_platform_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_salon_front_desk: { Args: { _salon: string }; Returns: boolean };
      is_salon_manager: { Args: { _salon: string }; Returns: boolean };
      is_salon_staff: { Args: { _salon: string }; Returns: boolean };
      log_salon_status: {
        Args: {
          _from: string;
          _kind: string;
          _note: string;
          _salon: string;
          _to: string;
        };
        Returns: undefined;
      };
      member_is_me: {
        Args: { _email: string; _user: string };
        Returns: boolean;
      };
      member_permissions_json: {
        Args: {
          m: Omit<
            Database["public"]["Tables"]["salon_members"]["Row"],
            Database["public"]["Tables"]["salon_members"]["ComputedFields"]
          >;
        };
        Returns: Json;
      };
      my_bookings: {
        Args: Record<PropertyKey, never>;
        Returns: {
          can_cancel: boolean;
          cancel_until_min: number;
          code: string;
          created_at: string;
          day: string;
          end_min: number;
          id: string;
          is_past: boolean;
          items: Json;
          salon_address: string;
          salon_city: string;
          salon_name: string;
          salon_phone: string;
          salon_slug: string;
          start_min: number;
          status: string;
          total: number;
        }[];
      };
      my_salon_role: { Args: { _salon: string }; Returns: string };
      normalize_phone: { Args: { _v: string }; Returns: string };
      parse_windows: {
        Args: { _windows: Json };
        Returns: {
          end_min: number;
          start_min: number;
        }[];
      };
      register_salon: {
        Args: {
          _city?: string;
          _name: string;
          _owner_mobile?: string;
          _owner_name?: string;
        };
        Returns: {
          salon_id: string;
          slug: string;
        }[];
      };
      registration_field_locks: {
        Args: { _key: string; _kind: string; _source: string };
        Returns: string[];
      };
      registration_value_problem: {
        Args: { _files: string[]; _kind: string; _value: string };
        Returns: string;
      };
      remove_member: {
        Args: { _member: string; _note?: string };
        Returns: string;
      };
      remove_salon_closure: {
        Args: { _closure: string; _salon: string };
        Returns: boolean;
      };
      replace_salon_weekday_hours: {
        Args: { _salon: string; _weekday: number; _windows: Json };
        Returns: undefined;
      };
      replace_weekday_hours: {
        Args: {
          _salon: string;
          _specialist: string;
          _weekday: number;
          _windows: Json;
        };
        Returns: undefined;
      };
      require_admin_reason: { Args: { _reason: string }; Returns: string };
      require_user: { Args: Record<PropertyKey, never>; Returns: string };
      reset_field_reviews: {
        Args: { _keys: string[]; _salon: string };
        Returns: undefined;
      };
      respond_to_invitation: {
        Args: { _accept: boolean; _member: string };
        Returns: string;
      };
      review_salon: {
        Args: { _action: string; _note?: string; _salon: string };
        Returns: string;
      };
      salon_customer_list: {
        Args: { _limit?: number; _salon: string; _search?: string };
        Returns: {
          completed: number;
          display_name: string;
          has_account: boolean;
          id: string;
          last_day: string;
          phone: string;
          visits: number;
        }[];
      };
      salon_customer_visits: {
        Args: { _customer: string };
        Returns: {
          booking_id: string;
          code: string;
          created_at: string;
          day: string;
          items: Json;
          start_min: number;
          status: string;
          total: number;
        }[];
      };
      salon_is_public: { Args: { _salon: string }; Returns: boolean };
      salon_local_now: { Args: Record<PropertyKey, never>; Returns: string };
      salon_member_history: {
        Args: { _limit?: number; _salon: string };
        Returns: {
          action: string;
          actor: string;
          created_at: string;
          id: string;
          new_permissions: Json;
          new_role: string;
          note: string;
          old_permissions: Json;
          old_role: string;
          target: string;
        }[];
      };
      salon_member_list: {
        Args: { _salon: string };
        Returns: {
          email: string;
          full_name: string;
          id: string;
          invited_at: string;
          is_me: boolean;
          permissions: Json;
          responded_at: string;
          role: string;
          specialist_id: string;
          specialist_name: string;
          status: string;
        }[];
      };
      salon_missing_fields: {
        Args: { _purpose: string; _salon: string };
        Returns: string[];
      };
      salon_open_between: {
        Args: { _day: string; _end: number; _salon: string; _start: number };
        Returns: boolean;
      };
      salon_public_details: { Args: { _salon: string }; Returns: Json };
      save_salon_registration: {
        Args: { _fields: Json; _salon: string; _values: Json };
        Returns: undefined;
      };
      set_booking_status: {
        Args: { p_booking: string; p_status: string };
        Returns: boolean;
      };
      set_day_hours: {
        Args: {
          _days: string[];
          _salon: string;
          _specialist: string;
          _windows: Json;
        };
        Returns: undefined;
      };
      set_member_permissions: {
        Args: { _member: string; _permissions: Json };
        Returns: string;
      };
      set_member_role: {
        Args: { _member: string; _role: string };
        Returns: string;
      };
      set_salon_hours_enabled: {
        Args: { _enabled: boolean; _salon: string };
        Returns: undefined;
      };
      specialist_can: {
        Args: { _salon: string; _specialist: string; _what: string };
        Returns: boolean;
      };
      submit_salon_for_review: { Args: { _salon: string }; Returns: string[] };
      trim_ws: { Args: { _v: string }; Returns: string };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
