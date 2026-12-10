// Drizzle schema for RoadxSolutions.
//
// Ten tables:
//  - quote_requests: carriers who asked for a dispatch quote (Get a Quote form)
//  - contact_messages: general contact-form messages
//  - document_uploads: setup documents carriers uploaded from the Setup
//    Documents Checklist (file bytes live in ctx.blobs under blob_key)
//  - blog_posts: blog posts the owner publishes from the Blog & Guides
//    section (title, category, plain-text content with blank-line paragraphs)
//  - owner_auth_attempts: one row per FAILED owner-passcode attempt, used
//    to slow down repeated wrong guesses (progressive tarpit — see
//    actions.ts); rows are cleared on every successful owner sign-in
//  - owner_credentials: the single row (id 1) holding the owner passcode
//    verifier — a PBKDF2-SHA256 hash with a fresh random salt per
//    credential (see actions.ts). NO credential material lives in source
//    any more; the row is created by rotateOwnerPasscode, and until it
//    exists every owner action refuses to run (fail closed).
//  - rate_limit_events: one row per public write/lookup, keyed by action
//    and caller identifier (submitted email/phone/MC number) plus a
//    global key — the server-side abuse limits in actions.ts. The action
//    context carries no client IP, so these keys are the closest the
//    runtime allows; rows older than a day are pruned on each check.
//  - reviews: visitor-submitted reviews from the "Add a review" form in
//    the Reviews section (name, truck type, 1–5 star rating, text);
//    new reviews start as status 'pending' and only appear publicly once
//    the owner approves them (listReviews filters to 'approved');
//    reviews that were already live before the approval flow stay
//    'approved' (migration 0010)
//  - flat_fee_leads: carriers who claimed the hero's $120 Flat Fee offer
//    via the Claim button's form (name, phone, email, truck type, MC
//    number); read by the owner in the Owner Inbox's Flat Fee tab
//  - driver_applications: drivers who answered the hero's Driver
//    Recruitment banner ("Driving Jobs — $200") via the Apply Now form
//    (name, phone, license type, state); read by the owner in the Owner
//    Inbox's Driving Jobs tab

import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const quoteRequests = sqliteTable("quote_requests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  company: text("company").notNull().default(""),
  phone: text("phone").notNull().default(""),
  email: text("email").notNull(),
  mcNumber: text("mc_number").notNull().default(""),
  truckType: text("truck_type").notNull(),
  truckCount: integer("truck_count").notNull().default(1),
  currentLocation: text("current_location").notNull().default(""),
  preferredLanes: text("preferred_lanes").notNull().default(""),
  message: text("message").notNull().default(""),
  status: text("status", { enum: ["new", "contacted", "closed"] })
    .notNull()
    .default("new"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const documentUploads = sqliteTable("document_uploads", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  phone: text("phone").notNull().default(""),
  email: text("email").notNull(),
  documentType: text("document_type").notNull(),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  fileSize: integer("file_size").notNull().default(0),
  // SHA-256 hex of the stored bytes — abuse tracing / duplicate spotting.
  // (Uploader IP is not available: the action context carries no client IP.)
  fileHash: text("file_hash").notNull().default(""),
  blobKey: text("blob_key").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const blogPosts = sqliteTable("blog_posts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  category: text("category").notNull().default(""),
  content: text("content").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const contactMessages = sqliteTable("contact_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull().default(""),
  subject: text("subject").notNull().default(""),
  message: text("message").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const reviews = sqliteTable("reviews", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  truckType: text("truck_type").notNull().default(""),
  rating: integer("rating").notNull().default(5),
  text: text("text").notNull(),
  status: text("status", { enum: ["pending", "approved", "rejected"] })
    .notNull()
    .default("pending"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const flatFeeLeads = sqliteTable("flat_fee_leads", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  phone: text("phone").notNull().default(""),
  email: text("email").notNull(),
  truckType: text("truck_type").notNull(),
  mcNumber: text("mc_number").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const driverApplications = sqliteTable("driver_applications", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  licenseType: text("license_type").notNull(),
  state: text("state").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const ownerAuthAttempts = sqliteTable("owner_auth_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  attemptedAt: integer("attempted_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const ownerCredentials = sqliteTable("owner_credentials", {
  id: integer("id").primaryKey(),
  verifier: text("verifier").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const rateLimitEvents = sqliteTable("rate_limit_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  action: text("action").notNull(),
  key: text("key").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
