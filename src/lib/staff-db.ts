import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";

/*
 * TEMPORARY hand-written types for the tables and columns in
 * docs/schema-proposals/0006_specialist_self_service.sql.
 * src/integrations/supabase/types.ts is generated and must not be edited by hand. Once Lovable has
 * applied that migration and regenerated it, delete this file and use SupabaseClient<Database> directly
 * (replace `staffDb(db)` with `db`); TypeScript then checks the new columns against the real schema.
 */

type Pub = Database["public"];
type Tables = Pub["Tables"];
type Plain<Row, Insert> = {
  Row: Row;
  Insert: Insert;
  Update: Partial<Insert>;
  ComputedFields: never;
  Relationships: [];
};
type Extended<Name extends keyof Tables, Extra> = {
  Row: Tables[Name]["Row"] & Extra;
  Insert: Tables[Name]["Insert"] & Partial<Extra>;
  Update: Tables[Name]["Update"] & Partial<Extra>;
  ComputedFields: never;
  Relationships: Tables[Name]["Relationships"];
};

type MemberExtra = {
  specialist_id: string | null;
  can_edit_services: boolean;
  can_define_services: boolean;
  can_edit_schedule: boolean;
  can_edit_time_off: boolean;
};

type StaffTables = Omit<Tables, "salon_members" | "specialist_services"> & {
  salon_members: Extended<"salon_members", MemberExtra>;
  specialist_services: Extended<"specialist_services", { station_id: string | null }>;
  stations: Plain<
    {
      id: string;
      salon_id: string;
      line_id: string | null;
      name: string;
      sort: number;
      is_active: boolean;
      created_at: string;
    },
    {
      id?: string;
      salon_id: string;
      line_id?: string | null;
      name: string;
      sort?: number;
      is_active?: boolean;
      created_at?: string;
    }
  >;
  work_days: Plain<
    {
      id: string;
      salon_id: string;
      specialist_id: string;
      day: string;
      start_min: number;
      end_min: number;
    },
    {
      id?: string;
      salon_id: string;
      specialist_id: string;
      day: string;
      start_min: number;
      end_min: number;
    }
  >;
};

type StaffFunctions = Pub["Functions"] & {
  specialist_can: {
    Args: { _salon: string; _specialist: string; _what: string };
    Returns: boolean;
  };
  can_manage_specialist: {
    Args: { _salon: string; _specialist: string; _what: string };
    Returns: boolean;
  };
  can_define_in_salon: { Args: { _salon: string }; Returns: boolean };
  is_salon_staff: { Args: { _salon: string }; Returns: boolean };
  replace_weekday_hours: {
    Args: { _salon: string; _specialist: string; _weekday: number; _windows: Json };
    Returns: undefined;
  };
  set_day_hours: {
    Args: { _salon: string; _specialist: string; _days: string[]; _windows: Json };
    Returns: undefined;
  };
  define_specialist_service: {
    Args: {
      _salon: string;
      _specialist: string;
      _line: string | null;
      _new_line: string | null;
      _name: string;
      _zone: string;
      _duration: number;
      _cleanup: number;
      _price: number;
      _station: string | null;
    };
    Returns: string;
  };
};

export type StaffDatabase = Omit<Database, "public"> & {
  public: Omit<Pub, "Tables" | "Functions"> & { Tables: StaffTables; Functions: StaffFunctions };
};

export type StaffDb = SupabaseClient<StaffDatabase>;

/** The same client, typed with the proposed schema. No new connection is made. */
export const staffDb = (db: SupabaseClient<Database>) => db as unknown as StaffDb;
