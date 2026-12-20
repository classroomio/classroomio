export const ARFEEN_KHAN_QUOTE =
  'I’ve built my own platform in the past and then I came across ClassroomIO and actually blew my mind. … I think it’s going to be a winner. Great team, great product, great platform. And just simply great.';

export const ARFEEN_KHAN_CREDENTIALS = ['25+ years in personal transformation', '4,000 coaches worldwide'];

export interface CustomerGridCard {
  company: string;
  tag: string;
  title: string;
  quote: string;
  image: string;
  person: string;
  role: string;
  href: string;
}

export const CUSTOMER_CARDS: CustomerGridCard[] = [
  {
    company: 'SensorHubb',
    tag: 'Customer training',
    title: 'Prompt, professional support',
    quote:
      'My favorite part of using ClassroomIO has been the extremely professional and prompt response from their team.',
    image: '/home/images/sensorhubb-poster.webp',
    person: 'Andrew Bedell',
    role: 'Strategy and Operations Intern',
    href: '/customers/sensorhubb'
  },
  {
    company: 'Incredible You',
    tag: 'Partner training',
    title: 'How Incredible You is building a more flexible coaching and certification platform with ClassroomIO',
    quote: ARFEEN_KHAN_QUOTE,
    image: '/home/images/arfeen-hkan.png',
    person: 'Arfeen Khan',
    role: 'Founder, Incredible You',
    href: '/customers/arfeen-khan'
  },
  {
    company: 'QuickEasy Business Systems',
    tag: 'Client training',
    title: 'Clients see how their staff are doing',
    quote:
      'We love it because it helps us get training material out to clients, while clients can also monitor progress of their staff.',
    image: '/home/images/jody.webp',
    person: 'Jody Segers',
    role: 'MD',
    href: '/customers/quickeasy'
  },
  {
    company: 'dBlocked',
    tag: 'Web3 courses',
    title: 'A program bootstrapped on ClassroomIO',
    quote:
      'ClassroomIO really helped me bootstrap my program. The dashboard is extremely intuitive. I could navigate most of it without any help.',
    image: '/home/images/pranav.webp',
    person: 'Pranav Singhal',
    role: 'Web3 instructor',
    href: '/customers/dblocked'
  },
  {
    company: 'Dr Ozzy',
    tag: 'Academic programs',
    title: 'Focus on learning, not the platform',
    quote:
      'ClassroomIO helps me focus on the learning experience rather than getting caught up in a complicated platform.',
    image: '/home/images/drozzy.webp',
    person: 'Dr Ozzy',
    role: 'Academic Programs Coordinator',
    href: '/customers/dr-ozzy'
  }
];
