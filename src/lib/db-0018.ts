/**
 * Functions added by drizzle/migrations/0018_front_desk_and_account_invites.sql. types.ts is
 * generated from the database and does not have them until 0018 is applied and the types are
 * regenerated (never by hand); this file declares just those two signatures on top of it.
 * Delete it, and use the plain client, once types.ts includes them.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";

type Public = Database["public"];
export type Database0018 = Omit<Database, "public"> & {
  public: Omit<Public, "Functions"> & {
    Functions: Public["Functions"] & {
      invite_member_user: {
        Args: {
          _salon: string;
          _user: string;
          _role: string;
          _specialist?: string;
          _permissions?: Json;
        };
        Returns: string;
      };
      is_salon_front_desk: { Args: { _salon: string }; Returns: boolean };
    };
  };
};

/** The same client, typed with the 0018 functions (a type-level view; no runtime change). */
export const with0018 = (db: SupabaseClient<Database>) =>
  db as unknown as SupabaseClient<Database0018>;
