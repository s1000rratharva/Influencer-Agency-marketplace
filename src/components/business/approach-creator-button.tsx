"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MessageSquareIcon } from "lucide-react";

import { approachCreatorAction } from "@/app/business/discover-creators/actions";
import { Button } from "@/components/ui/button";
import { cn } from "cn";

/**
 * Starts (or reuses) a direct message thread with the creator whose
 * portfolio is open, then drops the business into that thread.
 */
export function ApproachCreatorButton({
  creatorId,
  className,
}: {
  creatorId: string;
  className?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handleApproach() {
    startTransition(async () => {
      const result = await approachCreatorAction(creatorId);
      if (!result.ok || !result.conversationId) {
        toast.error(result.message ?? "Could not start a conversation.");
        return;
      }
      router.push(`/business/messages/${result.conversationId}`);
    });
  }

  return (
    <Button
      type="button"
      onClick={handleApproach}
      disabled={pending}
      className={cn("w-full", className)}
    >
      <MessageSquareIcon />
      {pending ? "Opening…" : "Approach creator"}
    </Button>
  );
}
