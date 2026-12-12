# Uptrail (uptrail.co.uk) – site teardown

Method: headless Chrome DOM dumps (--dump-dom, 8s virtual time) of all 15 URLs, parsed with Python; CSS read from the two compiled stylesheets (/_next/static/chunks/00pdmh~ke0nec.css, 183pxljapo35w.css). Only observed facts are stated; "not observed" marks gaps. Raw files in this folder: *.html, *.out (outline per page), a.css/b.css, home-desktop.png, home-mobile.png (390px, captured but not visually reviewed).
Stack signals: Next.js App Router (/_next/static, /_next/image, data-nimg), Tailwind v4 (--tw-*), lucide icons, Material Symbols font link, Cal.com embed, WATI chat widget.

## 1. Page inventory (sections in order, from main)

**/ (home)** – conversion landing. Announcement bar ("New · Data Career Programme … Job Placement Support · View programme", dismissible) → sticky header → split hero (h1 "Online data analyst, business analysis and digital marketing programmes in the UK"; display line "Build Skills That Gets Hired!"; stat "1,500+ learners upskilled and career-ready"; paragraph; 2 CTAs; "Featured article" card linking a blog post; portrait image grayscale/30% opacity with gradient mask) → "Our alumni now work at" logo marquee → "Career tracks built for real outcomes." programme card grid (5 cards) + "All programmes" link → "Free guides to starting a data career." (3 blog cards + "All guides") → "Careers changed, in their own words." (6 embedded LinkedIn post iframes + "Read all reviews") → "You will never job-hunt alone." (4 features: Networking, Peer learning, Resume reviews, Job discussions + CTA) → dark band "Hire mentor-vetted, job-ready talent." (3 features + CTA) → accent CTA band "Start your career journey today." (2 buttons) → footer → cookie banner → WhatsApp FAB.

**/programmes** – category index. Hero (eyebrow "Career Programmes", h1, para) → 3 benefit items (Built for a career change / Weekly mentor support / Career coaching included) → flagship card (Data Career Programme, 6 months) → "Shorter options" intro text + 4 cards (Digital Marketing, Business Analysis, AI Data Analyst, CompTIA Data+) → CTA band "Ready to switch careers?".

**/bootcamps/business-analysis-bootcamp** (programme detail template; /certifications/comptia-data-plus has the same structure) → hero (eyebrow "Business bootcamp", h1, summary) → overview "What this bootcamp is about" (para + 3 facts Duration/Format/Outcome) with sticky "At a glance" sidebar (Duration 12 weeks, Time commitment 10–15 hrs/week, Format 100% online live classes, Certificate of Completion, Entry requirements, Level, Outcome; price £1,995; "Book a consultation") → "About the role" with "Typical salary progression" (Junior £30k–£38k, BA £38k–£55k, Senior £55k–£65k, Lead £65k–£80k+, disclaimer) → "Why choose" 4 feature tiles (bg-secondary/30) → Curriculum (01–04 numbered modules, each with a summary line and 3 outcome bullets; "Skills you will gain" chips) + aside "What's included" checklist → "Built for people ready to move." 3 audience cards → "A clear path from first lesson to first role." 4 numbered steps → comparison "Not your average online course." (Traditional online courses vs Uptrail mentor-led, "PROVEN STANDARD") → related blog guides (3 cards) → FAQ accordion (5 details) → CTA band. Certification variant adds "Walk away officially certified." (certificate card) and exam-voucher FAQs; 4 modules with exam prep last.

**/blog** – index. Hero → featured post (h2) + 3 secondary posts → "All guides" with pill filter nav (All, Data analyst careers, …; links /blog/topic/<slug>) and card grid (~29 posts in DOM).

**/blog/best-data-analyst-courses-uk** – article. "Back to blog" → category badge ("Comparison") → h1 → byline (Uptrail Team · published Nov 10, 2026 · Updated Nov 13, 2026 · 7 min read) → lede → body h2s (What a good course should teach; The main routes compared [1 table]; Self-paced certificates; Vendor certifications; Free government-funded Skills Bootcamps; Degrees and postgraduate study; Live, mentor-led programmes; How to choose; FAQ; Read next) with inline images (descriptive alt), 10 lists, in-article CTA card ("Want to talk through your options?") → "Related articles" (3 cards) → CTA band. No TOC observed.

**/business** – B2B training. Hero ("Upskill your workforce with expert-led training") → "Training that scales with your organisation" (5 audience tiles: Startups, SMEs, Corporates, Public Sector, Schools & Universities) → "Capability built around your teams & tools" (5 service tiles on bg-secondary: Applied AI for Business Teams, Data Literacy & Self-Serve BI, Safe AI Adoption & Governance, Workflow Automation Sprints, Leadership & AI Strategy) → "Corporate workshops, your way" (Live Online / Onsite / Hybrid; anchor #workshops) → "Practical training that shows up in your results" → 5-step process (Discovery Call, Task Scoping, Programme Design, Delivery, Impact Review) → lead form on bg-secondary (scroll-mt-24 anchor).

**/hire** – employer lead-gen. Hero (eyebrow "For employers") → "Graduates hired by teams at" logo marquee → "Skip the long ramp-up." 4 tiles (Pre-vetted through real work, Diverse perspectives, Modern tool stack, No upfront fees) → "From brief to hire in three steps." (01–03) → "Start hiring from our talent pool." lead form.

**/community** – Hero + stats (1,500+ Learners trained, 60+ Countries) → "Support that is designed in, not bolted on." 6 tiles → "Something happening every few days." weekly schedule (Mon Mentor office hours, Wed Industry guest talk, Thu Portfolio review night, Sat Hiring partner AMA) → CTA "Find your people."

**/about** – Hero (story para) → mission h2 + body + stats pair → "Three principles guide everything we build." (Outcomes over hours, Human by default, Access for all) → CTA "Build a career you are proud of."

**/consultation** – Hero → Cal.com inline embed (app.cal.com/uptrail/consultation/embed?layout=month_view) → "What to expect" 3 items (A real conversation: 30-minute call; Personalised guidance; A clear next step) + "100% free and obligation-free" note + stats.

**/contact** – Hero → "Get in touch": contact details + contact form.

**/faq** – Hero → "General questions." accordion (14 Qs) → "Questions about each programme." accordion (26 Qs, grouped by programme, duplicate question text across programmes) → CTA "Still have a question?".

**/success-stories** – Hero → "Career outcomes" stats → "Earning more, faster." salary progression (Before Uptrail £22k → First role after £36k → Two years later £52k; source note "private survey") → alumni logo marquee → reviews: 9 LinkedIn post iframes + "See More" button → CTA band.

## 2. Block types

**Announcement bar** – full-width dark strip above header: "New" badge + text + "View programme" link; dismiss button (aria-label "Dismiss announcement", absolute right). Fields: badge, text, link, dismissible.

**Header / mega-nav** – sticky top-0 z-50, bg-background/90 backdrop-blur-md, border-b, h-16. Left: logo cell (/uptrail-logo.svg, h-8, right border). Desktop (lg:flex): items separated by vertical borders. Two dropdown triggers ("Programmes", "For Business") with chevron that rotates on group-hover/prog (hover-driven). Right: "Contact" link + primary "Book a Career Consultation". Mobile (<lg): logo + "Toggle menu" button (w-16, left border); panel contents not captured.

**Split hero** – home grid lg:grid-cols-[1.65fr_1fr]: left h1 + display line + stat + paragraph + two CTAs, background portrait (opacity-30 grayscale, CSS mask-image gradient, object-position varies by breakpoint), featured-article card. Interior hero: relative overflow-hidden border-b, eyebrow + h1 + paragraph. Stat pair (value + label) reused on community, about, consultation, success-stories.

**Logo marquee** – bg-secondary/40 border-b py-3.5 sm:py-4 overflow-hidden; label text; images /images/logos/<name>.svg (accenture, amazon, asda, barclays, cdri, google, hsbc, ibm, paddypower, santander, siemens, tescobank, visa, ytl-group), max-h-6 sm:max-h-7, opacity-85, hover opacity-100 + scale-105; track uses .animate-marquee = 35s linear infinite (translate 0 → -100%).

**Programme card grid** – card fields: category tag (Digital/Business/Data), duration (12 weeks / 3 months / 6 weeks / 6 months), title, description, skill chips (5–9), "Beginner friendly" badge, "Explore" link. Home: 5 cards; /programmes: flagship then 4 smaller. Mobile: stacked (md:/lg: grid switches).

**Blog card grid** – cards with image, title (h3), topic; featured variant at top of /blog; topic pills (rounded-full border px-4 py-2 text-sm, hover border-foreground/40). Used on home (3), programme detail (3), article (3).

**Testimonial wall** – grid of LinkedIn post iframes (linkedin.com/embed/feed/update/urn:li:share|ugcPost:<id>?collapsed=1) with [&_iframe]:absolute inset-0 h-full wrapper CSS; "See More" button on /success-stories; "Read all reviews" link on home.

**Feature grid** – icon/title/description tiles under h2 (home community and hire, programme "Why choose", business services, community, about). 3–6 items; numbered variant (01…) for steps.

**Dark CTA band** (home hire) – bg-foreground text-background py-20 sm:py-28; h2 + 3 features + button. **Accent CTA band** – relative overflow-hidden bg-accent text-accent-foreground; h2 + 1–2 buttons; ends almost every page. The --flame-* colour tokens and animate-flicker suggest a decorative glow layer (not visually verified).

**FAQ accordion** – native details.group.bg-card with summary; used on programme detail (5), /faq (40 in two titled groups), article. Mirrors FAQPage JSON-LD.

**Curriculum** – 4 numbered modules (01–04), each title, one-line summary, 3 bullets; "Skills you will gain" chips; aside "What's included" checklist.

**At-a-glance / pricing sidebar** – sticky lg:top-24 lg:self-start; label/value rows, price "£1,995", CTA "Book a consultation". Funding detail not seen on these pages (FAQ lists "flexible payment options").

**Salary progression** – role → £ range ladder (4 rows) + disclaimer; success-stories variant is 3-step before/after with source note.

**Comparison** – two columns "Traditional online courses" vs "Uptrail mentor-led" in bracketed mono labels; "PROVEN STANDARD" tag.

**Audience cards** – Recent graduates / Career switchers / Working professionals.

**Instructor/mentor** – no dedicated profile block observed; mentors described in copy only. Article byline is generic "Uptrail Team".

**Weekly schedule** – day label + event title + description rows (community).

**Forms** – bordered card (rounded-none border bg-card p-6 sm:p-8, space-y-5), stacked label + input, submit at bottom.

**Cal.com booking embed** – inline month_view iframe.

**Article body** – prose with h2s, table, lists, images with alt, in-body CTA card, FAQ, read next, related articles, byline/dates/read-time.

**Cookie banner** – fixed inset-x-0 bottom-0 z-[60] p-3 sm:p-4; h2 "We value your privacy" + Privacy Policy link; Customise / Reject All / Accept All; footer "Cookie settings" button reopens.

**Floating chat/WhatsApp FAB** – link "Chat with an adviser" → https://api.whatsapp.com/send?phone=447350293596&text=; hover label bubble (data-fab-label, fixed z-40 rounded-full border bg-background shadow-[0_4px_14px_rgba(15,23,41,0.14)], opacity/transform transition); wati.io credit link in widget markup.

## 3. Global

**Header nav (desktop)**
- Programmes dropdown: Career Programmes → /programmes; Data Career Programme: Data Analytics, Data Science & AI → /programmes/ai-data-analyst-career-programme; "View all career programmes"; Bootcamps → /bootcamps; Digital Marketing Bootcamp → /bootcamps/digital-marketing-bootcamp; Business Analysis Bootcamp → /bootcamps/business-analysis-bootcamp; AI Data Analyst Bootcamp → /bootcamps/ai-data-analyst-bootcamp; "View all bootcamps"; Certifications → /certifications; CompTIA Data+ Certification Programme → /certifications/comptia-data-plus; "View all certifications". Items have title + one-line description; a "Book Consultation" → /consultation link also appears in this block in the DOM.
- For Business dropdown: Workforce Training → /business; Hire Talent → /hire; Success Stories; Blog; Community; About.
- Right: Contact → /contact; button "Book a Career Consultation" → /consultation.

**Footer** – social icons: X (x.com/uptrail_ltd), Facebook, LinkedIn (uptrail-collective), Instagram (uptrail_collective). Link groups (headings not extracted): bootcamps (Digital Marketing, Business Analysis, AI Data Analyst, All Bootcamps →); programmes (CompTIA Data+, Data Career Programme, All Programmes →); business (Workforce Training, Corporate Workshops → /business#workshops, Hire Talent, Book Discovery Call → /contact); company (Success Stories, Community, About, Blog, Contact, FAQs); legal (/privacy-policy, /terms-and-conditions) + "Cookie settings" button.

**Contact details (/contact)** – contact@uptrail.co.uk; +44 20 3337 6368 (landline); +44 7350 293596 (WhatsApp); 60 Tottenham Court Road, Suite 6001a, Fitzrovia, London W1T 2EW; reply within 24h Sundays excluded; phones Mon–Sat 9am–6pm UK.

**Forms** (no action/method attributes – handled by client JS; endpoint not observed)
- /business: Full name (name), Company (company), Work email (email), Team size to train (select team: 1–10 / 11–50 / 51–200 / 200+ people), Training area of interest (need; placeholder "e.g. Data Analytics, AI & Automation, Leadership"), What are your goals? (textarea message), submit "Book discovery call".
- /hire: Full name, Company, Work email, How many hires? (select team: 1 role / 2–5 / 6–10 / 10+ roles), Roles you are hiring for (need; placeholder "e.g. Data Analyst, Junior PM, Marketing Associate"), Tell us about the team (textarea), submit "Request talent".
- /contact: Full name*, Email*, Phone number* (country-code button "🇬🇧 +44" + tel input phoneNumberOnly), I'm reaching out as (select enquiryType: An individual learner / A business or employer / Press or media / A potential partner / Something else), How can we help? (optional textarea, "0/200 words" counter), submit "Send message".
- /consultation: Cal.com embed only.

**SEO** – every page: custom title, meta description, canonical, and a global JSON-LD pair EducationalOrganization (@id, name, legalName, identifier, url, logo, address, telephone, email, contactPoint, sameAs) + WebSite (inLanguage, publisher). Home verified: og:title/description/url/site_name "Uptrail"/locale en_GB/type website/image https://uptrail.co.uk/opengraph-image (1200×630, alt "Uptrail — live, mentor-led career programmes"), twitter:card summary_large_image + title/description/image. Favicon /favicon.ico.

| Page | Title | Meta description (start) | Page-level JSON-LD |
|---|---|---|---|
| / | Data Analyst & Business Analysis Courses UK \| Uptrail | Live, mentor-led programmes helping graduates and career switchers… | global only |
| /programmes | Part-Time Data Career Programme UK \| Uptrail | Part-time career programmes for graduates… | BreadcrumbList |
| /bootcamps/business-analysis-bootcamp | Business Analysis Bootcamp UK - 12 Weeks, Online \| Uptrail | Become a job-ready Business Analyst in 12 weeks… | Course, BreadcrumbList, FAQPage |
| /certifications/comptia-data-plus | CompTIA Data+ Certification Programme \| Uptrail | Pass CompTIA Data+ in 3 months… | Course, BreadcrumbList, FAQPage |
| /blog | Data & Business Analyst Career Guides UK \| Uptrail Blog | Free UK guides to becoming a data analyst… | CollectionPage, ItemList, BreadcrumbList |
| /blog/best-data-analyst-courses-uk | Best Data Analyst Courses UK: Honest Comparison 2026 | Compare UK data analyst courses honestly… | Article, BreadcrumbList, FAQPage |
| /business | Corporate Data & AI Training for Teams \| Uptrail | Upskill your team with live, expert-led training… | BreadcrumbList |
| /hire | Hire Junior Data & Digital Talent - Pre-Vetted \| Uptrail | Hire mentor-vetted, project-proven early-career talent… | BreadcrumbList |
| /community | Uptrail Community - 1,500+ Learners & Alumni | Join learners and alumni across 60+ countries… | BreadcrumbList |
| /about | About Uptrail \| Online Data & Business Analyst Courses UK | Uptrail helps graduates and career switchers… | AboutPage, BreadcrumbList |
| /consultation | Free Career Consultation - Data, Tech & Digital \| Uptrail | Not sure which path fits?… | BreadcrumbList |
| /contact | Contact Uptrail \| Phone, WhatsApp & Email, London | Questions about programmes, corporate training or hiring… | ContactPage, BreadcrumbList |
| /faq | FAQs \| Uptrail Courses, Bootcamps & Career Support | Answers to common questions about studying with Uptrail… | BreadcrumbList, FAQPage |
| /success-stories | Career Change Success Stories \| Uptrail Graduates | Real Uptrail graduates on how they switched careers… | BreadcrumbList |

Titles are custom per page (suffix " | Uptrail" not applied everywhere). Course JSON-LD keys: name, description, url, inLanguage, provider, image, teaches, educationalLevel, timeRequired, offers, hasCourseInstance. Article keys: headline, description, image, inLanguage, mainEntityOfPage, author, publisher, datePublished, dateModified.

## 4. Design read-out

**Fonts** (CSS vars): --font-inter "Inter", --font-space-grotesk "Space Grotesk", --font-mono-custom "JetBrains Mono" (→ --font-mono); --font-heading: Space Grotesk, Inter, sans-serif (class font-heading). Weights 400/500/600/700/800. Mono used for bracketed uppercase eyebrow labels. Type scale = Tailwind default (xs .75rem … 6xl 3.75rem). Icons: lucide inline SVG; Material Symbols font also loaded.

**Colour tokens (light :root)**: background #f8fafd; foreground #0e1624; card/popover #fefeff; primary = accent = ring #1256d8 (fg #f9fcff); secondary = muted #eef2f7 (secondary-fg #1a2230); muted-foreground #5b6472; border = input #d8dfe6; highlight #fc6c12 (fg #fdfcf8); destructive #e40014; chart colours #1256d8, #fc6c12, #0094c9, #fc9f30, #293a9c; flame set #86cdff, #3c95f0, #1256d8, #15308f. Alpha tints: bg-secondary/40, /30, /10, bg-background/90. The only dark: variants seen are emerald/red status text; no dark theme tokens observed.

**Radius**: --radius 0rem – square cards, buttons, inputs (rounded-none). Exceptions: rounded-full (filter pills, FAB label), rounded-[1px]/[2px] (small bullet markers).

**Shadows**: mostly flat with 1px borders. Arbitrary shadows in CSS: 0 4px 14px rgba(15,23,41,.14); 0 8px 30px rgba(15,23,41,.12) and .2; hard offset 3px 3px 0 0 rgba(0,86,210,.2); stock shadow-lg/2xl.

**Spacing/layout**: sections separated by border-b/border-t border-border; section padding py-20 sm:py-28 (marquee py-3.5 sm:py-4); containers max-w-7xl/6xl/5xl, text blocks max-w-2xl/3xl; gaps gap-6…gap-16; header 64px. Section backgrounds alternate background ↔ bg-secondary (/40, /30, /10).

**Animation**: keyframes uptrail-marquee (35s linear infinite), uptrail-fade-up (opacity 0→1, translateY 16px→0), uptrail-flicker (3s ease-in-out infinite, opacity .92↔1, class animate-flicker); hover transitions (arrow translate-x-0.5, logo scale-105, chevron rotate-180).

**Responsive**: Tailwind sm/md/lg; main structural switches at lg (nav, hero grid, sticky sidebar). Mobile behaviour inferred from classes only.

## 5. Collection-driven vs hand-authored

- Collection-driven: programmes/bootcamps/certifications (card fields, shared detail template with per-item facts, price, curriculum modules, FAQ, related posts; same set feeds header dropdown, footer lists, home grid and /programmes grid); blog posts (~29; topic, dates, read time, image, FAQ, related; topic pages /blog/topic/<slug>); LinkedIn review embeds (list of post URNs); logo list (14 SVGs shared by home, hire, success-stories); FAQ items (/faq grouped by programme, reused in detail pages and FAQPage JSON-LD).
- Hand-authored: home hero and section copy, /business, /hire, /community (weekly schedule), /about, /consultation, /contact, stats, CTA band copy, announcement, cookie copy.
- No instructor, cohort/start-date or pricing-plan collections observed.

## 6. Block type → editable properties

| Block type | Editable properties |
|---|---|
| Announcement bar | enabled, badge, message, link label+URL, dismissible, colour |
| Header / mega-nav | logo, items (label, URL or dropdown), dropdown links (title, description, icon), "view all" links, right links, CTA button, sticky, blur |
| Footer | social links, columns (heading, links), legal links, cookie-settings button, copyright |
| Split hero | eyebrow, h1, accent line, paragraph, stat, 1–2 CTAs, background image + treatment (opacity, grayscale, mask), featured-content card (collection ref) |
| Page hero | eyebrow, title, subtitle, optional stats |
| Logo marquee | label, logos (image, alt), speed, direction, background tint |
| Programme card grid | source collection/filter, layout (flagship + small), card fields (category, duration, title, blurb, skill chips, level badge, CTA), count, view-all link |
| Blog card grid / featured | collection, topic filter, count, featured post, topic pills |
| Testimonial wall | items (LinkedIn URL or quote, name, role, photo), columns, initial count / See More |
| Feature grid | heading, intro, items (icon, title, text, number), columns, background tone |
| Numbered steps | heading, items (number, title, text) |
| CTA band | variant (dark/accent), heading, body, buttons (label, URL, style), decoration toggle |
| FAQ accordion | groups, Q&A (rich text), source, emit FAQPage schema, default-open |
| Curriculum | modules (number, title, summary, bullets), skill chips, "What's included" list |
| At-a-glance / pricing | facts (label, value), price + currency, CTA, sticky |
| Salary progression | rows (role, range), footnote; before/after variant with source |
| Comparison | column headings, rows, highlight column, tag |
| Audience cards | items (title, text) |
| Schedule list | rows (day, title, description) |
| Stats | items (value, label) |
| Lead form | fields (type, label, name, required, placeholder, options), submit label, destination (email/webhook/CRM), success message, anchor ID, word counter, phone country code |
| Booking embed | provider (Cal.com), slug, layout |
| Article template | title, category, author, dates, read time, excerpt, hero image/alt, rich body (headings, table, lists, images, CTA card), FAQ, related posts |
| Contact details | email, phones (label), address, hours note |
| Cookie banner | copy, buttons, policy link, categories |
| Floating chat button | provider, phone/URL, prefilled text, label, position |
| Page SEO | title, description, canonical, OG image/alt, twitter card, JSON-LD type, breadcrumb |
| Theme | colour tokens, heading/body/mono fonts, radius, shadow presets, section padding, container width |

## 7. Not observed / caveats
- home-mobile.png captured but not reviewed; mobile menu contents not captured.
- Form endpoints, cookie consent behaviour, and /bootcamps, /certifications, /blog/topic/*, /privacy-policy, /terms-and-conditions were not fetched.
- Footer column headings not extracted; only 9 review iframes visible before "See More".
