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

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { desc, gte } from "drizzle-orm";
import * as schema from "./schema";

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

// Owner passcode for owner-only actions: publishing blog posts and reading
// the stored quote requests, contact messages and uploaded documents (which
// contain carrier personal data). Server-side only — it never ships in the
// client bundle. Those actions reject any call whose passcode does not match.
//
// The passcode itself is NOT stored anywhere in this codebase (security
// review, 2026-11-27): only a salted SHA-256 hash of it lives here, so
// reading the source no longer hands anyone a working credential. The
// hash below is SHA-256 of `${OWNER_PASSCODE_SALT}:${passcode}`; the
// owner's passcode is unchanged — they keep typing exactly what they
// always typed. To rotate the passcode, replace this hash with the hash
// of the new one (same salt prefix).
const OWNER_PASSCODE_SALT = "roadxsolutions-owner-v1";
const OWNER_PASSCODE_SHA256 =
  "241c1e349d71dc17aaf652d2dee78dfbb124e875e7eb5ef111d73f4b66398a68";

// Brute-force protection for that passcode (security review, 2026-11-24):
// the passcode is the ONLY credential between the public action endpoint
// and carrier personal data (names, phones, emails, and downloads of W-9s
// and voided checks), and nothing stopped an attacker from guessing it
// unlimited times. Now every failed attempt is recorded; 8 failures
// inside 15 minutes lock ALL owner actions — even for the correct
// passcode — until the window passes, and a successful sign-in clears
// the slate. A human owner mistyping once or twice never comes close.
const OWNER_MAX_FAILED_ATTEMPTS = 8;
const OWNER_LOCKOUT_WINDOW_MS = 15 * 60 * 1000;

// Hashes the candidate and compares the digests in constant time, so
// response timing can't be used to guess the passcode character by
// character. The plaintext passcode never exists server-side beyond the
// candidate string in the request being checked.
async function passcodeMatches(given: string): Promise<boolean> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${OWNER_PASSCODE_SALT}:${given}`),
  );
  const hex = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  if (hex.length !== OWNER_PASSCODE_SHA256.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) {
    diff |= hex.charCodeAt(i) ^ OWNER_PASSCODE_SHA256.charCodeAt(i);
  }
  return diff === 0;
}

async function requireOwnerPasscode(
  ctx: Ctx,
  passcode: string,
  wrongMessage = "Owner passcode required — this information is only available to the site owner.",
) {
  const db = ctx.db<typeof schema>();
  const windowStart = new Date(Date.now() - OWNER_LOCKOUT_WINDOW_MS);
  const recentFailures = await db
    .select()
    .from(schema.ownerAuthAttempts)
    .where(gte(schema.ownerAuthAttempts.attemptedAt, windowStart));
  if (recentFailures.length >= OWNER_MAX_FAILED_ATTEMPTS) {
    throw new Error(
      "Too many wrong passcode tries — owner access is locked for up to 15 minutes. Please wait and try again.",
    );
  }
  if (!(await passcodeMatches(passcode))) {
    await db.insert(schema.ownerAuthAttempts).values({});
    throw new Error(wrongMessage);
  }
  // Correct passcode: clear the failure slate (also keeps the table tiny).
  await db.delete(schema.ownerAuthAttempts);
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
    async handler(_ctx, args) {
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
    }),
    response: z.object({ id: z.number(), ok: z.literal(true) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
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
    }),
    response: z.object({ id: z.number(), ok: z.literal(true) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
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
      "Saves one setup document (PDF, JPG or PNG, up to 10 MB) uploaded by a carrier from the Setup Documents Checklist; the file bytes are stored as a blob and the metadata as a row the owner can list and download.",
    request: z.object({
      name: z.string().trim().min(1).max(120),
      phone: z.string().trim().max(40).default(""),
      email: z.string().trim().email().max(160),
      documentType: z.enum(DOCUMENT_TYPES),
      fileName: z.string().trim().min(1).max(200),
      dataBase64: z.string().min(1).max(MAX_BASE64_CHARS),
    }),
    response: z.object({ id: z.number(), ok: z.literal(true) }),
    async handler(ctx, args) {
      const bytes = Buffer.from(args.dataBase64, "base64");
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
      const safeName = args.fileName.replace(/[^A-Za-z0-9._-]+/g, "_").slice(-120) || "document";
      const blobKey = `setup-documents/${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${safeName}`;
      await ctx.blobs.put(blobKey, bytes, { contentType: mimeType });
      const db = ctx.db<typeof schema>();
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
      "Saves a visitor-submitted review (name, truck type, 1–5 star rating, text) from the Reviews section's Add a Review form; it appears on the site right away.",
    request: z.object({
      name: z.string().trim().min(1, "Please add your name.").max(80),
      truckType: z.enum(TRUCK_TYPES).default("Semi / Other"),
      rating: z.number().int().min(1).max(5).default(5),
      text: z.string().trim().min(1, "Please write your review.").max(1000),
    }),
    response: z.object({ id: z.number(), ok: z.literal(true) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const result = await db
        .insert(schema.reviews)
        .values({
          name: args.name,
          truckType: args.truckType,
          rating: args.rating,
          text: args.text,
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
      "Lists visitor-submitted reviews for the website's Reviews section, newest first.",
    request: z.object({
      limit: z.number().int().positive().max(100).default(100),
    }),
    response: z.object({ reviews: z.array(reviewRow) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.reviews)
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
    }),
    response: z.object({ id: z.number(), ok: z.literal(true) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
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
    }),
    response: z.object({ id: z.number(), ok: z.literal(true) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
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
          downloadUrl: await ctx.blobs.getUrl(r.blobKey),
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
} satisfies ActionsModule;
