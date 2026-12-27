import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireVerifiedMobile } from "./verified-mobile";
import { memberChange } from "./membership-rules";
import { loadMembers, saveMemberChange } from "./membership.server";

const slug = z.string().min(1).max(60);

export const getSalonMembers = createServerFn({ method: "GET" })
  .middleware([requireVerifiedMobile])
  .inputValidator((d) => z.object({ slug }).parse(d))
  .handler(async ({ data, context }) => loadMembers(context.supabase, data.slug));

export const changeSalonMember = createServerFn({ method: "POST" })
  .middleware([requireVerifiedMobile])
  .inputValidator((d) => z.object({ slug, change: memberChange }).strict().parse(d))
  .handler(async ({ data, context }) => saveMemberChange(context.supabase, data.slug, data.change));
