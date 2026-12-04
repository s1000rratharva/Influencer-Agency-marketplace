"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  CheckIcon,
  Loader2Icon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";

import {
  addPortfolioItem,
  deletePortfolioItem,
  updatePortfolioItem,
} from "./actions";
import {
  Badge,
} from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  portfolioItemSchema,
  type PortfolioItemValues,
} from "@/lib/validations/portfolio";
import type { PortfolioItem } from "@/types/creator.types";

export function PortfolioCard({ item }: { item: PortfolioItem }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [state, deleteAction, isPending] = useActionState(
    deletePortfolioItem,
    { ok: false, message: null, fieldErrors: {} },
  );
  const refreshed = useRef(false);

  useEffect(() => {
    if (state.ok && !refreshed.current) {
      refreshed.current = true;
      setConfirmOpen(false);
      router.refresh();
    }
  }, [state.ok, router]);

  function handleConfirmDelete() {
    const formData = new FormData();
    formData.append("itemId", item.id);
    startTransition(() => {
      deleteAction(formData);
    });
  }

  return (
    <>
      <Card className="gap-0 py-0">
        <CardContent className="relative aspect-video overflow-hidden bg-muted p-0">
          {item.media_type === "image" ? (
            <Image
              src={item.media_url}
              alt={item.title}
              fill
              unoptimized
              sizes="(max-width: 768px) 100vw, 33vw"
              className="object-cover"
            />
          ) : (
            <div className="relative z-10 flex h-full w-full items-center justify-center bg-muted text-muted-foreground text-sm">
              {item.media_type.replace(/_/g, " ")}
            </div>
          )}
          <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/75 via-black/25 to-transparent p-3 transition-colors group-hover/card:from-black/85">
            <h3 className="line-clamp-2 text-sm font-semibold text-white drop-shadow-sm">
              {item.title}
            </h3>
          </div>
        </CardContent>
        <CardDescription className="line-clamp-2 min-h-16 px-4 py-3 text-sm">
          {item.description ?? "No description"}
        </CardDescription>
        <CardFooter className="border-t px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <Badge variant="outline" className="text-xs capitalize">
            {item.media_type.replace(/_/g, " ")}
          </Badge>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditing(true)}
              disabled={isPending}
              aria-label={`Edit ${item.title}`}
            >
              <PencilIcon className="size-4" />
              Edit
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => setConfirmOpen(true)}
              disabled={isPending}
              aria-label={`Delete ${item.title}`}
            >
              {isPending ? (
                <Loader2Icon className="animate-spin size-4" />
              ) : (
                <Trash2Icon className="size-4" />
              )}
            </Button>
          </div>
        </CardFooter>
      </Card>
      <PortfolioItemDialog
        open={editing}
        onClose={() => setEditing(false)}
        item={item}
      />
      <Dialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!isPending) setConfirmOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete portfolio item</DialogTitle>
            <DialogDescription>
              {`Remove "${item.title}" from your portfolio? This can't be undone.`}
            </DialogDescription>
          </DialogHeader>
          {state.message ? (
            <p
              className="rounded-xl border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              role="alert"
            >
              {state.message}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmOpen(false)}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={isPending}
            >
              {isPending ? (
                <>
                  <Loader2Icon className="animate-spin size-4 shrink-0" />
                  Deleting…
                </>
              ) : (
                <>
                  <Trash2Icon className="size-4 shrink-0" />
                  Delete item
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function defaultValuesFor(item?: PortfolioItem): PortfolioItemValues {
  return item
    ? {
        title: item.title,
        description: item.description ?? "",
        media_type: item.media_type,
        media_url: item.media_url,
      }
    : { title: "", description: "", media_type: "image", media_url: "" };
}

/**
 * The add/edit dialog for one portfolio item. Pass `item` to edit it, omit
 * `item` to add a new one — a single component so the two modes can never
 * drift apart in fields, validation or styling.
 */
export function PortfolioItemDialog({
  open,
  onClose,
  item,
}: {
  open: boolean;
  onClose: () => void;
  item?: PortfolioItem;
}) {
  const router = useRouter();
  const isEdit = item !== undefined;
  const [addState, addAction, addPending] = useActionState(
    addPortfolioItem,
    { ok: false, message: null, fieldErrors: {} },
  );
  const [editState, editAction, editPending] = useActionState(
    updatePortfolioItem,
    { ok: false, message: null, fieldErrors: {} },
  );
  const state = isEdit ? editState : addState;
  const [isSubmitting, startTransition] = useTransition();
  const busy = (isEdit ? editPending : addPending) || isSubmitting;
  const errorsApplied = useRef("");
  // The last state we already reacted to. `state.ok` stays true after a
  // save, so identity — not truthiness — keeps the dialog from closing
  // itself again when it is reopened or the parent re-renders.
  const handledState = useRef(state);

  const form = useForm<PortfolioItemValues>({
    resolver: zodResolver(portfolioItemSchema),
    defaultValues: defaultValuesFor(item),
  });

  useEffect(() => {
    const key = `${isEdit ? "edit" : "add"}:${JSON.stringify(state.fieldErrors)}`;
    if (key === errorsApplied.current) return;
    errorsApplied.current = key;
    for (const [name, messages] of Object.entries(state.fieldErrors)) {
      if (messages?.[0]) {
        form.setError(name as keyof PortfolioItemValues, {
          type: "server",
          message: messages[0],
        });
      }
    }
  }, [state.fieldErrors, form, isEdit]);

  // Re-seed the form from the item every time the dialog opens, so a
  // reopened dialog never shows stale values or leftover errors.
  useEffect(() => {
    if (open) form.reset(defaultValuesFor(item));
  }, [open, item, form]);

  function onSubmit(values: PortfolioItemValues) {
    const formData = new FormData();
    if (item) formData.append("itemId", item.id);
    formData.append("title", values.title);
    formData.append("description", values.description ?? "");
    formData.append("media_type", values.media_type);
    formData.append("media_url", values.media_url);
    const dispatch = item ? editAction : addAction;
    startTransition(async () => {
      await dispatch(formData);
    });
  }

  useEffect(() => {
    if (!state.ok || handledState.current === state) return;
    handledState.current = state;
    onClose();
    form.reset(defaultValuesFor(item));
    router.refresh();
  }, [state, onClose, item, form, router]);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? "Edit portfolio item" : "Add portfolio item"}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Update this piece of work in your public showcase."
              : "Add a piece of work to your public showcase."}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="grid gap-4"
            noValidate
          >
            {state.message ? (
              <p
                className="rounded-xl border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                {state.message}
              </p>
            ) : null}
            <FormField
              control={form.control}
              name="title"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Title</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. Summer campaign for Nike" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={3}
                      placeholder="Briefly describe this piece of work"
                      value={String(field.value ?? "")}
                      onChange={(e) => field.onChange(e.target.value)}
                    />
                  </FormControl>
                  <FormDescription>Optional — up to 1,000 characters.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="media_type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Media type</FormLabel>
                  <FormControl>
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Choose type" />
                      </SelectTrigger>
                      <SelectContent>
                        {[
                          { value: "image", label: "Image" },
                          { value: "video_link", label: "Video link" },
                          { value: "content_sample", label: "Content sample" },
                        ].map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="media_url"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Media URL</FormLabel>
                  <FormControl>
                    <Input
                      type="url"
                      placeholder="https://example.com/your-work.jpg"
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>A direct link to the image or video.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={busy}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? (
                  <>
                    <Loader2Icon className="animate-spin size-4 shrink-0" />
                    {isEdit ? "Saving…" : "Adding…"}
                  </>
                ) : (
                  <>
                    {isEdit ? (
                      <CheckIcon className="size-4 shrink-0" />
                    ) : (
                      <PlusIcon className="size-4 shrink-0" />
                    )}
                    {isEdit ? "Save changes" : "Add item"}
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

export function AddPortfolioDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return <PortfolioItemDialog open={open} onClose={onClose} />;
}
