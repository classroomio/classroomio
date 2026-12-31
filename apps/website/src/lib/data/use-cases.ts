export interface UseCaseCard {
  title: string;
  desc: string;
  ill: string;
}

export interface UseCase {
  slug: string;
  tab: string;
  heroTitle: string;
  heroEm: string;
  heroSub: string;
  bg: string;
  kgHead: string;
  kgSub: string;
  kgCards: UseCaseCard[];
  fcCards: Array<{ title: string; desc: string; pill: string; image: string; features: string[] }>;
}

export const USE_CASES: UseCase[] = [
  {
    slug: 'customer-education',
    tab: 'Customer education',
    heroTitle: 'Help customers get more',
    heroEm: 'from your product',
    heroSub:
      'Self-serve courses, guides and certifications on your own domain. Customers find answers in your courses, or ask the AI tutor.',
    bg: 'https://images.unsplash.com/photo-1758685848208-e108b6af94cc?auto=format&fit=crop&w=1600&q=72',
    kgHead: 'Run your customer academy',
    kgSub: 'Your own site for customer courses, with the tools to see who visits, enrolls and finishes.',
    kgCards: [
      {
        title: 'Your domain and brand',
        desc: 'Run the academy on your own web address, with your logo, colors and sign-in page.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-brand"><div class="url"><svg viewBox="0 0 16 16"><rect x="3" y="7" width="10" height="7" rx="1.6"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>learn.northwind.io</div><div class="page"><div><i></i>Northwind Academy</div><span></span><span></span><em>Start learning</em></div><div class="g-swatch" data-swatch=".kg-ill"><div class="sw"><button type="button" data-c="#0542cc" style="--c:#0542cc" aria-label="Color #0542cc"></button><button type="button" data-c="#0f8a5f" style="--c:#0f8a5f" aria-label="Color #0f8a5f"></button><button type="button" data-c="#e0561b" style="--c:#e0561b" aria-label="Color #e0561b"></button><button type="button" data-c="#7c3aed" style="--c:#7c3aed" aria-label="Color #7c3aed"></button></div></div></div></div>`
      },
      {
        title: 'Courses inside your help center',
        desc: 'Embed the catalog on your site or share a hosted link in Notion or Confluence.',
        ill: `<div class="kg-ill il-rings" aria-hidden="true"><div class="il-apps"><span class="il-app"><img src="/home/images/tools/notion.svg" alt=""></span><span class="il-app brand"><img src="/home/images/logo.svg" alt=""></span><span class="il-app"><img src="/home/images/tools/confluence.svg" alt=""></span></div></div>`
      },
      {
        title: 'Help while they learn',
        desc: 'The AI tutor answers from your lessons and can point people to your team when it can’t.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-chat"><div class="q"><img src="/home/images/av-b.jpg" alt="">How do I export my data?</div><div class="a">Go to Reports and click Export. The “Your data” lesson walks through it.</div><div class="in-box">Ask a question…<i>↑</i></div></div></div>`
      },
      {
        title: 'More than one academy',
        desc: 'On Growth and above, run a separate academy for each audience, brand or region.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-pricing il-academy"><div class="pp-stack"><div class="pp on"><b>Northwind Academy</b><small>learn.northwind.com</small><ul><li>Getting started</li><li>Admin basics</li><li>Reporting 101</li></ul></div><div class="pp"><b>Northwind Partners</b><small>partners.northwind.com</small><ul><li>Sales certification</li><li>Implementation partner path</li><li>Co-selling basics</li></ul></div><div class="pp"><b>Northwind Team</b><small>team.northwind.com</small><ul><li>New hire onboarding</li><li>Product training</li><li>Support playbooks</li></ul></div></div><div class="il-chips" data-cycle="1700"><span class="on">Customers</span><span>Partners</span><span>Employees</span></div></div></div>`
      },
      {
        title: 'See where learners come from',
        desc: 'Marketing analytics shows landing views, enrollments and your top countries.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-bars"><b>Landing views<span>Last 90 days</span></b><div><i style="--h:30;--i:0" class=""></i><i style="--h:38;--i:1" class=""></i><i style="--h:34;--i:2" class=""></i><i style="--h:50;--i:3" class=""></i><i style="--h:46;--i:4" class=""></i><i style="--h:58;--i:5" class=""></i><i style="--h:54;--i:6" class=""></i><i style="--h:82;--i:7" class="hi"></i></div></div></div>`
      },
      {
        title: 'Learning in 23 languages',
        desc: 'Translate lessons so every customer can follow along.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-lang" data-cycle="900"><span class="on">English</span><span class="">Français</span><span class="">Español</span><span class="">Português</span><span class="">Deutsch</span><span class="">Italiano</span><span class="">हिन्दी</span><span class="">Türkçe</span><span class="">Polski</span><span class="">Dansk</span><span class="">Tiếng Việt</span><span class="">Русский</span><span class="">日本語</span><span class="">العربية</span><span class="">বাংলা</span><span class="">فارسی</span><span class="">Bahasa Indonesia</span><span class="">한국어</span><span class="">Nederlands</span><span class="">Slovenčina</span><span class="">ไทย</span><span class="">Українська</span><span class="">中文</span></div></div>`
      }
    ],
    fcCards: [
      {
        title: 'Let customers learn on their own time.',
        desc: 'Publish self-paced courses with lessons, videos and quizzes. Customers can browse the catalog and enroll themselves, or you can keep a course invite-only.',
        pill: 'Self-serve',
        image: 'https://images.unsplash.com/photo-1515378960530-7c0da6231fb1?auto=format&fit=crop&w=1400&q=72',
        features: ['Self-paced', 'Self-enrollment', 'Invite links', 'Private courses']
      },
      {
        title: 'Give customers a place to help each other.',
        desc: 'The community forum lets learners post questions and answer each other, and your team can step in when it’s needed.',
        pill: 'Community',
        image: 'https://images.unsplash.com/photo-1609270460854-e8ea8c0b591f?auto=format&fit=crop&w=1400&q=72',
        features: ['Community Q&A', 'Course announcements', 'Cohort feeds']
      }
    ]
  },
  {
    slug: 'partner-training',
    tab: 'Partner training',
    heroTitle: 'Certify partners',
    heroEm: 'before they sell',
    heroSub:
      'Give resellers and implementation partners the training they need to sell and implement your product well.',
    bg: 'https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=1600&q=72',
    kgHead: 'Partner training in ClassroomIO',
    kgSub: 'Track who is certified and who needs a nudge, all in your branded academy.',
    kgCards: [
      {
        title: 'Partner cohorts',
        desc: 'Group partners by region or tier and set goals for each cohort.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-cohort"><div class="row" style="--i:0"><img src="/home/images/av-a.jpg" alt=""><span>Brightline Partners</span><i class="bar" style="--w:100"></i></div><div class="row" style="--i:1"><img src="/home/images/av-b.jpg" alt=""><span>Kora Systems</span><i class="bar" style="--w:64"></i></div><div class="row" style="--i:2"><img src="/home/images/av-c.jpg" alt=""><span>Atlas Consulting</span><i class="bar" style="--w:88"></i></div><div class="row" style="--i:3"><img src="/home/images/av-d.jpg" alt=""><span>Nimbus IT</span><i class="bar" style="--w:12"></i></div></div></div>`
      },
      {
        title: 'Certification paths',
        desc: 'Build a path with prerequisites, a pass mark and a certificate.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-quiz"><b>Which plan includes single sign-on?</b><span class="">Free</span><span class="">Pro</span><span class="on">Enterprise</span></div><span class="il-score">Passed · 86%</span></div>`
      },
      {
        title: 'Sales readiness',
        desc: 'Check that a partner has finished the right courses before they can sell.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-cert"><small>Certificate</small><b>Certified Implementer</b><p>Valid until 31 Mar 2027</p><i></i></div></div>`
      },
      {
        title: 'Add a whole team at once',
        desc: 'Import people from a CSV, then add them to a cohort and follow their progress.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-pricing il-academy"><div class="pp-stack"><div class="pp on"><b>partners.csv</b><small>Import people from a file</small><ul><li>Amara Okafor · amara@acme.com</li><li>Ngozi Eze · ngozi@brightco.com</li><li>Daniel Reyes · daniel@northgate.io</li></ul></div><div class="pp"><b>Assign to courses</b><small>Pick learners, then pick courses</small><ul><li>12 learners selected</li><li>Partner onboarding</li><li>Product certification</li></ul></div><div class="pp"><b>Partner Cohort 1</b><small>Learn together</small><ul><li>Starts with Getting started</li><li>Goals and a news feed</li><li>Follow progress for everyone</li></ul></div></div><div class="il-chips" data-cycle="1700"><span class="on">CSV import</span><span>Assign</span><span>Cohort</span></div></div></div>`
      },
      {
        title: 'Partner analytics',
        desc: 'See progress by partner and export the report for your CRM.',
        ill: `<div class="kg-ill il-rings" aria-hidden="true"><div class="il-signin"><b>Partner Academy</b><div data-cycle="1500"><span class="on"><img src="/home/images/logo.svg" alt="">Open from the partner portal</span><span class=""><img src="/home/images/tools/google.svg" alt="">Continue with Google</span><span class=""><img src="/home/images/tools/okta.svg" alt="">Continue with Okta</span></div></div></div>`
      },
      {
        title: 'API and webhooks',
        desc: 'Send completions to your CRM or PRM with webhooks.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-bars"><b>Partners certified<span>This quarter</span></b><div><i style="--h:30;--i:0" class=""></i><i style="--h:42;--i:1" class=""></i><i style="--h:38;--i:2" class=""></i><i style="--h:55;--i:3" class=""></i><i style="--h:61;--i:4" class=""></i><i style="--h:58;--i:5" class=""></i><i style="--h:70;--i:6" class=""></i><i style="--h:74;--i:7" class="hi"></i></div></div></div>`
      }
    ],
    fcCards: [
      {
        title: 'Get a new partner up to speed in days.',
        desc: 'Give them a short onboarding path with the product basics, pricing and demo flow.',
        pill: 'Onboarding',
        image: 'https://images.unsplash.com/photo-1752159400890-d906038f1b35?auto=format&fit=crop&w=1400&q=72',
        features: ['Onboarding path', 'Demo certification', 'Partner cohorts']
      },
      {
        title: 'See certificates issued and who needs attention.',
        desc: 'The dashboard shows who is certified, who is in progress and who is overdue.',
        pill: 'Certified',
        image: 'https://images.unsplash.com/photo-1603201667230-bd139210db18?auto=format&fit=crop&w=1400&q=72',
        features: ['Certificate log', 'Overdue alerts', 'Cohort reports']
      }
    ]
  },
  {
    slug: 'cohort-training',
    tab: 'Cohort training',
    heroTitle: 'Teach a group',
    heroEm: 'on a schedule',
    heroSub:
      'Start a class together, set weekly goals and run live sessions. Follow each cohort as it goes, in an academy with your brand on it.',
    bg: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=1600&q=72',
    kgHead: 'Run a class as a cohort',
    kgSub: 'Bring learners together, keep them on track and see who needs help.',
    kgCards: [
      {
        title: 'Cohorts with goals',
        desc: 'Set a start date, weekly goals and reminders for each cohort.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-cohort"><div class="row" style="--i:0"><img src="/home/images/av-a.jpg" alt=""><span>Group A</span><i class="bar" style="--w:88"></i></div><div class="row" style="--i:1"><img src="/home/images/av-b.jpg" alt=""><span>Group B</span><i class="bar" style="--w:61"></i></div><div class="row" style="--i:2"><img src="/home/images/av-c.jpg" alt=""><span>Group C</span><i class="bar" style="--w:42"></i></div><div class="row" style="--i:3"><img src="/home/images/av-d.jpg" alt=""><span>Group D</span><i class="bar" style="--w:15"></i></div></div></div>`
      },
      {
        title: 'Live sessions',
        desc: 'Schedule live classes and track attendance in the same place.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-goal"><div class="card"><b>Finish week 2</b><small>Due Friday</small><div class="track"></div></div><div class="rem" data-cycle="1400"><span class="on">7 days before</span><span class="">3 days before</span><span class="">1 day before</span></div></div></div>`
      },
      {
        title: 'Cohort feed',
        desc: 'Post updates and answer questions where the cohort already is.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-mail" style="position:absolute;inset:0"><i style="--x:18%"></i><i style="--x:38%"></i><i style="--x:62%"></i><i style="--x:82%"></i><span style="--x:18%;--y:0px;--t:7s;--dl:0s"><svg viewBox="0 0 24 24"><path d="M3 9l9-6 9 6v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zm2 .9V18h14V9.9l-7 4.7z"/></svg></span><span style="--x:38%;--y:0px;--t:8s;--dl:-3s"><svg viewBox="0 0 24 24"><path d="M3 9l9-6 9 6v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zm2 .9V18h14V9.9l-7 4.7z"/></svg></span><span style="--x:62%;--y:0px;--t:6.5s;--dl:-1.5s"><svg viewBox="0 0 24 24"><path d="M3 9l9-6 9 6v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zm2 .9V18h14V9.9l-7 4.7z"/></svg></span><span style="--x:82%;--y:0px;--t:7.5s;--dl:-5s"><svg viewBox="0 0 24 24"><path d="M3 9l9-6 9 6v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zm2 .9V18h14V9.9l-7 4.7z"/></svg></span><span style="--x:38%;--y:0px;--t:8s;--dl:-7s"><svg viewBox="0 0 24 24"><path d="M3 9l9-6 9 6v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zm2 .9V18h14V9.9l-7 4.7z"/></svg></span></div></div>`
      },
      {
        title: 'Progress by cohort',
        desc: 'See who is on track, who is behind and who has finished.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-chat"><div class="q"><img src="/home/images/av-b.jpg" alt="">When is the next live class?</div><div class="a">Thursday at 5 pm. The link is in Lesson 4.</div><div class="in-box">Ask a question…<i>↑</i></div></div></div>`
      },
      {
        title: 'Certificates for cohorts',
        desc: 'Issue a certificate to everyone who finishes the cohort.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-bars"><b>Average progress<span>Spring 2026</span></b><div><i style="--h:20;--i:0" class=""></i><i style="--h:32;--i:1" class=""></i><i style="--h:41;--i:2" class=""></i><i style="--h:48;--i:3" class=""></i><i style="--h:55;--i:4" class=""></i><i style="--h:60;--i:5" class=""></i><i style="--h:66;--i:6" class=""></i><i style="--h:72;--i:7" class="hi"></i></div></div></div>`
      },
      {
        title: 'Re-run cohorts',
        desc: 'Duplicate a cohort with new dates and enroll the next group.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-lang" data-cycle="900"><span class="on">English</span><span class="">Français</span><span class="">Español</span><span class="">Português</span><span class="">Deutsch</span><span class="">Italiano</span><span class="">हिन्दी</span><span class="">Türkçe</span><span class="">Polski</span><span class="">Dansk</span><span class="">Tiếng Việt</span><span class="">Русский</span><span class="">日本語</span><span class="">العربية</span><span class="">বাংলা</span><span class="">فارسی</span><span class="">Bahasa Indonesia</span><span class="">한국어</span><span class="">Nederlands</span><span class="">Slovenčina</span><span class="">ไทย</span><span class="">Українська</span><span class="">中文</span></div></div>`
      }
    ],
    fcCards: [
      {
        title: 'Mix live classes with self-paced lessons.',
        desc: 'Schedule live sessions alongside self-paced lessons so people can catch up if they miss a class.',
        pill: 'Live + self-paced',
        image: 'https://images.unsplash.com/photo-1588873281272-14886ba1f737?auto=format&fit=crop&w=1400&q=72',
        features: ['Live sessions', 'Recordings', 'Self-paced catch-up']
      },
      {
        title: 'Give each cohort a place to talk.',
        desc: 'The cohort feed and community keep questions in one place, not scattered across email.',
        pill: 'Cohort feed',
        image: 'https://images.unsplash.com/photo-1517048676732-d65bc937f952?auto=format&fit=crop&w=1400&q=72',
        features: ['Announcements', 'Q&A', 'Direct messages']
      }
    ]
  },
  {
    slug: 'certification-programs',
    tab: 'Certification programs',
    heroTitle: 'Turn training',
    heroEm: 'into a credential',
    heroSub:
      'Run exams with a pass mark and give a certificate to everyone who passes. Let them share it and come back to renew.',
    bg: 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=1600&q=72',
    kgHead: 'Certification in ClassroomIO',
    kgSub: 'Build exams, set the bar and issue certificates people can verify.',
    kgCards: [
      {
        title: 'Exams with pass marks',
        desc: 'Set a pass mark and randomise questions for each attempt.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-quiz"><b>Where do you set a pass mark?</b><span class="">Billing</span><span class="on">Course settings</span><span class="">Reports</span></div><span class="il-score">Passed · 92%</span></div>`
      },
      {
        title: 'Verifiable certificates',
        desc: 'Each certificate has a verification code and an expiry date.',
        ill: `<div class="kg-ill il-rings" aria-hidden="true"><div class="il-cert"><small>Certification</small><b>Product Specialist</b><p>Northwind Academy · 2026</p><i></i></div></div>`
      },
      {
        title: 'Renewals',
        desc: 'Make learners recertify every year with a renewal reminder.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-goal"><div class="card"><b>Retake the exam</b><small>Due 30 June</small><div class="track"></div></div><div class="rem" data-cycle="1400"><span class="on">7 days before</span><span class="">3 days before</span><span class="">1 day before</span></div></div></div>`
      },
      {
        title: 'Proctoring support',
        desc: 'Add a human review step for high-stakes exams.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-cohort"><div class="row" style="--i:0"><img src="/home/images/av-a.jpg" alt=""><span>Amara</span><i class="bar" style="--w:100"></i></div><div class="row" style="--i:1"><img src="/home/images/av-b.jpg" alt=""><span>Daniel</span><i class="bar" style="--w:72"></i></div><div class="row" style="--i:2"><img src="/home/images/av-c.jpg" alt=""><span>Ngozi</span><i class="bar" style="--w:90"></i></div><div class="row" style="--i:3"><img src="/home/images/av-d.jpg" alt=""><span>Tunde</span><i class="bar" style="--w:35"></i></div></div></div>`
      },
      {
        title: 'Certificate analytics',
        desc: 'See who passed, who failed and which questions were hardest.',
        ill: `<div class="kg-ill" aria-hidden="true"><div class="il-bars"><b>Pass rate<span>Last 6 months</span></b><div><i style="--h:58;--i:0" class=""></i><i style="--h:62;--i:1" class=""></i><i style="--h:60;--i:2" class=""></i><i style="--h:68;--i:3" class=""></i><i style="--h:71;--i:4" class=""></i><i style="--h:70;--i:5" class=""></i><i style="--h:73;--i:6" class=""></i><i style="--h:74;--i:7" class="hi"></i></div></div></div>`
      },
      {
        title: 'Shareable badges',
        desc: 'Let learners add their certificate to LinkedIn in one click.',
        ill: `<div class="kg-ill il-rings" aria-hidden="true"><div class="il-cert"><small>Verified certificate</small><b>Product Specialist</b><p>Awarded to Chioma Obi · Northwind Academy</p><i></i></div></div>`
      }
    ],
    fcCards: [
      {
        title: 'From the last lesson to a certificate you can verify.',
        desc: 'Add a final exam, set the pass mark and choose the certificate design with your logo and signatures.',
        pill: 'Exam + certificate',
        image: 'https://images.unsplash.com/photo-1589330694653-ded6df03f754?auto=format&fit=crop&w=1400&q=72',
        features: ['Pass mark', 'Certificate design', 'Verification code']
      },
      {
        title: 'See who passed and where people struggle.',
        desc: 'The report shows pass rates, question-level analytics and who needs to retake.',
        pill: 'Results',
        image: 'https://images.unsplash.com/photo-1758873268695-1b55590e507a?auto=format&fit=crop&w=1400&q=72',
        features: ['Pass rate', 'Question analytics', 'Retake queue']
      },
      {
        title: 'Ask people to certify again.',
        desc: 'Set an expiry, send renewal reminders and let them retake the updated exam.',
        pill: 'Renewal',
        image: 'https://images.unsplash.com/photo-1524178232363-1fb2b075b655?auto=format&fit=crop&w=1400&q=72',
        features: ['Expiry', 'Renewal reminders', 'Versioning']
      }
    ]
  }
];

export const USE_CASE_SLUGS = USE_CASES.map((u) => u.slug) as const;
export type UseCaseSlug = (typeof USE_CASE_SLUGS)[number];

export function getUseCase(slug: string): UseCase | undefined {
  return USE_CASES.find((u) => u.slug === slug);
}
