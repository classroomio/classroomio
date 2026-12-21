export interface Company {
  id: string;
  name: string;
  initials: string;
  color: string;
  seats: number;
  contact: string;
  face: string;
}

export const TRAINER_PHOTO = '/home/images/winner-trainer.jpg';

export const companies: Company[] = [
  {
    id: 'brightline',
    name: 'Brightline Health',
    initials: 'BH',
    color: '#0b7a75',
    seats: 12,
    contact: 'Sofia',
    face: '/home/images/faces/brightline.jpg'
  },
  {
    id: 'kestrel',
    name: 'Kestrel Freight',
    initials: 'KF',
    color: '#c2410c',
    seats: 8,
    contact: 'Marcus',
    face: '/home/images/faces/kestrel.jpg'
  },
  {
    id: 'halden',
    name: 'Halden Clinics',
    initials: 'HC',
    color: '#7c3aed',
    seats: 5,
    contact: 'Amara',
    face: '/home/images/faces/halden.jpg'
  },
  {
    id: 'orbit',
    name: 'Orbit Payroll',
    initials: 'OP',
    color: '#0369a1',
    seats: 14,
    contact: 'Daniel',
    face: '/home/images/faces/orbit.jpg'
  },
  {
    id: 'mavu',
    name: 'Mavu Foods',
    initials: 'MF',
    color: '#b45309',
    seats: 6,
    contact: 'Leila',
    face: '/home/images/faces/mavu.jpg'
  },
  {
    id: 'tidewell',
    name: 'Tidewell Insurance',
    initials: 'TI',
    color: '#1d4ed8',
    seats: 20,
    contact: 'Henrik',
    face: '/home/images/faces/tidewell.jpg'
  },
  {
    id: 'corvane',
    name: 'Corvane Energy',
    initials: 'CE',
    color: '#15803d',
    seats: 9,
    contact: 'Tomás',
    face: '/home/images/faces/corvane.jpg'
  },
  {
    id: 'lumio',
    name: 'Lumio Schools',
    initials: 'LS',
    color: '#db2777',
    seats: 11,
    contact: 'Rosa',
    face: '/home/images/faces/lumio.jpg'
  },
  {
    id: 'fernbrook',
    name: 'Fernbrook Hotels',
    initials: 'FH',
    color: '#4d7c0f',
    seats: 7,
    contact: 'Jonah',
    face: '/home/images/faces/fernbrook.jpg'
  },
  {
    id: 'ashby',
    name: 'Ashby Legal',
    initials: 'AL',
    color: '#334155',
    seats: 4,
    contact: 'Clara',
    face: '/home/images/faces/ashby.jpg'
  }
];

export function getCompany(companyId: string) {
  return companies.find((company) => company.id === companyId)!;
}
