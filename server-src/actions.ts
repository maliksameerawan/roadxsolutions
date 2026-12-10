// Actions for RoadxSolutions — the public dispatching-company website.
//
//  - submitQuote:        saves a carrier's Get a Quote / Get Started request
//  - submitContact:      saves a general contact-form message
//  - uploadDocument:     saves one setup document a carrier uploaded from the
//                        Setup Documents Checklist (bytes in ctx.blobs)
//  - createBlogPost:     owner-only (passcode) publish of a new blog post
//  - listBlogPosts:      published blog posts for the Blog & Guides section
//  - submitDriverApplication / listDriverApplications: Driver Recruitment
//                        ("Driving Jobs — $200") Apply Now form submissions
//  - listQuoteRequests:  owner's view of received quote requests (newest first)
//  - listContactMessages: owner's view of received contact messages
//  - listDocumentUploads: owner's view of uploaded setup documents, with
//                        download URLs (newest first)
//  - submitReview:       saves a visitor review as PENDING — it only goes
//                        public once the owner approves it (approveReview)
//  - listReviews:        approved visitor reviews only
//  - listPendingReviews / approveReview / deleteReview: owner-only (passcode)
//                        review moderation — nothing publishes unreviewed,
//                        and the owner can delete any review
//  - rotateOwnerPasscode: sets/rotates the owner passcode (owner's own
//                        session, or the current passcode). Until it has run
//                        once, every owner action fails closed — the old
//                        passcode was exposed and is burned, see below.

import { defineAction, z, type ActionsModule, type Ctx, type SpaceDb } from "@hatch/space-sdk";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import * as schema from "./schema";

type SpaceDatabase = SpaceDb<typeof schema>;

const TRUCK_TYPES = [
  "Dry Van",
  "Reefer",
  "Flatbed",
  "Step Deck",
  "Power Only",
  "Box Truck",
  "Hotshot",
  "Semi / Other",
] as const;

// Driver's license classes a driver can pick on the Driver Recruitment
// "Apply Now" form (hero banner, "Driving Jobs — $200").
const LICENSE_TYPES = [
  "CDL Class A",
  "CDL Class B",
  "CDL Class C",
  "Non-CDL License",
  "No License Yet",
] as const;

// All 50 US states (full names), for the state picker on the same form.
const US_STATES = [
  "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado",
  "Connecticut", "Delaware", "Florida", "Georgia", "Hawaii", "Idaho",
  "Illinois", "Indiana", "Iowa", "Kansas", "Kentucky", "Louisiana",
  "Maine", "Maryland", "Massachusetts", "Michigan", "Minnesota",
  "Mississippi", "Missouri", "Montana", "Nebraska", "Nevada",
  "New Hampshire", "New Jersey", "New Mexico", "New York",
  "North Carolina", "North Dakota", "Ohio", "Oklahoma", "Oregon",
  "Pennsylvania", "Rhode Island", "South Carolina", "South Dakota",
  "Tennessee", "Texas", "Utah", "Vermont", "Virginia", "Washington",
  "West Virginia", "Wisconsin", "Wyoming",
] as const;

const quoteRow = z.object({
  id: z.number(),
  name: z.string(),
  company: z.string(),
  phone: z.string(),
  email: z.string(),
  mcNumber: z.string(),
  truckType: z.string(),
  truckCount: z.number(),
  currentLocation: z.string(),
  preferredLanes: z.string(),
  message: z.string(),
  status: z.string(),
  createdAt: z.string(),
});

// Owner passcode for owner-only actions: publishing blog posts, reading
// the stored quote requests, contact messages and uploaded documents (which
// contain carrier personal data), and approving/deleting reviews.
// Server-side only — it never ships in the client bundle.
//
// SECURITY (2026-12-10): NO credential material lives in this codebase any
// more. The previous revision kept a salted SHA-256 hash of the passcode in
// source (committed to a public repo, with a fixed public salt) — fast to
// brute-force offline — and an even older snapshot held the passcode itself
// in plaintext. Both are gone: the hash was removed from source, the
// snapshots were redacted, and the verifier now lives ONLY as a row in the
// app database (owner_credentials, id 1), which is git-ignored and never
// published. The verifier is PBKDF2-SHA256, 600,000 iterations, with a
// fresh random 16-byte salt per credential, in the format
//   pbkdf2-sha256$<iterations>$<base64url salt>$<base64url key>
// so an offline guess costs ~a second of hashing per try instead of
// nanoseconds, and two identical passcodes still hash differently.
//
// ROTATION — BLOCKED pending a new passcode from the owner: with the hash
// removed, there is no valid credential until rotateOwnerPasscode runs.
// The old passcode is burned (it was exposed in plaintext + as a public
// hash) and must NOT be re-used. To rotate, the owner supplies a NEW
// passcode (min 12 characters) and the agent calls rotateOwnerPasscode:
// it accepts either the owner's own session (ctx.viewer.isOwner)
// or the current passcode. Until that call succeeds, every owner action
// fails closed with "passcode is not set yet".
const PBKDF2_ITERATIONS = 600_000;
const PBKDF2_SALT_BYTES = 16;
const PBKDF2_KEY_BYTES = 32;
const MIN_OWNER_PASSCODE_LENGTH = 12;

// Brute-force protection for that passcode (reworked 2026-12-10): the
// passcode is the ONLY credential between the public action endpoint and
// carrier personal data (names, phones, emails, and downloads of W-9s and
// voided checks). The old rule — 8 failures inside 15 minutes locked ALL
// owner actions, even for the correct passcode — let any stranger lock the
// owner out. Now wrong guesses are met with a progressive tarpit instead:
// after 8 failures in 15 minutes each further try (right or wrong) waits
// 2s, 4s, 8s, 16s … capped at 30s. The owner with the right passcode
// always gets in (just slower); guessing stays at ~120 tries/hour at
// most, and each try costs a 600k-iteration PBKDF2 on top. A human owner
// mistyping once or twice never comes close.
const OWNER_MAX_FAILED_ATTEMPTS = 8;
const OWNER_LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
const OWNER_TARPIT_MAX_DELAY_MS = 30_000;

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function unb64url(s: string): Uint8Array {
  const norm = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(norm + "=".repeat((4 - (norm.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function derivePasscodeKey(
  passcode: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passcode),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    PBKDF2_KEY_BYTES * 8,
  );
  return new Uint8Array(bits);
}

// Hashes a new passcode with a fresh random salt. The plaintext passcode
// never exists server-side beyond the candidate string being checked.
async function hashOwnerPasscode(passcode: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(PBKDF2_SALT_BYTES));
  const dk = await derivePasscodeKey(passcode, salt, PBKDF2_ITERATIONS);
  return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${b64url(salt)}$${b64url(dk)}`;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

async function passcodeMatchesVerifier(given: string, verifier: string): Promise<boolean> {
  const parts = verifier.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2-sha256") return false;
  const iterations = Number(parts[1] ?? "");
  if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > 2_000_000) return false;
  let salt: Uint8Array;
  let expected: Uint8Array;
  try {
    salt = unb64url(parts[2] ?? "");
    expected = unb64url(parts[3] ?? "");
  } catch {
    return false;
  }
  if (salt.length === 0 || expected.length === 0) return false;
  const dk = await derivePasscodeKey(given, salt, iterations);
  return constantTimeEqual(dk, expected);
}

async function loadOwnerVerifier(db: SpaceDatabase): Promise<string | null> {
  const rows = await db
    .select()
    .from(schema.ownerCredentials)
    .where(eq(schema.ownerCredentials.id, 1))
    .limit(1);
  return rows[0]?.verifier ?? null;
}

async function recentOwnerFailures(db: SpaceDatabase): Promise<number> {
  const windowStart = new Date(Date.now() - OWNER_LOCKOUT_WINDOW_MS);
  const rows = await db
    .select()
    .from(schema.ownerAuthAttempts)
    .where(gte(schema.ownerAuthAttempts.attemptedAt, windowStart));
  return rows.length;
}

// Sleeps the tarpit delay when failures have piled up. Delays the caller
// (right passcode included) instead of locking anyone out.
async function ownerTarpitDelay(db: SpaceDatabase): Promise<void> {
  const failures = await recentOwnerFailures(db);
  if (failures < OWNER_MAX_FAILED_ATTEMPTS) return;
  const delayMs = Math.min(
    OWNER_TARPIT_MAX_DELAY_MS,
    1000 * 2 ** (failures - OWNER_MAX_FAILED_ATTEMPTS + 1),
  );
  await new Promise((resolve) => setTimeout(resolve, delayMs));
}

async function recordOwnerFailure(db: SpaceDatabase): Promise<void> {
  await db.insert(schema.ownerAuthAttempts).values({});
}

async function requireOwnerPasscode(
  ctx: Ctx,
  passcode: string,
  wrongMessage = "Owner passcode required — this information is only available to the site owner.",
) {
  const db = ctx.db<typeof schema>();
  const verifier = await loadOwnerVerifier(db);
  if (!verifier) {
    // Fail closed: no credential is configured (rotation pending), so
    // nothing owner-gated can be opened — not even with the old passcode.
    throw new Error(
      "The owner passcode is not set yet — the site owner has to set a new one before the inbox can be opened.",
    );
  }
  await ownerTarpitDelay(db);
  if (!(await passcodeMatchesVerifier(passcode, verifier))) {
    await recordOwnerFailure(db);
    throw new Error(wrongMessage);
  }
  // Correct passcode: clear the failure slate (also keeps the table tiny).
  await db.delete(schema.ownerAuthAttempts);
}

// ---------- public-write abuse guards (2026-12-10) ----------
//
// The Space action context carries no client IP, request headers or
// environment, so true per-IP rate limiting is NOT possible in this
// runtime — there is nothing server-side to key an IP limit on. The
// limits below are the closest honest substitute: every public write /
// lookup is capped per caller identifier (the email / phone / MC number
// in the submission itself) and globally per action, recorded in
// rate_limit_events. A single identity flooding the forms, or a bot
// hammering one MC number, is stopped; two different people behind one
// NAT are not told apart the way an IP limit would. Honeypot +
// minimum-submit-time (below) covers the naive-bot half of the problem.
const MIN_SUBMIT_MS = 3000;
const FORM_PER_IDENTITY_PER_HOUR = 5;
const FORM_GLOBAL_PER_HOUR = 100;
const LOOKUP_PER_NUMBER_PER_MINUTE = 10;
const LOOKUP_GLOBAL_PER_MINUTE = 120;
const UPLOAD_PER_EMAIL_PER_DAY = 10;
const UPLOAD_GLOBAL_PER_DAY = 100;
const UPLOAD_MAX_BYTES_PER_DAY = 500 * 1024 * 1024;

async function checkRateLimit(
  db: SpaceDatabase,
  action: string,
  key: string,
  max: number,
  windowMs: number,
): Promise<void> {
  const since = new Date(Date.now() - windowMs);
  const rows = await db
    .select()
    .from(schema.rateLimitEvents)
    .where(
      and(
        eq(schema.rateLimitEvents.action, action),
        eq(schema.rateLimitEvents.key, key),
        gte(schema.rateLimitEvents.createdAt, since),
      ),
    );
  if (rows.length >= max) {
    throw new Error("Too many requests — please wait a while and try again.");
  }
  await db.insert(schema.rateLimitEvents).values({ action, key });
  // Opportunistic tidy: drop events older than a day so the table stays tiny.
  await db
    .delete(schema.rateLimitEvents)
    .where(lt(schema.rateLimitEvents.createdAt, new Date(Date.now() - 25 * 60 * 60 * 1000)));
}

function identityKey(kind: string, value: string): string {
  const clean = value.trim().toLowerCase().replace(/\s+/g, "");
  return `${kind}:${clean || "unknown"}`;
}

// Honeypot + minimum-submit-time, shared by every public form. The client
// sends `website` (a field humans never see — bots fill it in) and
// `formStartedAt` (ms epoch when the form first appeared). A filled
// honeypot returns false: the handler then answers success WITHOUT
// storing anything, so the bot cannot tell it was caught. A submit
// faster than a human can fill the form is rejected with a retryable
// error (retrying later passes, because the start time does not move).
const botGuardFields = {
  website: z.string().max(200).default(""),
  formStartedAt: z.number().int().min(0).optional(),
};
type BotGuard = { website?: string; formStartedAt?: number };

function botGuardPassed(guard: BotGuard): boolean {
  if (guard.website && guard.website.trim() !== "") return false;
  if (guard.formStartedAt !== undefined) {
    const elapsed = Date.now() - guard.formStartedAt;
    if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed > 24 * 60 * 60 * 1000) {
      throw new Error("That form data looks stale — please reload the page and send it again.");
    }
    if (elapsed < MIN_SUBMIT_MS) {
      throw new Error("That went through too fast — please check the form and send it again.");
    }
  }
  return true;
}

const blogPostRow = z.object({
  id: z.number(),
  title: z.string(),
  category: z.string(),
  content: z.string(),
  createdAt: z.string(),
});

const reviewRow = z.object({
  id: z.number(),
  name: z.string(),
  truckType: z.string(),
  rating: z.number(),
  text: z.string(),
  createdAt: z.string(),
});

const pendingReviewRow = reviewRow.extend({ status: z.string() });


const driverApplicationRow = z.object({
  id: z.number(),
  name: z.string(),
  phone: z.string(),
  licenseType: z.string(),
  state: z.string(),
  createdAt: z.string(),
});

const flatFeeLeadRow = z.object({
  id: z.number(),
  name: z.string(),
  phone: z.string(),
  email: z.string(),
  truckType: z.string(),
  mcNumber: z.string(),
  createdAt: z.string(),
});

const contactRow = z.object({
  id: z.number(),
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  subject: z.string(),
  message: z.string(),
  createdAt: z.string(),
});

const DOCUMENT_TYPES = [
  "MC Authority Letter",
  "Certificate of Insurance (COI)",
  "W-9 Form",
  "Notice of Assignment (if factoring)",
  "Voided check (if no factoring company)",
] as const;

// 10 MB decoded-file cap; base64 inflates by ~4/3, so the encoded cap is a
// little above 10 MB worth of base64 characters.
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_BASE64_CHARS = 14_000_000;

const documentRow = z.object({
  id: z.number(),
  name: z.string(),
  phone: z.string(),
  email: z.string(),
  documentType: z.string(),
  fileName: z.string(),
  mimeType: z.string(),
  fileSize: z.number(),
  downloadUrl: z.string(),
  createdAt: z.string(),
});

// Sniffs the real file type from the leading bytes so a renamed file can't
// pass itself off as a PDF/JPG/PNG it isn't.
function sniffMimeType(bytes: Uint8Array): string | null {
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46
  ) {
    return "application/pdf";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  return null;
}

const carrierResult = z.object({
  legalName: z.string(),
  dbaName: z.string(),
  physicalAddress: z.string(),
  usdotStatus: z.string(),
  authorityStatus: z.string(),
  entityType: z.string(),
  powerUnits: z.string(),
  drivers: z.string(),
  mcNumber: z.string(),
  mcs150Date: z.string(),
});

const LABEL_RE = /^[A-Z][A-Za-z0-9 ()/&'.-]{1,45}:$/;

function saferParts(text: string, label: string): string[] {
  const i = text.indexOf(label);
  if (i < 0) return [];
  return text
    .slice(i + label.length)
    .split("|")
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length > 0);
}

function saferField(text: string, label: string): string {
  const first = saferParts(text, label)[0] ?? "";
  // An empty value means the next thing after the label is another label.
  return LABEL_RE.test(first) ? "" : first;
}

function saferAuthority(text: string): string {
  const parts = saferParts(text, "Operating Authority Status:");
  const first = parts[0] ?? "";
  if (!first) return "";
  // SAFER renders e.g. "AUTHORIZED FOR:" + "Motor Carrier of Property ..."
  if (first.endsWith(":") && parts[1] && !LABEL_RE.test(parts[1])) {
    return `${first} ${parts[1]}`;
  }
  return LABEL_RE.test(first) ? "" : first;
}

function saferAddress(text: string): string {
  const parts = saferParts(text, "Physical Address:");
  const kept: string[] = [];
  for (const p of parts) {
    if (LABEL_RE.test(p) || kept.length >= 3) break;
    kept.push(p);
  }
  return kept.join(", ");
}

export const Actions = {
  lookupCarrier: defineAction({
    description:
      "Free instant carrier check: looks up a carrier by MC or USDOT number in the official FMCSA SAFER database and returns its legal name, authority and USDOT status.",
    request: z.object({
      queryType: z.enum(["MC", "USDOT"]),
      number: z.string().trim().regex(/^\d{5,8}$/, "Enter a valid MC or USDOT number (digits only)."),
    }),
    response: z.object({
      status: z.enum(["found", "not_found", "unavailable"]),
      carrier: carrierResult.nullable(),
      saferUrl: z.string(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // 10 lookups/minute per MC/USDOT number, 120/minute overall — the
      // FMCSA endpoint is free to hammer without this.
      await checkRateLimit(db, "lookupCarrier", identityKey(`${args.queryType}-number`, args.number), LOOKUP_PER_NUMBER_PER_MINUTE, 60 * 1000);
      await checkRateLimit(db, "lookupCarrier", "global", LOOKUP_GLOBAL_PER_MINUTE, 60 * 1000);
      const param = args.queryType === "MC" ? "MC_MX" : "US_DOT";
      const url = `https://safer.fmcsa.dot.gov/query.asp?searchtype=ANY&query_type=queryCarrierSnapshot&query_param=${param}&query_string=${args.number}`;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        const res = await fetch(url, {
          signal: controller.signal,
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
            Accept: "text/html",
          },
        });
        clearTimeout(timer);
        if (!res.ok) return { status: "unavailable" as const, carrier: null, saferUrl: url };
        const raw = await res.text();
        if (/no records found|record not found|not found in the safer/i.test(raw)) {
          return { status: "not_found" as const, carrier: null, saferUrl: url };
        }
        const text = raw
          .replace(/<script[\s\S]*?<\/script>/gi, " ")
          .replace(/<style[\s\S]*?<\/style>/gi, " ")
          .replace(/<[^>]+>/g, "|")
          .replace(/&nbsp;/gi, " ")
          .replace(/&amp;/gi, "&");
        const legalName = saferField(text, "Legal Name:");
        if (!legalName) {
          return { status: "not_found" as const, carrier: null, saferUrl: url };
        }
        const carrier: z.infer<typeof carrierResult> = {
          legalName,
          dbaName: saferField(text, "DBA Name:"),
          physicalAddress: saferAddress(text),
          usdotStatus: saferField(text, "USDOT Status:"),
          authorityStatus: saferAuthority(text),
          entityType: saferField(text, "Entity Type:"),
          powerUnits: saferField(text, "Power Units:"),
          drivers: saferField(text, "Drivers:"),
          mcNumber: saferField(text, "MC/MX/FF Number(s):"),
          mcs150Date: saferField(text, "MCS-150 Form Date:"),
        };
        return { status: "found" as const, carrier, saferUrl: url };
      } catch {
        return { status: "unavailable" as const, carrier: null, saferUrl: url };
      }
    },
  }),

  submitQuote: defineAction({
    description:
      "Saves a carrier's quote request from the RoadxSolutions Get a Quote form and returns its reference id.",
    request: z.object({
      name: z.string().trim().min(1).max(120),
      company: z.string().trim().max(160).default(""),
      phone: z.string().trim().max(40).default(""),
      email: z.string().trim().email().max(160),
      mcNumber: z.string().trim().max(30).default(""),
      truckType: z.enum(TRUCK_TYPES),
      truckCount: z.number().int().min(1).max(500).default(1),
      currentLocation: z.string().trim().max(120).default(""),
      preferredLanes: z.string().trim().max(200).default(""),
      message: z.string().trim().max(1000).default(""),
      ...botGuardFields,
    }),
    response: z.object({ id: z.number(), ok: z.literal(true) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // Honeypot filled = bot: answer success, store nothing.
      if (!botGuardPassed(args)) return { id: 0, ok: true as const };
      await checkRateLimit(db, "submitQuote", identityKey("email", args.email), FORM_PER_IDENTITY_PER_HOUR, 60 * 60 * 1000);
      await checkRateLimit(db, "submitQuote", "global", FORM_GLOBAL_PER_HOUR, 60 * 60 * 1000);
      const result = await db
        .insert(schema.quoteRequests)
        .values({
          name: args.name,
          company: args.company,
          phone: args.phone,
          email: args.email,
          mcNumber: args.mcNumber,
          truckType: args.truckType,
          truckCount: args.truckCount,
          currentLocation: args.currentLocation,
          preferredLanes: args.preferredLanes,
          message: args.message,
        })
        .returning({ id: schema.quoteRequests.id });
      const inserted = result[0];
      if (!inserted) throw new Error("submitQuote: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id, ok: true as const };
    },
  }),

  submitContact: defineAction({
    description:
      "Saves a general contact-form message for RoadxSolutions and returns its id.",
    request: z.object({
      name: z.string().trim().min(1).max(120),
      email: z.string().trim().email().max(160),
      phone: z.string().trim().max(40).default(""),
      subject: z.string().trim().max(160).default(""),
      message: z.string().trim().min(1).max(2000),
      ...botGuardFields,
    }),
    response: z.object({ id: z.number(), ok: z.literal(true) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (!botGuardPassed(args)) return { id: 0, ok: true as const };
      await checkRateLimit(db, "submitContact", identityKey("email", args.email), FORM_PER_IDENTITY_PER_HOUR, 60 * 60 * 1000);
      await checkRateLimit(db, "submitContact", "global", FORM_GLOBAL_PER_HOUR, 60 * 60 * 1000);
      const result = await db
        .insert(schema.contactMessages)
        .values({
          name: args.name,
          email: args.email,
          phone: args.phone,
          subject: args.subject,
          message: args.message,
        })
        .returning({ id: schema.contactMessages.id });
      const inserted = result[0];
      if (!inserted) throw new Error("submitContact: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id, ok: true as const };
    },
  }),

  uploadDocument: defineAction({
    description:
      "Saves one setup document (PDF, JPG or PNG, up to 10 MB) uploaded by a carrier from the Setup Documents Checklist; the file bytes are stored as a private blob and the metadata as a row the owner can list and download. Capped at 10 uploads/day per email and 100/day overall, with the uploader's email and the file's SHA-256 recorded on the row. No CAPTCHA: none is connected to this site, so caps + honeypot + minimum-submit-time carry the abuse protection instead — the setup flow itself is unchanged for genuine carriers.",
    request: z.object({
      name: z.string().trim().min(1).max(120),
      phone: z.string().trim().max(40).default(""),
      email: z.string().trim().email().max(160),
      documentType: z.enum(DOCUMENT_TYPES),
      fileName: z.string().trim().min(1).max(200),
      dataBase64: z.string().min(1).max(MAX_BASE64_CHARS),
      ...botGuardFields,
    }),
    response: z.object({ id: z.number(), ok: z.literal(true) }),
    async handler(ctx, args) {
      if (!botGuardPassed(args)) return { id: 0, ok: true as const };
      const db = ctx.db<typeof schema>();
      await checkRateLimit(db, "uploadDocument", identityKey("email", args.email), UPLOAD_PER_EMAIL_PER_DAY, 24 * 60 * 60 * 1000);
      await checkRateLimit(db, "uploadDocument", "global", UPLOAD_GLOBAL_PER_DAY, 24 * 60 * 60 * 1000);
      // Cap how much can be stored in a day, whatever the count says.
      const dayStart = new Date();
      dayStart.setUTCHours(0, 0, 0, 0);
      const todays = await db
        .select()
        .from(schema.documentUploads)
        .where(gte(schema.documentUploads.createdAt, dayStart));
      const storedToday = todays.reduce((sum, r) => sum + (r.fileSize || 0), 0);
      const bytes = Buffer.from(args.dataBase64, "base64");
      if (storedToday + bytes.length > UPLOAD_MAX_BYTES_PER_DAY) {
        throw new Error("Today's upload limit has been reached — please send the documents on WhatsApp instead, or try again tomorrow.");
      }
      if (bytes.length === 0) {
        throw new Error("That file came through empty — please pick the file again and retry.");
      }
      if (bytes.length > MAX_FILE_BYTES) {
        throw new Error("That file is larger than 10 MB — please upload a smaller scan or photo.");
      }
      const mimeType = sniffMimeType(bytes);
      if (!mimeType) {
        throw new Error("Only PDF, JPG or PNG files are accepted — please convert the file and try again.");
      }
      // SHA-256 of the bytes, for abuse tracing and duplicate spotting.
      const fileHash = Array.from(
        new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("");
      const safeName = args.fileName.replace(/[^A-Za-z0-9._-]+/g, "_").slice(-120) || "document";
      const blobKey = `setup-documents/${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${safeName}`;
      // Blobs are private unless public:true is passed; say so explicitly.
      await ctx.blobs.put(blobKey, bytes, { contentType: mimeType, public: false });
      const result = await db
        .insert(schema.documentUploads)
        .values({
          name: args.name,
          phone: args.phone,
          email: args.email,
          documentType: args.documentType,
          fileName: args.fileName,
          mimeType,
          fileSize: bytes.length,
          fileHash,
          blobKey,
        })
        .returning({ id: schema.documentUploads.id });
      const inserted = result[0];
      if (!inserted) throw new Error("uploadDocument: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id, ok: true as const };
    },
  }),

  createBlogPost: defineAction({
    description:
      "Publishes a new blog post (title, category, content) to the website's Blog & Guides section. Owner-only: the request must carry the owner passcode.",
    request: z.object({
      title: z.string().trim().min(1, "Give the post a title.").max(160),
      category: z.string().trim().max(60).default(""),
      content: z.string().trim().min(1, "Write the post content first.").max(20000),
      passcode: z.string().max(100),
    }),
    response: z.object({ id: z.number(), ok: z.literal(true) }),
    async handler(ctx, args) {
      await requireOwnerPasscode(ctx, args.passcode, "That owner passcode isn't right — the post was not published.");
      const db = ctx.db<typeof schema>();
      const result = await db
        .insert(schema.blogPosts)
        .values({
          title: args.title,
          category: args.category,
          content: args.content,
        })
        .returning({ id: schema.blogPosts.id });
      const inserted = result[0];
      if (!inserted) throw new Error("createBlogPost: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id, ok: true as const };
    },
  }),

  listBlogPosts: defineAction({
    description:
      "Lists published blog posts for the website's Blog & Guides section, newest first.",
    request: z.object({
      limit: z.number().int().positive().max(100).default(50),
    }),
    response: z.object({ posts: z.array(blogPostRow) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.blogPosts)
        .orderBy(desc(schema.blogPosts.id))
        .limit(args.limit);
      return {
        posts: rows.map((r) => ({
          id: r.id,
          title: r.title,
          category: r.category,
          content: r.content,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),

  submitReview: defineAction({
    description:
      "Saves a visitor-submitted review (name, truck type, 1–5 star rating, text) from the Reviews section's Add a Review form as PENDING — it only appears on the site once the owner approves it.",
    request: z.object({
      name: z.string().trim().min(1, "Please add your name.").max(80),
      truckType: z.enum(TRUCK_TYPES).default("Semi / Other"),
      rating: z.number().int().min(1).max(5).default(5),
      text: z.string().trim().min(1, "Please write your review.").max(1000),
      ...botGuardFields,
    }),
    response: z.object({ id: z.number(), ok: z.literal(true) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (!botGuardPassed(args)) return { id: 0, ok: true as const };
      await checkRateLimit(db, "submitReview", identityKey("name", args.name), FORM_PER_IDENTITY_PER_HOUR, 60 * 60 * 1000);
      await checkRateLimit(db, "submitReview", "global", FORM_GLOBAL_PER_HOUR, 60 * 60 * 1000);
      const result = await db
        .insert(schema.reviews)
        .values({
          name: args.name,
          truckType: args.truckType,
          rating: args.rating,
          text: args.text,
          status: "pending",
        })
        .returning({ id: schema.reviews.id });
      const inserted = result[0];
      if (!inserted) throw new Error("submitReview: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id, ok: true as const };
    },
  }),

  listReviews: defineAction({
    description:
      "Lists APPROVED visitor-submitted reviews for the website's Reviews section, newest first. Reviews still waiting for owner approval never appear here.",
    request: z.object({
      limit: z.number().int().positive().max(100).default(100),
    }),
    response: z.object({ reviews: z.array(reviewRow) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.reviews)
        .where(eq(schema.reviews.status, "approved"))
        .orderBy(desc(schema.reviews.id))
        .limit(args.limit);
      return {
        reviews: rows.map((r) => ({
          id: r.id,
          name: r.name,
          truckType: r.truckType,
          rating: r.rating,
          text: r.text,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),

  submitFlatFeeLead: defineAction({
    description:
      "Saves a carrier's $120 Flat Fee claim from the hero claim form (name, phone, email, truck type, MC number) for the owner's Flat Fee inbox tab.",
    request: z.object({
      name: z.string().trim().min(1, "Please add your name.").max(120),
      phone: z.string().trim().min(1, "Please add your phone number.").max(40),
      email: z.string().trim().email("Please add a valid email address.").max(160),
      truckType: z.enum(TRUCK_TYPES),
      mcNumber: z.string().trim().max(30).default(""),
      ...botGuardFields,
    }),
    response: z.object({ id: z.number(), ok: z.literal(true) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (!botGuardPassed(args)) return { id: 0, ok: true as const };
      await checkRateLimit(db, "submitFlatFeeLead", identityKey("email", args.email), FORM_PER_IDENTITY_PER_HOUR, 60 * 60 * 1000);
      await checkRateLimit(db, "submitFlatFeeLead", "global", FORM_GLOBAL_PER_HOUR, 60 * 60 * 1000);
      const result = await db
        .insert(schema.flatFeeLeads)
        .values({
          name: args.name,
          phone: args.phone,
          email: args.email,
          truckType: args.truckType,
          mcNumber: args.mcNumber,
        })
        .returning({ id: schema.flatFeeLeads.id });
      const inserted = result[0];
      if (!inserted) throw new Error("submitFlatFeeLead: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id, ok: true as const };
    },
  }),

  listFlatFeeLeads: defineAction({
    description:
      "Owner-only (passcode required): lists $120 Flat Fee claims received through the hero claim form, newest first, for the owner to follow up.",
    request: z.object({
      limit: z.number().int().positive().max(100).default(50),
      passcode: z.string().max(100),
    }),
    response: z.object({ leads: z.array(flatFeeLeadRow) }),
    async handler(ctx, args) {
      await requireOwnerPasscode(ctx, args.passcode);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.flatFeeLeads)
        .orderBy(desc(schema.flatFeeLeads.id))
        .limit(args.limit);
      return {
        leads: rows.map((r) => ({
          id: r.id,
          name: r.name,
          phone: r.phone,
          email: r.email,
          truckType: r.truckType,
          mcNumber: r.mcNumber,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),

  submitDriverApplication: defineAction({
    description:
      "Saves a driver's Driver Recruitment application from the hero banner's Apply Now form (name, phone, license type, state) for the owner's Driving Jobs inbox tab.",
    request: z.object({
      name: z.string().trim().min(1, "Please add your name.").max(120),
      phone: z.string().trim().min(1, "Please add your phone number.").max(40),
      licenseType: z.enum(LICENSE_TYPES),
      state: z.enum(US_STATES),
      ...botGuardFields,
    }),
    response: z.object({ id: z.number(), ok: z.literal(true) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (!botGuardPassed(args)) return { id: 0, ok: true as const };
      await checkRateLimit(db, "submitDriverApplication", identityKey("phone", args.phone), FORM_PER_IDENTITY_PER_HOUR, 60 * 60 * 1000);
      await checkRateLimit(db, "submitDriverApplication", "global", FORM_GLOBAL_PER_HOUR, 60 * 60 * 1000);
      const result = await db
        .insert(schema.driverApplications)
        .values({
          name: args.name,
          phone: args.phone,
          licenseType: args.licenseType,
          state: args.state,
        })
        .returning({ id: schema.driverApplications.id });
      const inserted = result[0];
      if (!inserted) throw new Error("submitDriverApplication: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id, ok: true as const };
    },
  }),

  listDriverApplications: defineAction({
    description:
      "Owner-only (passcode required): lists Driver Recruitment applications received through the hero banner's Apply Now form, newest first, for the owner to follow up.",
    request: z.object({
      limit: z.number().int().positive().max(100).default(50),
      passcode: z.string().max(100),
    }),
    response: z.object({ applications: z.array(driverApplicationRow) }),
    async handler(ctx, args) {
      await requireOwnerPasscode(ctx, args.passcode);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.driverApplications)
        .orderBy(desc(schema.driverApplications.id))
        .limit(args.limit);
      return {
        applications: rows.map((r) => ({
          id: r.id,
          name: r.name,
          phone: r.phone,
          licenseType: r.licenseType,
          state: r.state,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),

  listDocumentUploads: defineAction({
    description:
      "Owner-only (passcode required): lists setup documents carriers uploaded through the website, newest first, each with a download URL, for the owner to review.",
    request: z.object({
      limit: z.number().int().positive().max(100).default(50),
      passcode: z.string().max(100),
    }),
    response: z.object({ documents: z.array(documentRow) }),
    async handler(ctx, args) {
      await requireOwnerPasscode(ctx, args.passcode);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.documentUploads)
        .orderBy(desc(schema.documentUploads.id))
        .limit(args.limit);
      const documents = await Promise.all(
        rows.map(async (r) => ({
          id: r.id,
          name: r.name,
          phone: r.phone,
          email: r.email,
          documentType: r.documentType,
          fileName: r.fileName,
          mimeType: r.mimeType,
          fileSize: r.fileSize,
          // Short-lived download URL (5 minutes): a copied link stops
          // working almost immediately, and blobs are private by default.
          downloadUrl: await ctx.blobs.getUrl(r.blobKey, { expiresInSeconds: 300 }),
          createdAt: r.createdAt.toISOString(),
        })),
      );
      return { documents };
    },
  }),

  listQuoteRequests: defineAction({
    description:
      "Owner-only (passcode required): lists quote requests received through the website, newest first, for the owner to follow up.",
    request: z.object({
      limit: z.number().int().positive().max(100).default(50),
      passcode: z.string().max(100),
    }),
    response: z.object({ requests: z.array(quoteRow) }),
    async handler(ctx, args) {
      await requireOwnerPasscode(ctx, args.passcode);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.quoteRequests)
        .orderBy(desc(schema.quoteRequests.id))
        .limit(args.limit);
      return {
        requests: rows.map((r) => ({
          id: r.id,
          name: r.name,
          company: r.company,
          phone: r.phone,
          email: r.email,
          mcNumber: r.mcNumber,
          truckType: r.truckType,
          truckCount: r.truckCount,
          currentLocation: r.currentLocation,
          preferredLanes: r.preferredLanes,
          message: r.message,
          status: r.status,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),

  listContactMessages: defineAction({
    description:
      "Owner-only (passcode required): lists contact-form messages received through the website, newest first, for the owner to follow up.",
    request: z.object({
      limit: z.number().int().positive().max(100).default(50),
      passcode: z.string().max(100),
    }),
    response: z.object({ messages: z.array(contactRow) }),
    async handler(ctx, args) {
      await requireOwnerPasscode(ctx, args.passcode);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.contactMessages)
        .orderBy(desc(schema.contactMessages.id))
        .limit(args.limit);
      return {
        messages: rows.map((r) => ({
          id: r.id,
          name: r.name,
          email: r.email,
          phone: r.phone,
          subject: r.subject,
          message: r.message,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),

  rotateOwnerPasscode: defineAction({
    description:
      "Sets or rotates the owner passcode. Accepts either the owner's own session (viewer.isOwner) or the current passcode — the owner-session path is how the passcode is set the first time, when no verifier exists yet. The new passcode must be at least 12 characters and different from the current one; it is stored only as a PBKDF2-SHA256 verifier with a fresh random salt (see the top of this file). A failed try with the current passcode counts toward the tarpit like any wrong owner attempt.",
    request: z.object({
      currentPasscode: z.string().max(100).default(""),
      newPasscode: z.string().min(MIN_OWNER_PASSCODE_LENGTH, "Pick a new passcode at least 12 characters long.").max(100),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const verifier = await loadOwnerVerifier(db);
      const isOwnerSession = ctx.viewer?.isOwner === true;
      let authorized = isOwnerSession;
      if (!authorized && verifier) {
        await ownerTarpitDelay(db);
        authorized = await passcodeMatchesVerifier(args.currentPasscode, verifier);
        if (!authorized) await recordOwnerFailure(db);
      }
      if (!authorized) {
        throw new Error("That can't be changed from here — the current owner passcode (or the owner's own session) is required.");
      }
      // Enforced here as well as in the request schema: handlers must not
      // trust that validation ran upstream.
      if (args.newPasscode.length < MIN_OWNER_PASSCODE_LENGTH) {
        throw new Error("Pick a new passcode at least 12 characters long.");
      }
      if (verifier && args.newPasscode === args.currentPasscode) {
        throw new Error("The new passcode has to be different from the current one.");
      }
      const next = await hashOwnerPasscode(args.newPasscode);
      const existing = await db
        .select()
        .from(schema.ownerCredentials)
        .where(eq(schema.ownerCredentials.id, 1))
        .limit(1);
      if (existing.length > 0) {
        await db
          .update(schema.ownerCredentials)
          .set({ verifier: next, updatedAt: new Date() })
          .where(eq(schema.ownerCredentials.id, 1));
      } else {
        await db.insert(schema.ownerCredentials).values({ id: 1, verifier: next, updatedAt: new Date() });
      }
      await db.delete(schema.ownerAuthAttempts);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  listPendingReviews: defineAction({
    description:
      "Owner-only (passcode required): lists visitor reviews still waiting for approval, newest first, for the owner to approve or delete.",
    request: z.object({
      limit: z.number().int().positive().max(100).default(50),
      passcode: z.string().max(100),
    }),
    response: z.object({ reviews: z.array(pendingReviewRow) }),
    async handler(ctx, args) {
      await requireOwnerPasscode(ctx, args.passcode);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.reviews)
        .where(eq(schema.reviews.status, "pending"))
        .orderBy(desc(schema.reviews.id))
        .limit(args.limit);
      return {
        reviews: rows.map((r) => ({
          id: r.id,
          name: r.name,
          truckType: r.truckType,
          rating: r.rating,
          text: r.text,
          status: r.status,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),

  approveReview: defineAction({
    description:
      "Owner-only (passcode required): approves one pending visitor review so it appears in the public Reviews section.",
    request: z.object({
      id: z.number().int().positive(),
      passcode: z.string().max(100),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args) {
      await requireOwnerPasscode(ctx, args.passcode);
      const db = ctx.db<typeof schema>();
      const updated = await db
        .update(schema.reviews)
        .set({ status: "approved" })
        .where(eq(schema.reviews.id, args.id))
        .returning({ id: schema.reviews.id });
      if (updated.length === 0) throw new Error("That review is gone already — refresh the inbox and try again.");
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  deleteReview: defineAction({
    description:
      "Owner-only (passcode required): permanently deletes one visitor review (pending or approved) from the site.",
    request: z.object({
      id: z.number().int().positive(),
      passcode: z.string().max(100),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args) {
      await requireOwnerPasscode(ctx, args.passcode);
      const db = ctx.db<typeof schema>();
      const deleted = await db
        .delete(schema.reviews)
        .where(eq(schema.reviews.id, args.id))
        .returning({ id: schema.reviews.id });
      if (deleted.length === 0) throw new Error("That review is gone already — refresh the inbox and try again.");
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),
} satisfies ActionsModule;
