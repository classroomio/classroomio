export interface TestimonialQuoteSegment {
  text: string;
  highlight?: boolean;
}

export interface CustomerTestimonial {
  id: string;
  name: string;
  role: string;
  avatar?: string;
  companyLogo?: string;
  rating?: number;
  quote: TestimonialQuoteSegment[];
}

export const customerTestimonials: CustomerTestimonial[] = [
  {
    id: 'antonio-di-noto',
    name: 'Antonio Di Noto',
    role: 'Manager at SMI Technologies & Consulting',
    avatar: '/home/images/testimonials/antonio-di-noto.jpg',
    companyLogo: '/home/images/testimonials/logos/smi-technologies.jpg',
    rating: 5,
    quote: [
      { text: 'We have more than 350 company employees that access the company’s space on ClassroomIO. ' },
      {
        text: 'It is a very good product, well thought, well implemented and with a very good support.',
        highlight: true
      }
    ]
  },
  {
    id: 'jj',
    name: 'JJ',
    role: 'Founder and General Partner of OSS Capital',
    avatar: '/home/images/testimonials/jj.jpg',
    quote: [
      { text: 'Just discovered @classroomio — super cool open source platform', highlight: true },
      { text: ' for running tech boot camps by the talented @rotimi_best. 🇳🇬 🫶🏼' }
    ]
  },
  {
    id: 'joseph-brendan',
    name: 'Joseph Brendan',
    role: 'CEO of Dev And Design',
    avatar: '/home/images/testimonials/joseph-brendan.jpg',
    rating: 5,
    quote: [
      { text: 'ClassroomIO ' },
      { text: 'is one of the best products to come out of Nigeria in the last 5 years.', highlight: true }
    ]
  },
  {
    id: 'salim-oyinlola',
    name: 'Salim Oyinlọlá',
    role: 'Cofounder of Beyond The Classroom',
    avatar: '/home/images/testimonials/salim-oyinlola.jpg',
    rating: 5,
    quote: [
      {
        text: 'You know how I keep saying I do not recommend nonsense, yeah? This is no different. As we tell stories, know that if you have students you want to teach anything online, '
      },
      { text: 'the best tool to help you quickly get started is ClassroomIO', highlight: true }
    ]
  },
  {
    id: 'anthony-oconnell',
    name: "Anthony O'Connell",
    role: 'Founder, ONE',
    avatar: '/home/images/testimonials/anthony-oconnell.jpg',
    rating: 5,
    quote: [
      { text: 'Absolutely beautiful software', highlight: true },
      {
        text: '. If you are looking for a modern learning management system powered by extremely elegant tech - Sveltekit, Supabase and Vercel AI SDK - you found it!'
      }
    ]
  },
  {
    id: 'erick-sosa-garcia',
    name: 'Erick Sosa Garcia',
    role: 'Software Engineer, CTO at Softver',
    avatar: '/home/images/testimonials/erick-sosa-garcia.jpg',
    rating: 5,
    quote: [
      { text: 'I really want to thank you for your work', highlight: true },
      {
        text: ', for a while I was looking for an LMS on which to base my organization and when I found ClassroomIO it was like finding gold, I am creating a non-profit organization to teach students about programming, data science and artificial intelligence and we are little by little creating our structure'
      }
    ]
  },
  {
    id: 'joseph-nyantakyi',
    name: 'Joseph Nyantakyi',
    role: 'President',
    avatar: '/home/images/testimonials/joseph-nyantakyi.jpg',
    rating: 5,
    quote: [
      { text: "ClassroomIO is a game-changing LMS that's revolutionizing the edtech space", highlight: true },
      { text: '. I will recommend it for an academic community.' }
    ]
  },
  {
    id: 'ndcharles',
    name: 'Ndcharles',
    role: 'Data et Operations Ninja',
    rating: 4,
    quote: [
      {
        text: 'ClassroomIO is an excellent product with so much potential. Even though it lacks the features that much matured platforms like teachable and thinkific has, the founder is really great at supporting you to ensure that you have a superb experience. I have tried other products cost-wise as well as user-experience and ClassroomIO is a great option.'
      }
    ]
  }
];
