var QUESTIONS = [
  {
    id: 1,
    type: 'mc',
    title: 'What is the capital of France?',
    options: ['Paris', 'Lyon', 'Marseille', 'Nice'],
    correct: [0]
  },
  { id: 2, type: 'checkbox', title: 'Select all prime numbers.', options: ['2', '4', '5', '7'], correct: [0, 2, 3] },
  {
    id: 3,
    type: 'mc',
    title: 'Which planet is closest to the sun?',
    options: ['Venus', 'Mercury', 'Mars', 'Earth'],
    correct: [1]
  },
  { id: 4, type: 'mc', title: 'Water boils at 100°C at sea level.', options: ['True', 'False'], correct: [0] },
  { id: 5, type: 'short', title: 'Name the process by which plants make food.', correctText: 'Photosynthesis' }
];

var ATTEMPTS = [
  {
    student: 'Ada Okafor',
    attempt: 1,
    order: [3, 1, 5, 2, 4],
    optionOrder: { 1: [2, 0, 3, 1], 2: [3, 1, 0, 2], 3: [1, 3, 0, 2], 4: [1, 0] },
    answers: { 1: [0], 2: [0, 3], 3: [1], 4: [0], 5: 'Photosynthesis' }
  },
  {
    student: 'Tunde Bello',
    attempt: 1,
    order: [2, 4, 1, 5, 3],
    optionOrder: { 1: [1, 3, 0, 2], 2: [2, 0, 3, 1], 3: [3, 2, 1, 0], 4: [0, 1] },
    answers: { 1: [1], 2: [0, 2, 3], 3: [1], 4: [1], 5: 'Photosynthesis' }
  },
  {
    student: 'Ngozi Eze',
    attempt: 1,
    order: [5, 3, 2, 1, 4],
    optionOrder: { 1: [3, 2, 1, 0], 2: [1, 3, 2, 0], 3: [0, 1, 3, 2], 4: [1, 0] },
    answers: { 1: [0], 2: [0, 2], 3: [0], 4: [0], 5: 'Respiration' }
  },
  {
    student: 'Ngozi Eze',
    attempt: 2,
    order: [1, 4, 3, 5, 2],
    optionOrder: { 1: [0, 2, 3, 1], 2: [3, 0, 1, 2], 3: [2, 0, 1, 3], 4: [0, 1] },
    answers: { 1: [0], 2: [0, 2, 3], 3: [1], 4: [0], 5: 'Photosynthesis' }
  }
];
