export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      booking_items: {
        Row: {
          booking_id: string
          busy_end_min: number
          day: string
          end_min: number
          id: string
          is_active: boolean
          price: number
          salon_id: string
          service_id: string
          specialist_id: string
          start_min: number
        }
        ComputedFields: never
        Insert: {
          booking_id: string
          busy_end_min: number
          day: string
          end_min: number
          id?: string
          is_active?: boolean
          price: number
          salon_id: string
          service_id: string
          specialist_id: string
          start_min: number
        }
        Update: {
          booking_id?: string
          busy_end_min?: number
          day?: string
          end_min?: number
          id?: string
          is_active?: boolean
          price?: number
          salon_id?: string
          service_id?: string
          specialist_id?: string
          start_min?: number
        }
        Relationships: [
          {
            foreignKeyName: "booking_items_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_items_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_items_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_items_specialist_id_fkey"
            columns: ["specialist_id"]
            isOneToOne: false
            referencedRelation: "specialists"
            referencedColumns: ["id"]
          },
        ]
      }
      bookings: {
        Row: {
          code: string
          created_at: string
          customer_name: string
          customer_phone: string
          day: string
          id: string
          notes: string
          salon_id: string
          status: string
          total: number
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          customer_name: string
          customer_phone: string
          day: string
          id?: string
          notes?: string
          salon_id: string
          status?: string
          total?: number
        }
        Update: {
          code?: string
          created_at?: string
          customer_name?: string
          customer_phone?: string
          day?: string
          id?: string
          notes?: string
          salon_id?: string
          status?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "bookings_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      lines: {
        Row: {
          id: string
          is_active: boolean
          name: string
          salon_id: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_active?: boolean
          name: string
          salon_id: string
          sort?: number
        }
        Update: {
          id?: string
          is_active?: boolean
          name?: string
          salon_id?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "lines_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      salon_members: {
        Row: {
          can_define_services: boolean
          can_edit_schedule: boolean
          can_edit_services: boolean
          can_edit_time_off: boolean
          created_at: string
          email: string
          id: string
          role: string
          salon_id: string
          specialist_id: string | null
        }
        ComputedFields: never
        Insert: {
          can_define_services?: boolean
          can_edit_schedule?: boolean
          can_edit_services?: boolean
          can_edit_time_off?: boolean
          created_at?: string
          email: string
          id?: string
          role?: string
          salon_id: string
          specialist_id?: string | null
        }
        Update: {
          can_define_services?: boolean
          can_edit_schedule?: boolean
          can_edit_services?: boolean
          can_edit_time_off?: boolean
          created_at?: string
          email?: string
          id?: string
          role?: string
          salon_id?: string
          specialist_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "salon_members_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salon_members_specialist_id_fkey"
            columns: ["specialist_id"]
            isOneToOne: false
            referencedRelation: "specialists"
            referencedColumns: ["id"]
          },
        ]
      }
      salons: {
        Row: {
          address: string
          city: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          parallel_enabled: boolean
          phone: string
          show_durations: boolean
          slot_step_min: number
          slug: string
          tagline: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          city?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          parallel_enabled?: boolean
          phone?: string
          show_durations?: boolean
          slot_step_min?: number
          slug: string
          tagline?: string
        }
        Update: {
          address?: string
          city?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          parallel_enabled?: boolean
          phone?: string
          show_durations?: boolean
          slot_step_min?: number
          slug?: string
          tagline?: string
        }
        Relationships: []
      }
      services: {
        Row: {
          allows_parallel: boolean
          id: string
          is_active: boolean
          line_id: string
          name: string
          salon_id: string
          sort: number
          zone: string
        }
        ComputedFields: never
        Insert: {
          allows_parallel?: boolean
          id?: string
          is_active?: boolean
          line_id: string
          name: string
          salon_id: string
          sort?: number
          zone: string
        }
        Update: {
          allows_parallel?: boolean
          id?: string
          is_active?: boolean
          line_id?: string
          name?: string
          salon_id?: string
          sort?: number
          zone?: string
        }
        Relationships: [
          {
            foreignKeyName: "services_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "services_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      specialist_services: {
        Row: {
          cleanup_min: number
          duration_min: number
          id: string
          is_active: boolean
          price: number
          salon_id: string
          service_id: string
          specialist_id: string
          station_id: string | null
        }
        ComputedFields: never
        Insert: {
          cleanup_min?: number
          duration_min: number
          id?: string
          is_active?: boolean
          price: number
          salon_id: string
          service_id: string
          specialist_id: string
          station_id?: string | null
        }
        Update: {
          cleanup_min?: number
          duration_min?: number
          id?: string
          is_active?: boolean
          price?: number
          salon_id?: string
          service_id?: string
          specialist_id?: string
          station_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "specialist_services_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "specialist_services_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "specialist_services_specialist_id_fkey"
            columns: ["specialist_id"]
            isOneToOne: false
            referencedRelation: "specialists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "specialist_services_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
        ]
      }
      specialists: {
        Row: {
          allows_parallel: boolean
          id: string
          is_active: boolean
          name: string
          salon_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          allows_parallel?: boolean
          id?: string
          is_active?: boolean
          name: string
          salon_id: string
          title?: string
        }
        Update: {
          allows_parallel?: boolean
          id?: string
          is_active?: boolean
          name?: string
          salon_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "specialists_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      stations: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          line_id: string | null
          name: string
          salon_id: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          line_id?: string | null
          name: string
          salon_id: string
          sort?: number
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          line_id?: string | null
          name?: string
          salon_id?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "stations_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stations_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      time_off: {
        Row: {
          day: string
          end_min: number
          id: string
          reason: string
          salon_id: string
          specialist_id: string
          start_min: number
        }
        ComputedFields: never
        Insert: {
          day: string
          end_min?: number
          id?: string
          reason?: string
          salon_id: string
          specialist_id: string
          start_min?: number
        }
        Update: {
          day?: string
          end_min?: number
          id?: string
          reason?: string
          salon_id?: string
          specialist_id?: string
          start_min?: number
        }
        Relationships: [
          {
            foreignKeyName: "time_off_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_off_specialist_id_fkey"
            columns: ["specialist_id"]
            isOneToOne: false
            referencedRelation: "specialists"
            referencedColumns: ["id"]
          },
        ]
      }
      work_days: {
        Row: {
          day: string
          end_min: number
          id: string
          salon_id: string
          specialist_id: string
          start_min: number
        }
        ComputedFields: never
        Insert: {
          day: string
          end_min: number
          id?: string
          salon_id: string
          specialist_id: string
          start_min: number
        }
        Update: {
          day?: string
          end_min?: number
          id?: string
          salon_id?: string
          specialist_id?: string
          start_min?: number
        }
        Relationships: [
          {
            foreignKeyName: "work_days_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_days_specialist_id_fkey"
            columns: ["specialist_id"]
            isOneToOne: false
            referencedRelation: "specialists"
            referencedColumns: ["id"]
          },
        ]
      }
      work_hours: {
        Row: {
          end_min: number
          id: string
          salon_id: string
          specialist_id: string
          start_min: number
          weekday: number
        }
        ComputedFields: never
        Insert: {
          end_min: number
          id?: string
          salon_id: string
          specialist_id: string
          start_min: number
          weekday: number
        }
        Update: {
          end_min?: number
          id?: string
          salon_id?: string
          specialist_id?: string
          start_min?: number
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "work_hours_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_hours_specialist_id_fkey"
            columns: ["specialist_id"]
            isOneToOne: false
            referencedRelation: "specialists"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_define_in_salon: { Args: { _salon: string }; Returns: boolean }
      can_manage_specialist: {
        Args: { _salon: string; _specialist: string; _what: string }
        Returns: boolean
      }
      create_booking: {
        Args: {
          p_day: string
          p_items: Json
          p_name: string
          p_phone: string
          p_salon: string
        }
        Returns: string
      }
      define_specialist_service: {
        Args: {
          _cleanup?: number
          _duration?: number
          _line?: string
          _name?: string
          _new_line?: string
          _price?: number
          _salon: string
          _specialist: string
          _station?: string
          _zone?: string
        }
        Returns: string
      }
      get_busy_intervals: {
        Args: { p_from: string; p_salon: string; p_to: string }
        Returns: {
          day: string
          end_min: number
          specialist_id: string
          start_min: number
        }[]
      }
      is_own_specialist: {
        Args: { _salon: string; _specialist: string }
        Returns: boolean
      }
      is_salon_manager: { Args: { _salon: string }; Returns: boolean }
      is_salon_staff: { Args: { _salon: string }; Returns: boolean }
      parse_windows: {
        Args: { _windows: Json }
        Returns: {
          end_min: number
          start_min: number
        }[]
      }
      replace_weekday_hours: {
        Args: {
          _salon: string
          _specialist: string
          _weekday: number
          _windows: Json
        }
        Returns: undefined
      }
      set_booking_status: {
        Args: { p_booking: string; p_status: string }
        Returns: boolean
      }
      set_day_hours: {
        Args: {
          _days: string[]
          _salon: string
          _specialist: string
          _windows: Json
        }
        Returns: undefined
      }
      specialist_can: {
        Args: { _salon: string; _specialist: string; _what: string }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
