/*
 * site-data.js — the single Site document every Site Builder screen reads.
 *
 *   SITE.pages[].sections[]  → tree of nodes  { id, type, props, style, adv, children, hidden, locked }
 *   SITE.header / SITE.footer → site chrome (shared by every page)
 *   SITE.theme                → { template, overrides }  (resolved to --landing-* vars by blocks.js)
 *   SITE.data                 → read-only platform data that academy blocks bind to (courses, posts, …)
 *
 * The demo content is Uptrail's real marketing site rebuilt from builder blocks.
 */
(function () {
  let seq = 100;
  const uid = () => 'n' + ++seq;
  const U = (id, w) => 'https://images.unsplash.com/photo-' + id + '?auto=format&fit=crop&w=' + (w || 1200) + '&q=70';

  /** Node factory. children can be passed as 4th arg. */
  function N(type, props, o) {
    o = o || {};
    const node = { id: uid(), type: type, props: props || {} };
    if (o.style) node.style = o.style;
    if (o.adv) node.adv = o.adv;
    if (o.children) node.children = o.children;
    if (o.hidden) node.hidden = true;
    if (o.locked) node.locked = true;
    return node;
  }
  const col = (children, style) => N('column', {}, { children: children, style: style });

  const L = {
    page: (v) => ({ k: 'page', v }),
    course: (v) => ({ k: 'course', v }),
    post: (v) => ({ k: 'post', v }),
    url: (v) => ({ k: 'url', v }),
    anchor: (v) => ({ k: 'anchor', v }),
    mail: (v) => ({ k: 'mail', v }),
    tel: (v) => ({ k: 'tel', v })
  };
  const btn = (label, link, variant, icon) => ({
    id: uid(),
    label,
    link,
    variant: variant || 'primary',
    icon: icon || ''
  });

  /* ---------------------------------------------------------------- platform data */
  const courses = [
    {
      id: 'c1',
      slug: 'digital-marketing-bootcamp',
      title: 'Digital Marketing Bootcamp',
      category: 'Digital',
      tag: 'bootcamp',
      duration: '12 weeks',
      level: 'Beginner friendly',
      price: '£1,495',
      rating: 4.8,
      students: 612,
      featured: false,
      status: 'published',
      image: U('1522071820081-009f0129c71c', 900),
      desc: 'Fast-track your digital marketing career with 12 weeks of live mentoring, hands-on portfolio campaigns and job placement coaching.',
      skills: [
        'SEO & SEM',
        'Social media marketing',
        'Content strategy',
        'Google Analytics 4',
        'Paid ads (Meta & Google)'
      ]
    },
    {
      id: 'c2',
      slug: 'business-analysis-bootcamp',
      title: 'Business Analysis Bootcamp',
      category: 'Business',
      tag: 'bootcamp',
      duration: '12 weeks',
      level: 'Beginner friendly',
      price: '£1,695',
      rating: 4.9,
      students: 538,
      featured: true,
      status: 'published',
      image: U('1552664730-d307ca884978', 900),
      desc: 'Become a job-ready Business Analyst in 12 weeks. Learn requirements gathering, process modelling, Agile/Scrum and stakeholder management.',
      skills: [
        'Requirements engineering',
        'Process mapping (BPMN)',
        'Agile & Scrum',
        'Stakeholder management',
        'Jira & Confluence',
        'User stories'
      ]
    },
    {
      id: 'c3',
      slug: 'comptia-data-plus',
      title: 'CompTIA Data+ Certification Programme',
      category: 'Data',
      tag: 'certification',
      duration: '3 months',
      level: 'Beginner friendly',
      price: '£1,295',
      rating: 4.7,
      students: 291,
      featured: false,
      status: 'published',
      image: U('1573496359142-b8d87734a5a2', 900),
      desc: 'Earn a globally recognised data certification in just 3 months, combining weekly live mentoring, hands-on projects and full exam preparation.',
      skills: ['Data concepts', 'Data analysis', 'Data visualisation', 'Exam prep', 'Live mentoring']
    },
    {
      id: 'c4',
      slug: 'ai-data-analyst-bootcamp',
      title: 'AI Data Analyst Bootcamp',
      category: 'Data',
      tag: 'bootcamp',
      duration: '6 weeks',
      level: 'Beginner friendly',
      price: '£1,195',
      rating: 4.8,
      students: 403,
      featured: false,
      status: 'published',
      image: U('1551434678-e076c223a692', 900),
      desc: 'A 6-week, hands-on experience designed to make you job-ready using Python, SQL, BI tools and AI, working with real-world datasets and end-to-end analytics projects.',
      skills: ['Python', 'SQL', 'BI tools', 'AI tools', 'Data visualisation']
    },
    {
      id: 'c5',
      slug: 'ai-data-analyst-career-programme',
      title: 'Data Career Programme: Data Analytics, Data Science & AI',
      category: 'Data',
      tag: 'career',
      duration: '6 months',
      level: 'Beginner friendly',
      price: '£2,950',
      rating: 4.9,
      students: 774,
      featured: true,
      status: 'published',
      image: U('1531482615713-2afd69097998', 900),
      desc: 'A comprehensive 6-month, part-time pathway taking you from spreadsheets and SQL to machine learning and applied AI. Build real-world portfolio projects across key UK sectors with live drop-in clinics and dedicated career coaching.',
      skills: [
        'Excel & Power Query',
        'SQL (MySQL)',
        'Python',
        'pandas & NumPy',
        'Power BI & DAX',
        'scikit-learn',
        'Applied AI & RAG',
        'Streamlit',
        'Git & GitHub'
      ]
    },
    {
      id: 'c6',
      slug: 'workplace-data-literacy',
      title: 'Workplace Data Literacy (Teams)',
      category: 'Business',
      tag: 'corporate',
      duration: '4 weeks',
      level: 'All levels',
      price: 'Custom',
      rating: 4.6,
      students: 120,
      featured: false,
      status: 'draft',
      image: U('1553877522-43269d4ea984', 900),
      desc: 'A four-week cohort for non-technical teams: read dashboards, question numbers and make decisions with confidence.',
      skills: ['Dashboards', 'KPIs', 'Data storytelling']
    }
  ];

  const posts = [
    {
      id: 'p1',
      slug: 'digital-marketing-salary-uk',
      title: 'Digital Marketing Salary UK: What You Can Expect to Earn',
      excerpt:
        'What digital marketers earn in the UK, from starter to experienced, how it compares with the national median, and what moves pay up.',
      cover: U('1460925895917-afdab827c52f', 900),
      readTime: 5,
      author: 'Amara Okafor',
      date: '2026-11-10',
      status: 'published',
      tags: ['Careers', 'Digital']
    },
    {
      id: 'p2',
      slug: 'skills-bootcamps-vs-paid-bootcamps',
      title: 'Skills Bootcamps vs Paid Bootcamps: Who Each Suits in the UK',
      excerpt:
        'Skills Bootcamps are usually free for eligible adults; paid bootcamps are not. Here is how they differ and which suits your situation.',
      cover: U('1551288049-bebda4e38f71', 900),
      readTime: 7,
      author: 'Daniel Whitfield',
      date: '2026-11-03',
      status: 'published',
      tags: ['Funding']
    },
    {
      id: 'p3',
      slug: 'best-data-analyst-courses-uk',
      title: 'Best Data Analyst Courses in the UK: An Honest Comparison (2026)',
      excerpt:
        'Compare the main routes into data analysis in the UK, from self-paced certificates and vendor exams to free Skills Bootcamps and live programmes.',
      cover: U('1504868584819-f8e8b4b6d7e3', 900),
      readTime: 7,
      author: 'Amara Okafor',
      date: '2026-10-27',
      status: 'published',
      tags: ['Data', 'Comparison']
    },
    {
      id: 'p4',
      slug: 'data-analyst-jobs-uk',
      title: 'Data Analyst Jobs in the UK: Where They Are and How to Find Them',
      excerpt:
        'Which cities, sectors and job titles are hiring junior analysts right now, and how to search without drowning in noise.',
      cover: U('1454165804606-c3d57bc86b40', 900),
      readTime: 6,
      author: 'Priya Nair',
      date: '2026-10-20',
      status: 'published',
      tags: ['Careers', 'Data']
    },
    {
      id: 'p5',
      slug: 'business-analyst-vs-data-analyst',
      title: 'Business Analyst vs Data Analyst: Which Career Fits You?',
      excerpt:
        'Two roles that share a room but not a toolkit. A plain comparison of day-to-day work, tools and starting salaries.',
      cover: U('1519389950473-47ba0277781c', 900),
      readTime: 6,
      author: 'Daniel Whitfield',
      date: '2026-11-18',
      status: 'scheduled',
      tags: ['Business', 'Careers']
    },
    {
      id: 'p6',
      slug: 'portfolio-projects-that-get-interviews',
      title: 'Five Portfolio Projects That Actually Get You Interviews',
      excerpt: 'Hiring managers skim. These five project types make them stop.',
      cover: U('1498050108023-c5249f4df085', 900),
      readTime: 8,
      author: 'Priya Nair',
      date: '',
      status: 'draft',
      tags: ['Portfolio']
    }
  ];

  const reviews = [
    {
      id: 'r1',
      name: 'Laukik C.',
      role: 'Business Analytics MSc | Data Analyst',
      avatar: U('1507003211169-0a1dd7228f2d', 160),
      text: "I'm excited to share that I've been awarded the Certificate of Excellence for successfully completing the Business Analyst Internship Programme with Uptrail.",
      doc: 'Certificate of Excellence',
      age: '1y',
      likes: 63,
      comments: 10,
      course: 'c2'
    },
    {
      id: 'r2',
      name: 'Rishi M.',
      role: 'Data Analyst',
      avatar: U('1500648767791-00dcc994a43e', 160),
      text: "Excited to share a new milestone! I've successfully completed my Data Analysis Internship, and I'm incredibly grateful for the journey with Uptrail.",
      doc: 'Data Analysis Internship · 1 page',
      age: '1y',
      likes: 41,
      comments: 3,
      course: 'c4'
    },
    {
      id: 'r3',
      name: 'Wiseman S.',
      role: 'Mechanical Engineer | Materials Analyst',
      avatar: U('1531746020798-e6953c6e8e04', 160),
      text: "I'm thrilled to share that I have officially completed the Data Analyst Programme with Uptrail, a hands-on and industry-focused training experience that has changed how I see my career.",
      doc: 'Certificate of Completion',
      age: '1y',
      likes: 28,
      comments: 2,
      course: 'c5'
    },
    {
      id: 'r4',
      name: 'Abdul K.',
      role: 'Data Analyst | Python, SQL, Power BI',
      avatar: U('1580489944761-15a19d654956', 160),
      text: "Thrilled to share a milestone! I've officially completed the Data Analyst Internship Programme at Uptrail, with weekly mentoring and a capstone I'm proud of.",
      doc: 'Certificate of Excellence · 1 page',
      age: '11mo',
      likes: 19,
      comments: 1,
      course: 'c4'
    },
    {
      id: 'r5',
      name: 'Mohammad S.',
      role: 'Business Analyst',
      avatar: U('1573164713714-d95e436ab8d6', 160),
      text: 'During my internship at Uptrail I had the opportunity to work on a strategic project applying how I now map processes, write user stories and talk to stakeholders.',
      doc: 'Certificate of Excellence',
      age: '1y',
      likes: 34,
      comments: 4,
      course: 'c2'
    },
    {
      id: 'r6',
      name: 'Nikhar R.',
      role: 'Mechanical Engineer | Materials Analyst',
      avatar: U('1494790108377-be9c29b29330', 160),
      text: "I'm thrilled to announce that I have officially completed the Data Analytics programme with Uptrail. The live clinics were the difference for me.",
      doc: 'Certificate of Completion',
      age: '1y',
      likes: 16,
      comments: 0,
      course: 'c3'
    }
  ];

  const instructors = [
    {
      id: 'i1',
      name: 'Priya Nair',
      role: 'Senior Data Analyst',
      company: 'ex-Barclays',
      avatar: U('1573497019940-1c28c88b4f3e', 400),
      bio: '9 years in retail banking analytics. Leads the Data Career Programme clinics.'
    },
    {
      id: 'i2',
      name: 'Daniel Whitfield',
      role: 'Lead Business Analyst',
      company: 'ex-Siemens',
      avatar: U('1507003211169-0a1dd7228f2d', 400),
      bio: 'Runs the Business Analysis Bootcamp and mentors every BA cohort.'
    },
    {
      id: 'i3',
      name: 'Amara Okafor',
      role: 'Head of Digital Marketing',
      company: 'ex-ASDA',
      avatar: U('1494790108377-be9c29b29330', 400),
      bio: 'Built paid and organic programmes for FTSE 250 retail brands.'
    },
    {
      id: 'i4',
      name: 'Tomasz Kowalski',
      role: 'Analytics Engineer',
      company: 'ex-Tesco Bank',
      avatar: U('1500648767791-00dcc994a43e', 400),
      bio: 'Teaches SQL, Python and Power BI with real warehouse data.'
    }
  ];

  const paths = [
    {
      id: 'lp1',
      title: 'Data Analyst Career Path',
      courses: 4,
      duration: '6 months',
      desc: 'Excel, SQL, Python and Power BI in one guided sequence with portfolio checkpoints.'
    },
    {
      id: 'lp2',
      title: 'Business Analyst Fast Track',
      courses: 3,
      duration: '12 weeks',
      desc: 'Requirements, process mapping and Agile delivery — from first workshop to sign-off.'
    },
    {
      id: 'lp3',
      title: 'Marketing Analytics Path',
      courses: 3,
      duration: '4 months',
      desc: 'Campaign measurement, GA4 and dashboards that marketing directors actually read.'
    }
  ];

  const categories = [
    { id: 'cat1', name: 'Data', count: 3, icon: 'bar-chart' },
    { id: 'cat2', name: 'Business', count: 2, icon: 'briefcase' },
    { id: 'cat3', name: 'Digital', count: 1, icon: 'globe' },
    { id: 'cat4', name: 'Certifications', count: 1, icon: 'award' }
  ];

  const assets = [
    {
      id: 'a1',
      name: 'hero-portrait.webp',
      url: U('1573497019940-1c28c88b4f3e', 900),
      w: 1600,
      h: 1067,
      size: '184 KB',
      alt: ''
    },
    {
      id: 'a2',
      name: 'digital-marketing-bootcamp.jpg',
      url: courses[0].image,
      w: 1920,
      h: 1280,
      size: '312 KB',
      alt: 'Two learners reviewing a campaign dashboard'
    },
    {
      id: 'a3',
      name: 'business-analysis-bootcamp.jpg',
      url: courses[1].image,
      w: 1920,
      h: 1280,
      size: '298 KB',
      alt: 'Mentor and learner mapping a process on sticky notes'
    },
    {
      id: 'a4',
      name: 'comptia-data-plus.jpg',
      url: courses[2].image,
      w: 1920,
      h: 1280,
      size: '276 KB',
      alt: 'Learner studying for a certification exam'
    },
    {
      id: 'a5',
      name: 'ai-data-analyst.jpg',
      url: courses[3].image,
      w: 1920,
      h: 1280,
      size: '341 KB',
      alt: 'Learner writing Python in a code editor'
    },
    {
      id: 'a6',
      name: 'data-career-programme.jpg',
      url: courses[4].image,
      w: 1920,
      h: 1280,
      size: '287 KB',
      alt: 'Cohort working together on laptops'
    },
    {
      id: 'a7',
      name: 'guide-salary.jpg',
      url: posts[0].cover,
      w: 1600,
      h: 1000,
      size: '201 KB',
      alt: 'Laptop showing a salary dashboard'
    },
    {
      id: 'a8',
      name: 'guide-bootcamps.jpg',
      url: posts[1].cover,
      w: 1600,
      h: 1000,
      size: '233 KB',
      alt: 'Charts printed on a desk'
    },
    {
      id: 'a9',
      name: 'guide-courses.jpg',
      url: posts[2].cover,
      w: 1600,
      h: 1000,
      size: '219 KB',
      alt: 'Analyst workstation with notes'
    },
    {
      id: 'a10',
      name: 'team-office.jpg',
      url: U('1521737711867-e3b97375f902', 900),
      w: 1800,
      h: 1200,
      size: '264 KB',
      alt: 'The Uptrail team in the London office'
    },
    {
      id: 'a11',
      name: 'mentor-priya.jpg',
      url: instructors[0].avatar,
      w: 800,
      h: 800,
      size: '96 KB',
      alt: 'Priya Nair, senior data analyst'
    },
    {
      id: 'a12',
      name: 'og-default.png',
      url: U('1497366811353-6870744d04b2', 900),
      w: 1200,
      h: 630,
      size: '142 KB',
      alt: 'Uptrail — live, mentor-led career programmes'
    }
  ];

  /* ---------------------------------------------------------------- chrome */
  const header = {
    sticky: true,
    logo: { text: 'Uptrail', mark: 'Up', image: '' },
    announcement: {
      enabled: true,
      badge: 'New',
      text: 'Data Career Programme: Data Analytics, Data Science & AI – Job Placement Support',
      linkLabel: 'View programme',
      link: L.course('ai-data-analyst-career-programme'),
      tone: 'dark'
    },
    items: [
      {
        id: 'h1',
        label: 'Programmes',
        type: 'mega',
        groups: [
          {
            title: 'Career Programmes',
            link: L.page('programmes'),
            items: [
              {
                label: 'Data Career Programme: Data Analytics, Data Science & AI',
                desc: 'A comprehensive 6-month, part-time pathway taking you from spreadsheets and SQL to machine learning and applied AI.',
                link: L.course('ai-data-analyst-career-programme')
              }
            ],
            more: { label: 'View all career programmes', link: L.page('programmes') }
          },
          {
            title: 'Bootcamps',
            link: L.page('programmes'),
            items: [
              {
                label: 'Digital Marketing Bootcamp',
                desc: 'Fast-track your digital marketing career with 12 weeks of live mentoring.',
                link: L.course('digital-marketing-bootcamp')
              },
              {
                label: 'Business Analysis Bootcamp',
                desc: 'Become a job-ready Business Analyst in 12 weeks.',
                link: L.course('business-analysis-bootcamp')
              },
              {
                label: 'AI Data Analyst Bootcamp',
                desc: 'A 6-week, hands-on experience using Python, SQL, BI tools and AI.',
                link: L.course('ai-data-analyst-bootcamp')
              }
            ],
            more: { label: 'View all bootcamps', link: L.page('programmes') }
          },
          {
            title: 'Certifications',
            link: L.page('programmes'),
            items: [
              {
                label: 'CompTIA Data+ Certification Programme',
                desc: 'Earn a globally recognised data certification in just 3 months.',
                link: L.course('comptia-data-plus')
              }
            ],
            more: { label: 'View all certifications', link: L.page('programmes') }
          }
        ],
        promo: {
          title: 'Not sure where to start?',
          text: 'Book a free career consultation and get personalised guidance on the right path for you.',
          button: 'Book Consultation',
          link: L.page('consultation')
        }
      },
      {
        id: 'h2',
        label: 'For Business',
        type: 'dropdown',
        children: [
          {
            label: 'Workforce Training',
            desc: 'Upskill your employees through live, expert-led programmes.',
            link: L.page('business')
          },
          { label: 'Hire Talent', desc: 'Access trained, job-ready early-career professionals.', link: L.page('hire') }
        ]
      },
      { id: 'h3', label: 'Success Stories', type: 'link', link: L.page('success-stories') },
      { id: 'h4', label: 'Blog', type: 'link', link: L.page('blog') },
      { id: 'h5', label: 'Community', type: 'link', link: L.page('community') },
      { id: 'h6', label: 'About', type: 'link', link: L.page('about') }
    ],
    secondary: { label: 'Contact', link: L.page('contact') },
    cta: { label: 'Book a Career Consultation', link: L.page('consultation'), variant: 'dark' }
  };

  const footer = {
    about:
      'Live, mentor-led career programmes helping graduates and career switchers break into data, business and digital roles.',
    columns: [
      {
        id: 'f1',
        title: 'Bootcamps',
        links: [
          { label: 'Digital Marketing', link: L.course('digital-marketing-bootcamp') },
          { label: 'Business Analysis', link: L.course('business-analysis-bootcamp') },
          { label: 'AI Data Analyst', link: L.course('ai-data-analyst-bootcamp') },
          { label: 'All Bootcamps →', link: L.page('programmes') }
        ]
      },
      {
        id: 'f2',
        title: 'Career & Certs',
        links: [
          { label: 'CompTIA Data+ Certification Programme', link: L.course('comptia-data-plus') },
          {
            label: 'Data Career Programme: Data Analytics, Data Science & AI',
            link: L.course('ai-data-analyst-career-programme')
          },
          { label: 'All Programmes →', link: L.page('programmes') }
        ]
      },
      {
        id: 'f3',
        title: 'For Business',
        links: [
          { label: 'Workforce Training', link: L.page('business') },
          { label: 'Corporate Workshops', link: L.page('business') },
          { label: 'Hire Talent', link: L.page('hire') },
          { label: 'Book Discovery Call', link: L.page('consultation') }
        ]
      },
      {
        id: 'f4',
        title: 'Company',
        links: [
          { label: 'Success Stories', link: L.page('success-stories') },
          { label: 'Community', link: L.page('community') },
          { label: 'About', link: L.page('about') },
          { label: 'Blog', link: L.page('blog') },
          { label: 'Contact', link: L.page('contact') },
          { label: 'FAQs', link: L.page('faq') }
        ]
      }
    ],
    socials: [
      { icon: 'linkedin', url: 'https://linkedin.com/company/uptrail' },
      { icon: 'instagram', url: 'https://instagram.com/uptrail' },
      { icon: 'youtube', url: 'https://youtube.com/@uptrail' },
      { icon: 'discord', url: 'https://discord.gg/uptrail' }
    ],
    copyright: '© 2026 Uptrail Ltd',
    bottom: [
      { label: 'Privacy Policy', link: L.page('privacy') },
      { label: 'Terms & Conditions', link: L.page('terms') },
      { label: 'Cookie settings', link: L.anchor('cookies') }
    ],
    cookie: {
      enabled: true,
      title: 'We value your privacy',
      text: 'We use cookies to make this site work and, with your consent, to understand how it is used and to measure our adverts. Choose “Accept All” to allow them, “Reject All” to refuse, or “Customise” to choose by category. You can change your mind at any time from “Cookie settings” at the bottom of every page.'
    },
    floating: { whatsapp: true, chat: true, chatLabel: 'Chat with an adviser' }
  };

  /* ---------------------------------------------------------------- pages */
  const logos = [
    'Visa',
    'Tesco Bank',
    'Siemens',
    'ASDA',
    'Amazon',
    'HSBC',
    'Accenture',
    'Barclays',
    'IBM',
    'Santander',
    'Google',
    'Paddy Power'
  ];

  const faqCareer = [
    {
      id: uid(),
      q: 'Do I need any experience to join?',
      a: 'No. Every programme starts from the basics and is built for graduates and career switchers. If you can use a spreadsheet and are curious about numbers or people, you can start.'
    },
    {
      id: uid(),
      q: 'How much time do I need each week?',
      a: 'Plan on 8 to 10 hours: one live mentor-led session, a hands-on project block and optional drop-in clinics. Sessions are recorded if you miss one.'
    },
    {
      id: uid(),
      q: 'Will I get help finding a job?',
      a: 'Yes. Every learner gets CV and LinkedIn reviews, mock interviews and introductions to hiring partners. Our job placement support continues for six months after you finish.'
    },
    {
      id: uid(),
      q: 'Can I pay in instalments?',
      a: 'You can pay upfront or split the fee across monthly instalments with no interest. Eligible adults may also qualify for a funded Skills Bootcamp place.'
    }
  ];

  const home = {
    id: 'home',
    title: 'Home',
    slug: '/',
    status: 'changed',
    nav: true,
    updatedAt: '2026-11-15T09:40',
    updatedBy: 'Rotimi B.',
    seo: {
      title: 'Data Analyst & Business Analysis Courses UK | Uptrail',
      description:
        'Live, part-time, mentor-led programmes in data, business analysis and digital marketing for graduates and career switchers across the UK.',
      og: U('1497366811353-6870744d04b2', 900),
      noindex: false
    },
    sections: [
      N(
        'hero',
        {
          variant: 'split',
          eyebrow: 'Online data analyst, business analysis and digital marketing programmes in the UK',
          title: 'Build Skills That<br><em>Matter</em>',
          text: 'We help graduates and career switchers break into data, business and digital roles.',
          image: U('1573497019940-1c28c88b4f3e', 1600),
          imageAlt: '',
          stat: { value: '1,500+', label: 'learners upskilled and career-ready' },
          buttons: [
            btn('View programmes', L.page('programmes'), 'accent', 'arrow-right'),
            btn('Book a career consultation', L.page('consultation'), 'secondary')
          ],
          featured: {
            show: true,
            label: 'Featured article',
            title: 'Data Analyst Jobs in the UK: Where They Are and How to Find Them',
            link: L.post('data-analyst-jobs-uk')
          }
        },
        { style: { bg: 'none', padT: { d: 0, t: 0, m: 0 }, padB: { d: 0, t: 0, m: 0 }, width: 'full' } }
      ),

      N(
        'logos',
        { title: 'Our alumni now work at', items: logos, marquee: true, speed: 'normal', grayscale: true },
        { style: { bg: 'surface', padT: { d: 28, t: 24, m: 20 }, padB: { d: 28, t: 24, m: 20 }, width: 'contained' } }
      ),

      N(
        'section',
        { name: 'Programmes' },
        {
          adv: { anchor: 'programmes' },
          style: { bg: 'none', padT: { d: 96, t: 72, m: 56 }, padB: { d: 96, t: 72, m: 56 } },
          children: [
            N(
              'columns',
              { cols: 2, ratio: '2-1', gap: 32, valign: 'end' },
              {
                children: [
                  col([
                    N('heading', {
                      eyebrow: 'Programmes',
                      title: 'Career tracks built<br>for real outcomes.',
                      subtitle:
                        'Every programme is live, part-time and mentor-led - designed to fit around your life and end with a portfolio that gets you hired.',
                      align: 'left',
                      size: 'xl',
                      level: 2
                    })
                  ]),
                  col([
                    N('buttons', {
                      items: [btn('All programmes', L.page('programmes'), 'secondary', 'arrow-up-right')],
                      align: 'right'
                    })
                  ])
                ]
              }
            ),
            N('spacer', { size: 40 }),
            N('coursegrid', {
              source: 'all',
              tag: '',
              ids: [],
              sort: 'featured',
              limit: 5,
              layout: 'grid',
              show: {
                image: true,
                category: true,
                duration: true,
                description: true,
                skills: true,
                level: true,
                price: false,
                rating: false
              },
              cta: 'Explore'
            })
          ]
        }
      ),

      N(
        'section',
        { name: 'Latest guides' },
        {
          style: { bg: 'none', padT: { d: 88, t: 64, m: 48 }, padB: { d: 88, t: 64, m: 48 }, divider: 'top' },
          children: [
            N('heading', {
              eyebrow: 'Latest guides',
              title: 'Free guides to starting a data career.',
              subtitle: '',
              align: 'left',
              size: 'lg',
              level: 2
            }),
            N('spacer', { size: 32 }),
            N('postsgrid', {
              source: 'latest',
              tag: '',
              ids: [],
              limit: 3,
              layout: 'joined',
              show: { cover: true, excerpt: true, readTime: true, author: false, date: false }
            }),
            N('spacer', { size: 24 }),
            N('buttons', { items: [btn('All guides', L.page('blog'), 'link', 'arrow-right')], align: 'left' })
          ]
        }
      ),

      N(
        'section',
        { name: 'Learner stories' },
        {
          adv: { anchor: 'stories' },
          style: { bg: 'alt', padT: { d: 96, t: 72, m: 56 }, padB: { d: 96, t: 72, m: 56 } },
          children: [
            N('heading', {
              eyebrow: 'Learner stories',
              title: 'Careers changed,<br>in their own words.',
              subtitle: '',
              align: 'left',
              size: 'xl',
              level: 2
            }),
            N('spacer', { size: 40 }),
            N('testimonials', { variant: 'linkedin', source: 'reviews', items: [], limit: 6 }),
            N('spacer', { size: 32 }),
            N('buttons', { items: [btn('Read all reviews', L.page('reviews'), 'secondary')], align: 'left' })
          ]
        }
      ),

      N(
        'section',
        { name: 'Community' },
        {
          adv: { anchor: 'community' },
          style: { bg: 'none', padT: { d: 96, t: 72, m: 56 }, padB: { d: 96, t: 72, m: 56 } },
          children: [
            N(
              'columns',
              { cols: 2, ratio: '1-1', gap: 56, valign: 'center' },
              {
                children: [
                  col([
                    N('heading', {
                      eyebrow: 'Community',
                      title: 'You will never<br>job-hunt alone.',
                      subtitle:
                        'Every Uptrail learner joins our private Discord - a living network of mentors, peers and alumni who have been exactly where you are.',
                      align: 'left',
                      size: 'xl',
                      level: 2
                    }),
                    N('spacer', { size: 24 }),
                    N('buttons', {
                      items: [btn('Explore the community', L.page('community'), 'secondary')],
                      align: 'left'
                    })
                  ]),
                  col([
                    N('iconlist', {
                      variant: 'cards',
                      columns: 2,
                      pixels: true,
                      items: [
                        {
                          id: uid(),
                          icon: 'users',
                          title: 'Networking',
                          text: 'Meet 1,500+ peers and alumni across 60+ countries and every track.'
                        },
                        {
                          id: uid(),
                          icon: 'book',
                          title: 'Peer learning',
                          text: 'Study groups, accountability pods and live Q&A every week.'
                        },
                        {
                          id: uid(),
                          icon: 'file',
                          title: 'Resume reviews',
                          text: 'Get your CV and portfolio torn apart - kindly - before you apply.'
                        },
                        {
                          id: uid(),
                          icon: 'message',
                          title: 'Job discussions',
                          text: 'A live feed of roles, referrals and interview debriefs.'
                        }
                      ]
                    })
                  ])
                ]
              }
            )
          ]
        }
      ),

      N(
        'faq',
        {
          eyebrow: 'FAQs',
          title: 'Questions before you start?',
          subtitle: 'The short answers. Anything else, talk to an adviser.',
          layout: 'split',
          items: faqCareer,
          allowMultiple: false
        },
        { style: { bg: 'alt', padT: { d: 88, t: 64, m: 48 }, padB: { d: 88, t: 64, m: 48 } } }
      ),

      N(
        'section',
        { name: 'For employers' },
        {
          style: { bg: 'dark', padT: { d: 96, t: 72, m: 56 }, padB: { d: 96, t: 72, m: 56 } },
          children: [
            N('heading', {
              eyebrow: 'For employers',
              title: 'Hire mentor-vetted,<br>job-ready talent.',
              subtitle:
                'Forward-thinking teams partner with Uptrail to build diverse, high-performing data, business and digital functions.',
              align: 'left',
              size: 'xl',
              level: 2
            }),
            N('spacer', { size: 40 }),
            N('features', {
              variant: 'cards',
              columns: 3,
              items: [
                {
                  id: uid(),
                  icon: 'rocket',
                  title: 'Job-ready from day one',
                  text: 'Candidates ship real projects during the programme, so they arrive with proof of skill - not just a certificate.'
                },
                {
                  id: uid(),
                  icon: 'clock',
                  title: 'Hire in days, not months',
                  text: 'Tell us the role and we shortlist vetted, mentor-assessed talent matched to your stack and culture.'
                },
                {
                  id: uid(),
                  icon: 'pound',
                  title: 'Zero upfront cost',
                  text: 'No placement fees to browse our talent pool. You only invest once you find the right person.'
                }
              ]
            }),
            N('spacer', { size: 40 }),
            N('buttons', { items: [btn('Partner with Uptrail', L.page('hire'), 'accent')], align: 'left' })
          ]
        }
      ),

      N(
        'cta',
        {
          title: 'Start your career journey today.',
          text: 'Book a free consultation with our career team, or jump straight in and apply to the next cohort.',
          buttons: [
            btn('View programmes', L.page('programmes'), 'light'),
            btn('Book career consultation', L.page('consultation'), 'ghost-light')
          ],
          pixels: true,
          align: 'center',
          tone: 'accent'
        },
        { style: { bg: 'accent', padT: { d: 112, t: 88, m: 64 }, padB: { d: 112, t: 88, m: 64 } } }
      )
    ]
  };

  const programmes = {
    id: 'programmes',
    title: 'Programmes',
    slug: '/programmes',
    status: 'published',
    nav: true,
    updatedAt: '2026-11-12T14:05',
    updatedBy: 'Ada E.',
    seo: {
      title: 'Part-Time Data Career Programme UK | Uptrail',
      description:
        'Part-time career programmes for graduates and career switchers. Learn Excel, SQL, Python, Power BI and AI live with mentors - finish with a job-ready portfolio.',
      og: '',
      noindex: false
    },
    sections: [
      N(
        'hero',
        {
          variant: 'centered',
          eyebrow: 'Programmes',
          title: 'Part-time data career programme,<br><em>online and mentor-led.</em>',
          text: 'Learn Excel, SQL, Python, Power BI and applied AI live with mentors - and finish with a portfolio that gets you interviews.',
          image: '',
          imageAlt: '',
          buttons: [
            btn('Compare programmes', L.anchor('grid'), 'accent'),
            btn('Book a consultation', L.page('consultation'), 'secondary')
          ],
          stat: null,
          featured: { show: false }
        },
        { style: { bg: 'none', padT: { d: 96, t: 72, m: 56 }, padB: { d: 56, t: 48, m: 40 } } }
      ),
      N(
        'section',
        { name: 'All programmes' },
        {
          adv: { anchor: 'grid' },
          style: { padT: { d: 24, t: 24, m: 16 }, padB: { d: 96, t: 72, m: 56 } },
          children: [
            N('categories', { source: 'tags', layout: 'pills', showCounts: true }),
            N('spacer', { size: 28 }),
            N('coursegrid', {
              source: 'all',
              tag: '',
              ids: [],
              sort: 'featured',
              limit: 6,
              layout: 'grid',
              show: {
                image: true,
                category: true,
                duration: true,
                description: true,
                skills: true,
                level: true,
                price: true,
                rating: true
              },
              cta: 'Explore'
            })
          ]
        }
      ),
      N(
        'features',
        {
          eyebrow: 'Built for a career',
          title: 'What every programme includes',
          subtitle: '',
          variant: 'numbered',
          columns: 4,
          items: [
            {
              id: uid(),
              icon: 'video',
              title: 'Live mentor sessions',
              text: 'Weekly classes with working practitioners, recorded for replay.'
            },
            {
              id: uid(),
              icon: 'briefcase',
              title: 'Portfolio projects',
              text: 'Real datasets and briefs you can show in interviews.'
            },
            {
              id: uid(),
              icon: 'users',
              title: 'Private community',
              text: 'A Discord full of peers, mentors and alumni.'
            },
            {
              id: uid(),
              icon: 'target',
              title: 'Career coaching',
              text: 'CV reviews, mock interviews and six months of placement support.'
            }
          ]
        },
        { style: { bg: 'alt', padT: { d: 88, t: 64, m: 48 }, padB: { d: 88, t: 64, m: 48 } } }
      ),
      N(
        'cta',
        {
          title: 'Not sure which programme fits?',
          text: 'A 20-minute call with our career team is free and there is no obligation.',
          buttons: [btn('Book a free consultation', L.page('consultation'), 'light')],
          pixels: false,
          align: 'left',
          tone: 'dark'
        },
        { style: { bg: 'dark', padT: { d: 72, t: 56, m: 44 }, padB: { d: 72, t: 56, m: 44 } } }
      )
    ]
  };

  const bootcamp = {
    id: 'ba-bootcamp',
    title: 'Business Analysis Bootcamp',
    slug: '/bootcamps/business-analysis-bootcamp',
    status: 'published',
    nav: false,
    updatedAt: '2026-11-08T11:20',
    updatedBy: 'Rotimi B.',
    seo: {
      title: 'Business Analysis Bootcamp UK - 12 Weeks, Online | Uptrail',
      description:
        'Become a job-ready Business Analyst in 12 weeks. Learn requirements gathering, process modelling, Agile/Scrum and stakeholder management.',
      og: courses[1].image,
      noindex: false
    },
    sections: [
      N(
        'hero',
        {
          variant: 'split',
          eyebrow: 'Bootcamp · 12 weeks · Online, part-time',
          title: 'Business Analysis<br><em>Bootcamp</em>',
          text: 'Become a job-ready Business Analyst in 12 weeks. Learn requirements gathering, process modelling, Agile/Scrum and stakeholder management.',
          image: courses[1].image,
          imageAlt: 'Mentor and learner mapping a process on sticky notes',
          stat: { value: '4.9', label: 'average rating from 538 learners' },
          buttons: [
            btn('Apply for the next cohort', L.anchor('apply'), 'accent', 'arrow-right'),
            btn('Download syllabus', L.url('/syllabus/business-analysis.pdf'), 'secondary')
          ],
          featured: { show: false }
        },
        { style: { bg: 'none', padT: { d: 0, t: 0, m: 0 }, padB: { d: 0, t: 0, m: 0 }, width: 'full' } }
      ),
      N(
        'stats',
        {
          items: [
            { id: uid(), value: '12', label: 'weeks, part-time' },
            { id: uid(), value: '36', label: 'live mentor hours' },
            { id: uid(), value: '3', label: 'portfolio projects' },
            { id: uid(), value: '6 mo', label: 'placement support' }
          ],
          layout: 'row'
        },
        { style: { bg: 'surface', padT: { d: 40, t: 32, m: 28 }, padB: { d: 40, t: 32, m: 28 } } }
      ),
      N(
        'section',
        { name: 'What you will learn' },
        {
          style: { padT: { d: 88, t: 64, m: 48 }, padB: { d: 88, t: 64, m: 48 } },
          children: [
            N('heading', {
              eyebrow: 'Curriculum',
              title: 'What you will learn',
              subtitle: 'Twelve weeks, four modules, one capstone that mirrors a real BA engagement.',
              align: 'left',
              size: 'lg',
              level: 2
            }),
            N('spacer', { size: 32 }),
            N('iconlist', {
              variant: 'checks',
              columns: 2,
              pixels: false,
              items: [
                {
                  id: uid(),
                  icon: 'check',
                  title: 'Requirements engineering',
                  text: 'Elicit, document and prioritise requirements with workshops and interviews.'
                },
                {
                  id: uid(),
                  icon: 'check',
                  title: 'Process mapping (BPMN)',
                  text: 'Model as-is and to-be processes your stakeholders can sign off.'
                },
                {
                  id: uid(),
                  icon: 'check',
                  title: 'Agile & Scrum',
                  text: 'Write user stories, run refinement and work inside a sprint.'
                },
                {
                  id: uid(),
                  icon: 'check',
                  title: 'Stakeholder management',
                  text: 'Handle conflicting priorities and communicate trade-offs clearly.'
                },
                {
                  id: uid(),
                  icon: 'check',
                  title: 'Jira & Confluence',
                  text: 'Run a backlog and documentation hub the way UK teams do.'
                },
                {
                  id: uid(),
                  icon: 'check',
                  title: 'Interview readiness',
                  text: 'Mock panels, case studies and CV coaching with working BAs.'
                }
              ]
            })
          ]
        }
      ),
      N(
        'instructors',
        {
          source: 'all',
          ids: [],
          limit: 3,
          layout: 'cards',
          title: 'Learn from working analysts',
          eyebrow: 'Your mentors'
        },
        { style: { bg: 'alt', padT: { d: 88, t: 64, m: 48 }, padB: { d: 88, t: 64, m: 48 } } }
      ),
      N(
        'pricing',
        {
          eyebrow: 'Tuition',
          title: 'Choose how you pay',
          subtitle: 'Same cohort, same mentors. Pick the plan that suits your budget.',
          plans: [
            {
              id: uid(),
              name: 'Pay in full',
              price: '£1,695',
              period: 'one-off',
              highlight: false,
              features: [
                'All 12 weeks of live sessions',
                'Recordings and templates',
                'Career coaching',
                'Certificate of completion'
              ],
              cta: 'Apply now'
            },
            {
              id: uid(),
              name: 'Monthly instalments',
              price: '£565',
              period: 'x 3 months, 0% interest',
              highlight: true,
              features: [
                'Everything in Pay in full',
                'Spread the cost',
                'No credit check',
                'Cancel before cohort start'
              ],
              cta: 'Apply now'
            },
            {
              id: uid(),
              name: 'Skills Bootcamp (funded)',
              price: 'Free',
              period: 'if eligible',
              highlight: false,
              features: [
                'Government-funded place',
                'Employer or guaranteed-interview route',
                'Same curriculum',
                'Eligibility check in 2 minutes'
              ],
              cta: 'Check eligibility'
            }
          ]
        },
        { style: { bg: 'none', padT: { d: 88, t: 64, m: 48 }, padB: { d: 88, t: 64, m: 48 } } }
      ),
      N(
        'reviews',
        { course: 'c2', limit: 3, layout: 'cards', title: 'What learners say' },
        { style: { bg: 'alt', padT: { d: 88, t: 64, m: 48 }, padB: { d: 88, t: 64, m: 48 } } }
      ),
      N(
        'form',
        {
          title: 'Apply for the next cohort',
          text: 'Starts 12 January 2027. Tell us a little about yourself and an adviser will reply within one working day.',
          fields: [
            { id: uid(), type: 'text', label: 'Full name', required: true },
            { id: uid(), type: 'email', label: 'Email', required: true },
            { id: uid(), type: 'tel', label: 'Phone', required: false },
            {
              id: uid(),
              type: 'select',
              label: 'Current situation',
              required: true,
              options: 'Recent graduate, Career switcher, Returning to work, Already working in BA'
            },
            { id: uid(), type: 'textarea', label: 'Anything we should know?', required: false }
          ],
          submit: 'Send application',
          success: 'Thanks! An adviser will email you within one working day.',
          notify: 'admissions@uptrail.co.uk'
        },
        {
          adv: { anchor: 'apply' },
          style: { bg: 'surface', padT: { d: 88, t: 64, m: 48 }, padB: { d: 88, t: 64, m: 48 }, width: 'narrow' }
        }
      ),
      N(
        'faq',
        {
          eyebrow: 'FAQs',
          title: 'About this bootcamp',
          subtitle: '',
          layout: 'stack',
          items: faqCareer.slice(0, 3),
          allowMultiple: false
        },
        { style: { bg: 'none', padT: { d: 88, t: 64, m: 48 }, padB: { d: 88, t: 64, m: 48 }, width: 'narrow' } }
      )
    ]
  };

  const blog = {
    id: 'blog',
    title: 'Blog',
    slug: '/blog',
    status: 'published',
    nav: true,
    updatedAt: '2026-11-10T09:12',
    updatedBy: 'Amara O.',
    seo: { title: 'Guides for starting a data career | Uptrail Blog', description: '', og: '', noindex: false },
    sections: [
      N(
        'hero',
        {
          variant: 'centered',
          eyebrow: 'Blog',
          title: 'Free guides to<br><em>starting a data career.</em>',
          text: 'Salaries, routes in, funding and portfolio advice from the mentors who hire and train analysts every week.',
          image: '',
          imageAlt: '',
          buttons: [],
          stat: null,
          featured: { show: false }
        },
        { style: { padT: { d: 88, t: 64, m: 48 }, padB: { d: 40, t: 32, m: 24 } } }
      ),
      N(
        'section',
        { name: 'All guides' },
        {
          style: { padT: { d: 24, t: 24, m: 16 }, padB: { d: 96, t: 72, m: 56 } },
          children: [
            N('postsgrid', {
              source: 'latest',
              tag: '',
              ids: [],
              limit: 6,
              layout: 'cards',
              show: { cover: true, excerpt: true, readTime: true, author: true, date: true }
            })
          ]
        }
      ),
      N(
        'form',
        {
          title: 'Get new guides in your inbox',
          text: 'One practical email a fortnight. No spam, unsubscribe any time.',
          fields: [{ id: uid(), type: 'email', label: 'Email', required: true }],
          submit: 'Subscribe',
          success: 'You are in. Watch your inbox.',
          notify: 'hello@uptrail.co.uk'
        },
        { style: { bg: 'alt', padT: { d: 72, t: 56, m: 44 }, padB: { d: 72, t: 56, m: 44 }, width: 'narrow' } }
      )
    ]
  };

  const hire = {
    id: 'hire',
    title: 'Hire talent',
    slug: '/hire',
    status: 'changed',
    nav: false,
    updatedAt: '2026-11-14T17:30',
    updatedBy: 'Ada E.',
    seo: { title: 'Hire Junior Data & Digital Talent - Pre-Vetted | Uptrail', description: '', og: '', noindex: false },
    sections: [
      N(
        'hero',
        {
          variant: 'centered',
          eyebrow: 'For employers',
          title: 'Hire talent that is<br><em>ready to contribute.</em>',
          text: 'Mentor-vetted, project-proven early-career talent in data, business and digital roles. Shortlists matched to your stack in days - no upfront cost.',
          image: '',
          imageAlt: '',
          buttons: [
            btn('Request a shortlist', L.anchor('shortlist'), 'accent'),
            btn('Book a discovery call', L.page('consultation'), 'secondary')
          ],
          stat: null,
          featured: { show: false }
        },
        { style: { padT: { d: 96, t: 72, m: 56 }, padB: { d: 64, t: 48, m: 40 } } }
      ),
      N(
        'stats',
        {
          items: [
            { id: uid(), value: '1,500+', label: 'learners trained' },
            { id: uid(), value: '92%', label: 'hired within 6 months' },
            { id: uid(), value: '7 days', label: 'median time to shortlist' },
            { id: uid(), value: '£0', label: 'placement fees to browse' }
          ],
          layout: 'row'
        },
        { style: { bg: 'surface', padT: { d: 40, t: 32, m: 28 }, padB: { d: 40, t: 32, m: 28 } } }
      ),
      N(
        'features',
        {
          eyebrow: 'How it works',
          title: 'From brief to hire in three steps',
          subtitle: '',
          variant: 'numbered',
          columns: 3,
          items: [
            {
              id: uid(),
              icon: 'message',
              title: 'Tell us the role',
              text: 'Share the stack, team and the problems the hire will own.'
            },
            {
              id: uid(),
              icon: 'users',
              title: 'Meet vetted candidates',
              text: 'We shortlist mentor-assessed learners with live project evidence.'
            },
            {
              id: uid(),
              icon: 'handshake',
              title: 'Hire with confidence',
              text: 'Interview, trial a task and hire. You only pay when you find the right person.'
            }
          ]
        },
        { style: { padT: { d: 88, t: 64, m: 48 }, padB: { d: 88, t: 64, m: 48 } } }
      ),
      N(
        'form',
        {
          title: 'Request a shortlist',
          text: 'Tell us about the role and we will reply with matched candidates within a week.',
          fields: [
            { id: uid(), type: 'text', label: 'Your name', required: true },
            { id: uid(), type: 'email', label: 'Work email', required: true },
            { id: uid(), type: 'text', label: 'Company', required: true },
            {
              id: uid(),
              type: 'select',
              label: 'Role type',
              required: true,
              options: 'Data analyst, Business analyst, Digital marketer, Other'
            },
            { id: uid(), type: 'textarea', label: 'Role details', required: false }
          ],
          submit: 'Request shortlist',
          success: 'Thank you. We will be in touch within one working day.',
          notify: 'partners@uptrail.co.uk'
        },
        {
          adv: { anchor: 'shortlist' },
          style: { bg: 'alt', padT: { d: 88, t: 64, m: 48 }, padB: { d: 88, t: 64, m: 48 }, width: 'narrow' }
        }
      )
    ]
  };

  const about = {
    id: 'about',
    title: 'About',
    slug: '/about',
    status: 'published',
    nav: true,
    updatedAt: '2026-10-30T10:00',
    updatedBy: 'Rotimi B.',
    seo: {
      title: 'About Uptrail | Online Data & Business Analyst Courses UK',
      description:
        'Uptrail helps graduates and career switchers break into data, business and digital roles through live, mentor-led programmes. UK-registered, globally taught.',
      og: '',
      noindex: false
    },
    sections: [
      N(
        'hero',
        {
          variant: 'split',
          eyebrow: 'About Uptrail',
          title: 'Careers are built,<br><em>not found.</em>',
          text: 'Uptrail is a UK-registered, globally taught school for the data, business and digital roles employers struggle to fill.',
          image: U('1521737711867-e3b97375f902', 1400),
          imageAlt: 'The Uptrail team in the London office',
          stat: { value: '60+', label: 'countries represented in our community' },
          buttons: [btn('Meet the mentors', L.anchor('team'), 'accent')],
          featured: { show: false }
        },
        { style: { padT: { d: 0, t: 0, m: 0 }, padB: { d: 0, t: 0, m: 0 }, width: 'full' } }
      ),
      N(
        'section',
        { name: 'Our story' },
        {
          style: { padT: { d: 88, t: 64, m: 48 }, padB: { d: 88, t: 64, m: 48 }, width: 'narrow' },
          children: [
            N('heading', {
              eyebrow: 'Our story',
              title: 'We started with one cohort of twelve.',
              subtitle: '',
              align: 'left',
              size: 'lg',
              level: 2
            }),
            N('richtext', {
              html: '<p>In 2022 a small group of analysts from banking, retail and engineering began teaching evening classes for graduates who could not get a first data role. Every learner built a real project with a real mentor.</p><p>Four years and 1,500 learners later, the principle is the same: live teaching, honest feedback and a portfolio that proves you can do the job.</p>'
            })
          ]
        }
      ),
      N(
        'instructors',
        { source: 'all', ids: [], limit: 4, layout: 'cards', title: 'The people who teach you', eyebrow: 'Mentors' },
        { adv: { anchor: 'team' }, style: { bg: 'alt', padT: { d: 88, t: 64, m: 48 }, padB: { d: 88, t: 64, m: 48 } } }
      )
    ]
  };

  const contact = {
    id: 'contact',
    title: 'Contact',
    slug: '/contact',
    status: 'published',
    nav: true,
    updatedAt: '2026-10-02T15:45',
    updatedBy: 'Ada E.',
    seo: {
      title: 'Contact Uptrail | Phone, WhatsApp & Email, London',
      description:
        'Questions about programmes, corporate training or hiring our graduates? Contact the Uptrail team - we usually respond within 24 hours, Sundays excluded.',
      og: '',
      noindex: false
    },
    sections: [
      N(
        'section',
        { name: 'Contact' },
        {
          style: { padT: { d: 96, t: 72, m: 56 }, padB: { d: 96, t: 72, m: 56 } },
          children: [
            N('heading', {
              eyebrow: 'Contact',
              title: 'Talk to our team.',
              subtitle:
                'Questions about programmes, corporate training or hiring our graduates? We usually respond within 24 hours, Sundays excluded.',
              align: 'left',
              size: 'xl',
              level: 1
            }),
            N('spacer', { size: 40 }),
            N(
              'columns',
              { cols: 2, ratio: '1-1', gap: 48, valign: 'start' },
              {
                children: [
                  col([
                    N('iconlist', {
                      variant: 'plain',
                      columns: 1,
                      pixels: false,
                      items: [
                        { id: uid(), icon: 'mail', title: 'Email', text: 'hello@uptrail.co.uk' },
                        { id: uid(), icon: 'whatsapp', title: 'WhatsApp', text: '+44 7700 900 412 · Mon–Sat, 9am–6pm' },
                        { id: uid(), icon: 'call', title: 'Phone', text: '+44 20 7946 0321' },
                        {
                          id: uid(),
                          icon: 'pin',
                          title: 'Office',
                          text: '71 Shelton Street, Covent Garden, London WC2H 9JQ'
                        }
                      ]
                    })
                  ]),
                  col([
                    N('form', {
                      title: 'Send us a message',
                      text: '',
                      fields: [
                        { id: uid(), type: 'text', label: 'Full name', required: true },
                        { id: uid(), type: 'email', label: 'Email', required: true },
                        {
                          id: uid(),
                          type: 'select',
                          label: 'Topic',
                          required: true,
                          options: 'Programmes, Corporate training, Hiring, Something else'
                        },
                        { id: uid(), type: 'textarea', label: 'Message', required: true }
                      ],
                      submit: 'Send message',
                      success: 'Message sent. We will reply within 24 hours.',
                      notify: 'hello@uptrail.co.uk',
                      bare: true
                    })
                  ])
                ]
              }
            )
          ]
        }
      )
    ]
  };

  const stub = (id, title, slug, status, nav) => ({
    id,
    title,
    slug,
    status,
    nav,
    updatedAt: '2026-09-18T10:00',
    updatedBy: 'Rotimi B.',
    seo: { title: title + ' | Uptrail', description: 'Uptrail — ' + title.toLowerCase() + '.', og: '', noindex: false },
    sections: [
      N(
        'heading',
        {
          eyebrow: title,
          title: title,
          subtitle: 'Content for this page lives in the same block model.',
          align: 'left',
          size: 'xl',
          level: 1
        },
        { style: { padT: { d: 96, t: 72, m: 56 }, padB: { d: 96, t: 72, m: 56 } } }
      )
    ]
  });

  const pages = [
    home,
    programmes,
    bootcamp,
    blog,
    hire,
    about,
    contact,
    stub('success-stories', 'Success stories', '/success-stories', 'published', true),
    stub('community', 'Community', '/community', 'published', true),
    stub('business', 'Workforce training', '/business', 'published', false),
    stub('faq', 'FAQs', '/faq', 'published', false),
    stub('consultation', 'Book a consultation', '/consultation', 'published', false),
    stub('privacy', 'Privacy policy', '/privacy', 'draft', false)
  ];

  /* ---------------------------------------------------------------- course page template (dynamic) */
  const courseTemplate = {
    id: 'course-template',
    title: 'Course page template',
    slug: '/course/[slug]',
    status: 'published',
    system: true,
    nav: false,
    updatedAt: '2026-11-06T10:15',
    updatedBy: 'Rotimi B.',
    seo: { title: '{course.title} | Uptrail', description: '{course.excerpt}', og: '{course.image}', noindex: false },
    sections: [
      N(
        'course-header',
        {
          bind: {
            title: 'course.title',
            description: 'course.description',
            image: 'course.image',
            price: 'course.price',
            cta: 'Apply for the next cohort'
          },
          showBreadcrumb: true,
          showFacts: true
        },
        { style: { bg: 'none', padT: { d: 72, t: 56, m: 40 }, padB: { d: 56, t: 40, m: 32 } } }
      ),
      N(
        'section',
        { name: 'Body' },
        {
          style: { padT: { d: 24, t: 24, m: 16 }, padB: { d: 72, t: 56, m: 40 } },
          children: [
            N(
              'columns',
              { cols: 2, ratio: '2-1', gap: 48, valign: 'start' },
              {
                children: [
                  col([
                    N('heading', {
                      eyebrow: 'Curriculum',
                      title: 'What you will learn',
                      subtitle: '',
                      align: 'left',
                      size: 'lg',
                      level: 2
                    }),
                    N('course-curriculum', { bind: { modules: 'course.curriculum' }, expandFirst: true }),
                    N('spacer', { size: 40 }),
                    N('reviews', { course: 'bound', limit: 3, layout: 'cards', title: 'Learner reviews' })
                  ]),
                  col([
                    N('course-pricing', {
                      bind: { price: 'course.price', cohort: 'course.nextCohort' },
                      cta: 'Apply for the next cohort',
                      showGuarantee: true
                    }),
                    N('spacer', { size: 24 }),
                    N('course-instructor', { bind: { instructor: 'course.instructor' } })
                  ])
                ]
              }
            )
          ]
        }
      ),
      N(
        'cta',
        {
          title: 'Ready to start?',
          text: 'Applications close two weeks before each cohort begins.',
          buttons: [btn('Apply for the next cohort', L.anchor('apply'), 'light')],
          pixels: false,
          align: 'left',
          tone: 'dark'
        },
        { style: { bg: 'dark', padT: { d: 64, t: 48, m: 40 }, padB: { d: 64, t: 48, m: 40 } } }
      )
    ]
  };

  const courseDetails = {
    'business-analysis-bootcamp': {
      nextCohort: 'Starts 12 Jan 2027',
      seats: 7,
      instructor: 'i2',
      fullDescription:
        'Become a job-ready Business Analyst in 12 weeks. Learn requirements gathering, process modelling, Agile/Scrum and stakeholder management through live sessions and a capstone engagement.',
      curriculum: [
        {
          title: 'Module 1 · The BA role & requirements',
          weeks: 'Weeks 1–3',
          lessons: [
            'What business analysts actually do',
            'Stakeholder maps and interviews',
            'Eliciting and documenting requirements',
            'MoSCoW and prioritisation workshop'
          ]
        },
        {
          title: 'Module 2 · Process modelling',
          weeks: 'Weeks 4–6',
          lessons: [
            'As-is process discovery',
            'BPMN 2.0 in practice',
            'Gap analysis and to-be design',
            'Process improvement case study'
          ]
        },
        {
          title: 'Module 3 · Agile delivery',
          weeks: 'Weeks 7–9',
          lessons: [
            'Scrum roles and ceremonies',
            'Writing great user stories',
            'Backlog refinement in Jira',
            'Acceptance criteria and UAT'
          ]
        },
        {
          title: 'Module 4 · Capstone & career',
          weeks: 'Weeks 10–12',
          lessons: [
            'Capstone engagement with a live client brief',
            'Presenting to stakeholders',
            'CV, LinkedIn and portfolio clinic',
            'Mock interview panels'
          ]
        }
      ]
    },
    'digital-marketing-bootcamp': {
      nextCohort: 'Starts 19 Jan 2027',
      seats: 12,
      instructor: 'i3',
      fullDescription: courses[0].desc,
      curriculum: [
        {
          title: 'Module 1 · Search & content',
          weeks: 'Weeks 1–4',
          lessons: ['SEO fundamentals', 'Keyword research', 'Content strategy']
        },
        {
          title: 'Module 2 · Paid & social',
          weeks: 'Weeks 5–8',
          lessons: ['Meta ads', 'Google Ads', 'Social calendars']
        },
        {
          title: 'Module 3 · Measurement & portfolio',
          weeks: 'Weeks 9–12',
          lessons: ['GA4', 'Reporting', 'Portfolio campaign']
        }
      ]
    },
    'ai-data-analyst-bootcamp': {
      nextCohort: 'Starts 5 Jan 2027',
      seats: 3,
      instructor: 'i4',
      fullDescription: courses[3].desc,
      curriculum: [
        { title: 'Module 1 · SQL & Python', weeks: 'Weeks 1–2', lessons: ['SQL joins', 'pandas basics'] },
        {
          title: 'Module 2 · BI & AI tools',
          weeks: 'Weeks 3–4',
          lessons: ['Power BI dashboards', 'AI-assisted analysis']
        },
        { title: 'Module 3 · Capstone', weeks: 'Weeks 5–6', lessons: ['End-to-end analytics project'] }
      ]
    }
  };

  /* ---------------------------------------------------------------- templates / saved sections */
  const savedSections = [
    {
      id: 'ss1',
      name: 'Newsletter signup',
      by: 'Rotimi B.',
      uses: 3,
      node: () =>
        N(
          'form',
          {
            title: 'Get new guides in your inbox',
            text: 'One practical email a fortnight.',
            fields: [{ id: uid(), type: 'email', label: 'Email', required: true }],
            submit: 'Subscribe',
            success: 'You are in.',
            notify: 'hello@uptrail.co.uk'
          },
          { style: { bg: 'alt', width: 'narrow' } }
        )
    },
    {
      id: 'ss2',
      name: 'Next cohort strip',
      by: 'Ada E.',
      uses: 5,
      node: () =>
        N(
          'stats',
          {
            items: [
              { id: uid(), value: '12 Jan', label: 'next cohort starts' },
              { id: uid(), value: '7', label: 'seats left' },
              { id: uid(), value: '0%', label: 'interest instalments' }
            ],
            layout: 'row'
          },
          { style: { bg: 'surface', padT: { d: 32, t: 28, m: 24 }, padB: { d: 32, t: 28, m: 24 } } }
        )
    }
  ];

  const sectionTemplates = [
    {
      id: 'st1',
      name: 'Uptrail hero',
      desc: 'Split hero with stat and featured article',
      icon: 'layout',
      make: () => JSON.parse(JSON.stringify(home.sections[0]))
    },
    {
      id: 'st2',
      name: 'Alumni logo strip',
      desc: 'Marquee of employer logos',
      icon: 'building',
      make: () => JSON.parse(JSON.stringify(home.sections[1]))
    },
    {
      id: 'st3',
      name: 'Career tracks grid',
      desc: 'Heading + course grid from your catalogue',
      icon: 'grid',
      make: () => JSON.parse(JSON.stringify(home.sections[2]))
    },
    {
      id: 'st4',
      name: 'Learner stories wall',
      desc: 'LinkedIn-style testimonial wall',
      icon: 'quote',
      make: () => JSON.parse(JSON.stringify(home.sections[4]))
    },
    {
      id: 'st5',
      name: 'Employer band',
      desc: 'Dark band with three benefit cards',
      icon: 'briefcase',
      make: () => JSON.parse(JSON.stringify(home.sections[7]))
    },
    {
      id: 'st6',
      name: 'Final CTA band',
      desc: 'Accent band with pixel art',
      icon: 'megaphone',
      make: () => JSON.parse(JSON.stringify(home.sections[8]))
    }
  ];

  /* ---------------------------------------------------------------- history / forms / misc for secondary screens */
  const versions = [
    {
      id: 'v14',
      kind: 'published',
      at: '2026-11-14T16:42',
      by: 'Rotimi B.',
      note: 'Published home, programmes',
      pages: ['home', 'programmes'],
      current: true
    },
    {
      id: 'v13a',
      kind: 'autosave',
      at: '2026-11-14T15:58',
      by: 'Ada E.',
      note: 'Autosaved draft · Hire talent',
      pages: ['hire']
    },
    {
      id: 'v13',
      kind: 'published',
      at: '2026-11-12T14:05',
      by: 'Ada E.',
      note: 'Published programmes · new course grid',
      pages: ['programmes']
    },
    {
      id: 'v12a',
      kind: 'autosave',
      at: '2026-11-10T09:10',
      by: 'Amara O.',
      note: 'Autosaved draft · Blog',
      pages: ['blog']
    },
    {
      id: 'v12',
      kind: 'published',
      at: '2026-11-08T11:20',
      by: 'Rotimi B.',
      note: 'Published Business Analysis Bootcamp',
      pages: ['ba-bootcamp']
    },
    {
      id: 'v11',
      kind: 'published',
      at: '2026-10-30T10:00',
      by: 'Rotimi B.',
      note: 'Published About + footer links',
      pages: ['about']
    },
    {
      id: 'v10',
      kind: 'published',
      at: '2026-10-02T15:45',
      by: 'Ada E.',
      note: 'Published Contact form',
      pages: ['contact']
    },
    {
      id: 'v9',
      kind: 'published',
      at: '2026-09-18T10:00',
      by: 'Rotimi B.',
      note: 'Initial site from “Career academy” starter',
      pages: ['home', 'programmes', 'blog', 'about', 'contact']
    }
  ];

  const submissions = [
    {
      id: 's1',
      name: 'Chloe Barnes',
      email: 'chloe.barnes@gmail.com',
      phone: '+44 7700 900118',
      message: 'Is the Business Analysis Bootcamp suitable if my degree is in English Literature?',
      page: '/bootcamps/business-analysis-bootcamp',
      form: 'Cohort application',
      at: '2026-11-15T08:12',
      status: 'new'
    },
    {
      id: 's2',
      name: 'Femi Adeyemi',
      email: 'femi@northgatelogistics.co.uk',
      phone: '+44 7700 900226',
      message: 'We need two junior data analysts for our Leeds team from January.',
      page: '/hire',
      form: 'Hiring request',
      at: '2026-11-14T17:48',
      status: 'new'
    },
    {
      id: 's3',
      name: 'Marta Kowalczyk',
      email: 'marta.k@outlook.com',
      phone: '',
      message: 'Do you offer instalments for the Data Career Programme?',
      page: '/contact',
      form: 'Contact',
      at: '2026-11-14T11:03',
      status: 'replied'
    },
    {
      id: 's4',
      name: 'James Okoro',
      email: 'james.okoro@yahoo.co.uk',
      phone: '+44 7700 900347',
      message: 'Can I join mid-cohort if I miss the start date?',
      page: '/bootcamps/business-analysis-bootcamp',
      form: 'Cohort application',
      at: '2026-11-13T19:21',
      status: 'new'
    },
    {
      id: 's5',
      name: 'Sana Iqbal',
      email: 'sana@brightpathhr.com',
      phone: '+44 7700 900451',
      message: 'Looking for a workforce training quote for 25 people.',
      page: '/business',
      form: 'Contact',
      at: '2026-11-13T09:40',
      status: 'replied'
    },
    {
      id: 's6',
      name: 'Oliver Grant',
      email: 'oliver.grant@proton.me',
      phone: '',
      message: '',
      page: '/blog',
      form: 'Newsletter',
      at: '2026-11-12T21:15',
      status: 'new'
    },
    {
      id: 's7',
      name: 'Ngozi Eze',
      email: 'ngozi.eze@gmail.com',
      phone: '+44 7700 900502',
      message: 'Is the CompTIA exam voucher included in the fee?',
      page: '/contact',
      form: 'Contact',
      at: '2026-11-12T13:30',
      status: 'replied'
    },
    {
      id: 's8',
      name: 'Hannah Lewis',
      email: 'hannah.lewis@icloud.com',
      phone: '+44 7700 900613',
      message: 'Applying for the January cohort of the AI Data Analyst Bootcamp.',
      page: '/programmes',
      form: 'Cohort application',
      at: '2026-11-11T16:55',
      status: 'archived'
    }
  ];

  const redirects = [
    { id: 'rd1', from: '/bootcamp/ba', to: '/bootcamps/business-analysis-bootcamp', code: 301, hits: 212 },
    { id: 'rd2', from: '/careers', to: '/hire', code: 301, hits: 87 },
    { id: 'rd3', from: '/courses/data-career', to: '/programmes/ai-data-analyst-career-programme', code: 302, hits: 41 }
  ];

  const systemPages = [
    {
      id: 'sys-courses',
      title: 'Courses catalogue',
      path: '/courses',
      note: 'Lists every published course. Bound to platform data.',
      status: 'published'
    },
    {
      id: 'course-template',
      title: 'Course page template',
      path: '/course/[slug]',
      note: 'One template renders every course page.',
      status: 'published'
    },
    {
      id: 'sys-login',
      title: 'Login & sign up',
      path: '/login',
      note: 'Auth routes. Header and footer follow the site chrome.',
      status: 'published'
    },
    {
      id: 'sys-404',
      title: '404 · Page not found',
      path: '/404',
      note: 'Shown when a URL does not match any page.',
      status: 'published'
    }
  ];

  const people = [
    { id: 'u1', name: 'Rotimi B.', initials: 'RB' },
    { id: 'u2', name: 'Ada E.', initials: 'AE' },
    { id: 'u3', name: 'Amara O.', initials: 'AO' }
  ];

  const oldCopy = {
    v14: {
      home: [
        ['Build Skills That<br><em>Matter</em>', 'Launch Your<br><em>Data Career</em>'],
        ['Book a Career Consultation', 'Book a call']
      ]
    },
    v13: {
      programmes: [
        [
          'Part-time data career programme,<br><em>online and mentor-led.</em>',
          'Our career programmes,<br><em>delivered online.</em>'
        ],
        ['Explore', 'View']
      ],
      home: [['Build Skills That<br><em>Matter</em>', 'Learn data skills<br><em>online</em>']]
    },
    v12: { 'ba-bootcamp': [['Business Analysis Bootcamp', 'Business Analysis Course']] },
    v11: { about: [['About', 'About us']] },
    v10: { contact: [['Contact', 'Get in touch']] }
  };

  window.SITE = {
    oldCopy: oldCopy,
    id: 'site_uptrail',
    name: 'Uptrail',
    domain: 'uptrail.co.uk',
    previewDomain: 'uptrail.classroomio.com',
    theme: { template: 'custom', overrides: {} },
    header: header,
    footer: footer,
    pages: pages,
    courseTemplate: courseTemplate,
    data: {
      courses: courses,
      courseDetails: courseDetails,
      posts: posts,
      reviews: reviews,
      instructors: instructors,
      paths: paths,
      categories: categories
    },
    assets: assets,
    savedSections: savedSections,
    sectionTemplates: sectionTemplates,
    versions: versions,
    submissions: submissions,
    redirects: redirects,
    systemPages: systemPages,
    people: people
  };
  window.SITE_UTILS = { uid: uid, N: N, L: L, U: U, btn: btn, col: col };
})();
