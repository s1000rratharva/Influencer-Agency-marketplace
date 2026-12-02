import "server-only";

import { createClient } from "@/lib/supabase/server";
import type { ServiceResult } from "./profile.service";
import { creatorSummaries } from "./business-collaboration.service";
import { getOrOpenBusinessConversation } from "./message.service";
import type { BusinessConversationListItem } from "@/types/business.types";
import type { CollaborationStatus, Message } from "@/types/collaboration.types";

/**
 * Direct outreach threads: a business approaches a creator from the
 * Discover creators portfolio page without a campaign or application.
 *
 * The thread reuses the existing collaboration/conversation model with both
 * `campaign_id` and `application_id` left null, so RLS, unread counts and
 * the message triggers all keep working unchanged.
 */

type OutreachCollaborationRow = {
  id: string;
  status: string;
  agreed_price: number | null;
  currency: string;
  terms: string | null;
  deadline: string | null;
  creator_profile_id: string;
  created_at: string;
  updated_at: string;
};

/** Idempotently open the business's direct thread with one creator. */
export async function getOrOpenCreatorOutreach(
  businessUserId: string,
  creatorProfileId: string,
): Promise<ServiceResult<{ collaborationId: string; conversationId: string }>> {
  const supabase = await createClient();

  // The creator must exist in the public directory (finished profiles only).
  const { data: creator, error: creatorError } = await supabase
    .from("creator_directory")
    .select("profile_id")
    .eq("profile_id", creatorProfileId)
    .maybeSingle();
  if (creatorError) {
    return { ok: false, message: "Could not open this conversation." };
  }
  if (!creator) return { ok: false, message: "Creator not found." };

  // Reuse the open thread; a declined outreach starts a fresh one.
  const findExisting = () =>
    supabase
      .from("collaborations")
      .select("id")
      .eq("business_profile_id", businessUserId)
      .eq("creator_profile_id", creatorProfileId)
      .is("campaign_id", null)
      .is("application_id", null)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

  const { data: existing, error: lookupError } = await findExisting();
  if (lookupError) {
    return { ok: false, message: "Could not open this conversation." };
  }

  let collaborationId = existing?.id ?? null;

  if (!collaborationId) {
    const { data: created, error: insertError } = await supabase
      .from("collaborations")
      .insert({
        business_profile_id: businessUserId,
        creator_profile_id: creatorProfileId,
        status: "negotiating",
      })
      .select("id")
      .single();

    if (insertError || !created) {
      // Another tab may have started the same thread first.
      const { data: raced } = await findExisting();
      if (!raced) {
        return {
          ok: false,
          message: "Could not start a conversation with this creator.",
        };
      }
      collaborationId = raced.id;
    } else {
      collaborationId = created.id;
    }
  }

  const conversation = await getOrOpenBusinessConversation(
    businessUserId,
    collaborationId,
  );
  if (!conversation.ok) {
    return { ok: false, message: conversation.message };
  }

  return {
    ok: true,
    data: { collaborationId, conversationId: conversation.data.id },
  };
}

/** The business's direct outreach threads, most recently active first. */
export async function listBusinessOutreachConversations(
  userId: string,
): Promise<BusinessConversationListItem[]> {
  const supabase = await createClient();

  const { data: collaborationRows, error: collaborationError } = await supabase
    .from("collaborations")
    .select(
      "id, status, agreed_price, currency, terms, deadline, creator_profile_id, created_at, updated_at",
    )
    .eq("business_profile_id", userId)
    .is("campaign_id", null)
    .is("application_id", null)
    .order("created_at", { ascending: false });

  if (collaborationError || !collaborationRows?.length) return [];
  const collaborations = collaborationRows as unknown as OutreachCollaborationRow[];

  const { data: conversationRows, error: conversationError } = await supabase
    .from("conversations")
    .select("id, collaboration_id, created_at, updated_at")
    .in("collaboration_id", collaborations.map((row) => row.id))
    .order("updated_at", { ascending: false });

  if (conversationError || !conversationRows?.length) return [];
  const conversations = conversationRows as unknown as Array<{
    id: string;
    collaboration_id: string;
    created_at: string;
    updated_at: string;
  }>;

  const [messageResult, creators] = await Promise.all([
    supabase
      .from("messages")
      .select("*")
      .in("conversation_id", conversations.map((row) => row.id))
      .order("created_at", { ascending: false }),
    creatorSummaries(
      supabase,
      collaborations.map((row) => row.creator_profile_id),
    ),
  ]);

  const messagesByConversation = new Map<string, Message[]>();
  for (const message of (messageResult.data ?? []) as Message[]) {
    const list = messagesByConversation.get(message.conversation_id) ?? [];
    list.push(message);
    messagesByConversation.set(message.conversation_id, list);
  }

  const collaborationById = new Map(
    collaborations.map((row) => [row.id, row]),
  );

  return conversations.map((conversation) => {
    const collaboration = collaborationById.get(conversation.collaboration_id);
    const messages = messagesByConversation.get(conversation.id) ?? [];
    return {
      id: conversation.id,
      collaboration_id: conversation.collaboration_id,
      created_at: conversation.created_at,
      updated_at: conversation.updated_at,
      collaboration: collaboration
        ? {
            id: collaboration.id,
            status: collaboration.status as CollaborationStatus,
            agreed_price: collaboration.agreed_price,
            currency: collaboration.currency,
            terms: collaboration.terms,
            deadline: collaboration.deadline,
            campaign_id: null,
            application_id: null,
            campaign: null,
            creator:
              creators.get(collaboration.creator_profile_id) ?? null,
          }
        : null,
      lastMessage: messages[0] ?? null,
      unreadCount: messages.filter(
        (message) =>
          message.read_at === null && message.sender_profile_id !== userId,
      ).length,
    };
  });
}
