"use server";

import { revalidatePath } from "next/cache";

import { requireBusiness } from "@/lib/auth/session";
import { uuidSchema } from "@/lib/validations/ids";
import { getOrOpenCreatorOutreach } from "@/services/creator-outreach.service";

/**
 * Open (or reuse) the business's direct message thread with a creator they
 * found in Discover creators. No campaign or application is involved.
 */
export async function approachCreatorAction(
  creatorProfileId: string,
): Promise<{ ok: boolean; message: string | null; conversationId: string | null }> {
  const id = uuidSchema.safeParse(creatorProfileId);
  if (!id.success) {
    return { ok: false, message: "Invalid request.", conversationId: null };
  }

  const { user } = await requireBusiness();
  const result = await getOrOpenCreatorOutreach(user.id, id.data);
  if (!result.ok) {
    return { ok: false, message: result.message, conversationId: null };
  }

  revalidatePath("/business/messages");
  revalidatePath("/business/discover-creators");
  return {
    ok: true,
    message: null,
    conversationId: result.data.conversationId,
  };
}
