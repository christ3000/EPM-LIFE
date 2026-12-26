import type { NextRequest } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api-auth";

export const MAX_AMOUNT_FCFA = 1_000_000_000;

export const NO_STORE_HEADERS: Record<string, string> = {
  "cache-control": "no-store, no-cache, must-revalidate, private",
  pragma: "no-cache",
};

export function jsonNoStore(data: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  for (const [key, value] of Object.entries(NO_STORE_HEADERS)) {
    headers.set(key, value);
  }
  return Response.json(data, { ...init, headers });
}

export const safeDocIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .refine(
    (value) => !value.includes("/") && value !== "." && value !== ".." && !/^__.*__$/.test(value),
    { message: "Identifiant invalide." },
  );

export function assertSafeDocId(value: string | null | undefined, label = "Identifiant"): string {
  const parsed = safeDocIdSchema.safeParse(value ?? "");
  if (!parsed.success) {
    throw new ApiError(`${label} invalide.`, 400);
  }
  return parsed.data;
}

export function isAllowedReceiptUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== "443") return false;

  const configuredHosts = (process.env.ALLOWED_RECEIPT_HOSTS ?? "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);

  if (configuredHosts.length > 0 && !configuredHosts.includes(parsed.hostname.toLowerCase())) {
    return false;
  }

  const configuredBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim();
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    return false;
  }

  if (decodedPath.includes("..")) return false;
  if (!decodedPath.includes("/justificatifs/")) return false;

  if (configuredBucket) {
    const escapedBucket = configuredBucket.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const bucketPattern = new RegExp(`^/(?:v0/b/${escapedBucket}/o|${escapedBucket})/justificatifs/`);
    if (!bucketPattern.test(decodedPath)) return false;
  }

  return true;
}

export function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first && first.length <= 64) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp && realIp.length <= 64) return realIp;
  return "unknown";
}

type RateLimitBucket = { count: number; resetAt: number };
const rateLimitStore = new Map<string, RateLimitBucket>();
const MAX_STORE_ENTRIES = 10_000;

function pruneExpiredBuckets(now: number) {
  if (rateLimitStore.size < MAX_STORE_ENTRIES) return;
  for (const [key, bucket] of rateLimitStore) {
    if (bucket.resetAt <= now) rateLimitStore.delete(key);
  }
  if (rateLimitStore.size >= MAX_STORE_ENTRIES) {
    const firstKey = rateLimitStore.keys().next().value;
    if (firstKey) rateLimitStore.delete(firstKey);
  }
}

export function checkRateLimit(key: string, limit: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  pruneExpiredBuckets(now);

  const current = rateLimitStore.get(key);
  if (!current || current.resetAt <= now) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (current.count >= limit) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000)) };
  }

  current.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

export function rateLimitResponse(retryAfterSec: number, message = "Trop de tentatives. Réessayez plus tard.") {
  return Response.json(
    { error: message },
    {
      status: 429,
      headers: {
        ...NO_STORE_HEADERS,
        "retry-after": String(retryAfterSec),
      },
    },
  );
}
