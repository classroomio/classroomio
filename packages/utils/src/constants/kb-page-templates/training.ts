import { bulletList, callout, checklist, heading, numberedList, page, paragraph, table, tableOfContents } from './html';
import type { TrainingTemplateId } from './ids';
import type { KbBuiltInTemplateDefinition, KbTemplatePage } from './types';

type ModuleOutline = {
  title: string;
  icon: string;
  summary: string;
  objectives: string[];
  lessons: [string, string, string][];
  activity: string;
  checklist: string[];
};

function modulePage(outline: ModuleOutline): KbTemplatePage {
  return {
    title: outline.title,
    icon: outline.icon,
    html: page(
      paragraph(outline.summary),
      heading(2, 'Learning objectives'),
      paragraph('By the end of this module, learners can:'),
      bulletList(outline.objectives),
      heading(2, 'Lessons'),
      table(['Lesson', 'Format', 'Time'], outline.lessons),
      heading(2, 'Activity'),
      callout('tip', outline.activity),
      heading(2, 'Before moving on'),
      checklist(outline.checklist)
    )
  };
}

export const TRAINING_TEMPLATES: KbBuiltInTemplateDefinition<TrainingTemplateId>[] = [
  {
    id: 'cohort_bootcamp',
    category: 'training',
    title: 'Cohort Bootcamp',
    icon: '🚀',
    coverPhotoId: '1524178232363-1fb2b075b655',
    description: 'A four-week, cohort-based sprint with weekly goals, live sessions, projects and a demo day.',
    html: page(
      paragraph(
        'A four-week bootcamp where everyone moves through the material together, with a live session each week and a final demo day.'
      ),
      tableOfContents(),
      heading(2, 'Who it is for'),
      paragraph('Learners who want a structured push, accountability from peers, and a finished project at the end.'),
      heading(2, 'Weekly rhythm'),
      table(
        ['Day', 'What happens'],
        [
          ['Monday', 'New module opens; read and watch the lessons'],
          ['Wednesday', '60-minute live session and Q&A'],
          ['Friday', 'Assignment due; peer feedback over the weekend']
        ]
      ),
      heading(2, 'How you pass'),
      checklist(['Attend at least three of four live sessions', 'Submit all four assignments', 'Present at demo day']),
      callout('info', 'Each week is a sub-page. Convert this outline into a course when the content is ready.')
    ),
    children: [
      modulePage({
        title: 'Week 1 — Kickoff & Goals',
        icon: '🏁',
        summary: 'Meet the cohort, set personal goals and get set up with the tools for the next four weeks.',
        objectives: [
          'Describe what they will build by week 4',
          'Set one measurable personal goal',
          'Use the course tools'
        ],
        lessons: [
          ['Welcome and how this bootcamp works', 'Video', '10 min'],
          ['Setting goals that stick', 'Reading', '15 min'],
          ['Kickoff session', 'Live', '60 min']
        ],
        activity: 'Post your goal and one fun fact in the cohort community. Reply to two classmates.',
        checklist: ['Profile completed', 'Goal posted', 'Calendar invites accepted']
      }),
      modulePage({
        title: 'Week 2 — Core Skills',
        icon: '🧠',
        summary: 'Learn the core skills the project needs, with short lessons and practice exercises.',
        objectives: ['Explain the three core concepts', 'Apply each concept in a short exercise'],
        lessons: [
          ['Concept 1: the foundations', 'Video', '20 min'],
          ['Concept 2: putting it together', 'Video', '20 min'],
          ['Practice exercises', 'Exercise', '45 min']
        ],
        activity: 'Pair up with a classmate and review each other’s exercises using the feedback rubric.',
        checklist: ['All lessons watched', 'Exercises submitted', 'Peer review given']
      }),
      modulePage({
        title: 'Week 3 — Projects',
        icon: '🛠️',
        summary: 'Plan and build the project, with office hours for help when you get stuck.',
        objectives: ['Scope a project that fits one week', 'Build a working first version'],
        lessons: [
          ['Scoping a project', 'Reading', '15 min'],
          ['Office hours', 'Live', '60 min'],
          ['Build time', 'Project', '4 hours']
        ],
        activity: 'Share a work-in-progress screenshot by Thursday and ask for one piece of feedback.',
        checklist: ['Project plan approved', 'First version shared', 'Feedback applied']
      }),
      modulePage({
        title: 'Week 4 — Demo & Retrospective',
        icon: '🎤',
        summary: 'Present your project, celebrate the cohort and reflect on what you learned.',
        objectives: ['Present a project in five minutes', 'Reflect on progress against their goal'],
        lessons: [
          ['How to give a great demo', 'Video', '10 min'],
          ['Demo day', 'Live', '90 min'],
          ['Retrospective survey', 'Survey', '10 min']
        ],
        activity: 'Record a 2-minute reflection: what you built, what was hard and what is next.',
        checklist: ['Demo presented', 'Survey completed', 'Certificate downloaded']
      })
    ]
  },
  {
    id: 'self_paced_video',
    category: 'training',
    title: 'Self-Paced Video Course',
    icon: '🎥',
    coverPhotoId: '1516321318423-f06f85e504b3',
    description: 'Async video lessons learners take on their own schedule, with quizzes and a final project.',
    html: page(
      paragraph('A video course learners take at their own pace. Each module has short videos, a quiz and a resource.'),
      tableOfContents(),
      heading(2, 'Course at a glance'),
      table(
        ['Item', 'Detail'],
        [
          ['Length', 'About 4 hours of video'],
          ['Format', '5 modules, 3 to 5 videos each'],
          ['Assessment', 'A quiz per module and a final project'],
          ['Certificate', 'On completion']
        ]
      ),
      callout('tip', 'Keep each video under 8 minutes. Learners finish short videos far more often than long ones.')
    ),
    children: [
      modulePage({
        title: 'Introduction & Setup',
        icon: '👋',
        summary: 'Welcome learners, explain how the course works and get their tools ready.',
        objectives: ['Navigate the course', 'Install and open the tools used in the lessons'],
        lessons: [
          ['Welcome from your instructor', 'Video', '3 min'],
          ['How to get the most from this course', 'Video', '4 min'],
          ['Set up your tools', 'Video', '8 min']
        ],
        activity: 'Download the starter files and confirm they open on your computer.',
        checklist: ['Welcome video watched', 'Tools installed', 'Starter files downloaded']
      }),
      modulePage({
        title: 'Module 1 — Foundations',
        icon: '🧱',
        summary: 'The key ideas every later module builds on.',
        objectives: ['Define the key terms', 'Recognise the basic patterns in examples'],
        lessons: [
          ['Key terms', 'Video', '6 min'],
          ['Patterns in practice', 'Video', '7 min'],
          ['Module 1 quiz', 'Quiz', '5 min']
        ],
        activity: 'Pause the second video at each example and predict the answer before it is shown.',
        checklist: ['Videos watched', 'Quiz passed with 70% or more']
      }),
      modulePage({
        title: 'Module 2 — Practice',
        icon: '✍️',
        summary: 'Guided exercises that turn the foundations into skills.',
        objectives: ['Complete three guided exercises', 'Check their own work against a model answer'],
        lessons: [
          ['Exercise walkthrough', 'Video', '8 min'],
          ['Your turn: three exercises', 'Exercise', '30 min'],
          ['Model answers', 'Video', '6 min']
        ],
        activity: 'Do the exercises before watching the model answers, then note one thing you would change.',
        checklist: ['Exercises completed', 'Model answers reviewed']
      }),
      modulePage({
        title: 'Module 3 — Advanced Topics',
        icon: '🚀',
        summary: 'Techniques for harder, real-world cases.',
        objectives: ['Handle the common edge cases', 'Choose the right technique for a situation'],
        lessons: [
          ['Edge cases', 'Video', '7 min'],
          ['Choosing a technique', 'Video', '6 min'],
          ['Module 3 quiz', 'Quiz', '8 min']
        ],
        activity: 'Pick a real problem from your work and write down which technique you would use and why.',
        checklist: ['Videos watched', 'Quiz passed']
      }),
      modulePage({
        title: 'Wrap-up & Next Steps',
        icon: '🎓',
        summary: 'Bring everything together in a final project and plan what to learn next.',
        objectives: ['Complete the final project', 'Pick a next step for their learning'],
        lessons: [
          ['Final project brief', 'Video', '5 min'],
          ['Final project', 'Project', '60 min'],
          ['Where to go from here', 'Video', '4 min']
        ],
        activity: 'Submit the final project and share it in the community for feedback.',
        checklist: ['Final project submitted', 'Course feedback given', 'Certificate downloaded']
      })
    ]
  },
  {
    id: 'single_workshop',
    category: 'training',
    title: 'Single Workshop',
    icon: '🛠️',
    coverPhotoId: '1552664730-d307ca884978',
    description: 'One focused live session with pre-work, a two-part agenda, and follow-up resources.',
    html: page(
      paragraph(
        'A hands-on, half-day workshop. Learners arrive prepared, practise live and leave with a finished result.'
      ),
      heading(2, 'Agenda'),
      table(
        ['Time', 'Segment'],
        [
          ['10:00', 'Welcome and goals'],
          ['10:15', 'Part 1: guided demo'],
          ['11:15', 'Break'],
          ['11:30', 'Part 2: hands-on build'],
          ['12:30', 'Show and tell, then close']
        ]
      ),
      callout('important', 'Send the pre-work at least three days before the session.')
    ),
    children: [
      modulePage({
        title: 'Pre-work',
        icon: '📖',
        summary: 'Twenty minutes of preparation so the session can be hands-on from the start.',
        objectives: ['Arrive with tools installed', 'Bring one real example to work on'],
        lessons: [
          ['Read the primer', 'Reading', '10 min'],
          ['Install the tools', 'Setup', '10 min']
        ],
        activity: 'Reply to the welcome email with the example you want to work on.',
        checklist: ['Primer read', 'Tools installed', 'Example chosen']
      }),
      modulePage({
        title: 'Session — Part 1',
        icon: '🎬',
        summary: 'A guided demo of the method, step by step, with questions throughout.',
        objectives: ['Follow the method end to end', 'Ask questions at each step'],
        lessons: [
          ['Demo: the method', 'Live', '45 min'],
          ['Q&A', 'Live', '15 min']
        ],
        activity: 'Follow along on your own screen and note where you get stuck.',
        checklist: ['Followed the demo', 'Questions asked']
      }),
      modulePage({
        title: 'Session — Part 2',
        icon: '🧪',
        summary: 'Learners apply the method to their own example with the facilitator on hand.',
        objectives: ['Apply the method to a real example', 'Share the result with the group'],
        lessons: [
          ['Hands-on build', 'Practice', '45 min'],
          ['Show and tell', 'Live', '15 min']
        ],
        activity: 'Work in pairs: one builds, one reviews, then swap halfway through.',
        checklist: ['Result built', 'Shared with the group']
      }),
      modulePage({
        title: 'Follow-up & Resources',
        icon: '📦',
        summary: 'Everything learners need after the session to keep going.',
        objectives: ['Find the recording and slides', 'Plan their next practice'],
        lessons: [
          ['Session recording', 'Video', '2 hours'],
          ['Slides and cheat sheet', 'Download', '—']
        ],
        activity: 'Book 30 minutes in your calendar this week to use the method on another example.',
        checklist: ['Feedback form completed', 'Resources downloaded']
      })
    ]
  },
  {
    id: 'semester_course',
    category: 'training',
    title: 'Semester Course',
    icon: '🏛️',
    coverPhotoId: '1503676260728-1c00da094a0b',
    description: 'A full academic term with graded units, a midterm review, a final project and a syllabus.',
    html: page(
      heading(2, 'Syllabus'),
      table(
        ['Item', 'Detail'],
        [
          ['Term', 'Spring 2027, 14 weeks'],
          ['Meets', 'Tuesdays and Thursdays, 10:00 to 11:30'],
          ['Instructor', 'Your name, office hours on Wednesdays'],
          ['Prerequisites', 'None']
        ]
      ),
      heading(2, 'Grading'),
      table(
        ['Component', 'Weight'],
        [
          ['Unit assignments', '40%'],
          ['Midterm', '20%'],
          ['Final project', '30%'],
          ['Participation', '10%']
        ]
      ),
      heading(2, 'Policies'),
      bulletList([
        'Late work loses 10% per day, up to three days.',
        'Collaboration is encouraged; submitted work must be your own.',
        'Contact the instructor before a deadline if you need an extension.'
      ]),
      callout('info', 'Each unit is a sub-page. Add readings and assignments as the term goes on.')
    ),
    children: [
      modulePage({
        title: 'Unit 1',
        icon: '1️⃣',
        summary: 'Introduction to the subject and its key vocabulary. Weeks 1 to 3.',
        objectives: ['Define the core vocabulary', 'Summarise the history of the field'],
        lessons: [
          ['Lecture: introduction', 'Live', '90 min'],
          ['Reading: chapter 1', 'Reading', '45 min'],
          ['Assignment 1', 'Assignment', '2 hours']
        ],
        activity: 'Write a one-page reflection on why this subject matters to you.',
        checklist: ['Reading done', 'Assignment 1 submitted']
      }),
      modulePage({
        title: 'Unit 2',
        icon: '2️⃣',
        summary: 'Core methods and how to use them. Weeks 4 to 6.',
        objectives: ['Apply the two core methods', 'Compare their strengths'],
        lessons: [
          ['Lecture: methods', 'Live', '90 min'],
          ['Lab session', 'Lab', '90 min'],
          ['Assignment 2', 'Assignment', '3 hours']
        ],
        activity: 'In groups of three, apply both methods to the same case and present the difference.',
        checklist: ['Lab completed', 'Assignment 2 submitted']
      }),
      modulePage({
        title: 'Midterm Review',
        icon: '📝',
        summary: 'Review units 1 and 2 and sit the midterm. Week 7.',
        objectives: ['Identify their weak areas', 'Pass the midterm'],
        lessons: [
          ['Review session', 'Live', '90 min'],
          ['Practice midterm', 'Quiz', '60 min'],
          ['Midterm exam', 'Exam', '90 min']
        ],
        activity: 'Take the practice midterm under exam conditions and review every wrong answer.',
        checklist: ['Practice midterm taken', 'Midterm sat']
      }),
      modulePage({
        title: 'Unit 3',
        icon: '3️⃣',
        summary: 'Applying the methods to real-world cases. Weeks 8 to 10.',
        objectives: ['Analyse a real case', 'Recommend a course of action'],
        lessons: [
          ['Lecture: case studies', 'Live', '90 min'],
          ['Guest speaker', 'Live', '60 min'],
          ['Assignment 3', 'Assignment', '3 hours']
        ],
        activity: 'Prepare two questions for the guest speaker.',
        checklist: ['Case study read', 'Assignment 3 submitted']
      }),
      modulePage({
        title: 'Unit 4',
        icon: '4️⃣',
        summary: 'Current debates and where the field is going. Weeks 11 to 12.',
        objectives: ['Argue both sides of a current debate', 'Evaluate sources critically'],
        lessons: [
          ['Lecture: open questions', 'Live', '90 min'],
          ['Debate', 'Live', '90 min'],
          ['Assignment 4', 'Assignment', '2 hours']
        ],
        activity: 'Prepare for the class debate with three sources for each side.',
        checklist: ['Debate prepared', 'Assignment 4 submitted']
      }),
      modulePage({
        title: 'Final Project',
        icon: '🏆',
        summary: 'An independent project that brings the term together. Weeks 13 to 14.',
        objectives: ['Plan and complete an independent project', 'Present findings clearly'],
        lessons: [
          ['Project brief', 'Reading', '20 min'],
          ['Proposal check-in', 'Meeting', '15 min'],
          ['Final presentation', 'Live', '10 min']
        ],
        activity: 'Submit a one-paragraph proposal by the end of week 12 for feedback.',
        checklist: ['Proposal approved', 'Project submitted', 'Presentation given']
      })
    ]
  },
  {
    id: 'certification_prep',
    category: 'training',
    title: 'Certification Prep',
    icon: '📝',
    coverPhotoId: '1606857521015-7f9fcf423740',
    description: 'Exam-focused review organized around the certification blueprint, with practice exams.',
    html: page(
      paragraph('Prepare for the certification exam, domain by domain, with practice questions and timed mock exams.'),
      heading(2, 'Exam blueprint'),
      table(
        ['Domain', 'Weight', 'Questions'],
        [
          ['Domain 1: Core concepts', '40%', '24'],
          ['Domain 2: Applied skills', '60%', '36']
        ]
      ),
      heading(2, 'Exam format'),
      bulletList(['60 multiple-choice questions', '90 minutes', 'Pass mark: 70%', 'Taken online with a proctor']),
      callout('tip', 'Book your exam date now. A fixed date is the best study motivator there is.')
    ),
    children: [
      modulePage({
        title: 'Domain 1 — Core concepts',
        icon: '📚',
        summary: 'Everything in the first domain of the blueprint, with a short quiz per topic.',
        objectives: ['Explain each concept in the blueprint', 'Score 80% on the domain quiz'],
        lessons: [
          ['Concept review', 'Video', '45 min'],
          ['Flashcards', 'Practice', '20 min'],
          ['Domain 1 quiz', 'Quiz', '20 min']
        ],
        activity: 'Make one flashcard for every term you could not explain out loud.',
        checklist: ['Review done', 'Domain quiz at 80% or more']
      }),
      modulePage({
        title: 'Domain 2 — Applied skills',
        icon: '🧰',
        summary: 'Scenario questions that test how you apply the concepts.',
        objectives: ['Answer scenario questions with confidence', 'Eliminate wrong answers quickly'],
        lessons: [
          ['Scenario walkthroughs', 'Video', '60 min'],
          ['Practice scenarios', 'Quiz', '40 min']
        ],
        activity: 'For each wrong answer, write down why each other option was wrong too.',
        checklist: ['Scenarios practised', 'Weak topics listed']
      }),
      modulePage({
        title: 'Practice exams',
        icon: '⏱️',
        summary: 'Two full-length, timed mock exams that match the real format.',
        objectives: ['Finish a full exam in time', 'Score 75% or more on a mock exam'],
        lessons: [
          ['Mock exam 1', 'Exam', '90 min'],
          ['Review of mock exam 1', 'Video', '30 min'],
          ['Mock exam 2', 'Exam', '90 min']
        ],
        activity: 'Take each mock in one sitting, with no notes, at the time of day of your real exam.',
        checklist: ['Mock exam 1 taken', 'Mock exam 2 taken', 'Score of 75% or more']
      }),
      modulePage({
        title: 'Exam day checklist',
        icon: '✅',
        summary: 'Logistics, so exam day holds no surprises.',
        objectives: ['Prepare their space and ID', 'Know what to do if something goes wrong'],
        lessons: [
          ['System check', 'Setup', '10 min'],
          ['Exam rules', 'Reading', '10 min']
        ],
        activity: 'Run the proctoring system check on the computer you will use, the day before.',
        checklist: ['ID ready', 'Desk cleared', 'System check passed', 'Exam confirmation email saved']
      })
    ]
  },
  {
    id: 'blank_course',
    category: 'training',
    title: 'Blank Course',
    icon: '✨',
    coverPhotoId: '1513258496099-48168024aec0',
    description: 'A light outline with one module to build out, plus prompts for audience and outcomes.',
    html: page(
      paragraph('Start your course outline here. Answer the prompts, then add a module for each big step.'),
      heading(2, 'Who is this course for?'),
      paragraph('Describe the learner: their role, what they already know and why they are here.'),
      heading(2, 'What will they be able to do?'),
      numberedList(['Outcome one', 'Outcome two', 'Outcome three']),
      callout('tip', 'Write outcomes as verbs a learner can show: "build", "explain", "choose", not "understand".')
    ),
    children: [
      modulePage({
        title: 'Module 1',
        icon: '📗',
        summary: 'Describe what this module covers in one sentence.',
        objectives: ['First objective', 'Second objective'],
        lessons: [
          ['Lesson 1', 'Video', '10 min'],
          ['Lesson 2', 'Reading', '10 min']
        ],
        activity: 'Describe a short activity that lets learners practise what this module teaches.',
        checklist: ['Lessons completed', 'Activity done']
      })
    ]
  }
];
