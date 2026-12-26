/** Shapes of the changes the staff screens send, and the answer they get. Types only, shared by server and UI. */
import type { OfferValues } from "./offer-rules";
import type { Zone } from "./catalog-rules";
import type { TimeOffInput, Window } from "./schedule-rules";
import type { Permissions } from "./staff-rules";

export type StaffResult =
  { ok: true } | { ok: false; reason: "forbidden" | "invalid" | "taken" | "failed" | "no_account" };

export type StaffChange =
  | { kind: "grant"; specialistId: string; email: string; permissions: Permissions }
  /** The same invitation for an account that signs in with this mobile (0018). */
  | { kind: "grantPhone"; specialistId: string; phone: string; permissions: Permissions }
  | { kind: "permissions"; memberId: string; permissions: Permissions }
  | { kind: "revoke"; memberId: string }
  | { kind: "addStation"; name: string; lineId: string | null }
  | { kind: "updateStation"; id: string; name: string; lineId: string | null; active: boolean };

export type OfferInput = OfferValues & { stationId: string | null };

export type WorkspaceChange =
  | ({ kind: "setOffer"; serviceId: string } & OfferInput)
  | { kind: "removeOffer"; offerId: string }
  | ({
      kind: "defineService";
      lineId: string | null;
      newLine: string | null;
      name: string;
      zone: Zone;
    } & OfferInput)
  | { kind: "addStation"; name: string; lineId: string | null }
  | { kind: "setWeekday"; weekday: number; windows: Window[] }
  | { kind: "setDays"; days: string[]; windows: Window[] }
  | { kind: "clearDays"; days: string[] }
  | ({ kind: "addTimeOff" } & TimeOffInput)
  | { kind: "removeTimeOff"; id: string };
