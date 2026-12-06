"use server";

import { createClient } from "@/lib/supabase/server";
import { awardAction, skyToday } from "@/lib/nightSkyStore";
import { getAuthUser } from "@/lib/authUser";

// The Night Sky's "use this tool" tasks (lib/nightSky.js ACTIONS). Called by SkyCredit only after a real interaction on the tool's page
// (founder, Nov 17 2026: "make sure tools are opened and interacted with before they are checked off"; the pages used to award on
// render, which a hover-prefetch from the Tools menu also triggers). "login" is any visit while signed in (DailyLogin.js); the share task is
// awarded by the share routes.
const PAGE_TASKS = new Set(["login", "board", "rankings", "compare", "sims", "lab", "dynasty"]);

export async function creditSky(action) {
  if (!PAGE_TASKS.has(action)) return { ok: false };
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser(); // a write: the full check, not the local JWT read (CLAUDE.md, Performance notes)
  if (!data?.user) return { ok: false, out: true };
  const r = await awardAction(data.user.id, action);
  return { ok: !!r?.awarded, task: action };
}

// Read-only: the header checklist's numbers (app/SkyTasks.js). The local token check is enough for a read (CLAUDE.md, Performance notes).
export async function skyTasksToday() {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) return null;
  return skyToday(user.id);
}
