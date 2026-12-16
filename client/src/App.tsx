import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fileToBase64 } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { ErrorBoundary } from "./ErrorBoundary";
// The 3D truck viewer is imported STATICALLY, on purpose: it used to
// load through React.lazy + a dynamic import(), and in the
// webview's private rendering that dynamic import can fail to resolve
// — the Suspense fallback (an empty navy stage) then stayed on screen
// forever and the truck "never showed", even though the same build
// rendered fine in a desktop browser. Three.js now ships in the main
// bundle, which is known to load on the owner's device because the
// rest of the site renders. The viewer still cannot blank the page:
// it is wrapped in an error boundary whose fallback is the empty navy
// stage. There is no photograph fallback — the owner asked for the
// real photo to be removed completely, so the top shows only the 3D
// truck (the model file itself was slimmed down — smaller plain-JPEG
// textures, no transmission shaders — so WebGL has the least possible
// work to do in weak webviews).
import { Truck3DViewer, TruckStageEmpty } from "./Truck3D";
import { AnimatedHeadingText, GiantWord, ScrollJourney } from "./ScrollStory";

import heroImg from "./assets/hero.webp";
import truckGlbUrl from "./assets/semi-truck-black.glb";
import emblemImg from "./assets/emblem.png";
import aboutImg from "./assets/about.webp";
import powerOnlyImg from "./assets/power-only-uniform.webp";
import dryVanImg from "./assets/dry-van-uniform.webp";
import reeferImg from "./assets/reefer-uniform.webp";
import flatbedImg from "./assets/flatbed-uniform.webp";
import stepDeckImg from "./assets/step-deck-uniform.webp";
import boxTruckImg from "./assets/box-truck-uniform.webp";
import hotshotImg from "./assets/hotshot-uniform.webp";

const FIELDS = actionFields<typeof Actions>();

// Bot guard shared by every public form (security fix, 2026-12-10): a
// honeypot field bots fill in and humans never see, plus the moment the
// form first appeared — the server rejects instant submits. `reset()`
// re-arms the timer when a modal form opens (mount time would be page
// load otherwise). The server also rate-limits per submitted email /
// phone, because the action context carries no client IP to limit on.
function useBotGuard() {
  const startedAtRef = useRef(Date.now());
  const [honeypot, setHoneypot] = useState("");
  return {
    fields: { website: honeypot, formStartedAt: startedAtRef.current },
    reset: () => { startedAtRef.current = Date.now(); },
    honeypotInput: (
      <div aria-hidden="true" style={{ position: "absolute", left: "-9999px", top: "auto", width: 1, height: 1, overflow: "hidden" }}>
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
        </label>
      </div>
    ),
  };
}

const EMAIL = "zackalbert.dispatch@gmail.com";
const WHATSAPP_DISPLAY = "+92 339 4126983";
const WHATSAPP_LINK = "https://wa.me/923394126983";
const TEL_LINK = "tel:+923394126983";
const ADDRESS_LINE1 = "1111 Falcon Park Dr Apt 6104";
const ADDRESS_LINE2 = "Katy, TX 77494";
// Truck types shown in the hero strip under the stats (auto-scrolling
// marquee on phones, static centered row on desktop).
const TRUCK_STRIP_TYPES = ["Dry Van", "Reefer", "Flatbed", "Step Deck", "Power Only", "Box Truck", "Hotshot"];
const MAPS_LINK = "https://www.google.com/maps/search/?api=1&query=1111%20Falcon%20Park%20Dr%20Apt%206104%2C%20Katy%2C%20TX%2077494";

/* ---------------------------------- icons ---------------------------------- */

function I({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const IconTruck = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className ?? "h-5 w-5"} aria-hidden="true">
    <path d="M1 8h13v8H1zM14 11h4l3 3v2h-7z" /><circle cx="6" cy="18" r="1.8" /><circle cx="17" cy="18" r="1.8" />
  </svg>
);
const IconCheck = ({ className }: { className?: string }) => <I d="M20 6 9 17l-5-5" className={className} />;
const IconShield = ({ className }: { className?: string }) => <I d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10z" className={className} />;
const IconClock = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className={className ?? "h-5 w-5"} aria-hidden="true">
    <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
  </svg>
);
const IconPhone = ({ className }: { className?: string }) => <I d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.13.96.36 1.9.7 2.8a2 2 0 0 1-.45 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.45c.9.34 1.84.57 2.8.7A2 2 0 0 1 22 16.9z" className={className} />;
const IconMail = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className ?? "h-5 w-5"} aria-hidden="true">
    <rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-10 6L2 7" />
  </svg>
);
const IconWhatsApp = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className ?? "h-5 w-5"} aria-hidden="true">
    <path d="M17.5 14.4c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.48-1.77-1.65-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.5 0 1.48 1.07 2.9 1.22 3.1.15.2 2.1 3.2 5.1 4.49.71.31 1.27.49 1.7.63.72.23 1.37.2 1.88.12.57-.09 1.76-.72 2.24-1.6.47-.87.47-1.62.32-1.77-.15-.15-.27-.22-.57-.37M12.04 2C6.56 2 2.1 6.45 2.1 11.93c0 1.75.46 3.46 1.32 4.97L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22c5.48 0 9.93-4.45 9.93-9.93C21.97 6.45 17.52 2 12.04 2" />
  </svg>
);
const IconStar = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className ?? "h-4 w-4"} aria-hidden="true">
    <path d="M12 2l2.9 6.26 6.6.57-5 4.36 1.5 6.45L12 16.9 5.99 19.64l1.5-6.45-5-4.36 6.6-.57L12 2z" />
  </svg>
);
const IconPin = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className ?? "h-5 w-5"} aria-hidden="true">
    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z" /><circle cx="12" cy="10" r="3" />
  </svg>
);
const IconSearch = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className={className ?? "h-5 w-5"} aria-hidden="true">
    <circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" />
  </svg>
);
const IconUpload = ({ className }: { className?: string }) => <I d="M12 16V5m0 0L8 9m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" className={className} />;
const IconArrow = ({ className }: { className?: string }) => <I d="M5 12h14M13 6l6 6-6 6" className={className} />;
const IconX = ({ className }: { className?: string }) => <I d="M18 6 6 18M6 6l12 12" className={className} />;
const IconChevron = ({ className }: { className?: string }) => <I d="m6 9 6 6 6-6" className={className} />;

/* ---------------------------------- data ----------------------------------- */

const CORE_SERVICES = [
  {
    n: "01",
    title: "Dedicated Dispatcher",
    desc: "Every truck gets its own dedicated dispatcher — one person who knows your lanes, your truck and your preferences, on your side around the clock.",
    points: ["One dispatcher for every truck", "Knows your lanes & preferences", "Load planning around your schedule", "24/7 support, day & night"],
  },
  {
    n: "02",
    title: "Parking Facilities",
    desc: "Secure truck parking for carriers. Park overnight in monitored lots with space for your truck and trailer, so you can rest easy between loads knowing your rig is safe.",
    points: ["Safe overnight parking", "Monitored, secure lots", "Space for trucks & trailers", "Short & long-term options"],
  },
  {
    n: "03",
    title: "Owner-Operator Support",
    desc: "More than dispatch — a real business partner. From MC authority setup to insurance guidance, we help you build a trucking operation that lasts.",
    points: ["Authority & MC number setup", "Insurance guidance", "ELD & compliance support", "Business growth consulting"],
  },
  {
    n: "04",
    title: "Insurance Services",
    desc: "Get the right coverage for your truck and cargo. We help carriers set up liability, cargo and physical damage insurance at competitive rates — fast setup, no runaround.",
    points: ["Liability & cargo coverage", "Physical damage insurance", "Fast quotes & setup", "Coverage guidance for new authorities"],
  },
];

type ServicePageData = {
  slug: string;
  title: string;
  desc: string;
  tagline: string;
  overview: string;
  includes: string[];
  steps: { title: string; desc: string }[];
  bestFor: string[];
  problem: string;
  pains: string[];
  docsTitle: string;
  docs: string[];
  faq: { q: string; a: string }[];
};

const SERVICE_PAGES: ServicePageData[] = [
  {
    slug: "factoring-support",
    title: "Factoring Support",
    desc: "Factoring through OTR Solutions — true non-recourse factoring with instant funding, no monthly minimums and no chargebacks.",
    tagline: "Get paid in hours, not months",
    overview: "Broker payment terms of 30 to 60 days can choke a small carrier's cash flow — fuel, insurance and repairs are due now, not next month. RoadxSolutions helps you get set up with factoring through OTR Solutions. OTR's factoring is true non-recourse: OTR takes on the risk of broker non-payment, so there are no chargebacks — even if an approved broker fails to pay or goes bankrupt, even after 90 days. And with OTR's BOLT instant funding, your money lands in your bank account in seconds once the paperwork is approved — 24/7/365, including nights, weekends and bank holidays. There are no monthly minimums, no credit check to start, and you choose which invoices to factor. We coordinate the setup with OTR and keep your load paperwork flowing clean from dispatch, so nothing stalls your funding.",
    includes: ["True non-recourse factoring through OTR Solutions — OTR carries the risk of broker non-payment, so no chargebacks, even if an approved broker doesn't pay or goes bankrupt, even after 90 days", "Truly Instant Funding (BOLT) — funds sent to any bank account 24/7/365, in seconds once paperwork is approved, including nights, weekends and bank holidays", "No monthly minimums — and you choose which invoices to factor; there is no requirement to factor every load", "No credit check to start — OTR asks for proof of insurance, articles of ownership and your operating authority", "Free 24/7 broker credit checks with OTR's Broker Check tool, so you can check a broker before you book the load", "OTR's #1-rated mobile app and Client Portal for uploading invoices, rate confirmations and proof of delivery", "A dedicated in-house support team at OTR, plus day-to-day coordination with your RoadxSolutions dispatcher", "Factoring is not a loan — it does not affect your credit score", "Bundle option: pairing factoring with the OTR Fuel Card saves an average of $0.50 per gallon and can lower your factoring rate by up to 0.5% (OTR's published figures)"],
    steps: [
      { title: "Check the broker, then haul", desc: "Run a free broker credit check with OTR's Broker Check tool before you book, then haul the load for the approved broker." },
      { title: "Upload your paperwork", desc: "Send the invoice, rate confirmation and proof of delivery through the OTR Client Portal or the mobile app — we help keep the paperwork clean and complete." },
      { title: "Get funded instantly", desc: "Once the paperwork is approved, BOLT sends the funds to your bank account in seconds — any hour, any day, even nights, weekends and holidays." },
      { title: "OTR handles the rest", desc: "OTR invoices the broker and handles collections. With true non-recourse factoring, broker non-payment is OTR's risk, not yours." },
    ],
    bestFor: ["New authorities waiting on first broker payments", "Owner-operators who need steady weekly cash flow", "Small fleets covering fuel and payroll every week", "Carriers who want funding at night and on weekends, not just banking hours"],
    problem: "You delivered the load — but the broker's clock just started. Broker payment terms run 30 to 60 days, while your fuel, insurance and truck payment are due this week. That gap is where small carriers get squeezed.",
    pains: ["Waiting 30–60 days to get paid after delivery while fuel, insurance and truck payments can't wait", "Chasing brokers for payment instead of driving", "One paperwork mistake — a missing BOL or POD — delaying the money even longer", "Cash flow so tight that one slow-paying broker puts the whole week at risk", "Worrying that if a broker never pays, the loss lands on you"],
    docsTitle: "Documents You Need to Start",
    docs: ["MC Authority Letter (your operating authority)", "Certificate of Insurance (proof of insurance)", "Articles of ownership for your company", "W-9", "Notice of Assignment (NOA) once your OTR factoring is set up"],
    faq: [
      { q: "What is factoring?", a: "You sell your unpaid invoices to a factoring company — here, OTR Solutions — so you get paid fast after delivery instead of waiting on the broker. OTR then collects the payment from the broker. Factoring is not a loan, and it does not affect your credit score." },
      { q: "What is the difference between non-recourse and recourse factoring?", a: "With recourse factoring, if the broker doesn't pay, you have to pay the money back — a chargeback. OTR's factoring is true non-recourse: OTR takes on the risk of broker non-payment on approved brokers, so there are no chargebacks, even if the broker fails to pay or goes bankrupt, even after 90 days." },
      { q: "How fast do I get paid?", a: "With OTR's BOLT instant funding, funds are sent to your bank account in seconds once your paperwork is approved — 24/7/365, including nights, weekends and bank holidays. Paperwork is processed the same day." },
      { q: "Do I have to factor every load?", a: "No. You choose which invoices to factor — there is no requirement to factor every load you haul." },
      { q: "Are there monthly minimums?", a: "No. OTR has no monthly minimums, so you can factor as much or as little as your operation needs." },
      { q: "Is there a credit check to start?", a: "No credit check is needed to start. To set you up, OTR asks for proof of insurance, articles of ownership and your operating authority." },
      { q: "What does factoring cost?", a: "Factoring rates are quote-based and depend on your operation — contact us and we'll get your OTR quote started. Pairing factoring with the OTR Fuel Card can lower the rate by up to 0.5%, per OTR's published figures." },
      { q: "What is an NOA?", a: "A Notice of Assignment — it tells the broker to pay your factoring company instead of paying you directly." },
    ],
  },
  {
    slug: "driver-recruitment",
    title: "Driver Recruitment",
    desc: "Growing past one truck? We help you find, screen and onboard qualified drivers for your fleet.",
    tagline: "Find, screen and onboard drivers who last",
    overview: "A parked truck earns nothing, but a bad hire costs even more. When you're ready to grow past one truck, RoadxSolutions helps you find qualified drivers, screen them properly, and onboard them so they're rolling — and compliant — from their first load. We handle the legwork: outreach, screening questions, document collection and the dispatch introduction, so you can focus on running your fleet.",
    includes: ["Driver job postings and candidate outreach for your lanes and equipment", "Screening for CDL class, experience, endorsements and clean driving record", "Verification of licence, medical card and prior employment documents", "Interview coordination and honest expectation-setting on pay, lanes and home time", "Onboarding paperwork and introduction to your dedicated dispatcher", "Support matching drivers to the right truck, lane and schedule"],
    steps: [
      { title: "Define the seat", desc: "Truck type, lanes, home time and pay structure — we build the driver profile around how you actually run." },
      { title: "We source and screen", desc: "Candidates are screened for licence, experience and reliability before they ever reach you." },
      { title: "You meet the finalists", desc: "Talk to pre-screened drivers and pick who fits your company — you always make the final call." },
      { title: "Onboard and roll", desc: "Documents collected, dispatcher introduced, first loads planned — your new driver starts earning fast." },
    ],
    bestFor: ["Owner-operators buying a second or third truck", "Small fleets with a truck sitting empty", "Carriers tired of no-shows and unqualified applicants"],
    problem: "Every day a truck sits without a driver, it earns nothing — but the truck payment, insurance and parking still come due. And a rushed hire can cost even more than an empty seat.",
    pains: ["A truck sitting empty loses money every single day", "Hiring from random posts brings unreliable drivers who quit or never show", "Checking CDL, driving record and paperwork takes hours you don't have", "Drivers leaving because pay, lanes or home time were never clear up front"],
    docsTitle: "What We Need From You",
    docs: ["Truck and equipment details for the open seat", "Lanes you run and your home-time policy", "Your pay structure for the position", "CDL class and experience requirements"],
    faq: [
      { q: "What kind of drivers do you find?", a: "CDL drivers matched to your truck, lanes and schedule — OTR, regional or local, as your operation needs." },
      { q: "Do you check the driver's CDL and record?", a: "We help you check the CDL, driving record and work history before you hire. The final hiring decision is always yours." },
      { q: "How long does hiring take?", a: "It depends on your requirements and driver availability. We keep the search going until the seat is filled." },
      { q: "Who pays the driver?", a: "You do — we recruit and screen, you employ the driver." },
    ],
  },
  {
    slug: "ifta-tax-filing",
    title: "IFTA & Tax Filing",
    desc: "Quarterly IFTA reports prepared and filed correctly, with your mileage and fuel records kept in order.",
    tagline: "Quarterly IFTA done right, every quarter",
    overview: "IFTA reporting is unforgiving: every mile and every gallon, in every state, has to reconcile — and a sloppy filing means penalties, interest or an audit. RoadxSolutions keeps your mileage and fuel records in order all quarter long, then prepares and files your quarterly IFTA report correctly and on time. No shoebox of fuel receipts at deadline, no guesswork.",
    includes: ["Mileage-by-state and fuel purchase records kept organised all quarter", "Quarterly IFTA return prepared from your ELD and fuel data", "Filing submitted on time, every quarter — Q1 to Q4 deadlines tracked for you", "Record-keeping that stands up to an IFTA audit", "Help fixing gaps in trip reports and missing fuel receipts before filing", "Guidance on IFTA licence renewals and decals"],
    steps: [
      { title: "We organise your records", desc: "Trip mileage by state and fuel purchases are collected and checked as you run — not reconstructed at the deadline." },
      { title: "We prepare the return", desc: "Your quarterly IFTA report is calculated and reconciled, and any gaps are flagged to you before filing." },
      { title: "We file on time", desc: "The return is filed before the quarterly deadline so you avoid late penalties and interest." },
      { title: "Records stay audit-ready", desc: "Your supporting records are kept in order, so an audit letter is a paperwork exercise, not a panic." },
    ],
    bestFor: ["Owner-operators filing IFTA themselves at the kitchen table", "Small fleets running multiple states every week", "Carriers who have been hit with IFTA penalties before"],
    problem: "IFTA sounds simple until you're reconstructing three months of miles and fuel receipts the night before the deadline. One missed quarter can mean penalties, interest — or an audit letter.",
    pains: ["Tracking miles and fuel receipts across states by hand", "Quarterly deadlines sneaking up on you", "Fear of penalties, interest or an audit", "Fuel-tax math eating hours after a long week on the road"],
    docsTitle: "What We Need From You",
    docs: ["Mileage logs — miles run in each state", "Fuel receipts — gallons bought in each state", "Trip records (ELD data if you have it)"],
    faq: [
      { q: "What is IFTA?", a: "The International Fuel Tax Agreement — one quarterly fuel-tax report covering the miles you run in each member state and province, instead of filing separately in every state." },
      { q: "When are IFTA returns due?", a: "Quarterly — by the end of January, April, July and October." },
      { q: "What records do I need?", a: "Miles driven in each state and gallons of fuel bought in each state." },
      { q: "What happens if I file late?", a: "Penalties and interest can apply, and late filings can flag you for review. We help you file on time, every quarter." },
    ],
  },
  {
    slug: "eld-solutions",
    title: "ELD Solutions",
    desc: "We help you get set up with Motive's ELD — automatic hours-of-service logging, real-time GPS and clean, DOT-ready records.",
    tagline: "Clean logs, DOT-ready every day",
    overview: "Your ELD is your first line of defence at a roadside inspection — and a badly set-up ELD creates violations out of thin air. RoadxSolutions helps you get set up with Motive's ELD (Motive was formerly KeepTruckin), so your hours of service are logged automatically and your records stay clean and inspection-ready. Motive's ELD is registered with the FMCSA and certified in Canada, so you stay compliant across North America. The device connects to your truck by Bluetooth or USB and works with the Motive Driver app on Android and iOS — your driver just drives, and the ELD keeps the record. We handle the setup and training, and we help when a log needs attention.",
    includes: ["Automatic hours-of-service logging and record of duty status (RODS) — no paper logbooks", "Digital Driver Vehicle Inspection Reports (DVIR) completed in the app", "Log auditing, automatic IFTA calculation and idle-time tracking built in", "Vehicle diagnostics and driver scorecards, so problems show up before they cost you", "Real-time GPS tracking with geofences, real-time alerts and notifications", "Two-way messaging between driver and dispatcher, right in the app", "Inspection Mode for smoother roadside inspections, plus pre-violation HOS alerts that warn the driver in time to park before running out of hours", "Works with the Motive Driver app on Android and iOS, connecting by Bluetooth or USB", "Can be paired with Motive's AI Dashcam for safety events and driver safety scores", "24/7 support from Motive, plus day-to-day help from the RoadxSolutions team"],
    steps: [
      { title: "Tell us about your operation", desc: "Your truck type, how you run and your current logging setup — device, app or paper logs." },
      { title: "We get you set up with Motive", desc: "Device, account and driver profiles configured correctly from the start, so your data is clean. Motive ELD pricing is by quote — we help you get a quote matched to your operation." },
      { title: "Learn it in one session", desc: "A plain-English walkthrough of the Driver app: daily logs, DVIR, Inspection Mode, edits and what to show an inspector." },
      { title: "Drive with clean logs", desc: "Automatic logging, alerts before a violation happens, and support from us and Motive's 24/7 team when something needs sorting." },
    ],
    bestFor: ["New authorities setting up an ELD for the first time", "Drivers fighting constant log errors and violations", "Fleets that want logs checked before DOT does", "Carriers running both the US and Canada who need compliance on both sides of the border"],
    problem: "A badly set-up ELD creates violations out of thin air — and at a roadside inspection, your logs are the first thing the officer looks at. Fighting the device every day is no way to run.",
    pains: ["Paper logs waste time and risk violations", "Hours-of-service rules are confusing and easy to get wrong", "Running out of hours with no warning, in the wrong place", "Inspections are stressful when your logs aren't clean", "IFTA mileage worked out by hand at the end of the quarter"],
    docsTitle: "What We Need From You",
    docs: ["Your truck details — year, make and equipment", "Your current logging setup — device, app or paper logs", "Your drivers' phone type — Android or iOS — for the Motive Driver app"],
    faq: [
      { q: "What is an ELD?", a: "An electronic logging device that connects to your truck and automatically records driving time and hours of service, replacing paper logbooks. The Motive ELD we set you up with is registered with the FMCSA and certified in Canada, so it's compliant across North America." },
      { q: "What does the ELD record?", a: "Your hours of service and record of duty status (RODS) are logged automatically. The system also handles digital vehicle inspection reports (DVIR), IFTA mileage, idle time, vehicle diagnostics and your location through real-time GPS." },
      { q: "How do roadside inspections work with it?", a: "The Motive Driver app has an Inspection Mode that presents your logs to the officer in a clean format, and your records can be transferred the way FMCSA requires — so inspections go smoother and faster." },
      { q: "Does it help with IFTA?", a: "Yes. IFTA mileage is calculated automatically from your driving data, which takes the end-of-quarter scramble out of fuel-tax reporting." },
      { q: "Can it warn me before an hours-of-service violation?", a: "Yes — you get pre-violation HOS alerts, so the driver knows the hours are running low in time to plan a stop and park before a violation happens." },
      { q: "What phones does it work with?", a: "The Motive Driver app runs on Android and iOS phones, and the ELD connects to the truck by Bluetooth or USB." },
      { q: "How much does the Motive ELD cost?", a: "Motive's ELD pricing is by quote, based on your operation — contact us and we'll help you get a quote. There is no one-size price because setups differ by fleet." },
      { q: "What if my ELD stops working?", a: "Message us and we help you troubleshoot it and walk you through the backup log process, so you stay legal while it's fixed. Motive also offers 24/7 support." },
    ],
  },
  {
    slug: "mc-dot-authority",
    title: "MC & DOT Authority",
    desc: "New authority done right — MC and USDOT registration, BOC-3 and UCR handled step by step.",
    tagline: "New authority, done right the first time",
    overview: "Starting your own authority is a stack of registrations, filings and waiting periods — miss one step and your start date slips by weeks. RoadxSolutions walks you through the whole sequence step by step: USDOT and MC registration, BOC-3 process agent filing, UCR registration, and the insurance filing that activates your authority. You always know what is done, what is pending, and what comes next.",
    includes: ["USDOT number and MC authority registration filed correctly", "BOC-3 process agent filing arranged in all required states", "Unified Carrier Registration (UCR) completed for your fleet size", "Guidance on the insurance your authority needs to become active", "Explanation of the authority activation timeline and what you can do while you wait", "Next steps after activation: ELD, IFTA, carrier setup and first loads"],
    steps: [
      { title: "Plan your authority", desc: "Company details, equipment and operating area confirmed — and the full checklist explained before anything is filed." },
      { title: "File USDOT & MC", desc: "Your registrations are filed with FMCSA with the correct details, so nothing bounces back for corrections." },
      { title: "BOC-3, UCR & insurance", desc: "Process agent filing, UCR and your insurance filing are lined up in the right order." },
      { title: "Authority goes active", desc: "Once FMCSA activates your authority, we move straight into carrier setup so you can book your first loads." },
    ],
    bestFor: ["Company drivers becoming owner-operators", "Leased-on drivers going independent under their own MC", "New carriers who want the paperwork done once, correctly"],
    problem: "Starting your own authority is a stack of registrations, filings and waiting periods. Miss one step — or file one form wrong — and your start date slips by weeks.",
    pains: ["Authority paperwork is confusing, with no clear order to the steps", "One mistake on the application causes delays or rejection", "BOC-3, UCR and insurance filings are easy to miss", "New carriers don't know what to do while they wait for activation"],
    docsTitle: "Documents You Need to Start",
    docs: ["Business details — company name and EIN", "Truck and equipment information", "Insurance details", "BOC-3 process agent filing"],
    faq: [
      { q: "What is the difference between an MC number and a DOT number?", a: "A DOT number identifies your company with FMCSA. MC authority is the permission to haul freight for hire across state lines." },
      { q: "Do I need both?", a: "Interstate for-hire carriers typically need both." },
      { q: "How long does it take to get authority?", a: "It depends on FMCSA processing and on your filings being complete and correct. We prepare everything carefully so nothing bounces back." },
      { q: "What is a BOC-3?", a: "A filing that names a process agent in every state where you operate, so legal papers can be served on your company." },
      { q: "What is UCR?", a: "Unified Carrier Registration — an annual registration most interstate carriers must pay." },
    ],
  },
  {
    slug: "carrier-setup",
    title: "Carrier Setup",
    desc: "Broker setup packets, rate confirmations and W-9/COI paperwork completed for you, fast and accurate.",
    tagline: "Setup packets done fast — and done right",
    overview: "Every new broker means another setup packet, another W-9, another COI request — hours of paperwork between you and your next load. RoadxSolutions completes your broker setup packets fast and accurately, handles rate confirmations, and keeps your core documents ready to send at a moment's notice. While we do the paperwork, you stay focused on the road.",
    includes: ["Broker setup packets completed and returned fast", "W-9, MC authority letter and COI requests handled for you", "Rate confirmations checked, signed and filed for every load", "Your core document pack kept organised and ready to send", "Factoring NOA paperwork included in setups when you factor", "New-broker onboarding handled while you're driving"],
    steps: [
      { title: "Send us your documents once", desc: "MC Authority Letter, COI, W-9 and NOA (if factoring) — send photos or PDFs one time." },
      { title: "We complete every packet", desc: "Each broker's setup packet is filled, signed and returned accurately — no missed pages or wrong fields." },
      { title: "Rate cons checked", desc: "Every rate confirmation is checked against what was agreed before you roll, so there are no surprises later." },
      { title: "You just drive", desc: "New broker? We handle the setup in the background while you stay on your current load." },
    ],
    bestFor: ["Owner-operators losing hours to broker paperwork", "Carriers booking with new brokers every week", "Anyone whose setup packet errors have delayed a load"],
    problem: "Every new broker means another setup packet, another W-9, another COI request. It's the same documents over and over — and one missing paper can stall your first load with that broker.",
    pains: ["Every broker wants a different setup packet", "Sending the same documents over and over again", "One missing paper stalls your first load", "New carriers lose days to onboarding instead of running"],
    docsTitle: "Documents You Need to Start",
    docs: ["MC Authority Letter", "Certificate of Insurance (COI)", "W-9", "Notice of Assignment (if you factor)", "Voided check (if you don't have a factoring company)"],
    faq: [
      { q: "What documents do I need to get set up?", a: "The list in the box above. Send them once and we use them for your broker packets." },
      { q: "How long does setup take?", a: "It depends on your documents being complete — complete packets move fastest." },
      { q: "Do you set me up with brokers?", a: "Yes — we prepare and send your broker setup packets and handle their follow-up questions." },
      { q: "What if a broker asks for something extra?", a: "We send what they ask for and keep you moving." },
    ],
  },
  {
    slug: "compliance",
    title: "Compliance",
    desc: "Safety audits, MCS-150 updates and document renewals tracked so nothing ever lapses.",
    tagline: "Nothing lapses. Nothing expires unnoticed.",
    overview: "Most compliance problems aren't dramatic — they're a lapsed renewal, a missed MCS-150 update, or a document nobody tracked until a broker or an inspector found it. RoadxSolutions tracks your renewals and updates for you, prepares you for safety audits, and keeps your FMCSA records current, so your authority stays clean and your operation never stops over a date on a calendar.",
    includes: ["Renewal tracking for insurance, UCR, IFTA licence and other recurring deadlines", "MCS-150 biennial updates prepared and filed on schedule", "Safety audit preparation — documents and records organised before the auditor asks", "Driver qualification file basics checked (licence, medical card, road test records)", "Drug & alcohol consortium guidance for owner-operators and fleets", "Alerts before anything expires — never after"],
    steps: [
      { title: "We map your deadlines", desc: "Every renewal, update and filing date for your authority is listed and tracked in one place." },
      { title: "You get reminded early", desc: "We flag what's coming due with time to act — no last-minute scrambles or lapsed documents." },
      { title: "Filings handled", desc: "MCS-150 updates and renewal paperwork prepared and filed correctly, with your confirmation kept on record." },
      { title: "Audit-ready, always", desc: "When a safety audit or a broker review comes, your documents are already organised and current." },
    ],
    bestFor: ["New authorities in their first-year safety audit window", "Busy owner-operators who can't track every renewal date", "Fleets that have had a document lapse cost them a load"],
    problem: "Most compliance problems aren't dramatic — they're quiet. A lapsed renewal, a driver file missing one page, log violations piling up — until an audit or a roadside inspection finds them all at once.",
    pains: ["FMCSA rules keep changing, and keeping up is a job by itself", "Audits and roadside inspections can shut a carrier down", "Driver qualification files and drug & alcohol program records pile up quietly", "A lapsed renewal or missed update nobody noticed until it cost a load"],
    docsTitle: "What We Need From You",
    docs: ["Your current safety records", "Driver files for each driver", "Log data from your ELD or paper logs"],
    faq: [
      { q: "What does compliance support cover?", a: "Renewal tracking for insurance, UCR, IFTA and other recurring deadlines, MCS-150 biennial updates, safety audit preparation, driver qualification file checks, drug & alcohol consortium guidance, and alerts before anything expires." },
      { q: "What is a DOT audit?", a: "An FMCSA review of your safety records, driver files and maintenance records." },
      { q: "How do I prepare for an inspection?", a: "Keep logs, inspection reports and documents current and in the truck. We help you stay ready, so an inspection is routine — not a crisis." },
      { q: "What is a driver qualification file?", a: "The set of records FMCSA requires you to keep for each driver — licence, medical card, driving record and employment history." },
    ],
  },
  {
    slug: "fleet-support",
    title: "Fleet Support",
    desc: "One dispatcher team for your whole fleet — load planning per truck, per driver, per lane.",
    tagline: "One team for every truck you run",
    overview: "Running multiple trucks multiplies everything: more loads to find, more drivers to plan around, more paperwork to chase. RoadxSolutions gives your whole fleet one dispatcher team that plans loads per truck, per driver and per lane — balancing home time, hours of service and revenue across the fleet instead of load-by-load chaos. You get one point of contact and a clear picture of every truck, every day.",
    includes: ["Load planning for every truck, driver and lane in your fleet", "One dispatcher team and one point of contact for the whole operation", "Home time, HOS and driver preferences balanced across the fleet schedule", "Broker setup, rate confirmations and paperwork handled centrally", "Weekly fleet picture: which trucks earned, which lanes worked, what's next", "Support that scales as you add trucks and drivers"],
    steps: [
      { title: "Map your fleet", desc: "Trucks, drivers, lanes, home bases and preferences — we build the full picture before booking anything." },
      { title: "Plan per truck", desc: "Loads are planned per truck and per driver, not thrown at whoever is free — revenue and home time both count." },
      { title: "Run with one team", desc: "One dispatcher team handles booking, brokers and paperwork for the whole fleet, 24/7." },
      { title: "Review and grow", desc: "Regular check-ins on lanes and revenue per truck, so growth decisions are based on real numbers." },
    ],
    bestFor: ["Small fleets of 2–20 trucks outgrowing load-by-load dispatch", "Owners managing drivers in different states and time zones", "Fleets that want one accountable dispatch partner"],
    problem: "One truck is a business. Several trucks is a juggling act — more loads to find, more drivers to plan around, more paperwork to chase. And when one truck goes down, the whole week's revenue feels it.",
    pains: ["Juggling several trucks and drivers at once", "One truck down hurts the whole week's revenue", "Scheduling, maintenance tracking and driver check-ins eat the whole day", "Loads planned one at a time, with no picture of the whole fleet"],
    docsTitle: "What We Need From You",
    docs: ["Your fleet size — how many trucks you run", "Truck types in your fleet", "The lanes and regions you run"],
    faq: [
      { q: "How many trucks can you support?", a: "From a single owner-operator truck to a small fleet — tell us your fleet size and we set up support around it." },
      { q: "What does fleet support include?", a: "Load planning for every truck, driver and lane in your fleet, one dispatcher team and one point of contact, broker setup and paperwork handled centrally, and a weekly picture of which trucks earned and which lanes worked." },
      { q: "What happens when a truck breaks down?", a: "Your dispatcher helps re-plan loads around the downtime, so the rest of the fleet keeps moving." },
      { q: "Do I get one dispatcher for the whole fleet?", a: "You get one dedicated dispatcher team and one point of contact for the whole operation — the same team that knows your trucks, your drivers and your lanes." },
    ],
  },
  {
    slug: "bookkeeping",
    title: "Bookkeeping",
    desc: "Weekly settlements, expense tracking and clean records your accountant will actually thank you for.",
    tagline: "Clean books, every single week",
    overview: "Trucking money moves fast — settlements, fuel, repairs, tolls, factoring fees — and messy records turn tax time into an expensive reconstruction project. RoadxSolutions keeps your books clean as you go: weekly settlements organised, expenses tracked by truck, and records your accountant can actually work with. You'll know what each truck earned and what it cost, week by week, not once a year.",
    includes: ["Weekly settlement statements organised per truck and per driver", "Expense tracking — fuel, repairs, tolls, insurance and fees categorised as you go", "Revenue and cost-per-truck records so you can see which trucks actually profit", "Factoring fees and advances reconciled against your settlements", "Clean, organised records handed to your accountant at tax time", "Help spotting missing settlements and underpaid loads"],
    steps: [
      { title: "Send settlements as they come", desc: "Forward your weekly settlements and receipts — photos or PDFs are fine." },
      { title: "We organise and track", desc: "Income and expenses are recorded per truck, categorised and reconciled every week." },
      { title: "You see the real numbers", desc: "A clear weekly picture of what each truck earned and spent — no guessing about profit." },
      { title: "Tax time is easy", desc: "Your accountant receives clean, complete records instead of a box of paper." },
    ],
    bestFor: ["Owner-operators who only look at the bank balance", "Fleets unsure which trucks are actually profitable", "Carriers whose accountant charges extra to untangle the year"],
    problem: "Trucking money moves fast — settlements, fuel, repairs, tolls, factoring fees. When the records don't keep up, tax time becomes an expensive reconstruction project, and you never really know which lanes made money.",
    pains: ["Receipts living in the glove box", "Personal and business money mixed together", "Tax time turning into a panic", "Not knowing whether a lane actually made money"],
    docsTitle: "What We Need From You",
    docs: ["Bank statements", "Receipts", "Settlement sheets", "Fuel receipts", "Expense records"],
    faq: [
      { q: "What does bookkeeping cover?", a: "Weekly settlements organised per truck and per driver, expense tracking for fuel, repairs, tolls, insurance and fees, revenue and cost-per-truck records, and factoring fees and advances reconciled against your settlements." },
      { q: "Do I need special software?", a: "No — bring your records as they are, and we help organise them." },
      { q: "How does this help at tax time?", a: "Clean, organised records mean faster filing and fewer missed deductions — your accountant receives complete records instead of a box of paper." },
    ],
  },
  {
    slug: "premium-load-heat-map",
    title: "Premium Load Heat Map",
    desc: "Your dispatcher watches where the highest-paying loads and hottest lanes are — so your truck always goes where the rates are best.",
    tagline: "Run where the rates are hottest",
    overview: "Not all freight pays the same, and the difference between a good week and a great one is often just geography. Your dispatcher watches the Premium Load Heat Map for you — where the highest-paying loads and hottest lanes are across the country, by lane and by region — and uses it to position your truck where demand is strong and rates are up, instead of guessing, taking cheap freight out of a dead market, or burning fuel on deadhead miles to nowhere.",
    includes: ["Rate heat map by lane and region — your dispatcher watches where rates are rising and where they're cold", "Hot-lane alerts when a lane or region heats up, so you can move before the crowd does", "Best-paying load suggestions matched to your truck type and current position", "Help avoiding cheap freight — we flag low-rate markets before you get stuck in one", "Deadhead reduction planning: position your truck so the next load is close and well-paid", "Rate comparisons by region so every repositioning move is a paying decision"],
    steps: [
      { title: "We watch the map for you", desc: "Your dispatcher tracks rates and load volumes by lane and region as they move — not from last week's averages." },
      { title: "You get hot-lane alerts", desc: "When a lane heats up near your truck, your dispatcher flags it with the best-paying load options on it." },
      { title: "We position your truck", desc: "Loads are chained so you finish one load close to the next hot market instead of deadheading out of a dead zone." },
      { title: "Your rate per mile climbs", desc: "Week after week, more of your miles run at premium rates and fewer run cheap or empty." },
    ],
    bestFor: ["Owner-operators tired of cheap freight in slow markets", "Drivers who deadhead long distances to find the next load", "Fleets that want every truck positioned where rates are best"],
    problem: "Freight doesn't pay the same everywhere — but if you're guessing where to point your truck, you're guessing with your fuel money. Deadhead into a dead market once, and the whole week is spent digging out.",
    pains: ["Guessing where the freight is", "Deadheading into a dead market", "Rates dropping in areas you didn't expect", "Hours wasted scanning load boards with nothing to show for it"],
    docsTitle: "What We Need From You",
    docs: ["Your truck type and current position", "The lanes and regions you prefer to run", "Your home-time needs, so positioning never strands you"],
    faq: [
      { q: "What is a load heat map?", a: "A view of where freight demand and rates are stronger and where they are weaker, so you can plan toward better-paying lanes." },
      { q: "How do I use it?", a: "Your dispatcher uses it when planning your loads and points you toward better lanes — you don't have to watch a map yourself." },
      { q: "Does it replace load boards?", a: "No — it guides which lanes and boards to focus on." },
      { q: "Which areas are hot right now?", a: "Markets change week to week. Your dispatcher checks the current map when booking your loads." },
    ],
  },
  {
    slug: "weather-assistance",
    title: "Weather Assistance",
    desc: "Weather help for drivers on the road — your dispatcher checks the weather on your route and warns you about storms and closures before they become a problem.",
    tagline: "Know the weather before it knows you",
    overview: "Weather is one of the biggest risks on the road — a storm, ice or a sudden road closure can cost you a load, a day, or worse. Weather Assistance gives you weather help built around your actual route: your dispatcher checks the conditions on the roads you're really driving, warns you about storms and road closures ahead of time, and suggests safer rerouting when conditions turn. You drive with a team watching the sky for you, in every season.",
    includes: ["Weather alerts for your actual route — your dispatcher checks your route, not generic statewide warnings", "Storm warnings for severe weather, snow, ice, high winds and flooding on your path", "Road-closure warnings so you're never surprised by a shut highway or detour", "Safer rerouting suggestions from your dispatcher when conditions turn bad", "Seasonal driving guidance — winter chains and ice, summer heat, spring storms, hurricane season", "Delivery-time adjustments communicated to brokers when weather slows you down"],
    steps: [
      { title: "We track your route", desc: "Your dispatcher follows the weather along your planned route for the whole trip, not just at pickup." },
      { title: "You get warned early", desc: "Storms, closures and dangerous conditions are flagged to you with time to act — not when you're already in them." },
      { title: "We reroute together", desc: "If the route turns unsafe, we suggest a safer alternative and re-plan the load around it." },
      { title: "Brokers stay informed", desc: "When weather delays a delivery, we handle the broker conversation — you focus on driving safe." },
    ],
    bestFor: ["OTR drivers crossing storm, snow and hurricane regions", "Owner-operators who plan routes without weather support", "Fleets that want fewer weather delays, closures and surprises"],
    problem: "Weather doesn't care about your delivery appointment. A storm, ice or a sudden closure can cost you a load or a day — and driving into severe weather can cost a lot more than that.",
    pains: ["Storms, snow, mountain passes and road closures on your route", "One bad-weather delay wrecking a delivery appointment", "Driving into severe weather is dangerous — for you and everyone around you", "Finding out about a closure when you're already in it"],
    docsTitle: "What We Need From You",
    docs: ["Your planned route and delivery schedule", "Your truck type and load details"],
    faq: [
      { q: "What does weather assistance include?", a: "Route weather checks by your dispatcher, storm and road-closure warnings, safer rerouting suggestions, seasonal driving guidance, and delivery-time adjustments communicated to brokers when weather slows you down." },
      { q: "What happens if weather closes my route?", a: "Your dispatcher helps re-plan the route and contacts the broker about the appointment." },
      { q: "Should I drive through severe weather?", a: "Safety comes first — never drive into dangerous conditions. We help you plan around the weather, not through it." },
    ],
  },
  {
    slug: "fuel-card",
    title: "Fuel Card",
    desc: "We help you get set up with the Motive Card — fuel rebates at 38,000+ locations, cashback, fraud protection and spend controls in one Mastercard.",
    tagline: "Pay less for diesel, at every stop",
    overview: "Diesel is one of the biggest costs in trucking — on a long week, fuel can eat more of your gross than almost anything else. RoadxSolutions helps you get set up with the Motive Card, Motive's fuel and expense card. You earn fuel rebates at more than 38,000 partner locations across North America — including Love's, TA, Casey's, 7-Eleven, Exxon and Mobil — plus discounts on maintenance like tires, preventive maintenance and labor. Because it's a Mastercard, the card works anywhere Mastercard is accepted, for fuel, maintenance, lodging and other approved business expenses. There are no hidden fees, and automated reporting shows you exactly where every fuel dollar went — per driver, per vehicle.",
    includes: ["Fuel rebates at 38,000+ partner locations in North America, including Love's, TA, Casey's, 7-Eleven, Exxon and Mobil", "Maintenance discounts too — on tires, preventive maintenance and labor", "Up to 2.5% cashback on every dollar spent in the first year with Motive's Cashback Bundle", "AI-powered fraud detection that pairs vehicle telematics with card data — suspicious transactions are detected and declined automatically", "Fuel-level theft detection and location mismatch alerts — a card used away from the truck gets flagged", "Spend controls you set yourself: limits by driver or group, by day and time, category, location and amount", "Phone-based card unlock before a purchase, plus geofence controls on where cards can be used", "Automated IFTA reporting — mileage and fuel purchase data captured automatically, so you can file IFTA in seconds", "Works anywhere Mastercard is accepted — fuel, maintenance, lodging and other approved business expenses — with cash advances at Mastercard ATMs", "No hidden fees, receipt upload, and automatic spend reporting by driver and vehicle", "Savings Finder shows when a driver fuels at a pricier station, so you can steer the next fuel stop"],
    steps: [
      { title: "Tell us about your trucks", desc: "How many trucks, where you run and roughly how much diesel you burn each week." },
      { title: "We set up your Motive Cards", desc: "Cards are issued for your drivers and vehicles, with the spend controls and limits set the way you want them from day one." },
      { title: "Fuel up and save", desc: "Earn rebates at 38,000+ partner locations, and use the card anywhere Mastercard is accepted for other approved expenses." },
      { title: "See every dollar", desc: "Automatic reports by driver and vehicle, receipts uploaded in the app, and your IFTA data captured as you go — the numbers are never a mystery." },
    ],
    bestFor: ["Owner-operators whose fuel bill eats their weekly gross", "OTR drivers fuelling at major truck stops across the country", "Small fleets that want tight control over who spends what, where", "Carriers tired of fuel-card fraud and unexplained transactions"],
    problem: "Diesel is one of the biggest costs in trucking — and as a small carrier, you pay the pump price the big fleets never see. Every gallon at full price quietly eats your weekly gross.",
    pains: ["Paying pump price everywhere you stop", "Fuel is the biggest cost of running a truck", "No discounts as a small carrier — the big fleets get the breaks", "Fuel spending spread across trucks is hard to track", "No control over who spends what, where — and no warning when a card is misused"],
    docsTitle: "What We Need From You",
    docs: ["Your carrier details — company name and MC number", "How many trucks you run and where you run", "Roughly how much diesel you burn each week"],
    faq: [
      { q: "What is the Motive Card?", a: "It's Motive's fuel and expense card, and RoadxSolutions helps you get set up with it. It earns rebates on fuel, protects you against fraud, and works anywhere Mastercard is accepted for approved business expenses." },
      { q: "Where can I use it?", a: "Fuel rebates apply at more than 38,000 partner locations in North America, including Love's, TA, Casey's, 7-Eleven, Exxon and Mobil. For other purchases, the card is accepted anywhere Mastercard is accepted — fuel, maintenance, lodging and other approved business expenses — and you can take cash advances at Mastercard ATMs." },
      { q: "How do the savings work?", a: "You earn rebates when you fuel at partner locations, discounts on maintenance like tires, preventive maintenance and labor, and up to 2.5% cashback on every dollar spent in the first year with Motive's Cashback Bundle. The Savings Finder also flags when a driver fuels at a pricier station, so you can catch savings you would otherwise miss." },
      { q: "How does the fraud protection work?", a: "Motive's AI pairs your vehicle's telematics data with card data. Suspicious transactions are detected and declined automatically, fuel-level theft is detected, and you get a location mismatch alert if a card is used away from the truck." },
      { q: "Can I control what my drivers spend?", a: "Yes — the controls are fully customisable. Set limits by driver or group, by day and time, by category, location and amount. Drivers can unlock the card from their phone before a purchase, and geofence controls limit where cards work." },
      { q: "Does it help with IFTA?", a: "Yes. Mileage and fuel purchase data are captured automatically, so your IFTA reporting is ready to file in seconds instead of being rebuilt from receipts." },
      { q: "Are there hidden fees?", a: "No — the Motive Card has no hidden fees. Contact us and we'll walk you through the setup for your operation." },
      { q: "What do I need to get one?", a: "Your carrier and truck details — how many trucks you run, where you run, and roughly how much diesel you burn each week." },
    ],
  },
];

const BACK_OFFICE = SERVICE_PAGES.map((s) => ({ title: s.title, desc: s.desc, slug: s.slug }));

type TruckType = { name: string; tagline: string; desc: string; freight: string[]; img: string; alt: string };
const TRUCK_TYPES: TruckType[] = [
  { name: "Power Only", tagline: "Tractors for pre-loaded trailers", desc: "When you need reliable power for pre-loaded trailers, our Power Only dispatch keeps your tractor hooked and earning — drop-and-hook freight, trailer pools and repositioning moves planned around your hours.", freight: ["Drop-and-hook", "Pre-loaded trailers", "Trailer pools"], img: powerOnlyImg, alt: "Side-profile illustration of a white semi tractor with no trailer attached, facing left" },
  { name: "Dry Van", tagline: "Versatile, protected freight transport", desc: "The backbone of American freight. Our Dry Van dispatchers work DAT, Truckstop and direct broker relationships to keep 53 ft vans loaded with well-paying general freight, week after week.", freight: ["General freight", "Retail goods", "Paper & packaging", "Electronics"], img: dryVanImg, alt: "Side-profile illustration of a white semi truck pulling a white dry van trailer, facing left" },
  { name: "Reefer", tagline: "Temperature-controlled perishables", desc: "Perishable cargo demands precision. We book reefer freight with strict temperature requirements — produce, dairy, pharma and frozen food — and watch every load from pickup to delivery.", freight: ["Fresh produce", "Dairy", "Pharmaceuticals", "Frozen food"], img: reeferImg, alt: "Side-profile illustration of a white semi truck pulling a white reefer trailer with the cooling unit at the front of the trailer, facing left" },
  { name: "Flatbed", tagline: "Open-deck hauling for heavy cargo", desc: "Steel, lumber, machinery and building materials — flatbed freight pays more because it works harder. We find the loads, negotiate the rate and plan securement-friendly routes.", freight: ["Steel & coils", "Lumber", "Machinery", "Building materials"], img: flatbedImg, alt: "Side-profile illustration of a white semi truck pulling a single-level flatbed trailer, facing left" },
  { name: "Step Deck", tagline: "Specialized clearance for taller cargo", desc: "When a standard flatbed falls short on height, step deck is the answer. We dispatch tall machinery, heavy equipment and oversized freight that needs the lower deck.", freight: ["Tall machinery", "Heavy equipment", "Oversized freight"], img: stepDeckImg, alt: "Side-profile illustration of a white semi truck pulling a step deck trailer with a raised upper deck and long lower main deck, facing left" },
  { name: "Box Truck", tagline: "Local & regional freight, dock to dock", desc: "From 16 ft to 26 ft, box trucks win on flexibility. We stack local and regional loads, Amazon Relay and LTL freight so your box truck earns like a semi.", freight: ["LTL freight", "Amazon Relay", "Local deliveries", "Final mile"], img: boxTruckImg, alt: "Side-profile illustration of a white box truck, facing left" },
  { name: "Hotshot", tagline: "Rapid transit for time-sensitive cargo", desc: "When the timeline is tight, hotshot delivers. Urgent parts, oilfield freight and small equipment moved fast on gooseneck trailers — at premium hotshot rates.", freight: ["Urgent parts", "Oil & gas freight", "Small equipment"], img: hotshotImg, alt: "Side-profile illustration of a white dually pickup pulling a gooseneck hotshot trailer, facing left" },
];

type Guide = { category: string; title: string; summary: string; intro: string; points: string[] };
const GUIDES: Guide[] = [
  {
    category: "Carrier Vetting",
    title: "How to Verify a Carrier Before Booking a Load",
    summary: "A step-by-step check of authority, insurance, safety record and identity before you ever hand a carrier your freight.",
    intro: "Most freight fraud starts with a load booked to a carrier nobody checked. A proper verification takes five minutes and uses free FMCSA data — here is the order we run it in at RoadxSolutions.",
    points: ["Confirm the MC number is real and matches the legal name on SAFER", "Check operating authority is AUTHORIZED and USDOT status is ACTIVE", "Verify insurance is on file and matches the cargo value", "Match the phone, email and address to the FMCSA record — mismatches are a warning", "Look at inspection history and out-of-service rates before tendering the load"],
  },
  {
    category: "FMCSA Guides",
    title: "MC Number vs DOT Number: What's the Difference?",
    summary: "Two numbers, two different jobs. What each one identifies, who needs them, and why a carrier can have one without the other.",
    intro: "New carriers mix these up constantly, and brokers exploit the confusion. The short version: the DOT number identifies the company for safety tracking; the MC number is its operating authority to haul freight for hire across state lines.",
    points: ["USDOT number: safety identity — required for most commercial carriers, even intrastate hazmat", "MC number: operating authority — required to haul regulated freight interstate for hire", "A carrier can hold an active USDOT with revoked MC authority — always check both", "Owner-operators under a lease may run on another company's authority instead"],
  },
  {
    category: "FMCSA Guides",
    title: "How to Check If a Carrier Has Active Authority",
    summary: "Where to look in SAFER and Licensing & Insurance to confirm a carrier's authority is authorized — and what 'revoked' really means.",
    intro: "Booking a carrier whose authority was revoked can void insurance and leave your freight stranded. Two FMCSA systems tell you the truth in under a minute.",
    points: ["On the SAFER snapshot, Operating Authority Status must read AUTHORIZED", "Cross-check in FMCSA Licensing & Insurance for pending revocations", "Watch for authority granted very recently combined with no inspection history", "Re-check authority on the day of pickup for high-value loads"],
  },
  {
    category: "Carrier Vetting",
    title: "7 Red Flags When Vetting a New Carrier",
    summary: "Brand-new authority, mismatched contacts, pressure to book fast — the warning signs that should slow any booking down.",
    intro: "Fraudulent carriers follow patterns. None of these flags alone proves fraud, but two or more together should stop the booking until you verify harder.",
    points: ["Authority less than 30 days old with a high-value load request", "Contact details that don't match the FMCSA record", "No inspections ever recorded for an 'experienced' carrier", "Refusal to share a COI directly from their insurance agent", "Rates accepted instantly, far below market, without negotiation", "Multiple MC numbers sharing one phone or address", "Pressure to book and tender paperwork 'right now'"],
  },
  {
    category: "Carrier Vetting",
    title: "How to Spot Double Brokers Using FMCSA Data",
    summary: "Double brokering is the most common freight scam in the US. FMCSA records expose it — if you know which fields to compare.",
    intro: "A double broker takes your load as a 'carrier', re-posts it to a real carrier at a lower rate, and pockets the difference — often disappearing with the payment. The data trail gives them away.",
    points: ["The MC belongs to a broker, not a carrier — check Entity Type on SAFER", "Power units listed as 0 or far fewer than the trucks they claim", "The person booking can't name their driver or provide the truck's plate", "Insurance shows no cargo coverage for the equipment type", "Authority address is a mailbox or matches a known freight-forwarder cluster"],
  },
  {
    category: "Carrier Vetting",
    title: "How to Spot a Fake MC Number",
    summary: "Scammers copy real MC numbers and swap one digit. Simple cross-checks that catch a cloned or invented authority number.",
    intro: "A fake MC is usually a real one with a small change — or a real number belonging to a completely different company. Verification is comparing, not just looking up.",
    points: ["The legal name on SAFER must match the name on the rate confirmation exactly", "Call the phone number listed on the FMCSA record — not the one on the email", "Check that the MC's equipment type matches the truck being sent", "Newer MCs are 7 digits; an 'old, established' carrier with a very new number is lying", "Confirm the email domain matches the company — free email for a 'large fleet' is a flag"],
  },
  {
    category: "FMCSA Guides",
    title: "FMCSA Safety Ratings Explained",
    summary: "Satisfactory, Conditional, Unsatisfactory — what each safety rating means for a carrier's business and your freight.",
    intro: "A safety rating is FMCSA's verdict after a compliance review. It is different from BASIC scores — it is slower to change and far more serious.",
    points: ["Satisfactory: the carrier passed its compliance review", "Conditional: deficiencies found — many shippers will not load a Conditional carrier", "Unsatisfactory: the carrier can be ordered out of service if not corrected in time", "Most carriers are 'None' — never rated — which is normal for smaller fleets", "Ratings follow audits, so a recent downgrade signals active problems"],
  },
  {
    category: "FMCSA Guides",
    title: "Cargo Insurance Explained",
    summary: "Cargo, liability and reefer breakdown coverage — what each policy actually pays for, and how much a carrier should carry.",
    intro: "When freight is damaged, everyone discovers what the insurance really covered. Knowing the three main policies keeps carriers and brokers out of expensive surprises.",
    points: ["Cargo insurance covers the freight itself — $100,000 is the common broker requirement", "Auto liability covers damage and injury to others — $1,000,000 is standard for hire", "Reefer breakdown is a separate endorsement; without it, spoiled loads may not be covered", "Always get the COI directly from the agent and check the policy dates", "Exclusions matter: unattended-vehicle and target-commodity clauses are common"],
  },
  {
    category: "FMCSA Guides",
    title: "FMCSA BASIC Scores Explained",
    summary: "The seven Behavior Analysis and Safety Improvement Categories — how they're calculated and which ones predict real risk.",
    intro: "BASIC scores rank a carrier against peers in seven safety areas, from Unsafe Driving to Vehicle Maintenance. Scores above the intervention threshold invite FMCSA attention — and broker rejection.",
    points: ["Unsafe Driving and Crash Indicator are the strongest predictors of future crashes", "Vehicle Maintenance issues show up in roadside inspections — and in OOS violations", "Scores are percentiles: 65%+ (75% for hazmat) triggers intervention", "Scores update monthly and reflect the last 24 months of data", "Clean inspections are the fastest way to pull a score back down"],
  },
  {
    category: "FMCSA Guides",
    title: "What Is an Out-of-Service (OOS) Rate in Trucking?",
    summary: "How vehicle and driver OOS rates are calculated, what the national averages look like, and why brokers watch them closely.",
    intro: "When an inspector finds a serious violation, the truck or driver is placed out of service on the spot. A carrier's OOS rate is simply its share of inspections that ended that way.",
    points: ["Vehicle OOS rate = inspections with vehicle OOS violations ÷ total vehicle inspections", "Driver OOS covers hours-of-service and licensing violations", "A rate far above the national average signals poor maintenance culture", "Zero inspections is not a perfect score — it means no data at all", "OOS history is public on the FMCSA SMS results pages"],
  },
  {
    category: "Carrier Vetting",
    title: "Bulk Carrier Lookup: Check Many Carriers at Once",
    summary: "Vetting one carrier takes minutes; vetting a whole carrier list takes a system. How bulk checks work and what to automate.",
    intro: "If you onboard carriers regularly, checking them one by one in SAFER doesn't scale. A bulk workflow pulls the same FMCSA fields for every MC on your list and flags the problems automatically.",
    points: ["Collect MC/USDOT, legal name, authority status and USDOT status for every carrier", "Auto-flag revoked authority, inactive USDOT and missing insurance", "Sort by inspection count and OOS rate to prioritize manual review", "Re-run the bulk check monthly — authority status changes without notice", "Keep the results dated; a clean check from last year proves nothing today"],
  },
];

// Built-in carrier reviews, shown Google-reviews style (avatar initials,
// name, truck type, star rating, relative time, review text). All 20 were
// rewritten in short, plain review language at the owner's request
// (2026-11-27) — the previous long testimonial quotes are gone. Reviews
// show the truck type ONLY under the carrier's name (owner's earlier
// instruction) — no location, truck size or equipment detail. Visitor
// reviews submitted through the Add a Review form are stored server-side
// (reviews table) and merged in above these by the Reviews component.
type Testimonial = { quote: string; name: string; truck?: string; rating: number; time: string };
const TESTIMONIALS: Testimonial[] = [
  {
    quote: "Setup was easy. Sent my papers over, they handled the rest, and my truck has been running steady regional loads since. No more evenings lost to paperwork.",
    name: "Lesly Joseph",
    truck: "Box Truck",
    rating: 5,
    time: "2 weeks ago",
  },
  {
    quote: "40 years in transportation and I've heard every line there is. These folks tell you straight — here's the load, here's the rate, your call. That's how it should be.",
    name: "John C Schrubb",
    truck: "Hotshot",
    rating: 5,
    time: "a month ago",
  },
  {
    quote: "Everything was laid out plain from the first call — how dispatch works, what papers I needed, what comes next. No pressure, no runaround.",
    name: "Andrya Ceaser",
    rating: 5,
    time: "3 weeks ago",
  },
  {
    quote: "With reefer, timing is everything. They check the broker out before booking anything and keep my truck loaded and rolling. That's all I ask.",
    name: "Jose Martinez",
    truck: "Reefer",
    rating: 5,
    time: "a month ago",
  },
  {
    quote: "My truck broke down right after I started and I figured that was it. They kept checking in on me, and the week it was fixed I was back running loads.",
    name: "Christian Lumu Ndibu",
    rating: 5,
    time: "2 months ago",
  },
  {
    quote: "They've got their stuff together. Setup papers, broker packets, rate cons — done right and on time. I just run my truck and take care of my customers.",
    name: "Wilson Guzman",
    truck: "Box Truck",
    rating: 5,
    time: "a month ago",
  },
  {
    quote: "The freight keeps coming week after week, and they actually negotiate instead of grabbing the first rate. No forced dispatch either — I see the load, I make the call.",
    name: "Gregory Williams",
    truck: "Dry Van",
    rating: 5,
    time: "3 weeks ago",
  },
  {
    quote: "Communication is what sold me. I ask a question, I get an answer. My truck isn't sitting around waiting on anybody. Feels like a real partnership.",
    name: "Sandreka Wright",
    truck: "Box Truck",
    rating: 5,
    time: "2 months ago",
  },
  {
    quote: "One phone call and they listened to how I like to run. The loads since then match my lanes. Good people, honest work.",
    name: "Augustin Twagiramungu",
    truck: "Dry Van",
    rating: 5,
    time: "a month ago",
  },
  {
    quote: "Hotshot you gotta move fast or you lose the load. They find the time-sensitive stuff, fight for the rate, and somebody always answers the phone.",
    name: "David Roark",
    truck: "Hotshot",
    rating: 5,
    time: "2 weeks ago",
  },
  {
    quote: "Power only, you live and die by trailer availability. They plan my drops ahead so I'm not sitting hunting for an empty. Saves me money every week.",
    name: "Thomas Clark",
    truck: "Power Only",
    rating: 5,
    time: "3 months ago",
  },
  {
    quote: "Loads come in ready to go with the rate already worked out. I just hook up and roll. Exactly what I needed.",
    name: "Derrick Stevenson",
    truck: "Hotshot",
    rating: 4,
    time: "a month ago",
  },
  {
    quote: "Flatbed work, you want loads that pay for the tarping and the straps, not cheap freight. They know the difference. Steady weeks ever since I started.",
    name: "Carlos Zometa Osorio",
    truck: "Flatbed",
    rating: 5,
    time: "2 months ago",
  },
  {
    quote: "I'm not big on paperwork, never have been. They handle the rate cons and the broker stuff, I handle the driving. That's the deal I was looking for.",
    name: "Mickie Stewart",
    truck: "Hotshot",
    rating: 5,
    time: "3 weeks ago",
  },
  {
    quote: "My truck stays busy — local, regional, all of it. And somebody is always a phone call away when something comes up on the road.",
    name: "Dario Lasean Smith Sr.",
    truck: "Box Truck",
    rating: 5,
    time: "a month ago",
  },
  {
    quote: "They keep my dry van loaded. No sitting at truck stops for days waiting on a call. Load's ready, I go. Simple as that.",
    name: "Audrick Wilson",
    truck: "Dry Van",
    rating: 5,
    time: "2 weeks ago",
  },
  {
    quote: "Hotshot on your own is feast or famine. With these folks it's been steady — good loads, fair rates, no junk offers wasting my time.",
    name: "Kieran",
    truck: "Hotshot",
    rating: 5,
    time: "a month ago",
  },
  {
    quote: "Told them where I like to run and how I like to run it. They actually listened. The loads fit my schedule, not the other way around.",
    name: "Heath",
    truck: "Hotshot",
    rating: 4,
    time: "2 months ago",
  },
  {
    quote: "Quick answers and straight talk. When a load pays well they say so — and when it doesn't, they tell me that too. I respect that.",
    name: "Gregory",
    truck: "Hotshot",
    rating: 5,
    time: "3 weeks ago",
  },
  {
    quote: "Been burned by dispatchers who promised the moon. These folks just do the work — find the load, fight for the rate, send the paperwork. Week in, week out.",
    name: "J. Seifert",
    truck: "Hotshot",
    rating: 5,
    time: "3 months ago",
  },
];

const FAQS = [
  { q: "How much does RoadxSolutions dispatch cost?", a: "One simple percentage of your gross — quoted upfront for your truck type before you start. There is $0 upfront cost, no long-term contract and no hidden charges. You only pay after your first week of running with us." },
  { q: "Do I need my own MC authority?", a: "Yes — you run under your own active MC authority and insurance, and you keep full control of your business. Brand new to trucking? Our MC & DOT Authority and Carrier Setup services walk you through getting your authority step by step." },
  { q: "What documents do I need to get started?", a: "Your MC Authority Letter, Certificate of Insurance (COI), W-9, and Notice of Assignment (NOA) if you factor — plus a voided check if you don't use a factoring company. Send them over and we handle the broker setup packets from there." },
  { q: "Which load boards do you book from?", a: "DAT, Truckstop, Uber Freight, Amazon Relay for box trucks, RXO, MOLO and Spot — plus direct broker relationships. Every broker is credit-checked before we book, so you don't haul freight that won't pay." },
  { q: "Can I refuse a load?", a: "Always. There is no forced dispatch at RoadxSolutions — ever. We present the best options with the rate and the lane; you make the final call. Your authority, your rules." },
  { q: "What are your working hours?", a: "Our office at 1111 Falcon Park Dr Apt 6104, Katy, TX 77494 runs Monday–Friday 8 AM–5 PM and Saturday–Sunday 8 AM–12 PM Central Time. But freight doesn't sleep — our dispatchers provide 24/7 after-hours support, every day of the year." },
  { q: "Which truck types do you dispatch?", a: "Dry Van, Reefer, Flatbed, Step Deck, Power Only, Box Truck and Hotshot — from a single owner-operator truck to small fleets. If it hauls freight, we can keep it loaded." },
];

const DOCS = ["MC Authority Letter", "Certificate of Insurance (COI)", "W-9 Form", "Notice of Assignment (if factoring)", "Voided check (if no factoring company)"];

// Checkbox options for the upload form: `value` is the exact document type
// the server stores, `label` is the short name the carrier ticks.
const DOC_UPLOAD_OPTIONS = [
  { value: "MC Authority Letter", label: "MC Authority Letter" },
  { value: "Certificate of Insurance (COI)", label: "Certificate of Insurance (COI)" },
  { value: "W-9 Form", label: "W-9 Form" },
  { value: "Notice of Assignment (if factoring)", label: "Notice of Assignment (NOA)" },
  { value: "Voided check (if no factoring company)", label: "Voided Check" },
] as const;

function docUploadLabel(value: string): string {
  return DOC_UPLOAD_OPTIONS.find((o) => o.value === value)?.label ?? value;
}

/* --------------------------------- helpers --------------------------------- */

function Kicker({ children, dark = true, onDark = false }: { children: ReactNode; dark?: boolean; onDark?: boolean }) {
  return (
    <p className={`flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.25em] ${onDark ? "text-white" : dark ? "text-[var(--color-gold)]" : "text-[#c8102e]"}`}>
      <span aria-hidden="true" className="font-condensed text-base leading-none">»»</span> {children}
    </p>
  );
}

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function parseServiceSlug(): string | null {
  const h = window.location.hash.replace(/^#\/?/, "");
  const m = h.match(/^service\/([a-z0-9-]+)$/);
  if (!m) return null;
  const slug = m[1]!;
  return SERVICE_PAGES.some((s) => s.slug === slug) ? slug : null;
}

function serviceHref(slug: string) {
  return `#/service/${slug}`;
}

// Hidden owner route: the Owner Inbox has NO link or section anywhere
// on the public site. It renders only when the address itself carries
// #/owner-inbox, which the owner opens directly (bookmark / typed
// address); the inbox behind it stays gated by the owner passcode.
function parseOwnerHash(): boolean {
  return window.location.hash.replace(/^#\/?/, "") === "owner-inbox";
}

/* ---------------------------------- header --------------------------------- */

const NAV = [
  { label: "Services", id: "services" },
  { label: "Truck Types", id: "truck-types" },
  { label: "Why Us", id: "why-us" },
  { label: "Verify a Carrier", id: "verify" },
  { label: "Guides", id: "guides" },
  { label: "Reviews", id: "reviews" },
  { label: "FAQ", id: "faq" },
  { label: "Contact", id: "contact" },
];

/* Logo lockup: generated RX emblem artwork + live-text wordmark and tagline,
   so the exact name "RoadxSolutions" and the tagline stay crisp, centered
   and evenly spaced at any size. Tagline line, exactly as the user specified:
   "-- Smart Dispatch Stronger Profits --" — dashes on both sides, no full
   stops, that exact casing (no uppercase styling). */
function LogoWordmark({ nameClass, tagClass, className }: { nameClass: string; tagClass: string; className?: string }) {
  return (
    <span className={`flex flex-col items-center ${className ?? ""}`}>
      <span className={`font-bold leading-none tracking-tight text-[#0a1f3d] ${nameClass}`}>
        Road<span className="text-[#c8102e]">x</span>Solutions
      </span>
      <span className={`mt-1.5 whitespace-nowrap text-center font-semibold leading-none text-[#0a1f3d] ${tagClass}`}>
        -- Smart Dispatch Stronger Profits --
      </span>
    </span>
  );
}

function Header({ onGoSection, onGoHome }: { onGoSection: (id: string) => void; onGoHome: () => void }) {
  const [open, setOpen] = useState(false);
  const go = (id: string) => {
    setOpen(false);
    onGoSection(id);
  };
  return (
    <header className="sticky top-0 z-40">
      {/* No contact bar at the top (owner, 2026-12-03: "isko kahin or
          fix kro" — move it somewhere else): the email, WhatsApp, call
          number, working hours and 24/7 dispatcher support that used to
          sit in a red strip above the nav now live in their proper home
          — the Contact section's Email Us / WhatsApp & Call / Working
          Hours cards and the footer's Get in Touch column, which carry
          the same details in full. The header is just the nav. */}
      {/* main nav */}
      <div className="border-b border-white/10 bg-[#0a1f3d] shadow-lg shadow-[#0a1f3d]/20">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <button type="button" onClick={onGoHome} className="flex min-w-0 items-center gap-1 rounded-lg bg-white py-1.5 pl-2 pr-2 min-[420px]:pr-3" aria-label="RoadxSolutions — back to top">
            <img src={emblemImg} alt="" className="h-9 w-auto shrink-0 min-[420px]:h-10" />
            <LogoWordmark nameClass="text-[17px] min-[420px]:text-[19px]" tagClass="text-[7px] tracking-[0.08em] min-[420px]:text-[8px] min-[420px]:tracking-[0.16em]" />
          </button>
          <nav className="hidden items-center gap-5 xl:flex" aria-label="Main">
            {NAV.map((n) => (
              <button key={n.id} type="button" onClick={() => go(n.id)} className="py-2 text-[13px] font-semibold uppercase tracking-wider text-white/80 hover:text-white">
                {n.label}
              </button>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => go("quote")} className="hidden rounded-md bg-[var(--color-gold)] px-5 py-2.5 font-condensed text-base font-bold uppercase tracking-wider text-white hover:bg-[var(--color-goldsoft)] sm:block">
              Get a Quote
            </button>
            <button type="button" className="rounded-md border border-white/25 px-3 py-2 text-white xl:hidden" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-6 w-6" aria-hidden="true">
                {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
              </svg>
            </button>
          </div>
        </div>
        {open && (
          <nav className="border-t border-white/10 px-4 py-2 xl:hidden" aria-label="Mobile">
            {NAV.map((n) => (
              <button key={n.id} type="button" onClick={() => go(n.id)} className="block w-full py-3 text-left font-condensed text-lg font-semibold uppercase tracking-wider text-white">
                {n.label}
              </button>
            ))}
            <button type="button" onClick={() => go("quote")} className="mb-3 mt-1 w-full rounded-md bg-[var(--color-gold)] py-3 font-condensed text-lg font-bold uppercase tracking-wider text-white">
              Get a Quote
            </button>
          </nav>
        )}
      </div>
    </header>
  );
}

/* ----------------------------------- hero ---------------------------------- */

function HeroLogo() {
  return (
    <figure className="mx-auto w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-2xl shadow-black/50 lg:max-w-md">
      <div className="flex flex-col items-center px-6 pb-5 pt-6">
        <img src={emblemImg} alt="RoadxSolutions emblem — navy and red RX monogram with a black semi truck driving on the road" className="w-full max-w-[330px]" />
        <LogoWordmark className="mt-4" nameClass="text-[32px] sm:text-4xl" tagClass="text-[9px] tracking-[0.12em] min-[420px]:text-[10px] min-[420px]:tracking-[0.18em] sm:text-[11px] sm:tracking-[0.22em]" />
      </div>
      <figcaption className="border-t-4 border-[#c8102e] px-5 py-4 text-center">
        <span className="block font-condensed text-2xl font-bold uppercase leading-tight tracking-wide text-[#0a1f3d] sm:text-3xl">
          Moving Freight. <span className="text-[#c8102e]">Delivering Success.</span>
        </span>
      </figcaption>
    </figure>
  );
}


// $120 Flat Fee claim (owner's request, 2026-11-27): the white "Claim
// Your $120 Flat Fee" button — under the "Sale — Just $120 · 50% Off"
// line in the Get a Quote section (moved there from the hero at the
// owner's request, so the offer sits with the pricing / get-started
// pitch next to the quote form) — opens this form: name, phone, email,
// truck type, MC number. Submitting saves the claim to the owner's
// inbox (Flat Fee tab, via submitFlatFeeLead). The website itself
// cannot send email, so the success step also gives the carrier a
// one-tap button that opens their own mail app with every detail
// prefilled, addressed to the owner's email
// (zackalbert.dispatch@gmail.com) — one tap on Send there and the same
// information lands in the owner's inbox as an email too. (The red
// FLAT FEE $120 badge that originally sat between the sale line and
// this button in the hero was removed at the owner's request; the sale
// line and this button stayed, then moved together to Get a Quote.)
function FlatFeeClaim() {
  const [open, setOpen] = useState(false);
  const guard = useBotGuard();
  useEffect(() => { if (open) guard.reset(); }, [open]);
  const [draft, setDraft] = useState({ name: "", phone: "", email: "", truckType: "Dry Van", mcNumber: "" });
  const [formError, setFormError] = useState("");
  const [saved, setSaved] = useState(false);

  const claim = useMutation({
    mutationFn: async () =>
      await api.submitFlatFeeLead({
        name: draft.name,
        phone: draft.phone,
        email: draft.email,
        truckType: draft.truckType as (typeof REVIEW_TRUCK_TYPES)[number],
        mcNumber: draft.mcNumber,
        ...guard.fields,
      }),
    onSuccess: () => {
      setSaved(true);
      setFormError("");
    },
    onError: (e) => {
      setFormError(e instanceof Error ? e.message : "Your claim could not be sent — please try again.");
    },
  });

  const submitClaim = () => {
    if (!draft.name.trim()) { setFormError("Please add your name."); return; }
    if (!draft.phone.trim()) { setFormError("Please add your phone number."); return; }
    if (!draft.email.trim()) { setFormError("Please add your email address."); return; }
    setFormError("");
    claim.mutate();
  };

  const closeModal = () => {
    setOpen(false);
    setSaved(false);
    setFormError("");
  };

  const mailtoHref = `mailto:${EMAIL}?subject=${encodeURIComponent(`$120 Flat Fee Claim — ${draft.name}`)}&body=${encodeURIComponent(
    [
      "Hi RoadxSolutions,",
      "",
      "I want to claim the $120 Flat Fee dispatch offer.",
      "",
      `Name: ${draft.name}`,
      `Phone: ${draft.phone}`,
      `Email: ${draft.email}`,
      `Truck Type: ${draft.truckType}`,
      `MC Number: ${draft.mcNumber || "—"}`,
      "",
      "Please contact me to get started.",
    ].join("\n"),
  )}`;

  return (
    <>
      <div className="mt-4">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-md bg-white px-6 py-3 font-condensed text-lg font-bold uppercase tracking-wider text-[#c8102e] shadow-lg shadow-black/30 hover:bg-[#f2f5f9]"
        >
          Claim Your $120 Flat Fee
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="Claim the $120 flat fee">
          <div className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-[var(--color-panel)] p-6 text-left sm:rounded-2xl sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-condensed text-sm font-bold uppercase tracking-[0.2em] text-[#c8102e]">Sale — Just $120 · 50% Off</p>
                <h3 className="mt-1.5 font-serif text-3xl font-bold leading-tight text-[var(--color-paper)]">Claim the $120 Flat Fee</h3>
              </div>
              <button type="button" onClick={closeModal} className="rounded-md border border-[var(--color-line)] px-3 py-1.5 text-[var(--color-paper)]" aria-label="Close the flat fee form">✕</button>
            </div>

            {!saved ? (
              <form
                className="mt-5 space-y-3.5"
                onSubmit={(e) => { e.preventDefault(); submitClaim(); }}
                noValidate
              >
                {guard.honeypotInput}
                <p className="text-[15px] leading-relaxed text-[var(--color-mist)]">
                  Fill in your basic details and we will contact you to start dispatching at the $120 flat fee. No upfront payment, no long-term contract.
                </p>
                <div>
                  <label className={labelCls} htmlFor="flatfee-name">Full Name *</label>
                  <input id="flatfee-name" {...FIELDS.submitFlatFeeLead.name} className={inputCls} placeholder="e.g. Mike Thompson" value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} autoComplete="name" />
                </div>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className={labelCls} htmlFor="flatfee-phone">Phone *</label>
                    <input id="flatfee-phone" {...FIELDS.submitFlatFeeLead.phone} type="tel" className={inputCls} placeholder="(555) 123-4567" value={draft.phone} onChange={(e) => setDraft((d) => ({ ...d, phone: e.target.value }))} autoComplete="tel" />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="flatfee-mc">MC Number</label>
                    <input id="flatfee-mc" {...FIELDS.submitFlatFeeLead.mcNumber} className={inputCls} placeholder="e.g. 1234567" value={draft.mcNumber} onChange={(e) => setDraft((d) => ({ ...d, mcNumber: e.target.value }))} />
                  </div>
                </div>
                <div>
                  <label className={labelCls} htmlFor="flatfee-email">Email *</label>
                  <input id="flatfee-email" {...FIELDS.submitFlatFeeLead.email} type="email" className={inputCls} placeholder="you@company.com" value={draft.email} onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))} autoComplete="email" />
                </div>
                <div>
                  <label className={labelCls} htmlFor="flatfee-truck">Truck Type *</label>
                  <select id="flatfee-truck" className={inputCls} value={draft.truckType} onChange={(e) => setDraft((d) => ({ ...d, truckType: e.target.value }))}>
                    {REVIEW_TRUCK_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                {formError && <p className="text-[15px] font-semibold text-[#c8102e]" role="alert">{formError}</p>}
                <button
                  type="submit"
                  disabled={claim.isPending}
                  className="w-full rounded-md bg-[var(--color-gold)] py-3.5 font-condensed text-lg font-bold uppercase tracking-wider text-white hover:bg-[var(--color-goldsoft)] disabled:opacity-60"
                >
                  {claim.isPending ? "Sending…" : "Claim My $120 Flat Fee"}
                </button>
              </form>
            ) : (
              <div className="mt-5">
                <p className="flex items-center gap-2 text-lg font-semibold text-[var(--color-paper)]" role="status">
                  <IconCheck className="h-6 w-6 text-[var(--color-gold)]" /> Your claim is in, {draft.name.split(" ")[0] || "driver"}.
                </p>
                <p className="mt-2 text-[15px] leading-relaxed text-[var(--color-mist)]">
                  We saved your details and our team will contact you shortly. Want it in our email right now as well? Tap below — your mail app opens with everything filled in, addressed to {EMAIL}. Just press Send.
                </p>
                <a
                  href={mailtoHref}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-md bg-[var(--color-gold)] py-3.5 font-condensed text-lg font-bold uppercase tracking-wider text-white hover:bg-[var(--color-goldsoft)]"
                >
                  <IconMail className="h-5 w-5" /> Email My Details to RoadxSolutions
                </a>
                <button
                  type="button"
                  onClick={closeModal}
                  className="mt-3 w-full rounded-md border border-[var(--color-line)] py-3 font-condensed text-base font-bold uppercase tracking-wider text-[var(--color-paper)] hover:border-[var(--color-gold)]"
                >
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

// Driver Recruitment "Apply Now" (owner's request, 2026-11-27): the red
// "Apply Now" button under the Driver Recruitment banner at the very top
// of the hero opens this form — the driver picks their license type and
// their state, and enters their name and phone number. Submitting saves
// the application to the owner's inbox (Driving Jobs tab, via
// submitDriverApplication). As with the flat fee claim, the website
// itself cannot send email, so the success step also gives the driver a
// one-tap button that opens their own mail app with every detail
// prefilled, addressed to the owner's email
// (zackalbert.dispatch@gmail.com) — one tap on Send there and the same
// information lands in the owner's email inbox too.
const LICENSE_TYPES = ["CDL Class A", "CDL Class B", "CDL Class C", "Non-CDL License", "No License Yet"] as const;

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

function DriverApplyNow() {
  const [open, setOpen] = useState(false);
  const guard = useBotGuard();
  useEffect(() => { if (open) guard.reset(); }, [open]);
  const [draft, setDraft] = useState({ name: "", phone: "", licenseType: "CDL Class A", state: "Texas" });
  const [formError, setFormError] = useState("");
  const [saved, setSaved] = useState(false);

  const save = useMutation({
    mutationFn: async () =>
      await api.submitDriverApplication({
        name: draft.name,
        phone: draft.phone,
        licenseType: draft.licenseType as (typeof LICENSE_TYPES)[number],
        state: draft.state as (typeof US_STATES)[number],
        ...guard.fields,
      }),
    onSuccess: () => {
      setSaved(true);
      setFormError("");
    },
    onError: (e) => {
      setFormError(e instanceof Error ? e.message : "Your details could not be saved — please try again.");
    },
  });

  const submitSave = () => {
    if (!draft.name.trim()) { setFormError("Please add your name."); return; }
    if (!draft.phone.trim()) { setFormError("Please add your phone number."); return; }
    setFormError("");
    save.mutate();
  };

  const closeModal = () => {
    setOpen(false);
    setSaved(false);
    setFormError("");
  };

  const mailtoHref = `mailto:${EMAIL}?subject=${encodeURIComponent(`Driving Jobs Application — ${draft.name}`)}&body=${encodeURIComponent(
    [
      "Hi RoadxSolutions,",
      "",
      "I am applying for the Driving Jobs — $200 offer.",
      "",
      `Name: ${draft.name}`,
      `Phone: ${draft.phone}`,
      `License: ${draft.licenseType}`,
      `State: ${draft.state}`,
      "",
      "Please contact me about the driving job.",
    ].join("\n"),
  )}`;

  return (
    <>
      <div className="mt-4">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="w-full rounded-md bg-[#c8102e] px-6 py-3 font-condensed text-lg font-bold uppercase tracking-wider text-white shadow-lg shadow-black/20 hover:bg-[#a50d26] sm:w-auto"
        >
          Apply Now
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="Apply for a driving job">
          <div className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-[var(--color-panel)] p-6 text-left sm:rounded-2xl sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-condensed text-sm font-bold uppercase tracking-[0.2em] text-[#c8102e]">Driver Recruitment</p>
                <h3 className="mt-1.5 font-serif text-3xl font-bold leading-tight text-[var(--color-paper)]">Driving Jobs — $200</h3>
                <p className="mt-1 text-[15px] font-semibold text-[var(--color-mist)]">Our service charges · Paid by the driver — $100 now, $100 later. We handle everything.</p>
              </div>
              <button type="button" onClick={closeModal} className="rounded-md border border-[var(--color-line)] px-3 py-1.5 text-[var(--color-paper)]" aria-label="Close the driving jobs form">✕</button>
            </div>

            {!saved ? (
              <form
                className="mt-5 space-y-3.5"
                onSubmit={(e) => { e.preventDefault(); submitSave(); }}
                noValidate
              >
                {guard.honeypotInput}
                <p className="text-[15px] leading-relaxed text-[var(--color-mist)]">
                  Tell us your license, your state, your name and your phone number — we will contact you about the driving job.
                </p>
                <div>
                  <label className={labelCls} htmlFor="driver-name">Full Name *</label>
                  <input id="driver-name" {...FIELDS.submitDriverApplication.name} className={inputCls} placeholder="e.g. Mike Thompson" value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} autoComplete="name" />
                </div>
                <div>
                  <label className={labelCls} htmlFor="driver-phone">Phone Number *</label>
                  <input id="driver-phone" {...FIELDS.submitDriverApplication.phone} type="tel" className={inputCls} placeholder="(555) 123-4567" value={draft.phone} onChange={(e) => setDraft((d) => ({ ...d, phone: e.target.value }))} autoComplete="tel" />
                </div>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className={labelCls} htmlFor="driver-license">License *</label>
                    <select id="driver-license" className={inputCls} value={draft.licenseType} onChange={(e) => setDraft((d) => ({ ...d, licenseType: e.target.value }))}>
                      {LICENSE_TYPES.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="driver-state">State *</label>
                    <select id="driver-state" className={inputCls} value={draft.state} onChange={(e) => setDraft((d) => ({ ...d, state: e.target.value }))}>
                      {US_STATES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                </div>
                {formError && <p className="text-[15px] font-semibold text-[#c8102e]" role="alert">{formError}</p>}
                <button
                  type="submit"
                  disabled={save.isPending}
                  className="w-full rounded-md bg-[var(--color-gold)] py-3.5 font-condensed text-lg font-bold uppercase tracking-wider text-white hover:bg-[var(--color-goldsoft)] disabled:opacity-60"
                >
                  {save.isPending ? "Submitting…" : "Submit"}
                </button>
              </form>
            ) : (
              <div className="mt-5">
                <p className="flex items-center gap-2 text-lg font-semibold text-[var(--color-paper)]" role="status">
                  <IconCheck className="h-6 w-6 text-[var(--color-gold)]" /> Application sent, {draft.name.split(" ")[0] || "driver"}.
                </p>
                <p className="mt-2 text-[15px] leading-relaxed text-[var(--color-mist)]">
                  We received your details and our team will contact you shortly about the driving job. Want it in our email right now as well? Tap below — your mail app opens with everything filled in, addressed to {EMAIL}. Just press Send.
                </p>
                <a
                  href={mailtoHref}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-md bg-[var(--color-gold)] py-3.5 font-condensed text-lg font-bold uppercase tracking-wider text-white hover:bg-[var(--color-goldsoft)]"
                >
                  <IconMail className="h-5 w-5" /> Email My Details to RoadxSolutions
                </a>
                <button
                  type="button"
                  onClick={closeModal}
                  className="mt-3 w-full rounded-md border border-[var(--color-line)] py-3 font-condensed text-base font-bold uppercase tracking-wider text-[var(--color-paper)] hover:border-[var(--color-gold)]"
                >
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function Hero({ onSelectTruck }: { onSelectTruck: (name: string) => void }) {
  return (
    <section className="relative overflow-hidden">
      <img src={heroImg} alt="" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-r from-[#0a1f3d]/95 via-[#0a1f3d]/85 to-[#0a1f3d]/45" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#0a1f3d] via-transparent to-[#0a1f3d]/50" />
      <div className="relative mx-auto max-w-7xl px-4 pb-10 pt-6 sm:pt-12 lg:pb-20 lg:pt-16">
        {/* Driving Jobs offer (owner's request, 2026-11-27) — kept at the
            very start of the hero, above everything else in it. Compact
            on phones so the headline stays close to the top. */}
        <div className="mb-8 rounded-xl bg-white px-5 py-4 shadow-xl shadow-black/30 sm:mb-10 sm:rounded-2xl sm:px-6 sm:py-5">
          <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
            <div>
              <p className="font-condensed text-[13px] font-bold uppercase tracking-[0.22em] text-[#c8102e] sm:text-sm">Driver Recruitment</p>
              <p className="mt-1 font-serif text-2xl font-extrabold leading-none text-[#0a1f3d] sm:text-4xl">Driving Jobs — $200</p>
            </div>
            <div>
              <p className="font-condensed text-lg font-bold uppercase tracking-wide text-[#0a1f3d] sm:text-xl">Our Service Charges · Paid by the Driver and Owner</p>
              <p className="mt-0.5 text-[15px] font-semibold text-[#4c5a70]">$100 now, $100 later — we handle everything.</p>
            </div>
          </div>
          <DriverApplyNow />
        </div>
        <div className="grid items-center gap-10 lg:grid-cols-[1.25fr_1fr]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.25em] text-white">
              <span className="h-1.5 w-1.5 rounded-full bg-[#c8102e]" /> Premium Dispatch Services
            </p>
            <h1 className="mt-5 font-serif text-[38px] font-extrabold leading-[1.06] text-white sm:mt-6 sm:text-6xl xl:text-7xl">
              <AnimatedHeadingText segments={[{ text: "Move More." }]} />
              <span className="block text-white"><AnimatedHeadingText segments={[{ text: "Earn More.", className: "underline decoration-[#c8102e] decoration-4 underline-offset-4 sm:decoration-[6px] sm:underline-offset-8" }]} /></span>
              <AnimatedHeadingText segments={[{ text: "Stress Less." }]} />
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-white/85 sm:mt-7 sm:text-lg">
              RoadxSolutions puts you in the driver's seat. We handle the loads, the paperwork and the
              negotiations — so you can focus on what you do best: hauling freight and building your business.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:mt-8 sm:flex-row sm:flex-wrap">
              <button type="button" onClick={() => scrollToId("quote")} className="w-full rounded-md bg-[var(--color-gold)] px-7 py-3.5 text-center font-condensed text-lg font-bold uppercase tracking-wider text-white hover:bg-[var(--color-goldsoft)] sm:w-auto">
                Start Dispatching Today
              </button>
              <button type="button" onClick={() => scrollToId("services")} className="w-full rounded-md border border-white/40 bg-black/30 px-7 py-3.5 text-center font-condensed text-lg font-bold uppercase tracking-wider text-white hover:border-[#c8102e] hover:text-white sm:w-auto">
                View Services
              </button>
            </div>
            <dl className="mt-9 grid max-w-lg grid-cols-3 gap-3 border-t border-white/15 pt-5 sm:mt-12 sm:gap-4 sm:pt-6">
              <div>
                <dt className="sr-only">Carrier retention</dt>
                <dd className="font-serif text-2xl font-bold text-white min-[420px]:text-3xl sm:text-4xl">98%</dd>
                <dd className="mt-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/70">Carrier Retention</dd>
              </div>
              <div>
                <dt className="sr-only">Dispatcher support</dt>
                <dd className="font-serif text-2xl font-bold text-white min-[420px]:text-3xl sm:text-4xl">24/7</dd>
                <dd className="mt-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/70">Dispatcher Support</dd>
              </div>
              <div>
                <dt className="sr-only">Upfront cost</dt>
                <dd className="font-serif text-2xl font-bold text-white min-[420px]:text-3xl sm:text-4xl">$0</dd>
                <dd className="mt-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/70">Upfront Cost</dd>
              </div>
            </dl>
          </div>
          {/* The big logo card is desktop-only: on phones the front page
              stays simple — the logo already sits in the header. */}
          <div className="hidden lg:block">
            <HeroLogo />
          </div>
        </div>
      </div>
      <div className="relative border-t border-white/10 bg-[#071630]">
        {/* On phones the strip auto-scrolls (rotates) on its own: the list
            is duplicated inside a track that slides -50% and loops, so it
            keeps moving without the visitor swiping. Each item carries its
            own trailing gap + separator so the two halves line up exactly
            at the loop point. The moving items are plain text, not buttons:
            a control inside a marquee is off-screen half the time, and the
            same truck types are tappable in the Transport Types tabs below
            (and in the desktop row here). */}
        <div className="overflow-hidden py-2.5 sm:hidden" role="marquee" aria-label="Truck types we dispatch">
          <div className="rx-marquee-track flex w-max items-center text-center font-condensed text-base font-semibold uppercase tracking-[0.2em] text-white/75">
            {[...TRUCK_STRIP_TYPES, ...TRUCK_STRIP_TYPES].map((t, i) => (
              <span key={`${t}-${i}`} aria-hidden={i >= TRUCK_STRIP_TYPES.length || undefined} className="flex shrink-0 items-center gap-6 pr-6">
                <span className="py-1.5">{t}</span>
                <span className="text-[#c8102e]" aria-hidden="true">•</span>
              </span>
            ))}
          </div>
        </div>
        {/* Desktop keeps the static centered row. */}
        <div className="mx-auto hidden max-w-7xl flex-nowrap items-center justify-center gap-x-8 px-4 py-3 text-center font-condensed text-base font-semibold uppercase tracking-[0.2em] text-white/75 sm:flex">
          {TRUCK_STRIP_TYPES.map((t) => (
            <span key={t} className="flex shrink-0 items-center gap-8">
              <button type="button" onClick={() => onSelectTruck(t)} aria-label={`View ${t} truck details`} className="py-1.5 font-condensed text-base font-semibold uppercase tracking-[0.2em] text-white/75 underline-offset-4 hover:text-white hover:underline">
                {t}
              </button>
              <span className="text-[#c8102e]" aria-hidden="true">•</span>
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

/* --------------------------------- services -------------------------------- */

function Services() {
  return (
    <section id="services" className="relative scroll-mt-28 overflow-hidden bg-[var(--color-night)] py-12 sm:py-16 lg:py-24">
      <GiantWord word="Services" className="right-0 top-0 text-[24vw] text-[#0a1f3d]/[0.05] lg:text-[15rem]" />
      <div className="relative mx-auto max-w-7xl px-4">
        <div className="mx-auto max-w-2xl text-center">
          <div className="flex justify-center"><Kicker>Our Services</Kicker></div>
          <h2 className="mt-4 font-serif text-3xl font-bold text-[var(--color-paper)] sm:text-5xl">
            <AnimatedHeadingText scramble segments={[{ text: "Everything You Need " }, { text: "On One Platform", className: "text-[var(--color-gold)]" }]} />
          </h2>
          <p className="mt-4 text-lg text-[var(--color-mist)]">
            From finding the best loads to handling all the backend work — we've got every mile covered.
          </p>
        </div>
        <div className="mt-8 grid gap-5 sm:mt-12 md:grid-cols-2">
          {CORE_SERVICES.map((s) => (
            <article key={s.n} className="group relative overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-panel)] p-5 sm:p-7 shadow-[0_12px_32px_rgba(10,31,61,0.07)] transition-colors hover:border-[var(--color-gold)]/60">
              <span className="pointer-events-none absolute -top-3 right-4 font-serif text-7xl font-bold text-[#0a1f3d]/[0.05]" aria-hidden="true">{s.n}</span>
              <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-[var(--color-gold)]/40 bg-[var(--color-gold)]/10 text-[var(--color-gold)]">
                <IconTruck className="h-6 w-6" />
              </div>
              <h3 className="mt-5 font-serif text-2xl font-bold text-[var(--color-paper)]">{s.title}</h3>
              <p className="mt-3 leading-relaxed text-[var(--color-mist)]">{s.desc}</p>
              <ul className="mt-5 space-y-2.5">
                {s.points.map((p) => (
                  <li key={p} className="flex items-start gap-3 text-[15px] text-[var(--color-paper)]/85">
                    <span className="mt-[11px] h-px w-4 shrink-0 bg-[var(--color-gold)]" aria-hidden="true" /> {p}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>

        <div className="mt-12 sm:mt-16">
          <div className="flex items-end justify-between gap-4">
            <div>
              <Kicker>Back-Office Suite</Kicker>
              <h3 className="mt-3 font-condensed text-3xl font-bold uppercase leading-none text-[var(--color-paper)] sm:text-5xl">
                <AnimatedHeadingText segments={[{ text: "Complete Logistics Support" }]} />
              </h3>
            </div>
            <p className="hidden max-w-sm text-[var(--color-mist)] md:block">
              Dispatch is just the start. The paperwork, compliance and money side of trucking — handled under one roof.
            </p>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {BACK_OFFICE.map((b) => (
              <article key={b.title} className="group rounded-xl border border-[var(--color-line)] bg-[var(--color-coal)] p-5 sm:p-6 transition-colors hover:border-[var(--color-gold)]/50">
                <h4 className="flex items-center gap-2.5 font-condensed text-xl font-bold uppercase tracking-wide text-[var(--color-paper)]">
                  <IconCheck className="h-5 w-5 shrink-0 text-[var(--color-gold)]" /> {b.title}
                </h4>
                <p className="mt-2.5 text-[15px] leading-relaxed text-[var(--color-mist)]">{b.desc}</p>
                <a href={serviceHref(b.slug)} className="mt-4 inline-flex items-center gap-2 py-1 font-condensed text-base font-bold uppercase tracking-wider text-[var(--color-gold)] hover:text-[var(--color-goldsoft)]" aria-label={`${b.title} — view service page`}>
                  View Service <IconArrow className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </a>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------- service page ------------------------------ */

function ServicePage({ service, onBackToServices, onGoSection }: { service: ServicePageData; onBackToServices: () => void; onGoSection: (id: string) => void }) {
  const others = SERVICE_PAGES.filter((s) => s.slug !== service.slug);
  return (
    <div>
      {/* hero band */}
      <section className="bg-[#0a1f3d] py-12 lg:py-16">
        <div className="mx-auto max-w-7xl px-4">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-[13px] font-semibold uppercase tracking-wider text-white/60">
            <button type="button" onClick={onBackToServices} className="py-1 hover:text-white">Home</button>
            <span aria-hidden="true" className="text-[#c8102e]">/</span>
            <button type="button" onClick={onBackToServices} className="py-1 hover:text-white">Complete Logistics Support</button>
            <span aria-hidden="true" className="text-[#c8102e]">/</span>
            <span className="py-1 text-white" aria-current="page">{service.title}</span>
          </nav>
          <button type="button" onClick={onBackToServices} className="mt-6 inline-flex items-center gap-2 rounded-full border border-white/30 px-4 py-2 text-sm font-bold uppercase tracking-wider text-white hover:border-[#c8102e]" aria-label="Back to all services in Complete Logistics Support">
            ← All Services
          </button>
          <h1 className="mt-6 max-w-3xl font-serif text-3xl font-bold leading-tight text-white sm:text-5xl">{service.title}</h1>
          <p className="mt-3 font-condensed text-2xl font-bold uppercase tracking-wide text-white">
            {service.tagline} — <span className="text-[#c8102e]">handled under one roof.</span>
          </p>
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-white/80">{service.desc}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button type="button" onClick={() => onGoSection("quote")} className="rounded-md bg-[var(--color-gold)] px-7 py-3.5 font-condensed text-lg font-bold uppercase tracking-wider text-white hover:bg-[var(--color-goldsoft)]">
              Get a Quote
            </button>
            <a href={WHATSAPP_LINK} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-md border border-white/40 px-7 py-3.5 font-condensed text-lg font-bold uppercase tracking-wider text-white hover:border-[#c8102e]">
              <IconWhatsApp className="h-5 w-5" /> WhatsApp Us
            </a>
          </div>
        </div>
      </section>

      {/* the problem */}
      <section className="bg-[var(--color-coal)] py-14 lg:py-16">
        <div className="mx-auto max-w-7xl px-4">
          <div className="max-w-3xl">
            <Kicker>The Problem</Kicker>
            <h2 className="mt-4 font-serif text-3xl font-bold text-[var(--color-paper)] sm:text-4xl">Sound Familiar?</h2>
            <p className="mt-5 text-lg leading-relaxed text-[var(--color-mist)]">{service.problem}</p>
          </div>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2">
            {service.pains.map((p) => (
              <li key={p} className="flex items-start gap-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-5 leading-relaxed text-[var(--color-paper)]/90">
                <IconX className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-gold)]" /> {p}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* overview + includes */}
      <section className="bg-[var(--color-night)] py-14 lg:py-20">
        <div className="mx-auto max-w-7xl px-4">
          <div className="grid gap-12 lg:grid-cols-2">
            <div>
              <Kicker>About This Service</Kicker>
              <h2 className="mt-4 font-serif text-3xl font-bold text-[var(--color-paper)] sm:text-4xl">What {service.title} Does For You</h2>
              <p className="mt-5 text-lg leading-relaxed text-[var(--color-mist)]">{service.overview}</p>
              <h3 className="mt-9 font-condensed text-2xl font-bold uppercase tracking-wide text-[var(--color-paper)]">Best For</h3>
              <ul className="mt-4 space-y-3">
                {service.bestFor.map((b) => (
                  <li key={b} className="flex items-start gap-3 text-[var(--color-paper)]/90">
                    <IconShield className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-gold)]" /> {b}
                  </li>
                ))}
              </ul>
            </div>
            <div className="h-fit rounded-2xl border border-[var(--color-line)] bg-[var(--color-panel)] p-7 shadow-[0_12px_32px_rgba(10,31,61,0.07)]">
              <h3 className="font-condensed text-2xl font-bold uppercase tracking-wide text-[var(--color-paper)]">What's Included</h3>
              <ul className="mt-5 space-y-3.5">
                {service.includes.map((inc) => (
                  <li key={inc} className="flex items-start gap-3 leading-relaxed text-[var(--color-paper)]/85">
                    <IconCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-gold)]" /> {inc}
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => onGoSection("contact")} className="mt-7 flex w-full items-center justify-center gap-2 rounded-md bg-[#0a1f3d] py-3.5 font-condensed text-lg font-bold uppercase tracking-wider text-white hover:bg-[#071630]">
                Talk to Our Team <IconArrow className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* how it works */}
          <div className="mt-16">
            <Kicker>How It Works</Kicker>
            <h2 className="mt-4 font-condensed text-3xl font-bold uppercase leading-none text-[var(--color-paper)] sm:text-5xl">Getting Started Is Simple</h2>
            <div className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {service.steps.map((st, i) => (
                <article key={st.title} className="rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-6">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--color-gold)] font-condensed text-xl font-bold text-white">{i + 1}</span>
                  <h3 className="mt-4 font-serif text-xl font-bold text-[var(--color-paper)]">{st.title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-[var(--color-mist)]">{st.desc}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* documents + faq */}
      <section className="bg-[var(--color-night)] py-14 lg:py-20">
        <div className="mx-auto max-w-7xl px-4">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <div className="h-fit rounded-2xl bg-[#0a1f3d] p-7">
              <h2 className="font-condensed text-2xl font-bold uppercase tracking-wide text-white">{service.docsTitle}</h2>
              <ul className="mt-5 space-y-3.5">
                {service.docs.map((d) => (
                  <li key={d} className="flex items-start gap-3 leading-relaxed text-white/90">
                    <IconCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#c8102e]" /> {d}
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => onGoSection("quote")} className="mt-7 flex w-full items-center justify-center gap-2 rounded-md bg-[var(--color-gold)] py-3.5 font-condensed text-lg font-bold uppercase tracking-wider text-white hover:bg-[var(--color-goldsoft)]">
                Get Started <IconArrow className="h-4 w-4" />
              </button>
            </div>
            <div>
              <Kicker>Questions & Answers</Kicker>
              <h2 className="mt-4 font-serif text-3xl font-bold text-[var(--color-paper)] sm:text-4xl">{service.title} — Frequently Asked Questions</h2>
              <div className="mt-7 space-y-4">
                {service.faq.map((f) => (
                  <article key={f.q} className="rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-6">
                    <h3 className="font-serif text-xl font-bold text-[var(--color-paper)]">{f.q}</h3>
                    <p className="mt-2 leading-relaxed text-[var(--color-mist)]">{f.a}</p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* other services */}
      <section className="bg-[var(--color-coal)] py-14 lg:py-20">
        <div className="mx-auto max-w-7xl px-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <Kicker>Complete Logistics Support</Kicker>
              <h2 className="mt-3 font-condensed text-3xl font-bold uppercase leading-none text-[var(--color-paper)] sm:text-5xl">Explore Our Other Services</h2>
            </div>
            <button type="button" onClick={onBackToServices} className="inline-flex items-center gap-2 py-2 font-condensed text-lg font-bold uppercase tracking-wider text-[var(--color-gold)] hover:text-[var(--color-goldsoft)]" aria-label="Back to the Complete Logistics Support section on the home page">
              ← Back to All Services
            </button>
          </div>
          <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {others.map((o) => (
              <a key={o.slug} href={serviceHref(o.slug)} className="group rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-6 transition-colors hover:border-[var(--color-gold)]/60" aria-label={`${o.title} — view service page`}>
                <h3 className="flex items-center gap-2.5 font-condensed text-xl font-bold uppercase tracking-wide text-[var(--color-paper)]">
                  <IconCheck className="h-5 w-5 shrink-0 text-[var(--color-gold)]" /> {o.title}
                </h3>
                <p className="mt-2.5 text-[15px] leading-relaxed text-[var(--color-mist)]">{o.desc}</p>
                <span className="mt-4 inline-flex items-center gap-2 font-condensed text-base font-bold uppercase tracking-wider text-[var(--color-gold)]">
                  View Service <IconArrow className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </a>
            ))}
          </div>
          <div className="mt-12 rounded-2xl bg-[#0a1f3d] p-7 text-center sm:p-10">
            <p className="font-serif text-3xl font-bold text-white sm:text-4xl">Need {service.title} handled for you?</p>
            <p className="mx-auto mt-3 max-w-xl text-white/75">Dispatch is just the start — add {service.title} to your RoadxSolutions support and run everything under one roof. $0 upfront, no long-term contract.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button type="button" onClick={() => onGoSection("quote")} className="rounded-md bg-[var(--color-gold)] px-7 py-3.5 font-condensed text-lg font-bold uppercase tracking-wider text-white hover:bg-[var(--color-goldsoft)]">
                Request My Free Quote
              </button>
              <button type="button" onClick={onBackToServices} className="rounded-md border border-white/40 px-7 py-3.5 font-condensed text-lg font-bold uppercase tracking-wider text-white hover:border-[#c8102e]">
                All Services
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

/* ---------------------------------- about ---------------------------------- */

function About() {
  return (
    <section id="about" className="scroll-mt-28 bg-white py-12 sm:py-16 text-[var(--color-ink)] lg:py-24">
      <div className="mx-auto max-w-7xl px-4">
        <div className="mx-auto max-w-3xl text-center">
          <div className="flex justify-center"><Kicker dark={false}>About Us</Kicker></div>
          <h2 className="mt-4 font-condensed text-3xl font-bold uppercase leading-[1.05] sm:text-5xl">
            <AnimatedHeadingText segments={[{ text: "Your Partner in Trucking." }]} /><br /><AnimatedHeadingText segments={[{ text: "Your Success Is Our Mission." }]} />
          </h2>
          <p className="mt-5 text-lg leading-relaxed text-[var(--color-inkdim)]">
            RoadxSolutions provides professional truck dispatch services and complete back-office support for
            carriers and owner-operators. From finding profitable loads to handling factoring, compliance,
            recruiting and operations — we help trucking businesses run efficiently and grow.
          </p>
        </div>
        <div className="relative mt-12 overflow-hidden rounded-2xl">
          <img src={aboutImg} alt="Aerial view of a fleet of semi trucks parked in rows" className="h-72 w-full object-cover sm:h-96 lg:h-[28rem]" />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent p-6 pt-20 sm:p-8">
            <p className="max-w-xl font-condensed text-3xl font-bold uppercase leading-tight text-white sm:text-4xl">
              More than dispatch.<br />We move your business forward.
            </p>
            <div className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-white/85">
              <span className="flex items-center gap-2"><IconShield className="h-5 w-5 text-[#c8102e]" /> No forced dispatch — ever</span>
              <span className="flex items-center gap-2"><IconClock className="h-5 w-5 text-[#c8102e]" /> 24/7 after-hours support</span>
              <span className="flex items-center gap-2"><IconCheck className="h-5 w-5 text-[#c8102e]" /> Broker credit checks on every load</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------- truck types ------------------------------- */

function TruckTypes({ onQuote, active, onSelect }: { onQuote: (truckType: string) => void; active: number; onSelect: (index: number) => void }) {
  const t = TRUCK_TYPES[active] ?? TRUCK_TYPES[0]!;
  return (
    <section id="truck-types" className="relative scroll-mt-28 overflow-hidden bg-[#0a1f3d] py-12 sm:py-16 lg:py-24">
      <GiantWord word="Trucks" className="right-0 top-0 text-[24vw] text-white/[0.05] lg:text-[15rem]" />
      <div className="relative mx-auto max-w-7xl px-4">
        <Kicker onDark>Transport Types</Kicker>
        <h2 className="mt-4 max-w-3xl font-condensed text-3xl font-bold uppercase leading-[1.02] text-white sm:text-6xl">
          <AnimatedHeadingText scramble segments={[{ text: "Reliable Solutions for Every Truck Operation" }]} />
        </h2>
        <div className="mt-10 flex flex-wrap gap-2" role="tablist" aria-label="Truck types">
          {TRUCK_TYPES.map((tt, i) => (
            <button
              key={tt.name}
              type="button"
              role="tab"
              aria-selected={i === active}
              onClick={() => onSelect(i)}
              className={`rounded-full px-4 py-2.5 font-condensed text-base font-bold uppercase tracking-wider transition-colors ${
                i === active ? "bg-[var(--color-gold)] text-white" : "border border-white/25 text-white/80 hover:border-[#c8102e] hover:text-white"
              }`}
            >
              {tt.name}
            </button>
          ))}
        </div>
        <div className="mt-8 grid items-center gap-8 lg:grid-cols-[auto_1fr_1.1fr]" role="tabpanel">
          <span className="hidden font-condensed text-8xl font-bold text-[var(--color-gold)] lg:block" aria-hidden="true">
            {String(active + 1).padStart(2, "0")}
          </span>
          <div>
            <h3 className="font-serif text-3xl font-bold text-white sm:text-4xl">{t.name} Truck</h3>
            <p className="mt-2 text-xs font-bold uppercase tracking-[0.25em] text-white">{t.tagline}</p>
            <p className="mt-4 leading-relaxed text-white/75">{t.desc}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {t.freight.map((f) => (
                <span key={f} className="rounded-full bg-white/10 px-3 py-1.5 text-[13px] font-semibold text-white/85">{f}</span>
              ))}
            </div>
            <button type="button" onClick={() => onQuote(t.name)} className="mt-7 flex w-full items-center justify-center gap-2 rounded-full border border-white/35 px-6 py-3 font-condensed text-base font-bold uppercase tracking-wider text-white hover:border-[#c8102e] hover:text-white sm:inline-flex sm:w-auto">
              Get a Quote <IconArrow className="h-4 w-4" />
            </button>
          </div>
          <img src={t.img} alt={t.alt} className="h-64 w-full rounded-xl bg-[#e6ecf3] object-contain sm:h-80" style={{ clipPath: "polygon(24px 0, 100% 0, 100% 100%, 0 100%, 0 24px)" }} />
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------- why us --------------------------------- */

const WHY_POINTS = [
  { title: "No Forced Dispatch — Ever", desc: "You always have final say on every load. We present options, you make the call. Your authority, your rules.", icon: <IconShield className="h-6 w-6" /> },
  { title: "24/7 Dispatcher Availability", desc: "Freight doesn't keep office hours and neither do we. Day, night, weekends and holidays — a real dispatcher answers.", icon: <IconClock className="h-6 w-6" /> },
  { title: "A Dedicated Dispatcher Per Truck", desc: "One dispatcher who knows your truck, your lanes and your home-time needs — not a call center lottery.", icon: <IconTruck className="h-6 w-6" /> },
  { title: "Transparent, Simple Pricing", desc: "One percentage of gross, agreed before you start. $0 upfront, no long-term contract, no hidden charges — ever.", icon: <IconCheck className="h-6 w-6" /> },
];

function WhyUs() {
  return (
    <section id="why-us" className="relative scroll-mt-28 overflow-hidden bg-[var(--color-coal)] py-12 sm:py-16 lg:py-24">
      <GiantWord word="Dispatch" className="left-0 top-0 text-[22vw] text-[#0a1f3d]/[0.05] lg:text-[14rem]" />
      <div className="relative mx-auto max-w-7xl px-4">
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <Kicker>Why RoadxSolutions</Kicker>
            <h2 className="mt-4 font-serif text-3xl font-bold text-[var(--color-paper)] sm:text-5xl">
              <AnimatedHeadingText segments={[{ text: "Your Success Is " }, { text: "Our Business", className: "text-[var(--color-gold)]" }]} />
            </h2>
            <p className="mt-5 text-lg leading-relaxed text-[var(--color-mist)]">
              We only win when you win. Our dispatchers work tirelessly to find you the highest-paying loads,
              protect your interests, and give you the support you need to grow your trucking business.
            </p>
            <p className="mt-5 font-condensed text-2xl font-bold uppercase tracking-wide text-[var(--color-paper)]">
              We Dispatch. You Drive. <span className="text-[var(--color-gold)]">We Grow.</span>
            </p>
            <div className="mt-9 space-y-7">
              {WHY_POINTS.map((w) => (
                <div key={w.title} className="flex gap-4">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[var(--color-gold)]/40 bg-[var(--color-gold)]/10 text-[var(--color-gold)]">{w.icon}</span>
                  <div>
                    <h3 className="text-lg font-bold text-[var(--color-paper)]">{w.title}</h3>
                    <p className="mt-1 leading-relaxed text-[var(--color-mist)]">{w.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-4">
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-[var(--color-gold)]/40 bg-gradient-to-br from-[var(--color-gold)]/15 to-transparent p-8 text-center">
              <p className="font-serif text-6xl font-bold text-[var(--color-gold)]">98%</p>
              <p className="mt-2 text-xs font-bold uppercase tracking-[0.25em] text-[var(--color-paper)]/80">Carrier Retention Rate</p>
              <p className="mt-3 max-w-sm text-[var(--color-mist)]">Carriers who start with RoadxSolutions stay with RoadxSolutions — because the loads, the rates and the support actually show up.</p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-6 text-center">
                <p className="font-serif text-4xl font-bold text-[var(--color-gold)]">24/7</p>
                <p className="mt-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--color-paper)]/75">Dispatcher Support</p>
              </div>
              <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-6 text-center">
                <p className="font-serif text-4xl font-bold text-[var(--color-gold)]">$0</p>
                <p className="mt-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--color-paper)]/75">Upfront Cost</p>
              </div>
              <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-6 text-center">
                <p className="font-serif text-4xl font-bold text-[var(--color-gold)]">7</p>
                <p className="mt-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--color-paper)]/75">Truck Types Covered</p>
              </div>
              <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-6 text-center">
                <p className="font-serif text-4xl font-bold text-[var(--color-gold)]">1st</p>
                <p className="mt-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--color-paper)]/75">Week Free to Prove It</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------- calculator ------------------------------- */

const fmt = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

function Calculator() {
  const [gross, setGross] = useState(8000);
  const [feePct, setFeePct] = useState(6);
  const [trucks, setTrucks] = useState(1);
  const calc = useMemo(() => {
    const fee = (gross * feePct) / 100;
    const keep = gross - fee;
    // Monthly is the yearly figure divided by 12 (52 weeks / 12 months) —
    // a flat 4.33 multiplier understated it ($32,562 shown vs $32,587 true
    // at the defaults), so derive it from the same weekly keep instead.
    return { fee: fee * trucks, keep: keep * trucks, month: (keep * trucks * 52) / 12, year: keep * trucks * 52 };
  }, [gross, feePct, trucks]);
  return (
    <section id="calculator" className="scroll-mt-28 bg-white py-12 sm:py-16 text-[var(--color-ink)] lg:py-24">
      <div className="mx-auto max-w-7xl px-4">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div>
            <Kicker dark={false}>Earnings Calculator</Kicker>
            <h2 className="mt-4 font-condensed text-3xl font-bold uppercase leading-[1.05] sm:text-5xl">
              <AnimatedHeadingText segments={[{ text: "See Exactly What" }]} /><br /><AnimatedHeadingText segments={[{ text: "You Keep" }]} />
            </h2>
            <p className="mt-4 max-w-lg text-lg leading-relaxed text-[var(--color-inkdim)]">
              No hidden math. Enter your weekly gross and slide the dispatch fee to the rate on your quote —
              one simple percentage of gross, $0 upfront, and your first payment is only due after your first week of running.
            </p>
            <p className="mt-5 font-condensed text-2xl font-bold uppercase tracking-wide text-[var(--color-ink)]">
              Better Loads. Less Deadhead. <span className="text-[#c8102e]">Bigger Paycheck.</span>
            </p>
            <div className="mt-8 space-y-6">
              <div>
                <label htmlFor="calc-gross" className="flex items-center justify-between font-semibold">
                  Weekly gross per truck <span className="font-condensed text-2xl font-bold text-[#c8102e]">{fmt(gross)}</span>
                </label>
                <input id="calc-gross" type="range" min={2000} max={15000} step={250} value={gross} onChange={(e) => setGross(Number(e.target.value))} className="mt-2 w-full accent-[#c8102e]" aria-label="Weekly gross per truck in dollars" />
              </div>
              <div>
                <label htmlFor="calc-fee" className="flex items-center justify-between font-semibold">
                  Dispatch fee <span className="font-condensed text-2xl font-bold text-[#c8102e]">{feePct}%</span>
                </label>
                <input id="calc-fee" type="range" min={3} max={10} step={0.5} value={feePct} onChange={(e) => setFeePct(Number(e.target.value))} className="mt-2 w-full accent-[#c8102e]" aria-label="Dispatch fee percentage" />
              </div>
              <div>
                <label htmlFor="calc-trucks" className="flex items-center justify-between font-semibold">
                  Number of trucks <span className="font-condensed text-2xl font-bold text-[#c8102e]">{trucks}</span>
                </label>
                <input id="calc-trucks" type="range" min={1} max={20} step={1} value={trucks} onChange={(e) => setTrucks(Number(e.target.value))} className="mt-2 w-full accent-[#c8102e]" aria-label="Number of trucks" />
              </div>
            </div>
          </div>
          <div className="rounded-2xl bg-[#0a1f3d] p-5 text-white sm:p-9">
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-white">Your take-home</p>
            <p className="mt-3 font-serif text-4xl font-bold text-white min-[420px]:text-5xl sm:text-6xl">{fmt(calc.keep)}<span className="text-xl text-white/60"> /week</span></p>
            <dl className="mt-8 space-y-4 border-t border-white/12 pt-6">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <dt className="text-white/70">Dispatch fee ({feePct}% of gross)</dt>
                <dd className="font-condensed text-2xl font-bold text-white">−{fmt(calc.fee)}/wk</dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <dt className="text-white/70">You keep — monthly</dt>
                <dd className="font-condensed text-2xl font-bold">{fmt(calc.month)}</dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <dt className="text-white/70">You keep — yearly</dt>
                <dd className="font-condensed text-2xl font-bold">{fmt(calc.year)}</dd>
              </div>
            </dl>
            <button type="button" onClick={() => scrollToId("quote")} className="mt-8 flex w-full items-center justify-center gap-2 rounded-md bg-[var(--color-gold)] py-3.5 font-condensed text-lg font-bold uppercase tracking-wider text-white hover:bg-[var(--color-goldsoft)]">
              Get My Exact Quote <IconArrow className="h-4 w-4" />
            </button>
            <p className="mt-3 text-center text-[13px] text-white/50">Estimates only — your dispatcher confirms your exact rate before you start.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------- how it works ------------------------------ */

const STEPS = [
  { n: "1", title: "Request Your Quote", desc: "Fill the 60-second form below or message us on WhatsApp. Tell us your truck type, MC and where you like to run." },
  { n: "2", title: "Send Your Setup Documents", desc: "MC Authority Letter, COI, W-9 and NOA — send photos or PDFs. We complete every broker setup packet for you." },
  { n: "3", title: "Meet Your Dispatcher", desc: "A quick call with your dedicated dispatcher to lock in your lanes, rates, home time and load preferences." },
  { n: "4", title: "We Book — You Drive", desc: "Top-paying loads booked and negotiated daily, paperwork handled, 24/7 support on the road. You just drive." },
];

/* --------------------- setup document upload (checklist) -------------------- */

const DOC_UPLOAD_ACCEPT = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";
const DOC_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;

type PickedDoc = { file: File; documentType: string };

function fmtFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function DocUploadForm() {
  const [open, setOpen] = useState(false);
  const guard = useBotGuard();
  useEffect(() => { if (open) guard.reset(); }, [open]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [selectedDocs, setSelectedDocs] = useState<string[]>([]);
  const [picked, setPicked] = useState<PickedDoc[]>([]);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const toggleDoc = (value: string, checked: boolean) => {
    setError("");
    if (checked) {
      setSelectedDocs((prev) => (prev.includes(value) ? prev : [...prev, value]));
    } else {
      setSelectedDocs((prev) => prev.filter((d) => d !== value));
      // Files picked for a document the carrier just unticked are removed,
      // so what uploads always matches the ticked checkboxes.
      setPicked((prev) => prev.filter((p) => p.documentType !== value));
    }
  };

  const upload = useMutation({
    mutationFn: async (): Promise<{ count: number }> => {
      let done = 0;
      for (const p of picked) {
        const { dataBase64 } = await fileToBase64(p.file);
        await api.uploadDocument({
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          documentType: p.documentType as "MC Authority Letter",
          fileName: p.file.name,
          dataBase64,
          ...guard.fields,
        });
        done += 1;
        setProgress(done);
      }
      return { count: done };
    },
    onError: (e) => setError(e instanceof Error ? e.message : "The upload didn't go through — please try again, or send the documents on WhatsApp instead."),
  });

  const onPickFiles = (list: FileList | null, docTypeForFiles: string) => {
    if (!list) return;
    const problems: string[] = [];
    const accepted: PickedDoc[] = [];
    for (const f of Array.from(list)) {
      const okType = /^(application\/pdf|image\/jpeg|image\/png)$/.test(f.type) || /\.(pdf|jpe?g|png)$/i.test(f.name);
      if (!okType) { problems.push(`${f.name} is not a PDF, JPG or PNG`); continue; }
      if (f.size > DOC_UPLOAD_MAX_BYTES) { problems.push(`${f.name} is larger than 10 MB`); continue; }
      if (f.size === 0) { problems.push(`${f.name} is empty`); continue; }
      accepted.push({ file: f, documentType: docTypeForFiles });
    }
    setError(problems.length ? `Some files couldn't be added: ${problems.join("; ")}.` : "");
    if (accepted.length) setPicked((prev) => [...prev, ...accepted]);
    const input = fileInputRefs.current[docTypeForFiles];
    if (input) input.value = "";
  };

  const submit = () => {
    setError("");
    if (!name.trim()) { setError("Please enter your name."); return; }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setError("Please enter a valid email address."); return; }
    if (selectedDocs.length === 0) { setError("Please tick at least one document you are uploading."); return; }
    if (picked.length === 0) { setError("Please choose the file for each document you ticked."); return; }
    const missing = selectedDocs.filter((d) => !picked.some((p) => p.documentType === d));
    if (missing.length > 0) {
      setError(`Please choose a file for: ${missing.map((d) => docUploadLabel(d)).join(", ")}.`);
      return;
    }
    setProgress(0);
    upload.mutate();
  };

  const resetAll = () => {
    upload.reset();
    setSelectedDocs([]);
    setPicked([]);
    setError("");
    setProgress(0);
  };

  return (
    <div className="mt-5 border-t border-[var(--color-line)] pt-5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-center gap-2 rounded-md border-2 border-[var(--color-paper)] py-3 font-condensed text-lg font-bold uppercase tracking-wider text-[var(--color-paper)] transition-colors hover:bg-[var(--color-paper)] hover:text-white"
      >
        <IconUpload className="h-5 w-5" /> Upload Your Documents
        <IconChevron className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-5">
          {upload.isSuccess ? (
            <div className="text-center" role="status">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-gold)]/15 text-[var(--color-gold)]"><IconCheck className="h-6 w-6" /></span>
              <p className="mt-3 font-serif text-xl font-bold text-[var(--color-paper)]">Documents Received!</p>
              <p className="mt-1.5 text-[15px] leading-relaxed text-[var(--color-mist)]">
                We received {upload.data.count} {upload.data.count === 1 ? "document" : "documents"} from you. Our team will review them and reach out shortly to get your setup finished.
              </p>
              <button type="button" onClick={resetAll} className="mt-4 font-condensed text-base font-bold uppercase tracking-wider text-[var(--color-gold)] underline underline-offset-4 hover:text-[var(--color-goldsoft)]">
                Upload more documents
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
              {guard.honeypotInput}
              <div className="space-y-3.5">
                <div>
                  <label className={labelCls} htmlFor="doc-name">Your Name *</label>
                  <input id="doc-name" {...FIELDS.uploadDocument.name} className={inputCls} placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
                </div>
                <div>
                  <label className={labelCls} htmlFor="doc-phone">Phone</label>
                  <input id="doc-phone" {...FIELDS.uploadDocument.phone} className={inputCls} placeholder="(555) 000-0000" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
                </div>
                <div>
                  <label className={labelCls} htmlFor="doc-email">Email *</label>
                  <input id="doc-email" {...FIELDS.uploadDocument.email} className={inputCls} placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                </div>
                <fieldset>
                  <legend className={labelCls}>Which document are you uploading?</legend>
                  <p className="mb-2.5 text-[13px] text-[var(--color-mist)]">Tick every document you are uploading — you can select one or more.</p>
                  <div className="space-y-2">
                    {DOC_UPLOAD_OPTIONS.map((opt) => {
                      const inputId = `doc-check-${opt.label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
                      const isChecked = selectedDocs.includes(opt.value);
                      return (
                        <label
                          key={opt.value}
                          htmlFor={inputId}
                          className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2.5 text-[15px] font-semibold transition-colors ${isChecked ? "border-[var(--color-gold)] bg-[var(--color-gold)]/5 text-[var(--color-paper)]" : "border-[var(--color-line)] bg-white text-[var(--color-paper)] hover:border-[var(--color-gold)]/60"}`}
                        >
                          <input
                            id={inputId}
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => toggleDoc(opt.value, e.target.checked)}
                            className="h-5 w-5 shrink-0 accent-[#c8102e]"
                          />
                          {opt.label}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
                <div>
                  <span className={labelCls} id="doc-file-label">Document files (PDF, JPG or PNG, up to 10 MB each)</span>
                  {selectedDocs.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-[var(--color-line)] px-4 py-3.5 text-center text-[14px] text-[var(--color-mist)]">
                      Tick at least one document above, then choose its file here.
                    </p>
                  ) : (
                    <div className="space-y-2.5" aria-labelledby="doc-file-label">
                      {selectedDocs.map((docValue) => {
                        const fileInputId = `doc-file-${docValue.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
                        const countForDoc = picked.filter((p) => p.documentType === docValue).length;
                        return (
                          <div key={docValue} className="rounded-lg border border-[var(--color-line)] bg-white px-3.5 py-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[15px] font-semibold text-[var(--color-paper)]">{docUploadLabel(docValue)}</span>
                              {countForDoc > 0 && (
                                <span className="text-[13px] font-medium text-[var(--color-mist)]">{countForDoc} {countForDoc === 1 ? "file" : "files"} added</span>
                              )}
                            </div>
                            <input
                              ref={(el) => { fileInputRefs.current[docValue] = el; }}
                              id={fileInputId}
                              type="file"
                              accept={DOC_UPLOAD_ACCEPT}
                              multiple
                              aria-label={`Choose file for ${docUploadLabel(docValue)}`}
                              onChange={(e) => onPickFiles(e.target.files, docValue)}
                              className="sr-only"
                            />
                            <label htmlFor={fileInputId} className="mt-2.5 flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--color-gold)]/60 bg-[var(--color-gold)]/5 px-4 py-3 font-condensed text-base font-bold uppercase tracking-wider text-[var(--color-gold)] hover:bg-[var(--color-gold)]/10">
                              <IconUpload className="h-5 w-5" /> Choose File — {docUploadLabel(docValue)}
                            </label>
                          </div>
                        );
                      })}
                      <p className="text-[13px] text-[var(--color-mist)]">Choose the matching file for each document you ticked. Each file is saved under the document it was added to.</p>
                    </div>
                  )}
                </div>
                {picked.length > 0 && (
                  <ul className="space-y-2" aria-label="Files ready to upload">
                    {picked.map((p, i) => (
                      <li key={`${p.file.name}-${i}`} className="flex items-start justify-between gap-3 rounded-lg border border-[var(--color-line)] bg-white px-3.5 py-2.5">
                        <span className="min-w-0">
                          <span className="block break-words text-[15px] font-semibold text-[var(--color-paper)]">{p.file.name}</span>
                          <span className="block text-[13px] text-[var(--color-mist)]">{docUploadLabel(p.documentType)} · {fmtFileSize(p.file.size)}</span>
                        </span>
                        <button type="button" onClick={() => setPicked((prev) => prev.filter((_, j) => j !== i))} aria-label={`Remove ${p.file.name}`} className="shrink-0 rounded px-2 py-1 text-[13px] font-bold uppercase tracking-wide text-[var(--color-gold)] hover:bg-[var(--color-gold)]/10">
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {error && <p className="mt-3 text-[15px] font-medium text-[#c8102e]" role="alert">{error}</p>}
              <button type="submit" disabled={upload.isPending} className="mt-4 flex w-full items-center justify-center gap-2 rounded-md bg-[var(--color-paper)] py-3 font-condensed text-lg font-bold uppercase tracking-wider text-white hover:brightness-125 disabled:opacity-60">
                <IconUpload className="h-5 w-5" />
                {upload.isPending ? `Uploading ${Math.min(progress + 1, picked.length)} of ${picked.length}…` : picked.length > 1 ? `Upload ${picked.length} Documents` : "Upload Document"}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

function HowItWorks() {
  return (
    <section className="bg-[var(--color-night)] py-12 sm:py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-4">
        <div className="grid gap-12 lg:grid-cols-[1.5fr_1fr]">
          <div>
            <Kicker>Get Started</Kicker>
            <h2 className="mt-4 font-condensed text-3xl font-bold uppercase leading-[1.05] text-[var(--color-paper)] sm:text-5xl">
              <AnimatedHeadingText segments={[{ text: "Rolling in Four Simple Steps" }]} />
            </h2>
            <div className="mt-10 grid gap-5 sm:grid-cols-2">
              {STEPS.map((s) => (
                <article key={s.n} className="rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-6">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--color-gold)] font-condensed text-xl font-bold text-white">{s.n}</span>
                  <h3 className="mt-4 font-serif text-xl font-bold text-[var(--color-paper)]">{s.title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-[var(--color-mist)]">{s.desc}</p>
                </article>
              ))}
            </div>
          </div>
          <aside className="h-fit rounded-xl border border-[var(--color-gold)]/40 bg-[var(--color-panel)] p-7">
            <h3 className="font-condensed text-2xl font-bold uppercase tracking-wide text-[var(--color-paper)]">Setup Documents Checklist</h3>
            <p className="mt-2 text-[15px] text-[var(--color-mist)]">Have these ready and we can start booking your first loads fast:</p>
            <ul className="mt-5 space-y-3">
              {DOCS.map((d) => (
                <li key={d} className="flex items-start gap-3 text-[var(--color-paper)]/90">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border border-[var(--color-gold)]/60 text-[var(--color-gold)]"><IconCheck className="h-3.5 w-3.5" /></span>
                  {d}
                </li>
              ))}
            </ul>
            <a href={WHATSAPP_LINK} target="_blank" rel="noreferrer" className="mt-6 flex items-center justify-center gap-2 rounded-md bg-[#c8102e] py-3 font-condensed text-lg font-bold uppercase tracking-wider text-white hover:brightness-110">
              <IconWhatsApp className="h-5 w-5" /> Send on WhatsApp
            </a>
            <p className="mt-3 text-center text-[13px] text-[var(--color-mist)]">Or email them to {EMAIL}</p>
            <DocUploadForm />
          </aside>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ verify carrier ----------------------------- */

type LookupResult = ApiResponse<typeof api, "lookupCarrier">;

function VerifyCarrier() {
  const [queryType, setQueryType] = useState<"MC" | "USDOT">("MC");
  const [number, setNumber] = useState("");
  const [error, setError] = useState("");
  const lookup = useMutation({
    mutationFn: async () => await api.lookupCarrier({ queryType, number: number.trim() }),
    onError: (e) => setError(e instanceof Error ? e.message : "Lookup failed — try again."),
  });
  const submit = () => {
    setError("");
    if (!/^\d{5,8}$/.test(number.trim())) {
      setError(`Enter a valid ${queryType} number — digits only, 5 to 8 numbers.`);
      return;
    }
    lookup.mutate();
  };
  const r: LookupResult | undefined = lookup.data;
  return (
    <section id="verify" className="scroll-mt-28 bg-[var(--color-cream)] py-12 sm:py-16 text-[var(--color-ink)] lg:py-24">
      <div className="mx-auto max-w-4xl px-4">
        <div className="text-center">
          <div className="flex justify-center"><Kicker dark={false}>Free Carrier Check</Kicker></div>
          <h2 className="mt-4 font-condensed text-3xl font-bold uppercase leading-[1.05] sm:text-5xl"><AnimatedHeadingText segments={[{ text: "Ready to Verify a Carrier?" }]} /></h2>
          <p className="mx-auto mt-4 max-w-2xl text-lg text-[var(--color-inkdim)]">
            Instant carrier check straight from the official FMCSA SAFER database. No sign-up, no cost —
            enter an MC or USDOT number and see authority status before you book.
          </p>
        </div>
        <div className="mt-9 rounded-2xl bg-[#0a1f3d] p-6 text-white shadow-xl sm:p-8">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="flex overflow-hidden rounded-md border border-white/25" role="group" aria-label="Lookup type">
              {(["MC", "USDOT"] as const).map((t) => (
                <button key={t} type="button" onClick={() => setQueryType(t)} aria-pressed={queryType === t} className={`px-5 py-3 font-condensed text-lg font-bold uppercase tracking-wider ${queryType === t ? "bg-[var(--color-gold)] text-white" : "text-white/75 hover:text-white"}`}>
                  {t}
                </button>
              ))}
            </div>
            <label className="sr-only" htmlFor="verify-number">{queryType} number</label>
            <input
              id="verify-number"
              {...FIELDS.lookupCarrier.number}
              inputMode="numeric"
              placeholder={queryType === "MC" ? "e.g. 1630009" : "e.g. 4218222"}
              value={number}
              onChange={(e) => setNumber(e.target.value.replace(/[^\d]/g, ""))}
              onKeyDown={(e) => { if (e.key === "Enter") submit(); }}
              className="min-h-[52px] flex-1 rounded-md border border-white/25 bg-white/10 px-4 text-lg font-semibold tracking-wider text-white placeholder:text-white/40 focus:border-[var(--color-gold)] focus:outline-none"
            />
            <button type="button" onClick={submit} disabled={lookup.isPending} className="flex items-center justify-center gap-2 rounded-md bg-[var(--color-gold)] px-7 py-3 font-condensed text-lg font-bold uppercase tracking-wider text-white hover:bg-[var(--color-goldsoft)] disabled:opacity-60">
              <IconSearch className="h-5 w-5" /> {lookup.isPending ? "Checking…" : "Check Carrier"}
            </button>
          </div>
          {error && <p className="mt-3 text-[15px] font-medium text-red-400" role="alert">{error}</p>}
          {lookup.isError && !error && <p className="mt-3 text-[15px] font-medium text-red-400" role="alert">The lookup didn't go through — check your connection and try again.</p>}
          {r?.status === "not_found" && (
            <div className="mt-5 rounded-lg border border-red-400/40 bg-red-400/10 p-5" role="status">
              <p className="font-bold text-red-300">No carrier found for {queryType} {number.trim()}.</p>
              <p className="mt-1 text-white/75">Double-check the number — a carrier that can't be found in FMCSA records should never be booked. <a href={r.saferUrl} target="_blank" rel="noreferrer" className="font-semibold text-white underline">Open the official SAFER record</a> to confirm.</p>
            </div>
          )}
          {r?.status === "unavailable" && (
            <div className="mt-5 rounded-lg border border-[var(--color-gold)]/40 bg-[var(--color-gold)]/10 p-5" role="status">
              <p className="font-bold text-white">FMCSA SAFER is not responding right now.</p>
              <p className="mt-1 text-white/75">Try again in a moment, or <a href={r.saferUrl} target="_blank" rel="noreferrer" className="font-semibold text-white underline">run this exact lookup on the official SAFER site</a>.</p>
            </div>
          )}
          {r?.status === "found" && r.carrier && (
            <div className="mt-5 rounded-lg border border-white/15 bg-white/5 p-5" role="status">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-words font-serif text-2xl font-bold">{r.carrier.legalName}</p>
                  {r.carrier.dbaName && <p className="break-words text-white/65">DBA: {r.carrier.dbaName}</p>}
                  {r.carrier.physicalAddress && <p className="break-words text-white/65">{r.carrier.physicalAddress}</p>}
                </div>
                <div className="flex min-w-0 max-w-full flex-col items-end gap-1.5">
                  <span className={`max-w-full break-words rounded-full px-3 py-1 text-right text-xs font-bold uppercase tracking-wider ${/ACTIVE/i.test(r.carrier.usdotStatus) ? "bg-emerald-500/20 text-emerald-300" : "bg-red-500/20 text-red-300"}`}>
                    USDOT: {r.carrier.usdotStatus || "—"}
                  </span>
                  <span className={`max-w-full break-words rounded-full px-3 py-1 text-right text-xs font-bold uppercase tracking-wider ${/AUTHORIZED/i.test(r.carrier.authorityStatus) ? "bg-emerald-500/20 text-emerald-300" : "bg-red-500/20 text-red-300"}`}>
                    {r.carrier.authorityStatus ? `Authority: ${r.carrier.authorityStatus}` : "Authority: —"}
                  </span>
                </div>
              </div>
              <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-white/12 pt-4 text-[15px] sm:grid-cols-4">
                <div><dt className="text-white/50">MC Number</dt><dd className="mt-0.5 font-bold">{r.carrier.mcNumber || "—"}</dd></div>
                <div><dt className="text-white/50">Entity Type</dt><dd className="mt-0.5 font-bold">{r.carrier.entityType || "—"}</dd></div>
                <div><dt className="text-white/50">Power Units</dt><dd className="mt-0.5 font-bold">{r.carrier.powerUnits || "—"}</dd></div>
                <div><dt className="text-white/50">Drivers</dt><dd className="mt-0.5 font-bold">{r.carrier.drivers || "—"}</dd></div>
              </dl>
              <p className="mt-4 text-[13px] text-white/50">
                Source: FMCSA SAFER Company Snapshot{r.carrier.mcs150Date ? ` · MCS-150 updated ${r.carrier.mcs150Date}` : ""}.{" "}
                <a href={r.saferUrl} target="_blank" rel="noreferrer" className="font-semibold text-white underline">View the full official record</a>
              </p>
            </div>
          )}
        </div>
        <p className="mt-5 text-center text-[15px] text-[var(--color-inkdim)]">
          Booking freight for your own trucks? Read the vetting guides below — the same checks our dispatch team runs on every broker and carrier.
        </p>
      </div>
    </section>
  );
}

/* ----------------------------------- blog ---------------------------------- */

type BlogPost = ApiResponse<typeof api, "listBlogPosts">["posts"][number];

function blogSummary(content: string): string {
  const first = content.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)[0] ?? content.trim();
  return first.length > 170 ? `${first.slice(0, 167).trimEnd()}…` : first;
}

function Guides() {
  const [openGuide, setOpenGuide] = useState<Guide | null>(null);
  const [openPost, setOpenPost] = useState<BlogPost | null>(null);
  const postsQuery = useQuery({
    queryKey: ["blogPosts"],
    queryFn: async () => await api.listBlogPosts({ limit: 50 }),
  });
  const posts = postsQuery.data?.posts ?? [];
  // Blog publishing is NOT here anymore: like the Owner Inbox, it lives
  // only inside the hidden, passcode-gated owner area (#/owner-inbox), so
  // no visitor ever sees an owner control on the public page.

  return (
    <section id="guides" className="scroll-mt-28 bg-[var(--color-night)] py-12 sm:py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Kicker>Blog &amp; Guides</Kicker>
            <h2 className="mt-4 font-condensed text-3xl font-bold uppercase leading-[1.05] text-[var(--color-paper)] sm:text-5xl">
              <AnimatedHeadingText segments={[{ text: "Carrier Vetting & FMCSA Guides" }]} />
            </h2>
          </div>
          <p className="max-w-sm text-[var(--color-mist)]">
            Plain-English guides from the RoadxSolutions dispatch desk — verify carriers, read FMCSA data, and keep fraud out of your freight.
          </p>
        </div>
        <div className="mt-8 grid gap-4 sm:mt-10 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((p) => (
            <article key={`post-${p.id}`} className="flex flex-col rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-6 hover:border-[var(--color-gold)]/60">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-[var(--color-gold)]/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--color-gold)]">{p.category || "Blog"}</span>
              </div>
              <h3 className="mt-4 font-serif text-xl font-bold leading-snug text-[var(--color-paper)]">{p.title}</h3>
              <p className="mt-2.5 flex-1 text-[15px] leading-relaxed text-[var(--color-mist)]">{blogSummary(p.content)}</p>
              <button type="button" onClick={() => setOpenPost(p)} className="mt-5 inline-flex items-center gap-2 self-start py-1 font-condensed text-base font-bold uppercase tracking-wider text-[var(--color-gold)] hover:text-[var(--color-goldsoft)]" aria-label={`Read blog post: ${p.title}`}>
                Read Post <IconArrow className="h-4 w-4" />
              </button>
            </article>
          ))}
          {GUIDES.map((g) => (
            <article key={g.title} className="flex flex-col rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-6 hover:border-[var(--color-gold)]/60">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-[var(--color-gold)]/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--color-gold)]">{g.category}</span>
              </div>
              <h3 className="mt-4 font-serif text-xl font-bold leading-snug text-[var(--color-paper)]">{g.title}</h3>
              <p className="mt-2.5 flex-1 text-[15px] leading-relaxed text-[var(--color-mist)]">{g.summary}</p>
              <button type="button" onClick={() => setOpenGuide(g)} className="mt-5 inline-flex items-center gap-2 self-start py-1 font-condensed text-base font-bold uppercase tracking-wider text-[var(--color-gold)] hover:text-[var(--color-goldsoft)]" aria-label={`Read guide: ${g.title}`}>
                Read Guide <IconArrow className="h-4 w-4" />
              </button>
            </article>
          ))}
        </div>

      </div>
      {openGuide && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={openGuide.title}>
          <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-[var(--color-panel)] p-6 sm:rounded-2xl sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="rounded-full bg-[var(--color-gold)]/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--color-gold)]">{openGuide.category}</span>
              </div>
              <button type="button" onClick={() => setOpenGuide(null)} className="rounded-md border border-[var(--color-line)] px-3 py-1.5 text-[var(--color-paper)]" aria-label="Close guide">✕</button>
            </div>
            <h3 className="mt-4 font-serif text-3xl font-bold leading-tight text-[var(--color-paper)]">{openGuide.title}</h3>
            <p className="mt-4 leading-relaxed text-[var(--color-paper)]/85">{openGuide.intro}</p>
            <ul className="mt-5 space-y-3">
              {openGuide.points.map((p) => (
                <li key={p} className="flex items-start gap-3 leading-relaxed text-[var(--color-mist)]">
                  <IconCheck className="mt-1 h-5 w-5 shrink-0 text-[var(--color-gold)]" /> {p}
                </li>
              ))}
            </ul>
            <div className="mt-7 rounded-lg border border-[var(--color-gold)]/40 bg-[var(--color-gold)]/10 p-5">
              <p className="font-bold text-[var(--color-paper)]">Run this check the easy way</p>
              <p className="mt-1 text-[15px] text-[var(--color-mist)]">Use the free carrier check above — it pulls the live FMCSA SAFER record for any MC or USDOT number.</p>
              <button type="button" onClick={() => { setOpenGuide(null); scrollToId("verify"); }} className="mt-3 rounded-md bg-[var(--color-gold)] px-5 py-2.5 font-condensed text-base font-bold uppercase tracking-wider text-white">
                Verify a Carrier — Free
              </button>
            </div>
          </div>
        </div>
      )}
      {openPost && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={openPost.title}>
          <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-[var(--color-panel)] p-6 sm:rounded-2xl sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="rounded-full bg-[var(--color-gold)]/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--color-gold)]">{openPost.category || "Blog"}</span>
              </div>
              <button type="button" onClick={() => setOpenPost(null)} className="rounded-md border border-[var(--color-line)] px-3 py-1.5 text-[var(--color-paper)]" aria-label="Close blog post">✕</button>
            </div>
            <h3 className="mt-4 font-serif text-3xl font-bold leading-tight text-[var(--color-paper)]">{openPost.title}</h3>
            <div className="mt-4 space-y-4">
              {openPost.content.split(/\n\s*\n/).map((para) => para.trim()).filter(Boolean).map((para, i) => (
                <p key={i} className="leading-relaxed text-[var(--color-paper)]/85">{para}</p>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/* --------------------------------- reviews --------------------------------- */

// Google-reviews style (owner's request, 2026-11-27): a summary header
// with the big average score, amber stars and per-star rating bars, then
// a grid of review cards — coloured initial avatar, reviewer name, truck
// type + relative time, amber stars, plain review text — exactly the way
// reviews read on Google Maps. Visitors can add their own review with
// the Add a Review form; those are stored server-side (reviews table)
// and appear at the top of the list right away.

const AVATAR_COLORS = ["#7b1fa2", "#1976d2", "#388e3c", "#e64a19", "#5d4037", "#0097a7", "#c2185b", "#303f9f", "#00897b", "#6d4c41"];

function avatarColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length] ?? "#1976d2";
}

function reviewerInitials(name: string): string {
  return name.split(" ").map((w) => w[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
}

function StarsRow({ rating, className }: { rating: number; className?: string }) {
  return (
    <span className={`flex gap-0.5 ${className ?? ""}`} role="img" aria-label={`Rated ${rating} out of 5 stars`}>
      {Array.from({ length: 5 }).map((_, s) => (
        <span key={s} className={s < rating ? "text-[#fbbc04]" : "text-[#dadce0]"}>
          <IconStar className="h-[18px] w-[18px]" />
        </span>
      ))}
    </span>
  );
}

// Relative time for a stored review, Google style ("3 days ago").
function reviewTimeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const mins = Math.max(0, Math.floor((Date.now() - then) / 60000));
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks} week${weeks === 1 ? "" : "s"} ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} month${months === 1 ? "" : "s"} ago`;
  const years = Math.floor(days / 365);
  return `${years} year${years === 1 ? "" : "s"} ago`;
}

type DisplayReview = { name: string; truck?: string; rating: number; time: string; text: string };

function ReviewCard({ r }: { r: DisplayReview }) {
  return (
    <article className="flex flex-col rounded-2xl border border-[#dadce0] bg-white p-5 text-left shadow-[0_1px_2px_rgba(60,64,67,0.12)]">
      <div className="flex items-center gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[15px] font-medium text-white"
          style={{ backgroundColor: avatarColor(r.name) }}
          aria-hidden="true"
        >
          {reviewerInitials(r.name)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[15px] font-medium leading-tight text-[#202124]">{r.name}</p>
          <p className="mt-0.5 truncate text-[13px] leading-tight text-[#5f6368]">{[r.truck, r.time].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      <StarsRow rating={r.rating} className="mt-3" />
      <p className="mt-2 text-[15px] leading-relaxed text-[#3c4043]">{r.text}</p>
    </article>
  );
}

const REVIEW_TRUCK_TYPES = ["Dry Van", "Reefer", "Flatbed", "Step Deck", "Power Only", "Box Truck", "Hotshot", "Semi / Other"] as const;

function Testimonials() {
  const queryClient = useQueryClient();
  const [showAll, setShowAll] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const guard = useBotGuard();
  const [draft, setDraft] = useState<{ name: string; truckType: string; rating: number; text: string }>({ name: "", truckType: "Dry Van", rating: 5, text: "" });
  const [formError, setFormError] = useState("");
  const [justAdded, setJustAdded] = useState(false);

  const reviewsQuery = useQuery({
    queryKey: ["visitorReviews"],
    queryFn: async () => await api.listReviews({ limit: 100 }),
  });
  const submitted: DisplayReview[] = (reviewsQuery.data?.reviews ?? []).map((r) => ({
    name: r.name,
    truck: r.truckType || undefined,
    rating: r.rating,
    time: reviewTimeAgo(r.createdAt),
    text: r.text,
  }));
  const builtIn: DisplayReview[] = TESTIMONIALS.map((t) => ({ name: t.name, truck: t.truck, rating: t.rating, time: t.time, text: t.quote }));
  const all = [...submitted, ...builtIn];

  const total = all.length;
  const average = total > 0 ? all.reduce((sum, r) => sum + r.rating, 0) / total : 0;
  const starCounts = [5, 4, 3, 2, 1].map((star) => ({ star, count: all.filter((r) => r.rating === star).length }));
  const visible = showAll ? all : all.slice(0, 9);

  const addReview = useMutation({
    mutationFn: async () =>
      await api.submitReview({
        name: draft.name,
        truckType: draft.truckType as (typeof REVIEW_TRUCK_TYPES)[number],
        rating: draft.rating,
        text: draft.text,
        ...guard.fields,
      }),
    onSuccess: () => {
      setJustAdded(true);
      setFormError("");
      setDraft({ name: "", truckType: "Dry Van", rating: 5, text: "" });
      setShowAll(true);
      void queryClient.invalidateQueries({ queryKey: ["visitorReviews"] });
    },
    onError: (e) => {
      setJustAdded(false);
      setFormError(e instanceof Error ? e.message : "Your review could not be added — please try again.");
    },
  });
  const submitReviewForm = () => {
    setJustAdded(false);
    if (!draft.name.trim()) { setFormError("Please add your name."); return; }
    if (!draft.text.trim()) { setFormError("Please write your review."); return; }
    setFormError("");
    addReview.mutate();
  };

  return (
    <section id="reviews" className="scroll-mt-28 bg-white py-12 sm:py-16 text-[var(--color-ink)] lg:py-24">
      <div className="mx-auto max-w-7xl px-4">
        <div className="mx-auto max-w-2xl text-center">
          <div className="flex justify-center"><Kicker dark={false}>Carrier Reviews</Kicker></div>
          <h2 className="mt-4 font-serif text-3xl font-bold sm:text-5xl"><AnimatedHeadingText segments={[{ text: "What Carriers Say About " }, { text: "RoadxSolutions", className: "text-[#c8102e]" }]} /></h2>
          <p className="mt-4 text-lg text-[var(--color-inkdim)]">Real feedback from the owner-operators and small fleets who run with us every week.</p>
        </div>

        {/* Google-style summary: big average, stars, rating bars, add-a-review */}
        <div className="mx-auto mt-11 max-w-3xl rounded-2xl border border-[#dadce0] bg-white p-6 shadow-[0_1px_2px_rgba(60,64,67,0.12)] sm:p-8">
          <div className="flex flex-col items-center gap-8 sm:flex-row sm:gap-12">
            <div className="flex flex-col items-center text-center">
              <p className="text-6xl font-medium leading-none text-[#202124]">{average.toFixed(1)}</p>
              <StarsRow rating={Math.round(average)} className="mt-3" />
              <p className="mt-2 text-sm text-[#5f6368]">{total} review{total === 1 ? "" : "s"}</p>
            </div>
            <div className="w-full flex-1 space-y-1.5" aria-hidden="true">
              {starCounts.map(({ star, count }) => (
                <div key={star} className="flex items-center gap-3">
                  <span className="w-3 text-sm text-[#5f6368]">{star}</span>
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#e8eaed]">
                    <div className="h-full rounded-full bg-[#fbbc04]" style={{ width: total > 0 ? `${(count / total) * 100}%` : "0%" }} />
                  </div>
                  <span className="w-6 text-right text-sm text-[#5f6368]">{count}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3 border-t border-[#e8eaed] pt-6">
            <button
              type="button"
              onClick={() => { setFormOpen((v) => !v); setJustAdded(false); }}
              aria-expanded={formOpen}
              className="rounded-full bg-[#0a1f3d] px-6 py-3 font-condensed text-base font-bold uppercase tracking-wider text-white hover:bg-[#123058]"
            >
              {formOpen ? "Close the Form" : "Add a Review"}
            </button>
            <p className="text-sm text-[#5f6368]">Run with us? Share your experience.</p>
          </div>

          {formOpen && (
            <form
              className="mt-6 space-y-3.5 border-t border-[#e8eaed] pt-6 text-left"
              onSubmit={(e) => { e.preventDefault(); submitReviewForm(); }}
              noValidate
            >
              {guard.honeypotInput}
              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className={labelCls} htmlFor="review-name">Your Name *</label>
                  <input id="review-name" {...FIELDS.submitReview.name} className={inputCls} placeholder="e.g. Mike Thompson" value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="review-truck">Truck Type</label>
                  <select id="review-truck" className={inputCls} value={draft.truckType} onChange={(e) => setDraft((d) => ({ ...d, truckType: e.target.value }))}>
                    {REVIEW_TRUCK_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <span className={labelCls} id="review-rating-label">Your Rating *</span>
                <div className="mt-1 flex gap-1" role="radiogroup" aria-labelledby="review-rating-label">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={draft.rating === n}
                      aria-label={`${n} star${n === 1 ? "" : "s"}`}
                      onClick={() => setDraft((d) => ({ ...d, rating: n }))}
                      className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-[#f1f3f4]"
                    >
                      <span className={n <= draft.rating ? "text-[#fbbc04]" : "text-[#dadce0]"}>
                        <IconStar className="h-7 w-7" />
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelCls} htmlFor="review-text">Your Review *</label>
                <textarea id="review-text" {...FIELDS.submitReview.text} className={`${inputCls} min-h-28`} placeholder="How has dispatch been for you? Loads, rates, communication…" value={draft.text} onChange={(e) => setDraft((d) => ({ ...d, text: e.target.value }))} />
              </div>
              {formError && <p className="text-[15px] font-semibold text-[#c8102e]" role="alert">{formError}</p>}
              {justAdded && (
                <p className="flex items-center gap-2 text-[15px] font-semibold text-[var(--color-paper)]" role="status">
                  <IconCheck className="h-5 w-5 text-[var(--color-gold)]" /> Thank you — your review is waiting for the owner's approval and will appear here once approved.
                </p>
              )}
              <button
                type="submit"
                disabled={addReview.isPending}
                className="rounded-full bg-[var(--color-gold)] px-7 py-3 font-condensed text-base font-bold uppercase tracking-wider text-white hover:bg-[var(--color-goldsoft)] disabled:opacity-60"
              >
                {addReview.isPending ? "Posting…" : "Post Review"}
              </button>
            </form>
          )}
        </div>

        <div className="mx-auto mt-8 grid max-w-6xl gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((r, i) => (
            <ReviewCard key={`${r.name}-${i}`} r={r} />
          ))}
        </div>

        {!showAll && all.length > 9 && (
          <div className="mt-8 text-center">
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="rounded-full border border-[#dadce0] px-6 py-3 font-condensed text-base font-bold uppercase tracking-wider text-[#0a1f3d] hover:border-[#0a1f3d]"
            >
              Show All {total} Reviews
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

/* ----------------------------------- FAQ ----------------------------------- */

function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <section id="faq" className="scroll-mt-28 bg-[var(--color-coal)] py-12 sm:py-16 lg:py-24">
      <div className="mx-auto max-w-4xl px-4">
        <div className="text-center">
          <div className="flex justify-center"><Kicker>FAQ</Kicker></div>
          <h2 className="mt-4 font-condensed text-3xl font-bold uppercase text-[var(--color-paper)] sm:text-5xl"><AnimatedHeadingText scramble segments={[{ text: "Questions, Answered Straight" }]} /></h2>
        </div>
        <div className="mt-10 divide-y divide-[var(--color-line)] rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)]">
          {FAQS.map((f, i) => (
            <div key={f.q}>
              <button type="button" onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i} className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left">
                <span className="font-serif text-lg font-bold text-[var(--color-paper)]">{f.q}</span>
                <IconChevron className={`h-5 w-5 shrink-0 text-[var(--color-gold)] transition-transform ${open === i ? "rotate-180" : ""}`} />
              </button>
              {open === i && <p className="px-6 pb-6 leading-relaxed text-[var(--color-mist)]">{f.a}</p>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* -------------------------------- quote form ------------------------------- */

const inputCls = "w-full rounded-lg border border-[#dbe1ea] bg-white px-4 py-3 text-[#0a1f3d] shadow-sm placeholder:text-[#8a97a8] focus:border-[#c8102e] focus:outline-none focus:ring-2 focus:ring-[#c8102e]/20";
const labelCls = "mb-1.5 block text-[13px] font-bold uppercase tracking-wider text-[#4c5a70]";

function QuoteForm({ truckType, setTruckType }: { truckType: string; setTruckType: (v: string) => void }) {
  const [form, setForm] = useState({ name: "", company: "", phone: "", email: "", mcNumber: "", truckCount: "1", currentLocation: "", preferredLanes: "", message: "" });
  const [error, setError] = useState("");
  const guard = useBotGuard();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const submitQuote = useMutation({
    mutationFn: async () =>
      await api.submitQuote({
        name: form.name,
        company: form.company,
        phone: form.phone,
        email: form.email,
        mcNumber: form.mcNumber,
        truckType: truckType as "Dry Van",
        truckCount: Math.max(1, Number(form.truckCount) || 1),
        currentLocation: form.currentLocation,
        preferredLanes: form.preferredLanes,
        message: form.message,
        ...guard.fields,
      }),
    onError: (e) => setError(e instanceof Error ? e.message : "Something went wrong — please try again or reach us on WhatsApp."),
  });
  const submit = () => {
    setError("");
    if (!form.name.trim()) { setError("Please enter your name."); return; }
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) { setError("Please enter a valid email address."); return; }
    submitQuote.mutate();
  };
  return (
    <section id="quote" className="relative scroll-mt-28 overflow-hidden py-12 sm:py-16 lg:py-24">
      <img src={heroImg} alt="" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-[#0a1f3d]/95" />
      <GiantWord word="Quote" className="right-0 top-0 text-[24vw] text-white/[0.05] lg:text-[15rem]" />
      <div className="relative mx-auto max-w-7xl px-4">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.3fr]">
          <div>
            <Kicker onDark>Get a Quote</Kicker>
            <h2 className="mt-4 font-serif text-3xl font-bold leading-tight text-white sm:text-5xl">
              <AnimatedHeadingText segments={[{ text: "Get Started Today — " }, { text: "$0 Upfront", className: "text-[#c8102e]" }]} />
            </h2>
            <p className="mt-4 text-lg leading-relaxed text-white/75">
              Tell us about your truck and we'll come back with your exact dispatch rate and a first load plan.
              No contract, no pressure — judge us on our work.
            </p>
            <ul className="mt-7 space-y-3.5">
              {["Reply within one business day — usually much faster", "Your exact % rate confirmed before you start", "First payment only after your first week of running", "No long-term contract — cancel anytime"].map((p) => (
                <li key={p} className="flex items-start gap-3 text-white/90">
                  <IconCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#c8102e]" /> {p}
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href={WHATSAPP_LINK} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-md bg-[#c8102e] px-5 py-3 font-condensed text-lg font-bold uppercase tracking-wider text-white hover:brightness-110">
                <IconWhatsApp className="h-5 w-5" /> WhatsApp Us
              </a>
              <a href={`mailto:${EMAIL}`} className="flex items-center gap-2 rounded-md border border-white/30 px-5 py-3 font-condensed text-lg font-bold uppercase tracking-wider text-white hover:border-[#c8102e] hover:text-white">
                <IconMail className="h-5 w-5" /> Email Us
              </a>
            </div>
            {/* $120 Flat Fee sale offer (moved here from the hero at the
                owner's request, 2026-11-27 — it sits with the pricing /
                get-started pitch, right next to the quote form). */}
            <div className="mt-9 border-t border-white/15 pt-7">
              <p className="font-condensed text-lg font-bold uppercase tracking-[0.22em] text-[#ffb3c0] sm:text-xl">
                Sale — Just $120 · <span className="text-white">50% Off</span>
              </p>
              <FlatFeeClaim />
            </div>
          </div>
          <div className="rounded-2xl border border-[#dbe1ea] bg-white p-6 shadow-2xl shadow-black/40 sm:p-8">
            {submitQuote.isSuccess ? (
              <div className="flex h-full flex-col items-center justify-center py-10 text-center" role="status">
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--color-gold)]/15 text-[var(--color-gold)]"><IconCheck className="h-8 w-8" /></span>
                <h3 className="mt-5 font-serif text-3xl font-bold text-[var(--color-paper)]">Request Received!</h3>
                <p className="mt-3 max-w-md leading-relaxed text-[var(--color-mist)]">
                  Your reference number is <strong className="text-[var(--color-gold)]">RX-{submitQuote.data.id}</strong>.
                  Our dispatch team will reach out shortly with your rate and first load plan. Need us faster? Message us on WhatsApp any time — we're 24/7.
                </p>
                <a href={WHATSAPP_LINK} target="_blank" rel="noreferrer" className="mt-6 flex items-center gap-2 rounded-md bg-[#c8102e] px-5 py-3 font-condensed text-lg font-bold uppercase tracking-wider text-white">
                  <IconWhatsApp className="h-5 w-5" /> Continue on WhatsApp
                </a>
              </div>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
                {guard.honeypotInput}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelCls} htmlFor="q-name">Your Name *</label>
                    <input id="q-name" {...FIELDS.submitQuote.name} className={inputCls} placeholder="Full name" value={form.name} onChange={set("name")} autoComplete="name" />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="q-company">Company Name</label>
                    <input id="q-company" {...FIELDS.submitQuote.company} className={inputCls} placeholder="e.g. ABC Trucking LLC" value={form.company} onChange={set("company")} autoComplete="organization" />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="q-phone">Phone</label>
                    <input id="q-phone" {...FIELDS.submitQuote.phone} className={inputCls} placeholder="(555) 000-0000" value={form.phone} onChange={set("phone")} autoComplete="tel" />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="q-email">Email *</label>
                    <input id="q-email" {...FIELDS.submitQuote.email} className={inputCls} placeholder="you@company.com" value={form.email} onChange={set("email")} autoComplete="email" />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="q-mc">MC Number</label>
                    <input id="q-mc" {...FIELDS.submitQuote.mcNumber} className={inputCls} placeholder="MC-" value={form.mcNumber} onChange={set("mcNumber")} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="q-type">Truck Type *</label>
                    <select id="q-type" className={`${inputCls} appearance-none [&>option]:text-black`} value={truckType} onChange={(e) => setTruckType(e.target.value)} aria-label="Truck type">
                      {["Dry Van", "Reefer", "Flatbed", "Step Deck", "Power Only", "Box Truck", "Hotshot", "Semi / Other"].map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="q-count">Number of Trucks</label>
                    <input id="q-count" {...FIELDS.submitQuote.truckCount} className={inputCls} value={form.truckCount} onChange={set("truckCount")} inputMode="numeric" />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="q-loc">Current Location</label>
                    <input id="q-loc" {...FIELDS.submitQuote.currentLocation} className={inputCls} placeholder="City, State" value={form.currentLocation} onChange={set("currentLocation")} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelCls} htmlFor="q-lanes">Preferred Lanes / Regions</label>
                    <input id="q-lanes" {...FIELDS.submitQuote.preferredLanes} className={inputCls} placeholder="e.g. Midwest, Southeast, TX triangle, nationwide" value={form.preferredLanes} onChange={set("preferredLanes")} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelCls} htmlFor="q-msg">Anything We Should Know?</label>
                    <textarea id="q-msg" {...FIELDS.submitQuote.message} className={`${inputCls} min-h-24 resize-y`} placeholder="Home time, trailer size, factoring company, current dispatcher problems…" value={form.message} onChange={set("message")} />
                  </div>
                </div>
                {error && <p className="mt-4 text-[15px] font-medium text-red-600" role="alert">{error}</p>}
                <button type="submit" disabled={submitQuote.isPending} className="mt-6 w-full rounded-md bg-[var(--color-gold)] py-4 font-condensed text-xl font-bold uppercase tracking-wider text-white hover:bg-[var(--color-goldsoft)] disabled:opacity-60">
                  {submitQuote.isPending ? "Sending…" : "Request My Free Quote"}
                </button>
                <p className="mt-3 text-center text-[13px] text-[#8a97a8]">No spam, no obligation. Your details go only to the RoadxSolutions dispatch team.</p>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/* --------------------------------- contact --------------------------------- */

function Contact() {
  const [form, setForm] = useState({ name: "", email: "", phone: "", subject: "", message: "" });
  const [error, setError] = useState("");
  const guard = useBotGuard();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const send = useMutation({
    mutationFn: async () => await api.submitContact({ name: form.name, email: form.email, phone: form.phone, subject: form.subject, message: form.message, ...guard.fields }),
    onError: (e) => setError(e instanceof Error ? e.message : "Something went wrong — please try again."),
  });
  const submit = () => {
    setError("");
    if (!form.name.trim()) { setError("Please enter your name."); return; }
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) { setError("Please enter a valid email address."); return; }
    if (!form.message.trim()) { setError("Please write a message."); return; }
    send.mutate();
  };
  const card = "rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-6";
  return (
    <section id="contact" className="scroll-mt-28 bg-[var(--color-night)] py-12 sm:py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-4">
        <Kicker>Contact Us</Kicker>
        <h2 className="mt-4 font-condensed text-3xl font-bold uppercase text-[var(--color-paper)] sm:text-5xl"><AnimatedHeadingText segments={[{ text: "Talk to a Real Dispatcher" }]} /></h2>
        <div className="mt-10 grid gap-5 lg:grid-cols-[1fr_1.2fr]">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <div className={card}>
              <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-[var(--color-gold)]/12 text-[var(--color-gold)]"><IconMail className="h-5 w-5" /></span>
              <h3 className="mt-4 font-bold text-[var(--color-paper)]">Email Us</h3>
              <a href={`mailto:${EMAIL}`} className="mt-1 block break-all text-[15px] text-[var(--color-mist)] hover:text-[var(--color-gold)]">{EMAIL}</a>
            </div>
            <div className={card}>
              <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-[var(--color-gold)]/12 text-[var(--color-gold)]"><IconWhatsApp className="h-5 w-5" /></span>
              <h3 className="mt-4 font-bold text-[var(--color-paper)]">WhatsApp &amp; Call</h3>
              <a href={WHATSAPP_LINK} target="_blank" rel="noreferrer" className="mt-1 block text-[15px] text-[var(--color-mist)] hover:text-[var(--color-gold)]">{WHATSAPP_DISPLAY}</a>
              <a href={TEL_LINK} className="text-[15px] text-[var(--color-mist)] hover:text-[var(--color-gold)]">Tap to call</a>
            </div>
            <div className={`${card} sm:col-span-2`}>
              <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-[var(--color-gold)]/12 text-[var(--color-gold)]"><IconClock className="h-5 w-5" /></span>
              <h3 className="mt-4 font-bold text-[var(--color-paper)]">Working Hours</h3>
              <p className="mt-1 text-[13px] text-[var(--color-mist)]">Central Time (CT) · Katy, TX</p>
              <dl className="mt-2 space-y-1.5 text-[15px] text-[var(--color-mist)]">
                <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5"><dt>Monday – Friday</dt><dd className="font-semibold text-[var(--color-paper)]/85">8:00 AM – 5:00 PM CT</dd></div>
                <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5"><dt>Saturday – Sunday</dt><dd className="font-semibold text-[var(--color-paper)]/85">8:00 AM – 12:00 PM CT</dd></div>
                <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 border-t border-[var(--color-line)] pt-2"><dt>After-hours dispatch</dt><dd className="font-bold text-[var(--color-gold)]">24/7 — every day</dd></div>
              </dl>
            </div>
            <div className={`${card} sm:col-span-2`}>
              <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-[var(--color-gold)]/12 text-[var(--color-gold)]"><IconPin className="h-5 w-5" /></span>
              <h3 className="mt-4 font-bold text-[var(--color-paper)]">Our Office</h3>
              <address className="mt-1 text-[15px] not-italic leading-relaxed text-[var(--color-mist)]">
                {ADDRESS_LINE1}<br />{ADDRESS_LINE2}
              </address>
              <a href={MAPS_LINK} target="_blank" rel="noreferrer" className="mt-2 inline-block text-[15px] font-semibold text-[var(--color-gold)] hover:text-[var(--color-goldsoft)]">Get directions</a>
            </div>
          </div>
          <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-6 sm:p-8">
            {send.isSuccess ? (
              <div className="flex h-full flex-col items-center justify-center py-8 text-center" role="status">
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--color-gold)]/15 text-[var(--color-gold)]"><IconCheck className="h-7 w-7" /></span>
                <h3 className="mt-4 font-serif text-2xl font-bold text-[var(--color-paper)]">Message Sent</h3>
                <p className="mt-2 max-w-sm text-[var(--color-mist)]">Thanks for reaching out — we'll reply by email shortly. For anything urgent, WhatsApp gets a 24/7 answer.</p>
              </div>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
                {guard.honeypotInput}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelCls} htmlFor="c-name">Your Name *</label>
                    <input id="c-name" {...FIELDS.submitContact.name} className={inputCls} value={form.name} onChange={set("name")} autoComplete="name" />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="c-email">Email *</label>
                    <input id="c-email" {...FIELDS.submitContact.email} className={inputCls} value={form.email} onChange={set("email")} autoComplete="email" />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="c-phone">Phone</label>
                    <input id="c-phone" {...FIELDS.submitContact.phone} className={inputCls} value={form.phone} onChange={set("phone")} autoComplete="tel" />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="c-subject">Subject</label>
                    <input id="c-subject" {...FIELDS.submitContact.subject} className={inputCls} value={form.subject} onChange={set("subject")} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelCls} htmlFor="c-msg">Message *</label>
                    <textarea id="c-msg" {...FIELDS.submitContact.message} className={`${inputCls} min-h-28 resize-y`} value={form.message} onChange={set("message")} />
                  </div>
                </div>
                {error && <p className="mt-4 text-[15px] font-medium text-red-600" role="alert">{error}</p>}
                <button type="submit" disabled={send.isPending} className="mt-5 w-full rounded-md bg-[var(--color-gold)] py-3.5 font-condensed text-lg font-bold uppercase tracking-wider text-white hover:bg-[var(--color-goldsoft)] disabled:opacity-60">
                  {send.isPending ? "Sending…" : "Send Message"}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------- owner inbox ------------------------------ */

type InboxQuote = ApiResponse<typeof api, "listQuoteRequests">["requests"][number];
type InboxMessage = ApiResponse<typeof api, "listContactMessages">["messages"][number];
type InboxDocument = ApiResponse<typeof api, "listDocumentUploads">["documents"][number];

// Inbox timestamps are creation instants; the site shows its times in
// Katy, TX time (US Central), so the inbox does the same.
function fmtInboxDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d)} CT`;
}

function InboxField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-bold uppercase tracking-wider text-[#4c5a70]">{label}</dt>
      <dd className="mt-0.5 break-words text-[15px] text-[var(--color-paper)]">{children}</dd>
    </div>
  );
}

function QuoteCard({ q }: { q: InboxQuote }) {
  return (
    <article className="rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-serif text-xl font-bold leading-snug text-[var(--color-paper)]">{q.name}</h3>
          {q.company && <p className="text-[15px] text-[var(--color-mist)]">{q.company}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <span className="rounded-full bg-[var(--color-gold)]/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--color-gold)]">{q.status}</span>
          <span className="text-[13px] text-[var(--color-mist)]">{fmtInboxDate(q.createdAt)}</span>
        </div>
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {q.phone && (
          <InboxField label="Phone">
            <a href={`tel:${q.phone.replace(/[^+\d]/g, "")}`} className="font-semibold text-[var(--color-gold)] hover:text-[var(--color-goldsoft)]">{q.phone}</a>
          </InboxField>
        )}
        <InboxField label="Email">
          <a href={`mailto:${q.email}`} className="break-all font-semibold text-[var(--color-gold)] hover:text-[var(--color-goldsoft)]">{q.email}</a>
        </InboxField>
        {q.mcNumber && <InboxField label="MC Number">{q.mcNumber}</InboxField>}
        <InboxField label="Truck">{q.truckType} · {q.truckCount} {q.truckCount === 1 ? "truck" : "trucks"}</InboxField>
        {q.currentLocation && <InboxField label="Current Location">{q.currentLocation}</InboxField>}
        {q.preferredLanes && <InboxField label="Preferred Lanes">{q.preferredLanes}</InboxField>}
      </dl>
      {q.message && (
        <p className="mt-4 whitespace-pre-wrap rounded-lg bg-[var(--color-panel2)] p-4 text-[15px] leading-relaxed text-[var(--color-paper)]/85">{q.message}</p>
      )}
    </article>
  );
}

function MessageCard({ m }: { m: InboxMessage }) {
  return (
    <article className="rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-serif text-xl font-bold leading-snug text-[var(--color-paper)]">{m.subject || "Message from the website"}</h3>
          <p className="text-[15px] text-[var(--color-mist)]">From {m.name}</p>
        </div>
        <span className="shrink-0 text-[13px] text-[var(--color-mist)]">{fmtInboxDate(m.createdAt)}</span>
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <InboxField label="Email">
          <a href={`mailto:${m.email}`} className="break-all font-semibold text-[var(--color-gold)] hover:text-[var(--color-goldsoft)]">{m.email}</a>
        </InboxField>
        {m.phone && (
          <InboxField label="Phone">
            <a href={`tel:${m.phone.replace(/[^+\d]/g, "")}`} className="font-semibold text-[var(--color-gold)] hover:text-[var(--color-goldsoft)]">{m.phone}</a>
          </InboxField>
        )}
      </dl>
      <p className="mt-4 whitespace-pre-wrap rounded-lg bg-[var(--color-panel2)] p-4 text-[15px] leading-relaxed text-[var(--color-paper)]/85">{m.message}</p>
    </article>
  );
}

function DocumentCard({ d }: { d: InboxDocument }) {
  return (
    <article className="rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="rounded-full bg-[var(--color-gold)]/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--color-gold)]">{d.documentType}</span>
          <h3 className="mt-3 break-all font-serif text-xl font-bold leading-snug text-[var(--color-paper)]">{d.fileName}</h3>
          <p className="text-[15px] text-[var(--color-mist)]">Uploaded by {d.name} · {fmtFileSize(d.fileSize)}</p>
        </div>
        <span className="shrink-0 text-[13px] text-[var(--color-mist)]">{fmtInboxDate(d.createdAt)}</span>
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <InboxField label="Email">
          <a href={`mailto:${d.email}`} className="break-all font-semibold text-[var(--color-gold)] hover:text-[var(--color-goldsoft)]">{d.email}</a>
        </InboxField>
        {d.phone && (
          <InboxField label="Phone">
            <a href={`tel:${d.phone.replace(/[^+\d]/g, "")}`} className="font-semibold text-[var(--color-gold)] hover:text-[var(--color-goldsoft)]">{d.phone}</a>
          </InboxField>
        )}
      </dl>
      <a
        href={d.downloadUrl}
        target="_blank"
        rel="noreferrer"
        className="mt-5 inline-flex items-center gap-2 rounded-md bg-[var(--color-gold)] px-5 py-2.5 font-condensed text-base font-bold uppercase tracking-wider text-white hover:bg-[var(--color-goldsoft)]"
        aria-label={`Download ${d.fileName}`}
      >
        <IconUpload className="h-4 w-4 rotate-180" /> Download File
      </a>
    </article>
  );
}

type InboxTab = "quotes" | "messages" | "documents" | "blog" | "flatfee" | "drivers" | "reviews";

type InboxFlatFeeLead = ApiResponse<typeof api, "listFlatFeeLeads">["leads"][number];

function FlatFeeLeadCard({ lead }: { lead: InboxFlatFeeLead }) {
  return (
    <article className="rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-serif text-xl font-bold leading-snug text-[var(--color-paper)]">{lead.name}</h3>
          <p className="text-[15px] text-[var(--color-mist)]">$120 Flat Fee claim</p>
        </div>
        <span className="shrink-0 text-[13px] text-[var(--color-mist)]">{fmtInboxDate(lead.createdAt)}</span>
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        <InboxField label="Phone">
          <a href={`tel:${lead.phone.replace(/[^+\d]/g, "")}`} className="font-semibold text-[var(--color-gold)] hover:text-[var(--color-goldsoft)]">{lead.phone}</a>
        </InboxField>
        <InboxField label="Email">
          <a href={`mailto:${lead.email}`} className="break-all font-semibold text-[var(--color-gold)] hover:text-[var(--color-goldsoft)]">{lead.email}</a>
        </InboxField>
        <InboxField label="Truck Type">{lead.truckType}</InboxField>
        {lead.mcNumber && <InboxField label="MC Number">{lead.mcNumber}</InboxField>}
      </dl>
    </article>
  );
}

type InboxDriverApplication = ApiResponse<typeof api, "listDriverApplications">["applications"][number];

function DriverApplicationCard({ app }: { app: InboxDriverApplication }) {
  return (
    <article className="rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-serif text-xl font-bold leading-snug text-[var(--color-paper)]">{app.name}</h3>
          <p className="text-[15px] text-[var(--color-mist)]">Driving Jobs — $200 application</p>
        </div>
        <span className="shrink-0 text-[13px] text-[var(--color-mist)]">{fmtInboxDate(app.createdAt)}</span>
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        <InboxField label="Phone">
          <a href={`tel:${app.phone.replace(/[^+\d]/g, "")}`} className="font-semibold text-[var(--color-gold)] hover:text-[var(--color-goldsoft)]">{app.phone}</a>
        </InboxField>
        <InboxField label="License">{app.licenseType}</InboxField>
        <InboxField label="State">{app.state}</InboxField>
      </dl>
    </article>
  );
}

type InboxPendingReview = ApiResponse<typeof api, "listPendingReviews">["reviews"][number];

function PendingReviewCard({ r, onApprove, onDelete, busy }: { r: InboxPendingReview; onApprove: () => void; onDelete: () => void; busy: boolean }) {
  return (
    <article className="rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-serif text-xl font-bold leading-snug text-[var(--color-paper)]">{r.name}</h3>
          <p className="text-[15px] text-[var(--color-mist)]">{r.truckType} · {r.rating} / 5 stars</p>
        </div>
        <span className="shrink-0 text-[13px] text-[var(--color-mist)]">{fmtInboxDate(r.createdAt)}</span>
      </div>
      <p className="mt-3 leading-relaxed text-[var(--color-paper)]">{r.text}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onApprove}
          disabled={busy}
          className="rounded-md bg-[var(--color-gold)] px-5 py-2.5 font-condensed text-base font-bold uppercase tracking-wider text-white hover:bg-[var(--color-goldsoft)] disabled:opacity-60"
        >
          Approve — Publish
        </button>
        <button
          type="button"
          onClick={onDelete}
          disabled={busy}
          className="rounded-md border border-[#c8102e] px-5 py-2.5 font-condensed text-base font-bold uppercase tracking-wider text-[#c8102e] hover:bg-[#c8102e] hover:text-white disabled:opacity-60"
        >
          Delete
        </button>
      </div>
    </article>
  );
}

function OwnerInbox({ onBack }: { onBack: () => void }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(true);
  const [passcode, setPasscode] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [unlockError, setUnlockError] = useState("");
  const [tab, setTab] = useState<InboxTab>("quotes");

  // One passcode check unlocks the inbox: the quote-requests call doubles
  // as the check (a wrong passcode is rejected by the server before any
  // data comes back), and its result seeds the quotes tab.
  const unlock = useMutation({
    mutationFn: async () => await api.listQuoteRequests({ limit: 50, passcode }),
    onSuccess: (data) => {
      // Query keys never carry the passcode (security fix, 2026-12-10):
      // the credential must not sit in the React Query cache.
      queryClient.setQueryData(["inboxQuotes"], data);
      setUnlockError("");
      setUnlocked(true);
    },
    onError: (e) => {
      setUnlockError(e instanceof Error ? e.message : "That passcode could not be checked — please try again.");
    },
  });

  const quotesQuery = useQuery({
    queryKey: ["inboxQuotes"],
    queryFn: async () => await api.listQuoteRequests({ limit: 50, passcode }),
    enabled: unlocked,
    retry: false,
  });
  const messagesQuery = useQuery({
    queryKey: ["inboxMessages"],
    queryFn: async () => await api.listContactMessages({ limit: 50, passcode }),
    enabled: unlocked,
    retry: false,
  });
  const documentsQuery = useQuery({
    queryKey: ["inboxDocuments"],
    queryFn: async () => await api.listDocumentUploads({ limit: 50, passcode }),
    enabled: unlocked,
    retry: false,
  });
  // Published blog posts (public list) — shown in the Blog tab so the
  // owner can see what is live and publish new posts from here.
  const blogQuery = useQuery({
    queryKey: ["blogPosts"],
    queryFn: async () => await api.listBlogPosts({ limit: 50 }),
    enabled: unlocked,
    retry: false,
  });

  const flatFeeQuery = useQuery({
    queryKey: ["inboxFlatFee"],
    queryFn: async () => await api.listFlatFeeLeads({ limit: 50, passcode }),
    enabled: unlocked,
    retry: false,
  });

  const driversQuery = useQuery({
    queryKey: ["inboxDrivers"],
    queryFn: async () => await api.listDriverApplications({ limit: 50, passcode }),
    enabled: unlocked,
    retry: false,
  });

  // Reviews waiting for approval — nothing goes public until the owner
  // approves it here (security fix, 2026-12-10).
  const pendingReviewsQuery = useQuery({
    queryKey: ["inboxPendingReviews"],
    queryFn: async () => await api.listPendingReviews({ limit: 50, passcode }),
    enabled: unlocked,
    retry: false,
  });

  const approveReview = useMutation({
    mutationFn: async (id: number) => await api.approveReview({ id, passcode }),
    onSuccess: () => {
      void pendingReviewsQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: ["visitorReviews"] });
    },
  });
  const deleteReview = useMutation({
    mutationFn: async (id: number) => await api.deleteReview({ id, passcode }),
    onSuccess: () => {
      void pendingReviewsQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: ["visitorReviews"] });
    },
  });

  const quotes = quotesQuery.data?.requests ?? [];
  const messages = messagesQuery.data?.messages ?? [];
  const documents = documentsQuery.data?.documents ?? [];
  const blogPosts = blogQuery.data?.posts ?? [];
  const flatFeeLeads = flatFeeQuery.data?.leads ?? [];
  const driverApplications = driversQuery.data?.applications ?? [];
  const pendingReviews = pendingReviewsQuery.data?.reviews ?? [];

  // Publish-a-post form (moved here from the public Blog & Guides section —
  // owner controls belong only in this passcode-gated area). It reuses the
  // passcode the owner already unlocked the inbox with.
  const [blogDraft, setBlogDraft] = useState({ title: "", category: "", content: "" });
  const [blogError, setBlogError] = useState("");
  const [blogPublished, setBlogPublished] = useState(false);
  const publishPost = useMutation({
    mutationFn: async () =>
      await api.createBlogPost({
        title: blogDraft.title,
        category: blogDraft.category,
        content: blogDraft.content,
        passcode,
      }),
    onSuccess: () => {
      setBlogPublished(true);
      setBlogError("");
      setBlogDraft({ title: "", category: "", content: "" });
      void queryClient.invalidateQueries({ queryKey: ["blogPosts"] });
    },
    onError: (e) => {
      setBlogPublished(false);
      setBlogError(e instanceof Error ? e.message : "The post could not be published — please try again.");
    },
  });
  const submitBlogPost = () => {
    setBlogPublished(false);
    if (!blogDraft.title.trim()) { setBlogError("Give the post a title."); return; }
    if (!blogDraft.content.trim()) { setBlogError("Write the post content first."); return; }
    setBlogError("");
    publishPost.mutate();
  };
  const loadError = quotesQuery.error ?? messagesQuery.error ?? documentsQuery.error ?? flatFeeQuery.error ?? driversQuery.error ?? pendingReviewsQuery.error;
  const refreshing = quotesQuery.isFetching || messagesQuery.isFetching || documentsQuery.isFetching || flatFeeQuery.isFetching || driversQuery.isFetching || pendingReviewsQuery.isFetching;

  const submitUnlock = () => {
    if (!passcode) { setUnlockError("Enter the owner passcode to open the inbox."); return; }
    setUnlockError("");
    unlock.mutate();
  };

  const lockInbox = () => {
    setUnlocked(false);
    setPasscode("");
    setUnlockError("");
    void queryClient.removeQueries({ queryKey: ["inboxQuotes"] });
    void queryClient.removeQueries({ queryKey: ["inboxMessages"] });
    void queryClient.removeQueries({ queryKey: ["inboxDocuments"] });
    void queryClient.removeQueries({ queryKey: ["inboxFlatFee"] });
    void queryClient.removeQueries({ queryKey: ["inboxDrivers"] });
    void queryClient.removeQueries({ queryKey: ["inboxPendingReviews"] });
  };

  const refreshInbox = () => {
    void quotesQuery.refetch();
    void messagesQuery.refetch();
    void documentsQuery.refetch();
    void blogQuery.refetch();
    void flatFeeQuery.refetch();
    void driversQuery.refetch();
    void pendingReviewsQuery.refetch();
  };

  const tabBtn = (id: InboxTab, label: string, count: number) => (
    <button
      type="button"
      onClick={() => setTab(id)}
      aria-pressed={tab === id}
      className={`rounded-md px-4 py-2.5 font-condensed text-base font-bold uppercase tracking-wider ${tab === id ? "bg-[var(--color-gold)] text-white" : "bg-[var(--color-panel2)] text-[var(--color-paper)] hover:bg-[var(--color-line)]"}`}
    >
      {label} ({count})
    </button>
  );

  return (
    <section id="owner-inbox" className="scroll-mt-28 bg-[var(--color-coal)] py-12 sm:py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-4">
        <button
          type="button"
          onClick={onBack}
          className="mb-8 rounded-md border border-[var(--color-line)] bg-[var(--color-panel)] px-4 py-2.5 font-condensed text-base font-bold uppercase tracking-wider text-[var(--color-paper)] hover:border-[var(--color-gold)]"
        >
          ← Back to the Website
        </button>
        <Kicker>Owner Area</Kicker>
        <h2 className="mt-4 font-condensed text-3xl font-bold uppercase text-[var(--color-paper)] sm:text-5xl">Owner Inbox</h2>
        <p className="mt-4 max-w-2xl text-lg text-[var(--color-inkdim)]">
          Quote requests, contact messages, uploaded setup documents, $120 flat fee claims and driving job applications from this website — newest first — plus blog publishing. Only the site owner can open this area.
        </p>

        <div className="mt-8 rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-6">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="flex w-full items-center justify-between gap-4 text-left"
          >
            <span className="font-condensed text-lg font-bold uppercase tracking-wider text-[var(--color-paper)]">
              {unlocked ? "Inbox — Unlocked" : "Open the Inbox"}
            </span>
            <IconChevron className={`h-5 w-5 shrink-0 text-[var(--color-gold)] transition-transform ${open ? "rotate-180" : ""}`} />
          </button>

          {open && !unlocked && (
            <form
              className="mt-5 space-y-3.5 border-t border-[var(--color-line)] pt-5"
              onSubmit={(e) => { e.preventDefault(); submitUnlock(); }}
              noValidate
            >
              <p className="text-[15px] leading-relaxed text-[var(--color-mist)]">
                Enter the owner passcode to see everything carriers have sent through this website. Wrong tries slow down further tries, so guessing the passcode takes far too long to be worth trying.
              </p>
              <div className="max-w-md">
                <label className={labelCls} htmlFor="inbox-passcode">Owner Passcode *</label>
                <input id="inbox-passcode" {...FIELDS.listQuoteRequests.passcode} type="password" className={inputCls} placeholder="Owner passcode" value={passcode} onChange={(e) => setPasscode(e.target.value)} autoComplete="current-password" />
              </div>
              {unlockError && <p className="text-[15px] font-semibold text-[#c8102e]" role="alert">{unlockError}</p>}
              <button
                type="submit"
                disabled={unlock.isPending}
                className="rounded-md bg-[var(--color-gold)] px-6 py-3 font-condensed text-base font-bold uppercase tracking-wider text-white hover:bg-[var(--color-goldsoft)] disabled:opacity-60"
              >
                {unlock.isPending ? "Checking…" : "Unlock Inbox"}
              </button>
            </form>
          )}

          {open && unlocked && (
            <div className="mt-5 border-t border-[var(--color-line)] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2" role="group" aria-label="Inbox sections">
                  {tabBtn("quotes", "Quote Requests", quotes.length)}
                  {tabBtn("messages", "Messages", messages.length)}
                  {tabBtn("documents", "Documents", documents.length)}
                  {tabBtn("blog", "Blog Posts", blogPosts.length)}
                  {tabBtn("flatfee", "Flat Fee $120", flatFeeLeads.length)}
                  {tabBtn("drivers", "Driving Jobs", driverApplications.length)}
                  {tabBtn("reviews", "Reviews to Approve", pendingReviews.length)}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={refreshInbox}
                    disabled={refreshing}
                    className="rounded-md border border-[var(--color-line)] px-4 py-2.5 font-condensed text-base font-bold uppercase tracking-wider text-[var(--color-paper)] hover:border-[var(--color-gold)] disabled:opacity-60"
                  >
                    {refreshing ? "Refreshing…" : "Refresh"}
                  </button>
                  <button
                    type="button"
                    onClick={lockInbox}
                    className="rounded-md border border-[var(--color-line)] px-4 py-2.5 font-condensed text-base font-bold uppercase tracking-wider text-[var(--color-paper)] hover:border-[var(--color-gold)]"
                  >
                    Lock Inbox
                  </button>
                </div>
              </div>

              {loadError && (
                <p className="mt-4 text-[15px] font-semibold text-[#c8102e]" role="alert">
                  {loadError instanceof Error ? loadError.message : "The inbox could not be loaded — please lock it and try again."}
                </p>
              )}

              <div className="mt-5 space-y-4">
                {tab === "quotes" && (
                  quotesQuery.isLoading ? (
                    <p className="text-[15px] text-[var(--color-mist)]" role="status">Loading quote requests…</p>
                  ) : quotes.length === 0 ? (
                    <p className="text-[15px] text-[var(--color-mist)]">No quote requests yet. When a carrier sends the Get a Quote form, it will appear here.</p>
                  ) : (
                    quotes.map((q) => <QuoteCard key={q.id} q={q} />)
                  )
                )}
                {tab === "messages" && (
                  messagesQuery.isLoading ? (
                    <p className="text-[15px] text-[var(--color-mist)]" role="status">Loading messages…</p>
                  ) : messages.length === 0 ? (
                    <p className="text-[15px] text-[var(--color-mist)]">No contact messages yet. Messages sent from the contact form will appear here.</p>
                  ) : (
                    messages.map((m) => <MessageCard key={m.id} m={m} />)
                  )
                )}
                {tab === "documents" && (
                  documentsQuery.isLoading ? (
                    <p className="text-[15px] text-[var(--color-mist)]" role="status">Loading documents…</p>
                  ) : documents.length === 0 ? (
                    <p className="text-[15px] text-[var(--color-mist)]">No documents uploaded yet. Setup documents carriers upload from the checklist will appear here, ready to download.</p>
                  ) : (
                    documents.map((d) => <DocumentCard key={d.id} d={d} />)
                  )
                )}
                {tab === "flatfee" && (
                  flatFeeQuery.isLoading ? (
                    <p className="text-[15px] text-[var(--color-mist)]" role="status">Loading flat fee claims…</p>
                  ) : flatFeeLeads.length === 0 ? (
                    <p className="text-[15px] text-[var(--color-mist)]">No $120 flat fee claims yet. When a carrier claims the offer from the hero form, their details will appear here.</p>
                  ) : (
                    flatFeeLeads.map((lead) => <FlatFeeLeadCard key={lead.id} lead={lead} />)
                  )
                )}
                {tab === "drivers" && (
                  driversQuery.isLoading ? (
                    <p className="text-[15px] text-[var(--color-mist)]" role="status">Loading driving job applications…</p>
                  ) : driverApplications.length === 0 ? (
                    <p className="text-[15px] text-[var(--color-mist)]">No driving job applications yet. When a driver applies from the Driver Recruitment banner's Apply Now form, their name, phone, license and state will appear here.</p>
                  ) : (
                    driverApplications.map((app) => <DriverApplicationCard key={app.id} app={app} />)
                  )
                )}
                {tab === "reviews" && (
                  pendingReviewsQuery.isLoading ? (
                    <p className="text-[15px] text-[var(--color-mist)]" role="status">Loading reviews waiting for approval…</p>
                  ) : pendingReviews.length === 0 ? (
                    <p className="text-[15px] text-[var(--color-mist)]">No reviews waiting for approval. New reviews from the Add a Review form appear here first — nothing goes live on the site until you approve it.</p>
                  ) : (
                    <div className="space-y-4">
                      <p className="text-[15px] leading-relaxed text-[var(--color-mist)]">
                        Approve a review to publish it in the public Reviews section, or delete it to drop it for good.
                      </p>
                      {pendingReviews.map((r) => (
                        <PendingReviewCard
                          key={r.id}
                          r={r}
                          onApprove={() => approveReview.mutate(r.id)}
                          onDelete={() => deleteReview.mutate(r.id)}
                          busy={approveReview.isPending || deleteReview.isPending}
                        />
                      ))}
                    </div>
                  )
                )}
                {tab === "blog" && (
                  <div>
                    <form
                      className="space-y-3.5"
                      onSubmit={(e) => { e.preventDefault(); submitBlogPost(); }}
                      noValidate
                    >
                      <p className="text-[15px] leading-relaxed text-[var(--color-mist)]">
                        Write a post and publish — it appears at the top of the public Blog &amp; Guides section right away. Leave a blank line between paragraphs.
                      </p>
                      <div>
                        <label className={labelCls} htmlFor="owner-blog-title">Title *</label>
                        <input id="owner-blog-title" {...FIELDS.createBlogPost.title} className={inputCls} placeholder="e.g. How to Keep Your Truck Loaded in a Slow Market" value={blogDraft.title} onChange={(e) => setBlogDraft((d) => ({ ...d, title: e.target.value }))} />
                      </div>
                      <div>
                        <label className={labelCls} htmlFor="owner-blog-category">Category</label>
                        <input id="owner-blog-category" {...FIELDS.createBlogPost.category} className={inputCls} placeholder="e.g. Dispatch Tips" value={blogDraft.category} onChange={(e) => setBlogDraft((d) => ({ ...d, category: e.target.value }))} />
                      </div>
                      <div>
                        <label className={labelCls} htmlFor="owner-blog-content">Content *</label>
                        <textarea id="owner-blog-content" {...FIELDS.createBlogPost.content} className={`${inputCls} min-h-44`} placeholder="Write the post here. Leave a blank line between paragraphs." value={blogDraft.content} onChange={(e) => setBlogDraft((d) => ({ ...d, content: e.target.value }))} />
                      </div>
                      {blogError && <p className="text-[15px] font-semibold text-[#c8102e]" role="alert">{blogError}</p>}
                      {blogPublished && (
                        <p className="flex items-center gap-2 text-[15px] font-semibold text-[var(--color-paper)]" role="status">
                          <IconCheck className="h-5 w-5 text-[var(--color-gold)]" /> Published — your post is now live at the top of Blog &amp; Guides.
                        </p>
                      )}
                      <button
                        type="submit"
                        disabled={publishPost.isPending}
                        className="rounded-md bg-[var(--color-gold)] px-6 py-3 font-condensed text-base font-bold uppercase tracking-wider text-white hover:bg-[var(--color-goldsoft)] disabled:opacity-60"
                      >
                        {publishPost.isPending ? "Publishing…" : "Publish Post"}
                      </button>
                    </form>
                    <div className="mt-6 border-t border-[var(--color-line)] pt-5">
                      <p className="font-condensed text-base font-bold uppercase tracking-wider text-[var(--color-paper)]">Published posts ({blogPosts.length})</p>
                      {blogQuery.isLoading ? (
                        <p className="mt-3 text-[15px] text-[var(--color-mist)]" role="status">Loading published posts…</p>
                      ) : blogPosts.length === 0 ? (
                        <p className="mt-3 text-[15px] text-[var(--color-mist)]">No blog posts published yet — the public section currently shows the built-in guides only.</p>
                      ) : (
                        <ul className="mt-3 space-y-2.5">
                          {blogPosts.map((p) => (
                            <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-panel)] px-4 py-3">
                              <span className="font-semibold text-[var(--color-paper)]">{p.title}</span>
                              <span className="text-sm text-[var(--color-mist)]">{p.category || "Blog"} · {fmtInboxDate(p.createdAt)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------- footer --------------------------------- */

function Footer({ onGoSection }: { onGoSection: (id: string) => void }) {
  // Site dates follow Katy, TX time (US Central, America/Chicago).
  const year = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric" }).format(new Date());
  return (
    <footer className="bg-[#0a1f3d] py-10 sm:py-12">
      <div className="mx-auto max-w-7xl px-4">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
          <div>
            <p className="inline-flex items-center gap-1 rounded-lg bg-white py-2 pl-2 pr-3">
              <img src={emblemImg} alt="" className="h-11 w-auto" />
              <LogoWordmark nameClass="text-[21px]" tagClass="text-[8px] tracking-[0.12em] min-[420px]:text-[9px] min-[420px]:tracking-[0.18em]" />
            </p>
            <p className="mt-4 max-w-xs leading-relaxed text-white/70">
              Premium truck dispatch and complete back-office support for owner-operators and small fleets across the United States. Move more. Earn more. Stress less.
            </p>
            <p className="mt-4 font-condensed text-lg font-bold uppercase tracking-wider text-white">
              Our goal is simple: <span className="text-[#c8102e]">Your success!</span>
            </p>
          </div>
          <nav aria-label="Footer services">
            <h3 className="font-condensed text-lg font-bold uppercase tracking-wider text-white">Services</h3>
            <ul className="mt-4 space-y-2.5 text-white/70">
              <li><button type="button" onClick={() => onGoSection("services")} className="py-0.5 hover:text-white">Truck Dispatching</button></li>
              {SERVICE_PAGES.map((s) => (
                <li key={s.slug}><a href={serviceHref(s.slug)} className="inline-block py-0.5 hover:text-white">{s.title}</a></li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Footer company">
            <h3 className="font-condensed text-lg font-bold uppercase tracking-wider text-white">Company</h3>
            <ul className="mt-4 space-y-2.5 text-white/70">
              <li><button type="button" onClick={() => onGoSection("about")} className="py-0.5 hover:text-white">About Us</button></li>
              <li><button type="button" onClick={() => onGoSection("why-us")} className="py-0.5 hover:text-white">Why Us</button></li>
              <li><button type="button" onClick={() => onGoSection("verify")} className="py-0.5 hover:text-white">Verify a Carrier</button></li>
              <li><button type="button" onClick={() => onGoSection("guides")} className="py-0.5 hover:text-white">Guides &amp; Blog</button></li>
              <li><button type="button" onClick={() => onGoSection("reviews")} className="py-0.5 hover:text-white">Reviews</button></li>
              <li><button type="button" onClick={() => onGoSection("quote")} className="py-0.5 hover:text-white">Get a Quote</button></li>
            </ul>
          </nav>
          <div>
            <h3 className="font-condensed text-lg font-bold uppercase tracking-wider text-white">Get in Touch</h3>
            <ul className="mt-4 space-y-3 text-white/70">
              <li><a href={`mailto:${EMAIL}`} className="flex items-center gap-2.5 hover:text-white"><IconMail className="h-4 w-4 shrink-0 text-[#c8102e]" /> {EMAIL}</a></li>
              <li><a href={WHATSAPP_LINK} target="_blank" rel="noreferrer" className="flex items-center gap-2.5 hover:text-white"><IconWhatsApp className="h-4 w-4 shrink-0 text-[#c8102e]" /> WhatsApp {WHATSAPP_DISPLAY}</a></li>
              <li><a href={TEL_LINK} className="flex items-center gap-2.5 hover:text-white"><IconPhone className="h-4 w-4 shrink-0 text-[#c8102e]" /> Call {WHATSAPP_DISPLAY}</a></li>
              <li><a href={MAPS_LINK} target="_blank" rel="noreferrer" className="flex items-start gap-2.5 hover:text-white"><IconPin className="mt-0.5 h-4 w-4 shrink-0 text-[#c8102e]" /> <span>{ADDRESS_LINE1}<br />{ADDRESS_LINE2}</span></a></li>
              <li className="flex items-start gap-2.5"><IconClock className="mt-0.5 h-4 w-4 shrink-0 text-[#c8102e]" /> Mon–Fri 8 AM–5 PM CT · Sat–Sun 8 AM–12 PM CT<br />24/7 after-hours dispatcher support</li>
            </ul>
          </div>
        </div>
        <div className="mt-11 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-sm text-white/60 sm:flex-row">
          <p>© {year} RoadxSolutions. All rights reserved.</p>
          <p>Carrier data shown via the official FMCSA SAFER database.</p>
        </div>
      </div>
    </footer>
  );
}

/* ------------------------------------ app ----------------------------------- */

export function App() {
  const [quoteTruck, setQuoteTruck] = useState("Dry Van");
  const [truckIndex, setTruckIndex] = useState(1);

  const selectTruck = (name: string) => {
    const i = TRUCK_TYPES.findIndex((t) => t.name === name);
    if (i >= 0) setTruckIndex(i);
    scrollToId("truck-types");
  };
  const [serviceSlug, setServiceSlug] = useState<string | null>(() => parseServiceSlug());
  const [ownerView, setOwnerView] = useState<boolean>(() => parseOwnerHash());
  const pendingSection = useRef<string | null>(null);

  // Start downloading the 3D truck model the moment the site opens, so
  // the model is already in the browser cache when the viewer asks for
  // it — on a slow connection this is the difference between the truck
  // appearing on open and appearing late. Fire-and-forget: the viewer
  // runs its own load with retries; this only warms the cache.
  useEffect(() => {
    fetch(truckGlbUrl).catch(() => {});
  }, []);

  useEffect(() => {
    const onHash = () => {
      const slug = parseServiceSlug();
      const owner = parseOwnerHash();
      setServiceSlug(slug);
      setOwnerView(owner);
      if (slug || owner) {
        window.scrollTo({ top: 0 });
      } else if (pendingSection.current) {
        const id = pendingSection.current;
        pendingSection.current = null;
        window.setTimeout(() => scrollToId(id), 60);
      }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // True while any hash-routed view (a service page or the hidden
  // owner inbox) is showing instead of the home page.
  const routedView = serviceSlug !== null || ownerView;

  const goSection = (id: string) => {
    if (routedView) {
      pendingSection.current = id;
      if (window.location.hash) {
        window.location.hash = "";
      } else {
        setServiceSlug(null);
        setOwnerView(false);
        window.setTimeout(() => scrollToId(id), 60);
      }
    } else {
      scrollToId(id);
    }
  };

  const goHome = () => {
    pendingSection.current = null;
    if (routedView) {
      if (window.location.hash) {
        window.location.hash = "";
      } else {
        setServiceSlug(null);
        setOwnerView(false);
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const quoteFor = (name: string) => {
    const map: Record<string, string> = {
      "Power Only": "Power Only",
      "Dry Van": "Dry Van",
      Reefer: "Reefer",
      Flatbed: "Flatbed",
      "Step Deck": "Step Deck",
      "Box Truck": "Box Truck",
      Hotshot: "Hotshot",
    };
    setQuoteTruck(map[name] ?? "Semi / Other");
    scrollToId("quote");
  };

  const activeService = serviceSlug ? SERVICE_PAGES.find((s) => s.slug === serviceSlug) ?? null : null;

  return (
    <div className="min-h-screen bg-[var(--bg)] font-[family-name:var(--font-body)]">
      <Header onGoSection={goSection} onGoHome={goHome} />
      <main>
        {activeService ? (
          <ServicePage service={activeService} onBackToServices={() => goSection("services")} onGoSection={goSection} />
        ) : ownerView ? (
          <OwnerInbox onBack={goHome} />
        ) : (
          <>
            <ErrorBoundary fallback={<TruckStageEmpty />}>
              <Truck3DViewer />
            </ErrorBoundary>
            <Hero onSelectTruck={selectTruck} />
            {/* Scroll-driven container journey (stack -> crane -> truck
                -> doors -> services), the lightweight reel-style
                animation layer. The 360 truck above is untouched. */}
            <ScrollJourney onSkip={() => scrollToId("services")} />
            <Services />
            <About />
            <TruckTypes onQuote={quoteFor} active={truckIndex} onSelect={setTruckIndex} />
            <WhyUs />
            <Calculator />
            <HowItWorks />
            <VerifyCarrier />
            <Guides />
            <Testimonials />
            <Faq />
            <QuoteForm truckType={quoteTruck} setTruckType={setQuoteTruck} />
            <Contact />
          </>
        )}
      </main>
      <Footer onGoSection={goSection} />
      <a
        href={WHATSAPP_LINK}
        target="_blank"
        rel="noreferrer"
        aria-label="Chat with RoadxSolutions on WhatsApp"
        className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-[max(1.25rem,env(safe-area-inset-right))] z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#c8102e] text-white shadow-lg shadow-black/40 hover:brightness-110"
      >
        <IconWhatsApp className="h-7 w-7" />
      </a>
    </div>
  );
}
