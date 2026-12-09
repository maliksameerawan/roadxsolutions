// Drizzle schema for RoadxSolutions.
//
// Seven tables:
//  - quote_requests: carriers who asked for a dispatch quote (Get a Quote form)
//  - contact_messages: general contact-form messages
//  - document_uploads: setup documents carriers uploaded from the Setup
//    Documents Checklist (file bytes live in ctx.blobs under blob_key)
//  - blog_posts: blog posts the owner publishes from the Blog & Guides
//    section (title, category, plain-text content with blank-line paragraphs)
//  - owner_auth_attempts: one row per FAILED owner-passcode attempt, used
//    to lock owner access after repeated wrong guesses (brute-force
//    protection for the passcode that guards carrier personal data);
//    rows are cleared on every successful owner sign-in
//  - reviews: visitor-submitted reviews from the "Add a review" form in
//    the Reviews section (name, truck type, 1–5 star rating, text);
//    public — listed on the site next to the built-in carrier reviews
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
