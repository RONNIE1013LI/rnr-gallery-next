import { z } from "zod";
import { customerServiceApiError, noStoreJson } from "@/server/customer-service/api-response";
import { assertTrustedMutationRequest, parseBoundedJson } from "@/server/http/mutation-request";

const safeReplyText = z.string().transform((value) => value.trim()).refine((value) => {
  const length = Array.from(value).length;
  return length >= 1
    && length <= 2_000
    && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
});

const websiteReplySchema = z.union([z.object({
  reviewSelector: z.string().regex(/^wrs1\.[a-z0-9]+\.[A-Za-z0-9_-]{43}$/),
  text: safeReplyText,
}).strict(), z.object({
  inboxId: z.string().regex(/^[a-f0-9]{64}$/),
  replyId: z.uuidv4(),
  text: safeReplyText,
}).strict()]);

type AnswerResult = Readonly<{ status: "sent" | "duplicate" | "unavailable" }>;

export function createWebsiteReplyHandler(dependencies: Readonly<{
  enabled: boolean;
  trustedOrigin?: string;
  requirePermission: (permission: "use_reply_assistant") => Promise<{ user: { id: string } }>;
  answer: (input: Readonly<{
    reviewSelector: string;
    text: string;
    actorUserId: string;
    now: Date;
  }>) => Promise<AnswerResult>;
  followup: (input: Readonly<{
    inboxId: string;
    replyId: string;
    text: string;
    actorUserId: string;
    now: Date;
  }>) => Promise<AnswerResult>;
  now?: () => Date;
}>) {
  return {
    async POST(request: Request) {
      try {
        const access = await dependencies.requirePermission("use_reply_assistant");
        if (!dependencies.enabled) return noStoreJson({ error: { code: "FEATURE_DISABLED" } }, 503);
        assertTrustedMutationRequest(request, dependencies.trustedOrigin);
        const input = websiteReplySchema.parse(await parseBoundedJson(request, 8_192));
        const actorUserId = access.user.id;
        const now = dependencies.now?.() ?? new Date();
        const isReview = "reviewSelector" in input;
        const result = isReview
          ? await dependencies.answer({ ...input, actorUserId, now })
          : await dependencies.followup({ ...input, actorUserId, now });
        if (result.status === "unavailable") {
          return noStoreJson({ error: { code: isReview ? "REVIEW_UNAVAILABLE" : "WEBSITE_REPLY_UNAVAILABLE" } }, 409);
        }
        return noStoreJson({ sent: true }, result.status === "sent" ? 201 : 200);
      } catch (error) {
        return customerServiceApiError(error);
      }
    },
  };
}
